import { ForgotInput, LoginInput, RegisterInput, ResetInput, VerifyInput } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { appleTokenStmt, processAppleRevocations, queueAppleRevocations } from '../lib/apple-revocation';
import { auditStmt } from '../lib/audit';
import { hashPassword, newId, randomToken, sha256, verifyPassword } from '../lib/crypto';
import { emailConfigured, sendEmail } from '../lib/email';
import { resetEmail, verifyEmail } from '../lib/email-templates';
import { ApiError } from '../lib/errors';
import { revokeGoogleToken } from '../lib/google-calendar';
import { body, clientIp, defer, isLocalEnv } from '../lib/http';
import { processOutbox } from '../lib/notify';
import {
  appleNativeConfigured,
  callbackUrl,
  consumeState,
  exchangeCode,
  exchangeNativeCode,
  type OAuthIdentity,
  type OAuthProvider,
  providerConfigured,
  startAuthorization,
} from '../lib/oauth';
import { rateLimit } from '../lib/ratelimit';
import { open } from '../lib/secretbox';
import { createSession, destroySession, requireUser } from '../lib/session';
import type { AppEnv, SessionUser } from '../lib/types';
import { isPushEndpoint, webPushConfigured } from '../lib/webpush';

export const auth = new Hono<AppEnv>();

const VERIFY_TTL = 48 * 3_600_000;
const RESET_TTL = 3_600_000;
const PushToken = z.string().trim().min(16).max(4096);
const LogoutInput = z.object({ pushToken: PushToken.optional() });

function origin(c: Context<AppEnv>): string {
  return c.env.APP_ENV === 'development' || (c.env.APP_ENV as string) === 'test'
    ? new URL(c.req.url).origin
    : c.env.PUBLIC_ORIGIN;
}

/** The app keeps its session token itself (no cookies); the web never sees one in a response body. */
function sessionField(c: Context<AppEnv>, token: string): { sessionToken?: string } {
  return c.get('client') === 'native' ? { sessionToken: token } : {};
}

/** Welcome email through the outbox: retried by the cron, sent once (dedupe key per user). */
function welcomeStmt(db: D1Database, userId: string, now: number) {
  return db
    .prepare(
      `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, created_at, updated_at)
       VALUES (?1, NULL, 'email', 'user_welcome', ?2, ?3, ?4, ?4, ?4)
       ON CONFLICT (dedupe_key) DO NOTHING`,
    )
    .bind(newId(), JSON.stringify({ userId }), `user:${userId}:welcome`, now);
}

