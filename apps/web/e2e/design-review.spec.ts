import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { createStudio, ORIGIN } from './fixtures';

/**
 * Pictures of the business page and its parts for design review (set DESIGN_SHOTS=<dir>).
 * Skipped in normal test runs. Local test data only.
 */
const OUT = process.env.DESIGN_SHOTS;
test.skip(!OUT, 'set DESIGN_SHOTS=<dir>');

async function settle(page: Page) {
  await page.locator('h1').first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

async function snap(page: Page, name: string, isMobile: boolean, fullPage = true) {
  await page.screenshot({ path: `${OUT}/${isMobile ? 'm' : 'd'}-${name}.png`, fullPage });
}

test('business pages for design review', async ({ page, isMobile }) => {
  test.slow();
  // Sections fade in on scroll; a full-page picture needs them all shown.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // A studio with a round logo, a cover photo, a gallery and services with pictures.
  const { businessId, slug } = await createStudio(page);
  const req = page.context().request;
  const headers = { origin: ORIGIN };
  const logo = readFileSync(new URL('./assets/svc-gel.webp', import.meta.url));
  const up = await req.post(
    `/api/v1/biz/${businessId}/media?kind=logo&alt=${encodeURIComponent('לוגו')}&w=202&h=138`,
    {
      headers: { ...headers, 'content-type': 'image/webp' },
      data: logo,
    },
  );
  expect(up.ok(), await up.text()).toBeTruthy();
  const design = (await (await req.get(`/api/v1/biz/${businessId}/page-design`)).json()) as {
    published: { gallery: string[] };
  };
  const pub = await req.post(`/api/v1/biz/${businessId}/page-design/publish`, {
    headers,
    data: { theme: { accent: null, font: null, logoStyle: 'round' }, gallery: design.published.gallery },
  });
  expect(pub.ok(), await pub.text()).toBeTruthy();

  await page.context().clearCookies();
  await page.goto(`/b/${slug}`);
  await settle(page);
  await snap(page, '1-studio-top', isMobile, false);
  await snap(page, '2-studio-full', isMobile);
  if (isMobile) {
    // The bars stay fixed on a phone, so show the lower parts as the screen shows them.
    await page
      .getByRole('heading', { name: /שירותים/ })
      .first()
      .evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.mouse.wheel(0, -80);
    await page.waitForTimeout(300);
    await snap(page, '2b-services', isMobile, false);
    await page.locator('.business-story').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(300);
    await snap(page, '2c-about', isMobile, false);
  }
  await page.getByRole('region', { name: 'פרטי העסק' }).scrollIntoViewIfNeeded();
  await page
    .getByRole('region', { name: 'פרטי העסק' })
    .screenshot({ path: `${OUT}/${isMobile ? 'm' : 'd'}-3-details.png` });

  // The demo businesses: one with a wide logo, one with no logo.
  for (const demo of ['demo-mila', 'demo-barber']) {
    await page.goto(`/b/${demo}`);
    await settle(page);
    await snap(page, `4-${demo}-top`, isMobile, false);
  }
});
