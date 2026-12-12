import { addDays, getZonedParts, toIsoDate } from '@9line/shared';
import { createOwner, expect, ORIGIN, test, uniqueIp, uniquePhone } from './fixtures';

const TZ = 'Asia/Jerusalem';

test.describe('end-to-end: owner sets up, customer books, owner sees it', () => {
  test('register → onboarding (5 steps) → publish → customer books → calendar', async ({
    page,
    browser,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'covered on desktop; customer side runs on a phone viewport below');
    const customerPhone = uniquePhone();
    test.setTimeout(90_000);
    const email = `ui-${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
    await page.goto('/register');
    await page.getByLabel('שם מלא').fill('דנה כהן');
    await page.getByLabel('אימייל').fill(email);
    await page.getByLabel('סיסמה', { exact: true }).fill('correct-horse-9');
    await page.getByLabel('אימות סיסמה', { exact: true }).fill('correct-horse-9');
    await page.getByRole('checkbox', { name: /לתנאי השימוש ולמדיניות הפרטיות/ }).check();
    await page.getByRole('button', { name: 'יצירת חשבון' }).click();
    await expect(page).toHaveURL(/\/onboarding$/);

    // 1. Business details
    await page.getByLabel('שם העסק').fill('המספרה של דנה');
    await page.getByRole('button', { name: 'המשך', exact: true }).click();
    await expect(page.getByRole('heading', { name: /במה העסק עוסק/ })).toBeVisible();
    await page.getByRole('button', { name: 'המשך', exact: true }).click();
    await page.getByLabel('טלפון העסק').fill('050-1234567');
    await page.getByRole('button', { name: 'שמירה והמשך' }).click();
    // 2. Hours: open every day so the test does not depend on the weekday it runs on.
    await expect(page.getByRole('heading', { level: 1, name: 'מתי אפשר לקבוע תור?' })).toBeVisible();
    for (const day of ['שישי', 'שבת']) {
      const sw = page.getByRole('switch', { name: new RegExp(day) });
      if (!(await sw.isChecked())) await page.locator('label', { has: sw }).click();
    }
    for (let d = 0; d < 7; d++) {
      await page.locator(`#h-${d}-0-s`).selectOption('00:00');
      await page.locator(`#h-${d}-0-e`).selectOption('24:00');
    }
    await page.getByRole('button', { name: 'שמירה והמשך' }).click();
    // 3. Services
    await expect(page.getByRole('heading', { level: 1, name: 'אילו שירותים אתם נותנים?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'שמירה והמשך' })).toBeDisabled();
    await page.getByRole('button', { name: 'שירות חדש' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'שירות חדש' });
    await dialog.getByLabel('שם השירות').fill('תספורת גברים');
    await dialog.getByLabel('מחיר (₪)').fill('80');
    await dialog.getByRole('button', { name: 'שמירה', exact: true }).click();
    await expect(page.getByText('תספורת גברים')).toBeVisible();
    await page.getByRole('button', { name: 'שמירה והמשך' }).click();
    // 4. Branding (optional)
    await expect(page.getByRole('heading', { level: 1, name: 'איך העמוד שלכם ייראה?' })).toBeVisible();
    await page.getByRole('button', { name: /דילוג/ }).click();
    // 5. Publish
    await expect(page.getByRole('heading', { level: 1, name: 'כמעט מוכן' })).toBeVisible();
    const slug = `ui-${Date.now().toString(36)}`;
    await page.getByLabel('כתובת העמוד').fill(slug);
    await expect(page.getByLabel('הכתובת פנויה')).toBeVisible();
    await page.getByRole('button', { name: 'פרסום העמוד' }).click();
    await expect(page.locator('#main').getByText('העמוד פורסם!')).toBeVisible();
    await expect(page.getByRole('img', { name: /קוד QR/ })).toBeVisible();

    // Customer on a phone, no account.
    const customer = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'he-IL',
      timezoneId: TZ,
      extraHTTPHeaders: { 'cf-connecting-ip': uniqueIp() },
    });
    const c = await customer.newPage();
    await c.goto(`/b/${slug}`);
    await expect(c.getByRole('heading', { level: 1, name: 'המספרה של דנה' })).toBeVisible();
    // Mobile: pick the service on the page, then the sticky bar opens date & time.
    await c.locator('label').filter({ hasText: 'תספורת גברים' }).click();
    await expect(c.locator('[data-demo=open-booking-phone]')).toHaveAccessibleName('קביעת תור: תספורת גברים');
    await c.locator('[data-demo=open-booking-phone]').click();
    const flow = c.getByRole('dialog');
    const slot = flow
      .locator('fieldset button[aria-pressed]')
      .filter({ hasText: /^\d\d:\d\d$/ })
      .first();
    const time = (await slot.textContent())?.trim() ?? '';
    await slot.click();
    await flow.getByRole('button', { name: /^המשך ·/ }).click();
    await flow.getByLabel('שם מלא').fill('יוסי לוי');
    await flow.getByLabel('טלפון נייד').fill(customerPhone.input);
    await flow.getByRole('button', { name: 'המשך' }).click();
    await expect(flow.getByText('צריך לאשר את המדיניות כדי להמשיך.')).toBeVisible();
    await flow.getByRole('checkbox').check();
    await flow.getByRole('button', { name: 'המשך' }).click();
    await flow.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await expect(flow.getByText('מספר אישור')).toBeVisible();
    await expect(flow.getByRole('link', { name: 'Google' })).toHaveAttribute('href', /calendar\.google\.com/);
    await expect(flow.getByRole('link', { name: 'iPhone / Apple' })).toHaveAttribute(
      'href',
      /\/api\/v1\/public\/manage\/.+\/ics$/,
    );
    await expect(flow.getByRole('link', { name: 'Outlook' })).toHaveAttribute('href', /outlook\.live\.com/);
    await customer.close();

    // Owner sees the booking in the dashboard and the calendar.
    await page.goto('/app');
    await expect(page.getByText('יוסי לוי').first()).toBeVisible();
    // Open the day the booking falls on: late in the evening the first free time is tomorrow.
    const me = (await (await page.context().request.get('/api/v1/auth/me')).json()) as {
      businesses: { id: string }[];
    };
    const list = (await (
      await page.context().request.get(`/api/v1/biz/${me.businesses[0]?.id}/bookings`)
    ).json()) as { bookings: { startsAt: number }[] };
    const day = toIsoDate(getZonedParts(list.bookings[0]?.startsAt ?? Date.now(), TZ));
    await page.goto(`/app/calendar?view=day&date=${day}`);
    await page
      .getByRole('button', { name: /יוסי לוי/ })
      .first()
      .click();
    const detail = page.getByRole('dialog', { name: 'פרטי התור' });
    await expect(detail.getByText('תספורת גברים')).toBeVisible();
    await expect(detail.getByText(time)).toBeVisible();
    await expect(detail.getByText(customerPhone.display)).toBeVisible();
  });
});

