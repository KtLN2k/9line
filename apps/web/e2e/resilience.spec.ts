import type { Page } from '@playwright/test';
import { createOwner, expect, ORIGIN, test, uniqueIp, uniquePhone } from './fixtures';

/**
 * The customer side when things go wrong: a slow or failing network, a lost response after the
 * booking was saved, and a business with no free time. A booking is never doubled.
 */
async function customer(page: Page) {
  const ctx = await page
    .context()
    .browser()
    ?.newContext({
      locale: 'he-IL',
      timezoneId: 'Asia/Jerusalem',
      extraHTTPHeaders: { 'cf-connecting-ip': uniqueIp() },
    });
  if (!ctx) throw new Error('no browser');
  const p = await ctx.newPage();
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function bookingsOf(page: Page, businessId: string) {
  const r = await page.context().request.get(`/api/v1/biz/${businessId}/bookings?scope=all`);
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { bookings: { customerName: string }[] }).bookings;
}

test.describe('customer booking under bad conditions', () => {
  test.skip(({ isMobile }) => !!isMobile, 'network conditions are the same on both; desktop runs them');

  test('slow, then failing availability: loading state, a clear error and a working retry', async ({
    page,
  }) => {
    const { slug } = await createOwner(page);
    const { ctx, p, errors } = await customer(page);
    let calls = 0;
    await p.route('**/availability?**', async (route) => {
      calls++;
      if (calls === 1) {
        await new Promise((r) => setTimeout(r, 1500));
        return route.continue();
      }
      if (calls === 2) return route.fulfill({ status: 503, body: '{"error":{"code":"INTERNAL"}}' });
      return route.continue();
    });
    await p.goto(`/b/${slug}`);
    const card = p.locator('#booking');
    await expect(card.getByRole('status', { name: 'בודקים שעות פנויות…' })).toBeVisible();
    await expect(
      card
        .locator('fieldset button[aria-pressed]')
        .filter({ hasText: /^\d\d:\d\d$/ })
        .first(),
    ).toBeVisible();
    // Next week fails once: the customer is told and can retry.
    await card.getByRole('button', { name: 'השבוע הבא' }).first().click();
    await expect(card.getByRole('alert')).toContainText('לא הצלחנו לטעון את השעות הפנויות.');
    await card.getByRole('button', { name: 'נסו שוב' }).click();
    await expect(card.getByRole('alert')).toBeHidden();
    await expect(
      card
        .locator('fieldset button[aria-pressed]')
        .filter({ hasText: /^\d\d:\d\d$/ })
        .first(),
    ).toBeVisible();
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('offline when confirming, then a lost response: details kept, one booking only', async ({ page }) => {
    const { slug, businessId } = await createOwner(page);
    const { ctx, p } = await customer(page);
    await p.goto(`/b/${slug}`);
    const card = p.locator('#booking');
    await card.locator('[data-demo="day"]').nth(1).click();
    await card
      .locator('fieldset button[aria-pressed]')
      .filter({ hasText: /^\d\d:\d\d$/ })
      .nth(4)
      .click();
    await card.getByRole('button', { name: 'המשך לפרטים' }).click();
    const d = p.getByRole('dialog');
    const phone = uniquePhone();
    await d.getByLabel('שם מלא').fill('לקוח עם רשת חלשה');
    await d.getByLabel('טלפון נייד').fill(phone.input);
    await d.getByRole('checkbox').check();
    await d.getByRole('button', { name: 'המשך' }).click();

    // 1) No connection at all: nothing reaches the server.
    let attempt = 0;
    await p.route('**/public/businesses/*/bookings', async (route) => {
      attempt++;
      if (attempt === 1) return route.abort('internetdisconnected');
      if (attempt === 2) {
        // 2) The server saves the booking, but the answer never arrives.
        await route.fetch();
        return route.abort('connectionreset');
      }
      return route.continue();
    });
    await d.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await expect(d.getByRole('alert')).toContainText('אין חיבור לאינטרנט');
    await expect(d.getByRole('button', { name: 'אישור וקביעת התור' })).toBeEnabled();
    await d.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await expect(d.getByRole('alert')).toBeVisible();
    // 3) Retrying sends the same request again: the saved booking comes back, not a second one.
    await d.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await expect(d.getByText('מספר אישור')).toBeVisible();
    expect(attempt).toBe(3);
    const mine = (await bookingsOf(page, businessId)).filter((b) => b.customerName === 'לקוח עם רשת חלשה');
    expect(mine).toHaveLength(1);
    await ctx.close();
  });

  test('a business with no free time says so and offers the next week', async ({ page }) => {
    const { slug, businessId } = await createOwner(page);
    // Every day closed after publishing.
    const r = await page.context().request.put(`/api/v1/biz/${businessId}/hours`, {
      headers: { origin: ORIGIN },
      data: { hours: [] },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
    const { ctx, p } = await customer(page);
    await p.goto(`/b/${slug}`);
    const card = p.locator('#booking');
    await expect(card.getByText('אין שעות פנויות בשבוע הזה.')).toBeVisible();
    await card.getByRole('button', { name: 'לשבוע הבא' }).click();
    await expect(card.getByText('אין שעות פנויות בשבוע הזה.')).toBeVisible();
    await expect(
      card.locator('fieldset button[aria-pressed]').filter({ hasText: /^\d\d:\d\d$/ }),
    ).toHaveCount(0);
    await ctx.close();
  });
});
