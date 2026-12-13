import AxeBuilder from '@axe-core/playwright';
import { createOwner, expect, test } from './fixtures';

/** Offline tests expect the browser's own "disconnected" resource errors; nothing else. */
function dropOfflineNoise(errors: string[]) {
  const rest = errors.filter(
    (e) => !/ERR_INTERNET_DISCONNECTED|net::ERR_FAILED|Failed to fetch|NetworkError/.test(e),
  );
  errors.splice(0, errors.length, ...rest);
}

async function controlled(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 });
}

test.describe('PWA', () => {
  test('manifest, icons and theme colour describe an installable app', async ({ page, request }) => {
    // The public site saves to the home screen as itself; the owner's app keeps its own manifest.
    await page.goto('/');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBe('/site.webmanifest');
    const site = (await (await request.get('/site.webmanifest')).json()) as { start_url: string };
    expect(site.start_url).toBe('/');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#ffffff');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      'href',
      '/icons/apple-touch-icon.png',
    );
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);

    const res = await request.get('/manifest.webmanifest');
    expect(res.headers()['content-type']).toContain('manifest+json');
    const m = (await res.json()) as {
      display: string;
      start_url: string;
      lang: string;
      dir: string;
      icons: { src: string; sizes: string; purpose: string }[];
    };
    expect(m).toMatchObject({ display: 'standalone', start_url: '/app', lang: 'he', dir: 'rtl' });
    expect(m.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(
      expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']),
    );
    for (const src of [...m.icons.map((i) => i.src), '/icons/apple-touch-icon.png']) {
      const icon = await request.get(src);
      expect(icon.status(), src).toBe(200);
      expect(icon.headers()['content-type']).toBe('image/png');
    }
    // The worker script is always revalidated, so a fix reaches everyone on the next visit.
    expect((await request.get('/sw.js')).headers()['cache-control']).toBe('no-cache');
  });

  test('the service worker caches only the offline screen and build files, never API data or pages', async ({
    page,
  }) => {
    await createOwner(page);
    await page.goto('/app');
    await controlled(page);
    // Visit screens full of private data with the worker in control.
    for (const path of ['/app', '/app/calendar', '/app/customers', '/app/bookings']) {
      await page.goto(path);
      await page.locator('h1').first().waitFor();
      await page.waitForLoadState('networkidle');
    }
    const cached = await page.evaluate(async () => {
      const out: string[] = [];
      for (const name of await caches.keys())
        for (const req of await (await caches.open(name)).keys()) out.push(new URL(req.url).pathname);
      return out;
    });
    expect(cached.length).toBeGreaterThan(0);
    const allowed = /^\/(offline|offline\.css|offline\.js|brand\/9line-favicon\.svg)$|^\/assets\//;
    expect(cached.filter((p) => !allowed.test(p))).toEqual([]);
    expect(cached.some((p) => p.startsWith('/api/'))).toBe(false);
  });

  test('offline: a page load shows the offline screen, not old data, and comes back by itself', async ({
    page,
    context,
    consoleErrors,
  }) => {
    await createOwner(page);
    await page.goto('/app');
    await controlled(page);
    await context.setOffline(true);
    await page.goto('/app/calendar').catch(() => {});
    await expect(page.getByRole('heading', { level: 1, name: 'אין חיבור לאינטרנט' })).toBeVisible();
    await expect(page.getByText('לא נשמרים במכשיר תורים או פרטי לקוחות')).toBeVisible();
    expect(await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).toMatchObject({
      violations: [],
    });
    // Back online: the offline screen reloads itself into the real page.
    await context.setOffline(false);
    await expect(page.getByRole('heading', { level: 1, name: 'יומן' })).toBeVisible({ timeout: 20_000 });
    dropOfflineNoise(consoleErrors);
  });

  test('offline inside the app: a clear notice, then fresh data when the connection returns', async ({
    page,
    context,
    consoleErrors,
  }) => {
    await createOwner(page);
    await page.goto('/app');
    await expect(page.getByRole('heading', { level: 1, name: /^(היום|שלום, .+)$/ })).toBeVisible();
    await context.setOffline(true);
    const notice = page.locator('[aria-live]').getByText('אין חיבור לאינטרנט.');
    await expect(notice).toBeVisible();
    await expect(page.locator('[aria-live]')).toContainText('עשוי לא להיות עדכני');
    await context.setOffline(false);
    await expect(page.locator('[aria-live]').getByText('החיבור חזר')).toBeVisible();
    await expect(notice).toBeHidden();
    dropOfflineNoise(consoleErrors);
  });

  test('install: iPhone gets the Safari steps; this browser gets its own way in', async ({
    page,
    browser,
  }) => {
    const { email } = await createOwner(page);
    await page.goto('/app/settings');
    const card = page.locator('section', { has: page.getByRole('heading', { name: '9line במסך הבית' }) });
    await expect(card).toBeVisible();
    await expect(card.locator('[data-install]')).toHaveAttribute('data-install', /prompt|manual/);

    const iphone = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'he-IL',
      timezoneId: 'Asia/Jerusalem',
    });
    const p = await iphone.newPage();
    const r = await p.request.post('/api/v1/auth/login', {
      headers: { origin: 'http://localhost:4173' },
      data: { email, password: 'e2e-password-123' },
    });
    expect(r.ok()).toBeTruthy();
    await p.goto('/app');
    await p.locator('.mobile-topbar').getByRole('button', { name: 'עוד' }).click();
    const sheet = p.getByRole('dialog', { name: 'עוד' });
    await expect(sheet.getByRole('heading', { name: '9line במסך הבית' })).toBeVisible();
    await expect(sheet.getByRole('listitem').filter({ hasText: 'הוספה למסך הבית' })).toBeVisible();
    await iphone.close();
  });
});

test('a temporary session error keeps the dashboard URL and allows explicit retry', async ({
  page,
  consoleErrors,
}) => {
  await createOwner(page);
  await page.route(
    '**/api/v1/auth/me',
    (route) => route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'נסה שוב' } } }),
    { times: 1 },
  );
  await page.goto('/app');
  await expect(page.getByRole('alert')).toContainText('לבדוק את החיבור');
  await expect(page).toHaveURL(/\/app$/);
  await page.getByRole('button', { name: 'ניסיון חוזר' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/app$/);
  const index = consoleErrors.findIndex((error) => error.includes('429'));
  if (index >= 0) consoleErrors.splice(index, 1);
});