test('double booking: the second customer for the same slot is told and keeps their details', async ({
  page,
  browser,
  isMobile,
}) => {
  test.skip(!!isMobile, 'desktop only');
  const { slug } = await createOwner(page);
  const open = async (ip: string) => {
    const ctx = await browser.newContext({
      locale: 'he-IL',
      timezoneId: TZ,
      extraHTTPHeaders: { 'cf-connecting-ip': ip },
    });
    const p = await ctx.newPage();
    await p.goto(`/b/${slug}`);
    // Desktop: date and time are picked in the card beside the services.
    const card = p.locator('#booking');
    // A full business day still has four slots when the suite runs late at night.
    await card.locator('[data-demo="day"]').nth(1).click();
    const slot = card
      .locator('fieldset button[aria-pressed]')
      .filter({ hasText: /^\d\d:\d\d$/ })
      .nth(3);
    await slot.click();
    await card.getByRole('button', { name: 'המשך לפרטים' }).click();
    const d = p.getByRole('dialog');
    await d.getByLabel('שם מלא').fill(`לקוח ${ip}`);
    await d.getByLabel('טלפון נייד').fill(uniquePhone().input);
    await d.getByRole('checkbox').check();
    await d.getByRole('button', { name: 'המשך' }).click();
    return { ctx, d };
  };
  const a = await open(uniqueIp());
  const bIp = uniqueIp();
  const b = await open(bIp);
  await a.d.getByRole('button', { name: 'אישור וקביעת התור' }).click();
  await expect(a.d.getByText('מספר אישור')).toBeVisible();
  await b.d.getByRole('button', { name: 'אישור וקביעת התור' }).click();
  await expect(b.d.getByRole('alert')).toContainText('השעה הזו נתפסה הרגע');
  await expect(b.d.getByRole('heading', { name: 'בחירת תאריך' })).toBeVisible();
  // The taken time is gone from the refreshed list; details were kept.
  await b.d
    .locator('fieldset button[aria-pressed]')
    .filter({ hasText: /^\d\d:\d\d$/ })
    .first()
    .click();
  await b.d.getByRole('button', { name: /^המשך ·/ }).click();
  await expect(b.d.getByLabel('שם מלא')).toHaveValue(`לקוח ${bIp}`);
  await a.ctx.close();
  await b.ctx.close();
});

