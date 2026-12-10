import { fieldErrors } from '@9line/shared';
import type { Context } from 'hono';
import type { z } from 'zod';
import { ApiError } from './errors';
import type { AppEnv } from './types';

/** Parse a JSON body against a schema; field-level errors never echo submitted values. */
export async function body<S extends z.ZodType>(c: Context<AppEnv>, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError('VALIDATION_FAILED');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ApiError('VALIDATION_FAILED', undefined, fieldErrors(parsed.error));
  return parsed.data;
}

export function isLocalEnv(c: Context<AppEnv>): boolean {
  const e = c.env.APP_ENV as string;
  return e === 'development' || e === 'test';
}

export function clientIp(c: Context<AppEnv>): string {
  return c.req.header('cf-connecting-ip') ?? 'local';
}

/** Run work after the response when an execution context exists (Workers); otherwise fire-and-forget. */
export function defer(c: Context<AppEnv>, work: Promise<unknown>): void {
  const guarded = work.catch(() => {});
  try {
    c.executionCtx.waitUntil(guarded);
  } catch {
    void guarded;
  }
}
