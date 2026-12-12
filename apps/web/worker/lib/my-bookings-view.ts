import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { serialize } from 'hono/utils/cookie';
import { b64url, timingSafeEqual } from './crypto';
import type { AppEnv } from './types';

const KEY = /^[A-Za-z0-9_-]{32}$/;

function viewCookie(c: Context<AppEnv>) {
  return new URL(c.req.url).protocol === 'https:' ? '__Host-nl_my_view' : 'nl_my_view';
}

/** The key is printed only in the private top-level document, never in a fetch response. */
export function myBookingsViewKey(c: Context<AppEnv>): { key: string; cookie?: string } {
  const name = viewCookie(c);
  const saved = getCookie(c, name);
  if (saved && KEY.test(saved)) return { key: saved };
  const key = b64url(crypto.getRandomValues(new Uint8Array(24)));
  return {
    key,
    cookie: serialize(name, key, {
      httpOnly: true,
      sameSite: 'Strict',
      secure: name.startsWith('__Host-'),
      path: '/',
    }),
  };
}

/** A same-origin script can send the cookie, but cannot read the private document's key. */
export function hasMyBookingsViewKey(c: Context<AppEnv>): boolean {
  const key = c.req.header('X-9line-My-View');
  const saved = getCookie(c, viewCookie(c));
  return !!key && !!saved && KEY.test(key) && timingSafeEqual(key, saved);
}
