import { createOwner, expect, expectNoHorizontalScroll, ORIGIN, test } from './fixtures';

test('team: per-person services, own hours and time off', async ({ page }) => {
  await createOwner(page);
  await page.goto('/app/team');
  await page.getByLabel('שם איש צוות חדש').fill('רוני');
  await page.getByRole('button', { name: 'הוספה' }).click();
  const sheet = page.getByRole('dialog', { name: 'רוני' });
  await expect(sheet).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Services: only the haircut.
  await sheet
    .locator('label')
    .filter({ has: page.getByRole('switch', { name: 'כל השירותים' }) })
    .click();
  await sheet.getByRole('checkbox', { name: 'תספורת' }).check();
  await sheet.getByRole('button', { name: 'שמירה' }).nth(1).click();
  await expect(page.getByText('נשמר').first()).toBeVisible();

  // Own hours start from the business hours and save.
  await sheet
    .locator('label')
    .filter({ has: page.getByRole('switch', { name: 'שעות אישיות' }) })
    .click();
  await sheet.getByRole('button', { name: 'שמירת השעות' }).click();
  await expect(page.getByText(/נשמר/).first()).toBeVisible();

  // Time off.
  const day = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await sheet.getByLabel('מתאריך').fill(day);
  await sheet.getByRole('textbox', { name: /^הערה/ }).fill('מילואים');
  await sheet.getByRole('button', { name: 'הוספת היעדרות' }).click();
  await expect(sheet.getByText('מילואים')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /רוני/ })).toBeVisible();
});

test('business page with a team of three stays inside a phone screen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the team row only overflows on a narrow screen');
  const { businessId, slug } = await createOwner(page);
  for (const displayName of ['מילה', 'נוי', 'שירה'])
    await page.context().request.post(`/api/v1/biz/${businessId}/staff`, {
      headers: { origin: ORIGIN },
      data: { displayName, title: 'ספרית' },
    });
  await page.context().clearCookies();
  await page.goto(`/b/${slug}`);
  await expect(page.getByRole('region', { name: /צוות/ })).toHaveCount(0);
  await page.locator('[data-demo=open-booking-phone]').click();
  const picker = page.getByRole('dialog').getByRole('group', { name: 'אצל מי?' });
  await expect(picker.getByRole('button', { name: 'שירה' })).toBeVisible();
  await expect(page.getByRole('dialog').locator('[data-demo=slot]').first()).toBeVisible();
  await expectNoHorizontalScroll(page);
});
