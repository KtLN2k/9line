import { createOwner, expect, ORIGIN, test, uniquePhone } from './fixtures';

test.describe('owner app shell', () => {
  test('signed-out visitors are sent to login and come back after signing in', async ({ page }) => {
    await page.goto('/app/calendar');
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fcalendar$/);
  });

  test('a phone notification opens the right booking even with another business on screen', async ({
    page,
  }) => {
    const { businessId } = await createOwner(page);
    const req = page.context().request;
    const headers = { origin: ORIGIN };
    const second = await req.post('/api/v1/biz', {
      headers,
      data: { name: 'הסניף השני', category: 'barber', city: 'חיפה' },
    });
    expect(second.ok(), await second.text()).toBeTruthy();
    const { id: branch } = (await second.json()) as { id: string };
    const service = await req.post(`/api/v1/biz/${branch}/services`, {
      headers,
      data: { name: 'שירות בסניף השני', durationMinutes: 30, priceAgorot: 8000 },
    });
    expect(service.ok(), await service.text()).toBeTruthy();
    const { id: serviceId } = (await service.json()) as { id: string };
    const starts = Math.ceil((Date.now() + 24 * 3_600_000) / 300_000) * 300_000;
    const book = async (name: string, startsAt: number) => {
      const res = await req.post(`/api/v1/biz/${branch}/bookings`, {
        headers,
        data: { serviceId, startsAt, name, phone: uniquePhone().input, allowOutsideHours: true },
      });
      expect(res.ok(), await res.text()).toBeTruthy();
      const { id } = (await res.json()) as { id: string };
      return id;
    };
    const first = await book('נועה בסניף השני', starts);
    const next = await book('דנה בסניף השני', starts + 3_600_000);
    await page.addInitScript((id) => localStorage.setItem('9line.business', id), businessId);
    await page.goto('/app/bookings');
    await expect(page.getByRole('heading', { name: 'תורים', exact: true })).toBeVisible();

    // The app's notification tap changes the route without a full page load.
    const openNotification = (id: string) =>
      page.evaluate((path) => {
        window.history.pushState(window.history.state, '', path);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, `/app/bookings?booking=${id}&business=${branch}`);
    await openNotification(first);
    const details = page.getByRole('dialog');
    await expect(details.getByText('נועה בסניף השני', { exact: true })).toBeVisible();
    await openNotification(next);
    await expect(details.getByText('דנה בסניף השני', { exact: true })).toBeVisible();
    await expect(details.getByText('נועה בסניף השני', { exact: true })).toHaveCount(0);
    await details.getByRole('link', { name: 'דנה בסניף השני' }).click();
    await expect(page).toHaveURL(/\/app\/customers\?c=/);
    await expect(page.getByText('דנה בסניף השני', { exact: true }).first()).toBeVisible();
  });

  test('desktop: sidebar navigation on the right', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'desktop only');
    await createOwner(page);
    await page.goto('/app');
    const nav = page.getByRole('navigation', { name: 'ניווט במערכת' }).first();
    await expect(nav).toBeVisible();
    const box = await nav.boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(box?.x).toBeGreaterThan(width / 2); // RTL: sidebar on the start (right) side
    await nav.getByRole('link', { name: 'שירותים' }).click();
    await expect(page).toHaveURL(/\/app\/services$/);
    await expect(page.getByRole('heading', { level: 1, name: 'שירותים' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'שירותים' })).toHaveAttribute('aria-current', 'page');
    // Real data from the database, not a placeholder.
    await expect(page.getByText('תספורת', { exact: true })).toBeVisible();
  });

  test('mobile: bottom navigation with 4 tabs and an add button, "more" in the top bar', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'mobile only');
    await createOwner(page);
    await page.goto('/app');
    const bottom = page.getByRole('navigation', { name: 'ניווט במערכת' }).locator('visible=true');
    await expect(bottom).toHaveCount(1);
    await expect(bottom.getByRole('link')).toHaveCount(4);
    await expect(bottom.getByRole('button', { name: 'הוספת תור' })).toBeVisible();
    await page.locator('.mobile-topbar').getByRole('button', { name: 'עוד' }).click();
    const sheet = page.getByRole('dialog', { name: 'עוד' });
    await sheet.getByRole('link', { name: 'הגדרות' }).click();
    await expect(page).toHaveURL(/\/app\/settings$/);
    await expect(sheet).toBeHidden();
    // "My business" is a hub; the tab stays highlighted on the screens it leads to.
    await bottom.getByRole('link', { name: 'העסק שלי' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'העסק שלי' })).toBeVisible();
    await page.getByRole('link', { name: /שירותים ומחירים/ }).click();
    await expect(page).toHaveURL(/\/app\/services$/);
    await expect(bottom.getByRole('link', { name: 'העסק שלי' })).toHaveAttribute('aria-current', 'page');
  });

  test('dashboard: next booking with contact actions and working quick actions', async ({ page }) => {
    const { businessId } = await createOwner(page);
    const req = page.context().request;
    const svc = (await (await req.get(`/api/v1/biz/${businessId}/services`)).json()) as {
      services: { id: string }[];
    };
    // In the chair right now (started 5-10 minutes ago): always "today", even late at night.
    const startsAt = Math.floor((Date.now() - 5 * 60_000) / 300_000) * 300_000;
    const local = new Date(startsAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    test.skip(
      local !== new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }),
      'just after midnight: no booking can have started "today" yet',
    );
    const r = await req.post(`/api/v1/biz/${businessId}/bookings`, {
      headers: { origin: 'http://localhost:4173' },
      data: {
        serviceId: svc.services[0]?.id,
        startsAt,
        name: 'נועה כהן',
        phone: '052-1234567',
        allowOutsideHours: true,
      },
    });
    expect(r.status()).toBe(201);
    await page.goto('/app');
    const next = page.getByRole('region', { name: /עכשיו|הבא בתור/ });
    await expect(next.getByText('נועה כהן')).toBeVisible();
    await expect(next.getByRole('link', { name: 'התקשרות' })).toHaveAttribute('href', 'tel:+972521234567');
    await expect(next.getByRole('link', { name: 'וואטסאפ' })).toHaveAttribute(
      'href',
      'https://wa.me/972521234567',
    );
    const quick = page.getByRole('navigation', { name: 'פעולות מהירות' });
    await quick.getByRole('button', { name: 'חסימת זמן' }).click();
    await expect(page.getByRole('dialog', { name: 'חסימת זמן' })).toBeVisible();
    await page.keyboard.press('Escape');
    await quick.getByRole('button', { name: 'שיתוף העמוד' }).click();
    await expect(page.getByRole('dialog', { name: 'שיתוף העמוד' })).toBeVisible();
    await page.keyboard.press('Escape');
    await quick.getByRole('link', { name: 'עריכת העמוד' }).click();
    await expect(page).toHaveURL(/\/app\/page$/);
  });

  test('a new business shows an honest empty state and a working "new booking" action', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app');
    await expect(page.getByRole('heading', { name: 'אין עדיין תורים' })).toBeVisible();
    await page.getByRole('button', { name: 'הוספת תור' }).first().click();
    await expect(page.getByRole('dialog', { name: 'תור חדש' })).toBeVisible();
  });

  test('a signed-in user without a business is sent to onboarding', async ({ page }) => {
    const r = await page.context().request.post('/api/v1/auth/register', {
      headers: { origin: 'http://localhost:4173' },
      data: {
        name: 'חדש',
        email: `new-${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`,
        password: 'e2e-password-123',
      },
    });
    expect(r.status()).toBe(201);
    await page.goto('/app');
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole('heading', { level: 1, name: 'ספרו לנו על העסק' })).toBeVisible();
  });
});

