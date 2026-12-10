import type { FontKey } from '@9line/shared';
import { useEffect } from 'react';

/**
 * Business-page fonts are loaded only when a page uses them (Heebo, the 9line font, is always
 * bundled). Each loader pulls the weights the page uses; fonts without a weight fall back to the
 * nearest one the browser has.
 */
const loaders: Record<Exclude<FontKey, 'heebo'>, () => Promise<unknown>> = {
  rubik: () =>
    Promise.all([
      import('@fontsource/rubik/400.css'),
      import('@fontsource/rubik/500.css'),
      import('@fontsource/rubik/700.css'),
      import('@fontsource/rubik/800.css'),
      import('@fontsource/rubik/900.css'),
    ]),
  assistant: () =>
    Promise.all([
      import('@fontsource/assistant/400.css'),
      import('@fontsource/assistant/500.css'),
      import('@fontsource/assistant/700.css'),
      import('@fontsource/assistant/800.css'),
    ]),
  'noto-sans-hebrew': () =>
    Promise.all([
      import('@fontsource/noto-sans-hebrew/400.css'),
      import('@fontsource/noto-sans-hebrew/500.css'),
      import('@fontsource/noto-sans-hebrew/700.css'),
      import('@fontsource/noto-sans-hebrew/800.css'),
      import('@fontsource/noto-sans-hebrew/900.css'),
    ]),
  alef: () => Promise.all([import('@fontsource/alef/400.css'), import('@fontsource/alef/700.css')]),
  'frank-ruhl-libre': () =>
    Promise.all([
      import('@fontsource/frank-ruhl-libre/400.css'),
      import('@fontsource/frank-ruhl-libre/500.css'),
      import('@fontsource/frank-ruhl-libre/700.css'),
      import('@fontsource/frank-ruhl-libre/800.css'),
      import('@fontsource/frank-ruhl-libre/900.css'),
    ]),
};

const loaded = new Map<FontKey, Promise<unknown>>();

export function loadFont(key: FontKey | null | undefined): Promise<unknown> {
  if (!key || key === 'heebo') return Promise.resolve();
  let p = loaded.get(key);
  if (!p) {
    p = loaders[key]().catch(() => loaded.delete(key));
    loaded.set(key, p);
  }
  return p;
}

export function useFont(key: FontKey | null | undefined) {
  useEffect(() => {
    void loadFont(key);
  }, [key]);
}
