import { ContactInput, type HealthResponse } from '@9line/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { newId } from '../lib/crypto';
import { errorResponse } from '../lib/errors';
import { body } from '../lib/http';
import { log } from '../lib/log';
import { nativeClient } from '../lib/native';
import { ensureProductSchema } from '../lib/product-schema';
import { rateLimit } from '../lib/ratelimit';
import { csrfGuard, loadSession } from '../lib/session';
import type { AppEnv } from '../lib/types';
import { admin } from './admin';
import { auth } from './auth';
import { integrationsPublic } from './integrations';
import { owner } from './owner';
import { publicApi } from './public';
import { search } from './search';

export const api = new Hono<AppEnv>();

// First: tells app requests from web ones (CORS for the app's origins, no cookies for them).
api.use('*', nativeClient);
api.use('*', async (c, next) => {
  // Apple's form_post callback is a cross-site form POST by design (state + PKCE protect it).
  if (c.req.path.endsWith('/auth/oauth/apple/callback')) return next();
  return csrfGuard(c, next);
});
api.use('*', loadSession);
api.use('*', async (c, next) => {
  await next();
  // Personal data must never be cached by shared caches.
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
});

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

api.post(
  '/contact',
  bodyLimit({ maxSize: 12_000, onError: (c) => errorResponse(c, 'VALIDATION_FAILED') }),
  async (c) => {
    await rateLimit(c, 'contact', { limit: 6, windowSeconds: 3600 });
    const input = await body(c, ContactInput);
    const reference = newId();
    await c.env.DB.prepare(
      'INSERT INTO contact_requests (id, topic, email, message, created_at) VALUES (?1, ?2, ?3, ?4, ?5)',
    )
      .bind(reference, input.topic, input.email, input.message, Date.now())
      .run();
    return c.json({ reference }, 201);
  },
);

/** Business images. Ids are random UUIDs and change on replacement, so responses are immutable. */
api.get('/media/:id', async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT m.mime_type, mb.bytes FROM media m
       JOIN media_blobs mb ON mb.media_id = m.id
       JOIN businesses b ON b.id = m.business_id
      WHERE m.id = ?1 AND m.deleted_at IS NULL AND b.status != 'closed'`,
  )
    .bind(c.req.param('id'))
    .first<{ mime_type: string; bytes: ArrayBuffer | number[] }>();
  if (!row) return errorResponse(c, 'NOT_FOUND');
  const bytes = row.bytes instanceof ArrayBuffer ? new Uint8Array(row.bytes) : new Uint8Array(row.bytes);
  return new Response(bytes, {
    headers: {
      'content-type': row.mime_type,
      'cache-control': 'public, max-age=31536000, immutable',
      vary: 'Origin',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
});

// A hidden product (or a draft page) is visible only to its owner, even via a saved photo URL.
api.get('/product-photo/:id', async (c) => {
  await ensureProductSchema(c.env.DB);
  const row =
    await c.env.DB.prepare(`SELECT p.mime_type, p.photo FROM products p JOIN businesses b ON b.id=p.business_id
    WHERE p.id=?1 AND p.photo IS NOT NULL AND ((b.status='published' AND p.shown=1)
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.business_id=p.business_id AND m.user_id=?2 AND m.role='business_owner'))`)
      .bind(c.req.param('id'), c.get('user')?.id ?? null)
      .first<{ mime_type: string; photo: ArrayBuffer | number[] }>();
  if (!row) return errorResponse(c, 'NOT_FOUND');
  return new Response(new Uint8Array(row.photo), {
    headers: {
      'content-type': row.mime_type,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
});

/** Staff photos (optional). The URL carries the photo's version, so a new photo is a new URL. */
api.get('/staff-photo/:staffId', async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT p.mime_type, p.bytes FROM staff_photos p
       JOIN staff s ON s.id = p.staff_id AND s.archived_at IS NULL
       JOIN businesses b ON b.id = p.business_id
      WHERE p.staff_id = ?1 AND b.status != 'closed'`,
  )
    .bind(c.req.param('staffId'))
    .first<{ mime_type: string; bytes: ArrayBuffer | number[] }>();
  if (!row) return errorResponse(c, 'NOT_FOUND');
  const bytes = row.bytes instanceof ArrayBuffer ? new Uint8Array(row.bytes) : new Uint8Array(row.bytes);
  return new Response(bytes, {
    headers: {
      'content-type': row.mime_type,
      'cache-control': c.req.query('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
});

api.route('/auth', auth);
api.route('/biz', owner);
api.route('/public', search);
api.route('/public', publicApi);
api.route('/admin', admin);
api.route('/', integrationsPublic);

api.notFound((c) => errorResponse(c, 'NOT_FOUND'));