test('tenant isolation: another owner cannot read or change this business', async ({ page, browser }) => {
  const a = await createOwner(page);
  const other = await browser.newContext({ extraHTTPHeaders: { 'cf-connecting-ip': uniqueIp() } });
  const otherPage = await other.newPage();
  await createOwner(otherPage);
  const req = other.request;
  for (const path of ['', '/services', '/calendar?from=0&to=86400000', '/customers', '/bookings']) {
    const r = await req.get(`/api/v1/biz/${a.businessId}${path}`);
    expect(r.status(), path).toBe(404);
  }
  const w = await req.patch(`/api/v1/biz/${a.businessId}/details`, {
    headers: { origin: ORIGIN },
    data: { name: 'פריצה', category: 'barber' },
  });
  expect(w.status()).toBe(404);
  await other.close();
});

test('customer manage link: cancel a booking without an account', async ({ page }) => {
  const { slug } = await createOwner(page);
  await page.context().clearCookies();
  const req = page.context().request;
  const from = toIsoDate(addDays(getZonedParts(Date.now(), TZ), 3));
  const av = await (
    await req.get(
      `/api/v1/public/businesses/${slug}/availability?serviceId=${await serviceId(page, slug)}&from=${from}&days=1`,
    )
  ).json();
  const startsAt = av.days[0].slots[20].startsAt as number;
  const r = await req.post(`/api/v1/public/businesses/${slug}/bookings`, {
    headers: { origin: ORIGIN },
    data: {
      serviceId: await serviceId(page, slug),
      startsAt,
      name: 'רות',
      phone: uniquePhone('054').input,
      consent: true,
      idempotencyKey: `e2e-${Date.now()}`,
    },
  });
  expect(r.status()).toBe(201);
  const { manageToken } = await r.json();
  await page.goto(`/m/${manageToken}`);
  await page.getByRole('button', { name: 'ביטול התור' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'כן, לבטל' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'התור בוטל' })).toBeVisible();
  await page.goto('/m/not-a-real-token-000000000000');
  await expect(page.getByRole('heading', { name: 'הקישור לא תקין או שפג תוקפו.' })).toBeVisible();
});

async function serviceId(page: import('@playwright/test').Page, slug: string): Promise<string> {
  const r = await page.context().request.get(`/api/v1/public/businesses/${slug}`);
  return (await r.json()).business.services[0].id;
}
