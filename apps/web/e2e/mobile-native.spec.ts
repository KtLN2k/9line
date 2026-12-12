import type { Page } from '@playwright/test';
import { createOwner, expect, test } from './fixtures';

/**
 * RTL arrow rule: "forward" (open, next, continue) points LEFT and "back" points RIGHT.
 * Every directional icon is drawn through ChevronForward/ChevronBack/ArrowForward/ArrowBack,
 * which tag the svg with data-dir, so a reversed icon fails here.
 */
async function expectArrowsPointTheRightWay(page: Page) {
  const wrong = await page.evaluate(() =>
    [...document.querySelectorAll('svg[data-dir]')].flatMap((svg) => {
      const cls = svg.getAttribute('class') ?? '';
      const dir = svg.getAttribute('data-dir');
      const left = /lucide-(chevron|arrow)-left/.test(cls);
      const right = /lucide-(chevron|arrow)-right/.test(cls);
      const flipped =
        getComputedStyle(svg).transform !== 'none' && getComputedStyle(svg).transform.startsWith('matrix(-1');
      const ok = dir === 'forward' ? left && !flipped : right && !flipped;
      return ok ? [] : [`${dir}: ${cls}`];
    }),
  );
  expect(wrong).toEqual([]);
}

async function count(page: Page, dir: 'forward' | 'back') {
  return page.locator(`svg[data-dir="${dir}"]:visible`).count();
}

