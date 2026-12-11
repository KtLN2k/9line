import { mkdirSync } from 'node:fs';
import { type Browser, type Page, test } from '@playwright/test';
import { createOwner, createStudio } from './fixtures';

/**
 * Phase 2C visual record for the PR (run with SCREENSHOTS=1). Output: docs/screenshots/phase-2c/.
 * Local test data only. Files named "*-mocked-*" render the UI with a mocked API response, because
 * the live state needs external credentials (see the PR description).
 */
const OUT = new URL('../../../docs/screenshots/phase-2c/', import.meta.url).pathname;
const WIDTHS = [
  { w: 320, h: 640, mobile: true },
  { w: 375, h: 812, mobile: true },
  { w: 390, h: 844, mobile: true },
  { w: 768, h: 1024, mobile: true },
  { w: 1024, h: 768, mobile: false },
  { w: 1440, h: 900, mobile: false },
  { w: 1920, h: 1080, mobile: false },
];

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1');
test.beforeEach(({ isMobile: _isMobile }, info) => {
  test.skip(info.project.name !== 'desktop', 'one project is enough');
  mkdirSync(OUT, { recursive: true });
});

function context(
  browser: Browser,
  w: number,
  h: number,
  mobile: boolean,
  motion: 'reduce' | 'no-preference',
) {
  return browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 2,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    reducedMotion: motion,
    extraHTTPHeaders: { 'cf-connecting-ip': `10.7.${w % 250}.${Math.floor(Math.random() * 250)}` },
  });
}

async function settle(page: Page) {
  await page.locator('h1').first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

for (const { w, h, mobile } of WIDTHS) {
  test(`landing + MILA @ ${w}`, async ({ browser }) => {
    const ctx = await context(browser, w, h, mobile, 'reduce');
    const page = await ctx.newPage();
    await page.goto('/');
    await settle(page);
    await page.screenshot({ path: `${OUT}landing-${w}.png`, fullPage: true });
    await page.goto('/b/demo-mila');
    await settle(page);
    await page.screenshot({ path: `${OUT}mila-${w}.png`, fullPage: w >= 1024 });
    if (w < 1024) await page.screenshot({ path: `${OUT}mila-${w}-full.png`, fullPage: true });
    await ctx.close();
  });
}

test('iPhone mockup: the live demo at several moments', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await context(browser, 1440, 900, false, 'no-preference');
  const page = await ctx.newPage();
  await page.goto('/');
  await settle(page);
  const phone = page.locator('figure.iphone').first();
  await phone.waitFor();
  const moments = [
    ['1-page', 1500],
    ['2-service', 6000],
    ['3-time', 11000],
    ['4-details', 16500],
    ['5-confirm', 21500],
  ] as const;
  let elapsed = 0;
  for (const [name, at] of moments) {
    await page.waitForTimeout(at - elapsed);
    elapsed = at;
    await phone.screenshot({ path: `${OUT}iphone-${name}.png` });
  }
  await phone.getByText('זו הדגמה').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(400);
  await phone.screenshot({ path: `${OUT}iphone-6-success.png` });
  // Hero with the phone in context.
  await page.screenshot({ path: `${OUT}hero-1440.png` });
  await ctx.close();
});

