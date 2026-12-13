import { createOwner, expect, test } from './fixtures';

test('active controls show a hand across booking and owner screens', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'mouse pointer on desktop');
  const { slug } = await createOwner(page);
  for (const path of ['/', '/my', '/app', '/app/settings', `/b/${slug}`]) {
    await page.goto(path);
    await expect(page.locator('h1:visible').first()).toBeVisible();
    // The signed-in header replaces the login/register links after the session resolves.
    if (path === '/')
      await expect(page.locator('header[data-site-header] a[href="/app"]:visible')).toBeVisible();
    const actions = page.locator(
      ':is(a[href],button,select,summary,[role="tab"],[role="switch"],input[type="checkbox"],input[type="radio"]):visible:not(:disabled,[aria-disabled="true"])',
    );
    await expect(actions.first()).toBeVisible();
    const bad = await actions.evaluateAll((nodes) =>
      nodes
        .filter(
          (node) =>
            getComputedStyle(node).pointerEvents !== 'none' && getComputedStyle(node).cursor !== 'pointer',
        )
        .map((node) => node.outerHTML.slice(0, 110)),
    );
    expect(bad, path).toEqual([]);
    if (path === '/my') {
      const trigger = page.getByRole('button', { name: 'מציאת תור' });
      await trigger.hover();
      await expect(trigger).toHaveCSS('cursor', 'pointer');
      await expect(page.locator('input[type="tel"]').first()).not.toHaveCSS('cursor', 'pointer');
    }
  }
});
