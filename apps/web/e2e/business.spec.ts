import { formatPrice } from '@9line/shared';
import { expect, test } from './fixtures';

test.describe('public business page', () => {
  test('shows demo banner, services with ₪ and minutes, hours and booking notice', async ({ page }) => {
    await page.goto('/b/demo-barber');
    await expect(page).toHaveTitle('מספרת הדוגמה · קביעת תור אונליין');
    await expect(page.getByRole('note').first()).toContainText('עמוד לדוגמה');
    const services = page.getByRole('heading', { name: 'שירותים' }).locator('visible=true');
    await expect(services).toHaveCount(1);
    await expect(page.getByText('תספורת גבר').locator('visible=true')).toBeVisible();
    await expect(page.getByText('45 דק׳').locator('visible=true')).toBeVisible();
    await expect(
      page.getByText(formatPrice(9000), { exact: true }).locator('visible=true').first(),
    ).toBeVisible();
    // Archived/inactive services never appear.
    await expect(page.getByText('שירות שהוסר')).toHaveCount(0);
    await expect(page.getByText('שירות מושהה')).toHaveCount(0);
    // Saturday closed; Sunday split hours.
    await expect(page.getByRole('row', { name: /שבת/ })).toContainText('סגור');
    await expect(page.getByRole('row', { name: /ראשון/ })).toContainText('09:00–13:00');
    await expect(page.getByText('קביעת תור אונליין עדיין לא פתוחה').locator('visible=true')).toBeVisible();
  });

  test('mobile bottom CTA is visible and leads to the booking notice', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile only');
    await page.goto('/b/demo-barber');
    const cta = page.getByRole('link', { name: 'קביעת תור', exact: true }).last();
    await expect(cta).toBeInViewport();
    await cta.click();
    await expect(page.locator('#booking-mobile')).toBeInViewport();
  });

  test('draft and unknown businesses show a not-found page', async ({ page }) => {
    for (const slug of ['demo-draft', 'no-such-place']) {
      const res = await page.goto(`/b/${slug}`);
      expect(res?.status()).toBe(404);
      await expect(page.getByRole('heading', { level: 1, name: 'העמוד לא נמצא' })).toBeVisible();
      await expect(page.getByText('עסק בטיוטה')).toHaveCount(0);
    }
  });

  test('shows a retryable error when the API fails', async ({ page, consoleErrors }) => {
    let fail = true;
    await page.route('**/api/v1/public/businesses/**', (route) =>
      fail ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
    );
    await page.goto('/b/demo-barber');
    await expect(page.getByRole('alert')).toContainText('לא הצלחנו לטעון');
    consoleErrors.length = 0; // the simulated 500 is expected here
    fail = false;
    await page.getByRole('button', { name: 'ניסיון נוסף' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'מספרת הדוגמה' })).toBeVisible();
  });
});
