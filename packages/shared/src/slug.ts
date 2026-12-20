/** Public business address: 9line.example/b/<slug>. Latin a-z, 0-9 and single dashes. */

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;

/** Words that collide with routes, roles, or could be used for impersonation. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'api',
  'app',
  'apps',
  'assets',
  'auth',
  'b',
  'book',
  'booking',
  'bookings',
  'calendar',
  'contact',
  'customers',
  'dashboard',
  'demo-admin',
  'demo-mila',
  'demo-idan-tal',
  'docs',
  'help',
  'login',
  'logout',
  'manifest',
  'nine-line',
  'nineline',
  '9line',
  'onboarding',
  'page',
  'privacy',
  'register',
  'root',
  'services',
  'settings',
  'signin',
  'signup',
  'static',
  'status',
  'support',
  'system',
  'team',
  'terms',
  'accessibility',
  'www',
  'mail',
  'null',
  'undefined',
  'official',
  'security',
  'billing',
]);

export type SlugError = 'empty' | 'too_short' | 'too_long' | 'invalid_chars' | 'reserved';
export type SlugResult = { ok: true; slug: string } | { ok: false; error: SlugError; normalized: string };

/** Lowercase, spaces/underscores/dots → dash, drop other punctuation, collapse dashes, trim dashes. */
export function normalizeSlug(input: string): string {
  return input
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s_.]+/g, '-')
    .replace(/[^a-z0-9֐-׿-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function validateSlug(input: string): SlugResult {
  const normalized = normalizeSlug(input);
  if (normalized.length === 0) return { ok: false, error: 'empty', normalized };
  // Hebrew letters are kept by normalizeSlug only so we can explain the problem instead of silently dropping them.
  if (!/^[a-z0-9-]+$/.test(normalized)) return { ok: false, error: 'invalid_chars', normalized };
  if (normalized.length < SLUG_MIN) return { ok: false, error: 'too_short', normalized };
  if (normalized.length > SLUG_MAX) return { ok: false, error: 'too_long', normalized };
  if (RESERVED_SLUGS.has(normalized)) return { ok: false, error: 'reserved', normalized };
  return { ok: true, slug: normalized };
}

const HEBREW: Record<string, string> = {
  ב: 'b',
  ג: 'g',
  ד: 'd',
  ז: 'z',
  ח: 'ch',
  ט: 't',
  כ: 'k',
  ך: 'ch',
  ל: 'l',
  מ: 'm',
  ם: 'm',
  נ: 'n',
  ן: 'n',
  ס: 's',
  פ: 'p',
  ף: 'f',
  צ: 'tz',
  ץ: 'tz',
  ק: 'k',
  ר: 'r',
  ש: 'sh',
  ת: 't',
};

/** Rough, readable Latin spelling of a Hebrew word ("סטודיו נועה" → "stodio-noa"). */
function transliterate(word: string): string {
  const chars = [...word];
  let out = '';
  chars.forEach((ch, i) => {
    const first = i === 0;
    const last = i === chars.length - 1;
    const next = chars[i + 1];
    const prev = chars[i - 1];
    if (ch === 'ו') {
      if (prev === 'ו') return;
      out += (first || next === 'ו') && prev !== 'א' ? 'v' : 'o';
    } else if (ch === 'י') {
      if (prev === 'י') return;
      out += (first || next === 'י') && prev !== 'א' ? 'y' : 'i';
    } else if (ch === 'ה') out += last ? 'a' : 'h';
    else if (ch === 'א') out += (first && next !== 'ו' && next !== 'י') || last ? 'a' : '';
    else if (ch === 'ע') out += next === 'ה' && i + 1 === chars.length - 1 ? '' : 'a';
    else out += HEBREW[ch] ?? ch;
  });
  return out;
}

/**
 * A valid page address suggested from a business name, Hebrew included. The owner can change
 * it before publishing; the server still checks it is free.
 */
export function suggestSlug(name: string): string {
  const words = name
    .normalize('NFKC')
    .replace(/[׳״'"]/g, '')
    .split(/[\s_.\-–—\u05be]+/)
    .map((w) => (/[א-ת]/.test(w) ? transliterate(w) : w));
  let slug = normalizeSlug(words.join('-'))
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (slug.length > SLUG_MAX)
    slug = slug.slice(0, SLUG_MAX).replace(/-[^-]*$/, '') || slug.slice(0, SLUG_MAX);
  if (slug.length < SLUG_MIN || RESERVED_SLUGS.has(slug)) slug = slug ? `${slug}-studio` : 'my-business';
  return slug.replace(/-$/, '');
}
