import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { sha256 } from './crypto';
import { isLocalEnv } from './http';
import type { AppEnv } from './types';

export const PHONE_ACCESS_COOKIE = 'nl_customer_phone';
export const PHONE_ACCESS_PATH = '/api/v1/public';

export function phoneCookieOptions(c: Context<AppEnv>) {
  return { path: PHONE_ACCESS_PATH, secure: !isLocalEnv(c), httpOnly: true, sameSite: 'Strict' as const };
}

export async function phoneAccessHash(c: Context<AppEnv>) {
  const token = getCookie(c, PHONE_ACCESS_COOKIE);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? sha256(token) : null;
}
