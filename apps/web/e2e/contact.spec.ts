import { expect, expectNoHorizontalScroll, test } from './fixtures';

test('accessibility link opens the contact form and a submission gets a reference', async ({ page }) => {
  await page.goto('/accessibility');
  await page.getByRole('link', { name: 'פנייה לצוות 9line' }).click();
  await expect(page.getByLabel('נושא הפנייה')).toHaveValue('accessibility');
  await expectNoHorizontalScroll(page);
  await page.getByRole('button', { name: 'שליחת פנייה' }).click();
  await expect(page.getByText('יש להזין כתובת אימייל תקינה.')).toBeVisible();
  await page.getByLabel('אימייל לתשובה').fill('contact-test@example.test');
  await page.getByLabel('איך אפשר לעזור?').fill('זאת פנייה לדוגמה כדי לבדוק את קליטת הטופס.');
  await page.getByRole('button', { name: 'שליחת פנייה' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'הפנייה התקבלה' })).toContainText(
    'מספר פנייה למעקב',
  );
});
