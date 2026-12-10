import { mkdirSync } from 'node:fs';
import { addDays, getZonedParts, toIsoDate } from '@9line/shared';
import { expect, type Page, test } from '@playwright/test';
import { createOwner, createStudio, ORIGIN, uniquePhone } from './fixtures';

/**
 * Visual record for PR review (run with `pnpm screenshots`). Skipped in normal test runs.
 * Output: docs/screenshots/<page>-<width>.png — demo data and local test accounts only.
 */
const OUT = new URL('../../../docs/screenshots/', import.meta.url).pathname;
const publicPages = [
  { name: 'landing', path: '/' },
  { name: 'business-demo', path: '/b/demo-barber' },
  { name: 'register', path: '/register' },
  { name: 'not-found', path: '/b/no-such-place' },
];
const ownerPages = [
  { name: 'app-overview', path: '/app' },
  { name: 'app-calendar', path: '/app/calendar' },
  { name: 'app-bookings', path: '/app/bookings' },
  { name: 'app-services', path: '/app/services' },
  { name: 'app-availability', path: '/app/availability' },
  { name: 'app-page', path: '/app/page' },
  { name: 'onboarding-publish', path: '/onboarding' },
];
const widths = [
  { w: 320, h: 640, mobile: true },
  { w: 375, h: 812, mobile: true },
  { w: 390, h: 844, mobile: true },
  { w: 430, h: 932, mobile: true },
  { w: 768, h: 1024, mobile: true },
  { w: 1024, h: 768, mobile: false },
  { w: 1440, h: 900, mobile: false },
  { w: 1920, h: 1080, mobile: false },
];

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1');

async function context(browser: import('@playwright/test').Browser, w: number, h: number, mobile: boolean) {
  return browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 2,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'cf-connecting-ip': `10.9.${w % 250}.${Math.floor(Math.random() * 250)}` },
  });
}

async function settle(page: Page) {
  await page.locator('h1').first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

/** A few bookings tomorrow so the dashboard is not empty (local test data). */
async function seedBookings(page: Page, slug: string) {
  const req = page.context().request;
  const biz = (await (await req.get(`/api/v1/public/businesses/${slug}`)).json()).business;
  const date = toIsoDate(addDays(getZonedParts(Date.now(), 'Asia/Jerusalem'), 1));
  const av = await (
    await req.get(
      `/api/v1/public/businesses/${slug}/availability?serviceId=${biz.services[0].id}&from=${date}&days=1`,
    )
  ).json();
  const slots = av.days[0].slots as { startsAt: number }[];
  const people = [
    ['נועה ברק', uniquePhone('050').input, 40],
    ['איתי שגיא', uniquePhone('052').input, 44],
    ['מאיה רון', uniquePhone('054').input, 52],
  ] as const;
  for (const [name, phone, i] of people) {
    const s = slots[i];
    if (!s) continue;
    const res = await req.post(`/api/v1/public/businesses/${slug}/bookings`, {
      headers: { origin: ORIGIN, 'cf-connecting-ip': `10.8.${i}.${Math.floor(Math.random() * 250)}` },
      data: {
        serviceId: biz.services[0].id,
        startsAt: s.startsAt,
        name,
        phone,
        consent: true,
        idempotencyKey: `shot-${slug}-${i}`,
      },
    });
    expect(res.status()).toBe(201);
  }
  return date;
}

for (const { w, h, mobile } of widths) {
  for (const p of publicPages) {
    test(`${p.name} @ ${w}`, async ({ browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'one project is enough');
      mkdirSync(OUT, { recursive: true });
      const ctx = await context(browser, w, h, mobile);
      const page = await ctx.newPage();
      await page.goto(p.path);
      await settle(page);
      await page.screenshot({
        path: `${OUT}${p.name}-${w}.png`,
        fullPage: p.name === 'landing' || p.name.startsWith('business'),
      });
      await ctx.close();
    });
  }
}

for (const { w, h, mobile } of widths.filter((x) => [390, 1440].includes(x.w))) {
  test(`owner screens + booking flow @ ${w}`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one project is enough');
    test.setTimeout(120_000);
    mkdirSync(OUT, { recursive: true });
    const ctx = await context(browser, w, h, mobile);
    const page = await ctx.newPage();
    const { slug } = await createOwner(page);
    const date = await seedBookings(page, slug);
    for (const p of ownerPages) {
      await page.goto(
        p.path === '/app/calendar' ? `${p.path}?view=${mobile ? 'day' : 'week'}&date=${date}` : p.path,
      );
      await settle(page);
      await page.screenshot({ path: `${OUT}${p.name}-${w}.png`, fullPage: p.name !== 'app-calendar' });
    }
    await ctx.close();
  });
}

/** A business page with photos and service images, shaped like the design reference. */
for (const { w, h, mobile } of widths) {
  test(`business-studio @ ${w}`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one project is enough');
    mkdirSync(OUT, { recursive: true });
    const ctx = await context(browser, w, h, mobile);
    const page = await ctx.newPage();
    const { slug } = await createStudio(page);
    await ctx.clearCookies();
    await page.goto(`/b/${slug}`);
    await settle(page);
    // Phones: the first screen, as in the reference (the booking bar is fixed to the viewport).
    await page.screenshot({ path: `${OUT}business-studio-${w}.png`, fullPage: w >= 1024 });
    if (w < 1024) await page.screenshot({ path: `${OUT}business-studio-${w}-full.png`, fullPage: true });
    await ctx.close();
  });
}

/** The customer booking flow on the studio page, signed out. */
for (const { w, h, mobile } of widths.filter((x) => [390, 1440].includes(x.w))) {
  test(`booking flow @ ${w}`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one project is enough');
    mkdirSync(OUT, { recursive: true });
    const ctx = await context(browser, w, h, mobile);
    const page = await ctx.newPage();
    const { slug } = await createStudio(page);
    await ctx.clearCookies();
    await page.goto(`/b/${slug}`);
    await settle(page);
    const d = page.getByRole('dialog');
    const slotIn = (scope: import('@playwright/test').Locator) =>
      scope
        .locator('fieldset button[aria-pressed]')
        .filter({ hasText: /^\d\d:\d\d$/ })
        .nth(2);
    if (mobile) {
      await page.getByRole('button', { name: 'בחירת מועד' }).click();
      await slotIn(d).click();
      await page.screenshot({ path: `${OUT}booking-time-${w}.png` });
      await d.getByRole('button', { name: /^המשך ·/ }).click();
    } else {
      const card = page.locator('#booking');
      await slotIn(card).click();
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}booking-time-${w}.png` });
      await card.getByRole('button', { name: 'המשך לפרטים' }).click();
    }
    await d.getByLabel('שם מלא').fill('לקוחה לדוגמה');
    await d.getByLabel('טלפון נייד').fill(uniquePhone('053').input);
    await d.getByRole('checkbox').check();
    await page.screenshot({ path: `${OUT}booking-details-${w}.png` });
    await d.getByRole('button', { name: 'המשך' }).click();
    await page.screenshot({ path: `${OUT}booking-summary-${w}.png` });
    await d.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await d.getByText('מספר אישור').waitFor();
    await page.screenshot({ path: `${OUT}booking-success-${w}.png` });
    await ctx.close();
  });
}