/** Issue a single-use token (only its hash is stored) and email the link. Local envs get the link back. */
async function issueToken(
  c: Context<AppEnv>,
  user: { id: string; email: string },
  purpose: 'email_verify' | 'password_reset',
): Promise<{ emailSent: boolean; devLink?: string }> {
  const token = randomToken();
  const now = Date.now();
  await c.env.DB.batch([
    // One live token per purpose: issuing a new one revokes older ones.
    c.env.DB.prepare('DELETE FROM auth_verifications WHERE user_id = ?1 AND purpose = ?2').bind(
      user.id,
      purpose,
    ),
    c.env.DB.prepare(
      `INSERT INTO auth_verifications (id, identifier, value_hash, expires_at, created_at, purpose, user_id)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    ).bind(
      newId(),
      purpose,
      await sha256(token),
      now + (purpose === 'email_verify' ? VERIFY_TTL : RESET_TTL),
      now,
      purpose,
      user.id,
    ),
  ]);
  const link = `${origin(c)}/${purpose === 'email_verify' ? 'verify-email' : 'reset-password'}#token=${token}`;
  // Sent right away, not through the outbox: the person is waiting for it, and the raw token must
  // never be stored. One quick retry covers a transient provider error.
  const content = purpose === 'email_verify' ? verifyEmail({ link }) : resetEmail({ link });
  const msg = { to: user.email, idempotencyKey: `${purpose}:${user.id}:${now}`, ...content };
  let sent = await sendEmail(c.env, msg);
  if (!sent.ok && sent.reason === 'provider_error') sent = await sendEmail(c.env, msg);
  return { emailSent: sent.ok, ...(isLocalEnv(c) ? { devLink: link } : {}) };
}

async function consumeToken(c: Context<AppEnv>, token: string, purpose: 'email_verify' | 'password_reset') {
  return c.env.DB.prepare(
    `UPDATE auth_verifications SET used_at = ?3
      WHERE value_hash = ?1 AND purpose = ?2 AND used_at IS NULL AND expires_at > ?3
        AND EXISTS (SELECT 1 FROM users WHERE id = auth_verifications.user_id
                    AND deleted_at IS NULL AND blocked_at IS NULL)
     RETURNING user_id`,
  )
    .bind(await sha256(token), purpose, Date.now())
    .first<{ user_id: string }>();
}

interface MeBusiness {
  id: string;
  name: string;
  slug: string;
  status: string;
  role: string;
  onboardingStep: number;
}

async function meBody(c: Context<AppEnv>, user: SessionUser) {
  const { results } = await c.env.DB.prepare(
    `SELECT b.id, b.name, b.slug, b.status, m.role, b.onboarding_step AS onboardingStep
       FROM memberships m JOIN businesses b ON b.id = m.business_id
      WHERE m.user_id = ?1 AND b.status != 'closed'
      ORDER BY m.created_at`,
  )
    .bind(user.id)
    .all<MeBusiness>();
  return { user, businesses: results, emailConfigured: emailConfigured(c.env) };
}

auth.get('/providers', (c) =>
  c.json({
    email: true,
    emailDelivery: emailConfigured(c.env),
    google: providerConfigured(c.env, 'google'),
    apple: providerConfigured(c.env, 'apple'),
    /** Sign in with Apple from the iOS app (needs APPLE_BUNDLE_ID too). Google in the app needs nothing extra. */
    appleNative: appleNativeConfigured(c.env),
    // The app's Google sign-in asks Google for a code issued to our web client (the server redeems it),
    // so the app needs that client's id. Client ids are public; it is sent to the app only.
    ...(c.get('client') === 'native' && providerConfigured(c.env, 'google')
      ? { googleWebClientId: c.env.GOOGLE_CLIENT_ID }
      : {}),
  }),
);

auth.get('/me', async (c) => {
  c.header('Cache-Control', 'no-store');
  const user = c.get('user');
  if (!user) return c.json({ user: null, businesses: [] });
  return c.json(await meBody(c, user));
});

auth.post('/register', async (c) => {
  await rateLimit(c, 'register', { limit: 10, windowSeconds: 3600 });
  const input = await body(c, RegisterInput);
  const exists = await c.env.DB.prepare('SELECT 1 FROM users WHERE email = ?1').bind(input.email).first();
  if (exists) throw new ApiError('CONFLICT', he.auth.errors.emailTaken, { email: 'taken' });
  const id = newId();
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
    ).bind(id, input.email, input.name, await hashPassword(input.password), now),
    c.env.DB.prepare(
      `INSERT INTO auth_accounts (id, user_id, provider_id, account_id, created_at, updated_at) VALUES (?1, ?2, 'email', ?3, ?4, ?4)`,
    ).bind(newId(), id, input.email, now),
    auditStmt(c.env.DB, 'user.register', {
      actorUserId: id,
      targetType: 'user',
      targetId: id,
      data: input.acceptTerms ? { acceptedTerms: true } : undefined,
    }),
    welcomeStmt(c.env.DB, id, now),
  ]);
  defer(c, processOutbox(c.env, 5));
  const token = await createSession(c, id);
  const verification = await issueToken(c, { id, email: input.email }, 'email_verify');
  const user: SessionUser = {
    id,
    email: input.email,
    name: input.name,
    emailVerified: false,
    isSuperAdmin: false,
  };
  return c.json({ ...(await meBody(c, user)), verification, ...sessionField(c, token) }, 201);
});

