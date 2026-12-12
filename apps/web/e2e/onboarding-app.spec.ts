import { createOwner, expect, expectNoHorizontalScroll, test } from './fixtures';

/**
 * The setup wizard feels like an app: the step name and number on top open the list of steps,
 * one action bar holds back (pointing right) and next (pointing left), and screens slide in from
 * the side the owner is heading to.
 */
test.describe('setup wizard, app style', () => {
  test('step menu, action bar and slide direction', async ({ page, isMobile }) => {
    await createOwner(page, { publish: false });
    await page.goto('/onboarding');
    await expect(page.getByRole('heading', { level: 1, name: 'כמעט מוכן' })).toBeVisible();

    // The step name with its number; the list of steps opens from it and closes with Escape.
    const menu = page.getByRole('button', { name: /פרסום.*שלב 5 מתוך 5.*כל השלבים/ });
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await menu.click();
    const steps = page.getByRole('navigation', { name: 'שלבי ההקמה' });
    await expect(steps.getByRole('button')).toHaveCount(5);
    await expect(steps.getByRole('button', { name: /שלב 5 מתוך 5/ })).toHaveAttribute('aria-current', 'step');
    await page.keyboard.press('Escape');
    await expect(steps).toBeHidden();
    await expect(menu).toBeFocused();

    await menu.click();
    await steps.getByRole('button', { name: /שלב 2 מתוך 5/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'מתי אפשר לקבוע תור?' })).toBeVisible();
    await expect(steps).toBeHidden();

    // One bar: back on the right with an arrow pointing right, next on the left pointing left.
    const bar = page.locator('.wizard-bar');
    const back = bar.getByRole('button', { name: 'הקודם' });
    const next = bar.getByRole('button', { name: 'שמירה והמשך' });
    await expect(back.locator('svg[data-dir="back"]')).toHaveClass(/lucide-chevron-right/);
    await expect(next.locator('svg[data-dir="forward"]')).toHaveClass(/lucide-chevron-left/);
    const [b, n] = [await back.boundingBox(), await next.boundingBox()];
    expect(b && n && b.x > n.x).toBe(true);
    for (const box of [b, n]) expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    if (isMobile) {
      // Pinned to the bottom of the phone screen, above the content.
      const viewport = page.viewportSize();
      await expect
        .poll(async () => {
          const box = await bar.boundingBox();
          return Math.round((box?.y ?? 0) + (box?.height ?? 0));
        })
        .toBe(viewport?.height);
      await expect(bar).toHaveCSS('position', 'fixed');
    }

    // Hours: a card per day with the open state and its times.
    await expect(page.locator('.hours-day')).toHaveCount(7);
    await expect(page.getByText('פתוח כל השבוע')).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Back slides the previous screen in from the right.
    await back.click();
    await expect(page.getByRole('heading', { level: 1, name: 'ספרו לנו על העסק' })).toBeVisible();
    await expect(page.locator('.wizard-slide')).toHaveClass(/wizard-back/);
    await expect(bar.getByRole('button', { name: 'הקודם' })).toHaveCount(0);

    // Next slides the following screen in from the left.
    await bar.getByRole('button', { name: 'שמירה והמשך' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'מתי אפשר לקבוע תור?' })).toBeVisible();
    await expect(page.locator('.wizard-slide')).not.toHaveClass(/wizard-back/);
  });

  test('the design step folds into sections, one open at a time', async ({ page }) => {
    await createOwner(page, { publish: false });
    await page.goto('/onboarding');
    await page.getByRole('button', { name: /שלב 5 מתוך 5/ }).click();
    await page
      .getByRole('navigation', { name: 'שלבי ההקמה' })
      .getByRole('button', { name: /שלב 4 מתוך 5/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'איך העמוד שלכם ייראה?' })).toBeVisible();

    const colors = page.getByRole('button', { name: /^צבעי העמוד/ });
    const cover = page.getByRole('button', { name: /^תמונת שער/ });
    await expect(colors).toHaveAttribute('aria-expanded', 'true');
    await expect(cover).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: 'העלאת תמונת שער' })).toBeHidden();

    await cover.click();
    await expect(cover).toHaveAttribute('aria-expanded', 'true');
    await expect(colors).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: 'העלאת תמונת שער' })).toBeVisible();

    // A closed section still says what is chosen in it.
    await expect(colors).toContainText('צבע');
    await cover.click();
    await expect(cover).toHaveAttribute('aria-expanded', 'false');
    await expectNoHorizontalScroll(page);
  });
});
