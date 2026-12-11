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
    await page.getByRole('button', { name: 'בחירת מועד' }).click();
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
    const bottom = page.getByRole('navigation', { name: 'ניווט במערכת' }).locator('visible=true');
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

    await bottom.getByRole('button', { name: 'עוד' }).click();
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    await swipe(30);
    await page.waitForTimeout(400);
    await expect(sheet).toBeVisible();
    await swipe(220);
    await expect(sheet).toBeHidden();

    // Escape still closes, and focus goes back to the button that opened it.
    await bottom.getByRole('button', { name: 'עוד' }).click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(bottom.getByRole('button', { name: 'עוד' })).toBeFocused();
  });
});
