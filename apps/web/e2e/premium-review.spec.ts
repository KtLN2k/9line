import type { Browser, Locator, Page } from '@playwright/test';
import { createStudio, expect, ORIGIN, test, uniqueIp, uniquePhone } from './fixtures';

/**
 * Before-and-after pictures of the six premium stages, for design review (set
 * PREMIUM_SHOTS=<dir>). Skipped in normal test runs. Written so it also runs on main, for
 * "before" pictures: every scene is soft, so a screen that main doesn't have is skipped
 * rather than failing the run. PREMIUM_STAGE=after also takes the scenes only the new
 * code has (manual approval, My bookings, the settings switches).
 */
const OUT = process.env.PREMIUM_SHOTS;
const AFTER = process.env.PREMIUM_STAGE === 'after';
test.skip(!OUT, 'set PREMIUM_SHOTS=<dir>');

const headers = { origin: ORIGIN };
type Slot = { startsAt: number; staffIds: string[] };

async function soft(name: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    console.log(`[premium-review] skipped ${name}: ${(err as Error).message.split('\n')[0]}`);
  }
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function customerContext(browser: Browser, mobile: boolean) {
  return browser.newContext({
    baseURL: ORIGIN,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'cf-connecting-ip': uniqueIp() },
  });
}

/** Walks the booking dialog to the end, taking a picture of each step. */
async function walkBooking(c: Page, prefix: string, customer: string) {
  const opener = c
    .locator('[data-demo=hero-book], [data-demo=open-booking-phone], [data-demo=open-booking]')
    .filter({ visible: true })
    .first();
  if (await opener.count()) await opener.click();
  else
    await c
      .getByRole('button', { name: /קביעת תור|לקביעת תור/ })
      .filter({ visible: true })
      .first()
      .click();
  const flow = c.getByRole('dialog');
  const opened = await flow
    .waitFor({ timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  if (!opened) {
    // Desktop: date and time are picked in the card beside the services, then the details open.
    const card = c.locator('#booking');
    await card.scrollIntoViewIfNeeded();
    await settle(c);
    await c.screenshot({ path: `${OUT}/${prefix}-0.png` });
    await card.locator('[data-demo="day"]').nth(1).click();
    await card
      .locator('fieldset button[aria-pressed]')
      .filter({ hasText: /^\d\d:\d\d$/ })
      .nth(2)
      .click();
    await settle(c);
    await c.screenshot({ path: `${OUT}/${prefix}-0b.png` });
    await card.getByRole('button', { name: /המשך/ }).first().click();
    await expect(flow).toBeVisible();
  }
  const visible = async (l: Locator) => (await l.count()) > 0 && (await l.first().isVisible());
  for (let i = 1; i <= 8; i++) {
    await settle(c);
    await c.screenshot({ path: `${OUT}/${prefix}-${i}.png` });
    if (await visible(flow.getByText(/מספר אישור|הבקשה נשלחה/))) return;
    const confirm = flow.getByRole('button', { name: /אישור וקביעת התור|שליחת בקשה לתור/ });
    if (await visible(confirm)) {
      await confirm.first().click();
      await flow
        .getByText(/מספר אישור|הבקשה נשלחה/)
        .first()
        .waitFor({ timeout: 15_000 });
      continue;
    }
    const name = flow.getByLabel('שם מלא');
    if (await visible(name)) {
      await name.fill(customer);
      await flow.getByLabel('טלפון נייד').fill(uniquePhone().input);
      const box = flow.getByRole('checkbox');
      if (await visible(box)) await box.first().check({ force: true });
      await flow.getByRole('button', { name: 'המשך', exact: true }).click();
      continue;
    }
    const slot = flow
      .locator('fieldset button[aria-pressed]')
      .filter({ hasText: /^\d\d:\d\d$/ })
      .nth(2);
    if (await visible(slot)) {
      await slot.click();
      const next = flow.getByRole('button', { name: /^המשך/ });
      if (await visible(next)) await next.first().click();
      continue;
    }
    const anyStaff = flow.getByRole('button', { name: /כל איש צוות פנוי/ });
    if (await visible(anyStaff)) {
      await anyStaff.click();
      continue;
    }
    const service = flow.locator('button, label').filter({ hasText: 'לק ג׳ל' });
    if (await visible(service)) {
      await service.first().click();
      const next = flow.getByRole('button', { name: /^המשך/ });
      if (await visible(next)) await next.first().click();
      continue;
    }
    return;
  }
}

test('premium stages for design review', async ({ page, browser, isMobile }) => {
  test.setTimeout(240_000);
  const d = isMobile ? 'm' : 'd';
  page.setDefaultTimeout(12_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const req = page.context().request;
  const ok = async (r: Awaited<ReturnType<typeof req.post>>) => {
    expect(r.ok(), `${r.url()} → ${r.status()} ${await r.text()}`).toBeTruthy();
    return (await r.json()) as Record<string, unknown>;
  };

  // A studio with three people on the team, open every day so the run doesn't depend on the day.
  const { businessId: id, slug } = await createStudio(page);
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 540, endMinute: 1380 }));
  await ok(await req.put(`/api/v1/biz/${id}/hours`, { headers, data: { hours } }));
  const biz = (await ok(await req.get(`/api/v1/biz/${id}`))) as {
    business: Record<string, unknown>;
    staff: { id: string }[];
  };
  const firstStaff = biz.staff[0]?.id;
  if (firstStaff)
    await ok(
      await req.patch(`/api/v1/biz/${id}/staff/${firstStaff}`, {
        headers,
        data: { displayName: 'מילה', title: 'מייסדת הסטודיו' },
      }),
    );
  for (const s of [
    { displayName: 'נוי', title: 'מומחית לק ג׳ל' },
    { displayName: 'שירה', title: 'מניקוריסטית' },
  ])
    await ok(await req.post(`/api/v1/biz/${id}/staff`, { headers, data: s }));
  const services = (await ok(await req.get(`/api/v1/biz/${id}/services`))) as {
    services: { id: string; name: string }[];
  };
  const gel = services.services.find((s) => s.name === 'לק ג׳ל') ?? services.services[0];
  const manicure = services.services.find((s) => s.name === 'מניקור') ?? services.services[0];

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
  const slotsFor = async (serviceId: string) => {
    const r = (await ok(
      await req.get(
        `/api/v1/public/businesses/${slug}/availability?serviceId=${serviceId}&from=${today}&days=7`,
      ),
    )) as { days: { date: string; slots: Slot[] }[] };
    return r.days;
  };
  const book = async (serviceId: string, slot: Slot, name: string, staffId?: string) => {
    const r = await req.post(`/api/v1/public/businesses/${slug}/bookings`, {
      headers: { ...headers, 'cf-connecting-ip': uniqueIp() },
      data: {
        name,
        phone: uniquePhone().input,
        serviceId,
        staffId: staffId ?? slot.staffIds[0],
        startsAt: slot.startsAt,
        idempotencyKey: `review-${Math.random().toString(36).slice(2, 12)}`,
        consent: true,
      },
    });
    return r.ok() ? ((await r.json()) as { manageToken?: string; pending?: boolean }) : null;
  };

  // A believable week: a few bookings today and on the next days, across the team.
  const names = ['רוני', 'טל', 'יעל', 'מאיה', 'נועם', 'דנה', 'ליאור', 'עדי'];
  let manageToken: string | undefined;
  await soft('bookings', async () => {
    const gelDays = await slotsFor(gel?.id ?? '');
    let n = 0;
    for (const [di, day] of gelDays.entries()) {
      const take = di === 0 ? 3 : di < 4 ? 2 : 1;
      const step = Math.max(1, Math.floor(day.slots.length / (take + 1)));
      for (let k = 1; k <= take && n < names.length; k++) {
        const slot = day.slots[k * step];
        if (!slot) continue;
        const staffId = slot.staffIds[n % slot.staffIds.length];
        const created = await book(
          n % 2 ? (manicure?.id ?? '') : (gel?.id ?? ''),
          slot,
          `${names[n]} לקוחה`,
          staffId,
        );
        if (created?.manageToken && !manageToken) manageToken = created.manageToken;
        n++;
      }
    }
  });

  // Stage 2: the business page, as a customer sees it.
  const cust = await customerContext(browser, !!isMobile);
  const c = await cust.newPage();
  c.setDefaultTimeout(12_000);
  await soft('business page', async () => {
    await c.goto(`/b/${slug}`);
    await expect(c.getByRole('heading', { level: 1 })).toBeVisible();
    await settle(c);
    const wide = await c.evaluate(() => {
      const root = document.documentElement.getBoundingClientRect();
      const out: string[] = [
        `scrollWidth=${document.documentElement.scrollWidth} vw=${document.documentElement.clientWidth}`,
      ];
      const clipped = (el: Element) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const o = getComputedStyle(p).overflowX;
          if (o !== 'visible') return true;
        }
        return false;
      };
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const r = el.getBoundingClientRect();
        if (!r.width || clipped(el)) continue;
        const l = r.left - root.left;
        const rr = r.right - root.left;
        if (l < -1 || rr > root.width + 1)
          out.push(
            `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 90)} L=${Math.round(l)} R=${Math.round(rr)} pos=${getComputedStyle(el).position}`,
          );
      }
      return out.slice(0, 80);
    });
    console.log(`[premium-review] ${d} wide:\n${wide.join('\n')}`);
    await c.screenshot({ path: `${OUT}/${d}-biz-top.png` });
    await c.screenshot({ path: `${OUT}/${d}-biz-full.png`, fullPage: true });
    const team = c.getByRole('region', { name: /צוות/ });
    if (await team.count()) {
      await team.first().scrollIntoViewIfNeeded();
      await settle(c);
      await team.first().screenshot({ path: `${OUT}/${d}-biz-team.png` });
    }
  });

  // Stage 1: the booking flow, step by step.
  await soft('booking flow', async () => {
    await c.goto(`/b/${slug}`);
    await expect(c.getByRole('heading', { level: 1 })).toBeVisible();
    await walkBooking(c, `${d}-book`, 'אורית לקוחה');
  });

  // Stage 5: the customer's own pages.
  await soft('manage page', async () => {
    if (!manageToken) throw new Error('no booking token');
    await c.goto(`/m/${manageToken}`);
    await c.getByRole('heading', { level: 1 }).first().waitFor();
    await settle(c);
    await c.screenshot({ path: `${OUT}/${d}-manage.png`, fullPage: true });
  });
  if (AFTER)
    await soft('my bookings', async () => {
      await c.goto('/my');
      await expect(c.getByRole('heading', { level: 1, name: 'התורים שלי' })).toBeVisible();
      await c.locator('.my-when').first().waitFor({ timeout: 10_000 });
      await settle(c);
      await c.screenshot({ path: `${OUT}/${d}-my-bookings.png`, fullPage: true });
    });

  // Stage 3: the owner's home screen.
  await soft('owner home', async () => {
    await page.goto('/app');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page
      .getByText(/לקוחה/)
      .first()
      .waitFor({ timeout: 10_000 })
      .catch(() => {});
    await settle(page);
    await page.screenshot({ path: `${OUT}/${d}-owner-home.png` });
    await page.screenshot({ path: `${OUT}/${d}-owner-home-full.png`, fullPage: true });
  });

  if (AFTER) {
    // Stage 4: the browser-notifications card in settings.
    await soft('settings', async () => {
      await page.goto('/app/settings');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settle(page);
      await page.screenshot({ path: `${OUT}/${d}-settings-full.png`, fullPage: true });
      const push = page.getByRole('heading', { name: /התראות בטלפון/ }).first();
      if (await push.count()) {
        await push.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${OUT}/${d}-settings-push.png` });
      }
      const approval = page.getByText('אישור ידני לכל תור חדש');
      await approval.scrollIntoViewIfNeeded();
      await settle(page);
      await page.screenshot({ path: `${OUT}/${d}-settings-approval.png` });
    });

    // Stage 6: manual approval, from the customer's side and the owner's.
    await soft('approval', async () => {
      const b = biz.business;
      await ok(
        await req.patch(`/api/v1/biz/${id}/policy`, {
          headers,
          data: {
            slotIntervalMinutes: b.slotIntervalMinutes,
            minLeadMinutes: b.minLeadMinutes,
            horizonDays: b.horizonDays,
            cancelWindowMinutes: b.cancelWindowMinutes,
            cancellationPolicy: b.cancellationPolicy ?? null,
            approvalRequired: true,
          },
        }),
      );
      const later = (await slotsFor(gel?.id ?? '')).slice(1, 3);
      let requestToken: string | undefined;
      for (const [i, day] of later.entries()) {
        const slot = day.slots[Math.floor(day.slots.length / 2)];
        if (!slot) continue;
        const r = await book(gel?.id ?? '', slot, i ? 'הדס לקוחה' : 'שני לקוחה');
        if (r?.manageToken && !requestToken) requestToken = r.manageToken;
      }
      await soft('request flow', async () => {
        await c.goto(`/b/${slug}`);
        await expect(c.getByRole('heading', { level: 1 })).toBeVisible();
        await walkBooking(c, `${d}-request`, 'גלית לקוחה');
      });
      if (requestToken) {
        await c.goto(`/m/${requestToken}`);
        await c.getByRole('heading', { level: 1 }).first().waitFor();
        await settle(c);
        await c.screenshot({ path: `${OUT}/${d}-request-manage.png`, fullPage: true });
      }
      await page.goto('/app');
      const panel = page.locator('.ov-requests');
      await expect(panel).toBeVisible();
      await settle(page);
      await page.screenshot({ path: `${OUT}/${d}-owner-requests.png` });
      await panel.screenshot({ path: `${OUT}/${d}-owner-requests-panel.png` });
      await panel
        .getByRole('button', { name: /^דחיית הבקשה/ })
        .first()
        .click();
      await settle(page);
      await page.screenshot({ path: `${OUT}/${d}-owner-decline-dialog.png` });
    });
  }
  await cust.close();
});
