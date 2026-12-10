import { env } from 'cloudflare:workers';
import type { IntegrationsStatus } from '@9line/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventIdFor } from '../worker/lib/google-calendar';
import { bookingsFeed } from '../worker/lib/ics';
import { processOutbox } from '../worker/lib/notify';
import { Client, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const SECRETS: TestEnv = {
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  // 32 bytes, base64. Test value only.
  TOKEN_ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
};
const fullEnv = () => ({ ...env, ...SECRETS }) as typeof env & TestEnv;

const SCOPES =
  'openid email https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.app.created';

interface FakeEvent {
  id: string;
  summary: string;
  start: { dateTime: string };
  status: string;
}

/** In-memory Google: OAuth token endpoint + the Calendar API calls 9line makes. No real network. */
class FakeGoogle {
  nonce = '';
  scope = SCOPES;
  email = 'owner@gmail.example';
  refreshRevoked = false;
  failNext = 0;
  /** Store the next created event, then answer 503: the response is lost on the way back. */
  loseNextCreate = false;
  calls: string[] = [];
  revoked: string[] = [];
  calendars = new Map<string, { summary: string; primary?: boolean }>([
    ['primary-id', { summary: 'היומן שלי', primary: true }],
    ['team-id', { summary: 'צוות' }],
  ]);
  events = new Map<string, FakeEvent>();
  access = 0;

  jwt(claims: Record<string, unknown>) {
    const b = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
    return `${b({ alg: 'none' })}.${b(claims)}.sig`;
  }

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method ?? 'GET';
    this.calls.push(`${method} ${url.host}${url.pathname}`);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (url.host === 'oauth2.googleapis.com' && url.pathname === '/token') {
      const form = new URLSearchParams(String(init?.body));
      if (form.get('grant_type') === 'refresh_token') {
        if (this.refreshRevoked) return json({ error: 'invalid_grant' }, 400);
        return json({ access_token: `ya29.access-${++this.access}`, expires_in: 3600 });
      }
      return json({
        access_token: `ya29.access-${++this.access}`,
        refresh_token: '1//refresh-secret',
        expires_in: 3600,
        scope: this.scope,
        id_token: this.jwt({ aud: SECRETS.GOOGLE_CLIENT_ID, nonce: this.nonce, email: this.email }),
      });
    }
    if (url.host === 'oauth2.googleapis.com' && url.pathname === '/revoke') {
      this.revoked.push(url.searchParams.get('token') ?? '');
      return new Response(null, { status: 200 });
    }
    if (url.host !== 'www.googleapis.com') throw new Error(`unexpected request to ${url.host}`);
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    if (!auth.startsWith('Bearer ya29.')) return json({ error: 'unauthenticated' }, 401);
    if (this.failNext > 0) {
      this.failNext--;
      return json({ error: { message: 'backend error' } }, 503);
    }
    const path = url.pathname.replace('/calendar/v3', '');
    if (method === 'GET' && path === '/users/me/calendarList') {
      return json({
        items: [...this.calendars].map(([id, c]) => ({ id, summary: c.summary, primary: c.primary })),
      });
    }
    if (method === 'POST' && path === '/calendars') {
      const body = JSON.parse(String(init?.body)) as { summary: string };
      const id = `created-${this.calendars.size}@group.calendar.google.com`;
      this.calendars.set(id, { summary: body.summary });
      return json({ id, summary: body.summary });
    }
    const m = path.match(/^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
    if (!m) return json({ error: 'not found' }, 404);
    const cal = decodeURIComponent(m[1] ?? '');
    if (!this.calendars.has(cal)) return json({ error: 'not found' }, 404);
    const key = (id: string) => `${cal}/${id}`;
    if (method === 'POST') {
      const ev = JSON.parse(String(init?.body)) as FakeEvent;
      if (this.events.has(key(ev.id))) return json({ error: 'duplicate' }, 409);
      this.events.set(key(ev.id), ev);
      if (this.loseNextCreate) {
        this.loseNextCreate = false;
        return json({ error: { message: 'backend error' } }, 503);
      }
      return json(ev);
    }
    const id = m[2] ?? '';
    if (method === 'PUT') {
      if (!this.events.has(key(id))) return json({ error: 'not found' }, 404);
      const ev = JSON.parse(String(init?.body)) as FakeEvent;
      this.events.set(key(id), ev);
      return json(ev);
    }
    if (method === 'DELETE') {
      const ev = this.events.get(key(id));
      // Google: 404 for an id it never had, 410 for one already deleted.
      if (!ev) return json({ error: 'not found' }, 404);
      if (ev.status === 'cancelled') return json({ error: 'gone' }, 410);
      ev.status = 'cancelled';
      return new Response(null, { status: 204 });
    }
    return json({ error: 'unsupported' }, 400);
  };

  live() {
    return [...this.events.values()].filter((e) => e.status !== 'cancelled');
  }
}

/** Run due calendar jobs until none are left. Retries are made due at once. */
async function drain(maxRuns = 10) {
  for (let i = 0; i < maxRuns; i++) {
    await env.DB.prepare(
      `UPDATE notification_outbox SET run_at = 0 WHERE channel = 'calendar' AND status = 'pending'`,
    ).run();
    await processOutbox(fullEnv(), 50);
    const left = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox WHERE channel = 'calendar' AND status IN ('pending','sending')`,
    ).first<{ n: number }>();
    if (!left?.n) return;
  }
}

async function status(c: Client, businessId: string) {
  return (await (await c.get(`/api/v1/biz/${businessId}/integrations`)).json()) as IntegrationsStatus;
}

/** Start the flow, then come back from "Google" with a code. */
async function connect(c: Client, businessId: string, fake: FakeGoogle) {
  const start = await c.post(`/api/v1/biz/${businessId}/integrations/google/start`);
  expect(start.status).toBe(200);
  const url = new URL(((await start.json()) as { url: string }).url);
  fake.nonce = url.searchParams.get('nonce') ?? '';
  const state = url.searchParams.get('state') ?? '';
  return { url, state, back: () => c.get(`/api/v1/integrations/google/callback?code=code-1&state=${state}`) };
}

async function manualBooking(biz: Awaited<ReturnType<typeof setupBusiness>>, startsAt: number, name: string) {
  const res = await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings`, {
    serviceId: biz.serviceId,
    startsAt,
    name,
    phone: '052-7654321',
    allowOutsideHours: true,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

function tenAm(daysAhead: number) {
  const [y, m, d] = localDatePlus(daysAhead).split('-').map(Number) as [number, number, number];
  // 10:00 Israel time is 08:00 UTC in winter, 07:00 in summer: only whole hours matter here.
  return Date.UTC(y, m - 1, d, 8, 0, 0);
}

describe('Google Calendar sync', () => {
  let fake: FakeGoogle;
  beforeEach(() => {
    fake = new FakeGoogle();
    vi.stubGlobal('fetch', fake.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is honest when 9line has no Google credentials', async () => {
    const biz = await setupBusiness('gcal-not-configured');
    const s = await status(biz.client, biz.businessId);
    expect(s.google.state).toBe('not_configured');
    expect(s.feed.active).toBe(false);
    expect(s.email.configured).toBe(false);
    expect((await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/start`)).status).toBe(
      422,
    );
    expect(fake.calls).toEqual([]);
  });

  it('connects with separate calendar scopes, stores tokens encrypted, and needs a calendar first', async () => {
    const biz = await setupBusiness('gcal-connect');
    biz.client.env = SECRETS;
    expect((await status(biz.client, biz.businessId)).google.state).toBe('disconnected');
    const { url, back } = await connect(biz.client, biz.businessId, fake);
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('scope')).toContain('calendar.events');
    expect(url.searchParams.get('scope')).not.toContain('profile');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost/api/v1/integrations/google/callback');

    const res = await back();
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/app/integrations?google=choose');
    // Connected account, but nothing syncs until a calendar is chosen: not shown as active.
    const s = await status(biz.client, biz.businessId);
    expect(s.google.state).toBe('needs_calendar');
    expect(s.google.accountEmail).toBe('owner@gmail.example');
    const row = await env.DB.prepare(
      `SELECT access_token_enc, refresh_token_enc FROM calendar_connections WHERE business_id = ?1`,
    )
      .bind(biz.businessId)
      .first<{ access_token_enc: string; refresh_token_enc: string }>();
    expect(row?.refresh_token_enc).toMatch(/^v1\./);
    expect(row?.refresh_token_enc).not.toContain('refresh-secret');
    expect(row?.access_token_enc).not.toContain('ya29');

    // The state is single-use.
    expect((await back()).headers.get('location')).toBe('/app/integrations?google=expired');
  });

  it('refuses a callback from another signed-in user, and the login flow cannot use a calendar state', async () => {
    const biz = await setupBusiness('gcal-tenant-a');
    biz.client.env = SECRETS;
    const other = await setupBusiness('gcal-tenant-b');
    other.client.env = SECRETS;
    const { state } = await connect(biz.client, biz.businessId, fake);
    const stolen = await other.client.get(`/api/v1/integrations/google/callback?code=x&state=${state}`);
    expect(stolen.headers.get('location')).toBe('/app/integrations?google=failed');
    expect((await status(biz.client, biz.businessId)).google.state).toBe('disconnected');
    // Another business's owner cannot read or change this business's integrations.
    expect((await other.client.get(`/api/v1/biz/${biz.businessId}/integrations`)).status).toBe(404);
    expect((await other.client.post(`/api/v1/biz/${biz.businessId}/integrations/feed`)).status).toBe(404);
    // A calendar state is not accepted by the sign-in callback.
    const again = await connect(biz.client, biz.businessId, fake);
    const login = await new Client().get(`/api/v1/auth/oauth/google/callback?code=x&state=${again.state}`);
    expect(login.headers.get('location')).toBe('/login?oauth=expired');
  });

  it('syncs create, reschedule and cancel to one event, without duplicates, with retries', async () => {
    const biz = await setupBusiness('gcal-sync');
    biz.client.env = SECRETS;
    await (await connect(biz.client, biz.businessId, fake)).back();
    const list = (await (
      await biz.client.get(`/api/v1/biz/${biz.businessId}/integrations/google/calendars`)
    ).json()) as {
      calendars: { id: string }[];
    };
    expect(list.calendars.map((c) => c.id)).toEqual(['primary-id', 'team-id']);
    // A calendar that is not in the account's list is refused.
    expect(
      (
        await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/calendar`, {
          calendarId: 'nope',
        })
      ).status,
    ).toBe(400);
    const chosen = await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/calendar`, {
      create: true,
    });
    expect(chosen.status).toBe(200);
    expect(((await chosen.json()) as { calendarName: string }).calendarName).toContain('9line');
    expect((await status(biz.client, biz.businessId)).google.state).toBe('connected');

    const startsAt = tenAm(4);
    const bookingId = await manualBooking(biz, startsAt, 'דנה לוי');
    await drain();
    expect(fake.live()).toHaveLength(1);
    const [event] = fake.live();
    expect(event?.id).toBe(eventIdFor(bookingId));
    expect(event?.id).toMatch(/^[0-9a-v]{5,1024}$/);
    expect(event?.summary).toContain('דנה לוי');
    const s = await status(biz.client, biz.businessId);
    expect(s.google.lastSyncedAt).toBeGreaterThan(0);
    expect(s.google.pending).toBe(0);

    // "Sync now" again: the event is already up to date, so Google is not called for it.
    const before = fake.calls.length;
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/sync`);
    await drain();
    expect(fake.calls.slice(before).filter((c) => c.includes('/events'))).toEqual([]);

    // Reschedule: the same event moves.
    const moved = startsAt + 2 * 3_600_000;
    expect(
      (
        await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${bookingId}/reschedule`, {
          startsAt: moved,
        })
      ).status,
    ).toBe(200);
    await drain();
    expect(fake.live()).toHaveLength(1);
    expect(new Date(fake.live()[0]?.start.dateTime ?? 0).getTime()).toBe(moved);

    // Google is down twice: the job retries with backoff, then the cancel goes through.
    fake.failNext = 2;
    expect(
      (
        await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${bookingId}/status`, {
          status: 'canceled',
        })
      ).status,
    ).toBe(200);
    await drain();
    expect(fake.live()).toHaveLength(0);
    expect(fake.events.size).toBe(1);
    const map = await env.DB.prepare('SELECT state FROM calendar_events WHERE booking_id = ?1')
      .bind(bookingId)
      .first<{ state: string }>();
    expect(map?.state).toBe('deleted');
    expect((await status(biz.client, biz.businessId)).google.state).toBe('connected');

    // A response lost after Google created the event: the retry updates it, never a second copy.
    const second = await manualBooking(biz, tenAm(5), 'נועה כהן');
    await drain();
    await env.DB.prepare('DELETE FROM calendar_events WHERE booking_id = ?1').bind(second).run();
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/sync`);
    await drain();
    expect(fake.live()).toHaveLength(1);
  });

  it('deletes the event of a canceled booking even when the create response was lost', async () => {
    const biz = await setupBusiness('gcal-lost-create');
    biz.client.env = SECRETS;
    await (await connect(biz.client, biz.businessId, fake)).back();
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/calendar`, {
      calendarId: 'team-id',
    });
    await drain();
    // Google stores the event, but 9line never sees the answer: no local mapping is saved.
    fake.loseNextCreate = true;
    const bookingId = await manualBooking(biz, tenAm(9), 'תגובה שאבדה');
    // The booking request runs the job in the background; wait until that attempt has failed.
    for (let i = 0; i < 50; i++) {
      await processOutbox(fullEnv(), 50);
      const job = await env.DB.prepare(
        `SELECT status, last_error FROM notification_outbox WHERE booking_id = ?1 AND channel = 'calendar'`,
      )
        .bind(bookingId)
        .first<{ status: string; last_error: string | null }>();
      if (job?.status === 'pending' && job.last_error === 'provider_error') break;
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(fake.live()).toHaveLength(1);
    const mapped = await env.DB.prepare('SELECT COUNT(*) AS n FROM calendar_events WHERE booking_id = ?1')
      .bind(bookingId)
      .first<{ n: number }>();
    expect(mapped?.n).toBe(0);

    // Canceled before the retry: the event is found by its deterministic id and deleted.
    await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${bookingId}/status`, {
      status: 'canceled',
    });
    await drain();
    expect(fake.live()).toHaveLength(0);
    expect(fake.events.size).toBe(1);
    expect(fake.calls).toContain(
      `DELETE www.googleapis.com/calendar/v3/calendars/team-id/events/${eventIdFor(bookingId)}`,
    );
    const map = await env.DB.prepare('SELECT state FROM calendar_events WHERE booking_id = ?1')
      .bind(bookingId)
      .first<{ state: string }>();
    expect(map?.state).toBe('deleted');

    // Repeated jobs for the same canceled booking are no-ops (410 / already deleted).
    const calls = fake.calls.length;
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/sync`);
    await drain();
    expect(fake.calls.slice(calls).filter((c) => c.includes('/events'))).toEqual([]);

    // A booking canceled before any event existed: 404 counts as deleted, nothing is created.
    const never = await manualBooking(biz, tenAm(10), 'בלי אירוע');
    await env.DB.prepare(`DELETE FROM notification_outbox WHERE booking_id = ?1`).bind(never).run();
    await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${never}/status`, { status: 'canceled' });
    await drain();
    expect(fake.live()).toHaveLength(0);
    expect(fake.events.has(`team-id/${eventIdFor(never)}`)).toBe(false);
    const outbox = await env.DB.prepare(
      `SELECT status FROM notification_outbox WHERE booking_id = ?1 AND channel = 'calendar'`,
    )
      .bind(never)
      .all<{ status: string }>();
    expect(outbox.results.map((r) => r.status)).toEqual(['sent']);
  });

  it('resyncs businesses with more than 1,000 bookings in bounded pages', { timeout: 120_000 }, async () => {
    const biz = await setupBusiness('gcal-large');
    biz.client.env = SECRETS;
    await (await connect(biz.client, biz.businessId, fake)).back();
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/calendar`, {
      calendarId: 'team-id',
    });
    const seed = await manualBooking(biz, tenAm(2), 'לקוח קבוע');
    await drain();
    expect(fake.live()).toHaveLength(1);
    const conn = await env.DB.prepare(
      `SELECT id FROM calendar_connections WHERE business_id = ?1 AND status = 'active'`,
    )
      .bind(biz.businessId)
      .first<{ id: string }>();
    const clone = (prefix: string, count: number, firstStart: number, updatedAt: number) =>
      env.DB.prepare(
        `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ?2)
         INSERT INTO bookings (id, business_id, confirmation_code, customer_id, staff_id, service_id, service_name,
                               price_agorot, duration_minutes, starts_at, ends_at, status, source, created_at, updated_at)
         SELECT lower(hex(randomblob(16))), b.business_id, ?3 || n, b.customer_id, b.staff_id, b.service_id, b.service_name,
                b.price_agorot, b.duration_minutes, ?4 + n * 3600000, ?4 + n * 3600000 + 1800000, 'confirmed', 'manual', ?5, ?5
           FROM seq, bookings b WHERE b.id = ?1`,
      )
        .bind(seed, count, prefix, firstStart, updatedAt)
        .run();
    // 1,100 past appointments already on the calendar, oldest first in start order …
    const past = Date.now() - 200 * 86_400_000;
    // Lower-case prefixes: real confirmation codes are upper-case, so the seed never matches.
    await clone('h-', 1100, past, 1);
    await env.DB.prepare(
      `INSERT INTO calendar_events (id, business_id, connection_id, booking_id, external_event_id, last_synced_at, state, synced_version)
       SELECT lower(hex(randomblob(16))), business_id, ?2, id, 'nl' || id, 1, 'synced', updated_at
         FROM bookings WHERE business_id = ?1 AND confirmation_code LIKE 'h-%'`,
    )
      .bind(biz.businessId, conn?.id)
      .run();
    // … three of them edited while the connection was down, and 60 upcoming ones never synced.
    await env.DB.prepare(
      `UPDATE bookings SET updated_at = 2 WHERE business_id = ?1 AND confirmation_code IN ('h-1', 'h-500', 'h-1100')`,
    )
      .bind(biz.businessId)
      .run();
    await clone('u-', 60, tenAm(20), Date.now());

    const res = await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/sync`);
    expect(((await res.json()) as { queued: number }).queued).toBe(63);
    await drain(50);

    const left = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM bookings bk
         LEFT JOIN calendar_events ce ON ce.booking_id = bk.id AND ce.connection_id = ?2
        WHERE bk.business_id = ?1 AND (ce.id IS NULL OR ce.synced_version IS NOT bk.updated_at)`,
    )
      .bind(biz.businessId, conn?.id)
      .first<{ n: number }>();
    expect(left?.n).toBe(0);
    // Every upcoming booking is on the calendar exactly once.
    expect(fake.live()).toHaveLength(1 + 60 + 3);
    expect(new Set(fake.live().map((e) => e.id)).size).toBe(64);
    // Bounded pages: the first resync (calendar chosen) plus 63 writes at 25 a page → 3 jobs.
    const pages = await env.DB.prepare(
      `SELECT status, COUNT(*) AS n FROM notification_outbox WHERE business_id = ?1 AND template = 'google_resync' GROUP BY status`,
    )
      .bind(biz.businessId)
      .all<{ status: string; n: number }>();
    expect(pages.results).toEqual([{ status: 'sent', n: 1 + 3 }]);

    // In sync now: a second resync writes nothing.
    const calls = fake.calls.length;
    const again = await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/sync`);
    expect(((await again.json()) as { queued: number }).queued).toBe(0);
    await drain();
    expect(fake.calls.slice(calls).filter((c) => c.includes('/events'))).toEqual([]);
  });

  it('keeps its place when Google fails in the middle of a resync page', async () => {
    const biz = await setupBusiness('gcal-resync-retry');
    biz.client.env = SECRETS;
    await (await connect(biz.client, biz.businessId, fake)).back();
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/calendar`, {
      calendarId: 'team-id',
    });
    await drain();
    // Bookings made while the job queue is not running.
    for (let i = 0; i < 4; i++) await manualBooking(biz, tenAm(11 + i), `לקוח ${i}`);
    await env.DB.prepare(`DELETE FROM notification_outbox WHERE business_id = ?1 AND channel = 'calendar'`)
      .bind(biz.businessId)
      .run();
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/sync`);
    fake.failNext = 1;
    await drain();
    expect(fake.live()).toHaveLength(4);
    expect(new Set(fake.live().map((e) => e.id)).size).toBe(4);
  });

  it('deleting the account revokes its Google grant too', async () => {
    const biz = await setupBusiness('gcal-account-delete');
    biz.client.env = SECRETS;
    await (await connect(biz.client, biz.businessId, fake)).back();
    const res = await biz.client.post('/api/v1/auth/account/delete', { confirmEmail: biz.email });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    expect(fake.revoked).toEqual(['1//refresh-secret']);
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM calendar_connections WHERE business_id = ?1')
      .bind(biz.businessId)
      .first<{ n: number }>();
    expect(left?.n).toBe(0);
  });

  it('refreshes expired tokens, reports a revoked grant, reconnects and disconnects', async () => {
    const biz = await setupBusiness('gcal-refresh');
    biz.client.env = SECRETS;
    await (await connect(biz.client, biz.businessId, fake)).back();
    await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/google/calendar`, {
      calendarId: 'team-id',
    });
    await env.DB.prepare('UPDATE calendar_connections SET token_expires_at = 0 WHERE business_id = ?1')
      .bind(biz.businessId)
      .run();
    await manualBooking(biz, tenAm(6), 'רון');
    await drain();
    expect(fake.calls.filter((c) => c === 'POST oauth2.googleapis.com/token').length).toBeGreaterThanOrEqual(
      2,
    );
    expect(fake.live()).toHaveLength(1);

    // The owner removed 9line's access in their Google account.
    fake.refreshRevoked = true;
    await env.DB.prepare('UPDATE calendar_connections SET token_expires_at = 0 WHERE business_id = ?1')
      .bind(biz.businessId)
      .run();
    await manualBooking(biz, tenAm(7), 'מיכל');
    await drain();
    let s = await status(biz.client, biz.businessId);
    expect(s.google.state).toBe('error');
    expect(s.google.error).toBe('reauth_required');
    // The owner hears about it once, however many bookings keep failing.
    await manualBooking(biz, tenAm(9), 'עוד אחד');
    await drain();
    const inbox = async () =>
      (
        (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/notifications`)).json()) as {
          notifications: { type: string; readAt: number | null }[];
        }
      ).notifications.filter((n) => n.type.startsWith('calendar_'));
    expect(await inbox()).toEqual([expect.objectContaining({ type: 'calendar_reconnect', readAt: null })]);

    // Reconnecting the same account keeps the calendar and catches up.
    fake.refreshRevoked = false;
    const back = await (await connect(biz.client, biz.businessId, fake)).back();
    expect(back.headers.get('location')).toBe('/app/integrations?google=reconnected');
    await drain();
    s = await status(biz.client, biz.businessId);
    expect(s.google.state).toBe('connected');
    expect(s.google.calendarName).toBe('צוות');
    expect(fake.live()).toHaveLength(3);
    // Reconnecting settles the alert.
    expect((await inbox())[0]?.readAt).toBeGreaterThan(0);

    expect((await biz.client.del(`/api/v1/biz/${biz.businessId}/integrations/google`)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    expect(fake.revoked).toEqual(['1//refresh-secret']);
    s = await status(biz.client, biz.businessId);
    expect(s.google.state).toBe('disconnected');
    const row = await env.DB.prepare(
      `SELECT refresh_token_enc FROM calendar_connections WHERE business_id = ?1 AND status = 'revoked'`,
    )
      .bind(biz.businessId)
      .first<{ refresh_token_enc: string | null }>();
    expect(row?.refresh_token_enc).toBeNull();
    // No more jobs after disconnecting.
    const calls = fake.calls.length;
    await manualBooking(biz, tenAm(8), 'אחרי ניתוק');
    await drain();
    expect(fake.calls.length).toBe(calls);
  });

  it('refuses when the owner unticks every calendar permission', async () => {
    const biz = await setupBusiness('gcal-scope');
    biz.client.env = SECRETS;
    fake.scope = 'openid email';
    const res = await (await connect(biz.client, biz.businessId, fake)).back();
    expect(res.headers.get('location')).toBe('/app/integrations?google=scope_denied');
    expect((await status(biz.client, biz.businessId)).google.state).toBe('disconnected');
  });
});

describe('calendar feed (Apple Calendar)', () => {
  it('serves a private feed with stable UIDs; renew and revoke kill old links', async () => {
    const biz = await setupBusiness('ics-feed');
    const created = await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/feed`);
    expect(created.status).toBe(200);
    const { url } = (await created.json()) as { url: string };
    expect(url).toMatch(/^http:\/\/localhost\/api\/v1\/feeds\/[A-Za-z0-9_-]{43}\.ics$/);
    const path = new URL(url).pathname;

    const keep = await manualBooking(biz, tenAm(3), 'שירה');
    const gone = await manualBooking(biz, tenAm(4), 'עידו');
    await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${gone}/status`, { status: 'canceled' });

    const res = await new Client().get(path);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/calendar');
    expect(res.headers.get('cache-control')).toContain('private');
    let ics = await res.text();
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain(`UID:${keep}@9line`);
    expect(ics).not.toContain(`UID:${gone}@9line`);
    expect(ics).toContain('SEQUENCE:0');
    expect(ics).toMatch(/DTSTART;TZID=Asia\/Jerusalem:\d{8}T100000/);

    // Reschedule: same UID, higher SEQUENCE, new time.
    await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${keep}/reschedule`, {
      startsAt: tenAm(3) + 3_600_000,
    });
    ics = await (await new Client().get(path)).text();
    expect(ics).toContain(`UID:${keep}@9line`);
    expect(ics).toContain('SEQUENCE:1');
    expect(ics).toMatch(/DTSTART;TZID=Asia\/Jerusalem:\d{8}T110000/);

    const s = await status(biz.client, biz.businessId);
    expect(s.feed.active).toBe(true);

    // Renew: the old link stops at once.
    const renewed = (await (
      await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/feed`)
    ).json()) as {
      url: string;
    };
    expect((await new Client().get(path)).status).toBe(404);
    const newPath = new URL(renewed.url).pathname;
    expect((await new Client().get(newPath)).status).toBe(200);
    expect((await biz.client.del(`/api/v1/biz/${biz.businessId}/integrations/feed`)).status).toBe(200);
    expect((await new Client().get(newPath)).status).toBe(404);
    expect((await status(biz.client, biz.businessId)).feed.active).toBe(false);
    // Guessing is pointless: malformed and unknown tokens look the same.
    expect((await new Client().get('/api/v1/feeds/abc.ics')).status).toBe(404);
  });

  it('is private by default; customer details only when the owner turns them on', async () => {
    const biz = await setupBusiness('ics-privacy');
    const feed = async () =>
      new URL(
        (
          (await (await biz.client.post(`/api/v1/biz/${biz.businessId}/integrations/feed`)).json()) as {
            url: string;
          }
        ).url,
      ).pathname;
    let path = await feed();
    await manualBooking(biz, tenAm(3), 'שירה פרטית');
    let ics = await (await new Client().get(path)).text();
    expect(ics).toContain('SUMMARY:תור · ');
    expect(ics).not.toContain('שירה פרטית');
    expect(ics).not.toMatch(/\+9725|טלפון/);
    expect((await status(biz.client, biz.businessId)).feed.includeDetails).toBe(false);

    const on = await biz.client.patch(`/api/v1/biz/${biz.businessId}/integrations/feed`, {
      includeDetails: true,
    });
    expect(on.status).toBe(200);
    ics = await (await new Client().get(path)).text();
    expect(ics).toContain('שירה פרטית');
    // Renewing keeps the owner's choice; the audit log records each change.
    path = await feed();
    expect((await status(biz.client, biz.businessId)).feed.includeDetails).toBe(true);
    expect(await (await new Client().get(path)).text()).toContain('שירה פרטית');
    const audit = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM audit_logs WHERE business_id = ?1 AND action = 'integration.calendar_feed_privacy'`,
    )
      .bind(biz.businessId)
      .first<{ n: number }>();
    expect(audit?.n).toBe(1);

    // Another owner cannot flip it.
    const other = await setupBusiness('ics-privacy-other');
    expect(
      (await other.client.patch(`/api/v1/biz/${biz.businessId}/integrations/feed`, { includeDetails: false }))
        .status,
    ).toBe(404);
    // Without an active link there is nothing to change.
    await biz.client.del(`/api/v1/biz/${biz.businessId}/integrations/feed`);
    expect(
      (await biz.client.patch(`/api/v1/biz/${biz.businessId}/integrations/feed`, { includeDetails: false }))
        .status,
    ).toBe(404);
  });

  it('keeps wall-clock times across Israel summer time (TZID + VTIMEZONE)', () => {
    // 2027-03-26 is the switch to summer time (Friday 02:00). 10:00 local on each side.
    const winter = Date.UTC(2027, 2, 25, 8, 0); // Thu 10:00 IST (+2)
    const summer = Date.UTC(2027, 2, 26, 7, 0); // Fri 10:00 IDT (+3)
    const autumn = Date.UTC(2027, 9, 31, 8, 0); // Sun 10:00 IST, the day summer time ends
    const ics = bookingsFeed({
      name: 'בדיקה',
      timeZone: 'Asia/Jerusalem',
      events: [winter, summer, autumn].map((t, i) => ({
        id: `id-${i}`,
        startsAt: t,
        endsAt: t + 3_600_000,
        createdAt: t,
        updatedAt: t,
        sequence: 0,
        title: 'תור; בדיקה, שורה',
        description: 'א\nב',
        url: 'https://example.test',
      })),
    });
    expect(ics).toContain('DTSTART;TZID=Asia/Jerusalem:20270325T100000');
    expect(ics).toContain('DTSTART;TZID=Asia/Jerusalem:20270326T100000');
    expect(ics).toContain('DTSTART;TZID=Asia/Jerusalem:20271031T100000');
    expect(ics).toContain('RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU');
    expect(ics).toContain('SUMMARY:תור\\; בדיקה\\, שורה');
    expect(ics).toContain('DESCRIPTION:א\\nב');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});
