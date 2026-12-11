import { createOwner, expect, expectNoHorizontalScroll, ORIGIN, test } from './fixtures';

const headers = { origin: ORIGIN };

async function seed(page: import('@playwright/test').Page) {
  const owner = await createOwner(page);
  const req = page.context().request;
  const svc = (await (await req.get(`/api/v1/biz/${owner.businessId}/services`)).json()) as {
    services: { id: string }[];
  };
  const serviceId = svc.services[0]?.id as string;
  let n = 0;
  // Distinct phones: the same phone is the same customer (and keeps its first name).
  const book = async (startsAt: number, name: string, staffId?: string) => {
    n++;
    const r = await req.post(`/api/v1/biz/${owner.businessId}/bookings`, {
      headers,
      data: { serviceId, startsAt, name, phone: `052-765432${n}`, staffId, allowOutsideHours: true },
    });
    expect(r.status(), await r.text()).toBe(201);
  };
  return { ...owner, serviceId, book, req };
}

const step = 300_000;
const soon = (mins: number) => Math.ceil((Date.now() + mins * 60_000) / step) * step;
/** Same clock time tomorrow (rounded down, so it never slips into the day after). */
const tomorrow = () => Math.floor((Date.now() + 24 * 3_600_000) / step) * step;
/** Minutes since midnight in the business time zone. */
const clockMinutes = () => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(Date.now())
    .split(':')
    .map(Number);
  return ((h as number) % 24) * 60 + (m as number);
};
/** These scenarios need "a booking later today" (or "earlier today"), which midnight takes away. */
const NEAR_MIDNIGHT = 'needs the same calendar day around now; not possible within 45 minutes of midnight';
const nearMidnight = () => clockMinutes() > 23 * 60 + 15 || clockMinutes() < 45;

test.describe('owner calendar', () => {
  test('desktop: week grid opens at the current time, with a now line', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'desktop only');
    test.skip(nearMidnight(), NEAR_MIDNIGHT);
    const { book } = await seed(page);
    await book(soon(30), 'נועה כהן');
    await page.goto('/app/calendar');
    const line = page.locator('[data-now-line]');
    await expect(line).toBeVisible();
    await expect(line).toBeInViewport();
    await expect(page.getByRole('button', { name: /נועה כהן/ })).toBeInViewport();
  });

  test('desktop: staff filter shows one person’s bookings', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'desktop only');
    const { book, req, businessId } = await seed(page);
    const r = await req.post(`/api/v1/biz/${businessId}/staff`, { headers, data: { displayName: 'רוני' } });
    const { id: roni } = (await r.json()) as { id: string };
    await book(soon(30), 'לקוחה של רוני', roni);
    await book(soon(120), 'לקוח אחר');
    await page.goto('/app/calendar');
    await expect(page.getByRole('button', { name: /לקוחה של רוני/ })).toBeVisible();
    await page.getByLabel('איש צוות').selectOption({ label: 'רוני' });
    await expect(page.getByRole('button', { name: /לקוחה של רוני/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /לקוח אחר/ })).toHaveCount(0);
  });

  test('mobile: a booking in progress says "now", the one after it is not marked', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'mobile only');
    test.skip(nearMidnight(), NEAR_MIDNIGHT);
    const { book } = await seed(page);
    // Started ten minutes ago (30 minutes long): in the chair right now.
    await book(Math.floor((Date.now() - 10 * 60_000) / step) * step, 'בכיסא עכשיו');
    await page.goto('/app/calendar');
    await expect(page.getByRole('button', { name: /בכיסא עכשיו/ })).toContainText('עכשיו');
    await expect(page.getByRole('button', { name: /בכיסא עכשיו/ })).not.toContainText('הבא בתור');
  });

  test('mobile: agenda with a day strip, swipe between days and a details sheet', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'mobile only');
    test.skip(nearMidnight(), NEAR_MIDNIGHT);
    const { book } = await seed(page);
    await book(soon(30), 'נועה כהן');
    await book(tomorrow(), 'דנה מחר');
    await page.goto('/app/calendar');
    await expectNoHorizontalScroll(page);
    const days = page.getByRole('group', { name: 'ימי השבוע' });
    await expect(days.getByRole('button', { pressed: true })).toContainText(/היום|\d/);
    const today = page.getByRole('button', { name: /נועה כהן/ });
    await expect(today).toContainText('הבא בתור');

    // A sideways swipe (left to right in RTL) moves to the next day.
    const list = page.locator('.touch-pan-y');
    const box = (await list.boundingBox()) as { x: number; y: number; width: number };
    const y = box.y + 30;
    await list.dispatchEvent('pointerdown', {
      pointerType: 'touch',
      pointerId: 7,
      clientX: box.x + 40,
      clientY: y,
      isPrimary: true,
    });
    await list.dispatchEvent('pointerup', {
      pointerType: 'touch',
      pointerId: 7,
      clientX: box.x + 260,
      clientY: y + 10,
      isPrimary: true,
    });
    await expect(page).toHaveURL(/date=/);
    await expect(page.getByRole('button', { name: /דנה מחר/ })).toBeVisible();

    await page.getByRole('button', { name: /דנה מחר/ }).click();
    const sheet = page.getByRole('dialog', { name: 'פרטי התור' });
    await expect(sheet.getByRole('link', { name: 'התקשרות' })).toHaveAttribute('href', 'tel:+972527654322');
    await expect(sheet.getByRole('link', { name: 'וואטסאפ' })).toBeVisible();
    await expect(sheet).toContainText('30 דקות');
    await expect(sheet.getByRole('button', { name: 'הזזה' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'ביטול התור' })).toBeVisible();
  });
});
