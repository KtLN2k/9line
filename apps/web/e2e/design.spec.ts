import { createStudio, expect, ORIGIN, test } from './fixtures';

test.describe('page editor: colours, fonts, photos, draft and publish', () => {
  test('changes show live in the preview, a draft stays private, publishing updates the page', async ({
    page,
  }) => {
    test.slow();
    const { slug } = await createStudio(page);
    await page.goto('/app/page');
    await expect(page.getByRole('heading', { name: 'עיצוב העמוד' })).toBeVisible();
    const preview = page.getByRole('figure', { name: 'תצוגה מקדימה בטלפון' });
    await expect(preview.getByText('MILA סטודיו לציפורניים').first()).toBeVisible();

    // Colour: a palette swatch changes the preview's accent, and the contrast check reports it.
    await page.getByRole('tab', { name: 'צבע' }).click();
    const pick = (name: string | RegExp) =>
      page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name }) })
        .click();
    await pick('ירוק בקבוק');
    await expect(page.getByText(/טקסט על כפתור: 7\.5:1/)).toBeVisible();
    const accentOf = (el: ReturnType<typeof page.locator>) =>
      el.evaluate((n) => getComputedStyle(n).getPropertyValue('--color-accent').trim());
    await expect.poll(() => accentOf(preview.locator('[data-business-page]'))).toBe('#1f5f4a');
    // A light colour is darkened for icons automatically.
    await page.getByLabel('קוד צבע').fill('#d8a31a');
    await expect(page.getByText(/בגוון כהה יותר/)).toBeVisible();
    await page.getByLabel('קוד צבע').fill('#1f5f4a');
    await page.getByRole('button', { name: 'הוספת גרדיאנט' }).click();
    await page.getByLabel('צבע שני לגרדיאנט').selectOption('#d48a9a');
    await expect(preview.locator('.business-profile')).toHaveCSS('background-image', /linear-gradient/);

    // Font.
    await page.getByRole('tab', { name: 'גופן' }).click();
    await pick(/Rubik/);
    await expect
      .poll(() => preview.locator('[data-business-page]').evaluate((n) => getComputedStyle(n).fontFamily))
      .toContain('Rubik');

    // Photos: hide one, the server-side limit is visible.
    await page.getByRole('tab', { name: 'תמונות' }).click();
    await expect(page.getByText('5/5 מוצגות')).toBeVisible();
    await page.getByRole('button', { name: /^הסתרה מהעמוד: בקבוקי לק/ }).click();
    await expect(page.getByText('4/5 מוצגות')).toBeVisible();

    // Save a draft: the public page is unchanged.
    await page.getByRole('button', { name: 'שמירת טיוטה' }).click();
    await expect(page.getByText('טיוטה שמורה, עדיין לא פורסמה')).toBeVisible();
    const pub = await page.context().newPage();
    await pub.goto(`/b/${slug}`);
    await expect(pub.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await accentOf(pub.locator('[data-business-page]'))).toBe('#4c51e6');
    await expect(pub.locator('.business-profile')).toHaveCSS('background-image', 'none');

    // Publish.
    await page.getByRole('button', { name: 'פרסום השינויים' }).click();
    await expect(page.getByText('העמוד מעודכן: כל השינויים פורסמו')).toBeVisible();
    await pub.reload();
    await expect.poll(() => accentOf(pub.locator('[data-business-page]'))).toBe('#1f5f4a');
    await expect(pub.locator('.business-profile')).toHaveCSS('background-image', /linear-gradient/);
    await expect(pub.getByRole('img', { name: 'בקבוקי לק בגוונים חמים' })).toHaveCount(0);
    await pub.close();
  });

  test('an uploaded transparent wordmark is kept wide and the owner can switch it to a circle', async ({
    page,
  }) => {
    const { slug, businessId } = await createStudio(page);
    await page.goto('/app/page');
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 180;
      canvas.height = 60;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is unavailable');
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('STUDIO', 12, 38);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const uploaded = await page.request.post(
      `/api/v1/biz/${businessId}/media?kind=logo&alt=studio&w=180&h=60`,
      {
        headers: { origin: ORIGIN, 'content-type': 'image/png' },
        data: Buffer.from(image ?? '', 'base64'),
      },
    );
    expect(uploaded.ok()).toBeTruthy();
    const { id } = await uploaded.json();
    const nativeImage = await page.request.get(`/api/v1/media/${id}`, {
      headers: { origin: 'capacitor://localhost' },
    });
    expect(nativeImage.headers()['access-control-allow-origin']).toBe('capacitor://localhost');
    expect(nativeImage.headers().vary).toContain('Origin');
    const published = await page.context().newPage();
    await published.goto(`/b/${slug}`);
    await expect(published.locator('.business-profile .biz-avatar')).toHaveClass(/biz-avatar-wide/);

    await page.reload();
    await page.getByRole('tab', { name: 'לוגו' }).click();
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /תמונת פרופיל או לוגו עגול/ }) })
      .click();
    await page.getByRole('button', { name: 'פרסום השינויים' }).click();
    await expect(page.getByText('העמוד מעודכן: כל השינויים פורסמו')).toBeVisible();
    await published.reload();
    const profile = published.locator('.business-profile .biz-avatar');
    await expect(profile.locator('img')).toHaveCSS('object-fit', 'cover');
    await expect(profile).not.toHaveClass(/biz-avatar-wide/);
    const preview = page.getByRole('figure', { name: 'תצוגה מקדימה בטלפון' });
    const previewImage = preview.locator('.biz-avatar img');
    await expect
      .poll(() => previewImage.evaluate((node) => (node as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /התאמה אוטומטית/ }) })
      .click();
    await expect(preview.locator('.biz-avatar')).toHaveClass(/biz-avatar-wide/);
    await published.close();
  });

  test('replacing a shown photo at the limit keeps unsaved edits, then saves, publishes and reloads', async ({
    page,
  }) => {
    test.slow();
    const { slug } = await createStudio(page);
    await page.goto('/app/page');
    const preview = page.getByRole('figure', { name: 'תצוגה מקדימה בטלפון' });
    await expect(preview.getByText('MILA סטודיו לציפורניים').first()).toBeVisible();
    // An unsaved colour change first: it must survive the photo swap.
    await page.getByRole('tab', { name: 'צבע' }).click();
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: 'ירוק בקבוק' }) })
      .click();

    await page.getByRole('tab', { name: 'תמונות' }).click();
    await expect(page.getByText('5/5 מוצגות')).toBeVisible();
    // Move the second photo up, so the order is unsaved too.
    await page.getByRole('button', { name: 'הקדמה: בקבוקי לק בגוונים חמים' }).click();
    await expect(page.getByText('מוצגת · מקום 1').locator('..')).toContainText('בקבוקי לק');

    // Replace it: all five slots are taken, which must not block a replacement.
    await page.getByLabel('החלפת התמונה: בקבוקי לק בגוונים חמים').setInputFiles('e2e/assets/studio.webp');
    const crop = page.getByRole('dialog', { name: 'חיתוך תמונה לגלריה' });
    await expect(crop).toBeVisible();
    await crop.getByRole('button', { name: 'שמירת התמונה' }).click();
    await expect(crop).toBeHidden();
    await expect(page.getByText('התמונה נשמרה')).toBeVisible();
    // Same place, still shown, five of five.
    await expect(page.getByText('5/5 מוצגות')).toBeVisible();
    await expect(page.getByText('מוצגת · מקום 1').locator('..')).toContainText('בקבוקי לק');
    const accentOf = (el: ReturnType<typeof page.locator>) =>
      el.evaluate((n) => getComputedStyle(n).getPropertyValue('--color-accent').trim());
    expect(await accentOf(preview.locator('[data-business-page]'))).toBe('#1f5f4a');

    await page.getByRole('button', { name: 'שמירת טיוטה' }).click();
    await expect(page.getByText('טיוטה שמורה, עדיין לא פורסמה')).toBeVisible();
    await page.getByRole('button', { name: 'פרסום השינויים' }).click();
    await expect(page.getByText('העמוד מעודכן: כל השינויים פורסמו')).toBeVisible();

    await page.reload();
    await page.getByRole('tab', { name: 'תמונות' }).click();
    await expect(page.getByText('5/5 מוצגות')).toBeVisible();
    await expect(page.getByText('מוצגת · מקום 1').locator('..')).toContainText('בקבוקי לק');

    const pub = await page.context().newPage();
    await pub.goto(`/b/${slug}`);
    await expect.poll(() => accentOf(pub.locator('[data-business-page]'))).toBe('#1f5f4a');
    await expect(pub.getByRole('img', { name: 'בקבוקי לק בגוונים חמים' }).first()).toBeVisible();
    await pub.close();
  });

  test('the editor preview never books', async ({ page }) => {
    const { businessId } = await createStudio(page);
    const posts: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/bookings')) posts.push(r.url());
    });
    await page.goto('/app/page');
    const preview = page.getByRole('figure', { name: 'תצוגה מקדימה בטלפון' });
    await preview.getByRole('button', { name: 'בחירת מועד' }).click();
    const sheet = preview.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await sheet.locator('[data-demo=slot]').first().click();
    await sheet.locator('[data-demo=time-next]').click();
    await preview.getByLabel('שם מלא').fill('בדיקה');
    await preview.getByLabel('טלפון נייד').fill('050-0000000');
    await preview.getByRole('checkbox').check();
    await preview.getByRole('button', { name: 'המשך', exact: true }).click();
    await preview.getByRole('button', { name: 'אישור וקביעת התור' }).click();
    await expect(preview.getByText('זו הדגמה: לא נקבע תור')).toBeVisible();
    expect(posts).toEqual([]);
    // And the business has no booking.
    const list = await page.request.get(`/api/v1/biz/${businessId}/bookings?scope=all`);
    expect(list.ok()).toBeTruthy();
    expect(JSON.stringify(await list.json())).not.toContain('בדיקה');
  });
});
