import { createOwner, expect, test } from './fixtures';

test('the saved bookings link opens an isolated document on a full navigation', async ({ page }) => {
  const { slug } = await createOwner(page);
  await page.context().clearCookies();
  await page.goto(`/b/${slug}`);
  const from = page.locator('footer').getByRole('link', { name: 'התורים שלי' });
  await expect(from).toBeVisible();
  await expect(page.locator('meta[name="9line-my-view"]')).toHaveCount(0);
  await from.click();
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByRole('heading', { level: 1, name: 'התורים שלי' })).toBeVisible();
  await expect(page.locator('meta[name="9line-my-view"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
  await expect(page.getByRole('heading', { name: 'עוד אין כאן תורים' })).toBeVisible();
});
