import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEmail } from '../worker/lib/email';
import {
  bookingCanceledEmail,
  bookingConfirmedEmail,
  bookingReminderEmail,
  bookingRescheduledEmail,
  ownerBookingEmail,
  resetEmail,
  verifyEmail,
  welcomeEmail,
} from '../worker/lib/email-templates';
import { processOutbox } from '../worker/lib/notify';
import {
  Client,
  enableBookingEmail,
  localDatePlus,
  setupBusiness,
  type TestEnv,
  uniqueEmail,
} from './helpers';

const RESEND: TestEnv = { RESEND_API_KEY: 're_test_key', EMAIL_FROM: '9line <no-reply@mail.example.test>' };
const withResend = () => ({ ...env, ...RESEND }) as typeof env & TestEnv;

interface Sent {
  to: string;
  subject: string;
  html: string;
  text: string;
  key: string | null;
  replyTo?: string;
}

/** Stand-in for Resend's HTTP API. `script` decides each response; deliveries are recorded. */
class FakeResend {
  sent: Sent[] = [];
  attempts = 0;
  script: number[] = [];
  seenKeys = new Set<string>();
  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('https://api.resend.com/')) throw new Error(`unexpected request ${url}`);
    this.attempts++;
    const status = this.script.shift() ?? 200;
    if (status !== 200) return new Response('{"message":"nope"}', { status });
    const headers = new Headers(init?.headers);
    const key = headers.get('idempotency-key');
    // Resend answers a repeated idempotency key without sending again.
    if (key && this.seenKeys.has(key)) return Response.json({ id: 'dup' });
    if (key) this.seenKeys.add(key);
    const body = JSON.parse(String(init?.body)) as {
      to: string[];
      subject: string;
      html: string;
      text: string;
      reply_to?: string;
    };
    this.sent.push({
      to: body.to[0] ?? '',
      subject: body.subject,
      html: body.html,
      text: body.text,
      key,
      replyTo: body.reply_to,
    });
    return Response.json({ id: `email-${this.sent.length}` });
  };
}

const ORIGIN = 'https://9line.example';
const sample = {
  businessName: 'MILA סטודיו',
  slug: 'mila',
  serviceName: "לק ג'ל",
  priceAgorot: 12000,
  startsAt: Date.UTC(2027, 6, 1, 7, 30), // 10:30 in Israel (summer)
  timeZone: 'Asia/Jerusalem',
  address: 'דיזנגוף 100, תל אביב',
  customerName: 'נועה <script>',
  customerPhone: '050-123-4567',
  bookingId: 'b-1',
  origin: ORIGIN,
  previousStartsAt: Date.UTC(2027, 5, 30, 7, 30),
};

