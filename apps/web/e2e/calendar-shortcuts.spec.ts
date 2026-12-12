import { addDays, getZonedParts, toIsoDate } from '@9line/shared';
import {
  createOwner,
  expect,
  expectNoHorizontalScroll,
  ORIGIN,
  test,
  uniqueIp,
  uniquePhone,
} from './fixtures';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

test.describe('calendar shortcuts', () => {
  test('the dashboard offers the owner their own calendar, once', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app');
    const card = page.getByRole('region', { name: 'התורים יופיעו ביומן שלכם' });
    await expect(card).toBeVisible();
    // No Google credentials in this environment: only the Apple link is offered, nothing fake.
    await expect(card.getByRole('button', { name: 'חיבור ליומן Google' })).toHaveCount(0);
    await expectNoHorizontalScroll(page);

    await card.getByRole('button', { name: 'הוספה ליומן iPhone' }).click();
    await expect(card.getByRole('link', { name: 'פתיחה ביומן' })).toHaveAttribute(
      'href',
      /^webcal:.+\/api\/v1\/feeds\/[A-Za-z0-9_-]+\.ics$/,
    );
    await card.getByRole('button', { name: 'סגירה' }).click();
    await expect(card).toHaveCount(0);

    // A calendar now gets the bookings, so the card does not come back.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'התורים יופיעו ביומן שלכם' })).toHaveCount(0);
  });

  test('closing the card keeps it closed for that business', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app');
    const card = page.getByRole('region', { name: 'התורים יופיעו ביומן שלכם' });
    await card.getByRole('button', { name: 'לא עכשיו' }).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'התורים יופיעו ביומן שלכם' })).toHaveCount(0);
  });

  test('on iPhone the customer gets the Apple calendar first, opened rather than saved', async ({
    browser,
    page,
  }) => {
    const { slug } = await createOwner(page);
    const customer = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      userAgent: IPHONE_UA,
      locale: 'he-IL',
      timezoneId: 'Asia/Jerusalem',
      extraHTTPHeaders: { 'cf-connecting-ip': uniqueIp() },
    });
    const c = await customer.newPage();
    const req = c.request;
    const serviceId = (
      (await (await req.get(`/api/v1/public/businesses/${slug}`)).json()) as {
        business: { services: { id: string }[] };
      }
    ).business.services[0]?.id as string;
    const from = toIsoDate(addDays(getZonedParts(Date.now(), 'Asia/Jerusalem'), 3));
    const av = await (
      await req.get(
        `/api/v1/public/businesses/${slug}/availability?serviceId=${serviceId}&from=${from}&days=1`,
      )
    ).json();
    const r = await req.post(`/api/v1/public/businesses/${slug}/bookings`, {
      headers: { origin: ORIGIN },
      data: {
        serviceId,
        startsAt: av.days[0].slots[20].startsAt as number,
        name: 'רות',
        phone: uniquePhone('054').input,
        consent: true,
        idempotencyKey: `e2e-cal-${Date.now()}`,
      },
    });
    expect(r.status()).toBe(201);
    const { manageToken } = (await r.json()) as { manageToken: string };

    await c.goto(`/m/${manageToken}`);
    const links = c.getByRole('heading', { name: 'הוספה ליומן' }).locator('xpath=..').getByRole('link');
    await expect(links).toHaveText(['iPhone / Apple', 'יומן Google', 'Outlook']);
    const apple = links.first();
    await expect(apple).toHaveAttribute('href', `/api/v1/public/manage/${manageToken}/ics`);
    // No download attribute: Safari hands the inline .ics to the Calendar app.
    await expect(apple).not.toHaveAttribute('download', /.*/);
    await expect(links.nth(1)).toHaveAttribute(
      'href',
      /calendar\.google\.com\/calendar\/render\?action=TEMPLATE/,
    );
    await expect(links.nth(1)).not.toHaveAttribute('href', new RegExp(manageToken));
    await expect(links.nth(2)).not.toHaveAttribute('href', new RegExp(manageToken));
    await expectNoHorizontalScroll(c);
    await customer.close();
  });
});
