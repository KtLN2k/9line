import { createOwner, expect, expectNoHorizontalScroll, ORIGIN, test, uniquePhone } from './fixtures';

const headers = { origin: ORIGIN };
const TZ = 'Asia/Jerusalem';
/** Tomorrow's date in the business time zone, as the date input wants it. */
const tomorrowIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(Date.now() + 86_400_000);

test.describe('"today" for the owner', () => {
  test('phone: sign in → today → phone booking for tomorrow → new time → tomorrow shows it once', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'mobile journey');
    const { email } = await createOwner(page);
    await page.context().request.post('/api/v1/auth/logout', { headers, data: {} });

    // Sign in.
    await page.goto('/login');
    await page.getByLabel('אימייל').fill(email);
    await page.getByLabel('סיסמה', { exact: true }).fill('e2e-password-123');
    await page.getByRole('tabpanel').getByRole('button', { name: 'התחברות' }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole('heading', { level: 1, name: /^(היום|שלום, .+)$/ })).toBeVisible();
    await expectNoHorizontalScroll(page);

    // On a phone, "add booking" is the raised + in the middle of the tab bar, under the thumb.
    const nav = page.getByRole('navigation', { name: 'ניווט במערכת' }).last();
    const add = nav.getByRole('button', { name: 'הוספת תור' });
    await expect(add).toBeVisible();
    const [addBox, navBox] = [await add.boundingBox(), await nav.boundingBox()];
    expect(
      addBox && navBox && Math.abs(addBox.x + addBox.width / 2 - (navBox.x + navBox.width / 2)),
    ).toBeLessThan(2);
    await add.click();

    // Service → customer → time → save.
    const sheet = page.getByRole('dialog', { name: 'תור חדש' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel('שירות')).toHaveValue(/.+/);
    const name = `טלפוני ${Date.now().toString(36)}`;
    await sheet.getByLabel('שם הלקוח').fill(name);
    const phone = uniquePhone();
    await sheet.getByLabel('טלפון').fill(phone.input);
    const date = tomorrowIso();
    await sheet.getByLabel('תאריך').fill(date);
    await sheet.getByRole('button', { name: '10:00', exact: true }).click();
    await sheet.getByRole('button', { name: 'יצירת התור' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'התור נקבע' })).toBeVisible();
    await expect(sheet).toBeHidden();

    // It shows in "coming days"; open it and move it to 14:30.
    const row = page.getByRole('button', { name: new RegExp(name) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('10:00');
    await row.click();
    const details = page.getByRole('dialog', { name: 'פרטי התור' });
    await expect(details.getByRole('link', { name: 'התקשרות' })).toHaveAttribute('href', /^tel:\+972/);
    await details.getByRole('button', { name: 'הזזה' }).click();
    await expect(details.getByLabel('תאריך')).toHaveValue(date);
    await details.getByRole('button', { name: '14:30', exact: true }).click();
    await details.getByRole('button', { name: 'אישור המועד החדש' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'המועד עודכן' })).toBeVisible();
    await details.getByRole('button', { name: 'סגירה' }).click();
    await expect(details).toBeHidden();
    // Back on "today", the same row now carries the new time.
    await expect(page.getByRole('heading', { level: 1, name: /^(היום|שלום, .+)$/ })).toBeVisible();
    await expect(row).toContainText('14:30');

    // Tomorrow's day: the booking appears once, at the new time.
    await page.goto(`/app/calendar?date=${date}`);
    const booking = page.getByRole('button', { name: new RegExp(name) });
    await expect(booking).toHaveCount(1);
    await expect(booking).toContainText('14:30');
    await expect(booking).not.toContainText('10:00');
    await expectNoHorizontalScroll(page);
  });

  test('desktop: a calendar slot prefills date and time; a slot taken meanwhile keeps the details', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'desktop week grid');
    const { businessId } = await createOwner(page);
    const req = page.context().request;
    const date = tomorrowIso();
    await page.goto(`/app/calendar?date=${date}&view=day`);
    await page.getByRole('button', { name: /בשעה 15:00$/ }).click();

    const dialog = page.getByRole('dialog', { name: 'תור חדש' });
    await expect(dialog.getByLabel('תאריך')).toHaveValue(date);
    await expect(dialog.getByRole('button', { name: '15:00', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await dialog.getByLabel('שם הלקוח').fill('לקוחה בטלפון');
    const phone = uniquePhone();
    await dialog.getByLabel('טלפון').fill(phone.input);

    // Someone else books 15:00 while the owner is still on the phone.
    const services = (await (await req.get(`/api/v1/biz/${businessId}/services`)).json()) as {
      services: { id: string }[];
    };
    const offset = new Intl.DateTimeFormat('en', { timeZone: TZ, timeZoneName: 'longOffset' })
      .formatToParts(new Date(`${date}T12:00:00Z`))
      .find((p) => p.type === 'timeZoneName')
      ?.value.replace('GMT', '');
    const startsAt = Date.parse(`${date}T15:00:00${offset}`);
    const taken = await req.post(`/api/v1/biz/${businessId}/bookings`, {
      headers,
      data: { serviceId: services.services[0]?.id, startsAt, name: 'קדמה לך', phone: uniquePhone().input },
    });
    expect(taken.status(), await taken.text()).toBe(201);

    await dialog.getByRole('button', { name: 'יצירת התור' }).click();
    await expect(dialog.getByRole('alert')).toContainText('השעה הזו נתפסה בינתיים');
    await expect(dialog.getByLabel('שם הלקוח')).toHaveValue('לקוחה בטלפון');
    await expect(dialog.getByLabel('טלפון')).toHaveValue(phone.input);
    await expect(dialog.getByRole('button', { name: '15:00', exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: '15:30', exact: true }).click();
    await dialog.getByRole('button', { name: 'יצירת התור' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'התור נקבע' })).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: /לקוחה בטלפון/ })).toHaveCount(1);
  });
});
