import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { b64url } from '../worker/lib/crypto';
import { REMINDER_LEAD_MS, sendCustomerReminders } from '../worker/lib/customer-reminders';
import { Client, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const KEY: TestEnv = { TOKEN_ENCRYPTION_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=' };
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/reminder-browser-1';

async function vapid(): Promise<TestEnv> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const pub = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  return {
    VAPID_PUBLIC_KEY: b64url(pub),
    VAPID_PRIVATE_KEY: jwk.d as string,
    VAPID_SUBJECT: 'mailto:owner-alerts@example.test',
  };
}

/** The keys a browser sends with its subscription. */
async function browserKeys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  return { p256dh: b64url(raw), auth: b64url(crypto.getRandomValues(new Uint8Array(16))) };
}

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

describe('my bookings: a reminder in the browser', () => {
  let seen: { url: string; headers: Headers }[];
  let answer: () => Response;
  beforeEach(() => {
    seen = [];
    answer = () => new Response(null, { status: 201 });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith('https://fcm.googleapis.com/fcm/send/'))
        throw new Error(`unexpected request ${url}`);
      seen.push({ url, headers: new Headers(init?.headers) });
      return answer();
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('only takes the browsers’ own push services, and only for a booking still ahead', async () => {
    const biz = await setupBusiness('my-reminder-rules');
    const made = await book(biz.slug, biz.serviceId, phoneOf());
    const client = new Client();
    const keys = await browserKeys();
    const evil = await client.post(`/api/v1/public/manage/${made.manageToken}/reminder`, {
      endpoint: 'https://push.evil.test/x',
      keys,
    });
    expect(evil.status).toBe(400);
    const missing = await client.post('/api/v1/public/manage/not-a-real-token-at-all-xxxxx/reminder', {
      endpoint: ENDPOINT,
      keys,
    });
    expect(missing.status).toBe(404);
    await env.DB.prepare(`UPDATE bookings SET status = 'canceled' WHERE id = ?1`).bind(made.booking.id).run();
    const canceled = await client.post(`/api/v1/public/manage/${made.manageToken}/reminder`, {
      endpoint: ENDPOINT,
      keys,
    });
    expect(canceled.status).toBe(422);
  });

  it('reminds once about two hours before, again after a move, and forgets a browser that left', async () => {
    const biz = await setupBusiness('my-reminder-send');
    const made = await book(biz.slug, biz.serviceId, phoneOf());
    const client = new Client();
    const ok = await client.post(`/api/v1/public/manage/${made.manageToken}/reminder`, {
      endpoint: ENDPOINT,
      keys: await browserKeys(),
    });
    expect(ok.status).toBe(200);
    const cfg = { ...env, ...KEY, ...(await vapid()) } as typeof env;
    const startsAt = made.booking.startsAt;

    // Too early: nothing yet.
    expect(await sendCustomerReminders(cfg, startsAt - REMINDER_LEAD_MS - 60_000)).toBe(0);
    expect(seen).toHaveLength(0);

    // Inside the two hours: one reminder, then never the same one twice.
    expect(await sendCustomerReminders(cfg, startsAt - REMINDER_LEAD_MS + 60_000)).toBe(1);
    expect(seen[0]?.url).toBe(ENDPOINT);
    expect(seen[0]?.headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
    // It may wait for an offline browser only until the booking starts, not a full day.
    expect(Number(seen[0]?.headers.get('ttl'))).toBe((REMINDER_LEAD_MS - 60_000) / 1000);
    expect(await sendCustomerReminders(cfg, startsAt - REMINDER_LEAD_MS + 120_000)).toBe(0);
    expect(seen).toHaveLength(1);

    // Moved to a new time: reminded for the new time.
    const moved = startsAt + 3600_000;
    await env.DB.prepare('UPDATE bookings SET starts_at = ?2, ends_at = ?3 WHERE id = ?1')
      .bind(made.booking.id, moved, moved + 3600_000)
      .run();
    answer = () => new Response(null, { status: 410 });
    expect(await sendCustomerReminders(cfg, moved - REMINDER_LEAD_MS + 60_000)).toBe(0);
    expect(seen).toHaveLength(2);
    const left = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM booking_push_subscriptions WHERE booking_id = ?1',
    )
      .bind(made.booking.id)
      .first<{ n: number }>();
    expect(left?.n).toBe(0);
  });

  it('sends nothing for a canceled booking, and clears rows a day after the booking', async () => {
    const biz = await setupBusiness('my-reminder-cancel');
    const made = await book(biz.slug, biz.serviceId, phoneOf());
    await new Client().post(`/api/v1/public/manage/${made.manageToken}/reminder`, {
      endpoint: ENDPOINT,
      keys: await browserKeys(),
    });
    await env.DB.prepare(`UPDATE bookings SET status = 'canceled' WHERE id = ?1`).bind(made.booking.id).run();
    const cfg = { ...env, ...KEY, ...(await vapid()) } as typeof env;
    expect(await sendCustomerReminders(cfg, made.booking.startsAt - 60_000)).toBe(0);
    expect(seen).toHaveLength(0);
    await sendCustomerReminders(cfg, made.booking.startsAt + 3 * 86_400_000);
    const left = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM booking_push_subscriptions WHERE booking_id = ?1',
    )
      .bind(made.booking.id)
      .first<{ n: number }>();
    expect(left?.n).toBe(0);
  });
});

describe('my bookings: kept on this device', () => {
  it('keeps the links in a cookie that page scripts cannot read, and lists them fresh', async () => {
    const biz = await setupBusiness('my-cookie');
    const first = await book(biz.slug, biz.serviceId, phoneOf());
    const second = await book(biz.slug, biz.serviceId, phoneOf(), 4);
    const device = new Client();

    expect((await (await device.get('/api/v1/public/my')).json()) as unknown).toEqual({ bookings: [] });

    const add = await device.post('/api/v1/public/my', { tokens: [first.manageToken] });
    expect(add.status).toBe(200);
    const set = add.headers.getSetCookie().join('\n');
    expect(set).toMatch(/nl_my_bookings=/);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/Path=\/api\/v1\/public\/my/i);
    expect(set).toMatch(/SameSite=Strict/i);
    expect(await (await device.post('/api/v1/public/my', { tokens: [second.manageToken] })).status).toBe(200);
    // A made-up link is not kept.
    expect(
      (await device.post('/api/v1/public/my', { tokens: ['not-a-real-token-at-all-xxxxx'] })).status,
    ).toBe(404);

    const list = (await (await device.get('/api/v1/public/my')).json()) as {
      bookings: { token: string; code: string; status: string; businessName: string }[];
    };
    expect(list.bookings.map((b) => b.token)).toEqual([second.manageToken, first.manageToken]);
    expect(list.bookings[0]?.code).toBe(second.booking.code);
    expect(list.bookings[0]?.status).toBe('confirmed');

    // Another device has none of them.
    expect((await (await new Client().get('/api/v1/public/my')).json()) as unknown).toEqual({ bookings: [] });

    // A link that stopped working drops out; a forgotten one too.
    await env.DB.prepare('UPDATE booking_tokens SET revoked_at = ?2 WHERE booking_id = ?1')
      .bind(first.booking.id, Date.now())
      .run();
    const after = (await (await device.get('/api/v1/public/my')).json()) as { bookings: { token: string }[] };
    expect(after.bookings.map((b) => b.token)).toEqual([second.manageToken]);
    expect((await device.post('/api/v1/public/my/forget', { token: second.manageToken })).status).toBe(200);
    expect((await (await device.get('/api/v1/public/my')).json()) as unknown).toEqual({ bookings: [] });
  });
});
