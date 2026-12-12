import { describe, expect, it } from 'vitest';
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
