import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';
import { createOwner, expect, expectNoHorizontalScroll, test } from './fixtures';

/** Platform admins are granted in the database (or by SUPER_ADMIN_EMAILS); the tests use the database. */
function grantSuperAdmin(email: string) {
  execFileSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--command',
      `UPDATE users SET is_super_admin = 1 WHERE email = '${email}'`,
    ],
    { stdio: 'ignore' },
  );
}

const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440, 1920];

/** Controls that stick out of the screen (outside any scroller that would reveal them). */
async function offscreenControls(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], input, select, textarea')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || el.closest('[aria-hidden=true], .sr-only, [inert]'))
          return false;
        if (r.left >= -1 && r.right <= window.innerWidth + 1) return false;
        for (let p = el.parentElement; p; p = p.parentElement)
          if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX)) return false;
        return true;
      })
      .map(
        (el) =>
          `${el.tagName} ${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}`,
      ),
  );
}

const OWNER_PATHS = [
  '/app',
  '/app/calendar',
  '/app/business',
  '/app/bookings',
  '/app/customers',
  '/app/services',
  '/app/availability',
  '/app/team',
  '/app/page',
  '/app/notifications',
  '/app/integrations',
  '/app/settings',
];

test.describe('every width from 320 to 1920', () => {
  test.skip(({ isMobile }) => !!isMobile, 'viewport is set explicitly; one project is enough');

  for (const path of [
    '/',
    '/b/demo-mila',
    '/search',
    '/login',
    '/register',
    '/forgot-password',
    '/terms',
    '/privacy',
    '/accessibility',
    '/contact',
  ]) {
    test(`${path} has no horizontal scroll`, async ({ page }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await page.locator('h1').first().waitFor();
        await expectNoHorizontalScroll(page);
        expect(await offscreenControls(page), `${path} at ${width}`).toEqual([]);
        // The booking action is always reachable.
        if (path === '/b/demo-mila')
          await expect(
            page
              .locator(
                '[data-demo=open-booking]:visible, [data-demo=open-booking-phone]:visible, [data-demo=inline-next]:visible',
              )
              .first(),
          ).toBeVisible();
      }
    });
  }

  test('platform admin screens have no horizontal scroll', async ({ page }) => {
    test.setTimeout(120_000);
    const { email } = await createOwner(page);
    grantSuperAdmin(email);
    await page.goto('/admin');
    const tabs = page.getByRole('navigation', { name: 'ניהול 9line' }).getByRole('button');
    await tabs.first().waitFor();
    const count = await tabs.count();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (let i = 0; i < count; i += 1) {
        await tabs.nth(i).click();
        await page.waitForLoadState('networkidle');
        await expectNoHorizontalScroll(page);
        expect(await offscreenControls(page), `admin tab ${i} at ${width}`).toEqual([]);
      }
    }
  });

  test('owner screens have no horizontal scroll', async ({ page }) => {
    await createOwner(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of OWNER_PATHS) {
        await page.goto(path);
        await page.locator('h1').first().waitFor();
        await expectNoHorizontalScroll(page);
        expect(await offscreenControls(page), `${path} at ${width}`).toEqual([]);
      }
    }
  });
});
