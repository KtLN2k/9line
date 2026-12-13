import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const KEY: TestEnv = { TOKEN_ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' };
const phoneOf = () => `052-${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;

async function book(slug: string, serviceId: string, phone: string, daysAhead = 3) {
  const [y, m, d] = localDatePlus(daysAhead).split('-').map(Number) as [number, number, number];
  const client = new Client();
  client.env = KEY;
  const res = await client.post(`/api/v1/public/businesses/${slug}/bookings`, {
    serviceId,
    startsAt: Date.UTC(y, m - 1, d, 8, 0),
    name: 'נועה לקוחה',
    phone,
    idempotencyKey: `k-${Math.random()}`,
    consent: true,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as {
    booking: { id: string; code: string; startsAt: number };
    manageToken: string;
  };
}

describe('my bookings: finding a booking again', () => {
  it('gives a new manage link for the right phone and confirmation code', async () => {
    const biz = await setupBusiness('my-lookup');
    const phone = phoneOf();
    const made = await book(biz.slug, biz.serviceId, phone);
    const client = new Client();
    client.env = KEY;
    const res = await client.post('/api/v1/public/manage-lookup', {
      phone: phone.replace('-', ''),
      code: made.booking.code.toLowerCase(),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { tokens } = (await res.json()) as { tokens: string[] };
    expect(tokens).toHaveLength(1);
    const token = tokens[0] as string;
    expect(token).not.toBe(made.manageToken);
    const page = await client.get(`/api/v1/public/manage/${token}`);
    expect(page.status).toBe(200);
    const data = (await page.json()) as { booking: { code: string } };
    expect(data.booking.code).toBe(made.booking.code);
  });

  it('says only "not found" when the phone or the code is wrong', async () => {
    const biz = await setupBusiness('my-lookup-miss');
    const phone = phoneOf();
    const made = await book(biz.slug, biz.serviceId, phone);
    const client = new Client();
    const wrongPhone = await client.post('/api/v1/public/manage-lookup', {
      phone: phoneOf(),
      code: made.booking.code,
    });
    expect(wrongPhone.status).toBe(404);
    const other = made.booking.code === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA';
    const wrongCode = await client.post('/api/v1/public/manage-lookup', { phone, code: other });
    expect(wrongCode.status).toBe(404);
    const bad = await client.post('/api/v1/public/manage-lookup', { phone: '12', code: made.booking.code });
    expect(bad.status).toBe(400);
  });
});

describe('my bookings: private document', () => {
  const navigation = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };

  it('allows listing saved links only from the private top-level page', async () => {
    const biz = await setupBusiness('my-private-list');
    const made = await book(biz.slug, biz.serviceId, phoneOf());
    const browser = new Client();
    const saved = await browser.post('/api/v1/public/my', { tokens: [made.manageToken] });
    expect(saved.status).toBe(200);
    expect(saved.headers.getSetCookie().join('')).toMatch(/HttpOnly/i);

    const denied = await browser.get('/api/v1/public/my');
    expect(denied.status).toBe(403);
    expect(await denied.text()).not.toContain(made.manageToken);

    for (const nonNavigation of [
      { 'Sec-Fetch-Mode': 'same-origin', 'Sec-Fetch-Dest': 'empty' },
      { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' },
      {},
    ]) {
      const response = await browser.req('GET', '/my', undefined, { ...nonNavigation } as Record<
        string,
        string
      >);
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain('9line-my-view');
    }

    const document = await browser.req('GET', '/my', undefined, navigation);
    expect(document.status).toBe(200);
    expect(document.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(document.headers.get('cross-origin-embedder-policy')).toBe('require-corp');
    expect(document.headers.get('cache-control')).toContain('no-store');
    expect(document.headers.getSetCookie().join('')).toMatch(/HttpOnly/i);
    const page = await document.text();
    const [, key] = page.match(/name="9line-my-view" content="([A-Za-z0-9_-]+)"/) ?? [];
    if (!key) throw new Error('Private document did not include its view key');
    expect(page).not.toContain(made.manageToken);

    const publicPage = await browser.req('GET', '/', undefined, navigation);
    expect(await publicPage.text()).not.toContain(key);
    const otherBrowser = new Client();
    expect(
      (await otherBrowser.req('GET', '/api/v1/public/my', undefined, { 'X-9line-My-View': key })).status,
    ).toBe(403);

    const result = await browser.req('GET', '/api/v1/public/my', undefined, { 'X-9line-My-View': key });
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      bookings: [{ token: made.manageToken, code: made.booking.code }],
    });
  });
});

describe('my bookings: every booking by phone, with a code by SMS', () => {
  const TWILIO: TestEnv = {
    ...KEY,
    TWILIO_ACCOUNT_SID: 'AC00000000000000000000000000000000',
    TWILIO_AUTH_TOKEN: 'test-token',
    TWILIO_VERIFY_SERVICE_SID: 'VA00000000000000000000000000000000',
  };
  const navigation = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };

  /** Stand-in for Twilio Verify: records each request and approves only CODE. */
  const CODE = '482913';
  let calls: { method: string; url: string; form: URLSearchParams; auth: string | null }[] = [];
  const realFetch = globalThis.fetch;
  let reply: Response | undefined;
  beforeEach(() => {
    calls = [];
    reply = undefined;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith('https://verify.twilio.com/')) return realFetch(input, init);
      // Construct a real workerd request before mocking the provider response.
      expect(new Request(url, init).redirect).toBe('manual');
      const form = new URLSearchParams(String(init?.body ?? ''));
      calls.push({
        method: init?.method ?? 'GET',
        url,
        form,
        auth: new Headers(init?.headers).get('authorization'),
      });
      if (reply) return reply;
      if (url.endsWith('/Verifications')) return Response.json({ status: 'pending' }, { status: 201 });
      return Response.json({ status: form.get('Code') === CODE ? 'approved' : 'pending' });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function privateList(browser: Client) {
    const document = await browser.req('GET', '/my', undefined, navigation);
    const [, key] = (await document.text()).match(/name="9line-my-view" content="([A-Za-z0-9_-]+)"/) ?? [];
    if (!key) throw new Error('Private document did not include its view key');
    const res = await browser.req('GET', '/api/v1/public/my', undefined, { 'X-9line-My-View': key });
    expect(res.status).toBe(200);
    return (await res.json()) as { bookings: { code: string }[]; phoneLookup: boolean };
  }

  it('recovers a pending request on another device and keeps it after approval without email', async () => {
    const biz = await setupBusiness('sms-pending');
    biz.client.env = KEY;
    const path = `/api/v1/biz/${biz.businessId}`;
    expect(
      (
        await biz.client.patch(`${path}/policy`, {
          slotIntervalMinutes: 15,
          minLeadMinutes: 60,
          horizonDays: 60,
          cancelWindowMinutes: 1440,
          cancellationPolicy: null,
          approvalRequired: true,
        })
      ).status,
    ).toBe(200);
    const phone = phoneOf();
    await book(biz.slug, biz.serviceId, phone);
    const browser = new Client();
    browser.env = TWILIO;
    expect((await browser.post('/api/v1/public/my/phone/start', { phone })).status).toBe(200);
    expect(calls).toHaveLength(0);
    const other = await setupBusiness('sms-eligible');
    await book(other.slug, other.serviceId, phone, 4);
    expect((await browser.post('/api/v1/public/my/phone/start', { phone })).status).toBe(200);
    expect(calls).toHaveLength(1);
    expect((await privateList(browser)).bookings).toHaveLength(0);
    expect(
      await (await browser.post('/api/v1/public/my/phone/verify', { phone, code: CODE })).json(),
    ).toEqual({ found: 2 });
    expect((await privateList(browser)).bookings).toContainEqual(
      expect.objectContaining({ request: 'pending' }),
    );
    const overview = (await (await biz.client.get(`${path}/overview`)).json()) as {
      requests: { id: string }[];
    };
    expect((await biz.client.post(`${path}/requests/${overview.requests[0]?.id}/approve`)).status).toBe(200);
    const after = (await privateList(browser)).bookings;
    expect(after).toHaveLength(2);
    for (const item of after) expect(item.code).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('is off, and says so, without the Twilio secrets', async () => {
    const browser = new Client();
    browser.env = KEY;
    expect((await privateList(browser)).phoneLookup).toBe(false);
    const res = await browser.post('/api/v1/public/my/phone/start', { phone: phoneOf() });
    expect(res.status).toBe(422);
    expect(calls).toHaveLength(0);
  });

  it('texts a code and, with the right code, keeps every booking made with the phone', async () => {
    const one = await setupBusiness('sms-one');
    const two = await setupBusiness('sms-two');
    const phone = phoneOf();
    const a = await book(one.slug, one.serviceId, phone);
    const b = await book(two.slug, two.serviceId, phone, 4);
    await book(two.slug, two.serviceId, phoneOf(), 5);

    const browser = new Client();
    browser.env = TWILIO;
    expect((await privateList(browser)).phoneLookup).toBe(true);
    const start = await browser.post('/api/v1/public/my/phone/start', { phone });
    expect(start.status).toBe(200);
    expect(start.headers.get('cache-control')).toBe('no-store');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(
      `https://verify.twilio.com/v2/Services/${TWILIO.TWILIO_VERIFY_SERVICE_SID}/Verifications`,
    );
    expect(calls[0]?.form.get('To')).toBe(`+972${phone.replace('-', '').slice(1)}`);
    expect(calls[0]?.form.get('Channel')).toBe('sms');
    expect(calls[0]?.form.getAll('Locale')).toEqual(['he']);
    expect(calls[0]?.auth).toBe(`Basic ${btoa(`${TWILIO.TWILIO_ACCOUNT_SID}:${TWILIO.TWILIO_AUTH_TOKEN}`)}`);

    const wrong = await browser.post('/api/v1/public/my/phone/verify', { phone, code: '000000' });
    expect(wrong.status).toBe(400);
    expect((await privateList(browser)).bookings).toHaveLength(0);

    const right = await browser.post('/api/v1/public/my/phone/verify', { phone, code: CODE });
    expect(right.status).toBe(200);
    expect(await right.json()).toEqual({ found: 2 });
    const codes = (await privateList(browser)).bookings.map((x) => x.code).sort();
    expect(codes).toEqual([a.booking.code, b.booking.code].sort());

    // A second round, and a booking already kept from this device, add no duplicates.
    await browser.post('/api/v1/public/my', { tokens: [a.manageToken] });
    await browser.post('/api/v1/public/my/phone/verify', { phone, code: CODE });
    expect((await privateList(browser)).bookings).toHaveLength(2);
  });

  it('sends nothing to a number with no bookings, and answers the same', async () => {
    const browser = new Client();
    browser.env = TWILIO;
    const res = await browser.post('/api/v1/public/my/phone/start', { phone: phoneOf() });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls).toHaveLength(0);
  });

  it('does not spend SMS on canceled, finished, missed or past appointments, or demos', async () => {
    const biz = await setupBusiness('sms-inactive');
    const phone = phoneOf();
    const { booking } = await book(biz.slug, biz.serviceId, phone);
    async function noSend() {
      const browser = new Client();
      browser.env = TWILIO;
      const start = await browser.post('/api/v1/public/my/phone/start', { phone });
      expect(start.status).toBe(200);
      expect(await start.json()).toEqual({ ok: true });
      expect(calls).toHaveLength(0);
    }
    for (const status of ['canceled', 'completed', 'no_show']) {
      await env.DB.prepare('UPDATE bookings SET status = ?1 WHERE id = ?2').bind(status, booking.id).run();
      await noSend();
    }
    const secondPhone = phoneOf();
    const other = await book(biz.slug, biz.serviceId, secondPhone, 4);
    const browser = new Client();
    browser.env = TWILIO;
    await env.DB.prepare('UPDATE bookings SET starts_at=?1, ends_at=?2 WHERE id=?3')
      .bind(Date.now() - 3600000, Date.now() - 1000, other.booking.id)
      .run();
    expect((await browser.post('/api/v1/public/my/phone/start', { phone: secondPhone })).status).toBe(200);
    await env.DB.prepare('UPDATE businesses SET is_demo=1 WHERE id=?1').bind(biz.businessId).run();
    await env.DB.prepare('UPDATE bookings SET starts_at=?1, ends_at=?2 WHERE id=?3')
      .bind(Date.now() + 3600000, Date.now() + 7200000, other.booking.id)
      .run();
    expect((await browser.post('/api/v1/public/my/phone/start', { phone: secondPhone })).status).toBe(200);
    expect(calls).toHaveLength(0);
  });

  it('records only numeric Twilio diagnostics and never retries a rejected send', async () => {
    const biz = await setupBusiness('sms-reject');
    const phone = phoneOf();
    await book(biz.slug, biz.serviceId, phone);
    const browser = new Client();
    browser.env = TWILIO;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    reply = Response.json({ code: 20003, message: `sensitive ${phone}` }, { status: 401 });
    const response = await browser.post('/api/v1/public/my/phone/start', { phone });
    expect(response.status).toBe(422);
    expect(calls).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"providerCode":20003'));
    const output = JSON.stringify(warn.mock.calls) + (await response.text());
    expect(output).not.toContain(phone);
    expect(output).not.toContain('sensitive');
    expect(output).not.toContain('test-token');
  });

  it('only an admin can check the Verify service and the check never sends a code', async () => {
    const { client, email } = await setupBusiness('sms-check');
    const path = '/api/v1/admin/health/verify-service';
    client.env = TWILIO;
    expect((await client.post(path)).status).toBe(403);
    expect(calls).toHaveLength(0);
    await env.DB.prepare('UPDATE users SET is_super_admin = 1 WHERE email = ?1').bind(email).run();
    client.env = { ...TWILIO, TWILIO_VERIFY_SERVICE_SID: ` ${TWILIO.TWILIO_VERIFY_SERVICE_SID}\n` };
    reply = Response.json({ sid: TWILIO.TWILIO_VERIFY_SERVICE_SID, account_sid: TWILIO.TWILIO_ACCOUNT_SID });
    expect(await (await client.post(path)).json()).toEqual({ status: 'connected' });
    expect(calls[0]?.url).toBe(`https://verify.twilio.com/v2/Services/${TWILIO.TWILIO_VERIFY_SERVICE_SID}`);
    expect(calls[0]?.form.size).toBe(0);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const [status, expected] of [
      [401, 'auth'],
      [404, 'service'],
      [503, 'unavailable'],
    ] as const) {
      reply = Response.json({ message: 'private' }, { status });
      expect(await (await client.post(path)).json()).toEqual({ status: expected });
    }
    expect(
      calls.every((c) => c.method === 'GET' && c.form.size === 0 && !c.url.endsWith('/Verifications')),
    ).toBe(true);
  });

  it('takes only Israeli mobile numbers, and limits codes per number', async () => {
    const biz = await setupBusiness('sms-limits');
    const phone = phoneOf();
    await book(biz.slug, biz.serviceId, phone);
    const browser = new Client();
    browser.env = TWILIO;
    const landline = await browser.post('/api/v1/public/my/phone/start', { phone: '03-5551234' });
    expect(landline.status).toBe(400);
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const other = new Client();
      other.env = TWILIO;
      statuses.push((await other.post('/api/v1/public/my/phone/start', { phone })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(calls).toHaveLength(3);
  });
});
