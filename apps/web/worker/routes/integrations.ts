import type { GoogleCalendarError, IntegrationsStatus } from '@9line/shared';
import { type Context, Hono } from 'hono';
import { z } from 'zod';
import { auditStmt } from '../lib/audit';
import { enqueueBusinessSync } from '../lib/calendar-sync';
import { newId, randomToken, sha256 } from '../lib/crypto';
import { emailConfigured } from '../lib/email';
import { ApiError } from '../lib/errors';
import {
  type ConnectionRow,
  calendarCallbackUrl,
  consumeCalendarState,
  createDedicatedCalendar,
  exchangeCalendarCode,
  GoogleUnavailable,
  googleCalendarConfigured,
  listWritableCalendars,
  loadConnection,
  ReauthRequired,
  revokeGoogleToken,
  startCalendarAuthorization,
  storeGrant,
} from '../lib/google-calendar';
import { body, defer } from '../lib/http';
import { bookingsFeed } from '../lib/ics';
import { resolveCalendarAlertsStmt } from '../lib/inbox';
import { processOutbox } from '../lib/notify';
import { rateLimit } from '../lib/ratelimit';
import { open } from '../lib/secretbox';
import { requireOwner, requireUser } from '../lib/session';
import type { AppEnv } from '../lib/types';

const SCOPE_EVENTS = 'https://www.googleapis.com/auth/calendar.events';
const SCOPE_LIST = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const SCOPE_CREATE = 'https://www.googleapis.com/auth/calendar.app.created';

function originOf(c: Context<AppEnv>): string {
  const e = c.env.APP_ENV as string;
  return e === 'development' || e === 'test' ? new URL(c.req.url).origin : c.env.PUBLIC_ORIGIN;
}

function feedUrl(c: Context<AppEnv>, token: string): string {
  return `${originOf(c)}/api/v1/feeds/${token}.ics`;
}

function scopesOf(conn: ConnectionRow | null) {
  const s = new Set((conn?.scope ?? '').split(' '));
  return { canChoose: s.has(SCOPE_EVENTS) && s.has(SCOPE_LIST), canCreate: s.has(SCOPE_CREATE) };
}

