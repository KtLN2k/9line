import { b64url, newId, randomToken, sha256 } from './crypto';
import { inboxAlertStmt } from './inbox';
import { encryptionConfigured, open, seal } from './secretbox';
import type { AppEnv } from './types';

type Bindings = AppEnv['Bindings'];

/**
 * Google Calendar sync. 9line is the source of truth: each job reads the booking as it is now and
 * makes the Google event match it, so jobs can run twice, late or out of order without harm.
 * Event ids are derived from booking ids, so a retry after a lost response can never create a
 * second event (Google answers 409 and we update instead).
 */

/** Calendar scopes are requested only when connecting a calendar, never at sign-in. */
export const CALENDAR_SCOPES = [
  'openid',
  'email',
  // List the calendars the account can write to, so the owner can pick one.
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  // Create, change and delete events on the chosen calendar.
  'https://www.googleapis.com/auth/calendar.events',
  // Create a dedicated "9line" calendar.
  'https://www.googleapis.com/auth/calendar.app.created',
];
const SCOPE_EVENTS = 'https://www.googleapis.com/auth/calendar.events';
const SCOPE_LIST = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const SCOPE_CREATE = 'https://www.googleapis.com/auth/calendar.app.created';

const API = 'https://www.googleapis.com/calendar/v3';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export function googleCalendarConfigured(env: Bindings): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && encryptionConfigured(env));
}

export function calendarCallbackUrl(env: Bindings, origin: string): string {
  const base =
    env.APP_ENV === 'development' || (env.APP_ENV as string) === 'test' ? origin : env.PUBLIC_ORIGIN;
  return `${base}/api/v1/integrations/google/callback`;
}

