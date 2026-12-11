import { createOwner, expect, expectNoHorizontalScroll, test } from './fixtures';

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
