import { expect, expectNoHorizontalScroll, test, uniqueIp, uniquePhone } from './fixtures';

const SHOTS = process.env.JOURNEY_SHOTS;
let n = 0;
async function shot(page: import('@playwright/test').Page, name: string, isMobile: boolean) {
  if (!SHOTS) return;
  n++;
  // Let entry transitions (dialogs, sheets) finish so the picture shows the settled screen.
  await page
    .waitForFunction(() =>
      document
        .getAnimations()
        .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
    )
    .catch(() => {});
  await page.screenshot({
    path: `${SHOTS}/${isMobile ? 'm' : 'd'}-${String(n).padStart(2, '0')}-${name}.png`,
    fullPage: true,
  });
}

async function expectControlsToFit(page: import('@playwright/test').Page) {
  await expect
    .poll(() =>
      page.locator('input:not(.sr-only), select, textarea').evaluateAll((controls) =>
        controls.flatMap((control) => {
          const area = control.closest('form, [role="dialog"], main')?.getBoundingClientRect();
          const frame = control.getBoundingClientRect();
          if (!area || !frame.width || !frame.height) return [];
          return frame.left >= Math.max(0, area.left) - 1 &&
            frame.right <= Math.min(window.innerWidth, area.right) + 1
            ? []
            : [control.id || control.getAttribute('type') || control.tagName];
        }),
      ),
    )
    .toEqual([]);
}

/**
 * A first-time owner, through the real UI only: sign up, set the business up, design and
 * publish the page, share it, receive a booking, reschedule and cancel it.
 */
