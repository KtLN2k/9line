import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Every API request the page makes, apart from the session check. */
function watchApi(page: Page) {
  const calls: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/v1/auth/me') {
      calls.push(`${r.method()} ${url.pathname}`);
    }
  });
  return calls;
}

test.describe('sandbox: sample page and landing phone demo', () => {
  test('the MILA sample page books end to end without any request', async ({ page, isMobile }) => {
    const calls = watchApi(page);
    await page.goto('/b/demo-mila');
    await expect(page).toHaveTitle('MILA סטודיו לציפורניים · קביעת תור אונליין');
    await expect(page.getByRole('heading', { level: 1, name: 'MILA סטודיו לציפורניים' })).toBeVisible();
    await expect(page.getByRole('note').first()).toContainText('שום תור לא נקבע');

    await page.locator('label').filter({ hasText: 'מניקור' }).locator('visible=true').click();
    if (isMobile) {
      await page.locator('#booking-bar').getByRole('button', { name: 'בחירת מועד' }).click();
      const sheet = page.getByRole('dialog');
      await sheet.locator('[data-demo=day]:not([disabled])').nth(1).click();
      await sheet.locator('[data-demo=slot]').first().click();
      await sheet.locator('[data-demo=time-next]').click();
    } else {
      const card = page.locator('#booking');
      await card.locator('[data-demo=day]:not([disabled])').nth(1).click();
      await card.locator('[data-demo=slot]').first().click();
      await card.getByRole('button', { name: 'המשך לפרטים' }).click();
    }
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('שם מלא').fill('בדיקה');
    await sheet.getByLabel('טלפון נייד').fill('050-0000000');
    await sheet.getByRole('checkbox').check();
    await sheet.getByRole('button', { name: 'המשך', exact: true }).click();
    await sheet.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await expect(sheet.getByText('זו הדגמה: לא נקבע תור')).toBeVisible();
    // No calendar links or manage link for a booking that does not exist.
    await expect(sheet.getByRole('link', { name: 'Google' })).toHaveCount(0);
    expect(calls).toEqual([]);
  });

  test('sandbox contact buttons explain instead of dialing or leaving', async ({ page }) => {
    await page.goto('/b/demo-mila');
    await page
      .getByRole('button', { name: /התקשרות|חיוג/ })
      .locator('visible=true')
      .first()
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'בעמוד אמיתי' })).toBeVisible();
    await expect(page).toHaveURL(/\/b\/demo-mila$/);
  });

  test('landing phone demo plays the whole flow, makes no booking and stops on touch', async ({
    page,
    isMobile,
  }) => {
    test.slow();
    test.skip(isMobile, 'one run is enough; the same component plays on every width');
    const calls = watchApi(page);
    await page.goto('/');
    const phone = page.getByRole('figure', { name: /הדגמה חיה: קביעת תור/ });
    await expect(phone).toBeVisible();
    // Success screen of the sandbox flow inside the phone.
    await expect(phone.getByText('זו הדגמה: לא נקבע תור')).toBeVisible({ timeout: 45_000 });
    expect(calls).toEqual([]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // Touching the phone hands it over to the visitor.
    await phone.click({ position: { x: 40, y: 200 } });
    await expect(page.getByRole('button', { name: 'הפעלת ההדגמה מחדש' }).first()).toBeVisible();
  });

  test('with reduced motion the demo waits for the visitor', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'הפעלת ההדגמה' }).first()).toBeVisible();
    await page.waitForTimeout(4000);
    const phone = page.getByRole('figure', { name: /הדגמה חיה: קביעת תור/ });
    await expect(phone.getByRole('dialog')).toHaveCount(0);
  });
});
