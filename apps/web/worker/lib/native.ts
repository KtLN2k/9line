import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './types';

/**
 * Origins of the 9line iOS and Android apps (Capacitor serves the bundled SPA from these).
 * Requests from them authenticate with `Authorization: Bearer <token>` only, never with cookies,
 * so allowing them cross-origin opens no CSRF path: nothing ambient is sent with the request.
 */
export const NATIVE_ORIGINS: readonly string[] = ['capacitor://localhost', 'https://localhost'];

export function isNativeOrigin(origin: string | undefined | null): boolean {
  return Boolean(origin && NATIVE_ORIGINS.includes(origin));
}

const ALLOW_HEADERS = 'authorization, content-type, idempotency-key';
const ALLOW_METHODS = 'GET, POST, PUT, PATCH, DELETE';

/**
 * Marks the request as coming from the app or the web, and answers CORS for the app's origins.
 * No `Access-Control-Allow-Credentials`: cookies are never part of an app request.
 */
export const nativeClient: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header('origin');
  const native = isNativeOrigin(origin);
  c.set('client', native ? 'native' : 'web');
  if (!native || !origin) return next();
  if (c.req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': ALLOW_METHODS,
        'Access-Control-Allow-Headers': ALLOW_HEADERS,
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      },
    });
  }
  await next();
  c.res.headers.set('Access-Control-Allow-Origin', origin);
  c.res.headers.set('Access-Control-Expose-Headers', 'x-trace-id');
  c.res.headers.append('Vary', 'Origin');
};
