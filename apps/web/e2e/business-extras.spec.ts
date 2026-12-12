import { createStudio, expect, ORIGIN, test, uniquePhone } from './fixtures';

/**
 * Business page extras: services combined into one visit (e.g. gel polish + manicure), social
 * links, the full-screen photo viewer, and the "no prepayment" promise.
 */
test.describe('combined visit, social links and photo viewer', () => {
  test('owner marks services combinable and adds social links; a customer books both in one visit', async ({
    page,
    browser,
    isMobile,
  }) => {
    const { slug, businessId } = await createStudio(page);

    // Owner: mark "לק ג׳ל" and "מניקור" as combinable from the services screen.
    await page.goto('/app/services');
    for (const name of ['לק ג׳ל', 'מניקור']) {
      await page.getByRole('button', { name: `עריכת ${name}` }).click();
      const dialog = page.getByRole('dialog', { name: 'עריכת שירות' });
      const toggle = dialog.getByRole('switch', { name: /אפשר לשלב עם שירותים נוספים/ });
      await dialog.getByText('אפשר לשלב עם שירותים נוספים בתור אחד').click();
      await expect(toggle).toBeChecked();
      await dialog.getByRole('button', { name: 'שמירה' }).click();
      await expect(dialog).toBeHidden();
    }
    await expect(page.getByText('משתלב', { exact: true })).toHaveCount(2);

    // Owner: social links, typed as a pasted link and as @handles.
    await page.goto('/app/page');
    await page.getByLabel('אינסטגרם').fill('https://www.instagram.com/mila.e2e/');
    await page.getByLabel('פייסבוק').fill('facebook.com/MilaE2E');
    await page.getByLabel('טיקטוק').fill('@mila_e2e');
    await page
      .locator('form')
      .filter({ has: page.getByLabel('טיקטוק') })
      .getByRole('button', { name: 'שמירה' })
      .click();
    await expect(page.getByText('נשמר').first()).toBeVisible();

    // Customer, no account.
    const ctx = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile,
      hasTouch: isMobile,
      locale: 'he-IL',
      timezoneId: 'Asia/Jerusalem',
    });
    const c = await ctx.newPage();
    await c.goto(`/b/${slug}`);

    // Social links point to the profiles, open in a new tab and carry no referrer.
    for (const [name, href] of [
      [/אינסטגרם/, 'https://www.instagram.com/mila.e2e/'],
      [/פייסבוק/, 'https://www.facebook.com/MilaE2E'],
      [/טיקטוק/, 'https://www.tiktok.com/@mila_e2e'],
    ] as const) {
      const link = c.getByRole('link', { name });
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
    }

    // "לק ג׳ל" is preselected; "מניקור" can be added to the same visit, "מבנה אנטומי" cannot.
    const picker = c.locator('[data-addon-picker]');
    await expect(picker.getByRole('checkbox')).toHaveCount(1);
    await expect(picker.getByText('מבנה אנטומי')).toHaveCount(0);
    await picker.getByRole('checkbox', { name: /מניקור/ }).check({ force: true });
    await expect(picker).toContainText(/סה״כ לתור: שעה ו־15 דק׳ · \W*200\W*₪/);

    const phone = uniquePhone();
    if (isMobile) {
      // Phones: the tab bar's centre button books what was picked on the page.
      await expect(c.locator('[data-demo=open-booking-phone]')).toHaveAccessibleName(/לק ג׳ל \+ מניקור/);
      await c.locator('[data-demo=open-booking-phone]').click();
      const sheet = c.getByRole('dialog');
      await sheet.locator('[data-demo=slot]').first().click();
      await sheet.locator('[data-demo=time-next]').click();
    } else {
      const card = c.locator('#booking');
      await expect(card).toContainText('לק ג׳ל + מניקור');
      await expect(card).toContainText('בלי תשלום מראש');
      await card.locator('[data-demo=slot]').first().click();
      await card.getByRole('button', { name: 'המשך לפרטים' }).click();
    }
    const sheet = c.getByRole('dialog');
    await sheet.getByLabel('שם מלא').fill('נועה משולבת');
    await sheet.getByLabel('טלפון נייד').fill(phone.input);
    await sheet.getByRole('checkbox').check();
    await sheet.getByRole('button', { name: 'המשך', exact: true }).click();
    await expect(sheet.getByText('לק ג׳ל + מניקור').first()).toBeVisible();
    await expect(sheet.getByText('בלי תשלום מראש ובלי כרטיס אשראי')).toBeVisible();
    await sheet.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await expect(sheet.getByText('מספר אישור')).toBeVisible();
    await ctx.close();

    // The owner sees one booking with both services, the summed price and the full 75 minutes.
    const list = (await (
      await page.context().request.get(`/api/v1/biz/${businessId}/bookings`, { headers: { origin: ORIGIN } })
    ).json()) as {
      bookings: {
        serviceName: string;
        priceAgorot: number;
        startsAt: number;
        endsAt: number;
        customerName?: string;
      }[];
    };
    const b = list.bookings.find((x) => x.serviceName === 'לק ג׳ל + מניקור');
    expect(b, JSON.stringify(list.bookings)).toBeTruthy();
    expect(b?.priceAgorot).toBe(20000);
    expect((b?.endsAt ?? 0) - (b?.startsAt ?? 0)).toBe(75 * 60_000);
  });

  test('photos open full screen: arrows, keyboard, thumbnails, Escape returns focus', async ({
    page,
    isMobile,
  }) => {
    const { slug } = await createStudio(page);
    await page.context().clearCookies();
    await page.goto(`/b/${slug}`);
    const first = page.getByRole('button', { name: /^הגדלת תמונה 1 מתוך \d+$/ }).locator('visible=true');
    await first.click();
    const viewer = page.getByRole('dialog', { name: /^תמונות ·/ });
    await expect(viewer).toBeVisible();
    const total = Number(
      ((await viewer.locator('.lightbox-count').textContent()) ?? '').split('/')[1]?.trim(),
    );
    expect(total).toBeGreaterThan(1);
    await expect(viewer.locator('.lightbox-count')).toHaveText(`1 / ${total}`);
    await viewer.getByRole('button', { name: 'התמונה הבאה' }).click();
    await expect(viewer.locator('.lightbox-count')).toHaveText(`2 / ${total}`);
    // RTL: the left arrow key moves forward, the right one back.
    await page.keyboard.press('ArrowLeft');
    await expect(viewer.locator('.lightbox-count')).toHaveText(`3 / ${total}`);
    await page.keyboard.press('ArrowRight');
    await expect(viewer.locator('.lightbox-count')).toHaveText(`2 / ${total}`);
    await viewer.getByRole('list', { name: 'כל התמונות' }).getByRole('button').first().click();
    await expect(viewer.locator('.lightbox-count')).toHaveText(`1 / ${total}`);
    // The page behind does not scroll while the viewer is open.
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');
    if (isMobile) {
      // A swipe to the left goes to the next photo.
      const stage = viewer.locator('.lightbox-stage');
      const box = await stage.boundingBox();
      if (!box) throw new Error('no stage');
      await stage.dispatchEvent('pointerdown', { clientX: box.x + box.width - 40, clientY: box.y + 200 });
      await stage.dispatchEvent('pointerup', { clientX: box.x + 40, clientY: box.y + 210 });
      await expect(viewer.locator('.lightbox-count')).toHaveText(`2 / ${total}`);
    }
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();
    await expect(first).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
  });

  test('sample page: combine gel + manicure, social buttons explain instead of leaving', async ({ page }) => {
    await page.goto('/b/demo-mila');
    const picker = page.locator('[data-addon-picker]');
    await picker.getByText('מניקור').click();
    await expect(picker).toContainText(/200\W*₪/);
    await page.getByRole('button', { name: /אינסטגרם/ }).click();
    await expect(page.getByRole('status').filter({ hasText: 'באינסטגרם' })).toBeVisible();
    await expect(page).toHaveURL(/\/b\/demo-mila$/);
    // Facts about the page are derived from the real setup, not made up.
    await expect(page.getByText('בלי תשלום מראש', { exact: true })).toBeVisible();
    await expect(page.getByText('3 שירותים לבחירה', { exact: true })).toBeVisible();
  });
});
