import { mkdirSync } from 'node:fs';
import { test } from '@playwright/test';

/**
 * Visual record for PR review (run with `pnpm screenshots`). Skipped in normal test runs.
 * Output: docs/screenshots/<page>-<width>.png — demo data only.
 */
const OUT = new URL('../../../docs/screenshots/', import.meta.url).pathname;
const pages = [
  { name: 'landing', path: '/' },
  { name: 'business', path: '/b/demo-barber' },
  { name: 'app', path: '/app' },
  { name: 'register', path: '/register' },
  { name: 'not-found', path: '/b/no-such-place' },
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

for (const { w, h, mobile } of widths) {
  for (const p of pages) {
    test(`${p.name} @ ${w}`, async ({ browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'one project is enough');
      mkdirSync(OUT, { recursive: true });
      const ctx = await browser.newContext({
        viewport: { width: w, height: h },
        deviceScaleFactor: 2,
        isMobile: mobile,
        hasTouch: mobile,
        locale: 'he-IL',
        timezoneId: 'Asia/Jerusalem',
        reducedMotion: 'reduce',
      });
      const page = await ctx.newPage();
      await page.goto(p.path);
      await page.locator('h1').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${OUT}${p.name}-${w}.png`,
        fullPage: p.name === 'landing' || p.name === 'business',
      });
      await ctx.close();
    });
  }
}
