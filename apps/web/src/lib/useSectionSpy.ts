import { useEffect, useState } from 'react';

/**
 * The id of the section the reader is in: the last of `ids` whose top has passed 40% of the
 * screen height. Null above the first one. Used to light the right tab in the phone tab bar.
 */
export function useSectionSpy(ids: string[], enabled = true): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  const key = ids.join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for ids
  useEffect(() => {
    if (!enabled) {
      setCurrent(null);
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const line = window.innerHeight * 0.4;
      let found: string | null = null;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) found = id;
      }
      // At the very bottom, the last section counts even if it is short.
      const bottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (bottom) {
        const last = [...ids].reverse().find((id) => document.getElementById(id));
        if (last) found = last;
      }
      setCurrent(found);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [key, enabled]);
  return current;
}
