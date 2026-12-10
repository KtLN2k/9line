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