test('new owner: sign up → set up → design → publish → booking → reschedule → cancel', async ({
  page,
  browser,
  isMobile,
}) => {
  test.slow();
  if (isMobile) await page.setViewportSize({ width: 320, height: 700 });
  const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await page.goto('/');
  await shot(page, 'landing', isMobile);
  await page.goto('/register');
  await page.getByLabel('שם מלא').fill('נועה בעלת עסק');
  await page.getByLabel('אימייל').fill(`journey-${tag}@example.com`);
  await page.getByLabel('סיסמה', { exact: true }).fill('journey-password-123');
  await page.getByLabel('אימות סיסמה', { exact: true }).fill('journey-password-123');
  await page.getByRole('checkbox', { name: /לתנאי השימוש ולמדיניות הפרטיות/ }).check();
  await shot(page, 'register', isMobile);
  await page.getByRole('button', { name: /הרשמה|יצירת חשבון/ }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await shot(page, 'onboarding-1', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);

  // 1 · Business details.
  // The details come one question per screen.
  await page.getByLabel('שם העסק').fill(`סטודיו נועה ${tag}`);
  await page.getByRole('button', { name: 'המשך', exact: true }).click();
  await expect(page.getByRole('heading', { name: /במה העסק עוסק/ })).toBeVisible();
  await page.locator('label.wizard-tile', { hasText: 'ציפורניים' }).click();
  await expect(page.getByRole('radio', { name: 'ציפורניים' })).toBeChecked();
  await shot(page, 'onboarding-1-category', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  await page.getByRole('button', { name: 'המשך', exact: true }).click();
  await expect(page.getByRole('heading', { name: /איפה אפשר למצוא אתכם/ })).toBeVisible();
  await expect(page.getByText('כך העמוד מתחיל להיראות')).toBeVisible();
  await expect(page.getByRole('button', { name: 'המשך לשעות הפעילות' })).toBeVisible();
  await page.getByRole('button', { name: /^כתובת ופרטי קשר/ }).click();
  await page.getByRole('textbox', { name: /^כתובת/ }).fill('הנביאים 12');
  await page.getByRole('textbox', { name: /^עיר/ }).fill('חיפה');
  await page.getByRole('textbox', { name: /^טלפון העסק/ }).fill('04-8123456');
  await expectControlsToFit(page);
  await shot(page, 'onboarding-1-contact', isMobile);
  await page.getByRole('button', { name: 'שמירה והמשך' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'מתי אפשר לקבוע תור?' })).toBeVisible();
  await shot(page, 'onboarding-2', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);

  // 2 · Hours: Friday is short, and a vacation day is blocked.
  const fridayEnd = page.getByLabel('שישי עד');
  await fridayEnd.selectOption('14:00');
  expect(
    await fridayEnd.evaluate((control) => {
      const style = getComputedStyle(control);
      return (
        control.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight)
      );
    }),
  ).toBeGreaterThanOrEqual(41);
  await page.getByText('חופשות וימים מיוחדים').click();
  const partial = page.getByText('חלק מהיום בלבד', { exact: true });
  await partial.click();
  await expect(page.getByRole('switch', { name: 'חלק מהיום בלבד' })).toBeChecked();
  await expectControlsToFit(page);
  await partial.click();
  const vacation = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel('מתאריך').fill(vacation);
  await page.getByRole('textbox', { name: /^הערה/ }).fill('חופשה משפחתית');
  await page.getByRole('button', { name: 'הוספת חופשה' }).click();
  await expect(page.getByText('חופשה משפחתית')).toBeVisible();
  await shot(page, 'onboarding-2-done', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  await page.getByRole('button', { name: 'שמירה והמשך' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /שירותים/ })).toBeVisible();
  await shot(page, 'onboarding-3', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);

  // 3 · Services.
  const addService = async (name: string, price: string, duration: string) => {
    await page.getByRole('button', { name: 'שירות חדש' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'שירות חדש' });
    await dlg.getByLabel('שם השירות').fill(name);
    await dlg.getByLabel('מחיר (₪)').fill(price);
    await dlg.getByLabel('משך (דקות)').selectOption(duration);
    await expectControlsToFit(page);
    await dlg.getByRole('button', { name: 'שמירה', exact: true }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  };
  await addService('לק ג׳ל', '120', '45 דק׳');
  await addService('מניקור', '80', '30 דק׳');
  await shot(page, 'onboarding-3-done', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  await page.getByRole('button', { name: 'שמירה והמשך' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'איך העמוד שלכם ייראה?' })).toBeVisible();
  await shot(page, 'onboarding-4', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);

  // 4 · Logo, cover and a gallery photo.
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: 'פטל' }) })
    .click();
  await expect(page.getByRole('radio', { name: 'פטל' })).toBeChecked();
  await page.getByRole('button', { name: 'הוספת גרדיאנט' }).click();
  await page.getByLabel('צבע שני לגרדיאנט').selectOption('#23777c');
  // Onboarding uploads straight away (resized in the browser); cropping lives in the page editor.
  const pickFile = async (button: string, after: RegExp) => {
    await page.getByRole('button', { name: button }).setInputFiles('e2e/assets/studio.webp');
    await expect(page.getByRole('button', { name: after })).toBeVisible();
  };
  // Each kind of picture folds open on its own, so the screen stays short.
  const fold = (name: RegExp) => page.getByRole('button', { name, expanded: false });
  await fold(/^תמונת פרופיל או לוגו/).click();
  await pickFile('העלאת לוגו או תמונה', /^הסרת התמונה: הלוגו/);
  await expect(page.locator('.business-design-preview .biz-avatar img')).toHaveCSS('object-fit', 'cover');
  await fold(/^תמונת שער/).click();
  await expect(page.getByRole('button', { name: /^תמונת פרופיל או לוגו/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await pickFile('העלאת תמונת שער', /^הסרת התמונה: תמונת שער/);
  // Several gallery photos in one pick, no confirming one by one.
  await fold(/^גלריה/).click();
  await page
    .getByRole('button', { name: 'הוספת תמונות לגלריה' })
    .setInputFiles(['e2e/assets/hands.webp', 'e2e/assets/polish.webp']);
  await expect(page.getByRole('button', { name: /^הסרת התמונה: עבודה של .* · תמונה 2$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^גלריה.*2 מתוך 5 תמונות/ })).toBeVisible();
  await shot(page, 'onboarding-4-done', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  await page.getByRole('button', { name: 'שמירה והמשך' }).click();
  await expect(page.getByText('שלב 5 מתוך 5', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('שלב 5 מתוך 5', { exact: true })).toBeVisible();
  // The step name on top opens the list of steps, and a done step can be opened again.
  await page.getByRole('button', { name: /שלב 5 מתוך 5.*כל השלבים/ }).click();
  await page
    .getByRole('navigation', { name: 'שלבי ההקמה' })
    .getByRole('button', { name: /שלב 4 מתוך 5/ })
    .click();
  await expect(page.getByRole('radio', { name: 'פטל' })).toBeChecked();
  await expect(page.getByLabel('צבע שני לגרדיאנט')).toHaveValue('#23777c');
  await page.getByRole('button', { name: 'שמירה והמשך' }).click();
  await shot(page, 'onboarding-5', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);

  // 5 · Publish: the suggested address is valid and free straight away.
  const address = page.getByRole('textbox', { name: 'כתובת העמוד' });
  await expect(address).toHaveValue(new RegExp(`^stodio-noa-${tag}$`));
  await expect(page.getByLabel('הכתובת פנויה')).toBeVisible();
  const slug = `noa-${tag}`;
  await address.fill(slug);
  await expect(page.getByLabel('הכתובת פנויה')).toBeVisible();
  await page.getByRole('button', { name: 'פרסום העמוד' }).click();
  await expect(page.getByText('העמוד פורסם!').first()).toBeVisible();
  const publishedPage = await page.request.get(`/api/v1/public/businesses/${slug}`);
  expect(publishedPage.ok()).toBe(true);
  expect((await publishedPage.json()).business.theme).toMatchObject({
    accent: '#b0285c',
    gradientEnd: '#23777c',
    logoStyle: 'auto',
  });
  // Share: copy the link (clipboard), WhatsApp and the page itself.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'העתקה' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`http://localhost:4173/b/${slug}`);
  await expect(page.getByRole('link', { name: /וואטסאפ|WhatsApp/ })).toHaveAttribute('href', /wa\.me/);
  await shot(page, 'published', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  await page.getByRole('link', { name: 'למערכת הניהול' }).click();
  await expect(page.getByRole('heading', { name: 'אין עדיין תורים' })).toBeVisible();
  await shot(page, 'dashboard-empty', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);

  // Page design: colour, font, round logo, a second photo (cropped), order, preview, draft, publish.
  await page.goto('/app/page');
  const radio = (name: string | RegExp) =>
    page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name }) })
      .click();
  await page.getByRole('tab', { name: 'צבע' }).click();
  await radio('ירוק בקבוק');
  await page.getByRole('tab', { name: 'גופן' }).click();
  await radio(/Rubik/);
  await page.getByRole('tab', { name: 'לוגו' }).click();
  await radio(/לוגו עגול/);
  await page.getByRole('tab', { name: 'תמונות' }).click();
  await page.getByRole('button', { name: 'הוספת תמונות' }).setInputFiles('e2e/assets/studio.webp');
  const crop = page.getByRole('dialog', { name: 'חיתוך תמונה לגלריה' });
  await crop.getByRole('button', { name: 'שמירת התמונה' }).click();
  await expect(crop).toBeHidden();
  // New photos come in hidden; show it and move it first.
  await page.getByRole('button', { name: /^הצגה בעמוד:/ }).click();
  await expect(page.getByText('3/5 מוצגות')).toBeVisible();
  for (const place of ['מקום 2', 'מקום 1']) {
    await page.getByRole('button', { name: /^הקדמה: עבודה של .* · תמונה 3$/ }).click();
    await expect(page.getByText(`מוצגת · ${place}`).locator('..')).toContainText('תמונה 3');
  }
  await radio('מחשב');
  await expect(page.getByText(`localhost:4173/b/${slug}`, { exact: true })).toBeVisible();
  await shot(page, 'designer', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  await page.getByRole('button', { name: 'שמירת טיוטה' }).click();
  await expect(page.getByText('טיוטה שמורה, עדיין לא פורסמה')).toBeVisible();
  await page.getByRole('button', { name: 'פרסום השינויים' }).click();
  await expect(page.getByText('העמוד מעודכן: כל השינויים פורסמו')).toBeVisible();

  // A customer on a phone books, with no account.
  const customer = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    extraHTTPHeaders: { 'cf-connecting-ip': uniqueIp() },
  });
  const c = await customer.newPage();
  await c.goto(`/b/${slug}`);
  await expect(c.getByRole('heading', { level: 1, name: `סטודיו נועה ${tag}` })).toBeVisible();
  await expect(c.getByText('הנביאים 12').first()).toBeVisible();
  await expect
    .poll(() =>
      c
        .locator('[data-business-page]')
        .evaluate((n) => getComputedStyle(n).getPropertyValue('--color-accent').trim()),
    )
    .toBe('#1f5f4a');
  await c.locator('label').filter({ hasText: 'לק ג׳ל' }).click();
  await c.locator('[data-demo=open-booking-phone]:visible, #booking-bar button:visible').first().click();
  const flow = c.getByRole('dialog');
  // Pick a future open day, since Friday's short hours or the booking lead time can leave
  // fewer than three slots on the automatically selected day.
  await flow.locator('button[data-demo="day"]:enabled').filter({ hasNotText: /^היום/ }).first().click();
  await flow
    .locator('fieldset button[aria-pressed]')
    .filter({ hasText: /^\d\d:\d\d$/ })
    .nth(2)
    .click();
  await flow.getByRole('button', { name: /^המשך ·/ }).click();
  const phone = uniquePhone();
  await flow.getByLabel('שם מלא').fill('מיכל לקוחה');
  await flow.getByLabel('טלפון נייד').fill(phone.input);
  await flow.getByRole('checkbox').check();
  await flow.getByRole('button', { name: 'המשך' }).click();
  await flow.getByRole('button', { name: 'אישור וקביעת התור' }).click();
  await expect(flow.getByText('מספר אישור')).toBeVisible();
  await expect(flow.getByRole('link', { name: 'Google' })).toHaveAttribute('href', /calendar\.google\.com/);
  await customer.close();

  // The owner sees it, reschedules it, then cancels it.
  await page.goto('/app/bookings');
  await page.getByRole('row', { name: /מיכל לקוחה/ }).click();
  const detail = page.getByRole('dialog', { name: 'פרטי התור' });
  await expect(detail.getByText('לק ג׳ל')).toBeVisible();
  await shot(page, 'booking-detail', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  await detail.getByRole('button', { name: 'הזזה' }).click();
  // A Sunday–Thursday a few days ahead, so the test never depends on today's weekday.
  const target = (() => {
    for (let d = 3; d < 10; d++) {
      const day = new Date(Date.now() + d * 86_400_000);
      const iso = day.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
      const wd = new Date(`${iso}T12:00:00Z`).getUTCDay();
      if (wd <= 4) return iso;
    }
    throw new Error('no weekday');
  })();
  await detail.getByLabel('תאריך').fill(target);
  const newSlot = detail.locator('fieldset button[aria-pressed]').filter({ hasText: '11:00' });
  await newSlot.click();
  await detail.getByRole('button', { name: 'אישור המועד החדש' }).click();
  await expect(page.getByText('המועד עודכן').first()).toBeVisible();
  await expect(detail.getByText(/11:00–11:45/)).toBeVisible();
  await expect(detail.getByText('הוזז על ידי העסק')).toBeVisible();
  await shot(page, 'rescheduled', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);

  // Cancel.
  await detail.getByRole('button', { name: 'ביטול התור' }).click();
  await detail.getByRole('button', { name: 'כן, לבטל' }).click();
  await expect(detail.getByText(/^בוטל/).first()).toBeVisible();
  await detail.getByRole('button', { name: 'סגירה' }).click();

  // Calendar (week) and notifications show what happened.
  await page.goto(`/app/calendar?date=${target}`);
  await page.waitForLoadState('networkidle');
  await shot(page, 'calendar', isMobile);
  await page.goto('/app/notifications');
  await expect(page.getByText(/מיכל לקוחה/).first()).toBeVisible();
  await shot(page, 'notifications', isMobile);
  await expectNoHorizontalScroll(page);
  await expectControlsToFit(page);
  // Each entry keeps the time it was about: the new booking is not shown at the moved time.
  const created = page.getByRole('button', { name: /^תור חדש/ });
  const moved = page.getByRole('button', { name: /^תור הוזז/ });
  await expect(moved).toContainText('11:00');
  expect(await created.textContent()).not.toEqual(
    (await moved.textContent())?.replace('תור הוזז', 'תור חדש'),
  );
});
