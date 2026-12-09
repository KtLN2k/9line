import type { HealthResponse } from '@9line/shared';
import { Hono } from 'hono';
import { getPublishedBusiness } from '../lib/businesses';
import { errorResponse } from '../lib/errors';
import { log } from '../lib/log';
import type { AppEnv } from '../lib/types';

export const api = new Hono<AppEnv>();

api.get('/health', async (c) => {
  let database: 'ok' | 'error' = 'ok';
  try {
    await c.env.DB.prepare('SELECT 1').first();
  } catch (err) {
    database = 'error';
    log('error', 'health.db_failed', { traceId: c.get('traceId'), message: (err as Error).message });
  }
  // Deliberately exposes no version, env names, bindings or config.
  const body: HealthResponse = {
    status: database === 'ok' ? 'ok' : 'degraded',
    checks: { database },
    time: new Date().toISOString(),
  };
  c.header('Cache-Control', 'no-store');
  return c.json(body, database === 'ok' ? 200 : 503);
});

api.get('/public/businesses/:slug', async (c) => {
  const business = await getPublishedBusiness(c.env.DB, c.req.param('slug'));
  if (!business) return errorResponse(c, 'NOT_FOUND');
  c.header('Cache-Control', 'public, max-age=30');
  return c.json({ business });
});

api.notFound((c) => errorResponse(c, 'NOT_FOUND'));
