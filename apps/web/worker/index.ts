import { Hono } from 'hono';
import { ApiError, errorResponse } from './lib/errors';
import { queueUpcomingAlerts } from './lib/inbox';
import { log } from './lib/log';
import { processOutbox } from './lib/notify';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from './lib/security';
import type { AppEnv } from './lib/types';
import { api } from './routes/api';
import { publicPages } from './routes/public-pages';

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
app.route('/', publicPages);
// Anything else routed to the Worker falls through to static assets / SPA.
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  /** Due notifications (e.g. reminders) and "starting soon" inbox items. Runs on the cron trigger in wrangler config. */
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(processOutbox(env, 50));
    ctx.waitUntil(queueUpcomingAlerts(env.DB, Date.now()));
  },
} satisfies ExportedHandler<Env>;