auth.post('/login', async (c) => {
  await rateLimit(c, 'login-ip', { limit: 30, windowSeconds: 900 });
  const input = await body(c, LoginInput);
  // Guessing from one address is stopped after 10 tries; a stranger cannot lock the owner out
  // from their own network, while a looser cap still bounds guessing spread over many addresses.
  const fromHere = `${input.email}|${clientIp(c)}`;
  await rateLimit(c, 'login-email-ip', { limit: 10, windowSeconds: 900, key: fromHere });
  await rateLimit(c, 'login-email', { limit: 100, windowSeconds: 900, key: input.email });
  const row = await c.env.DB.prepare(
    'SELECT id, password_hash FROM users WHERE email = ?1 AND deleted_at IS NULL AND blocked_at IS NULL',
  )
    .bind(input.email)
    .first<{ id: string; password_hash: string | null }>();
  const ok = await verifyPassword(input.password, row?.password_hash ?? null);
  if (!row || !ok) throw new ApiError('UNAUTHENTICATED', he.auth.errors.invalidCredentials);
  const token = await createSession(c, row.id);
  const user = await c.env.DB.prepare(
    'SELECT id, email, name, email_verified, is_super_admin FROM users WHERE id = ?1',
  )
    .bind(row.id)
    .first<{
      id: string;
      email: string;
      name: string | null;
      email_verified: number;
      is_super_admin: number;
    }>();
  if (!user) throw new ApiError('INTERNAL');
  return c.json({
    ...(await meBody(c, {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.email_verified === 1,
      isSuperAdmin: user.is_super_admin === 1,
    })),
    ...sessionField(c, token),
  });
});

auth.post('/logout', async (c) => {
  // Older clients send an empty body. The app sends its notification token, a browser its push
  // endpoint; either is removed together with the session, and only for this user.
  const input = LogoutInput.safeParse(await c.req.json().catch(() => null));
  await destroySession(c, input?.data?.pushToken);
  return c.json({ ok: true });
});

auth.post('/verify', async (c) => {
  await rateLimit(c, 'verify', { limit: 20, windowSeconds: 900 });
  const { token } = await body(c, VerifyInput);
  const row = await consumeToken(c, token, 'email_verify');
  if (!row) throw new ApiError('BUSINESS_RULE', he.auth.verifyInvalid);
  await c.env.DB.prepare('UPDATE users SET email_verified = 1, updated_at = ?2 WHERE id = ?1')
    .bind(row.user_id, Date.now())
    .run();
  return c.json({ ok: true });
});

auth.post('/verify/resend', async (c) => {
  const user = requireUser(c);
  await rateLimit(c, 'verify-resend', { limit: 3, windowSeconds: 3600, key: user.id });
  if (user.emailVerified) return c.json({ ok: true, emailSent: false });
  return c.json({ ok: true, ...(await issueToken(c, user, 'email_verify')) });
});

auth.post('/forgot', async (c) => {
  await rateLimit(c, 'forgot-ip', { limit: 10, windowSeconds: 3600 });
  const { email } = await body(c, ForgotInput);
  await rateLimit(c, 'forgot-email', { limit: 3, windowSeconds: 3600, key: email });
  const user = await c.env.DB.prepare(
    'SELECT id, email FROM users WHERE email = ?1 AND deleted_at IS NULL AND blocked_at IS NULL',
  )
    .bind(email)
    .first<{ id: string; email: string }>();
  // Same answer whether or not the account exists.
  const result = user ? await issueToken(c, user, 'password_reset') : { emailSent: false };
  return c.json({
    ok: true,
    emailDelivery: emailConfigured(c.env),
    ...('devLink' in result ? { devLink: result.devLink } : {}),
  });
});

auth.post('/reset', async (c) => {
  await rateLimit(c, 'reset', { limit: 10, windowSeconds: 900 });
  const input = await body(c, ResetInput);
  const row = await consumeToken(c, input.token, 'password_reset');
  if (!row) throw new ApiError('BUSINESS_RULE', he.auth.resetInvalid);
  const now = Date.now();
  const before = await c.env.DB.prepare('SELECT email_verified FROM users WHERE id = ?1')
    .bind(row.user_id)
    .first<{ email_verified: number }>();
  // Pre-hijacking guard: while the address was unverified, someone else may have created the
  // account through Google or Apple. The reset proves who owns the inbox, so those sign-ins go.
  const unlink: D1PreparedStatement[] = [];
  if (before && !before.email_verified) {
    const drop = `DELETE FROM auth_accounts WHERE user_id = ?1 AND provider_id <> 'email'`;
    unlink.push(queueAppleRevocations(c.env.DB, row.user_id, now), c.env.DB.prepare(drop).bind(row.user_id));
  }
  await c.env.DB.batch([
    ...unlink,
    // A reset link proves control of the inbox, so the address counts as verified.
    c.env.DB.prepare(
      'UPDATE users SET password_hash = ?2, email_verified = 1, updated_at = ?3 WHERE id = ?1',
    ).bind(row.user_id, await hashPassword(input.password), now),
    // Sign out everywhere.
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(row.user_id),
    auditStmt(c.env.DB, 'user.password_reset', {
      actorUserId: row.user_id,
      targetType: 'user',
      targetId: row.user_id,
    }),
  ]);
  if (unlink.length) defer(c, processAppleRevocations(c.env));
  const token = await createSession(c, row.user_id);
  return c.json({ ok: true, ...sessionField(c, token) });
});

