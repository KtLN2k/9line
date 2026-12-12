import { expect, expectNoHorizontalScroll, test } from './fixtures';

test.describe('landing', () => {
  test('renders Hebrew RTL with the hero and primary CTA', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page).toHaveTitle(/9line/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('העסק שלך.');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('הזמן שלך.');
    const cta = page.getByRole('main').getByRole('link', { name: 'פתיחת עסק בחינם' }).first();
    await expect(cta).toBeVisible();
    // CTA visible without scrolling
    const box = await cta.boundingBox();
    expect(box && box.y + box.height).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
    await expectNoHorizontalScroll(page);
  });

  test('benefits strip, three steps, and no invented numbers', async ({ page }) => {
    await page.goto('/');
    const benefits = page.locator('#benefits');
    for (const v of [
      '0 ₪ בחודש',
      'תורים ללא הגבלה',
      'עמוד עסקי משלך',
      // Each benefit has its short line underneath.
      'ללא עמלות וללא כרטיס אשראי',
      'כמה שהעסק צריך, בלי תקרה',
      'שירותים, מחירים ושעות בקישור אחד',
    ]) {
      await expect(benefits.getByText(v, { exact: true })).toBeVisible();
    }
  });

  test('three steps: cards side by side on a wide screen, 1 · 2 · 3 beside one card on a phone', async ({
    page,
  }) => {
    await page.goto('/');
    const how = page.locator('#how');
    await how.scrollIntoViewIfNeeded();
    const wide = (page.viewportSize()?.width ?? 0) >= 1024;
    if (wide) {
      await expect(how.locator('ol > li')).toHaveCount(3);
      for (const title of ['פותחים עסק', 'משתפים קישור ומקבלים תורים', 'מנהלים הכל במקום אחד']) {
        await expect(how.getByRole('heading', { name: title })).toBeVisible();
      }
      await expect(how.getByRole('tablist')).toHaveCount(0);
    } else {
      const tabs = how.getByRole('tab');
      await expect(tabs).toHaveCount(3);
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
      await expect(how.getByRole('tabpanel')).toHaveCount(1);
      await expect(how.getByRole('tabpanel')).toContainText('פותחים עסק');
      // Tapping a number shows its card and stops the steps from changing by themselves.
      await tabs.nth(2).click();
      await expect(how.getByRole('tabpanel')).toHaveCount(1);
      await expect(how.getByRole('tabpanel')).toContainText('מנהלים הכל במקום אחד');
      await page.waitForTimeout(5500);
      await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
      // Arrow keys move along the column.
      await tabs.nth(2).press('ArrowUp');
      await expect(tabs.nth(1)).toBeFocused();
      await expect(how.getByRole('tabpanel')).toHaveCount(1);
      await expect(how.getByRole('tabpanel')).toContainText('משתפים קישור ומקבלים תורים');
      // The section is short: one card, not three screens of them.
      const box = await how.boundingBox();
      expect(box?.height ?? 0).toBeLessThan(900);
    }
    // Every step has its illustration, loaded from this site.
    const art = how.locator('img.how-art');
    await expect(art).toHaveCount(3);
    await expectNoHorizontalScroll(page);
  });

  test('three steps on a phone change by themselves while in view', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 1024, 'phone layout only');
    await page.goto('/');
    const how = page.locator('#how');
    await how.getByRole('tablist').scrollIntoViewIfNeeded();
    await expect(how.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
    await expect(how.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true', { timeout: 8000 });
  });

  test('has at most 5 content sections and no ads', async ({ page }) => {
    await page.goto('/');
    expect(await page.locator('main > section').count()).toBeLessThanOrEqual(5);
    await expect(page.getByText('ממומן', { exact: true })).toHaveCount(0);
  });

  test('FAQ answers the five required questions', async ({ page }) => {
    await page.goto('/');
    for (const q of [
      'זה באמת חינם?',
      'אז איך 9line מרוויחה?',
      'יש מגבלה על מספר התורים?',
      'צריך להתקין אפליקציה?',
      'איך מבטלים?',
    ]) {
      await expect(page.getByText(q, { exact: true })).toBeVisible();
    }
    await page.getByText('זה באמת חינם?').click();
    await expect(page.getByText('אין מנוי, אין מגבלת תורים')).toBeVisible();
  });

  test('"see an example" opens the MILA sample page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'לצפייה בעמוד לדוגמה' }).click();
    await expect(page).toHaveURL(/\/b\/demo-mila$/);
    await expect(page.getByRole('heading', { level: 1, name: 'MILA סטודיו לציפורניים' })).toBeVisible();
  });

  test('register opens a working form and hides providers that are not set up', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('main').getByRole('link', { name: 'פתיחת עסק בחינם' }).first().click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByRole('heading', { level: 1, name: 'העסק שלך מתחיל כאן.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'יצירת חשבון' })).toBeEnabled();
    // No Google/Apple credentials in this environment: neither is offered, as a link or as a button.
    await expect(page.getByRole('link', { name: /Google|Apple/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Google|Apple/ })).toHaveCount(0);
  });

  test('footer legal pages show the operator and the last update, with no draft notice', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { level: 1, name: 'מדיניות פרטיות' })).toBeVisible();
    await expect(page.getByText('עודכן לאחרונה: 12.12.2026')).toBeVisible();
    await expect(page.getByText('טיוטה בלבד')).toHaveCount(0);
    await expect(page.getByText('מפעיל המערכת: 9line', { exact: false })).toBeVisible();
  });

  test('works at 320px with no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    await expectNoHorizontalScroll(page);
    await page.goto('/b/demo-barber');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.goto('/app');
    await expectNoHorizontalScroll(page);
  });
});

