import { expect, test } from './fixtures';

test.describe('owner app shell', () => {
  test('desktop: sidebar navigation on the right', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'desktop only');
    await page.goto('/app');
    const nav = page.getByRole('navigation', { name: 'ניווט במערכת' }).first();
    await expect(nav).toBeVisible();
    const box = await nav.boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(box?.x).toBeGreaterThan(width / 2); // RTL: sidebar on the start (right) side
    await nav.getByRole('link', { name: 'שירותים' }).click();
    await expect(page).toHaveURL(/\/app\/services$/);
    await expect(page.getByRole('heading', { level: 1, name: 'שירותים' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'שירותים' })).toHaveAttribute('aria-current', 'page');
  });

  test('mobile: bottom navigation with 5 items and a "more" sheet', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile only');
    await page.goto('/app');
    const bottom = page.getByRole('navigation', { name: 'ניווט במערכת' }).locator('visible=true');
    await expect(bottom).toHaveCount(1);
    await expect(bottom.getByRole('link')).toHaveCount(4);
    await bottom.getByRole('button', { name: 'עוד' }).click();
    const sheet = page.getByRole('dialog', { name: 'עוד' });
    await sheet.getByRole('link', { name: 'הגדרות' }).click();
    await expect(page).toHaveURL(/\/app\/settings$/);
    await expect(sheet).toBeHidden();
  });

  test('no fake data: overview shows an honest empty state and a labeled disabled action', async ({
    page,
  }) => {
    await page.goto('/app');
    await expect(page.getByRole('note')).toContainText('תצוגה מקדימה');
    await expect(page.getByRole('heading', { name: 'אין עדיין תורים' })).toBeVisible();
    const newBooking = page.getByRole('button', { name: 'תור חדש' });
    await expect(newBooking).toBeDisabled();
    await expect(newBooking).toHaveAccessibleDescription('יתאפשר אחרי חיבור לחשבון');
  });
});
