import { whatsappGreeting } from '@9line/shared';
import { createOwner, createStudio, expect, test } from './fixtures';

const BUTTON = 'שליחת הודעה בוואטסאפ';
/** The round quick-action button: its name starts with the word shown under it. */
const QUICK = 'וואטסאפ: שליחת הודעה ל';

/** The message a wa.me link opens the chat with, or null when it has none. */
function typedMessage(href: string | null): string | null {
  return href ? new URL(href).searchParams.get('text') : null;
}

test.describe('WhatsApp on the business page', () => {
  test('a business with a WhatsApp number gets a button that opens a chat with a greeting', async ({
    page,
  }) => {
    const { slug } = await createStudio(page);
    await page.context().clearCookies();
    await page.goto(`/b/${slug}`);
    const name = 'MILA סטודיו לציפורניים';
    const quick = page.getByRole('link', { name: `${QUICK}${name}` });
    await expect(quick).toBeVisible();
    const href = await quick.getAttribute('href');
    expect(href).toMatch(/^https:\/\/wa\.me\/972507635290\?text=/);
    expect(typedMessage(href)).toBe(whatsappGreeting(name));
    await expect(quick).toHaveAttribute('target', '_blank');
    // The contact details list the same chat.
    const row = page
      .getByRole('region', { name: 'פרטי העסק' })
      .getByRole('link', { name: BUTTON, exact: true });
    await expect(row).toHaveAttribute('href', href ?? '');
  });

  test('a business without a number shows no WhatsApp button', async ({ page }) => {
    const { slug } = await createOwner(page);
    await page.context().clearCookies();
    await page.goto(`/b/${slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href^="https://wa.me/9"]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: new RegExp(BUTTON) })).toHaveCount(0);
    await expect(page.getByRole('link', { name: new RegExp(`^${QUICK}`) })).toHaveCount(0);
  });

  test('the owner turns it on in the page editor, with the phone number in one tap', async ({ page }) => {
    const { slug } = await createOwner(page);
    await page.goto('/app/page');
    const phone = page.getByRole('textbox', { name: /^טלפון העסק/ });
    const whatsapp = page.getByRole('textbox', { name: /^וואטסאפ/ });
    await expect(whatsapp).toHaveAccessibleDescription(/יופיע בעמוד העסק כפתור וואטסאפ/);
    const same = page.getByRole('button', { name: 'אותו מספר כמו הטלפון' });
    await expect(same).toHaveCount(0);
    await phone.fill('052-123 4567');
    await same.click();
    await expect(whatsapp).toHaveValue('052-123 4567');
    await expect(same).toHaveCount(0);
    await whatsapp
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'שמירה', exact: true })
      .click();
    await expect(page.getByText('נשמר', { exact: true }).first()).toBeVisible();

    await page.goto(`/b/${slug}`);
    const quick = page.getByRole('link', { name: new RegExp(`^${QUICK}`) });
    await expect(quick).toHaveAttribute('href', /^https:\/\/wa\.me\/972521234567\?text=/);
  });

  test('a number that is not Israeli is refused in the page editor', async ({ page }) => {
    await createOwner(page);
    await page.goto('/app/page');
    const whatsapp = page.getByRole('textbox', { name: /^וואטסאפ/ });
    await whatsapp.fill('12345');
    await whatsapp
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'שמירה', exact: true })
      .click();
    await expect(whatsapp).toHaveAttribute('aria-invalid', 'true');
  });
});