/** Owner endpoints, mounted on the business router (membership already checked). */
export function registerIntegrations(owner: Hono<AppEnv>, bid: (c: Context<AppEnv>) => string) {
  owner.get('/:businessId/integrations', async (c) => {
    const id = bid(c);
    const [conn, feed, pending] = await Promise.all([
      loadConnection(c.env.DB, id),
      c.env.DB.prepare(
        'SELECT created_at, last_fetched_at, include_details FROM calendar_feeds WHERE business_id = ?1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      )
        .bind(id)
        .first<{ created_at: number; last_fetched_at: number | null; include_details: number }>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM notification_outbox WHERE business_id = ?1 AND channel = 'calendar' AND status IN ('pending','sending')`,
      )
        .bind(id)
        .first<{ n: number }>(),
    ]);
    const configured = googleCalendarConfigured(c.env);
    const state: IntegrationsStatus['google']['state'] = !configured
      ? 'not_configured'
      : !conn
        ? 'disconnected'
        : conn.status === 'error' || conn.last_error
          ? 'error'
          : !conn.external_calendar_id
            ? 'needs_calendar'
            : 'connected';
    const status: IntegrationsStatus = {
      google: {
        state,
        error: (conn?.last_error as GoogleCalendarError) ?? null,
        accountEmail: conn?.account_email ?? null,
        calendarName: conn?.calendar_name ?? null,
        lastSyncedAt: conn?.last_synced_at ?? null,
        pending: pending?.n ?? 0,
        ...scopesOf(conn),
      },
      feed: {
        active: Boolean(feed),
        createdAt: feed?.created_at ?? null,
        lastFetchedAt: feed?.last_fetched_at ?? null,
        includeDetails: feed?.include_details === 1,
      },
      email: { configured: emailConfigured(c.env) },
    };
    return c.json(status);
  });

  // ───── Google Calendar ─────
  owner.post('/:businessId/integrations/google/start', async (c) => {
    requireOwner(c);
    const user = requireUser(c);
    if (!googleCalendarConfigured(c.env))
      throw new ApiError('BUSINESS_RULE', 'החיבור ליומן Google עדיין לא הוגדר במערכת.');
    await rateLimit(c, 'gcal-start', { limit: 20, windowSeconds: 900, key: user.id });
    const conn = await loadConnection(c.env.DB, bid(c));
    const url = await startCalendarAuthorization(
      c.env,
      calendarCallbackUrl(c.env, new URL(c.req.url).origin),
      user.id,
      bid(c),
      conn?.account_email ?? null,
    );
    return c.json({ url });
  });

  owner.get('/:businessId/integrations/google/calendars', async (c) => {
    requireOwner(c);
    const conn = await activeConnection(c);
    if (!scopesOf(conn).canChoose) return c.json({ calendars: [] });
    const calendars = await google(c, conn, () => listWritableCalendars(c.env, conn));
    return c.json({ calendars });
  });

  owner.post('/:businessId/integrations/google/calendar', async (c) => {
    requireOwner(c);
    const user = requireUser(c);
    const input = await body(
      c,
      z.union([z.object({ create: z.literal(true) }), z.object({ calendarId: z.string().min(1).max(300) })]),
    );
    const conn = await activeConnection(c);
    const business = await c.env.DB.prepare('SELECT name, timezone FROM businesses WHERE id = ?1')
      .bind(bid(c))
      .first<{ name: string; timezone: string }>();
    if (!business) throw new ApiError('NOT_FOUND');
    let chosen: { id: string; summary: string };
    if ('create' in input) {
      if (!scopesOf(conn).canCreate) throw new ApiError('FORBIDDEN');
      chosen = await google(c, conn, () =>
        createDedicatedCalendar(c.env, conn, `${business.name} · 9line`, business.timezone),
      );
    } else {
      if (!scopesOf(conn).canChoose) throw new ApiError('FORBIDDEN');
      const list = await google(c, conn, () => listWritableCalendars(c.env, conn));
      const found = list.find((x) => x.id === input.calendarId);
      if (!found) throw new ApiError('VALIDATION_FAILED', undefined, { calendarId: 'invalid' });
      chosen = found;
    }
    const now = Date.now();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE calendar_connections SET external_calendar_id = ?2, calendar_name = ?3, status = 'active', last_error = NULL, updated_at = ?4 WHERE id = ?1`,
      ).bind(conn.id, chosen.id, chosen.summary, now),
      resolveCalendarAlertsStmt(c.env.DB, bid(c), now),
      auditStmt(c.env.DB, 'integration.google_calendar_chosen', {
        actorUserId: user.id,
        businessId: bid(c),
        targetType: 'calendar_connection',
        targetId: conn.id,
        data: { created: 'create' in input },
      }),
    ];
    // A different calendar starts a fresh mapping; events already written stay where they are.
    if (conn.external_calendar_id && conn.external_calendar_id !== chosen.id)
      stmts.unshift(c.env.DB.prepare('DELETE FROM calendar_events WHERE connection_id = ?1').bind(conn.id));
    await c.env.DB.batch(stmts);
    const queued = await enqueueBusinessSync(c.env.DB, bid(c), now);
    defer(c, processOutbox(c.env, 25));
    return c.json({ ok: true, calendarName: chosen.summary, queued });
  });

  owner.post('/:businessId/integrations/google/sync', async (c) => {
    requireOwner(c);
    const conn = await loadConnection(c.env.DB, bid(c));
    if (!conn?.external_calendar_id) throw new ApiError('BUSINESS_RULE', 'קודם צריך לבחור יומן.');
    if (conn.status === 'error' && conn.last_error === 'reauth_required')
      throw new ApiError('BUSINESS_RULE', 'צריך לחבר מחדש את חשבון Google.');
    await rateLimit(c, 'gcal-sync', { limit: 10, windowSeconds: 600, key: bid(c) });
    const now = Date.now();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE calendar_connections SET status = 'active', last_error = NULL, updated_at = ?2 WHERE id = ?1`,
      ).bind(conn.id, now),
      resolveCalendarAlertsStmt(c.env.DB, bid(c), now),
    ]);
    const queued = await enqueueBusinessSync(c.env.DB, bid(c), now);
    defer(c, processOutbox(c.env, 25));
    return c.json({ ok: true, queued });
  });

  owner.delete('/:businessId/integrations/google', async (c) => {
    requireOwner(c);
    const user = requireUser(c);
    const conn = await loadConnection(c.env.DB, bid(c));
    if (!conn) return c.json({ ok: true });
    const refresh = await open(c.env, conn.refresh_token_enc, `${conn.id}:refresh`);
    const now = Date.now();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE calendar_connections SET status = 'revoked', access_token_enc = NULL, refresh_token_enc = NULL,
                token_expires_at = NULL, updated_at = ?2 WHERE id = ?1`,
      ).bind(conn.id, now),
      resolveCalendarAlertsStmt(c.env.DB, bid(c), now),
      c.env.DB.prepare(
        `UPDATE notification_outbox SET status = 'canceled', last_error = 'disconnected', updated_at = ?2
          WHERE business_id = ?1 AND channel = 'calendar' AND status = 'pending'`,
      ).bind(bid(c), now),
      auditStmt(c.env.DB, 'integration.google_calendar_disconnected', {
        actorUserId: user.id,
        businessId: bid(c),
        targetType: 'calendar_connection',
        targetId: conn.id,
      }),
    ]);
    // Tell Google too, so the grant disappears from the owner's Google account.
    if (refresh) defer(c, revokeGoogleToken(refresh));
    return c.json({ ok: true });
  });

  // ───── Calendar feed (Apple Calendar and any ICS client) ─────
  /** Create or renew the private feed link. The old link stops working at once. */
  owner.post('/:businessId/integrations/feed', async (c) => {
    requireOwner(c);
    const user = requireUser(c);
    await rateLimit(c, 'feed-renew', { limit: 20, windowSeconds: 3600, key: bid(c) });
    const token = randomToken();
    const now = Date.now();
    const feedId = newId();
    await c.env.DB.batch([
      // A renewed link keeps the owner's privacy choice; a first link is private.
      c.env.DB.prepare(
        `INSERT INTO calendar_feeds (id, business_id, token_hash, created_by, created_at, include_details)
         VALUES (?1, ?2, ?3, ?4, ?5, COALESCE((SELECT include_details FROM calendar_feeds
           WHERE business_id = ?2 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1), 0))`,
      ).bind(feedId, bid(c), await sha256(token), user.id, now),
      c.env.DB.prepare(
        'UPDATE calendar_feeds SET revoked_at = ?2 WHERE business_id = ?1 AND revoked_at IS NULL AND id != ?3',
      ).bind(bid(c), now, feedId),
      auditStmt(c.env.DB, 'integration.calendar_feed_created', {
        actorUserId: user.id,
        businessId: bid(c),
        targetType: 'business',
        targetId: bid(c),
      }),
    ]);
    // Only the hash is stored: this response is the one time the link can be shown.
    return c.json({ url: feedUrl(c, token), createdAt: now });
  });

  /** Whether events in the feed carry customer names, phones and notes (off by default). */
  owner.patch('/:businessId/integrations/feed', async (c) => {
    requireOwner(c);
    const user = requireUser(c);
    const { includeDetails } = await body(c, z.object({ includeDetails: z.boolean() }));
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE calendar_feeds SET include_details = ?2 WHERE business_id = ?1 AND revoked_at IS NULL',
      ).bind(bid(c), includeDetails ? 1 : 0),
      auditStmt(c.env.DB, 'integration.calendar_feed_privacy', {
        actorUserId: user.id,
        businessId: bid(c),
        targetType: 'business',
        targetId: bid(c),
        data: { includeDetails },
      }),
    ]);
    if (!r?.meta.changes) throw new ApiError('NOT_FOUND');
    return c.json({ ok: true, includeDetails });
  });

  owner.delete('/:businessId/integrations/feed', async (c) => {
    requireOwner(c);
    const user = requireUser(c);
    const now = Date.now();
    await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE calendar_feeds SET revoked_at = ?2 WHERE business_id = ?1 AND revoked_at IS NULL',
      ).bind(bid(c), now),
      auditStmt(c.env.DB, 'integration.calendar_feed_revoked', {
        actorUserId: user.id,
        businessId: bid(c),
        targetType: 'business',
        targetId: bid(c),
      }),
    ]);
    return c.json({ ok: true });
  });

  async function activeConnection(c: Context<AppEnv>): Promise<ConnectionRow> {
    const conn = await loadConnection(c.env.DB, bid(c));
    if (!conn || (conn.status === 'error' && conn.last_error === 'reauth_required'))
      throw new ApiError('BUSINESS_RULE', 'צריך לחבר את חשבון Google מחדש.');
    return conn;
  }
}

