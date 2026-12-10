import { createOwner, expect, expectNoHorizontalScroll, test } from './fixtures';

const WIDTHS = [320, 375, 390, 768, 1024, 1440, 1920];

test.describe('every width from 320 to 1920', () => {
  test.skip(({ isMobile }) => !!isMobile, 'viewport is set explicitly; one project is enough');

  for (const path of ['/', '/b/demo-mila']) {
    test(`${path} has no horizontal scroll`, async ({ page }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await page.locator('h1').first().waitFor();
        await expectNoHorizontalScroll(page);
        // The booking action is always reachable.
        if (path !== '/')
          await expect(
            page.locator('[data-demo=open-booking]:visible, [data-demo=inline-next]:visible').first(),
          ).toBeVisible();
      }
    });
  }

  test('owner screens have no horizontal scroll', async ({ page }) => {
    await createOwner(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/app/page', '/app/integrations', '/app/settings']) {
        await page.goto(path);
        await page.locator('h1').first().waitFor();
        await expectNoHorizontalScroll(page);
      }
    }
  });
});