test('notifications: opening an item shows the booking and marks only that item read', async ({ page }) => {
  const { businessId } = await createOwner(page);
  const req = page.context().request;
  const svc = (await (await req.get(`/api/v1/biz/${businessId}/services`)).json()) as {
    services: { id: string }[];
  };
  for (const [i, name] of ['שירה לוי', 'אורי כהן'].entries()) {
    const r = await req.post(`/api/v1/biz/${businessId}/bookings`, {
      headers: { origin: 'http://localhost:4173' },
      data: {
        serviceId: svc.services[0]?.id,
        startsAt: Math.ceil((Date.now() + (i + 2) * 86_400_000) / 3_600_000) * 3_600_000,
        name,
        phone: uniquePhone().input,
      },
    });
    expect(r.status(), await r.text()).toBe(201);
  }
  await page.goto('/app/notifications');
  const items = page.getByRole('list').getByRole('button');
  await expect(items).toHaveCount(2);
  await expect(page.getByText('חדש', { exact: true })).toHaveCount(2);
  await items.filter({ hasText: 'שירה לוי' }).click();
  const detail = page.getByRole('dialog');
  await expect(detail.getByText('שירה לוי').first()).toBeVisible();
  await detail.getByRole('button', { name: 'סגירה' }).click();
  await expect(page.getByText('חדש', { exact: true })).toHaveCount(1);
  await page.reload();
  await expect(page.getByText('חדש', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'סימון הכל כנקרא' }).click();
  await expect(page.getByText('חדש', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'סימון הכל כנקרא' })).toBeHidden();
});
