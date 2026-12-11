import { expect, test } from './fixtures';

test('customer search is off until the admin turns it on', async ({ page }) => {
  await page.goto('/search');
  await expect(page.getByRole('heading', { level: 1, name: 'חיפוש עסק' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'החיפוש עוד לא פתוח' })).toBeVisible();
  await expect(page.getByRole('form', { name: 'חיפוש עסק' })).toHaveCount(0);
});