async function google<T>(c: Context<AppEnv>, conn: ConnectionRow, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof ReauthRequired) {
      await c.env.DB.prepare(
        `UPDATE calendar_connections SET status = 'error', last_error = 'reauth_required', updated_at = ?2 WHERE id = ?1`,
      )
        .bind(conn.id, Date.now())
        .run();
      throw new ApiError('BUSINESS_RULE', 'Google ביטלה את ההרשאה. צריך לחבר את החשבון מחדש.');
    }
    if (err instanceof GoogleUnavailable)
      throw new ApiError('BUSINESS_RULE', 'לא הצלחנו להתחבר ל-Google כרגע. נסו שוב בעוד רגע.');
    throw err;
  }
}

// ───────────── Public: OAuth callback and the feed ─────────────
export const integrationsPublic = new Hono<AppEnv>();

const done = (c: Context<AppEnv>, result: string) => c.redirect(`/app/integrations?google=${result}`, 302);

/**
 * Google returns here after consent. The signed-in user must be the one who started the flow
 * (state is single-use and bound to user + business), and still own that business.
 */
integrationsPublic.get('/integrations/google/callback', async (c) => {
  if (!googleCalendarConfigured(c.env)) return done(c, 'not_configured');
  const state = c.req.query('state');
  const code = c.req.query('code');
  if (!state) return done(c, 'failed');
  const stored = await consumeCalendarState(c.env, state);
  if (!stored) return done(c, 'expired');
  if (c.req.query('error')) return done(c, 'denied');
  const user = c.get('user');
  if (!user || user.id !== stored.userId) return done(c, 'failed');
  const member = await c.env.DB.prepare(
    `SELECT 1 AS ok FROM memberships WHERE user_id = ?1 AND business_id = ?2 AND role = 'business_owner'`,
  )
    .bind(user.id, stored.businessId)
    .first();
  if (!member || !code) return done(c, 'failed');
  const grant = await exchangeCalendarCode(
    c.env,
    code,
    calendarCallbackUrl(c.env, new URL(c.req.url).origin),
    stored.verifier,
    stored.nonce,
  );
  if (grant === 'scope_denied') return done(c, 'scope_denied');
  if (!grant) return done(c, 'failed');

  const now = Date.now();
  const existing = await loadConnection(c.env.DB, stored.businessId);
  const id = existing?.id ?? newId();
  const sealed = await storeGrant(c.env, { id }, grant);
  const sameAccount = existing && existing.account_email && existing.account_email === grant.email;
  const keepCalendar = Boolean(sameAccount && existing?.external_calendar_id);
  const stmts: D1PreparedStatement[] = [];
  if (existing) {
    if (!sameAccount)
      stmts.push(c.env.DB.prepare('DELETE FROM calendar_events WHERE connection_id = ?1').bind(id));
    stmts.push(
      c.env.DB.prepare(
        `UPDATE calendar_connections SET access_token_enc = ?2, refresh_token_enc = ?3, token_expires_at = ?4, scope = ?5,
                account_email = ?6, status = 'active', last_error = NULL, connected_by = ?7, updated_at = ?8,
                external_calendar_id = CASE WHEN ?9 THEN external_calendar_id ELSE NULL END,
                calendar_name = CASE WHEN ?9 THEN calendar_name ELSE NULL END
          WHERE id = ?1`,
      ).bind(
        id,
        sealed.access,
        sealed.refresh,
        grant.expiresAt,
        grant.scope,
        grant.email,
        user.id,
        now,
        keepCalendar ? 1 : 0,
      ),
    );
  } else {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO calendar_connections (id, business_id, staff_id, provider, access_token_enc, refresh_token_enc, token_expires_at,
                scope, status, account_email, connected_by, created_at, updated_at)
         VALUES (?1, ?2, NULL, 'google', ?3, ?4, ?5, ?6, 'active', ?7, ?8, ?9, ?9)`,
      ).bind(
        id,
        stored.businessId,
        sealed.access,
        sealed.refresh,
        grant.expiresAt,
        grant.scope,
        grant.email,
        user.id,
        now,
      ),
    );
  }
  stmts.push(
    resolveCalendarAlertsStmt(c.env.DB, stored.businessId, now),
    auditStmt(c.env.DB, 'integration.google_calendar_connected', {
      actorUserId: user.id,
      businessId: stored.businessId,
      targetType: 'calendar_connection',
      targetId: id,
    }),
  );
  await c.env.DB.batch(stmts);
  if (keepCalendar) {
    await enqueueBusinessSync(c.env.DB, stored.businessId, now);
    defer(c, processOutbox(c.env, 25));
    return done(c, 'reconnected');
  }
  return done(c, 'choose');
});

/** The subscription feed. The token is the only credential; responses are private and short-lived. */
integrationsPublic.get('/feeds/:file', async (c) => {
  const token = c.req.param('file').replace(/\.ics$/, '');
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) throw new ApiError('NOT_FOUND');
  await rateLimit(c, 'feed', { limit: 120, windowSeconds: 3600, key: token });
  const feed = await c.env.DB.prepare(
    `SELECT f.id, f.business_id, f.last_fetched_at, f.include_details, b.name, b.timezone FROM calendar_feeds f
       JOIN businesses b ON b.id = f.business_id
      WHERE f.token_hash = ?1 AND f.revoked_at IS NULL AND b.status != 'closed'`,
  )
    .bind(await sha256(token))
    .first<{
      id: string;
      business_id: string;
      last_fetched_at: number | null;
      include_details: number;
      name: string;
      timezone: string;
    }>();
  if (!feed) throw new ApiError('NOT_FOUND');
  const details = feed.include_details === 1;
  const now = Date.now();
  const { results } = await c.env.DB.prepare(
    `SELECT bk.id, bk.starts_at, bk.ends_at, bk.created_at, bk.updated_at, bk.service_name, bk.confirmation_code,
            bk.customer_note, c.name AS customer_name, c.phone_e164,
            (SELECT COUNT(*) FROM booking_events e WHERE e.booking_id = bk.id AND e.type != 'created') AS sequence
       FROM bookings bk JOIN customers c ON c.id = bk.customer_id
      WHERE bk.business_id = ?1 AND bk.status != 'canceled' AND bk.starts_at >= ?2 AND bk.starts_at < ?3
      ORDER BY bk.starts_at LIMIT 3000`,
  )
    .bind(feed.business_id, now - 60 * 86_400_000, now + 400 * 86_400_000)
    .all<{
      id: string;
      starts_at: number;
      ends_at: number;
      created_at: number;
      updated_at: number;
      service_name: string;
      confirmation_code: string;
      customer_note: string | null;
      customer_name: string;
      phone_e164: string | null;
      sequence: number;
    }>();
  const origin = originOf(c);
  const ics = bookingsFeed({
    name: `${feed.name} · 9line`,
    timeZone: feed.timezone,
    events: results.map((b) => ({
      id: b.id,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
      sequence: b.sequence,
      // Private by default: a leaked link then shows only that the slot is taken, and by what.
      title: details ? `${b.customer_name} · ${b.service_name}` : `תור · ${b.service_name}`,
      description: details
        ? [
            `שירות: ${b.service_name}`,
            b.phone_e164 ? `טלפון: ${b.phone_e164}` : '',
            b.customer_note ? `הערה: ${b.customer_note}` : '',
            `קוד אישור: ${b.confirmation_code}`,
          ]
            .filter(Boolean)
            .join('\n')
        : `שירות: ${b.service_name}\nפרטי הלקוח מופיעים במערכת הניהול של 9line.`,
      url: `${origin}/app/bookings?booking=${b.id}`,
    })),
  });
  // Record fetches at most every 10 minutes (shown as "last checked by your calendar").
  if (!feed.last_fetched_at || now - feed.last_fetched_at > 10 * 60_000) {
    defer(
      c,
      c.env.DB.prepare('UPDATE calendar_feeds SET last_fetched_at = ?2 WHERE id = ?1')
        .bind(feed.id, now)
        .run(),
    );
  }
  return c.body(ics, 200, {
    'content-type': 'text/calendar; charset=utf-8',
    'content-disposition': 'inline; filename="9line.ics"',
    'cache-control': 'private, max-age=300',
    'x-robots-tag': 'noindex',
  });
});
