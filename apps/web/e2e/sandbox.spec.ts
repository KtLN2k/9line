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
    await expect(page.locator('[data-mila-showcase] main > .mila-booking + .business-intro')).toHaveCount(1);
    if (isMobile) {
      const nav = page.getByRole('navigation', { name: 'ניווט בעמוד העסק' });
      const details = nav.getByRole('button', { name: 'פרטים', exact: true });
      const services = nav.getByRole('button', { name: 'שירותים', exact: true });
      await details.click();
      await expect(details).toHaveAttribute('aria-current', 'page');
      await services.click();
      await expect(services).toHaveAttribute('aria-current', 'page');
    }

    await page
      .locator('label:has(input[type=radio])')
      .filter({ hasText: 'מניקור' })
      .locator('visible=true')
      .click();
    if (isMobile) {
      await page.locator('[data-demo=open-booking-phone]').click();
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

  test('landing phone demo plays the whole flow, stops on success, replays and yields to touch', async ({
    page,
    isMobile,
  }) => {
    test.slow();
    test.skip(isMobile, 'one run is enough; the same component plays on every width');
    const calls = watchApi(page);
    await page.goto('/');
    const phone = page.getByRole('figure', { name: /הדגמה חיה: קביעת תור/ });
    await expect(phone).toBeVisible();
    await expect(phone.locator('[data-mila-showcase]')).toHaveCount(0);
    // Success screen of the sandbox flow inside the phone.
    const success = phone.getByText('זו הדגמה: לא נקבע תור');
    await expect(success).toBeVisible({ timeout: 45_000 });
    expect(calls).toEqual([]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // It rests on the success screen with one round Replay over it, and no pause.
    const replay = phone.getByRole('button', { name: 'הפעלת ההדגמה מחדש' });
    await expect(replay).toHaveCount(1);
    await expect(phone.getByRole('button', { name: 'עצירת ההדגמה' })).toHaveCount(0);
    await page.waitForTimeout(1500);
    await expect(success).toBeVisible();

    // Replay starts a fresh run from the top of the page.
    await replay.click();
    await expect(success).toHaveCount(0);
    await expect(phone.getByRole('button', { name: 'עצירת ההדגמה' })).toBeVisible();

    // Touching the phone mid-run hands it over to the visitor.
    await phone.click({ position: { x: 40, y: 200 } });
    await expect(phone.getByRole('button', { name: 'הפעלת ההדגמה מחדש' })).toBeVisible();
    await expect(phone.getByRole('button', { name: 'עצירת ההדגמה' })).toHaveCount(0);
    expect(calls).toEqual([]);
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

test('team sample shows six products and changes providers in the schedule without a separate step', async ({
  page,
  isMobile,
}) => {
  const calls = watchApi(page);
  await page.goto('/b/demo-mila?team=1');
  await expect(page.getByRole('radio')).toHaveCount(6);
  await expect(page.getByText('הצוות שלנו')).toHaveCount(0);
  await page.getByRole('tab', { name: 'מוצרים' }).click();
  const catalog = page.getByRole('tabpanel', { name: 'מוצרים' });
  await expect(catalog.getByRole('listitem')).toHaveCount(6);
  await expect(catalog.getByRole('button')).toHaveCount(0);
  await expect
    .poll(() =>
      catalog
        .locator('img')
        .evaluateAll(
          (images) =>
            images.filter((i) => (i as HTMLImageElement).naturalWidth && i.clientWidth <= 80).length,
        ),
    )
    .toBe(6);
  await page.getByRole('tab', { name: 'שירותים' }).click();
  await page.locator('label').filter({ hasText: 'טיפול ספא לידיים' }).click();
  const dialog = page.getByRole('dialog');
  if (isMobile) await page.locator('[data-demo=open-booking-phone]').click();
  const schedule = isMobile ? dialog : page.locator('#booking');
  const staff = schedule.getByRole('group', { name: 'אצל מי?' });
  await expect(staff.getByRole('button')).toHaveCount(6);
  await expect(staff.getByRole('button', { name: 'לא משנה לי' })).toHaveAttribute('aria-pressed', 'true');
  await schedule.locator('[data-demo=slot]').first().click();
  const next = schedule.locator(isMobile ? '[data-demo=time-next]' : '[data-demo=inline-next]');
  await expect(next).toBeEnabled();
  await staff.getByRole('button', { name: 'עדן' }).click();
  await expect(next).toBeDisabled();
  await schedule.locator('[data-demo=day]:enabled').nth(1).click();
  await schedule.locator('[data-demo=slot]').first().click();
  await next.click();
  await expect(dialog).toContainText('עדן');
  await expect(dialog).toContainText('טיפול ספא לידיים');
  await dialog.getByRole('button', { name: 'חזרה', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'עדן' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('[data-demo=slot][aria-pressed=true]')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'לא משנה לי' }).click();
  await expect(dialog.locator('[data-demo=time-next]')).toBeDisabled();
  expect(calls).toEqual([]);
});

test('the hero switches its phone and link together and keeps a manual selection', async ({
  page,
  isMobile,
}) => {
  const calls = watchApi(page);
  await page.goto('/');
  const hero = page.locator('.landing-hero');
  const choice = hero.getByRole('group', { name: 'בחירת עמוד לדוגמה' });
  const link = hero.getByRole('link', { name: /לצפייה בעמוד לדוגמה/ });
  await expect(link).toHaveAttribute('href', '/b/demo-mila');
  await expect(link).toHaveAttribute('href', '/b/demo-idan-tal', { timeout: 12000 });
  await expect(hero.getByRole('figure')).toHaveAccessibleName(/עידן טל/);
  await choice.getByRole('button', { name: 'MILA' }).click();
  await expect(link).toHaveAttribute('href', '/b/demo-mila');
  await choice.getByRole('button', { name: 'עידן טל' }).click();
  await expect(link).toHaveAttribute('href', '/b/demo-idan-tal');
  await link.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('עידן טל ברברשופ');
  await expect(page.getByRole('note').first()).toContainText('להמחשה');
  await expect(page.getByRole('radio')).toHaveCount(6);
  await page.locator('label').filter({ hasText: 'תספורת גברים' }).first().click();
  if (isMobile) await page.locator('[data-demo=open-booking-phone]').click();
  const schedule = isMobile ? page.getByRole('dialog') : page.locator('#booking');
  const staff = schedule.getByRole('group', { name: 'אצל מי?' });
  await staff.getByRole('button', { name: 'עידן טל' }).click();
  await expect(staff.getByRole('button', { name: 'עידן טל' })).toHaveAttribute('aria-pressed', 'true');
  await schedule.locator('[data-demo=day]:enabled').nth(1).click();
  await schedule.locator('[data-demo=slot]').first().click();
  expect(calls).toEqual([]);
});
