import { expect, test } from '@playwright/test';
import { createOwner, createStudio } from './fixtures';

/**
 * Pictures of the WhatsApp button on the business page and of the field in the owner's
 * settings, for design review (set WHATSAPP_SHOTS=<dir>). Skipped in normal test runs.
 * Written so it also runs on main, for "before" pictures.
 */
const OUT = process.env.WHATSAPP_SHOTS;
test.skip(!OUT, 'set WHATSAPP_SHOTS=<dir>');

test('whatsapp for design review', async ({ page, isMobile }) => {
  test.slow();
  const d = isMobile ? 'm' : 'd';
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { slug } = await createStudio(page);
  await page.context().clearCookies();
  await page.goto(`/b/${slug}`);
  const actions = page.locator('.biz-actions');
  await expect(actions).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}/${d}-page-top.png` });
  await actions.screenshot({ path: `${OUT}/${d}-quick-actions.png`, scale: 'device' });
  const info = page.getByRole('region', { name: 'פרטי העסק' });
  await info.scrollIntoViewIfNeeded();
  await info.screenshot({ path: `${OUT}/${d}-contact.png` });

  await createOwner(page);
  await page.goto('/app/settings');
  const whatsapp = page.getByRole('textbox', { name: /^וואטסאפ/ });
  await page.getByRole('textbox', { name: /^טלפון העסק/ }).fill('052-1234567');
  await whatsapp.scrollIntoViewIfNeeded();
  await whatsapp
    .locator('xpath=ancestor::div[contains(concat(" ",normalize-space(@class)," ")," grid ")][1]')
    .screenshot({ path: `${OUT}/${d}-settings.png` });
});
