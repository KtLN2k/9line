import { env } from 'cloudflare:workers';
import { utcStamp } from '@9line/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sha256 } from '../worker/lib/crypto';
import { manageTokenFor } from '../worker/lib/manage-link';
import { processOutbox } from '../worker/lib/notify';
import { Client, enableBookingEmail, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const KEY = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
const RESEND: TestEnv = { RESEND_API_KEY: 're_test_key', EMAIL_FROM: '9line <no-reply@mail.example.test>' };
const WITH_KEY: TestEnv = { TOKEN_ENCRYPTION_KEY: KEY };
const full = (extra: TestEnv = {}) => ({ ...env, ...RESEND, ...WITH_KEY, ...extra }) as typeof env & TestEnv;

interface Sent {
  to: string;
  subject: string;
  html: string;
  text: string;
  key: string | null;
}

/** Resend stand-in: records deliveries, answers a repeated idempotency key without sending again. */
class FakeResend {
  sent: Sent[] = [];
  script: number[] = [];
  seen = new Set<string>();
  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('https://api.resend.com/')) throw new Error(`unexpected request ${url}`);
    const status = this.script.shift() ?? 200;
    if (status !== 200) return new Response('{}', { status });
    const key = new Headers(init?.headers).get('idempotency-key');
    if (key && this.seen.has(key)) return Response.json({ id: 'dup' });
    if (key) this.seen.add(key);
    const b = JSON.parse(String(init?.body)) as { to: string[]; subject: string; html: string; text: string };
    this.sent.push({ to: b.to[0] ?? '', subject: b.subject, html: b.html, text: b.text, key });
    return Response.json({ id: `e-${this.sent.length}` });
  };
}

const linkIn = (text: string) => /\/m\/([A-Za-z0-9_-]{20,100})(?=\s|$|\?)/.exec(text)?.[1] ?? null;

