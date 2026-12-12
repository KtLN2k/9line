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

test('the homepage opens My bookings from the header and the hero', async ({ page }) => {
  await page.goto('/');
  const headerLink = page.locator('header').getByRole('link', { name: 'התורים שלי' });
  const heroLink = page.locator('.landing-hero-copy').getByRole('link', { name: 'התורים שלי' });
  await expect(headerLink).toBeVisible();
  await expect(heroLink).toBeVisible();
  await headerLink.click();
  await expect(page).toHaveURL(/\/my$/);
  await page.goto('/');
  await heroLink.click();
  await expect(page).toHaveURL(/\/my$/);
});

test.describe('SMS booking lookup', () => {
  test.use({ serviceWorkers: 'block' });

  test('a customer can go from phone to code to their bookings', async ({ page }) => {
    let verified = false;
    const phoneApi = '**/api/v1/public/my/phone';
    const startsAt = Date.now() + 86_400_000;
    await page.route(phoneApi, async (route) => {
      await route.fulfill({
        json: {
          enabled: true,
          expiresAt: verified ? Date.now() + 30 * 60_000 : null,
          bookings: verified
            ? [
                {
                  id: 'sms-test',
                  startsAt,
                  endsAt: startsAt + 30 * 60_000,
                  serviceName: 'תספורת',
                  businessName: 'מספרת בדיקה',
                  timezone: 'Asia/Jerusalem',
                },
              ]
            : [],
        },
      });
    });
    await page.route(`${phoneApi}/start`, async (route) => {
      expect(route.request().postDataJSON()).toEqual({ phone: '+972521234567' });
      await route.fulfill({ json: { ok: true } });
    });
    await page.route(`${phoneApi}/verify`, async (route) => {
      expect(route.request().postDataJSON()).toEqual({ code: '123456' });
      verified = true;
      await route.fulfill({ json: { ok: true } });
    });
    await page.route(`${phoneApi}/logout`, async (route) => {
      verified = false;
      await route.fulfill({ json: { ok: true } });
    });

    await page.goto('/my');
    await page.getByLabel('מספר נייד').fill('052-1234567');
    await page.getByRole('button', { name: 'שליחת קוד', exact: true }).click();
    const code = page.getByLabel('קוד אימות');
    await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    await code.fill('123456');
    await page.getByRole('button', { name: 'הצגת התורים שלי' }).click();
    await expect(page.getByText('מספרת בדיקה')).toBeVisible();
    await page.getByRole('button', { name: 'יציאה מתצוגת התורים לפי טלפון' }).click();
    await expect(page.getByText('מספרת בדיקה')).toHaveCount(0);
    await expect(page.getByLabel('מספר נייד')).toBeVisible();
  });
});
