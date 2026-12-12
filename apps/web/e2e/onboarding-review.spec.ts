import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { createOwner, expect, test } from './fixtures';

/**
 * Pictures of every setup screen for a design review (before and after). Runs only when
 * ONBOARDING_SHOTS names a folder; written so it also runs against the previous design.
 */
const dir = process.env.ONBOARDING_SHOTS;

test.describe('setup screens for review', () => {
  test.skip(!dir, 'set ONBOARDING_SHOTS to take the pictures');
  test.describe.configure({ mode: 'serial' });

  const snap = async (page: Page, isMobile: boolean, name: string, fullPage = true) => {
    await page.waitForTimeout(700);
    mkdirSync(dir as string, { recursive: true });
    await page.screenshot({ path: `${dir}/${isMobile ? 'm' : 'd'}-${name}.png`, fullPage });
  };

  const gotoStep = async (page: Page, n: number) => {
    const menu = page.getByRole('button', { name: /כל השלבים/ });
    if (await menu.isVisible()) await menu.click();
    await page
      .getByRole('navigation', { name: 'שלבי ההקמה' })
      .getByRole('button', { name: new RegExp(`שלב ${n} מתוך 5`) })
      .click();
  };

  test('new business, the first questions', async ({ page, isMobile }) => {
    const tag = Date.now().toString(36);
    const req = page.context().request;
    await req.post('/api/v1/auth/register', {
      headers: { origin: 'http://localhost:4173' },
      data: { name: 'נועה', email: `shots-${tag}@example.com`, password: 'shots-password-123' },
    });
    await page.goto('/onboarding');
    await expect(page.getByLabel('שם העסק')).toBeVisible();
    await snap(page, isMobile, '01-name', false);
    await page.getByLabel('שם העסק').fill('סטודיו נועה');
    await page.getByRole('button', { name: 'המשך', exact: true }).click();
    await expect(page.getByRole('heading', { name: /במה העסק עוסק/ })).toBeVisible();
    await snap(page, isMobile, '02-category');
    await page.getByRole('button', { name: 'המשך', exact: true }).click();
    await expect(page.getByRole('heading', { name: /איפה אפשר למצוא אתכם/ })).toBeVisible();
    await snap(page, isMobile, '03-contact');
  });

  test('every step of an existing business', async ({ page, isMobile }) => {
    await createOwner(page, { publish: false });
    await page.goto('/onboarding');
    await expect(page.getByRole('heading', { level: 1, name: 'כמעט מוכן' })).toBeVisible();

    const menu = page.getByRole('button', { name: /כל השלבים/ });
    if (await menu.isVisible()) {
      await menu.click();
      await snap(page, isMobile, '04-step-menu', false);
      await page.keyboard.press('Escape');
    }

    await gotoStep(page, 1);
    await expect(page.getByRole('heading', { level: 1, name: 'ספרו לנו על העסק' })).toBeVisible();
    await snap(page, isMobile, '05-details');
    if (isMobile) await snap(page, isMobile, '05-details-screen', false);

    await gotoStep(page, 2);
    await expect(page.getByRole('heading', { level: 1, name: 'מתי אפשר לקבוע תור?' })).toBeVisible();
    await page.locator('#h-5-0-e').selectOption('14:00');
    await snap(page, isMobile, '06-hours');
    if (isMobile) await snap(page, isMobile, '06-hours-screen', false);
    await page.getByText('חופשות וימים מיוחדים').click();
    await snap(page, isMobile, '07-hours-exceptions');

    await gotoStep(page, 3);
    await expect(page.getByRole('heading', { level: 1, name: /שירותים/ })).toBeVisible();
    await snap(page, isMobile, '08-services');

    await gotoStep(page, 4);
    await expect(page.getByRole('heading', { level: 1, name: 'איך העמוד שלכם ייראה?' })).toBeVisible();
    await snap(page, isMobile, '09-design');
    if (isMobile) await snap(page, isMobile, '09-design-screen', false);
    const logo = page.getByRole('button', { name: /^תמונת פרופיל או לוגו/ });
    if (await logo.isVisible()) {
      await logo.click();
      await snap(page, isMobile, '10-design-logo');
      await page.getByRole('button', { name: /^גלריה/ }).click();
      await snap(page, isMobile, '11-design-gallery');
    }

    await gotoStep(page, 5);
    await expect(page.getByRole('heading', { level: 1, name: 'כמעט מוכן' })).toBeVisible();
    await expect(page.getByLabel('הכתובת פנויה')).toBeVisible();
    await snap(page, isMobile, '12-publish');
  });
});
