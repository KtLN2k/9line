import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const pages = [
  '/',
  '/b/demo-barber',
  '/b/no-such-place',
  '/app',
  '/app/calendar',
  '/register',
  '/login',
  '/forgot-password',
  '/privacy',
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