for (const { w, h, mobile } of WIDTHS.filter((x) => [390, 1440].includes(x.w))) {
  test(`page editor @ ${w}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const ctx = await context(browser, w, h, mobile, 'reduce');
    const page = await ctx.newPage();
    await createStudio(page);
    await page.goto('/app/page');
    await settle(page);
    const designer = page.getByRole('heading', { name: 'עיצוב העמוד' });
    await designer.scrollIntoViewIfNeeded();
    const pick = (name: string | RegExp) =>
      page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name }) })
        .click();
    await page.getByRole('tab', { name: 'צבע' }).click();
    await pick('ירוק בקבוק');
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}editor-colour-${w}.png`, fullPage: true });
    await page.getByRole('tab', { name: 'גופן' }).click();
    await pick(/Frank Ruhl Libre/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}editor-font-${w}.png`, fullPage: true });
    await page.getByRole('tab', { name: 'לוגו' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}editor-logo-${w}.png`, fullPage: true });
    await page.getByRole('tab', { name: 'תמונות' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}editor-photos-${w}.png`, fullPage: true });
    if (!mobile) {
      await pick('מחשב');
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}editor-desktop-preview-${w}.png`, fullPage: true });
    }
    await ctx.close();
  });

  test(`integrations @ ${w}`, async ({ browser }) => {
    const ctx = await context(browser, w, h, mobile, 'reduce');
    const page = await ctx.newPage();
    await createOwner(page);
    await page.goto('/app/integrations');
    await settle(page);
    await page.screenshot({ path: `${OUT}integrations-${w}.png`, fullPage: true });
    await page.getByRole('button', { name: 'יצירת קישור ליומן' }).click();
    await page.getByLabel('הקישור שלכם').waitFor();
    await page.screenshot({ path: `${OUT}integrations-feed-link-${w}.png`, fullPage: true });
    // Connected states need Google + Resend credentials: rendered here from a mocked status response.
    await page.route('**/api/v1/biz/*/integrations', (r) =>
      r.fulfill({
        json: {
          google: {
            state: 'connected',
            error: null,
            accountEmail: 'studio.owner@gmail.com',
            calendarName: 'MILA סטודיו לציפורניים · 9line',
            lastSyncedAt: Date.now() - 2 * 60_000,
            pending: 0,
            canChoose: true,
            canCreate: true,
          },
          feed: { active: true, createdAt: Date.now() - 86_400_000, lastFetchedAt: Date.now() - 9 * 60_000 },
          email: { configured: true },
        },
      }),
    );
    await page.reload();
    await settle(page);
    await page.screenshot({ path: `${OUT}integrations-mocked-connected-${w}.png`, fullPage: true });
    await ctx.close();
  });

  test(`MILA booking flow @ ${w}`, async ({ browser }) => {
    const ctx = await context(browser, w, h, mobile, 'reduce');
    const page = await ctx.newPage();
    await page.goto('/b/demo-mila');
    await settle(page);
    const d = page.getByRole('dialog');
    if (mobile) {
      await page.locator('[data-demo=open-booking-phone]').click();
      await d.locator('[data-demo=slot]').nth(3).click();
      await page.screenshot({ path: `${OUT}booking-time-${w}.png` });
      await d.locator('[data-demo=time-next]').click();
    } else {
      const card = page.locator('#booking');
      await card.locator('[data-demo=slot]').nth(3).click();
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}booking-time-${w}.png` });
      await card.locator('[data-demo=inline-next]').click();
    }
    await d.getByLabel('שם מלא').fill('נועה כהן');
    await d.getByLabel('טלפון נייד').fill('050-0000000');
    await d.getByRole('checkbox').check();
    await page.screenshot({ path: `${OUT}booking-details-${w}.png` });
    await d.locator('[data-demo=details-next]').click();
    await page.screenshot({ path: `${OUT}booking-confirm-${w}.png` });
    await d.locator('[data-demo=confirm]').click();
    await d.getByText('זו הדגמה').waitFor();
    await page.screenshot({ path: `${OUT}booking-success-${w}.png` });
    await ctx.close();
  });
}

/** Short video of the landing animations: header, hero demo loop, FAQ. */
test('animations video', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    recordVideo: { dir: `${OUT}video-raw/`, size: { width: 1280, height: 800 } },
  });
  const page = await ctx.newPage();
  await page.goto('/');
  await settle(page);
  await page.waitForTimeout(26_000); // one full loop of the hero demo
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(1200); // sticky header shrinks
  await page.getByRole('heading', { name: /שני צדדים/ }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(6000);
  const faq = page.locator('#faq');
  await faq.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await faq.getByRole('button').first().click();
  await page.waitForTimeout(1200);
  await faq.getByRole('button').nth(1).click();
  await page.waitForTimeout(1500);
  await ctx.close();
});
