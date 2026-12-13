import { createOwner, expect, test } from './fixtures';

test('the saved bookings list opens an isolated document on a full navigation', async ({ page }) => {
  const { slug } = await createOwner(page);
  await page.context().clearCookies();
  await page.goto(`/b/${slug}`);
  const from = page.locator('footer').getByRole('button', { name: 'התורים שלי' });
  await expect(from).toBeVisible();
  await expect(page.locator('meta[name="9line-my-view"]')).toHaveCount(0);
  await from.click();
  const dialog = page.getByRole('dialog', { name: 'התורים שלי' });
  await expect(dialog.getByRole('textbox', { name: 'טלפון' })).toBeVisible();
  await dialog.getByRole('link', { name: 'התורים ששמורים במכשיר הזה' }).click();
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByRole('heading', { level: 1, name: 'התורים שלי' })).toBeVisible();
  await expect(page.locator('meta[name="9line-my-view"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
  await expect(page.getByRole('heading', { name: 'עוד אין כאן תורים' })).toBeVisible();
});

test('every site page offers the phone lookup from its header and footer', async ({ page }) => {
  const button = { name: 'התורים שלי' };
  await page.goto('/');
  await page.locator('footer[data-site-footer]').getByRole('button', button).click();
  const dialog = page.getByRole('dialog', { name: 'התורים שלי' });
  await expect(dialog.getByRole('textbox', { name: 'טלפון' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'שליחת קוד' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.locator('header[data-site-header]').getByRole('button', button).click();
  await expect(dialog).toBeVisible();
});

test('a customer who chose a confirmation number lands directly on the code form', async ({ page }) => {
  await page.goto('/');
  await page.locator('header[data-site-header]').getByRole('button', { name: 'התורים שלי' }).click();
  await page.getByRole('link', { name: 'יש לי מספר אישור של תור' }).click();
  await expect(page).toHaveURL(/\/my\?lookup=code$/);
  await expect(page.getByRole('textbox', { name: 'מספר אישור' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'שליחת קוד' })).toHaveCount(0);
});
