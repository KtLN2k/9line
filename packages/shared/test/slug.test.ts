import { describe, expect, it } from 'vitest';
import { normalizeSlug, validateSlug } from '../src/slug';

describe('slug', () => {
  it('normalizes', () => {
    expect(normalizeSlug('  Dana Nails_Studio ')).toBe('dana-nails-studio');
    expect(normalizeSlug('--a..b--')).toBe('a-b');
    expect(normalizeSlug('Ｄａｎａ')).toBe('dana');
  });
  it('accepts a good slug', () => {
    expect(validateSlug('Barber Avi 2')).toEqual({ ok: true, slug: 'barber-avi-2' });
  });
  it('explains Hebrew input instead of silently dropping it', () => {
    expect(validateSlug('מספרה')).toMatchObject({ ok: false, error: 'invalid_chars' });
  });
  it('rejects reserved routes and brand impersonation', () => {
    for (const s of ['admin', 'API', 'app', 'b', '9line', 'login', 'privacy']) {
      const r = validateSlug(s);
      expect(r.ok, s).toBe(false);
    }
    expect(validateSlug('admin')).toMatchObject({ error: 'reserved' });
  });
  it('enforces length', () => {
    expect(validateSlug('ab')).toMatchObject({ ok: false, error: 'too_short' });
    expect(validateSlug('a'.repeat(41))).toMatchObject({ ok: false, error: 'too_long' });
    expect(validateSlug('!!!')).toMatchObject({ ok: false, error: 'empty' });
  });
});