auth.post('/account/delete', async (c) => {
  const user = requireUser(c);
  const { confirmEmail } = await body(
    c,
    z.object({ confirmEmail: z.string().trim().toLowerCase().max(254) }),
  );
  if (confirmEmail !== user.email)
    throw new ApiError('VALIDATION_FAILED', undefined, { confirmEmail: 'mismatch' });
  // Businesses where this user is the only owner are deleted with the account (bookings and customers included).
  const { results } = await c.env.DB.prepare(
    `SELECT m.business_id FROM memberships m
      WHERE m.user_id = ?1 AND m.role = 'business_owner'
        AND NOT EXISTS (SELECT 1 FROM memberships o WHERE o.business_id = m.business_id AND o.role = 'business_owner' AND o.user_id != ?1)`,
  )
    .bind(user.id)
    .all<{ business_id: string }>();
  // Their Google Calendar grants go with them: read the tokens before the rows are deleted.
  const grants: string[] = [];
  for (const r of results) {
    const conn = await c.env.DB.prepare(
      `SELECT id, refresh_token_enc FROM calendar_connections WHERE business_id = ?1 AND provider = 'google' AND refresh_token_enc IS NOT NULL`,
    )
      .bind(r.business_id)
      .all<{ id: string; refresh_token_enc: string }>();
    for (const cn of conn.results) {
      const token = await open(c.env, cn.refresh_token_enc, `${cn.id}:refresh`).catch(() => null);
      if (token) grants.push(token);
    }
  }
  const [appleRevocations] = await c.env.DB.batch([
    queueAppleRevocations(c.env.DB, user.id, Date.now()),
    ...results.map((r) => c.env.DB.prepare('DELETE FROM businesses WHERE id = ?1').bind(r.business_id)),
    auditStmt(c.env.DB, 'user.delete', {
      targetType: 'user',
      targetId: user.id,
      data: { businesses: results.length },
    }),
    c.env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(user.id),
  ]);
  await destroySession(c);
  for (const token of grants) defer(c, revokeGoogleToken(token));
  if (appleRevocations?.meta.changes) defer(c, processAppleRevocations(c.env));
  return c.json({ ok: true });
});

// ───────────── OAuth (Google / Apple) ─────────────
const Provider = z.enum(['google', 'apple']);

