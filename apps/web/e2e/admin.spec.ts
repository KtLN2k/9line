import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { createOwner, expect, expectNoHorizontalScroll, test } from './fixtures';

/** Super admins are granted in the database only; there is no default admin account. */
function grantSuperAdmin(email: string) {
  execFileSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--command',
      `UPDATE users SET is_super_admin = 1 WHERE email = '${email}'`,
    ],
    { stdio: 'ignore' },
  );
}

test('platform admin: owners are kept out; the admin sees metrics, health and filtered businesses', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { email, businessId } = await createOwner(page);
  // A business owner is sent back to their own dashboard, and the API refuses them too.
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/app$/);
  expect((await page.context().request.get('/api/v1/admin/stats')).status()).toBe(403);

  grantSuperAdmin(email);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'תורים', exact: true })).toBeVisible();
  await expect(page.getByText('עמודים שפורסמו')).toBeVisible();
  await expect(page.getByText('דורש תשומת לב')).toBeVisible();
  if (process.env.ADMIN_SHOTS)
    await page.screenshot({
      path: `${process.env.ADMIN_SHOTS}/admin-overview-${page.viewportSize()?.width}.png`,
      fullPage: true,
    });
  await expectNoHorizontalScroll(page);
  const axe = async () =>
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(await axe()).toEqual([]);

  await page.getByRole('button', { name: 'תקינות מערכת' }).click();
  await expect(page.getByRole('heading', { name: 'שירותים חיצוניים' })).toBeVisible();
  await expect(page.getByText('שליחת אימייל (Resend)')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'משימות מתוזמנות' })).toBeVisible();
  if (process.env.ADMIN_SHOTS)
    await page.screenshot({
      path: `${process.env.ADMIN_SHOTS}/admin-health-${page.viewportSize()?.width}.png`,
      fullPage: true,
    });
  expect(await axe()).toEqual([]);

  await page.getByRole('button', { name: 'עסקים', exact: true }).click();
  await page.getByRole('button', { name: 'ללא תורים (30 יום)' }).click();
  await expect(page.getByRole('button', { name: 'ללא תורים (30 יום)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const row = page
    .getByRole('row')
    .filter({ hasText: /עסק בדיקה/ })
    .first();
  await expect(row).toBeVisible();
  expect(await axe()).toEqual([]);
  expect(businessId).toBeTruthy();
});