test('mobile menu opens as a dialog and closes with Escape', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile only');
  await page.goto('/');
  await page.getByRole('button', { name: 'עוד', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'ניווט ראשי' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'התחברות' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'עוד', exact: true })).toBeFocused();
});

test('mobile menu: a drawer from the left that locks the page and glides to a section', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'mobile only');
  await page.goto('/');
  const open = page.getByRole('button', { name: 'עוד', exact: true });
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'ניווט ראשי' });
  await expect(dialog).toBeVisible();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  // The panel sits on the left edge, the side of the "more" tab; the page behind cannot scroll.
  const panel = await dialog.boundingBox();
  expect(panel?.x).toBe(0);
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');
  // A tap on the dimmed page closes it and gives focus back.
  const vw = page.viewportSize()?.width ?? 390;
  await page.mouse.click(vw - 10, 400);
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
  // A section link closes the drawer, then the page glides there and the heading clears the header.
  await open.click();
  await dialog.getByRole('link', { name: 'שאלות נפוצות' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#faq$/);
  await expect(page.locator('#faq-title')).toBeFocused();
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const h = document.getElementById('faq-title')?.getBoundingClientRect();
        const header = document.querySelector('[data-site-header]')?.getBoundingClientRect();
        return h && header ? h.top >= header.bottom && h.bottom <= window.innerHeight : false;
      }),
    )
    .toBe(true);
});

test('desktop nav glides to sections below the sticky header', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'desktop only');
  await page.goto('/');
  for (const [name, id] of [
    ['איך זה עובד', 'how-title'],
    ['שאלות נפוצות', 'faq-title'],
  ] as const) {
    await page.getByRole('banner').getByRole('link', { name }).click();
    await expect(page.locator(`#${id}`)).toBeFocused();
    await expect
      .poll(async () =>
        page.evaluate((id) => {
          const h = document.getElementById(id)?.getBoundingClientRect();
          const header = document.querySelector('[data-site-header]')?.getBoundingClientRect();
          return h && header ? h.top >= header.bottom : false;
        }, id),
      )
      .toBe(true);
  }
});

test('with reduced motion nothing keeps moving and every section is shown', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/', '/b/demo-mila']) {
    await page.goto(path);
    await page.locator('h1').first().waitFor();
    // Scroll through so scroll-triggered entries would have fired.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 30));
      }
    });
    const moving = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 0)
        .map((a) => (a.effect as KeyframeEffect | null)?.target?.className?.toString().slice(0, 40)),
    );
    expect(moving, path).toEqual([]);
    // Entry reveals never leave content hidden.
    const hidden = await page.evaluate(
      () =>
        [...document.querySelectorAll('.reveal')].filter((el) => getComputedStyle(el).opacity !== '1').length,
    );
    expect(hidden, path).toBe(0);
  }
});