function safeReturnTo(value: string | undefined | null): string | null {
  return value && /^\/[A-Za-z0-9/_\-?=&#.]*$/.test(value) && !value.startsWith('//') ? value : null;
}

auth.get('/oauth/:provider/start', async (c) => {
  const parsed = Provider.safeParse(c.req.param('provider'));
  if (!parsed.success) throw new ApiError('NOT_FOUND');
  const p = parsed.data;
  if (!providerConfigured(c.env, p)) return c.redirect('/login?oauth=not_configured', 302);
  await rateLimit(c, 'oauth-start', { limit: 30, windowSeconds: 900 });
  const { url, state } = await startAuthorization(
    c.env,
    p,
    callbackUrl(c.env, new URL(c.req.url).origin, p),
    safeReturnTo(c.req.query('returnTo')),
  );
  // Bind the sign-in to this browser, so a callback link made in someone else's browser
  // cannot sign this visitor in to that person's account (login CSRF).
  const local = isLocalEnv(c);
  setCookie(c, oauthCookieName(c), state, {
    path: OAUTH_COOKIE_PATH,
    httpOnly: true,
    secure: !local,
    // Apple returns with a cross-site form POST, which only carries SameSite=None cookies.
    sameSite: local ? 'Lax' : 'None',
    maxAge: 600,
  });
  return c.redirect(url, 302);
});

const OAUTH_COOKIE_PATH = '/api/v1/auth/oauth';

function oauthCookieName(c: Context<AppEnv>): string {
  return isLocalEnv(c) ? 'nl_oauth' : '__Secure-nl_oauth';
}

/** True when the callback's state is the one this browser started; the cookie is cleared either way. */
function stateMatchesBrowser(c: Context<AppEnv>, state: string): boolean {
  const name = oauthCookieName(c);
  const bound = getCookie(c, name);
  deleteCookie(c, name, { path: OAUTH_COOKIE_PATH, secure: !isLocalEnv(c) });
  return bound === state;
}

/**
 * Finds or creates the 9line user for a provider identity (shared by the web redirect flow and the app).
 * Links to an existing account by email only when the provider vouches for the address.
 */
async function resolveOAuthUser(
  c: Context<AppEnv>,
  p: OAuthProvider,
  identity: OAuthIdentity,
  appleName: string | null,
): Promise<{ userId: string } | { error: 'email_unverified' | 'failed' }> {
  const now = Date.now();
  const linked = await c.env.DB.prepare(
    `SELECT u.id, a.id AS accountId, u.deleted_at AS deletedAt, u.blocked_at AS blockedAt
       FROM auth_accounts a JOIN users u ON u.id = a.user_id WHERE a.provider_id = ?1 AND a.account_id = ?2`,
  )
    .bind(p, identity.subject)
    .first<{ id: string; accountId: string; deletedAt: number | null; blockedAt: number | null }>();
  if (linked && (linked.deletedAt !== null || linked.blockedAt !== null)) return { error: 'failed' };
  let userId = linked?.id;
  if (!userId) {
    const byEmail = await c.env.DB.prepare(
      'SELECT id, email_verified, deleted_at, blocked_at FROM users WHERE email = ?1',
    )
      .bind(identity.email)
      .first<{ id: string; email_verified: number; deleted_at: number | null; blocked_at: number | null }>();
    if (byEmail && (byEmail.deleted_at !== null || byEmail.blocked_at !== null)) return { error: 'failed' };
    // Link to an existing account only when the provider vouches for the address.
    if (byEmail && !identity.emailVerified) return { error: 'email_unverified' };
    const stmts: D1PreparedStatement[] = [];
    if (byEmail) {
      userId = byEmail.id;
      stmts.push(
        c.env.DB.prepare('UPDATE users SET email_verified = 1, updated_at = ?2 WHERE id = ?1').bind(
          userId,
          now,
        ),
      );
      // Pre-hijacking guard: an account registered with this address but never verified may have
      // been created by someone else. The provider proves who owns the address, so that password
      // and any open sessions stop working (the owner can set a new password with a reset).
      if (!byEmail.email_verified) {
        stmts.push(
          c.env.DB.prepare('UPDATE users SET password_hash = NULL WHERE id = ?1').bind(userId),
          c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(userId),
        );
      }
    } else {
      userId = newId();
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO users (id, email, email_verified, name, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
        ).bind(userId, identity.email, identity.emailVerified ? 1 : 0, identity.name ?? appleName, now),
      );
    }
    const accountId = newId();
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO auth_accounts (id, user_id, provider_id, account_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
      ).bind(accountId, userId, p, identity.subject, now),
      auditStmt(c.env.DB, `user.oauth_${byEmail ? 'link' : 'register'}`, {
        actorUserId: userId,
        targetType: 'user',
        targetId: userId,
        data: { provider: p },
      }),
    );
    const token = await appleTokenStmt(c.env, accountId, identity);
    if (token) stmts.push(token);
    if (!byEmail) stmts.push(welcomeStmt(c.env.DB, userId, now));
    await c.env.DB.batch(stmts);
    if (!byEmail) defer(c, processOutbox(c.env, 5));
  } else if (linked) {
    const token = await appleTokenStmt(c.env, linked.accountId, identity);
    if (token) await token.run();
  }
  return { userId };
}

