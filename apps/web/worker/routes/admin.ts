import { type ContactRequest, getZonedParts, startOfLocalDayUtc } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Hono } from 'hono';
import { z } from 'zod';
import { adsenseConfig } from '../lib/adsense';
import { ANALYTICS_TZ, summarize } from '../lib/analytics';
import { auditStmt } from '../lib/audit';
import { emailConfigured } from '../lib/email';
import { ApiError } from '../lib/errors';
import { googleCalendarConfigured } from '../lib/google-calendar';
import { body } from '../lib/http';
import { manageLinksDerivable } from '../lib/manage-link';
import { providerConfigured } from '../lib/oauth';
import { encryptionConfigured } from '../lib/secretbox';
import { adminRequired, requireUser } from '../lib/session';
import type { AppEnv } from '../lib/types';

/** 9line platform administration. Every route checks is_super_admin server-side. */
export const admin = new Hono<AppEnv>();
admin.use('*', adminRequired);

admin.get('/contact', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, topic, email, message, created_at AS createdAt, resolved_at AS resolvedAt
       FROM contact_requests ORDER BY resolved_at IS NOT NULL, created_at DESC LIMIT 100`,
  ).all<ContactRequest>();
  return c.json({ requests: results });
});

admin.post('/contact/:id/resolve', async (c) => {
  const result = await c.env.DB.prepare(
    'UPDATE contact_requests SET resolved_at = COALESCE(resolved_at, ?2) WHERE id = ?1',
  )
    .bind(c.req.param('id'), Date.now())
    .run();
  if (!result.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

admin.get('/stats', async (c) => {
  const now = Date.now();
  const today = startOfLocalDayUtc(getZonedParts(now, ANALYTICS_TZ), ANALYTICS_TZ);
  const week = now - 7 * 86_400_000;
  const month = now - 30 * 86_400_000;
  const row = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS users,
       (SELECT COUNT(*) FROM businesses WHERE is_demo = 0) AS businesses,
       (SELECT COUNT(*) FROM businesses WHERE is_demo = 0 AND status = 'published') AS publishedBusinesses,
       (SELECT COUNT(DISTINCT bk.business_id) FROM bookings bk JOIN businesses b ON b.id = bk.business_id
         WHERE b.is_demo = 0 AND bk.created_at >= ?3) AS activeBusinesses,
       (SELECT COUNT(*) FROM businesses WHERE is_demo = 0 AND created_at >= ?2) AS newBusinesses,
       (SELECT COUNT(*) FROM bookings WHERE created_at >= ?1) AS bookingsToday,
       (SELECT COUNT(*) FROM bookings WHERE created_at >= ?2) AS bookingsWeek,
       (SELECT COUNT(*) FROM bookings WHERE created_at >= ?3) AS bookingsMonth,
       (SELECT COUNT(*) FROM bookings WHERE created_at >= ?3 AND status = 'canceled') AS canceledMonth,
       (SELECT COUNT(*) FROM calendar_connections WHERE status = 'error') AS integrationErrors,
       (SELECT COUNT(*) FROM notification_outbox WHERE status = 'dead' AND updated_at >= ?2) AS queueErrors,
       (SELECT COUNT(*) FROM business_reports WHERE status = 'open') AS openReports`,
  )
    .bind(today, week, month)
    .first<Record<string, number>>();
  const stats = row ?? {};
  const cancelRate = stats.bookingsMonth ? (stats.canceledMonth ?? 0) / stats.bookingsMonth : null;
  return c.json({ stats, cancelRate, analytics: await summarize(c.env.DB, null, 30, now) });
});

