import { SAMPLE_SLUG } from '@9line/shared';
import { createOwner, expect, test } from './fixtures';

/** Phones get the floating tab bar on the public pages too, and "Add to home screen" opens the saved page. */

test('home page: the tab bar replaces the hamburger, and "more" opens the full menu', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'phones only');
  await page.goto('/');
  const bar = page
    .getByRole('navigation', { name: 'ניווט ראשי' })
    .filter({ has: page.locator('.bottom-nav-bar') });
  await expect(bar).toBeVisible();
  const register = bar.getByRole('link', { name: 'פתיחת עסק' });
  await expect(register).toHaveAttribute('href', '/register');
  expect(await register.evaluate((button) => getComputedStyle(button).boxShadow)).not.toContain(
    'rgb(255, 255, 255)',
  );
  await expect(page.getByRole('button', { name: 'פתיחת תפריט' })).toHaveCount(0);
  // "How it works" glides to its section and lights up its tab.
  await bar.getByRole('link', { name: 'שלבים', exact: true }).click();
  await expect(bar.getByRole('link', { name: 'שלבים', exact: true })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('button', { name: 'עוד', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'ניווט ראשי' })).toBeVisible();
  // The footer's last line scrolls clear of the bar.
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const clear = await page.evaluate(() => {
    const last = [...document.querySelectorAll('footer p')].at(-1)?.getBoundingClientRect();
    const top = document.querySelector('.bottom-nav-add')?.getBoundingClientRect().top ?? Infinity;
    return last ? last.bottom <= top : false;
  });
  expect(clear).toBe(true);
});

test('signed-in home page opens management from a short, ringless mobile button', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'phones only');
  await page.setViewportSize({ width: 320, height: 640 });
  await createOwner(page);
  await page.goto('/');
  const bar = page
    .getByRole('navigation', { name: 'ניווט ראשי' })
    .filter({ has: page.locator('.bottom-nav-bar') });
  const manage = bar.getByRole('link', { name: 'ניהול', exact: true });
  await expect(manage).toBeVisible();
  await expect(bar.locator('.bottom-nav-caption')).toHaveText('ניהול');
  const shadow = await manage.evaluate((button) => getComputedStyle(button).boxShadow);
  expect(shadow).toContain('14px 26px');
  expect(shadow).not.toContain('rgb(255, 255, 255)');
  await manage.click();
  await expect(page).toHaveURL(/\/app$/);
});

test('business page: tab bar with booking in the centre, and a save-to-phone sheet', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'phones only');
  await page.goto(`/b/${SAMPLE_SLUG}`);
  const bar = page.getByRole('navigation', { name: 'ניווט בעמוד העסק' });
  await expect(bar).toBeVisible();
  // The old full-width booking bar is for tablets only now.
  await expect(page.locator('#booking-bar')).toBeHidden();
  const booking = bar.getByRole('button', { name: /^קביעת תור/ });
  expect(await booking.evaluate((button) => getComputedStyle(button).boxShadow)).not.toContain(
    'rgb(255, 255, 255)',
  );
  await booking.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await bar.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByRole('dialog', { name: 'שמירה בטלפון' })).toBeVisible();
});

test('business page: the save-to-phone card comes once, after a while, and stays closed', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'phones only');
  // Init scripts run before <html> exists, so the opt-in is a window flag.
  await page.addInitScript(() => {
    (window as { __testSavePrompt?: boolean }).__testSavePrompt = true;
  });
  await page.clock.install();
  await page.goto(`/b/${SAMPLE_SLUG}`);
  const card = page.locator('[data-save-prompt]');
  await expect(card).toHaveCount(0);
  await page.clock.fastForward(11_000);
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'לא עכשיו' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await page.clock.fastForward(30_000);
  await expect(card).toHaveCount(0);
});

test('each page offers the manifest that reopens it from the home screen', async ({ page }) => {
  const manifest = () => page.locator('link[rel=manifest]').getAttribute('href');
  await page.goto(`/b/${SAMPLE_SLUG}`);
  await expect.poll(manifest).toBe(`/b/${SAMPLE_SLUG}/manifest.webmanifest`);
  const res = await page.request.get(`/b/${SAMPLE_SLUG}/manifest.webmanifest`);
  expect((await res.json()).start_url).toBe(`/b/${SAMPLE_SLUG}`);
  await page.goto('/');
  await expect.poll(manifest).toBe('/site.webmanifest');
  await page.goto('/login');
  await expect.poll(manifest).toBe('/manifest.webmanifest');
});

test('an install prompt from the home page is not reused to save a business', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await page.goto('/');
  const demo = page.getByRole('link', { name: /לצפייה בעמוד לדוגמה/ }).first();
  await expect(demo).toBeVisible();
  await page.evaluate(() => {
    const stale = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(stale);
  });
  await demo.click();
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute(
    'href',
    `/b/${SAMPLE_SLUG}/manifest.webmanifest`,
  );
  await page.getByRole('button', { name: 'שמירה', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'שמירה בטלפון' })).toBeVisible();
  await expect(page.locator('[data-save-page]')).not.toHaveAttribute('data-save-page', 'prompt');
});