async function finishOAuth(
  c: Context<AppEnv>,
  p: OAuthProvider,
  code: string | undefined,
  state: string | undefined,
  appleName: string | null,
) {
  if (!code || !state) return c.redirect('/login?oauth=failed', 302);
  if (!stateMatchesBrowser(c, state)) return c.redirect('/login?oauth=expired', 302);
  const stored = await consumeState(c.env, p, state);
  if (!stored) return c.redirect('/login?oauth=expired', 302);
  if (p === 'apple' && !providerConfigured(c.env, p)) return c.redirect('/login?oauth=not_configured', 302);
  const identity = await exchangeCode(
    c.env,
    p,
    code,
    callbackUrl(c.env, new URL(c.req.url).origin, p),
    stored.verifier,
    stored.nonce,
  );
  if (!identity) return c.redirect('/login?oauth=failed', 302);
  const result = await resolveOAuthUser(c, p, identity, appleName);
  if ('error' in result) return c.redirect(`/login?oauth=${result.error}`, 302);
  await createSession(c, result.userId);
  return c.redirect(stored.returnTo ?? '/app', 302);
}

auth.get('/oauth/google/callback', (c) => {
  // The person pressed "cancel" on Google's screen.
  if (c.req.query('error')) return c.redirect('/login?oauth=canceled', 302);
  return finishOAuth(c, 'google', c.req.query('code'), c.req.query('state'), null);
});

/** Apple posts the result as a form (response_mode=form_post); exempt from the JSON-only CSRF rule. */
auth.post('/oauth/apple/callback', async (c) => {
  const form = await c.req.parseBody();
  if (typeof form.error === 'string') return c.redirect('/login?oauth=canceled', 302);
  let name: string | null = null;
  if (typeof form.user === 'string') {
    try {
      const u = JSON.parse(form.user) as { name?: { firstName?: string; lastName?: string } };
      name = [u.name?.firstName, u.name?.lastName].filter(Boolean).join(' ') || null;
    } catch {
      name = null;
    }
  }
  return finishOAuth(
    c,
    'apple',
    typeof form.code === 'string' ? form.code : undefined,
    typeof form.state === 'string' ? form.state : undefined,
    name,
  );
});

// ───────────── Sign-in from the iOS / Android app ─────────────
/**
 * The app shows the system's own Google or Apple sign-in screen (Google blocks its web sign-in inside
 * app web views) and sends us the one-time code it got back. We redeem it at the provider over TLS,
 * exactly like the web flow, and answer with a session token for the app to keep. App requests only.
 */
auth.post('/native/:provider', async (c) => {
  const parsed = Provider.safeParse(c.req.param('provider'));
  if (!parsed.success) throw new ApiError('NOT_FOUND');
  const p = parsed.data;
  if (c.get('client') !== 'native') throw new ApiError('FORBIDDEN');
  const configured = p === 'google' ? providerConfigured(c.env, 'google') : appleNativeConfigured(c.env);
  if (!configured)
    throw new ApiError('BUSINESS_RULE', he.auth.oauthErrors.not_configured, { provider: 'not_configured' });
  await rateLimit(c, 'oauth-native', { limit: 30, windowSeconds: 900 });
  const input = await body(
    c,
    z.object({
      code: z.string().min(8).max(2048),
      // Apple shares the name only on the first sign-in, and only with the app.
      name: z.string().trim().max(120).optional(),
    }),
  );
  const identity = await exchangeNativeCode(c.env, p, input.code, origin(c));
  if (!identity) throw new ApiError('UNAUTHENTICATED', he.auth.oauthErrors.failed);
  const result = await resolveOAuthUser(c, p, identity, input.name || null);
  if ('error' in result && result.error === 'failed')
    throw new ApiError('UNAUTHENTICATED', he.auth.oauthErrors.failed);
  if ('error' in result)
    throw new ApiError('CONFLICT', he.auth.oauthErrors.email_unverified, { email: 'unverified_at_provider' });
  const token = await createSession(c, result.userId);
  const user = await c.env.DB.prepare(
    'SELECT id, email, name, email_verified, is_super_admin FROM users WHERE id = ?1',
  )
    .bind(result.userId)
    .first<{
      id: string;
      email: string;
      name: string | null;
      email_verified: number;
      is_super_admin: number;
    }>();
  if (!user) throw new ApiError('INTERNAL');
  return c.json({
    ...(await meBody(c, {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.email_verified === 1,
      isSuperAdmin: user.is_super_admin === 1,
    })),
    ...sessionField(c, token),
  });
});