/** System health: configuration flags and queue counters only — no tokens, secrets or personal data. */
admin.get('/health', async (c) => {
  const now = Date.now();
  const day = now - 86_400_000;
  const week = now - 7 * 86_400_000;
  const q = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM notification_outbox WHERE channel = 'email' AND status = 'sent' AND updated_at >= ?1) AS emailsSentDay,
       (SELECT COUNT(*) FROM notification_outbox WHERE channel = 'email' AND status = 'sent' AND updated_at >= ?2) AS emailsSentWeek,
       (SELECT COUNT(*) FROM notification_outbox WHERE channel = 'email' AND status = 'dead' AND updated_at >= ?1) AS emailsFailedDay,
       (SELECT COUNT(*) FROM notification_outbox WHERE channel = 'email' AND status = 'dead' AND updated_at >= ?2) AS emailsFailedWeek,
       (SELECT COUNT(*) FROM notification_outbox WHERE channel = 'email' AND last_error = 'not_configured' AND updated_at >= ?2) AS emailsNotConfiguredWeek,
       (SELECT COUNT(*) FROM notification_outbox WHERE status = 'pending' AND run_at <= ?3) AS outboxDue,
       (SELECT COUNT(*) FROM notification_outbox WHERE status = 'pending' AND run_at > ?3) AS outboxScheduled,
       (SELECT COUNT(*) FROM notification_outbox WHERE status = 'sending') AS outboxSending,
       (SELECT COUNT(*) FROM notification_outbox WHERE status = 'pending' AND attempts > 0) AS outboxRetrying,
       (SELECT MIN(run_at) FROM notification_outbox WHERE status = 'pending' AND run_at <= ?3) AS oldestDueAt,
       (SELECT COUNT(*) FROM notification_outbox WHERE channel = 'calendar' AND status = 'dead' AND updated_at >= ?2) AS calendarFailedWeek,
       (SELECT COUNT(*) FROM calendar_connections WHERE status = 'active') AS calendarActive,
       (SELECT COUNT(*) FROM calendar_connections WHERE status = 'error' AND last_error = 'reauth_required') AS calendarReauth,
       (SELECT COUNT(*) FROM calendar_connections WHERE status = 'error' AND last_error != 'reauth_required') AS calendarUnavailable,
       (SELECT COUNT(*) FROM calendar_connections WHERE status = 'active' AND last_error = 'sync_failed') AS calendarRetrying,
       (SELECT COUNT(*) FROM calendar_feeds WHERE revoked_at IS NULL) AS feedsActive`,
  )
    .bind(day, week, now)
    .first<Record<string, number | null>>();
  const cron = await c.env.DB.prepare(
    `SELECT last_run_at AS lastRunAt, last_ok_at AS lastOkAt, last_error AS lastError, runs FROM system_heartbeats WHERE name = 'cron'`,
  ).first<{ lastRunAt: number; lastOkAt: number | null; lastError: string | null; runs: number }>();
  const { results: failing } = await c.env.DB.prepare(
    `SELECT template, last_error AS error, COUNT(*) AS n FROM notification_outbox
      WHERE status = 'dead' AND updated_at >= ?1 GROUP BY template, last_error ORDER BY n DESC LIMIT 10`,
  )
    .bind(week)
    .all<{ template: string; error: string | null; n: number }>();
  const env = c.env;
  return c.json({
    services: {
      email: emailConfigured(env),
      googleLogin: providerConfigured(env, 'google'),
      appleLogin: providerConfigured(env, 'apple'),
      googleCalendar: googleCalendarConfigured(env),
      encryption: encryptionConfigured(env),
      manageLinks: manageLinksDerivable(env),
    },
    queue: q ?? {},
    cron: cron ?? null,
    failing,
  });
});

const BusinessFilter = z.enum(['all', 'published', 'draft', 'suspended', 'inactive']).catch('all');

admin.get('/businesses', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  const like = q ? `%${q.replace(/[%_]/g, '')}%` : null;
  const filter = BusinessFilter.parse(c.req.query('status'));
  const month = Date.now() - 30 * 86_400_000;
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM (
       SELECT b.id, b.slug, b.name, b.category, b.status, b.is_demo AS isDemo, b.created_at AS createdAt,
              b.published_at AS publishedAt, b.suspended_reason AS suspendedReason,
              (SELECT COUNT(*) FROM bookings x WHERE x.business_id = b.id) AS bookings,
              (SELECT COUNT(*) FROM bookings x WHERE x.business_id = b.id AND x.created_at >= ?3) AS bookingsMonth,
              (SELECT COUNT(*) FROM business_reports r WHERE r.business_id = b.id AND r.status = 'open') AS openReports,
              MAX(b.updated_at, COALESCE((SELECT MAX(x.created_at) FROM bookings x WHERE x.business_id = b.id), 0)) AS lastActivityAt
         FROM businesses b
        WHERE (?1 IS NULL OR b.name LIKE ?1 OR b.slug LIKE ?1))
      WHERE (?2 = 'all' OR (?2 = 'inactive' AND bookingsMonth = 0 AND status = 'published') OR status = ?2)
      ORDER BY createdAt DESC LIMIT 100`,
  )
    .bind(like, filter, month)
    .all();
  return c.json({ businesses: results });
});

