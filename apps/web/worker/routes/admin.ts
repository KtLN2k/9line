import { he } from '@9line/shared/i18n';
import { Hono } from 'hono';
import { z } from 'zod';
import { auditStmt } from '../lib/audit';
import { ApiError } from '../lib/errors';
import { body } from '../lib/http';
import { adminRequired, requireUser } from '../lib/session';
import type { AppEnv } from '../lib/types';

/** 9line platform administration. Every route checks is_super_admin server-side. */
export const admin = new Hono<AppEnv>();
admin.use('*', adminRequired);

admin.get('/stats', async (c) => {
  const now = Date.now();
  const weekAgo = now - 7 * 86_400_000;
  const row = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS users,
       (SELECT COUNT(*) FROM businesses WHERE is_demo = 0) AS businesses,
       (SELECT COUNT(*) FROM businesses WHERE is_demo = 0 AND status = 'published') AS activeBusinesses,
       (SELECT COUNT(*) FROM businesses WHERE is_demo = 0 AND created_at >= ?1) AS newBusinesses,
       (SELECT COUNT(*) FROM bookings) AS bookings,
       (SELECT COUNT(*) FROM bookings WHERE created_at >= ?1) AS bookingsWeek,
       (SELECT COUNT(*) FROM bookings WHERE status = 'canceled') AS canceled,
       (SELECT COUNT(*) FROM business_reports WHERE status = 'open') AS openReports,
       (SELECT COUNT(*) FROM notification_outbox WHERE status IN ('pending','sending')) AS outboxPending,
       (SELECT COUNT(*) FROM notification_outbox WHERE last_error = 'not_configured') AS outboxNotConfigured`,
  )
    .bind(weekAgo)
    .first();
  return c.json({ stats: row });
});

admin.get('/businesses', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  const like = q ? `%${q.replace(/[%_]/g, '')}%` : null;
  const { results } = await c.env.DB.prepare(
    `SELECT b.id, b.slug, b.name, b.category, b.status, b.is_demo AS isDemo, b.created_at AS createdAt, b.suspended_reason AS suspendedReason,
            (SELECT COUNT(*) FROM bookings x WHERE x.business_id = b.id) AS bookings,
            (SELECT COUNT(*) FROM business_reports r WHERE r.business_id = b.id AND r.status = 'open') AS openReports
       FROM businesses b
      WHERE (?1 IS NULL OR b.name LIKE ?1 OR b.slug LIKE ?1)
      ORDER BY b.created_at DESC LIMIT 100`,
  )
    .bind(like)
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
  return c.json({ flags: flags?.results ?? [], placements: placements?.results ?? [] });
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

/** Only the house-ads flag can be toggled here. External ad networks stay off until approved and integrated. */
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

admin.get('/audit', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.action, a.target_type AS targetType, a.target_id AS targetId, a.created_at AS createdAt, a.business_id AS businessId, u.email AS actorEmail
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      ORDER BY a.created_at DESC LIMIT 100`,
  ).all();
  return c.json({ entries: results });
});

admin.get('/me', (c) => c.json({ ok: true, label: he.admin.title }));