export async function startCalendarAuthorization(
  env: Bindings,
  redirectUri: string,
  userId: string,
  businessId: string,
  loginHint: string | null,
): Promise<string> {
  const state = randomToken();
  const verifier = randomToken(48);
  const nonce = randomToken(16);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO oauth_states (state_hash, provider, code_verifier, nonce, return_to, expires_at, created_at, purpose, user_id, business_id)
     VALUES (?1, 'google', ?2, ?3, NULL, ?4, ?5, 'calendar', ?6, ?7)`,
  )
    .bind(await sha256(state), verifier, nonce, now + 10 * 60_000, now, userId, businessId)
    .run();
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: CALENDAR_SCOPES.join(' '),
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    // A refresh token is needed to sync while the owner is away; consent guarantees one is issued.
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'false',
  });
  if (loginHint) q.set('login_hint', loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export async function consumeCalendarState(
  env: Bindings,
  state: string,
): Promise<{ verifier: string; nonce: string; userId: string; businessId: string } | null> {
  const row = await env.DB.prepare(
    `DELETE FROM oauth_states WHERE state_hash = ?1 AND provider = 'google' AND purpose = 'calendar' AND expires_at > ?2
     RETURNING code_verifier, nonce, user_id, business_id`,
  )
    .bind(await sha256(state), Date.now())
    .first<{ code_verifier: string; nonce: string; user_id: string | null; business_id: string | null }>();
  if (!row?.user_id || !row.business_id) return null;
  return { verifier: row.code_verifier, nonce: row.nonce, userId: row.user_id, businessId: row.business_id };
}

export interface CalendarGrant {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scope: string;
  email: string | null;
  canChoose: boolean;
  canCreate: boolean;
}

function claimsOf(jwt: string | undefined): Record<string, unknown> {
  try {
    const part = (jwt ?? '').split('.')[1] ?? '';
    const bin = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
  } catch {
    return {};
  }
}

/** Code → tokens. Null when Google refuses or the owner unticked every calendar permission. */
export async function exchangeCalendarCode(
  env: Bindings,
  code: string,
  redirectUri: string,
  verifier: string,
  nonce: string,
): Promise<CalendarGrant | 'scope_denied' | null> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? '',
      client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
  };
  if (!json.access_token || !json.refresh_token) return null;
  const claims = claimsOf(json.id_token);
  if (json.id_token && (claims.aud !== env.GOOGLE_CLIENT_ID || claims.nonce !== nonce)) return null;
  const scopes = new Set((json.scope ?? '').split(' '));
  // Google lets people untick individual permissions on the consent screen.
  const canChoose = scopes.has(SCOPE_EVENTS) && scopes.has(SCOPE_LIST);
  const canCreate = scopes.has(SCOPE_CREATE);
  if (!canChoose && !canCreate) return 'scope_denied';
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
    scope: json.scope ?? '',
    email: typeof claims.email === 'string' ? claims.email.toLowerCase() : null,
    canChoose,
    canCreate,
  };
}

export async function revokeGoogleToken(token: string): Promise<void> {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  }).catch(() => undefined);
}

// ───────────── Connection + access token ─────────────

export interface ConnectionRow {
  id: string;
  business_id: string;
  external_calendar_id: string | null;
  calendar_name: string | null;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expires_at: number | null;
  scope: string | null;
  status: 'active' | 'revoked' | 'error';
  last_error: string | null;
  account_email: string | null;
  last_synced_at: number | null;
}

export const CONNECTION_COLUMNS =
  'id, business_id, external_calendar_id, calendar_name, access_token_enc, refresh_token_enc, token_expires_at, scope, status, last_error, account_email, last_synced_at';

export async function loadConnection(db: D1Database, businessId: string): Promise<ConnectionRow | null> {
  return db
    .prepare(
      `SELECT ${CONNECTION_COLUMNS} FROM calendar_connections
        WHERE business_id = ?1 AND provider = 'google' AND staff_id IS NULL AND status != 'revoked'`,
    )
    .bind(businessId)
    .first<ConnectionRow>();
}

export async function storeGrant(env: Bindings, conn: { id: string }, g: CalendarGrant) {
  return {
    access: await seal(env, g.accessToken, `${conn.id}:access`),
    refresh: await seal(env, g.refreshToken, `${conn.id}:refresh`),
  };
}

export class ReauthRequired extends Error {}
export class GoogleUnavailable extends Error {}

/** A valid access token, refreshed when it expires within a minute. */
export async function accessToken(env: Bindings, conn: ConnectionRow, force = false): Promise<string> {
  if (!force && conn.token_expires_at && conn.token_expires_at > Date.now() + 60_000) {
    const t = await open(env, conn.access_token_enc, `${conn.id}:access`);
    if (t) return t;
  }
  const refresh = await open(env, conn.refresh_token_enc, `${conn.id}:refresh`);
  if (!refresh) throw new ReauthRequired('no refresh token');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? '',
      client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }),
  });
  if (res.status === 400 || res.status === 401) throw new ReauthRequired('refresh refused');
  if (!res.ok) throw new GoogleUnavailable(`token ${res.status}`);
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) throw new GoogleUnavailable('token response');
  const expiresAt = Date.now() + (json.expires_in ?? 3600) * 1000;
  const sealed = await seal(env, json.access_token, `${conn.id}:access`);
  await env.DB.prepare(
    'UPDATE calendar_connections SET access_token_enc = ?2, token_expires_at = ?3, updated_at = ?4 WHERE id = ?1',
  )
    .bind(conn.id, sealed, expiresAt, Date.now())
    .run();
  conn.access_token_enc = sealed;
  conn.token_expires_at = expiresAt;
  return json.access_token;
}

/** Calendar API call with one forced token refresh on 401. */
export async function gapi(
  env: Bindings,
  conn: ConnectionRow,
  method: string,
  path: string,
  bodyJson?: unknown,
): Promise<Response> {
  let token = await accessToken(env, conn);
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(bodyJson === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: bodyJson === undefined ? undefined : JSON.stringify(bodyJson),
    });
    if (res.status !== 401 || attempt === 1) return res;
    token = await accessToken(env, conn, true);
  }
  throw new GoogleUnavailable('unreachable');
}

export interface GoogleCalendarItem {
  id: string;
  summary: string;
  primary: boolean;
}

export async function listWritableCalendars(
  env: Bindings,
  conn: ConnectionRow,
): Promise<GoogleCalendarItem[]> {
  const res = await gapi(env, conn, 'GET', '/users/me/calendarList?minAccessRole=writer&maxResults=100');
  if (res.status === 403) return [];
  if (!res.ok) throw new GoogleUnavailable(`calendarList ${res.status}`);
  const json = (await res.json()) as {
    items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean }[];
  };
  return (json.items ?? []).map((i) => ({
    id: i.id,
    summary: i.summaryOverride ?? i.summary ?? i.id,
    primary: Boolean(i.primary),
  }));
}

export async function createDedicatedCalendar(
  env: Bindings,
  conn: ConnectionRow,
  name: string,
  timeZone: string,
): Promise<GoogleCalendarItem> {
  const res = await gapi(env, conn, 'POST', '/calendars', { summary: name, timeZone });
  if (!res.ok) throw new GoogleUnavailable(`calendars.insert ${res.status}`);
  const json = (await res.json()) as { id: string; summary: string };
  return { id: json.id, summary: json.summary, primary: false };
}

/** Google event ids: base32hex (0-9, a-v), 5–1024 chars. A UUID's hex digits qualify. */
export function eventIdFor(bookingId: string): string {
  return `nl${bookingId.toLowerCase().replace(/[^0-9a-f]/g, '')}`;
}

// ───────────── Sync one booking ─────────────

interface BookingForSync {
  id: string;
  business_id: string;
  starts_at: number;
  ends_at: number;
  status: string;
  updated_at: number;
  service_name: string;
  confirmation_code: string;
  customer_note: string | null;
  customer_name: string;
  phone_e164: string | null;
  timezone: string;
}

export type SyncOutcome =
  | 'sent'
  | 'stale'
  | 'not_configured'
  | 'reauth_required'
  | 'calendar_unavailable'
  | 'provider_error';

export async function syncBookingToGoogle(env: Bindings, bookingId: string): Promise<SyncOutcome> {
  if (!googleCalendarConfigured(env)) return 'not_configured';
  const b = await env.DB.prepare(
    `SELECT bk.id, bk.business_id, bk.starts_at, bk.ends_at, bk.status, bk.updated_at, bk.service_name,
            bk.confirmation_code, bk.customer_note, c.name AS customer_name, c.phone_e164, biz.timezone
       FROM bookings bk JOIN customers c ON c.id = bk.customer_id JOIN businesses biz ON biz.id = bk.business_id
      WHERE bk.id = ?1`,
  )
    .bind(bookingId)
    .first<BookingForSync>();
  if (!b) return 'stale';
  const conn = await loadConnection(env.DB, b.business_id);
  if (!conn || conn.status !== 'active' || !conn.external_calendar_id) return 'stale';
  const map = await env.DB.prepare(
    'SELECT external_event_id, state, synced_version FROM calendar_events WHERE connection_id = ?1 AND booking_id = ?2',
  )
    .bind(conn.id, b.id)
    .first<{ external_event_id: string; state: 'synced' | 'deleted'; synced_version: number | null }>();
  const wantDeleted = b.status === 'canceled';
  // Already in this exact state: nothing to send (dedupes repeated jobs).
  if (map && map.synced_version === b.updated_at && map.state === (wantDeleted ? 'deleted' : 'synced')) {
    return 'sent';
  }
  // No mapping does not prove there is no event: Google may have created it and the response
  // was lost before the mapping was saved. The event id is deterministic, so a canceled booking
  // is always deleted by id; a 404/410 means there was nothing to delete.

  const eventId = map?.external_event_id ?? eventIdFor(b.id);
  const cal = encodeURIComponent(conn.external_calendar_id);
  try {
    if (wantDeleted) {
      const res = await gapi(env, conn, 'DELETE', `/calendars/${cal}/events/${eventId}`);
      // 404/410: already gone, which is the state we want.
      if (!res.ok && res.status !== 404 && res.status !== 410) return await failed(env, conn, res);
    } else {
      const origin = env.PUBLIC_ORIGIN;
      const event = {
        id: eventId,
        summary: `${b.customer_name} · ${b.service_name}`,
        description: [
          `שירות: ${b.service_name}`,
          `לקוח/ה: ${b.customer_name}`,
          b.phone_e164 ? `טלפון: ${b.phone_e164}` : null,
          b.customer_note ? `הערה: ${b.customer_note}` : null,
          `קוד אישור: ${b.confirmation_code}`,
          '',
          `ניהול התור ב-9line: ${origin}/app/bookings?booking=${b.id}`,
        ]
          .filter((l) => l !== null)
          .join('\n'),
        start: { dateTime: new Date(b.starts_at).toISOString(), timeZone: b.timezone },
        end: { dateTime: new Date(b.ends_at).toISOString(), timeZone: b.timezone },
        status: 'confirmed',
        extendedProperties: { private: { nineLineBookingId: b.id } },
        source: { title: '9line', url: `${origin}/app/bookings` },
      };
      let res = await gapi(env, conn, 'PUT', `/calendars/${cal}/events/${eventId}`, event);
      if (res.status === 404) {
        res = await gapi(env, conn, 'POST', `/calendars/${cal}/events`, event);
        // Created by a parallel job between our two calls: update it instead.
        if (res.status === 409)
          res = await gapi(env, conn, 'PUT', `/calendars/${cal}/events/${eventId}`, event);
      }
      if (!res.ok) return await failed(env, conn, res);
    }
  } catch (err) {
    if (err instanceof ReauthRequired) return await markConnection(env, conn.id, 'reauth_required');
    return await failed(env, conn, null);
  }

  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO calendar_events (id, business_id, connection_id, booking_id, external_event_id, last_synced_at, state, synced_version)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       ON CONFLICT (connection_id, booking_id) DO UPDATE SET
         external_event_id = excluded.external_event_id, last_synced_at = excluded.last_synced_at,
         state = excluded.state, synced_version = excluded.synced_version`,
    ).bind(
      newId(),
      b.business_id,
      conn.id,
      b.id,
      eventId,
      now,
      wantDeleted ? 'deleted' : 'synced',
      b.updated_at,
    ),
    env.DB.prepare(
      `UPDATE calendar_connections SET last_synced_at = ?2, last_error = NULL, updated_at = ?2 WHERE id = ?1 AND status = 'active'`,
    ).bind(conn.id, now),
  ]);
  return 'sent';
}

