import { gzipSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Load speed on a mid-range phone: a CPU four times slower than this machine (as Lighthouse's mobile
 * run uses) and a 150 ms round trip on every request, on a first visit with an empty cache. Bandwidth
 * is not limited, because the local preview server sends files uncompressed while Cloudflare compresses
 * them; the download size is checked separately, compressed, against its own budget.
 * Budgets are Google's Core Web Vitals: layout shift (CLS) "good" is at most 0.1; largest paint (LCP)
 * "good" is 2.5 s and "poor" starts after 4 s, so 4 s is the bar. Values are printed in the log.
 */
const LCP_BUDGET_MS = 4000;
const CLS_BUDGET = 0.1;
/** Compressed JavaScript a customer downloads to open a business page (owner screens load separately). */
const JS_BUDGET_KB = 260;

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

async function vitals(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ lcp: number; cls: number; scripts: string[] }>((resolve) => {
        let lcp = 0;
        let cls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) lcp = Math.max(lcp, e.startTime);
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          })[])
            if (!e.hadRecentInput) cls += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
        // Give late shifts (fonts, images, data) time to land before reading.
        setTimeout(() => {
          const scripts = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
            .map((r) => r.name)
            .filter((n) => new URL(n).pathname.endsWith('.js'));
          for (const s of document.querySelectorAll<HTMLScriptElement>('script[src]')) scripts.push(s.src);
          resolve({
            lcp: Math.round(lcp),
            cls: Math.round(cls * 1000) / 1000,
            scripts: [...new Set(scripts)],
          });
        }, 2500);
      }),
  );
}

test.describe('load speed on a phone', () => {
  test.skip(
    ({ isMobile, browserName }) => !isMobile || browserName !== 'chromium',
    'phone project, Chromium only',
  );
  test.describe.configure({ mode: 'serial' });

  for (const path of ['/', '/b/demo-mila', '/search']) {
    test(`${path}: largest paint, layout shift and script size stay within budget`, async ({
      page,
      request,
    }) => {
      test.setTimeout(60_000);
      await throttle(page);
      await page.goto(path, { waitUntil: 'load' });
      await page.locator('h1').first().waitFor();
      const v = await vitals(page);
      let gz = 0;
      for (const src of v.scripts) gz += gzipSync(await (await request.get(src)).body()).length;
      const jsKb = Math.round(gz / 1024);
      console.log(`perf ${path}: LCP ${v.lcp} ms, CLS ${v.cls}, JS ${jsKb} KB compressed`);
      test.info().annotations.push({
        type: 'perf',
        description: `${path} LCP ${v.lcp} ms CLS ${v.cls} JS ${jsKb} KB`,
      });
      expect(v.cls, `${path} layout shift`).toBeLessThanOrEqual(CLS_BUDGET);
      expect(v.lcp, `${path} largest paint was recorded`).toBeGreaterThan(0);
      expect(v.lcp, `${path} largest paint`).toBeLessThanOrEqual(LCP_BUDGET_MS);
      expect(jsKb, `${path} script download`).toBeLessThanOrEqual(JS_BUDGET_KB);
    });
  }

  test('the owner screens are not downloaded by customers', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(new URL(r.url()).pathname);
    });
    await page.goto('/b/demo-mila');
    await page.locator('h1').first().waitFor();
    await page.waitForLoadState('networkidle');
    expect(scripts.some((s) => s.includes('ownerChunk'))).toBe(false);
  });
});
