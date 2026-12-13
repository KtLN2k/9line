import { formatPrice } from '@9line/shared';
import { createStudio, expect, test } from './fixtures';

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
    // Hours are summarised by day groups: Saturday closed, Sunday's split hours shown.
    const info = page.getByRole('region', { name: 'פרטי העסק' });
    await expect(info.getByRole('listitem').filter({ hasText: 'שבת' })).toContainText('סגור');
    await expect(info).toContainText('09:00–13:00');
    await expect(page.getByText('קביעת תור אונליין עדיין לא פתוחה').locator('visible=true')).toBeVisible();
    // Not bookable: services are a plain list and there is no booking bar.
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'בחירת מועד' })).toHaveCount(0);
    await expect(page.locator('[data-demo=open-booking-phone]')).toHaveCount(0);
  });

  test('desktop cover fills the hero behind business details while booking stays centered', async ({
    page,
    isMobile,
  }) => {
    const { slug } = await createStudio(page);
    for (const path of [`/b/${slug}`, '/b/demo-mila']) {
      await page.goto(path);
      await expect(page.locator('.business-cover[data-photo]')).toBeVisible();
      const bounds = (selector: string) =>
        page.locator(selector).evaluate((el) => {
          const { left, right, top, width, height } = el.getBoundingClientRect();
          return { left, right, top, width, height };
        });
      const cover = await bounds('.business-cover');
      const profile = await bounds('.business-profile');
      const width = await page.evaluate(() => document.documentElement.clientWidth);
      expect(cover.left).toBe(0);
      expect(profile.right).toBe(width);
      if (isMobile) {
        expect(profile.top).toBeGreaterThan(cover.top);
        expect(cover.width).toBe(width);
      } else {
        expect(cover.width).toBe(width);
        expect(cover).toEqual(profile);
        await expect(page.locator('.business-profile')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(page.locator('.business-name')).toHaveCSS('color', 'rgb(255, 255, 255)');
        const booking = page.locator('#booking');
        await expect(booking).toBeVisible();
        expect(await booking.evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThan(32);
      }
    }
  });

  test('photos, services with images, and the reference layout', async ({ page, isMobile }) => {
    const { slug } = await createStudio(page);
    await page.context().clearCookies();
    await page.goto(`/b/${slug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'MILA סטודיו לציפורניים' })).toBeVisible();
    // The first service is preselected; choosing another updates the booking summary.
    await expect(page.getByRole('radio', { name: /לק ג׳ל/ })).toBeChecked();
    await page.locator('label').filter({ hasText: 'מניקור' }).click();
    await expect(page.getByRole('radio', { name: /מניקור/ })).toBeChecked();
    if (isMobile) {
      await expect(page.getByRole('list', { name: 'תמונות העסק' }).getByRole('img')).toHaveCount(6);
      // Phones: the tab bar's centre button books the chosen service.
      const book = page.locator('[data-demo=open-booking-phone]');
      await expect(book).toHaveAccessibleName('קביעת תור: מניקור');
      await expect(book).toBeInViewport();
    } else {
      await expect(page.getByRole('img', { name: 'הסטודיו: שולחנות עבודה ומדף לקים' })).toBeVisible();
      const card = page.locator('#booking');
      await expect(card.getByRole('heading', { name: 'בחירת מועד' })).toBeVisible();
      await expect(card).toContainText('מניקור');
      await expect(card.getByRole('button', { name: 'בחירת שעה' })).toBeDisabled();
      // All photos open in the full-screen viewer, with a thumbnail for each.
      await page.getByRole('button', { name: /כל התמונות/ }).click();
      const viewer = page.getByRole('dialog', { name: /^תמונות ·/ });
      await expect(viewer.getByRole('list', { name: 'כל התמונות' }).getByRole('button')).toHaveCount(6);
      await page.keyboard.press('Escape');
    }
    const info = page.getByRole('region', { name: 'פרטי העסק' });
    await expect(info).toContainText('10:00–20:00');
    await expect(info).toContainText('דיזנגוף 100, תל אביב');
    await expect(page.getByRole('link', { name: /וואטסאפ/ }).first()).toHaveAttribute(
      'href',
      /^https:\/\/wa\.me\//,
    );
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