async function markConnection(
  env: Bindings,
  id: string,
  reason: 'reauth_required' | 'calendar_unavailable',
): Promise<SyncOutcome> {
  const now = Date.now();
  // Only the switch from working to broken tells the owner; later failures add nothing.
  const wasActive = await env.DB.prepare(
    `UPDATE calendar_connections SET status = 'error', last_error = ?2, updated_at = ?3 WHERE id = ?1 AND status = 'active'
     RETURNING business_id`,
  )
    .bind(id, reason, now)
    .first<{ business_id: string }>();
  if (wasActive) {
    await inboxAlertStmt(
      env.DB,
      wasActive.business_id,
      reason === 'reauth_required' ? 'calendar_reconnect' : 'calendar_sync_failed',
      now,
    ).run();
  } else {
    await env.DB.prepare(
      `UPDATE calendar_connections SET status = 'error', last_error = ?2, updated_at = ?3 WHERE id = ?1 AND status != 'revoked'`,
    )
      .bind(id, reason, now)
      .run();
  }
  // Nothing can sync until the owner reconnects or picks another calendar; stop the queue for it.
  return reason;
}

/** Rate limits (429, or 403 with a rate/usage reason) and 5xx are retried; lost access is not. */
async function failed(env: Bindings, conn: ConnectionRow, res: Response | null): Promise<SyncOutcome> {
  const status = res?.status ?? 0;
  const text = res ? await res.text().catch(() => '') : '';
  const throttled = status === 429 || (status === 403 && /rateLimit|usageLimit|quota/i.test(text));
  if (!throttled && (status === 403 || status === 404 || status === 410))
    return markConnection(env, conn.id, 'calendar_unavailable');
  await env.DB.prepare('UPDATE calendar_connections SET last_error = ?2, updated_at = ?3 WHERE id = ?1')
    .bind(conn.id, 'sync_failed', Date.now())
    .run();
  return 'provider_error';
}