describe('email templates', () => {
  it('renders all eight emails as Hebrew RTL with 9line colours, escaped, with a text part', () => {
    const all = [
      welcomeEmail({ name: 'דנה', origin: ORIGIN }),
      verifyEmail({ link: `${ORIGIN}/verify-email#token=abc` }),
      resetEmail({ link: `${ORIGIN}/reset-password#token=abc` }),
      bookingConfirmedEmail(sample),
      bookingReminderEmail(sample),
      bookingRescheduledEmail(sample),
      bookingCanceledEmail(sample),
      ownerBookingEmail('booking_created', sample),
    ];
    for (const c of all) {
      const { html, text } = renderEmail(c);
      expect(html).toContain('<html lang="he" dir="rtl">');
      expect(html).toContain('#FF701F');
      expect(html).toContain('#111111');
      expect(html).not.toContain('<script>');
      expect(html).not.toMatch(/<img|https?:\/\/[^"]*\.(png|gif|jpg)/); // no remote images or pixels
      expect(text).toContain(c.heading);
      expect(c.subject.length).toBeGreaterThan(5);
    }
    const confirmed = renderEmail(bookingConfirmedEmail(sample));
    expect(confirmed.html).toContain('נועה &lt;script&gt;');
    expect(confirmed.text).toContain('שעה: 10:30');
    expect(confirmed.text).toContain('₪');
    expect(renderEmail(bookingRescheduledEmail(sample)).text).toMatch(/המועד הקודם: .*10:30/);
    expect(ownerBookingEmail('booking_canceled', sample).subject).toMatch(/^תור בוטל/);
    expect(ownerBookingEmail('booking_created', sample).action?.url).toBe(
      `${ORIGIN}/app/bookings?booking=b-1`,
    );
  });
});

describe('email delivery through the outbox', () => {
  let resend: FakeResend;
  beforeEach(async () => {
    await enableBookingEmail();
    resend = new FakeResend();
    vi.stubGlobal('fetch', resend.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  async function settle() {
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 20));
      const left = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM notification_outbox WHERE channel = 'email' AND status = 'sending'`,
      ).first<{ n: number }>();
      if (!left?.n) return;
    }
  }

  async function bookWithEmail(
    biz: Awaited<ReturnType<typeof setupBusiness>>,
    daysAhead: number,
    email: string,
  ) {
    const [y, m, d] = localDatePlus(daysAhead).split('-').map(Number) as [number, number, number];
    const res = await new Client().post(`/api/v1/public/businesses/${biz.slug}/bookings`, {
      serviceId: biz.serviceId,
      startsAt: Date.UTC(y, m - 1, d, 8, 0), // 10:00 Israel winter time
      name: 'לקוחה בדיקה',
      phone: '052-1112233',
      email,
      idempotencyKey: `k-${Math.random()}`,
      consent: true,
    });
    expect(res.status).toBe(201);
    return (await res.json()) as { booking: { id: string } };
  }

  it('registration sends a welcome email once and a verification email', async () => {
    const c = new Client();
    c.env = RESEND;
    const email = uniqueEmail('welcome');
    const res = await c.post('/api/v1/auth/register', {
      name: 'דנה',
      email,
      password: 'correct-horse-battery',
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { verification: { emailSent: boolean } }).verification.emailSent).toBe(
      true,
    );
    await settle();
    await processOutbox(withResend());
    const mine = resend.sent.filter((s) => s.to === email);
    expect(mine.map((s) => s.subject).sort()).toEqual([
      'אימות כתובת האימייל ב־9line',
      'ברוכים הבאים ל־9line',
    ]);
    // Running the queue again sends nothing new.
    await processOutbox(withResend());
    expect(resend.sent.filter((s) => s.to === email)).toHaveLength(2);
  });

  it('booking emails reach customer and owner, with reply-to the business and per-row idempotency keys', async () => {
    const biz = await setupBusiness('email-flow');
    await env.DB.prepare(
      `UPDATE business_profiles SET public_email = 'studio@example.test' WHERE business_id = ?1`,
    )
      .bind(biz.businessId)
      .run();
    // Booking writes and runs the queue in the same request (this test has no provider bound there).
    await bookWithEmail(biz, 3, 'customer-a@example.test');
    await settle();
    await env.DB.prepare(
      `UPDATE notification_outbox SET status = 'pending', run_at = 0 WHERE business_id = ?1 AND template IN ('customer_booking_created','owner_booking_created')`,
    )
      .bind(biz.businessId)
      .run();
    await processOutbox(withResend());
    const customer = resend.sent.find((s) => s.to === 'customer-a@example.test');
    expect(customer?.subject).toBe(`התור נקבע · עסק email-flow`);
    expect(customer?.replyTo).toBe('studio@example.test');
    expect(customer?.key).toBeTruthy();
    const owner = resend.sent.find((s) => s.to === biz.email);
    expect(owner?.subject).toMatch(/^תור חדש · לקוחה בדיקה/);
    expect(owner?.key).toMatch(/:0$/);
  });

  it('retries provider errors with backoff, never double-sends, and gives up on rejections', async () => {
    const biz = await setupBusiness('email-retry');
    const created = await bookWithEmail(biz, 4, 'customer-b@example.test');
    await settle();
    const row = () =>
      env.DB.prepare(
        `SELECT id, status, attempts, run_at, last_error FROM notification_outbox WHERE booking_id = ?1 AND template = 'customer_booking_created'`,
      )
        .bind(created.booking.id)
        .first<{ id: string; status: string; attempts: number; run_at: number; last_error: string | null }>();
    const reset = (id: string) =>
      env.DB.prepare(
        `UPDATE notification_outbox SET status = 'pending', attempts = 0, run_at = 0 WHERE id = ?1`,
      )
        .bind(id)
        .run();
    const first = await row();
    if (!first) throw new Error('no outbox row');
    await env.DB.prepare(
      `UPDATE notification_outbox SET status = 'canceled' WHERE booking_id = ?1 AND id != ?2`,
    )
      .bind(created.booking.id, first.id)
      .run();
    await reset(first.id);

    // 1) 503: back to pending, later.
    resend.script = [503];
    const before = Date.now();
    await processOutbox(withResend());
    let r = await row();
    expect(r?.status).toBe('pending');
    expect(r?.attempts).toBe(1);
    expect(r?.last_error).toBe('provider_error');
    expect(r?.run_at).toBeGreaterThanOrEqual(before + 2 * 60_000);

    // 2) Due again: sent once.
    await env.DB.prepare('UPDATE notification_outbox SET run_at = 0 WHERE id = ?1').bind(first.id).run();
    await processOutbox(withResend());
    r = await row();
    expect(r?.status).toBe('sent');
    expect(resend.sent.filter((s) => s.to === 'customer-b@example.test')).toHaveLength(1);

    // 3) A worker that died mid-send leaves 'sending': it is picked up again, and the idempotency
    //    key stops the provider from sending a second copy.
    await env.DB.prepare(`UPDATE notification_outbox SET status = 'sending', updated_at = 0 WHERE id = ?1`)
      .bind(first.id)
      .run();
    await processOutbox(withResend());
    expect((await row())?.status).toBe('sent');
    expect(resend.sent.filter((s) => s.to === 'customer-b@example.test')).toHaveLength(1);

    // 4) 422 (e.g. unverified sender domain): not retried.
    await reset(first.id);
    resend.script = [422];
    await processOutbox(withResend());
    r = await row();
    expect(r?.status).toBe('canceled');
    expect(r?.last_error).toBe('rejected');

    // 5) Five provider errors in a row: dead, visible to the admin.
    await reset(first.id);
    for (let i = 0; i < 5; i++) {
      resend.script = [500];
      await env.DB.prepare('UPDATE notification_outbox SET run_at = 0 WHERE id = ?1').bind(first.id).run();
      await processOutbox(withResend());
    }
    r = await row();
    expect(r?.status).toBe('dead');
    expect(r?.attempts).toBe(5);
  });

  it('respects owner settings, skips reminders for canceled bookings, and dedupes queue rows', async () => {
    const biz = await setupBusiness('email-settings');
    await biz.client.patch(`/api/v1/biz/${biz.businessId}/notification-settings`, {
      emailNewBooking: false,
      emailCanceled: true,
      emailRescheduled: true,
      reminderHours: 24,
    });
    const created = await bookWithEmail(biz, 5, 'customer-c@example.test');
    await settle();
    await env.DB.prepare(
      `UPDATE notification_outbox SET status = 'pending', attempts = 0, run_at = 0 WHERE booking_id = ?1 AND template = 'owner_booking_created'`,
    )
      .bind(created.booking.id)
      .run();
    await processOutbox(withResend());
    const owner = await env.DB.prepare(
      `SELECT status, last_error FROM notification_outbox WHERE booking_id = ?1 AND template = 'owner_booking_created'`,
    )
      .bind(created.booking.id)
      .first<{ status: string; last_error: string }>();
    expect(owner).toEqual({ status: 'canceled', last_error: 'disabled' });

    const reminder = await env.DB.prepare(
      `SELECT id, dedupe_key FROM notification_outbox WHERE booking_id = ?1 AND template = 'customer_reminder'`,
    )
      .bind(created.booking.id)
      .first<{ id: string; dedupe_key: string }>();
    expect(reminder).toBeTruthy();
    // The same dedupe key cannot be queued twice.
    await env.DB.prepare(
      `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, created_at, updated_at)
       VALUES ('dup-1', ?1, 'email', 'customer_reminder', '{}', ?2, 0, 0, 0) ON CONFLICT (dedupe_key) DO NOTHING`,
    )
      .bind(biz.businessId, reminder?.dedupe_key)
      .run();
    const dup = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox WHERE id = 'dup-1'`,
    ).first<{
      n: number;
    }>();
    expect(dup?.n).toBe(0);

    // Cancel: the pending reminder is withdrawn, and a stale one would not be sent.
    await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${created.booking.id}/status`, {
      status: 'canceled',
    });
    await settle();
    const after = await env.DB.prepare('SELECT status FROM notification_outbox WHERE id = ?1')
      .bind(reminder?.id)
      .first<{ status: string }>();
    expect(after?.status).toBe('canceled');
    await env.DB.prepare(`UPDATE notification_outbox SET status = 'pending', run_at = 0 WHERE id = ?1`)
      .bind(reminder?.id)
      .run();
    await processOutbox(withResend());
    const forced = await env.DB.prepare('SELECT status, last_error FROM notification_outbox WHERE id = ?1')
      .bind(reminder?.id)
      .first<{ status: string; last_error: string }>();
    expect(forced).toEqual({ status: 'canceled', last_error: 'stale' });
    expect(resend.sent.some((s) => s.subject.startsWith('תזכורת'))).toBe(false);
  });

  it('sends nothing and says so when no provider is configured', async () => {
    const biz = await setupBusiness('email-off');
    const created = await bookWithEmail(biz, 6, 'customer-d@example.test');
    await settle();
    await processOutbox(env);
    const rows = await env.DB.prepare(
      `SELECT DISTINCT last_error FROM notification_outbox WHERE booking_id = ?1 AND channel = 'email' AND status = 'canceled'`,
    )
      .bind(created.booking.id)
      .all<{ last_error: string }>();
    expect(rows.results.map((r) => r.last_error)).toContain('not_configured');
    expect(resend.attempts).toBe(0);
  });
});
