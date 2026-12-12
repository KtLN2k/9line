import { Hono } from 'hono';
import { processAppleRevocations } from './lib/apple-revocation';
import { ApiError, errorResponse } from './lib/errors';
import { queueUpcomingAlerts } from './lib/inbox';
import { log } from './lib/log';
import { processOutbox } from './lib/notify';
import { expireRequests } from './lib/requests';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS, STRICT_TRANSPORT_SECURITY } from './lib/security';
import type { AppEnv } from './lib/types';
import { api } from './routes/api';
import { publicPages } from './routes/public-pages';
import { seo } from './routes/seo';
import { wellKnown } from './routes/well-known';

export const app = new Hono<AppEnv>();

app.use('*', async (c, next) => {
  const traceId = crypto.randomUUID();
  c.set('traceId', traceId);
  const started = Date.now();
  await next();
  c.res.headers.set('x-trace-id', traceId);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(k, v);
  // Vite dev injects inline scripts; CSP is enforced everywhere except local development.
  // A response that sets a stricter policy of its own (uploaded images: default-src 'none') keeps it.
  if (c.env.APP_ENV !== 'development' && !c.res.headers.has('Content-Security-Policy'))
    c.res.headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  if (c.env.APP_ENV !== 'development' && new URL(c.req.url).protocol === 'https:')
    c.res.headers.set('Strict-Transport-Security', STRICT_TRANSPORT_SECURITY);
  // Only the production site belongs in search results; preview and test copies never do.
  if (c.env.APP_ENV !== 'production') c.res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  // routePath (pattern), never the raw URL: query strings may carry tokens.
  log('info', 'request', {
    traceId,
    method: c.req.method,
    route: c.req.routePath,
    status: c.res.status,
    ms: Date.now() - started,
  });
});

app.onError((err, c) => {
  if (err instanceof ApiError) return errorResponse(c, err.code, err.message, err.fields);
  log('error', 'unhandled', { traceId: c.get('traceId'), name: err.name, message: err.message });
  return errorResponse(c, 'INTERNAL');
});

app.route('/api/v1', api);
app.all('/api/*', (c) => errorResponse(c, 'NOT_FOUND'));
app.route('/', wellKnown);
app.route('/', seo);
app.route('/', publicPages);
// Anything else routed to the Worker falls through to static assets / SPA.
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

/** Scheduled work, with a heartbeat row so the platform admin can see it runs (and when it failed). */
export async function runScheduled(env: Env): Promise<void> {
  const now = Date.now();
  const results = await Promise.allSettled([
    // Requests nobody answered close first, so the customer's email goes out in the same run.
    expireRequests(env, now)
      .catch(() => 0)
      .then(() => processOutbox(env, 50)),
    queueUpcomingAlerts(env.DB, now),
    processAppleRevocations(env, now),
    env.DB.prepare('DELETE FROM customer_phone_access WHERE expires_at <= ?1').bind(now).run(),
  ]);
  const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failure) log('error', 'cron_failed', { error: String(failure.reason).slice(0, 200) });
  await env.DB.prepare(
    `INSERT INTO system_heartbeats (name, last_run_at, last_ok_at, last_error, runs) VALUES ('cron', ?1, ?2, ?3, 1)
     ON CONFLICT (name) DO UPDATE SET last_run_at = ?1, last_ok_at = COALESCE(?2, last_ok_at), last_error = ?3, runs = runs + 1`,
  )
    .bind(now, failure ? null : now, failure ? String(failure.reason).slice(0, 200) : null)
    .run();
}

export default {
  fetch: app.fetch,
  /** Due notifications (e.g. reminders) and "starting soon" inbox items. Runs on the cron trigger in wrangler config. */
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runScheduled(env));
  },
} satisfies ExportedHandler<Env>;