test.describe('native app feel on mobile', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'mobile only');
  });

  test('arrows: forward points left and back points right, on every kind of screen', async ({ page }) => {
    const { slug } = await createOwner(page);

    // Hub rows open a screen: the chevron sits at the row's far (left) end and points left.
    await page.goto('/app/business');
    const row = page.getByRole('link', { name: /שירותים ומחירים/ });
    const chevron = row.locator('svg[data-dir="forward"]');
    await expect(chevron).toBeVisible();
    const [rowBox, iconBox] = [await row.boundingBox(), await chevron.boundingBox()];
    expect(iconBox && rowBox && iconBox.x - rowBox.x).toBeLessThan(60);
    await expectArrowsPointTheRightWay(page);

    // A sub-screen's back button points right and sits on the right.
    await row.click();
    const back = page.getByRole('button', { name: 'חזרה: העסק שלי' });
    await expect(back).toBeVisible();
    const backBox = await back.boundingBox();
    expect(backBox && backBox.x + backBox.width).toBeGreaterThan(300);
    expect(await count(page, 'back')).toBeGreaterThan(0);
    await expectArrowsPointTheRightWay(page);

    for (const path of ['/app', '/app/calendar']) {
      await page.goto(path);
      await page.locator('h1').first().waitFor();
      await expectArrowsPointTheRightWay(page);
    }

    // Public page, booking flow, landing and auth.
    await page.context().clearCookies();
    await page.goto(`/b/${slug}`);
    await page.locator('label').filter({ hasText: 'תספורת' }).first().click();
    await page.locator('[data-demo=open-booking-phone]').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await count(page, 'back')).toBeGreaterThan(0);
    expect(await count(page, 'forward')).toBeGreaterThan(0);
    await expectArrowsPointTheRightWay(page);
    for (const path of ['/', '/login']) {
      await page.goto(path);
      await expectArrowsPointTheRightWay(page);
    }
  });

  test('screens slide in from the side, back returns to the previous screen', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app/business');
    const screen = page.locator('.screen');
    await page.getByRole('link', { name: /שירותים ומחירים/ }).click();
    await expect(page).toHaveURL(/\/app\/services$/);
    await expect(screen).toHaveAttribute('data-motion', 'forward');
    await expect(page.getByRole('heading', { level: 1, name: 'שירותים' })).toBeVisible();

    await page.getByRole('button', { name: 'חזרה: העסק שלי' }).click();
    await expect(page).toHaveURL(/\/app\/business$/);
    await expect(screen).toHaveAttribute('data-motion', 'back');

    // Switching tabs is a tab change, not a push.
    await page
      .getByRole('navigation', { name: 'ניווט במערכת' })
      .locator('visible=true')
      .getByRole('link', { name: 'יומן' })
      .click();
    await expect(page).toHaveURL(/\/app\/calendar$/);
    await expect(screen).toHaveAttribute('data-motion', 'tab');
  });

  test('a sub-screen opened directly still has a way back to its parent', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app/team');
    await page.getByRole('button', { name: 'חזרה: העסק שלי' }).click();
    await expect(page).toHaveURL(/\/app\/business$/);
    await page.goto('/app/notifications');
    await page.getByRole('button', { name: /^חזרה: / }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test('the top bar shows the screen title once the big heading scrolls away', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app/availability');
    const bar = page.locator('.mobile-topbar');
    const title = bar.locator('.topbar-title-text');
    await expect(title).not.toHaveAttribute('data-shown', /.*/);
    await page.mouse.wheel(0, 400);
    await expect(bar).toHaveAttribute('data-scrolled', /.*/);
    await expect(title).toHaveAttribute('data-shown', /.*/);
    await expect(title).toHaveText('שעות וזמינות');
  });

  test('sheets: swipe down on the handle closes, a short drag snaps back', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app');
    const more = page.locator('.mobile-topbar').getByRole('button', { name: 'עוד' });
    const sheet = page.getByRole('dialog', { name: 'עוד' });
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (dy: number) => {
      const handle = await sheet.locator('.sheet-handle').boundingBox();
      if (!handle) throw new Error('no handle');
      const x = handle.x + handle.width / 2;
      const y = handle.y + handle.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 6; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: y + (dy * i) / 6 }],
        });
        await page.waitForTimeout(40);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };

    await more.click();
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    await swipe(30);
    await page.waitForTimeout(400);
    await expect(sheet).toBeVisible();
    await swipe(220);
    await expect(sheet).toBeHidden();

    // Escape still closes, and focus goes back to the button that opened it.
    await more.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(more).toBeFocused();
  });

  test('tab bar: the pill slides to the tab you tap; the + opens a new booking', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app');
    const nav = page.locator('.bottom-nav');
    const pill = nav.locator('.bottom-nav-indicator');
    const centreGap = async (name: string | RegExp, role: 'link' | 'button' = 'link') => {
      const [a, b] = [await pill.boundingBox(), await nav.getByRole(role, { name }).boundingBox()];
      if (!a || !b) return Number.POSITIVE_INFINITY;
      return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2));
    };
    await expect.poll(() => centreGap('היום')).toBeLessThan(2);
    await nav.getByRole('link', { name: 'לקוחות' }).click();
    await expect(page).toHaveURL(/\/app\/customers$/);
    await expect.poll(() => centreGap('לקוחות')).toBeLessThan(2);
    await nav.getByRole('link', { name: 'העסק שלי' }).click();
    await expect.poll(() => centreGap('העסק שלי')).toBeLessThan(2);
    await nav.getByRole('button', { name: 'הוספת תור' }).click();
    await expect(page.getByRole('dialog', { name: 'תור חדש' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'תור חדש' })).toBeHidden();
  });

  test('the tab bar never hides content: every screen scrolls its last line clear of it', async ({
    page,
  }) => {
    await createOwner(page);
    const paths = [
      '/app',
      '/app/calendar',
      '/app/bookings',
      '/app/customers',
      '/app/notifications',
      '/app/business',
      '/app/services',
      '/app/availability',
      '/app/team',
      '/app/page',
      '/app/integrations',
      '/app/settings',
    ];
    for (const path of paths) {
      await page.goto(path);
      await page.locator('h1').first().waitFor();
      await page.waitForTimeout(400);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(250);
      const r = await page.evaluate(() => {
        const bar = document.querySelector('.bottom-nav') as HTMLElement;
        const barTop = bar.getBoundingClientRect().top;
        // The raised + pokes above the bar.
        const add = document.querySelector('.bottom-nav-add') as HTMLElement;
        const fabTop = add.getBoundingClientRect().top;
        let lowest = 0;
        for (const el of document.querySelectorAll('#main *')) {
          // Leaves only (text, controls, icons): a wrapper's padding is not content.
          if (el.children.length > 0 && !(el instanceof SVGElement)) continue;
          if (el.closest('[aria-hidden="true"], .sr-only, dialog, .sticky-above-nav')) continue;
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
          // Content inside its own clipped box (the page preview in a phone frame) is seen only
          // down to that box's edge: what lies past it is cut off there, not hidden by the bar.
          let bottom = b.bottom;
          for (let a = el.parentElement; a && a.id !== 'main'; a = a.parentElement) {
            if (getComputedStyle(a).overflowY !== 'visible')
              bottom = Math.min(bottom, a.getBoundingClientRect().bottom);
          }
          if (bottom <= b.top) continue;
          lowest = Math.max(lowest, bottom);
        }
        return { barTop, fabTop, lowest };
      });
      expect(r.lowest, `${path}: last content vs tab bar`).toBeLessThanOrEqual(r.barTop - 8);
      expect(r.lowest, `${path}: last content vs the raised + button`).toBeLessThanOrEqual(r.fabTop - 8);
    }
  });

  test('keyboard focus is never hidden under the top bar or the tab bar', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app/availability');
    await page.locator('h1').waitFor();
    // Start once the screen's data is in: content that loads later would push a focused field down.
    await page.waitForLoadState('networkidle');
    const hidden: string[] = [];
    for (let i = 0; i < 45; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || el.closest('.bottom-nav, .mobile-topbar')) return null;
        // The skip link floats on top by design when focused.
        if (getComputedStyle(el).position === 'fixed') return null;
        const b = el.getBoundingClientRect();
        const top = (document.querySelector('.mobile-topbar') as HTMLElement).getBoundingClientRect().bottom;
        const bottom = (document.querySelector('.bottom-nav') as HTMLElement).getBoundingClientRect().top;
        return b.top < top - 1 || b.bottom > bottom + 1
          ? `${el.tagName} ${el.textContent?.slice(0, 30)} ${Math.round(b.top)}..${Math.round(b.bottom)}`
          : null;
      });
      if (r) hidden.push(r);
    }
    expect(hidden).toEqual([]);
  });
});
