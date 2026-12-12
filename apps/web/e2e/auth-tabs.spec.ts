import { createOwner, expect, expectNoHorizontalScroll, ORIGIN, test } from './fixtures';

/** A signed-up owner whose session is then ended, so the test signs in through the screen. */
async function ownerSignedOut(page: import('@playwright/test').Page) {
  const owner = await createOwner(page);
  await page.context().request.post('/api/v1/auth/logout', { headers: { origin: ORIGIN }, data: {} });
  return owner;
}

const PASSWORD = 'e2e-password-123';

test.describe('sign in / sign up tabs', () => {
  test('direct links open the right tab; switching keeps the email, history works, errors reset', async ({
    page,
  }) => {
    await page.goto('/register');
    const tabs = page.getByRole('tablist', { name: 'כניסה ל-9line' });
    await expect(tabs.getByRole('tab', { name: 'הרשמה' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { level: 1, name: 'העסק שלך מתחיל כאן.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'יצירת חשבון' })).toBeVisible();
    await expect(page).toHaveTitle(/פתיחת עסק/);

    // An invalid sign-up shows field errors…
    await page.getByLabel('אימייל').fill('dana@example.com');
    await page.getByRole('button', { name: 'יצירת חשבון' }).click();
    await expect(page.getByText('נא להזין שם.')).toBeVisible();
    await page.getByLabel('סיסמה', { exact: true }).fill('secret-not-in-url');

    // …which do not follow to the sign-in tab. The email does; the password does not.
    await tabs.getByRole('tab', { name: 'התחברות' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(tabs.getByRole('tab', { name: 'התחברות' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { level: 1, name: 'טוב שחזרת.' })).toBeVisible();
    await expect(page.getByLabel('אימייל')).toHaveValue('dana@example.com');
    await expect(page.getByLabel('סיסמה', { exact: true })).toHaveValue('');
    await expect(page.getByText('נא להזין שם.')).toHaveCount(0);
    // Only the visible tab's fields exist for keyboard and screen readers.
    await expect(page.getByLabel('שם מלא')).toHaveCount(0);
    expect(page.url()).not.toContain('secret');
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(stored).not.toContain('secret-not-in-url');

    // Back and Forward move between the tabs.
    await page.goBack();
    await expect(page).toHaveURL(/\/register$/);
    await expect(tabs.getByRole('tab', { name: 'הרשמה' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('אימייל')).toHaveValue('dana@example.com');
    await page.goForward();
    await expect(page).toHaveURL(/\/login$/);

    // Keyboard: arrows move between tabs (RTL: left is the next tab), focus follows.
    await tabs.getByRole('tab', { name: 'התחברות' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/\/register$/);
    await expect(tabs.getByRole('tab', { name: 'הרשמה' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/\/login$/);
    await expect(tabs.getByRole('tab', { name: 'התחברות' })).toBeFocused();
    await expectNoHorizontalScroll(page);
  });

  test('wrong password, then sign-in to "today"; a deep link returns to where the owner was going', async ({
    page,
  }) => {
    const { email } = await ownerSignedOut(page);
    await page.goto('/login');
    await page.getByLabel('אימייל').fill(email);
    await page.getByLabel('סיסמה', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'התחברות', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'האימייל או הסיסמה שגויים' })).toBeVisible();
    await page.getByLabel('סיסמה', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'התחברות', exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole('heading', { level: 1, name: /^(היום|שלום, .+)$/ })).toBeVisible();

    // A link to one booking's calendar day: sign in, then land there, not on "today".
    await page.context().request.post('/api/v1/auth/logout', { headers: { origin: ORIGIN }, data: {} });
    await page.goto('/app/calendar?date=2030-01-15');
    await expect(page).toHaveURL(/\/login\?next=/);
    // The tab switch keeps the destination.
    await page.getByRole('tab', { name: 'הרשמה' }).click();
    await expect(page).toHaveURL(/\/register\?next=/);
    await page.getByRole('tab', { name: 'התחברות' }).click();
    // Both forms have email and password fields. Wait for the login panel to replace sign-up
    // before typing, so a tab transition cannot discard values entered into the outgoing form.
    const login = page.getByRole('tabpanel', { name: 'התחברות', exact: true });
    await expect(login).toBeVisible();
    await login.getByLabel('אימייל').fill(email);
    await login.getByLabel('סיסמה', { exact: true }).fill(PASSWORD);
    await login.getByRole('button', { name: 'התחברות', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/calendar\?date=2030-01-15$/);

    // An outside address is never followed.
    await page.context().request.post('/api/v1/auth/logout', { headers: { origin: ORIGIN }, data: {} });
    await page.goto('/login?next=//evil.example/x');
    await page.getByLabel('אימייל').fill(email);
    await page.getByLabel('סיסמה', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'התחברות', exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test('registration requires matching passwords and agreement before business setup', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('tab', { name: 'הרשמה' }).click();
    await page.getByLabel('שם מלא').fill('אורית בעלת עסק');
    await page
      .getByLabel('אימייל')
      .fill(`tabs-${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`);
    await page.getByLabel('סיסמה', { exact: true }).fill(PASSWORD);
    const confirmation = page.getByLabel('אימות סיסמה', { exact: true });
    const terms = page.getByRole('checkbox', { name: /לתנאי השימוש ולמדיניות הפרטיות/ });
    const submit = page.getByRole('button', { name: 'יצירת חשבון' });
    await expect(confirmation).toHaveAttribute('autocomplete', 'new-password');
    await expect(terms).not.toBeChecked();

    await confirmation.fill('a-different-password');
    await submit.click();
    await expect(confirmation).toHaveAccessibleDescription('הסיסמאות אינן תואמות.');
    await expect(page.getByText('יש לאשר את תנאי השימוש ומדיניות הפרטיות.')).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);

    await confirmation.fill(PASSWORD);
    await submit.click();
    await expect(page.getByText('יש לאשר את תנאי השימוש ומדיניות הפרטיות.')).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);

    await terms.check();
    await submit.click();
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test('forgot password: the email comes along, the reset link works, the new password signs in', async ({
    page,
  }) => {
    const { email } = await ownerSignedOut(page);
    await page.goto('/login');
    await page.getByLabel('אימייל').fill(email);
    await page.getByRole('link', { name: 'שכחת סיסמה?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByLabel('אימייל')).toHaveValue(email);
    await page.getByRole('button', { name: 'שליחת קישור' }).click();
    await expect(page.getByRole('status')).toContainText('שלחנו אליה קישור');
    // No email provider locally: the server hands the link back (development only).
    await page.getByRole('link', { name: 'בחירת סיסמה חדשה' }).click();
    await page.getByLabel('סיסמה חדשה').fill('a-brand-new-pass-1');
    await page.getByRole('button', { name: 'שמירת הסיסמה' }).click();
    // Choosing a new password signs the owner in.
    await expect(page).toHaveURL(/\/app$/);
    await page.context().request.post('/api/v1/auth/logout', { headers: { origin: ORIGIN }, data: {} });
    await page.goto('/login');
    await page.getByLabel('אימייל').fill(email);
    await page.getByLabel('סיסמה', { exact: true }).fill('a-brand-new-pass-1');
    await page.getByRole('button', { name: 'התחברות', exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test('phone: short screens keep the form and its button reachable', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone only');
    await page.setViewportSize({ width: 320, height: 480 });
    await page.goto('/register');
    await expectNoHorizontalScroll(page);
    // The photo gives way first on a very short screen.
    await expect(page.locator('.auth-strip')).toBeHidden();
    const submit = page.getByRole('button', { name: 'יצירת חשבון' });
    await page.getByLabel('סיסמה', { exact: true }).focus();
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeInViewport();
  });

  test('reduced motion: tabs and photos switch without animation', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop shows both photos');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/login');
    await page.getByRole('tab', { name: 'הרשמה' }).click();
    await expect(page.getByLabel('שם מלא')).toBeVisible();
    const timing = await page.evaluate(() => {
      const q = (sel: string) => getComputedStyle(document.querySelector(sel) as Element);
      return [
        q('.auth-swap').animationDuration,
        q('.auth-tab-indicator').transitionDuration,
        q('.auth-photo').transitionDuration,
      ];
    });
    expect(timing).toEqual(['0s', '0s', '0s']);
    // Anything left over has already finished, in zero time.
    const durations = await page.evaluate(() =>
      document.getAnimations().map((a) => a.effect?.getComputedTiming().duration),
    );
    expect(durations.every((d) => d === 0)).toBe(true);
  });
});
