import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const API = '/api/v1/public/my/phone';
const verifyService = `VA${'a'.repeat(32)}`;
const verifySid = `VE${'b'.repeat(32)}`;
const config: TestEnv = {
  TWILIO_VERIFY_SERVICE_SID: verifyService,
  TWILIO_API_KEY_SID: 'test-api-key',
  TWILIO_API_KEY_SECRET: 'test-secret',
};
const mobile = () => `+97252${Math.floor(Math.random() * 9_000_000) + 1_000_000}`;

function provider() {
  let to = '';
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const form = init.body as URLSearchParams;
    switch (new URL(url).pathname) {
      case `/v2/Services/${verifyService}/Verifications`:
        to = form.get('To') ?? '';
        expect(form.get('Channel')).toBe('sms');
        return Response.json({ sid: verifySid, status: 'pending', to });
      case `/v2/Services/${verifyService}/VerificationCheck`:
        expect(form.get('VerificationSid')).toBe(verifySid);
        return Response.json({
          sid: verifySid,
          status: form.get('Code') === '123456' ? 'approved' : 'pending',
          to,
        });
      default:
        throw new Error('Unexpected provider request');
    }
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function privateBrowser(overrides: TestEnv = config) {
  const client = new Client();
  client.env = overrides;
  const doc = await client.req('GET', '/my', undefined, {
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Dest': 'document',
  });
  const key = /name="9line-my-view" content="([A-Za-z0-9_-]+)"/.exec(await doc.text())?.[1];
  if (!key) throw new Error('Missing private view key');
  const headers = { 'X-9line-My-View': key };
  return {
    client,
    get: () => client.req('GET', API, undefined, headers),
    post: (path: string, body = {}) => client.req('POST', `${API}/${path}`, body, headers),
  };
}

async function book(b: Awaited<ReturnType<typeof setupBusiness>>, phone: string, days: number) {
  const [y, m, d] = localDatePlus(days).split('-').map(Number) as [number, number, number];
  const client = new Client();
  const response = await client.post(`/api/v1/public/businesses/${b.slug}/bookings`, {
    serviceId: b.serviceId,
    startsAt: Date.UTC(y, m - 1, d, 8),
    name: 'נועה לקוחה',
    phone,
    idempotencyKey: crypto.randomUUID(),
    consent: true,
  });
  expect(response.status).toBe(201);
  return response.json<{ booking: { id: string; code: string }; manageToken: string }>();
}

afterEach(() => vi.unstubAllGlobals());

describe('customer booking lookup by SMS', () => {
  it('can list and open this number’s upcoming bookings across businesses only after SMS verification', async () => {
    const phone = mobile();
    const a = await setupBusiness('sms-branch-a');
    const b = await setupBusiness('sms-branch-b');
    const { booking: first, manageToken } = await book(a, phone, 3);
    const { booking: second } = await book(b, phone, 4);
    const { booking: other } = await book(a, mobile(), 4);
    const browser = await privateBrowser();
    const stranger = await privateBrowser();
    const twilio = provider();

    expect(await (await browser.get()).json()).toEqual({ enabled: true, expiresAt: null, bookings: [] });
    expect((await browser.client.get(API)).status).toBe(403);
    expect((await browser.client.post(`${API}/start`, { phone })).status).toBe(403);
    expect((await browser.post('start', { phone: '02-1234567' })).status).toBe(400);
    expect(twilio).not.toHaveBeenCalled();
    const start = await browser.post('start', { phone });
    expect(start.status).toBe(200);
    expect(start.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    expect((await browser.post('start', { phone })).status).toBe(429);
    expect((await stranger.post('verify', { code: '123456' })).status).toBe(400);
    expect((await browser.post('verify', { code: '000000' })).status).toBe(400);
    expect((await browser.post('verify', { code: '123456' })).status).toBe(200);
    expect((await browser.post('verify', { code: '123456' })).status).toBe(400);

    const listed = await browser.get();
    expect(listed.headers.get('cache-control')).toBe('private, no-store');
    const data = await listed.json<{ bookings: { id: string }[]; expiresAt: number }>();
    expect(data.expiresAt).toBeGreaterThan(Date.now());
    expect(data.bookings.map((item) => item.id)).toEqual([first.id, second.id]);
    expect(JSON.stringify(data)).not.toContain(phone);
    expect((await browser.post('manage', { bookingId: other.id })).status).toBe(404);

    const opened = await browser.post('manage', { bookingId: first.id });
    expect(opened.status).toBe(200);
    const { token } = await opened.json<{ token: string }>();
    const detailsPath = `/api/v1/public/manage/${token}`;
    const details = await browser.client.get(detailsPath);
    expect(await details.json()).toMatchObject({ booking: { code: null, customerName: null } });
    expect((await stranger.client.get(detailsPath)).status).toBe(404);
    const ics = await browser.client.get(`${detailsPath}/ics`);
    expect(ics.status).toBe(200);
    expect(await ics.text()).not.toContain(first.code);
    expect((await browser.client.post('/api/v1/public/my', { tokens: [token] })).status).toBe(404);
    expect((await browser.post('logout')).status).toBe(200);
    expect((await browser.client.get(detailsPath)).status).toBe(404);
    expect((await browser.client.get(`/api/v1/public/manage/${manageToken}`)).status).toBe(200);
    expect(
      (await env.DB.prepare('SELECT id FROM booking_tokens WHERE phone_access_hash IS NOT NULL').all())
        .results,
    ).toHaveLength(0);
  });

  it('hides SMS when unconfigured', async () => {
    const browser = await privateBrowser({});
    const twilio = provider();
    expect(await (await browser.get()).json()).toEqual({ enabled: false, expiresAt: null, bookings: [] });
    expect((await browser.post('start', { phone: mobile() })).status).toBe(422);
    expect(twilio).not.toHaveBeenCalled();
  });
});