async function book(
  slug: string,
  serviceId: string,
  daysAhead: number,
  email: string | null,
  client = new Client(),
) {
  client.env = WITH_KEY;
  const [y, m, d] = localDatePlus(daysAhead).split('-').map(Number) as [number, number, number];
  const res = await client.post(`/api/v1/public/businesses/${slug}/bookings`, {
    serviceId,
    startsAt: Date.UTC(y, m - 1, d, 8, 0),
    name: 'לקוחה',
    phone: `052-${Math.floor(1_000_000 + Math.random() * 8_999_999)}`,
    ...(email ? { email } : {}),
    idempotencyKey: `k-${Math.random()}`,
    consent: true,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as {
    booking: { id: string; startsAt: number; endsAt: number };
    manageToken: string;
  };
}

/** Waits out the queue run each booking request starts in the background. */
async function settle() {
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 20));
    const left = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox WHERE status = 'sending'`,
    ).first<{ n: number }>();
    if (!left?.n) return;
  }
}

async function sendDue(bookingId: string, extra: TestEnv = {}) {
  await settle();
  await env.DB.prepare(
    `UPDATE notification_outbox SET status = 'pending', run_at = 0, attempts = 0
      WHERE booking_id = ?1 AND template LIKE 'customer_%' AND template != 'customer_reminder' AND status != 'sent'`,
  )
    .bind(bookingId)
    .run();
  await processOutbox(full(extra));
}

describe('manage links in customer emails', () => {
  let resend: FakeResend;
  beforeEach(async () => {
    await enableBookingEmail();
    resend = new FakeResend();
    vi.stubGlobal('fetch', resend.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('the confirmation email carries the same working link as the success screen, plus calendar/change/cancel', async () => {
    const biz = await setupBusiness('ml-confirm');
    const created = await book(biz.slug, biz.serviceId, 3, 'ml-a@example.test');
    await sendDue(created.booking.id);
    const mail = resend.sent.find((s) => s.to === 'ml-a@example.test');
    expect(mail?.subject).toMatch(/^התור נקבע/);
    const token = linkIn(mail?.text ?? '');
    expect(token).toBe(created.manageToken);
    expect(mail?.text).toContain(`/m/${token}?action=reschedule`);
    expect(mail?.text).toContain(`/m/${token}?action=cancel`);
    expect(mail?.text).toContain('הוספה ליומן iPhone / Outlook: http');
    expect(mail?.text).toContain(`/api/v1/public/manage/${token}/ics`);
    // Google gets a prefilled event for the visit's real start and end.
    const google = (mail?.text ?? '').match(/הוספה ליומן Google: (\S+)/)?.[1];
    expect(google).toBeTruthy();
    const g = new URL(google ?? '');
    expect(g.hostname).toBe('calendar.google.com');
    expect(g.searchParams.get('dates')).toBe(
      `${utcStamp(created.booking.startsAt)}/${utcStamp(created.booking.endsAt)}`,
    );
    expect(g.href).not.toContain(token);
    expect(mail?.text).toContain('משך: שעה');
    expect(mail?.text).toContain('טלפון העסק: ');
    expect(mail?.html).toContain('ניהול התור');
    // The link opens this booking.
    const res = await new Client().get(`/api/v1/public/manage/${token}`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { booking: { status: string } }).booking.status).toBe('confirmed');
  });

  it('never stores the token: only its hash, and the queue holds ids only', async () => {
    const biz = await setupBusiness('ml-store');
    const created = await book(biz.slug, biz.serviceId, 3, 'ml-b@example.test');
    const t = created.manageToken;
    const tokens = await env.DB.prepare('SELECT * FROM booking_tokens WHERE booking_id = ?1')
      .bind(created.booking.id)
      .all();
    expect(tokens.results).toHaveLength(1);
    expect(tokens.results[0]?.token_hash).toBe(await sha256(t));
    expect(JSON.stringify(tokens.results)).not.toContain(t);
    const outbox = await env.DB.prepare(
      'SELECT payload_json, dedupe_key FROM notification_outbox WHERE booking_id = ?1',
    )
      .bind(created.booking.id)
      .all();
    expect(JSON.stringify(outbox.results)).not.toContain(t);
    for (const r of outbox.results)
      expect(JSON.parse(String(r.payload_json))).toEqual({ bookingId: created.booking.id });
  });

  it('a retried send carries the identical link and is delivered once', async () => {
    const biz = await setupBusiness('ml-retry');
    const created = await book(biz.slug, biz.serviceId, 4, 'ml-c@example.test');
    resend.script = [503];
    await sendDue(created.booking.id);
    // Only the customer email is under test here.
    await env.DB.prepare(
      `UPDATE notification_outbox SET status = 'canceled' WHERE booking_id = ?1 AND template NOT LIKE 'customer_booking_created'`,
    )
      .bind(created.booking.id)
      .run();
    expect(resend.sent.filter((s) => s.to === 'ml-c@example.test')).toHaveLength(0);
    await env.DB.prepare(`UPDATE notification_outbox SET run_at = 0 WHERE booking_id = ?1`)
      .bind(created.booking.id)
      .run();
    await processOutbox(full());
    const mails = resend.sent.filter((s) => s.to === 'ml-c@example.test');
    expect(mails).toHaveLength(1);
    expect(linkIn(mails[0]?.text ?? '')).toBe(created.manageToken);
    // Deriving again (as a later retry would) gives the same token.
    expect(await manageTokenFor(full(), created.booking.id)).toBe(created.manageToken);
  });

  it('the reschedule email keeps the same link; a canceled booking gets no change links', async () => {
    const biz = await setupBusiness('ml-resched');
    const created = await book(biz.slug, biz.serviceId, 5, 'ml-d@example.test');
    const c = new Client();
    const [y, m, d] = localDatePlus(5).split('-').map(Number) as [number, number, number];
    let res = await c.post(`/api/v1/public/manage/${created.manageToken}/reschedule`, {
      startsAt: Date.UTC(y, m - 1, d, 10, 0),
    });
    expect(res.status).toBe(200);
    await sendDue(created.booking.id);
    const moved = resend.sent.find(
      (s) => s.to === 'ml-d@example.test' && s.subject.startsWith('מועד התור עודכן'),
    );
    expect(linkIn(moved?.text ?? '')).toBe(created.manageToken);

    res = await c.post(`/api/v1/public/manage/${created.manageToken}/cancel`);
    expect(res.status).toBe(200);
    await sendDue(created.booking.id);
    const canceled = resend.sent.find(
      (s) => s.to === 'ml-d@example.test' && s.subject.startsWith('התור בוטל'),
    );
    expect(canceled?.text).not.toContain('/m/');
    expect(canceled?.text).toContain('קביעת תור חדש');
  });

  it('without the key the email says so honestly and carries no link', async () => {
    const biz = await setupBusiness('ml-nokey');
    const c = new Client();
    const created = await book(biz.slug, biz.serviceId, 3, 'ml-e@example.test', c);
    // A token issued while the key existed cannot be derived once the key is gone.
    await sendDue(created.booking.id, { TOKEN_ENCRYPTION_KEY: undefined });
    const mail = resend.sent.find((s) => s.to === 'ml-e@example.test');
    expect(mail?.text).not.toContain('/m/');
    expect(mail?.text).toContain('השתמשו בקישור שקיבלתם במסך האישור');
  });
});

describe('manage link security', () => {
  it('a link opens only its own booking and reveals no other customer', async () => {
    const biz = await setupBusiness('ml-scope');
    const a = await book(biz.slug, biz.serviceId, 3, 'scope-a@example.test');
    const b = await book(biz.slug, biz.serviceId, 4, 'scope-b@example.test');
    const c = new Client();
    const ra = (await (await c.get(`/api/v1/public/manage/${a.manageToken}`)).json()) as Record<
      string,
      unknown
    >;
    const body = JSON.stringify(ra);
    expect(body).not.toContain('scope-b@example.test');
    expect(body).not.toContain(b.booking.id);
    // No internal ids, phones or emails in the response.
    expect(body).not.toContain(a.booking.id);
    expect(body).not.toMatch(/\+97252|@example\.test/);
  });

  it('forged, truncated, revoked and expired tokens are refused', async () => {
    const biz = await setupBusiness('ml-forge');
    const a = await book(biz.slug, biz.serviceId, 3, 'forge@example.test');
    const c = new Client();
    const flip = a.manageToken.slice(0, -1) + (a.manageToken.endsWith('A') ? 'B' : 'A');
    for (const t of [flip, a.manageToken.slice(0, 20), 'x'.repeat(43), a.booking.id]) {
      expect((await c.get(`/api/v1/public/manage/${t}`)).status).toBe(404);
      expect((await c.post(`/api/v1/public/manage/${t}/cancel`)).status).toBe(404);
    }
    await env.DB.prepare('UPDATE booking_tokens SET expires_at = 1 WHERE booking_id = ?1')
      .bind(a.booking.id)
      .run();
    expect((await c.get(`/api/v1/public/manage/${a.manageToken}`)).status).toBe(404);
    expect(await manageTokenFor(full(), a.booking.id)).toBeNull();
    await env.DB.prepare('UPDATE booking_tokens SET expires_at = ?2, revoked_at = 1 WHERE booking_id = ?1')
      .bind(a.booking.id, Date.now() + 86_400_000)
      .run();
    expect((await c.get(`/api/v1/public/manage/${a.manageToken}`)).status).toBe(404);
  });

  it('respects the business cancellation window', async () => {
    const biz = await setupBusiness('ml-window');
    const a = await book(biz.slug, biz.serviceId, 2, 'window@example.test');
    // Window longer than the time left: changes are closed online.
    await env.DB.prepare('UPDATE businesses SET cancel_window_minutes = ?2 WHERE id = ?1')
      .bind(biz.businessId, 7 * 24 * 60)
      .run();
    const c = new Client();
    const view = (await (await c.get(`/api/v1/public/manage/${a.manageToken}`)).json()) as {
      booking: { canChange: boolean };
    };
    expect(view.booking.canChange).toBe(false);
    expect((await c.post(`/api/v1/public/manage/${a.manageToken}/cancel`)).status).toBe(422);
    const still = await env.DB.prepare('SELECT status FROM bookings WHERE id = ?1')
      .bind(a.booking.id)
      .first<{ status: string }>();
    expect(still?.status).toBe('confirmed');
  });

  it('tokens are unpredictable: two bookings never share a token or a derivation input', async () => {
    const biz = await setupBusiness('ml-unique');
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const r = await book(biz.slug, biz.serviceId, 3 + i, `u${i}@example.test`);
      expect(r.manageToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(seen.has(r.manageToken)).toBe(false);
      seen.add(r.manageToken);
    }
  });
});
