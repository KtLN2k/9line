import type { Context } from 'hono';
import { sha256 } from './crypto';
import { ApiError } from './errors';
import { clientIp, defer } from './http';
import type { AppEnv } from './types';

/**
 * Fixed-window limiter backed by D1. Keys are hashed, so no raw IP or email is stored.
 * One upsert per check; old windows are pruned opportunistically.
 */
export async function rateLimit(
  c: Context<AppEnv>,
  bucket: string,
  { limit, windowSeconds, key }: { limit: number; windowSeconds: number; key?: string },
): Promise<void> {
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSeconds * 1000)) * windowSeconds * 1000;
  const hashed = await sha256(`${bucket}:${key ?? clientIp(c)}`);
  const row = await c.env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1
     RETURNING count`,
  )
    .bind(hashed, windowStart)
    .first<{ count: number }>();
  if (Math.random() < 0.02) {
    defer(
      c,
      c.env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?1')
        .bind(now - 86_400_000)
        .run(),
    );
  }
  if ((row?.count ?? 0) > limit) {
    c.header('Retry-After', String(Math.ceil((windowStart + windowSeconds * 1000 - now) / 1000)));
    throw new ApiError('RATE_LIMITED');
  }
}