admin.post('/businesses/:id/suspend', async (c) => {
  const user = requireUser(c);
  const { reason } = await body(c, z.object({ reason: z.string().trim().min(3).max(200) }));
  const id = c.req.param('id');
  const r = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE businesses SET status = 'suspended', booking_enabled = 0, suspended_reason = ?2, updated_at = ?3 WHERE id = ?1 AND status != 'closed'`,
    ).bind(id, reason, Date.now()),
    auditStmt(c.env.DB, 'admin.business_suspend', {
      actorUserId: user.id,
      businessId: id,
      targetType: 'business',
      targetId: id,
      data: { reason },
    }),
  ]);
  if (!r[0]?.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

admin.post('/businesses/:id/unsuspend', async (c) => {
  const user = requireUser(c);
  const id = c.req.param('id');
  // Back to draft: the owner reviews and republishes.
  const r = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE businesses SET status = 'draft', suspended_reason = NULL, updated_at = ?2 WHERE id = ?1 AND status = 'suspended'`,
    ).bind(id, Date.now()),
    auditStmt(c.env.DB, 'admin.business_unsuspend', {
      actorUserId: user.id,
      businessId: id,
      targetType: 'business',
      targetId: id,
    }),
  ]);
  if (!r[0]?.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

admin.get('/reports', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT r.id, r.reason, r.details, r.status, r.created_at AS createdAt, b.id AS businessId, b.name AS businessName, b.slug, b.status AS businessStatus
       FROM business_reports r JOIN businesses b ON b.id = r.business_id
      ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 100`,
  ).all();
  return c.json({ reports: results });
});

admin.post('/reports/:id', async (c) => {
  const user = requireUser(c);
  const { status } = await body(c, z.object({ status: z.enum(['resolved', 'dismissed']) }));
  const id = c.req.param('id');
  const r = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE business_reports SET status = ?2, resolved_at = ?3, resolved_by = ?4 WHERE id = ?1`,
    ).bind(id, status, Date.now(), user.id),
    auditStmt(c.env.DB, `admin.report_${status}`, {
      actorUserId: user.id,
      targetType: 'report',
      targetId: id,
    }),
  ]);
  if (!r[0]?.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

admin.get('/categories', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT key, label_he AS label, is_active AS isActive, sort_order AS sortOrder,
            (SELECT COUNT(*) FROM businesses b WHERE b.category = categories.key) AS businesses
       FROM categories ORDER BY sort_order`,
  ).all();
  return c.json({ categories: results });
});

admin.patch('/categories/:key', async (c) => {
  const user = requireUser(c);
  const input = await body(c, z.object({ label: z.string().trim().min(2).max(40), isActive: z.boolean() }));
  const key = c.req.param('key');
  const r = await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE categories SET label_he = ?2, is_active = ?3, updated_at = ?4 WHERE key = ?1',
    ).bind(key, input.label, input.isActive ? 1 : 0, Date.now()),
    auditStmt(c.env.DB, 'admin.category_update', {
      actorUserId: user.id,
      targetType: 'category',
      targetId: key,
    }),
  ]);
  if (!r[0]?.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

admin.get('/ads', async (c) => {
  const [flags, placements] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT key, enabled FROM feature_flags WHERE key IN ('ads_house', 'ads_external_provider')`,
    ),
    c.env.DB.prepare('SELECT key, is_enabled AS enabled FROM ad_placements ORDER BY key'),
  ]);
  return c.json({
    flags: flags?.results ?? [],
    placements: placements?.results ?? [],
    adsenseConfigured: adsenseConfig(c.env) !== null,
  });
});

admin.post('/ads/placements/:key', async (c) => {
  const user = requireUser(c);
  const { enabled } = await body(c, z.object({ enabled: z.boolean() }));
  const key = c.req.param('key');
  const r = await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE ad_placements SET is_enabled = ?2, updated_by = ?3, updated_at = ?4 WHERE key = ?1',
    ).bind(key, enabled ? 1 : 0, user.id, Date.now()),
    auditStmt(c.env.DB, 'admin.ad_placement', {
      actorUserId: user.id,
      targetType: 'ad_placement',
      targetId: key,
      data: { enabled },
    }),
  ]);
  if (!r[0]?.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

/** House ads: approved creatives sold directly. */
admin.post('/ads/house', async (c) => {
  const user = requireUser(c);
  const { enabled } = await body(c, z.object({ enabled: z.boolean() }));
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE feature_flags SET enabled = ?1, updated_by = ?2, updated_at = ?3 WHERE key = 'ads_house'`,
    ).bind(enabled ? 1 : 0, user.id, Date.now()),
    auditStmt(c.env.DB, 'admin.ads_house', {
      actorUserId: user.id,
      targetType: 'feature_flag',
      targetId: 'ads_house',
      data: { enabled },
    }),
  ]);
  return c.json({ ok: true });
});

/**
 * Google AdSense on the website's business pages. Can only be turned on once ADSENSE_CLIENT and
 * ADSENSE_SLOT_BUSINESS are configured; turning it off always works (the kill switch).
 */
admin.post('/ads/external', async (c) => {
  const user = requireUser(c);
  const { enabled } = await body(c, z.object({ enabled: z.boolean() }));
  if (enabled && !adsenseConfig(c.env))
    throw new ApiError('VALIDATION_FAILED', 'צריך קודם להגדיר בשרת את מזהי AdSense.');
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE feature_flags SET enabled = ?1, updated_by = ?2, updated_at = ?3 WHERE key = 'ads_external_provider'`,
    ).bind(enabled ? 1 : 0, user.id, Date.now()),
    auditStmt(c.env.DB, 'admin.ads_external', {
      actorUserId: user.id,
      targetType: 'feature_flag',
      targetId: 'ads_external_provider',
      data: { enabled },
    }),
  ]);
  return c.json({ ok: true });
});

admin.get('/audit', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.action, a.target_type AS targetType, a.target_id AS targetId, a.created_at AS createdAt, a.business_id AS businessId, u.email AS actorEmail
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      ORDER BY a.created_at DESC LIMIT 100`,
  ).all();
  return c.json({ entries: results });
});

admin.get('/me', (c) => c.json({ ok: true, label: he.admin.title }));
