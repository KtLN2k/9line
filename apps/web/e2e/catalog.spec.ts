import { createOwner, expect, expectNoHorizontalScroll, ORIGIN, test } from './fixtures';

test('add a team member and a product during setup, then switch tabs without losing the appointment', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(65000);
  const { businessId, slug } = await createOwner(page, { publish: false });
  await page.goto('/onboarding');
  await page.getByRole('button', { name: /פרסום.*שלב 5 מתוך 5.*כל השלבים/ }).click();
  await page
    .getByRole('navigation', { name: 'שלבי ההקמה' })
    .getByRole('button', { name: /שלב 3 מתוך 5/ })
    .click();
  await page.getByRole('button', { name: /מי מקבל תורים/ }).click();
  await page.getByLabel('שם איש צוות חדש').fill('רוני');
  await page.getByRole('button', { name: 'הוספה', exact: true }).click();
  const staff = page.getByRole('dialog', { name: 'רוני' });
  await staff.locator('input[type=file]').setInputFiles('e2e/assets/studio.webp');
  await page.getByRole('button', { name: 'שמירת התמונה' }).click();
  await expect(staff.getByText('החלפת תמונה')).toBeVisible();
  // The native crop dialog stays open during its exit animation and would consume Escape.
  await expect(page.getByRole('button', { name: 'שמירת התמונה' })).toBeHidden();
  await staff.getByRole('button', { name: 'סגירה', exact: true }).click();
  await expect(staff).toBeHidden();
  await page.getByRole('button', { name: /מוצרים בעסק/ }).click();
  await page.getByRole('button', { name: 'הוספת מוצר' }).click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מוצר' });
  await dialog.getByLabel('שם המוצר').fill('שמן לזקן');
  await dialog.getByLabel('מחיר בשקלים').fill('49.90');
  await dialog.getByLabel(/תיאור המוצר/).fill('שמן טיפוח בניחוח הדרים');
  await dialog.locator('input[type=file]').setInputFiles('e2e/assets/studio.webp');
  await page.getByRole('button', { name: 'שמירת התמונה' }).click();
  await expect(page.getByRole('button', { name: 'שמירת התמונה' })).toBeHidden();
  await dialog.getByRole('button', { name: 'שמירת מוצר' }).click();
  await expect(page.getByRole('button', { name: /שמן לזקן/ })).toBeVisible();
  await expectNoHorizontalScroll(page);
  const r = await page
    .context()
    .request.post(`/api/v1/biz/${businessId}/publish`, { headers: { origin: ORIGIN }, data: { slug } });
  expect(r.ok()).toBeTruthy();
  await page.context().clearCookies();
  await page.goto(`/b/${slug}`);
  const services = page.getByRole('tab', { name: 'שירותים' });
  await expect(services).toHaveAttribute('aria-selected', 'true');
  if (!isMobile) {
    await page.locator('aside').getByRole('button', { name: 'רוני' }).click();
    await page.locator('[data-demo=slot]').first().click();
  }
  await page.getByRole('tab', { name: 'מוצרים' }).click();
  const catalog = page.getByRole('tabpanel', { name: 'מוצרים' });
  await expect(catalog.getByText('שמן לזקן')).toBeVisible();
  await expect(catalog.getByText(/49\.90/)).toBeVisible();
  await expect(catalog.getByRole('button')).toHaveCount(0);
  await expect
    .poll(() => catalog.locator('img').evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expectNoHorizontalScroll(page);
  await page.keyboard.press('ArrowRight');
  await expect(services).toHaveAttribute('aria-selected', 'true');
  if (isMobile) {
    await page.locator('[data-demo=open-booking-phone]').click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('button', { name: /לא משנה לי/ })).toBeVisible();
    await sheet.getByRole('button', { name: 'רוני' }).click();
    await expect(sheet.locator('[data-demo=slot]').first()).toBeVisible();
  } else {
    await expect(page.locator('aside').getByRole('button', { name: 'רוני' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-demo=slot]').first()).toHaveAttribute('aria-pressed', 'true');
  }
});

test('existing businesses can edit and hide the last displayed product', async ({ page }) => {
  const { slug } = await createOwner(page);
  await page.goto('/app/products');
  await page.getByRole('button', { name: 'הוספת מוצר' }).click();
  await page.getByLabel('שם המוצר').fill('קרם ידיים');
  await page.getByLabel('מחיר בשקלים').fill('39,90');
  await page.getByRole('button', { name: 'שמירת מוצר' }).click();
  const row = page.getByRole('button', { name: /קרם ידיים/ });
  await expect(row).toContainText('39.90');
  await row.click();
  await page.getByLabel('מחיר בשקלים').fill('40');
  await page
    .locator('label')
    .filter({ has: page.getByRole('switch', { name: 'הצגה בעמוד העסק' }) })
    .click();
  await page.getByRole('button', { name: 'שמירת מוצר' }).click();
  await expect(row).toContainText('מוסתר');
  await expect(row).toContainText('40');
  await page.goto(`/b/${slug}`);
  await expect(page.locator('#services')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'מוצרים' })).toHaveCount(0);
  await expect(page.getByText('קרם ידיים')).toHaveCount(0);
});