// ───────────── Push notification devices ─────────────
const PushDevice = z.object({
  platform: z.enum(['ios', 'android']),
  token: PushToken,
  previousToken: PushToken.optional(),
});
const MAX_DEVICES_PER_USER = 10;

/** Registers this device for the signed-in user. A token seen on another account moves to this one. */
auth.post('/push-devices', async (c) => {
  const user = requireUser(c);
  await rateLimit(c, 'push-device', { limit: 30, windowSeconds: 3600, key: user.id });
  const input = await body(c, PushDevice);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO push_devices (id, user_id, platform, token, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
       ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform, updated_at = excluded.updated_at`,
    ).bind(newId(), user.id, input.platform, input.token, now),
    // Token rotation keeps a single registration for this phone and leaves other accounts alone.
    c.env.DB.prepare(
      'DELETE FROM push_devices WHERE user_id = ?1 AND platform = ?2 AND token = ?3 AND token != ?4',
    ).bind(user.id, input.platform, input.previousToken ?? null, input.token),
    // Keep only the newest few devices per person.
    c.env.DB.prepare(
      `DELETE FROM push_devices WHERE user_id = ?1 AND id NOT IN
         (SELECT id FROM push_devices WHERE user_id = ?1 ORDER BY updated_at DESC LIMIT ?2)`,
    ).bind(user.id, MAX_DEVICES_PER_USER),
  ]);
  return c.json({ ok: true });
});

// ───────────── Browser notifications (web push) ─────────────
const WebPushInput = z.object({
  endpoint: z.string().trim().url().max(1024),
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{86,88}={0,2}$/),
    auth: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{16,32}={0,2}$/),
  }),
});

/** The server's public VAPID key, or null while browser notifications are not set up. */
auth.get('/web-push/key', (c) =>
  c.json({ publicKey: webPushConfigured(c.env) ? (c.env.VAPID_PUBLIC_KEY as string) : null }),
);

/** Registers this browser for the signed-in user. An endpoint seen on another account moves to this one. */
auth.post('/web-push', async (c) => {
  const user = requireUser(c);
  await rateLimit(c, 'web-push', { limit: 30, windowSeconds: 3600, key: user.id });
  const input = await body(c, WebPushInput);
  if (!isPushEndpoint(input.endpoint)) throw new ApiError('VALIDATION_FAILED');
  const now = Date.now();
  const strip = (v: string) => v.replace(/=+$/, '');
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO web_push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
         auth = excluded.auth, updated_at = excluded.updated_at`,
    ).bind(newId(), user.id, input.endpoint, strip(input.keys.p256dh), strip(input.keys.auth), now),
    c.env.DB.prepare(
      `DELETE FROM web_push_subscriptions WHERE user_id = ?1 AND id NOT IN
         (SELECT id FROM web_push_subscriptions WHERE user_id = ?1 ORDER BY updated_at DESC LIMIT ?2)`,
    ).bind(user.id, MAX_DEVICES_PER_USER),
  ]);
  return c.json({ ok: true });
});

auth.post('/web-push/status', async (c) => {
  const user = requireUser(c);
  const input = await body(c, WebPushInput.pick({ endpoint: true }));
  const active = await c.env.DB.prepare(
    'SELECT 1 FROM web_push_subscriptions WHERE user_id = ?1 AND endpoint = ?2',
  )
    .bind(user.id, input.endpoint)
    .first();
  return c.json({ active: Boolean(active) });
});

/** Stops notifications to this browser. */
auth.post('/web-push/remove', async (c) => {
  const user = requireUser(c);
  const input = await body(c, WebPushInput.pick({ endpoint: true }));
  await c.env.DB.prepare('DELETE FROM web_push_subscriptions WHERE user_id = ?1 AND endpoint = ?2')
    .bind(user.id, input.endpoint)
    .run();
  return c.json({ ok: true });
});

/** Stops pushes to this device (sign-out in the app, or notifications turned off). */
auth.post('/push-devices/remove', async (c) => {
  const user = requireUser(c);
  const input = await body(c, PushDevice.pick({ token: true }));
  await c.env.DB.prepare('DELETE FROM push_devices WHERE user_id = ?1 AND token = ?2')
    .bind(user.id, input.token)
    .run();
  return c.json({ ok: true });
});
