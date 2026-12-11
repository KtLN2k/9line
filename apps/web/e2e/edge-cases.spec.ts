import type { Page } from '@playwright/test';
import { createOwner, expect, expectNoHorizontalScroll, ORIGIN, test } from './fixtures';

const SHOTS = process.env.JOURNEY_SHOTS;
const LONG_NAME = 'המספרה המשפחתית של אבי ובניו לתספורות גברים, ילדים ועיצוב זקן בשכונה';

/** Draws a test image of the given size in the page and uploads it as WebP. */
async function upload(page: Page, businessId: string, kind: string, w: number, h: number, extra = {}) {
  if (!page.url().startsWith(ORIGIN)) await page.goto('/privacy');
  const id = await page.evaluate(
    async ({ businessId, kind, w, h, extra }) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#3a3a3a');
      g.addColorStop(1, '#c9b8a6');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(Math.min(w, h) / 4)}px sans-serif`;
      ctx.fillText(`${w}×${h}`, w * 0.1, h * 0.6);
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b as Blob), 'image/webp', 0.8));
      const qs = new URLSearchParams({
        kind,
        alt: `${kind} ${w}×${h}`,
        w: String(w),
        h: String(h),
        ...extra,
      });
      const res = await fetch(`/api/v1/biz/${businessId}/media?${qs}`, {
        method: 'POST',
        body: blob,
        headers: { 'content-type': 'image/webp' },
      });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      return ((await res.json()) as { id: string }).id;
    },
    { businessId, kind, w, h, extra },
  );
  return id;
}

async function rename(page: Page, businessId: string, name: string) {
  const r = await page.context().request.patch(`/api/v1/biz/${businessId}/details`, {
    headers: { origin: ORIGIN },
    data: { name, category: 'barber', city: 'באר שבע', address: 'שדרות רגר 123, קומה 2' },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
}

async function checkPage(page: Page, slug: string, name: string, tag: string) {
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/b/${slug}`);
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toContainText(name.slice(0, 20));
    await expectNoHorizontalScroll(page);
    // The name wraps instead of being cut off.
    const clipped = await h1.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clipped, `h1 clipped at ${width}`).toBe(false);
    // Every image stays inside the page (a swipeable gallery clips its own).
    const outside = await page.evaluate(
      () =>
        [...document.querySelectorAll('img')].filter((img) => {
          const r = img.getBoundingClientRect();
          if (r.width === 0 || (r.left >= -1 && r.right <= window.innerWidth + 1)) return false;
          for (let el = img.parentElement; el; el = el.parentElement) {
            // Clipped by a scroller (which may bleed to the screen edge by design; the page-level
            // no-sideways-scroll check covers the scroller itself).
            if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(el).overflowX)) return false;
          }
          return true;
        }).length,
    );
    expect(outside, `images outside at ${width}`).toBe(0);
    // No photo (as clipped by its frame) covers a heading: a photo's own shape never stretches
    // the mosaic over the name, the services or the booking card.
    const covered = await page.evaluate(() => {
      const visible = (img: Element) => {
        let r = img.getBoundingClientRect();
        let [l, t, rr, b] = [r.left, r.top, r.right, r.bottom];
        for (let el = img.parentElement; el; el = el.parentElement) {
          if (getComputedStyle(el).overflow === 'visible') continue;
          r = el.getBoundingClientRect();
          [l, t, rr, b] = [
            Math.max(l, r.left),
            Math.max(t, r.top),
            Math.min(rr, r.right),
            Math.min(b, r.bottom),
          ];
        }
        return { l, t, r: rr, b };
      };
      const heads = [...document.querySelectorAll('h1, h2, h3')].map(
        (h) => [h, h.getBoundingClientRect()] as const,
      );
      const hits: string[] = [];
      for (const img of document.querySelectorAll('main img')) {
        const v = visible(img);
        if (v.r - v.l < 2 || v.b - v.t < 2) continue;
        for (const [h, r] of heads) {
          if (r.width === 0 || img.closest('header')?.contains(h)) continue;
          if (v.l < r.right - 1 && v.r > r.left + 1 && v.t < r.bottom - 1 && v.b > r.top + 1)
            hits.push(`${(img as HTMLImageElement).alt} over ${h.textContent?.slice(0, 20)}`);
        }
      }
      return hits;
    });
    expect(covered, `photos over headings at ${width}`).toEqual([]);
    // The booking button is reachable.
    await expect(
      page.getByRole('button', { name: /בחירת מועד|המשך לפרטים|קביעת תור/ }).first(),
    ).toBeVisible();
    // At the end of the page nothing of the footer stays under the fixed booking bar.
    const hiddenUnderBar = await page.evaluate(async () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise((r) => setTimeout(r, 100));
      // The tablet booking bar, or on phones the floating tab bar and its raised centre button.
      const tops = ['[data-booking-bar]', '.bottom-nav-bar', '.bottom-nav-add']
        .map((s) => document.querySelector(s)?.getBoundingClientRect())
        .filter((r) => r && r.height > 0)
        .map((r) => (r as DOMRect).top);
      const top = Math.min(Infinity, ...tops);
      return [...document.querySelectorAll('footer a, footer p, footer img')]
        .filter((e) => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().bottom > top + 1)
        .map((e) => e.textContent?.trim().slice(0, 20) || e.tagName);
    });
    expect(hiddenUnderBar, `footer under the booking bar at ${width}`).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/edge-${tag}-${width}.png`, fullPage: true });
  }
}

test.describe('public page holds up to what owners upload', () => {
  test.skip(({ isMobile }) => !!isMobile, 'widths are set explicitly; desktop project runs it');

  test('a very long name, a wide logo, a wide cover and photos of every shape', async ({ page }) => {
    test.slow();
    const { businessId, slug } = await createOwner(page);
    await rename(page, businessId, LONG_NAME);
    await upload(page, businessId, 'logo', 1600, 280);
    await upload(page, businessId, 'cover', 2400, 500);
    await upload(page, businessId, 'gallery', 600, 1000);
    await upload(page, businessId, 'gallery', 900, 900);
    await upload(page, businessId, 'gallery', 1800, 500);
    await upload(page, businessId, 'gallery', 700, 1200);
    await checkPage(page, slug, LONG_NAME, 'wide');
  });

  test('a tall logo shown round', async ({ page }) => {
    const { businessId, slug } = await createOwner(page);
    await upload(page, businessId, 'logo', 300, 900);
    const r = await page.context().request.post(`/api/v1/biz/${businessId}/page-design/publish`, {
      headers: { origin: ORIGIN },
      data: { theme: { accent: '#d8a31a', font: 'frank-ruhl-libre', logoStyle: 'round' }, gallery: [] },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
    await checkPage(page, slug, 'עסק בדיקה', 'round');
  });

  test('no photos and no logo: the name carries the page', async ({ page }) => {
    const { businessId, slug } = await createOwner(page);
    await rename(page, businessId, LONG_NAME);
    await checkPage(page, slug, LONG_NAME, 'bare');
  });
});
