import { readFileSync } from 'node:fs';
import { test as base, expect, type Page } from '@playwright/test';

/**
 * - Fails any test that logs a console error or CSP violation.
 * - Gives every test its own client IP (only honoured locally; Cloudflare sets this header itself in
 *   production), so per-IP rate limits behave as they would for separate real visitors.
 */
export const test = base.extend<{ consoleErrors: string[]; clientIp: string }>({
  clientIp: [
    async ({ context }, use) => {
      const ip = `10.${rand()}.${rand()}.${rand()}`;
      await context.setExtraHTTPHeaders({ 'cf-connecting-ip': ip });
      await use(ip);
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (msg) => {
        // 401 (a wrong password), 404 and 409 resource logs are expected where a test exercises those paths.
        if (msg.type() === 'error' && !/status of (401|404|409)/.test(msg.text())) errors.push(msg.text());
      });
      page.on('pageerror', (err) => errors.push(err.message));
      await use(errors);
      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

function rand() {
  return Math.floor(Math.random() * 250) + 1;
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

export const ORIGIN = 'http://localhost:4173';

/**
 * A real owner account with a published business, created through the public API
 * (the browser context shares the session cookie).
 */
export async function createOwner(page: Page, { publish = true }: { publish?: boolean } = {}) {
  const req = page.context().request;
  const headers = { origin: ORIGIN };
  const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const email = `owner-${tag}@example.com`;
  const ok = async (r: Awaited<ReturnType<typeof req.post>>): Promise<Record<string, unknown>> => {
    expect(r.ok(), `${r.url()} → ${r.status()} ${await r.text()}`).toBeTruthy();
    return (await r.json()) as Record<string, unknown>;
  };
  await ok(
    await req.post('/api/v1/auth/register', {
      headers,
      data: { name: 'בעלת עסק', email, password: 'e2e-password-123' },
    }),
  );
  const { id } = await ok(
    await req.post('/api/v1/biz', {
      headers,
      data: { name: `עסק בדיקה ${tag}`, category: 'barber', city: 'חיפה' },
    }),
  );
  await ok(
    await req.post(`/api/v1/biz/${id}/services`, {
      headers,
      data: { name: 'תספורת', durationMinutes: 30, priceAgorot: 8000 },
    }),
  );
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440 }));
  await ok(await req.put(`/api/v1/biz/${id}/hours`, { headers, data: { hours } }));
  for (const step of [1, 2, 3, 4])
    await ok(await req.post(`/api/v1/biz/${id}/onboarding-step`, { headers, data: { step } }));
  const slug = `e2e-${tag}`;
  if (publish) await ok(await req.post(`/api/v1/biz/${id}/publish`, { headers, data: { slug } }));
  return { email, businessId: id as string, slug };
}

/**
 * A mobile number unlikely to repeat between runs. The local D1 keeps rate-limit rows,
 * so a fixed test number hits the real per-phone booking limit when the suite is re-run.
 */
export function uniquePhone(prefix = '052') {
  const digits = String(Math.floor(Math.random() * 9_000_000) + 1_000_000);
  return { input: `${prefix}-${digits}`, display: `${prefix}-${digits.slice(0, 3)}-${digits.slice(3)}` };
}

export function uniqueIp() {
  const n = () => Math.floor(Math.random() * 254) + 1;
  return `10.${n()}.${n()}.${n()}`;
}

/**
 * A published nail studio with photos and service images, shaped like the design reference.
 * The photos in e2e/assets are cropped from the owner-provided reference mockup and are used
 * only to seed test and screenshot data; they are not part of the app.
 */
export async function createStudio(page: Page) {
  const req = page.context().request;
  const headers = { origin: ORIGIN };
  const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const ok = async (r: Awaited<ReturnType<typeof req.post>>): Promise<Record<string, unknown>> => {
    expect(r.ok(), `${r.url()} → ${r.status()} ${await r.text()}`).toBeTruthy();
    return (await r.json()) as Record<string, unknown>;
  };
  await ok(
    await req.post('/api/v1/auth/register', {
      headers,
      data: { name: 'בעלת סטודיו', email: `studio-${tag}@example.com`, password: 'e2e-password-123' },
    }),
  );
  const { id } = await ok(
    await req.post('/api/v1/biz', {
      headers,
      data: {
        name: 'MILA סטודיו לציפורניים',
        category: 'nails',
        city: 'תל אביב',
        address: 'דיזנגוף 100',
        description: 'סטודיו בוטיק לציפורניים בתל אביב, עם דגש על תוצאה מדויקת, בריאה ומוקפדת.',
        phone: '03-7635290',
        whatsapp: '050-7635290',
      },
    }),
  );
  const assets = new URL('./assets/', import.meta.url);
  const upload = async (file: string, kind: 'cover' | 'gallery', alt: string, w: number, h: number) => {
    const body = readFileSync(new URL(file, assets));
    const qs = new URLSearchParams({ kind, alt, w: String(w), h: String(h) });
    const r = await ok(
      await req.post(`/api/v1/biz/${id}/media?${qs}`, {
        headers: { ...headers, 'content-type': 'image/webp' },
        data: body,
      }),
    );
    return r.id as string;
  };
  await upload('studio.webp', 'cover', 'הסטודיו: שולחנות עבודה ומדף לקים', 900, 290);
  await upload('hands.webp', 'gallery', 'טיפול מניקור', 388, 146);
  await upload('polish.webp', 'gallery', 'בקבוקי לק בגוונים חמים', 388, 128);
  const services = [
    { name: 'לק ג׳ל', durationMinutes: 45, priceAgorot: 12000, file: 'svc-gel.webp' },
    { name: 'מניקור', durationMinutes: 30, priceAgorot: 8000, file: 'svc-manicure.webp' },
    { name: 'מבנה אנטומי', durationMinutes: 75, priceAgorot: 16000, file: 'svc-builder.webp' },
  ];
  for (const s of services) {
    const imageMediaId = await upload(s.file, 'gallery', s.name, 202, 138);
    await ok(
      await req.post(`/api/v1/biz/${id}/services`, {
        headers,
        data: { name: s.name, durationMinutes: s.durationMinutes, priceAgorot: s.priceAgorot, imageMediaId },
      }),
    );
  }
  const hours = [
    ...[0, 1, 2, 3, 4].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1200 })),
    { weekday: 5, startMinute: 600, endMinute: 960 },
  ];
  await ok(await req.put(`/api/v1/biz/${id}/hours`, { headers, data: { hours } }));
  for (const step of [1, 2, 3, 4])
    await ok(await req.post(`/api/v1/biz/${id}/onboarding-step`, { headers, data: { step } }));
  const slug = `mila-${tag}`;
  await ok(await req.post(`/api/v1/biz/${id}/publish`, { headers, data: { slug } }));
  return { businessId: id as string, slug };
}
