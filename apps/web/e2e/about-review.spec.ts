import { expect, type Page, test } from '@playwright/test';
import { createStudio } from './fixtures';

/**
 * Pictures of the "About the business" section in several states, for design review
 * (set ABOUT_SHOTS=<dir>). Skipped in normal test runs. Local test data only: the public
 * business response is edited in the browser to show each state.
 */
const OUT = process.env.ABOUT_SHOTS;
test.skip(!OUT, 'set ABOUT_SHOTS=<dir>');

const LONG =
  'הסטודיו נפתח בשנת 2018 מתוך אהבה לציפורניים מדויקות ובריאות. אנחנו עובדות רק עם חומרים איכותיים, מקפידות על סטריליזציה מלאה בין לקוחה ללקוחה, ומתאימות כל טיפול לציפורן הטבעית שלך.\n\nאצלנו תמצאי לק ג׳ל, מבנה אנטומי, מניקור רוסי ועיצובים בהתאמה אישית. כל טיפול מתחיל בשיחה קצרה כדי להבין מה מתאים לך, ונגמר רק כשאת מרוצה מהתוצאה.\n\nהסטודיו נגיש, יש חניה ברחוב ובחניון הסמוך, ואפשר להגיע גם עם עגלה. מחכות לך!';

type Business = Record<string, unknown> & {
  gallery: unknown[];
  cover: unknown;
  theme: Record<string, unknown>;
};
type Variant = { name: string; edit: (b: Business) => void };

const VARIANTS: Variant[] = [
  { name: 'a-short-many-photos', edit: () => {} },
  {
    name: 'b-no-text-one-photo',
    edit: (b) => {
      b.description = '';
      b.gallery = b.gallery.slice(0, 1);
      b.cover = null;
    },
  },
  {
    name: 'c-long-no-photos',
    edit: (b) => {
      b.description = LONG;
      b.gallery = [];
      b.cover = null;
    },
  },
  {
    name: 'd-dark-theme-no-text',
    edit: (b) => {
      b.description = '';
      b.theme = { ...b.theme, accent: '#1f2937' };
    },
  },
];

/** The public business itself, not its time slots or other parts. */
const BUSINESS_JSON = /\/api\/v1\/public\/businesses\/[^/?]+(\?.*)?$/;

function about(page: Page) {
  return page
    .getByRole('heading', { name: 'על העסק', exact: true })
    .locator(
      'xpath=ancestor::*[contains(@class,"business-story") or contains(concat(" ",normalize-space(@class)," ")," biz-about ")][1]',
    );
}

test('about section for design review', async ({ page, isMobile }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { slug } = await createStudio(page);
  await page.context().clearCookies();
  for (const v of VARIANTS) {
    await page.unroute(BUSINESS_JSON);
    await page.route(BUSINESS_JSON, async (route) => {
      const res = await route.fetch();
      const text = await res.text();
      let json: { business?: Business };
      try {
        json = JSON.parse(text);
      } catch {
        await route.fulfill({ response: res, body: text });
        return;
      }
      if (json.business) v.edit(json.business);
      await route.fulfill({ response: res, json });
    });
    await page.goto(`/b/${slug}`);
    await page.locator('h1').first().waitFor();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    const section = about(page);
    await expect(section).toBeVisible();
    await section.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(400);
    const tag = isMobile ? 'm' : 'd';
    await section.screenshot({ path: `${OUT}/${tag}-${v.name}.png` });
    if (isMobile) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/${tag}-${v.name}-screen.png` });
    }
    // A long text opens with "read more".
    const more = section.getByRole('button', { name: /קראו עוד/ });
    if (await more.count()) {
      await more.click();
      await page.waitForTimeout(300);
      await section.screenshot({ path: `${OUT}/${tag}-${v.name}-open.png` });
    }
  }
});
