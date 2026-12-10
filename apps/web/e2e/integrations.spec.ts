import { createOwner, expect, expectNoHorizontalScroll, test } from './fixtures';

test.describe('integrations screen', () => {
  test('shows honest states and manages the Apple Calendar feed link', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app/integrations');
    await expect(page.getByRole('heading', { name: 'חיבורים', level: 1 })).toBeVisible();

    // No Google credentials in this environment: nothing claims to be connected.
    const google = page.getByRole('region', { name: 'יומן Google' });
    await expect(google.getByText('דורש הגדרה')).toBeVisible();
    await expect(google.getByRole('button', { name: 'חיבור ליומן Google' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'אימייל' }).getByText('דורש הגדרה')).toBeVisible();

    const apple = page.getByRole('region', { name: 'יומן Apple' });
    await expect(apple.getByText('לא מחובר')).toBeVisible();
    await apple.getByRole('button', { name: 'יצירת קישור ליומן' }).click();
    const link = apple.getByLabel('הקישור שלכם');
    await expect(link).toHaveValue(/\/api\/v1\/feeds\/[A-Za-z0-9_-]+\.ics$/);
    // Created but not yet fetched by any calendar: not shown as connected.
    await expect(apple.getByText('ממתין להוספה ביומן')).toBeVisible();
    await expect(apple.getByRole('link', { name: 'פתיחה ביומן' })).toHaveAttribute('href', /^webcal:/);
    await expectNoHorizontalScroll(page);

    const url = await link.inputValue();
    const feed = await page.request.get(url);
    expect(feed.status()).toBe(200);
    expect(await feed.text()).toContain('BEGIN:VCALENDAR');

    // Renew: the old link stops working.
    await apple.getByRole('button', { name: 'קישור חדש' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'יצירת קישור חדש' }).click();
    await expect(link).not.toHaveValue(url);
    expect((await page.request.get(url)).status()).toBe(404);
    const renewed = await link.inputValue();

    await apple.getByRole('button', { name: 'ביטול הקישור' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'ביטול הקישור' }).click();
    await expect(apple.getByText('לא מחובר')).toBeVisible();
    expect((await page.request.get(renewed)).status()).toBe(404);
  });

  test('settings links to the integrations screen', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app/settings');
    await page.getByRole('link', { name: 'לחיבורים' }).click();
    await expect(page).toHaveURL(/\/app\/integrations$/);
  });
});
