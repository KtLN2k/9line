import AxeBuilder from '@axe-core/playwright';
import type { Locator } from '@playwright/test';
import { createOwner, createStudio, expect, test } from './fixtures';

const pages = [
  '/',
  '/b/demo-barber',
  '/b/demo-mila',
  '/b/no-such-place',
  '/register',
  '/login',
  '/forgot-password',
  '/privacy',
  '/terms',
  '/accessibility',
  '/contact',
];

for (const path of pages) {
  test(`axe: ${path} has no WCAG A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await page.locator('h1').first().waitFor();
    // Measure the settled UI, not mid-animation opacity.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const summary = results.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    );
    expect(summary).toEqual([]);
  });
}

async function axe(page: import('@playwright/test').Page) {
  await page.locator('h1').first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test('axe: signed-in owner screens have no WCAG A/AA violations', async ({ page }) => {
  const { slug } = await createOwner(page);
  for (const path of [
    '/app',
    '/app/calendar',
    '/app/business',
    '/app/bookings',
    '/app/customers',
    '/app/services',
    '/app/availability',
    '/app/page',
    '/app/integrations',
    '/app/notifications',
    '/app/team',
    '/app/settings',
    '/onboarding',
    `/b/${slug}`,
  ]) {
    await page.goto(path);
    expect(await axe(page), path).toEqual([]);
  }
});

test('axe: business page with photos and the booking dialog have no WCAG A/AA violations', async ({
  page,
  isMobile,
}) => {
  const { slug } = await createStudio(page);
  await page.context().clearCookies();
  await page.goto(`/b/${slug}`);
  const slots = (scope: Locator) =>
    scope.locator('fieldset button[aria-pressed]').filter({ hasText: /^\d\d:\d\d$/ });
  if (isMobile) {
    await page.getByRole('button', { name: 'בחירת מועד' }).click();
    await slots(page.getByRole('dialog')).first().waitFor();
  } else {
    await slots(page.locator('#booking')).first().click();
    expect(await axe(page)).toEqual([]);
    await page.getByRole('button', { name: 'המשך לפרטים' }).click();
    await page.getByRole('dialog').getByLabel('שם מלא').waitFor();
  }
  expect(await axe(page)).toEqual([]);
});

test('keyboard: skip link is first and moves focus to main', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'keyboard on desktop');
  await page.goto('/');
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'דילוג לתוכן הראשי' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('touch targets in mobile app nav are at least 44px', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile only');
  await createOwner(page);
  await page.goto('/app');
  const items = page
    .getByRole('navigation', { name: 'ניווט במערכת' })
    .locator('visible=true')
    .locator('a, button');
  for (const box of await items.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
});
