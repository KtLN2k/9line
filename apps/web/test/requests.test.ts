import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { processOutbox } from '../worker/lib/notify';
import { expireRequests } from '../worker/lib/requests';
import { Client, enableBookingEmail, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const KEY: TestEnv = { TOKEN_ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' };
const phoneOf = () => `052-${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;

async function approvalBusiness(slug: string) {
  const biz = await setupBusiness(slug);
  biz.client.env = KEY;
  const res = await biz.client.patch(`/api/v1/biz/${biz.businessId}/policy`, {
    slotIntervalMinutes: 15,
    minLeadMinutes: 60,
    horizonDays: 60,
    cancelWindowMinutes: 1440,
    cancellationPolicy: null,
    approvalRequired: true,
  });
  expect(res.status).toBe(200);
  return biz;
}

function slotOn(daysAhead: number, hourUtc = 8) {
  const date = localDatePlus(daysAhead);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { date, startsAt: Date.UTC(y, m - 1, d, hourUtc, 0) };
}

async function ask(slug: string, serviceId: string, startsAt: number, phone = phoneOf()) {
  const client = new Client();
  client.env = KEY;
  const res = await client.post(`/api/v1/public/businesses/${slug}/bookings`, {
    serviceId,
    startsAt,
    name: 'דנה לקוחה',
    phone,
    email: 'dana@example.test',
    idempotencyKey: `k-${Math.random()}`,
    consent: true,
  });
  return { res, client };
}

async function free(slug: string, serviceId: string, date: string, startsAt: number) {
  const res = await new Client().get(
    `/api/v1/public/businesses/${slug}/availability?serviceId=${serviceId}&from=${date}&days=1`,
  );
  const { days } = (await res.json()) as { days: { slots: { startsAt: number }[] }[] };
  return days.flatMap((d) => d.slots).some((s) => s.startsAt === startsAt);
}

type Overview = { requests: { id: string; customerName: string; expiresAt: number }[] };

describe('manual approval', () => {
  beforeEach(enableBookingEmail);
  it('shares the customer limit between confirmed visits and pending requests', async () => {
    const biz = await approvalBusiness('approval-limit');
    const phone = phoneOf();
    for (const daysAhead of [3, 4, 5, 6]) {
      const { startsAt } = slotOn(daysAhead);
      expect((await ask(biz.slug, biz.serviceId, startsAt, phone)).res.status).toBe(201);
    }

    const overview = (await (
      await biz.client.get(`/api/v1/biz/${biz.businessId}/overview`)
    ).json()) as Overview;
    const approved = await biz.client.post(
      `/api/v1/biz/${biz.businessId}/requests/${overview.requests[0]?.id}/approve`,
    );
    expect(approved.status).toBe(200);

    const { date, startsAt } = slotOn(7);
    const fifth = await ask(biz.slug, biz.serviceId, startsAt, phone);
    expect(fifth.res.status).toBe(422);
    expect(await fifth.res.json()).toMatchObject({ error: { code: 'BUSINESS_RULE' } });
    expect(await free(biz.slug, biz.serviceId, date, startsAt)).toBe(true);

    for (const request of overview.requests.slice(1)) {
      const declined = await biz.client.post(`/api/v1/biz/${biz.businessId}/requests/${request.id}/decline`);
      expect(declined.status).toBe(200);
    }
  });

  it('turns a booking into a request that holds the time until the owner approves', async () => {
    const biz = await approvalBusiness('approval-yes');
    const page = await new Client().get(`/api/v1/public/businesses/${biz.slug}`);
    expect(
      ((await page.json()) as { business: { approvalRequired?: boolean } }).business.approvalRequired,
    ).toBe(true);

    const { date, startsAt } = slotOn(3);
    expect(await free(biz.slug, biz.serviceId, date, startsAt)).toBe(true);
    const { res, client } = await ask(biz.slug, biz.serviceId, startsAt);
    expect(res.status).toBe(201);
    const made = (await res.json()) as { pending: boolean; manageToken: string; expiresAt: number };
    expect(made.pending).toBe(true);
    expect(made.expiresAt).toBeLessThanOrEqual(Date.now() + 24 * 3600_000);
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n FROM bookings WHERE business_id = ?1')
        .bind(biz.businessId)
        .first('n'),
    ).toBe(0);

    // The time is held: nobody else can take it while the owner decides.
    expect(await free(biz.slug, biz.serviceId, date, startsAt)).toBe(false);
    const second = await ask(biz.slug, biz.serviceId, startsAt);
    expect(second.res.status).toBe(409);

    const view = (await (await client.get(`/api/v1/public/manage/${made.manageToken}`)).json()) as {
      request: { status: string };
    };
    expect(view.request.status).toBe('pending');

    // The owner sees it, with a notification in the inbox.
    const ov = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/overview`)).json()) as Overview;
    expect(ov.requests).toHaveLength(1);
    expect(ov.requests[0]?.customerName).toBe('דנה לקוחה');
    const inbox = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/notifications`)).json()) as {
      notifications: { type: string; customerName: string | null }[];
    };
    expect(inbox.notifications.find((n) => n.type === 'booking_requested')?.customerName).toBe('דנה לקוחה');
    const queued = await env.DB.prepare(
      `SELECT channel FROM notification_outbox WHERE business_id = ?1 AND template = 'owner_booking_requested' ORDER BY channel`,
    )
      .bind(biz.businessId)
      .all<{ channel: string }>();
    expect(queued.results.map((r) => r.channel)).toContain('email');

    const ok = await biz.client.post(`/api/v1/biz/${biz.businessId}/requests/${ov.requests[0]?.id}/approve`);
    expect(ok.status).toBe(200);
    // Now it is an ordinary booking, and the same link manages it.
    const booking = (await (await client.get(`/api/v1/public/manage/${made.manageToken}`)).json()) as {
      booking: { status: string; startsAt: number; code: string };
    };
    expect(booking.booking.status).toBe('confirmed');
    expect(booking.booking.startsAt).toBe(startsAt);
    expect(booking.booking.code).toMatch(/^[A-Z0-9]{6}$/);
    const after = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/overview`)).json()) as Overview;
    expect(after.requests).toHaveLength(0);
    // The customer gets the usual confirmation; the owner, who approved it, gets no "new booking" mail.
    const mails = await env.DB.prepare(
      `SELECT template FROM notification_outbox WHERE business_id = ?1 AND template LIKE '%booking_created'`,
    )
      .bind(biz.businessId)
      .all<{ template: string }>();
    expect(mails.results.map((r) => r.template)).toEqual(['customer_booking_created']);
    // Approving twice changes nothing.
    const again = await biz.client.post(
      `/api/v1/biz/${biz.businessId}/requests/${ov.requests[0]?.id}/approve`,
    );
    expect(again.status).toBe(409);
  });

  it('keeps a request in "my bookings" on this device, and the booking after approval', async () => {
    const biz = await approvalBusiness('approval-my');
    const { startsAt } = slotOn(6);
    const { res, client } = await ask(biz.slug, biz.serviceId, startsAt);
    const made = (await res.json()) as { manageToken: string };
    expect((await client.post('/api/v1/public/my', { tokens: [made.manageToken] })).status).toBe(200);
    type My = { bookings: { token: string; code: string; request?: string; startsAt: number }[] };
    const document = await client.req('GET', '/my', undefined, {
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Dest': 'document',
    });
    expect(document.status).toBe(200);
    const [, view] = (await document.text()).match(/name="9line-my-view" content="([A-Za-z0-9_-]+)"/) ?? [];
    if (!view) throw new Error('Private document did not include its view key');
    const savedBookings = () =>
      client.req('GET', '/api/v1/public/my', undefined, { 'X-9line-My-View': view });
    const before = (await (await savedBookings()).json()) as My;
    expect(before.bookings).toHaveLength(1);
    expect(before.bookings[0]).toMatchObject({
      token: made.manageToken,
      code: '',
      request: 'pending',
      startsAt,
    });

    const ov = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/overview`)).json()) as Overview;
    await biz.client.post(`/api/v1/biz/${biz.businessId}/requests/${ov.requests[0]?.id}/approve`);
    const after = (await (await savedBookings()).json()) as My;
    expect(after.bookings).toHaveLength(1);
    expect(after.bookings[0]?.request).toBeUndefined();
    expect(after.bookings[0]?.code).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('answers a retried request with the request itself, not "time taken"', async () => {
    const biz = await approvalBusiness('approval-retry');
    const { startsAt } = slotOn(7);
    const client = new Client();
    client.env = KEY;
    const send = () =>
      client.post(`/api/v1/public/businesses/${biz.slug}/bookings`, {
        serviceId: biz.serviceId,
        startsAt,
        name: 'דנה לקוחה',
        phone: '052-7654321',
        idempotencyKey: 'retry-request-1',
        consent: true,
      });
    expect((await send()).status).toBe(201);
    const again = await send();
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ replay: true, pending: true, booking: { startsAt } });

    const ov = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/overview`)).json()) as Overview;
    await biz.client.post(`/api/v1/biz/${biz.businessId}/requests/${ov.requests[0]?.id}/approve`);
    const approved = await send();
    expect(approved.status).toBe(200);
    const body = (await approved.json()) as { pending?: boolean; booking: { code: string } };
    expect(body.pending).toBeUndefined();
    expect(body.booking.code).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('frees the time when the owner declines, and tells the customer', async () => {
    const biz = await approvalBusiness('approval-no');
    const { date, startsAt } = slotOn(4);
    const { res, client } = await ask(biz.slug, biz.serviceId, startsAt);
    const made = (await res.json()) as { manageToken: string };
    const ov = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/overview`)).json()) as Overview;
    const id = ov.requests[0]?.id as string;
    expect((await biz.client.post(`/api/v1/biz/${biz.businessId}/requests/${id}/decline`)).status).toBe(200);
    expect(await free(biz.slug, biz.serviceId, date, startsAt)).toBe(true);
    const view = (await (await client.get(`/api/v1/public/manage/${made.manageToken}`)).json()) as {
      request: { status: string };
    };
    expect(view.request.status).toBe('declined');
    const mail = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox WHERE template = 'customer_request_declined' AND payload_json LIKE ?1`,
    )
      .bind(`%${id}%`)
      .first<{ n: number }>();
    expect(mail?.n).toBe(1);
    expect((await biz.client.post(`/api/v1/biz/${biz.businessId}/requests/${id}/approve`)).status).toBe(409);
  });

  it('lets the customer withdraw, and closes requests nobody answered', async () => {
    const biz = await approvalBusiness('approval-expire');
    const one = slotOn(5);
    const two = slotOn(5, 10);
    const first = await ask(biz.slug, biz.serviceId, one.startsAt);
    const token = ((await first.res.json()) as { manageToken: string }).manageToken;
    expect((await first.client.post(`/api/v1/public/manage/${token}/withdraw`)).status).toBe(200);
    expect(await free(biz.slug, biz.serviceId, one.date, one.startsAt)).toBe(true);
    expect((await first.client.post(`/api/v1/public/manage/${token}/withdraw`)).status).toBe(409);

    const second = await ask(biz.slug, biz.serviceId, two.startsAt);
    const made = (await second.res.json()) as { manageToken: string; expiresAt: number };
    expect(await expireRequests(env, made.expiresAt - 1)).toBe(0);
    expect(await expireRequests(env, made.expiresAt + 1)).toBeGreaterThanOrEqual(1);
    expect(await free(biz.slug, biz.serviceId, two.date, two.startsAt)).toBe(true);
    const view = (await (await second.client.get(`/api/v1/public/manage/${made.manageToken}`)).json()) as {
      request: { status: string };
    };
    expect(view.request.status).toBe('expired');
    // Each closed request tells its customer once, and a later run changes nothing.
    const id = await env.DB.prepare(
      'SELECT id FROM booking_requests WHERE token_hash IS NOT NULL AND business_id = ?1 AND status = ?2',
    )
      .bind(biz.businessId, 'expired')
      .first<string>('id');
    expect(await expireRequests(env, made.expiresAt + 2)).toBe(0);
    const mails = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox WHERE template = 'customer_request_expired' AND payload_json LIKE ?1`,
    )
      .bind(`%${id}%`)
      .first<number>('n');
    expect(mails).toBe(1);
    // A withdrawn request is never told it expired.
    const withdrawn = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox o JOIN booking_requests r ON o.payload_json LIKE '%' || r.id || '%'
        WHERE r.business_id = ?1 AND r.status = 'withdrawn' AND o.template = 'customer_request_expired'`,
    )
      .bind(biz.businessId)
      .first<number>('n');
    expect(withdrawn).toBe(0);
  });

  describe('emails', () => {
    afterEach(() => vi.unstubAllGlobals());
    it('tells the owner about a request and the customer when it is declined', async () => {
      const sent: { to: string; subject: string }[] = [];
      vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.startsWith('https://api.resend.com/')) throw new Error(`unexpected request ${url}`);
        const b = JSON.parse(String(init?.body)) as { to: string[]; subject: string };
        sent.push({ to: b.to[0] ?? '', subject: b.subject });
        return Response.json({ id: `e-${sent.length}` });
      });
      const mailEnv = {
        ...env,
        ...KEY,
        RESEND_API_KEY: 're_test_key',
        EMAIL_FROM: '9line <no-reply@mail.example.test>',
      } as typeof env;
      const biz = await approvalBusiness('approval-mail');
      const { startsAt } = slotOn(6);
      await ask(biz.slug, biz.serviceId, startsAt);
      await new Promise((r) => setTimeout(r, 60));
      const due = () =>
        env.DB.prepare(
          `UPDATE notification_outbox SET status = 'pending', run_at = 0, attempts = 0 WHERE business_id = ?1 AND channel = 'email' AND status != 'sent'`,
        )
          .bind(biz.businessId)
          .run();
      await due();
      await processOutbox(mailEnv, 50);
      const owner = sent.find((m) => m.to === biz.email);
      expect(owner?.subject).toMatch(/^בקשה לתור · דנה לקוחה/);
      const ov = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/overview`)).json()) as Overview;
      await biz.client.post(`/api/v1/biz/${biz.businessId}/requests/${ov.requests[0]?.id}/decline`);
      await new Promise((r) => setTimeout(r, 60));
      await due();
      await processOutbox(mailEnv, 50);
      const customer = sent.find((m) => m.to === 'dana@example.test');
      expect(customer?.subject).toMatch(/^הבקשה לתור לא אושרה/);
    });
  });

  it('books straight away while approval is off', async () => {
    const biz = await setupBusiness('approval-off');
    const { startsAt } = slotOn(3);
    const { res } = await ask(biz.slug, biz.serviceId, startsAt);
    const made = (await res.json()) as { pending?: boolean; booking: { code: string } };
    expect(made.pending).toBeUndefined();
    expect(made.booking.code).toMatch(/^[A-Z0-9]{6}$/);
  });
});
