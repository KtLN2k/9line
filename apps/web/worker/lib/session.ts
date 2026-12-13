import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { newId, randomToken, sha256 } from './crypto';
import { ApiError } from './errors';
import { isLocalEnv } from './http';
import type { AppEnv, Membership, SessionUser } from './types';

const SESSION_DAYS = 30;
/** Sliding renewal: extend when less than this much lifetime is left. */
const RENEW_BELOW_MS = 15 * 86_400_000;

export function sessionCookieName(c: Context<AppEnv>): string {
  // __Host- requires Secure + Path=/ + no Domain: the strongest cookie scoping browsers offer.
  return isLocalEnv(c) ? 'nl_session' : '__Host-nl_session';
}

/**
 * Starts a session. The web gets an HttpOnly cookie; the app (client === 'native') gets nothing set and
 * must take the returned token, which the caller puts in its JSON response and the app keeps in the
 * Keychain / Keystore. Either way only the token's SHA-256 is stored.
 */
export async function createSession(c: Context<AppEnv>, userId: string): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  const [session] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent, created_at, updated_at)
       SELECT ?1, id, ?3, ?4, ?5, ?6, ?6 FROM users
        WHERE id = ?2 AND deleted_at IS NULL AND blocked_at IS NULL`,
    ).bind(
      newId(),
      userId,
      await sha256(token),
      now + SESSION_DAYS * 86_400_000,
      (c.req.header('user-agent') ?? '').slice(0, 200),
      now,
    ),
    c.env.DB.prepare(
      'UPDATE users SET last_login_at = ?2 WHERE id = ?1 AND deleted_at IS NULL AND blocked_at IS NULL',
    ).bind(userId, now),
  ]);
  if (!session?.meta.changes) throw new ApiError('UNAUTHENTICATED');
  if (c.get('client') !== 'native') {
    setCookie(c, sessionCookieName(c), token, {
      httpOnly: true,
      secure: !isLocalEnv(c),
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_DAYS * 86_400,
    });
  }
  return token;
}

/** `Authorization: Bearer <token>`, or null. */
function bearerToken(c: Context<AppEnv>): string | null {
  const m = /^Bearer ([A-Za-z0-9_-]{16,100})$/.exec(c.req.header('authorization') ?? '');
  return m?.[1] ?? null;
}

export async function destroySession(c: Context<AppEnv>, pushToken?: string): Promise<void> {
  const id = c.get('sessionId');
  const user = c.get('user');
  if (id) {
    const session = c.env.DB.prepare('DELETE FROM sessions WHERE id = ?1').bind(id);
    if (pushToken && user) {
      await c.env.DB.batch([
        c.env.DB.prepare('DELETE FROM push_devices WHERE user_id = ?1 AND token = ?2').bind(
          user.id,
          pushToken,
        ),
        // On the website the "token" is the browser's push endpoint.
        c.env.DB.prepare('DELETE FROM web_push_subscriptions WHERE user_id = ?1 AND endpoint = ?2').bind(
          user.id,
          pushToken,
        ),
        session,
      ]);
    } else {
      await session.run();
    }
  }
  deleteCookie(c, sessionCookieName(c), { path: '/', secure: !isLocalEnv(c) });
}

interface SessionRow {
  session_id: string;
  expires_at: number;
  id: string;
  email: string;
  name: string | null;
  email_verified: number;
  is_super_admin: number;
}

/**
 * Resolves the session (if any) into `user`. Never throws for anonymous requests.
 * A Bearer token wins over the cookie; requests from the app never use the cookie at all.
 */
export const loadSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('user', null);
  c.set('sessionId', null);
  if (!c.get('client')) c.set('client', 'web');
  const bearer = bearerToken(c);
  const fromCookie = !bearer && c.get('client') !== 'native';
  const token = bearer ?? (fromCookie ? getCookie(c, sessionCookieName(c)) : undefined);
  if (token && token.length <= 100) {
    const row = await c.env.DB.prepare(
      `SELECT s.id AS session_id, s.expires_at, u.id, u.email, u.name, u.email_verified, u.is_super_admin
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?1 AND u.deleted_at IS NULL AND u.blocked_at IS NULL`,
    )
      .bind(await sha256(token))
      .first<SessionRow>();
    const now = Date.now();
    if (row && row.expires_at > now) {
      const user: SessionUser = {
        id: row.id,
        email: row.email,
        name: row.name,
        emailVerified: row.email_verified === 1,
        isSuperAdmin: row.is_super_admin === 1,
      };
      if (!user.isSuperAdmin && user.emailVerified && listedAdmin(c.env.SUPER_ADMIN_EMAILS, user.email)) {
        user.isSuperAdmin = await grantListedAdmin(c.env.DB, user);
      }
      c.set('user', user);
      c.set('sessionId', row.session_id);
      if (row.expires_at - now < RENEW_BELOW_MS) {
        await c.env.DB.prepare('UPDATE sessions SET expires_at = ?2, updated_at = ?3 WHERE id = ?1')
          .bind(row.session_id, now + SESSION_DAYS * 86_400_000, now)
          .run();
        if (fromCookie)
          setCookie(c, sessionCookieName(c), token, {
            httpOnly: true,
            secure: !isLocalEnv(c),
            sameSite: 'Lax',
            path: '/',
            maxAge: SESSION_DAYS * 86_400,
          });
      }
    }
  }
  await next();
};

/** Is this address in SUPER_ADMIN_EMAILS? Case and spaces are ignored; an empty list grants nobody. */
export function listedAdmin(list: string | undefined, email: string): boolean {
  if (!list) return false;
  const want = email.trim().toLowerCase();
  if (!want) return false;
  return list.split(',').some((e) => e.trim().toLowerCase() === want);
}

/** Grant and audit in the same transaction, with the verified identity checked again at write time. */
async function grantListedAdmin(db: D1Database, user: SessionUser): Promise<boolean> {
  const active =
    'id = ?1 AND email = ?2 AND email_verified = 1 AND deleted_at IS NULL AND blocked_at IS NULL';
  const pending = `${active} AND is_super_admin = 0`;
  const now = Date.now();
  const [, , result] = await db.batch<{ is_super_admin: number }>([
    db
      .prepare(
        `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, created_at)
       SELECT ?3, id, 'admin.grant_from_config', 'user', id, ?4 FROM users WHERE ${pending}`,
      )
      .bind(user.id, user.email, newId(), now),
    db
      .prepare(`UPDATE users SET is_super_admin = 1, updated_at = ?3 WHERE ${pending}`)
      .bind(user.id, user.email, now),
    db.prepare(`SELECT is_super_admin FROM users WHERE ${active}`).bind(user.id, user.email),
  ]);
  return result?.results[0]?.is_super_admin === 1;
}

export function requireUser(c: Context<AppEnv>): SessionUser {
  const user = c.get('user');
  if (!user) throw new ApiError('UNAUTHENTICATED');
  return user;
}

export const authRequired: MiddlewareHandler<AppEnv> = async (c, next) => {
  requireUser(c);
  await next();
};

export const adminRequired: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = requireUser(c);
  // Same response as "not found" would leak nothing, but 403 is clearer for real admins with stale sessions.
  if (!user.isSuperAdmin) throw new ApiError('FORBIDDEN');
  await next();
};

/**
 * Tenant guard for /biz/:businessId/*. The membership is looked up server-side for the signed-in
 * user; any id the user is not a member of answers 404, so ids of other tenants cannot be probed.
 */
export const businessMember: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = requireUser(c);
  const businessId = c.req.param('businessId') ?? '';
  const row = await c.env.DB.prepare(
    `SELECT m.role FROM memberships m JOIN businesses b ON b.id = m.business_id
      WHERE m.business_id = ?1 AND m.user_id = ?2 AND b.status != 'closed'`,
  )
    .bind(businessId, user.id)
    .first<{ role: Membership['role'] }>();
  if (!row) throw new ApiError('NOT_FOUND');
  c.set('membership', { businessId, role: row.role });
  await next();
};

export function requireOwner(c: Context<AppEnv>): void {
  if (c.get('membership').role !== 'business_owner') throw new ApiError('FORBIDDEN');
}

/**
 * CSRF: state-changing API calls must be JSON (or multipart for uploads) and, when the browser sends
 * an Origin, it must be ours. Together with SameSite=Lax cookies this blocks cross-site form posts.
 */
export const csrfGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const method = c.req.method;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const origin = c.req.header('origin');
    const self = new URL(c.req.url).origin;
    // The app's own origins are allowed: their requests never carry the session cookie (see loadSession).
    if (origin && origin !== self && origin !== c.env.PUBLIC_ORIGIN && c.get('client') !== 'native')
      throw new ApiError('FORBIDDEN');
    const type = c.req.header('content-type') ?? '';
    const allowed = type.startsWith('application/json') || type.startsWith('image/') || method === 'DELETE';
    if (!allowed) throw new ApiError('FORBIDDEN');
  }
  await next();
};
