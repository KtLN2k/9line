import {
  addDays,
  BlockInput,
  BusinessDetailsInput,
  CustomerNotesInput,
  ExceptionInput,
  GALLERY_LIMIT,
  getZonedParts,
  type LocalDate,
  ManualBookingInput,
  NotificationSettingsInput,
  occupiedTicks,
  PageDesignInput,
  PageTheme,
  PolicyInput,
  parseIsoDate,
  parseTheme,
  ReorderInput,
  RescheduleInput,
  ServiceInput,
  SlugInput,
  StaffInput,
  StatusInput,
  startOfLocalDayUtc,
  startOfWeek,
  toIsoDate,
  validateSlug,
  WeeklyHoursInput,
  wallTimeToUtc,
} from '@9line/shared';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { summarize } from '../lib/analytics';
import { auditStmt } from '../lib/audit';
import {
  BOOKING_ROW_COLUMNS,
  type BookingBusiness,
  type BookingRow,
  BUSINESS_COLUMNS,
  bookingServiceIds,
  cancelBooking,
  computeSlots,
  createBooking,
  eligibleStaff,
  eligibleStaffForAll,
  eventStmt,
  freeTimeOnDate,
  loadService,
  rescheduleBooking,
  upsertCustomer,
  withBookingTiming,
} from '../lib/bookings';
import { newId } from '../lib/crypto';
import { ApiError, errorResponse } from '../lib/errors';
import { body, defer } from '../lib/http';
import { issueManageToken, manageLinksDerivable } from '../lib/manage-link';
import { processOutbox } from '../lib/notify';
import { ensureProductSchema } from '../lib/product-schema';
import { rateLimit } from '../lib/ratelimit';
import { approveRequest, closeRequest } from '../lib/requests';
import { authRequired, businessMember, requireOwner, requireUser } from '../lib/session';
import { checkServiceType, resolveCategory } from '../lib/taxonomy';
import type { AppEnv } from '../lib/types';
import { registerIntegrations } from './integrations';

export const owner = new Hono<AppEnv>();
owner.use('*', authRequired);

const MAX_BUSINESSES_PER_USER = 5;
const MAX_MEDIA_BYTES = 600 * 1024;
/** Gallery photos per business (cover and logo are separate). Older businesses with more keep them. */
const MAX_GALLERY = GALLERY_LIMIT;

function bid(c: Context<AppEnv>): string {
  return c.get('membership').businessId;
}

async function loadBusiness(c: Context<AppEnv>): Promise<BookingBusiness> {
  const b = await c.env.DB.prepare(`SELECT ${BUSINESS_COLUMNS} FROM businesses WHERE id = ?1`)
    .bind(bid(c))
    .first<BookingBusiness>();
  if (!b) throw new ApiError('NOT_FOUND');
  return b;
}

function slugCandidate(): string {
  // Temporary, unpublished slug. The owner chooses the public address in the publish step.
  return `biz-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

// ───────────── Create business (onboarding step 1) ─────────────
owner.post('/', async (c) => {
  const user = requireUser(c);
  await rateLimit(c, 'biz-create', { limit: 10, windowSeconds: 3600, key: user.id });
  const input = await body(c, BusinessDetailsInput);
  const cat = await resolveCategory(c.env.DB, input);
  const count = await c.env.DB.prepare(
    `SELECT COUNT(*) AS n FROM memberships WHERE user_id = ?1 AND role = 'business_owner'`,
  )
    .bind(user.id)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_BUSINESSES_PER_USER) throw new ApiError('BUSINESS_RULE');
  const id = newId();
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO businesses (id, slug, name, category, status, booking_enabled, onboarding_step, created_by, created_at, updated_at, category_key, search_listed)
       VALUES (?1, ?2, ?3, ?4, 'draft', 0, 1, ?5, ?6, ?6, ?7, ?8)`,
    ).bind(
      id,
      slugCandidate(),
      input.name,
      cat.category,
      user.id,
      now,
      cat.categoryKey,
      input.searchListed === true ? 1 : 0,
    ),
    c.env.DB.prepare(
      `INSERT INTO business_profiles (business_id, description, address, city, phone, whatsapp, public_email, instagram, website, updated_at, facebook, tiktok, area)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
    ).bind(
      id,
      input.description,
      input.address,
      input.city,
      input.phone,
      input.whatsapp,
      input.publicEmail,
      input.instagram,
      input.website,
      now,
      input.facebook,
      input.tiktok,
      input.area ?? null,
    ),
    c.env.DB.prepare(
      `INSERT INTO memberships (id, business_id, user_id, role, created_at) VALUES (?1, ?2, ?3, 'business_owner', ?4)`,
    ).bind(newId(), id, user.id, now),
    // Every business starts with one bookable resource (the owner's own calendar).
    c.env.DB.prepare(
      `INSERT INTO staff (id, business_id, user_id, display_name, sort_order, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5)`,
    ).bind(newId(), id, user.id, user.name ?? input.name, now),
    c.env.DB.prepare(`INSERT INTO notification_settings (business_id, updated_at) VALUES (?1, ?2)`).bind(
      id,
      now,
    ),
    auditStmt(c.env.DB, 'business.create', {
      actorUserId: user.id,
      businessId: id,
      targetType: 'business',
      targetId: id,
    }),
  ]);
  return c.json({ id }, 201);
});

owner.use('/:businessId/*', businessMember);
owner.use('/:businessId', businessMember);
registerIntegrations(owner, bid);

// ───────────── Business details ─────────────
owner.get('/:businessId', async (c) => {
  const id = bid(c);
  const [biz, media, settings, staff] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT b.id, b.slug, b.name, b.category, COALESCE(b.category_key, b.category) AS categoryKey, b.search_listed AS searchListed, p.area,
              b.timezone, b.status, b.booking_enabled AS bookingEnabled, b.onboarding_step AS onboardingStep,
              b.slot_interval_minutes AS slotIntervalMinutes, b.min_lead_minutes AS minLeadMinutes, b.horizon_days AS horizonDays,
              b.cancel_window_minutes AS cancelWindowMinutes, b.approval_required AS approvalRequired, b.published_at AS publishedAt, b.suspended_reason AS suspendedReason,
              p.description, p.address, p.city, p.phone, p.whatsapp, p.public_email AS publicEmail, p.instagram, p.facebook, p.tiktok, p.website,
              p.cancellation_policy AS cancellationPolicy, p.logo_media_id AS logoMediaId, p.cover_media_id AS coverMediaId,
              p.theme_json AS themeJson
         FROM businesses b LEFT JOIN business_profiles p ON p.business_id = b.id WHERE b.id = ?1`,
    ).bind(id),
    c.env.DB.prepare(
      `SELECT id, kind, alt_he AS alt, width, height, sort_order AS sortOrder, shown FROM media WHERE business_id = ?1 AND deleted_at IS NULL ORDER BY kind, sort_order, created_at`,
    ).bind(id),
    c.env.DB.prepare(
      `SELECT email_new_booking AS emailNewBooking, email_canceled AS emailCanceled, email_rescheduled AS emailRescheduled, reminder_hours AS reminderHours
         FROM notification_settings WHERE business_id = ?1`,
    ).bind(id),
    c.env.DB.prepare(
      `SELECT s.id, s.display_name AS displayName, s.title, s.is_active AS isActive, p.updated_at AS photoVersion
         FROM staff s LEFT JOIN staff_photos p ON p.staff_id = s.id
        WHERE s.business_id = ?1 AND s.archived_at IS NULL ORDER BY s.sort_order, s.created_at`,
    ).bind(id),
  ]);
  const b = biz?.results?.[0];
  if (!b) throw new ApiError('NOT_FOUND');
  const { themeJson, ...business } = b;
  const s = settings?.results?.[0] as Record<string, number> | undefined;
  const pageTheme = parseTheme(typeof themeJson === 'string' ? themeJson : null);
  return c.json({
    business: {
      ...business,
      pageAccent: pageTheme.accent,
      pageTheme,
      bookingEnabled: b.bookingEnabled === 1,
      approvalRequired: b.approvalRequired === 1,
      searchListed: b.searchListed === 1,
      role: c.get('membership').role,
    },
    media: ((media?.results ?? []) as Record<string, unknown>[]).map((m) => ({ ...m, shown: m.shown === 1 })),
    notificationSettings: s
      ? {
          emailNewBooking: s.emailNewBooking === 1,
          emailCanceled: s.emailCanceled === 1,
          emailRescheduled: s.emailRescheduled === 1,
          reminderHours: s.reminderHours,
        }
      : { emailNewBooking: true, emailCanceled: true, emailRescheduled: true, reminderHours: 24 },
    staff: ((staff?.results ?? []) as { id: string; displayName: string; isActive: number }[]).map((x) => ({
      ...x,
      isActive: x.isActive === 1,
    })),
  });
});

owner.patch('/:businessId/details', async (c) => {
  requireOwner(c);
  const input = await body(c, BusinessDetailsInput);
  const cat = await resolveCategory(c.env.DB, input, bid(c));
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE businesses SET name = ?2, category = ?3, updated_at = ?4, category_key = ?5,
              search_listed = COALESCE(?6, search_listed) WHERE id = ?1`,
    ).bind(
      bid(c),
      input.name,
      cat.category,
      now,
      cat.categoryKey,
      input.searchListed === undefined ? null : input.searchListed ? 1 : 0,
    ),
    c.env.DB.prepare(
      `UPDATE business_profiles SET description = ?2, address = ?3, city = ?4, phone = ?5, whatsapp = ?6, public_email = ?7,
              instagram = ?8, website = ?9, updated_at = ?10, facebook = ?11, tiktok = ?12,
              area = CASE WHEN ?13 = 1 THEN area ELSE ?14 END WHERE business_id = ?1`,
    ).bind(
      bid(c),
      input.description,
      input.address,
      input.city,
      input.phone,
      input.whatsapp,
      input.publicEmail,
      input.instagram,
      input.website,
      now,
      input.facebook,
      input.tiktok,
      input.area === undefined ? 1 : 0,
      input.area ?? null,
    ),
  ]);
  return c.json({ ok: true });
});

owner.patch('/:businessId/policy', async (c) => {
  requireOwner(c);
  const input = await body(c, PolicyInput);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE businesses SET slot_interval_minutes = ?2, min_lead_minutes = ?3, horizon_days = ?4, cancel_window_minutes = ?5,
         approval_required = COALESCE(?7, approval_required), updated_at = ?6 WHERE id = ?1`,
    ).bind(
      bid(c),
      input.slotIntervalMinutes,
      input.minLeadMinutes,
      input.horizonDays,
      input.cancelWindowMinutes,
      now,
      input.approvalRequired === undefined ? null : input.approvalRequired ? 1 : 0,
    ),
    c.env.DB.prepare(
      'UPDATE business_profiles SET cancellation_policy = ?2, updated_at = ?3 WHERE business_id = ?1',
    ).bind(bid(c), input.cancellationPolicy, now),
  ]);
  return c.json({ ok: true });
});

owner.patch('/:businessId/notification-settings', async (c) => {
  requireOwner(c);
  const s = await body(c, NotificationSettingsInput);
  await c.env.DB.prepare(
    `INSERT INTO notification_settings (business_id, email_new_booking, email_canceled, email_rescheduled, reminder_hours, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (business_id) DO UPDATE SET email_new_booking = excluded.email_new_booking, email_canceled = excluded.email_canceled,
       email_rescheduled = excluded.email_rescheduled, reminder_hours = excluded.reminder_hours, updated_at = excluded.updated_at`,
  )
    .bind(
      bid(c),
      s.emailNewBooking ? 1 : 0,
      s.emailCanceled ? 1 : 0,
      s.emailRescheduled ? 1 : 0,
      s.reminderHours,
      Date.now(),
    )
    .run();
  return c.json({ ok: true });
});

owner.post('/:businessId/onboarding-step', async (c) => {
  requireOwner(c);
  const { step, accent, gradientEnd, logoStyle } = await body(
    c,
    z.object({
      step: z.number().int().min(1).max(4),
      accent: PageTheme.shape.accent.unwrap().optional(),
      gradientEnd: PageTheme.shape.gradientEnd,
      logoStyle: PageTheme.shape.logoStyle.unwrap().optional(),
    }),
  );
  const now = Date.now();
  if (accent !== undefined || gradientEnd !== undefined || logoStyle !== undefined) {
    if (step !== 4) throw new ApiError('VALIDATION_FAILED');
    const [profile] = await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE business_profiles
            SET theme_json = json_patch(CASE WHEN json_valid(theme_json) THEN theme_json ELSE '{}' END, ?2), updated_at = ?3
          WHERE business_id = ?1 AND EXISTS (SELECT 1 FROM businesses WHERE id = ?1 AND status = 'draft')`,
      ).bind(bid(c), JSON.stringify({ accent, gradientEnd, logoStyle }), now),
      c.env.DB.prepare(
        "UPDATE businesses SET onboarding_step = MAX(onboarding_step, 4), updated_at = ?2 WHERE id = ?1 AND status = 'draft'",
      ).bind(bid(c), now),
    ]);
    if (!profile?.meta.changes)
      throw new ApiError('BUSINESS_RULE', 'לעמוד שפורסם אפשר לשנות צבע בעורך העמוד.');
    return c.json({ ok: true });
  }
  await c.env.DB.prepare(
    'UPDATE businesses SET onboarding_step = MAX(onboarding_step, ?2), updated_at = ?3 WHERE id = ?1',
  )
    .bind(bid(c), step, now)
    .run();
  return c.json({ ok: true });
});

// ───────────── Publish ─────────────
async function slugStatus(db: D1Database, raw: string, businessId: string) {
  const v = validateSlug(raw);
  if (!v.ok) return { ok: false as const, error: v.error, slug: v.normalized };
  const taken = await db
    .prepare('SELECT id FROM businesses WHERE slug = ?1 AND id != ?2')
    .bind(v.slug, businessId)
    .first();
  return taken
    ? { ok: false as const, error: 'taken' as const, slug: v.slug }
    : { ok: true as const, slug: v.slug };
}

owner.get('/:businessId/slug-check', async (c) => {
  await rateLimit(c, 'slug-check', { limit: 120, windowSeconds: 300, key: requireUser(c).id });
  return c.json(await slugStatus(c.env.DB, c.req.query('slug') ?? '', bid(c)));
});

owner.post('/:businessId/publish', async (c) => {
  requireOwner(c);
  const user = requireUser(c);
  const { slug } = await body(c, SlugInput);
  const s = await slugStatus(c.env.DB, slug, bid(c));
  if (!s.ok) throw new ApiError('VALIDATION_FAILED', undefined, { slug: s.error });
  const biz = await loadBusiness(c);
  if (biz.status === 'suspended') throw new ApiError('FORBIDDEN');
  const [services, hours] = await c.env.DB.batch<{ n: number }>([
    c.env.DB.prepare(
      'SELECT COUNT(*) AS n FROM services WHERE business_id = ?1 AND is_active = 1 AND archived_at IS NULL',
    ).bind(bid(c)),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM weekly_hours WHERE business_id = ?1').bind(bid(c)),
  ]);
  const missing: Record<string, string> = {};
  if (!services?.results?.[0]?.n) missing.services = 'required';
  if (!hours?.results?.[0]?.n) missing.hours = 'required';
  if (Object.keys(missing).length) throw new ApiError('BUSINESS_RULE', undefined, missing);
  const now = Date.now();
  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE businesses SET slug = ?2, status = 'published', booking_enabled = 1, onboarding_step = 5,
                published_at = COALESCE(published_at, ?3), updated_at = ?3 WHERE id = ?1`,
      ).bind(bid(c), s.slug, now),
      auditStmt(c.env.DB, 'business.publish', {
        actorUserId: user.id,
        businessId: bid(c),
        targetType: 'business',
        targetId: bid(c),
      }),
    ]);
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new ApiError('VALIDATION_FAILED', undefined, { slug: 'taken' });
    throw err;
  }
  return c.json({ ok: true, slug: s.slug });
});

owner.post('/:businessId/unpublish', async (c) => {
  requireOwner(c);
  const user = requireUser(c);
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE businesses SET status = 'draft', booking_enabled = 0, updated_at = ?2 WHERE id = ?1 AND status = 'published'`,
    ).bind(bid(c), Date.now()),
    auditStmt(c.env.DB, 'business.unpublish', {
      actorUserId: user.id,
      businessId: bid(c),
      targetType: 'business',
      targetId: bid(c),
    }),
  ]);
  return c.json({ ok: true });
});

owner.post('/:businessId/booking-enabled', async (c) => {
  requireOwner(c);
  const { enabled } = await body(c, z.object({ enabled: z.boolean() }));
  await c.env.DB.prepare(
    `UPDATE businesses SET booking_enabled = ?2, updated_at = ?3 WHERE id = ?1 AND status = 'published'`,
  )
    .bind(bid(c), enabled ? 1 : 0, Date.now())
    .run();
  return c.json({ ok: true });
});

// ───────────── Services ─────────────
const SERVICE_SELECT = `SELECT id, name, description, duration_minutes AS durationMinutes, buffer_after_minutes AS bufferAfterMinutes,
  price_agorot AS priceAgorot, price_is_from AS priceIsFrom, is_active AS isActive, sort_order AS sortOrder, image_media_id AS imageMediaId,
  combinable, service_type_key AS serviceTypeKey
  FROM services`;

function mapService(s: Record<string, unknown>) {
  return {
    ...s,
    priceIsFrom: s.priceIsFrom === 1,
    isActive: s.isActive === 1,
    combinable: s.combinable === 1,
  };
}

owner.get('/:businessId/services', async (c) => {
  const { results } = await c.env.DB.prepare(
    `${SERVICE_SELECT} WHERE business_id = ?1 AND archived_at IS NULL ORDER BY sort_order, created_at`,
  )
    .bind(bid(c))
    .all();
  return c.json({ services: results.map(mapService) });
});

/** A service photo must be one of this business's own live images. */
async function serviceImage(c: Context<AppEnv>, id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const m = await c.env.DB.prepare(
    `SELECT id FROM media WHERE id = ?1 AND business_id = ?2 AND deleted_at IS NULL AND kind IN ('gallery', 'cover')`,
  )
    .bind(id, bid(c))
    .first<{ id: string }>();
  if (!m) throw new ApiError('VALIDATION_FAILED', undefined, { imageMediaId: 'invalid' });
  return m.id;
}

owner.post('/:businessId/services', async (c) => {
  requireOwner(c);
  const s = await body(c, ServiceInput);
  const count = await c.env.DB.prepare(
    'SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), 0) AS m FROM services WHERE business_id = ?1 AND archived_at IS NULL',
  )
    .bind(bid(c))
    .first<{ n: number; m: number }>();
  if ((count?.n ?? 0) >= 100) throw new ApiError('BUSINESS_RULE');
  const image = await serviceImage(c, s.imageMediaId);
  const serviceType = await checkServiceType(c.env.DB, bid(c), s.serviceTypeKey);
  const id = newId();
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO services (id, business_id, name, description, duration_minutes, buffer_after_minutes, price_agorot, price_is_from, is_active, sort_order, created_at, updated_at, image_media_id, combinable, service_type_key)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11, ?12, ?13, ?14)`,
  )
    .bind(
      id,
      bid(c),
      s.name,
      s.description,
      s.durationMinutes,
      s.bufferAfterMinutes,
      s.priceAgorot,
      s.priceIsFrom ? 1 : 0,
      s.isActive ? 1 : 0,
      (count?.m ?? 0) + 1,
      now,
      image,
      s.combinable ? 1 : 0,
      serviceType,
    )
    .run();
  return c.json({ id }, 201);
});

owner.patch('/:businessId/services/:serviceId', async (c) => {
  requireOwner(c);
  const s = await body(c, ServiceInput);
  const keepImage = s.imageMediaId === undefined;
  const image = keepImage ? null : await serviceImage(c, s.imageMediaId);
  const keepType = s.serviceTypeKey === undefined;
  const serviceType = keepType ? null : await checkServiceType(c.env.DB, bid(c), s.serviceTypeKey);
  const r = await c.env.DB.prepare(
    `UPDATE services SET name = ?3, description = ?4, duration_minutes = ?5, buffer_after_minutes = ?6, price_agorot = ?7, price_is_from = ?8,
            is_active = ?9, updated_at = ?10, image_media_id = CASE WHEN ?11 = 1 THEN image_media_id ELSE ?12 END, combinable = ?13,
            service_type_key = CASE WHEN ?14 = 1 THEN service_type_key ELSE ?15 END
      WHERE id = ?1 AND business_id = ?2 AND archived_at IS NULL`,
  )
    .bind(
      c.req.param('serviceId'),
      bid(c),
      s.name,
      s.description,
      s.durationMinutes,
      s.bufferAfterMinutes,
      s.priceAgorot,
      s.priceIsFrom ? 1 : 0,
      s.isActive ? 1 : 0,
      Date.now(),
      keepImage ? 1 : 0,
      image,
      s.combinable ? 1 : 0,
      keepType ? 1 : 0,
      serviceType,
    )
    .run();
  if (!r.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

owner.delete('/:businessId/services/:serviceId', async (c) => {
  requireOwner(c);
  // Archive, never hard-delete: past bookings keep their service snapshot and link.
  const r = await c.env.DB.prepare(
    'UPDATE services SET archived_at = ?3, is_active = 0, updated_at = ?3 WHERE id = ?1 AND business_id = ?2 AND archived_at IS NULL',
  )
    .bind(c.req.param('serviceId'), bid(c), Date.now())
    .run();
  if (!r.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

owner.post('/:businessId/services/reorder', async (c) => {
  requireOwner(c);
  const { ids } = await body(c, ReorderInput);
  await c.env.DB.batch(
    ids.map((id, i) =>
      c.env.DB.prepare('UPDATE services SET sort_order = ?3 WHERE id = ?1 AND business_id = ?2').bind(
        id,
        bid(c),
        i + 1,
      ),
    ),
  );
  return c.json({ ok: true });
});

// ───────────── Hours & exceptions ─────────────
owner.get('/:businessId/hours', async (c) => {
  const biz = await loadBusiness(c);
  const [hours, exceptions] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT weekday, start_minute AS startMinute, end_minute AS endMinute FROM weekly_hours WHERE business_id = ?1 AND staff_id IS NULL ORDER BY weekday, start_minute`,
    ).bind(bid(c)),
    c.env.DB.prepare(
      `SELECT id, kind, starts_at AS startsAt, ends_at AS endsAt, note FROM availability_exceptions
        WHERE business_id = ?1 AND staff_id IS NULL AND ends_at > ?2 ORDER BY starts_at`,
    ).bind(bid(c), Date.now() - 86_400_000),
  ]);
  return c.json({
    timezone: biz.timezone,
    hours: hours?.results ?? [],
    exceptions: exceptions?.results ?? [],
  });
});

owner.put('/:businessId/hours', async (c) => {
  requireOwner(c);
  const { hours } = await body(c, WeeklyHoursInput);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM weekly_hours WHERE business_id = ?1 AND staff_id IS NULL').bind(bid(c)),
    ...hours.map((h) =>
      c.env.DB.prepare(
        'INSERT INTO weekly_hours (id, business_id, staff_id, weekday, start_minute, end_minute) VALUES (?1, ?2, NULL, ?3, ?4, ?5)',
      ).bind(newId(), bid(c), h.weekday, h.startMinute, h.endMinute),
    ),
    c.env.DB.prepare('UPDATE businesses SET updated_at = ?2 WHERE id = ?1').bind(bid(c), Date.now()),
  ]);
  return c.json({ ok: true });
});

function resolveLocal(date: LocalDate, minute: number, tz: string): number {
  const r = wallTimeToUtc(date, minute, tz);
  return r.kind === 'nonexistent' ? r.nextValidUtcMs : r.utcMs;
}

owner.post('/:businessId/exceptions', async (c) => {
  requireOwner(c);
  const input = await body(c, ExceptionInput);
  const biz = await loadBusiness(c);
  const from = parseIsoDate(input.fromDate);
  const to = parseIsoDate(input.toDate);
  if (!from || !to || toIsoDate(to) < toIsoDate(from))
    throw new ApiError('VALIDATION_FAILED', undefined, { toDate: 'range' });
  const partial = input.startMinute != null && input.endMinute != null;
  if (
    partial &&
    (input.fromDate !== input.toDate || (input.endMinute as number) <= (input.startMinute as number))
  ) {
    throw new ApiError('VALIDATION_FAILED', undefined, { endMinute: 'range' });
  }
  if (input.kind === 'open' && !partial)
    throw new ApiError('VALIDATION_FAILED', undefined, { startMinute: 'required' });
  const startsAt = partial
    ? resolveLocal(from, input.startMinute as number, biz.timezone)
    : startOfLocalDayUtc(from, biz.timezone);
  const endsAt = partial
    ? resolveLocal(from, input.endMinute as number, biz.timezone)
    : startOfLocalDayUtc(addDays(to, 1), biz.timezone);
  if (endsAt - startsAt > 366 * 86_400_000)
    throw new ApiError('VALIDATION_FAILED', undefined, { toDate: 'range' });
  const id = newId();
  await c.env.DB.prepare(
    `INSERT INTO availability_exceptions (id, business_id, staff_id, kind, starts_at, ends_at, note, created_at) VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6, ?7)`,
  )
    .bind(id, bid(c), input.kind, startsAt, endsAt, input.note, Date.now())
    .run();
  return c.json({ id }, 201);
});

owner.delete('/:businessId/exceptions/:exceptionId', async (c) => {
  requireOwner(c);
  const r = await c.env.DB.prepare('DELETE FROM availability_exceptions WHERE id = ?1 AND business_id = ?2')
    .bind(c.req.param('exceptionId'), bid(c))
    .run();
  if (!r.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

// ───────────── Staff ─────────────
owner.post('/:businessId/staff', async (c) => {
  requireOwner(c);
  const s = await body(c, StaffInput);
  const id = newId();
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO staff (id, business_id, display_name, is_active, title, sort_order, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?6, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM staff WHERE business_id = ?2), ?5, ?5)`,
  )
    .bind(id, bid(c), s.displayName, s.isActive ? 1 : 0, now, s.title || null)
    .run();
  return c.json({ id }, 201);
});

owner.patch('/:businessId/staff/:staffId', async (c) => {
  requireOwner(c);
  const s = await body(c, StaffInput);
  if (!s.isActive) {
    const active = await c.env.DB.prepare(
      'SELECT COUNT(*) AS n FROM staff WHERE business_id = ?1 AND is_active = 1 AND archived_at IS NULL AND id != ?2',
    )
      .bind(bid(c), c.req.param('staffId'))
      .first<{ n: number }>();
    if (!active?.n) throw new ApiError('BUSINESS_RULE');
  }
  const r = await c.env.DB.prepare(
    `UPDATE staff SET display_name = ?3, is_active = ?4, updated_at = ?5,
            title = CASE WHEN ?6 = 1 THEN ?7 ELSE title END
      WHERE id = ?1 AND business_id = ?2 AND archived_at IS NULL`,
  )
    .bind(
      c.req.param('staffId'),
      bid(c),
      s.displayName,
      s.isActive ? 1 : 0,
      Date.now(),
      s.title === undefined ? 0 : 1,
      s.title || null,
    )
    .run();
  if (!r.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

// ───────────── Staff schedule, services, time off and photo ─────────────
async function staffRow(c: Context<AppEnv>) {
  const s = await c.env.DB.prepare(
    `SELECT s.id, s.display_name AS displayName, s.title, s.is_active AS isActive, p.updated_at AS photoVersion
       FROM staff s LEFT JOIN staff_photos p ON p.staff_id = s.id
      WHERE s.id = ?1 AND s.business_id = ?2 AND s.archived_at IS NULL`,
  )
    .bind(c.req.param('staffId'), bid(c))
    .first<{
      id: string;
      displayName: string;
      title: string | null;
      isActive: number;
      photoVersion: number | null;
    }>();
  if (!s) throw new ApiError('NOT_FOUND');
  return s;
}

owner.get('/:businessId/staff/:staffId', async (c) => {
  const s = await staffRow(c);
  const [hours, services, timeOff] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT weekday, start_minute AS startMinute, end_minute AS endMinute FROM weekly_hours
        WHERE business_id = ?1 AND staff_id = ?2 ORDER BY weekday, start_minute`,
    ).bind(bid(c), s.id),
    c.env.DB.prepare(
      `SELECT x.service_id AS id FROM staff_services x JOIN services v ON v.id = x.service_id
        WHERE x.business_id = ?1 AND x.staff_id = ?2 AND v.archived_at IS NULL`,
    ).bind(bid(c), s.id),
    c.env.DB.prepare(
      `SELECT id, starts_at AS startsAt, ends_at AS endsAt, note FROM availability_exceptions
        WHERE business_id = ?1 AND staff_id = ?2 AND kind = 'closed' AND ends_at > ?3 ORDER BY starts_at`,
    ).bind(bid(c), s.id, Date.now()),
  ]);
  const h = hours?.results ?? [];
  return c.json({
    staff: { ...s, isActive: s.isActive === 1 },
    // null = works the business opening hours; [] never happens (a day off is just a missing day).
    hours: h.length ? h : null,
    // [] = performs every service.
    serviceIds: (services?.results ?? []).map((r) => r.id),
    timeOff: timeOff?.results ?? [],
  });
});

owner.put('/:businessId/staff/:staffId/hours', async (c) => {
  requireOwner(c);
  const s = await staffRow(c);
  const input = await body(
    c,
    z.union([
      z.object({ useBusinessHours: z.literal(true) }),
      WeeklyHoursInput.extend({ useBusinessHours: z.literal(false) }),
    ]),
  );
  const custom = input.useBusinessHours ? [] : input.hours;
  if (!input.useBusinessHours && custom.length === 0)
    throw new ApiError('VALIDATION_FAILED', undefined, { hours: 'required' });
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM weekly_hours WHERE business_id = ?1 AND staff_id = ?2').bind(bid(c), s.id),
    ...custom.map((h) =>
      c.env.DB.prepare(
        'INSERT INTO weekly_hours (id, business_id, staff_id, weekday, start_minute, end_minute) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
      ).bind(newId(), bid(c), s.id, h.weekday, h.startMinute, h.endMinute),
    ),
  ]);
  return c.json({ ok: true });
});

owner.put('/:businessId/staff/:staffId/services', async (c) => {
  requireOwner(c);
  const s = await staffRow(c);
  const { serviceIds } = await body(c, z.object({ serviceIds: z.array(z.string().max(64)).max(200) }));
  const ids = [...new Set(serviceIds)];
  if (ids.length) {
    const placeholders = ids.map((_, i) => `?${i + 2}`).join(',');
    const known = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM services WHERE business_id = ?1 AND archived_at IS NULL AND id IN (${placeholders})`,
    )
      .bind(bid(c), ...ids)
      .first<{ n: number }>();
    if ((known?.n ?? 0) !== ids.length)
      throw new ApiError('VALIDATION_FAILED', undefined, { serviceIds: 'invalid' });
  }
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM staff_services WHERE business_id = ?1 AND staff_id = ?2').bind(
      bid(c),
      s.id,
    ),
    ...ids.map((id) =>
      c.env.DB.prepare(
        'INSERT INTO staff_services (business_id, staff_id, service_id) VALUES (?1, ?2, ?3)',
      ).bind(bid(c), s.id, id),
    ),
  ]);
  return c.json({ ok: true });
});

owner.post('/:businessId/staff/:staffId/time-off', async (c) => {
  requireOwner(c);
  const s = await staffRow(c);
  const input = await body(c, ExceptionInput.omit({ kind: true }));
  const biz = await loadBusiness(c);
  const from = parseIsoDate(input.fromDate);
  const to = parseIsoDate(input.toDate);
  if (!from || !to || toIsoDate(to) < toIsoDate(from))
    throw new ApiError('VALIDATION_FAILED', undefined, { toDate: 'range' });
  const partial = input.startMinute != null && input.endMinute != null;
  if (
    partial &&
    (input.fromDate !== input.toDate || (input.endMinute as number) <= (input.startMinute as number))
  )
    throw new ApiError('VALIDATION_FAILED', undefined, { endMinute: 'range' });
  const startsAt = partial
    ? resolveLocal(from, input.startMinute as number, biz.timezone)
    : startOfLocalDayUtc(from, biz.timezone);
  const endsAt = partial
    ? resolveLocal(from, input.endMinute as number, biz.timezone)
    : startOfLocalDayUtc(addDays(to, 1), biz.timezone);
  if (endsAt - startsAt > 366 * 86_400_000)
    throw new ApiError('VALIDATION_FAILED', undefined, { toDate: 'range' });
  const id = newId();
  await c.env.DB.prepare(
    `INSERT INTO availability_exceptions (id, business_id, staff_id, kind, starts_at, ends_at, note, created_at)
     VALUES (?1, ?2, ?3, 'closed', ?4, ?5, ?6, ?7)`,
  )
    .bind(id, bid(c), s.id, startsAt, endsAt, input.note, Date.now())
    .run();
  return c.json({ id }, 201);
});

owner.delete('/:businessId/staff/:staffId/time-off/:exceptionId', async (c) => {
  requireOwner(c);
  const r = await c.env.DB.prepare(
    'DELETE FROM availability_exceptions WHERE id = ?1 AND business_id = ?2 AND staff_id = ?3',
  )
    .bind(c.req.param('exceptionId'), bid(c), c.req.param('staffId'))
    .run();
  if (!r.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

// A product is saved with its optional cropped photo in one write, including on first publish.
const ProductInput = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullish(),
  priceAgorot: z.number().int().min(0).max(99_999_999),
  shown: z.boolean().default(true),
  // Omitted keeps the current image, null removes it.
  photo: z
    .string()
    .min(1)
    .max((MAX_MEDIA_BYTES * 4) / 3)
    .base64()
    .nullish(),
});

owner.get('/:businessId/products', async (c) => {
  requireOwner(c);
  await ensureProductSchema(c.env.DB);
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, description, price_agorot AS priceAgorot, shown, photo_version AS photoVersion FROM products WHERE business_id = ?1 ORDER BY created_at DESC, id',
  )
    .bind(bid(c))
    .all();
  return c.json({ products: results.map((p) => ({ ...p, shown: p.shown === 1 })) });
});

async function saveProduct(c: Context<AppEnv>, productId?: string) {
  requireOwner(c);
  await ensureProductSchema(c.env.DB);
  const p = await body(c, ProductInput);
  let photo: Uint8Array | null = null;
  let mime: string | null = null;
  if (p.photo) {
    await rateLimit(c, 'media-upload', { limit: 60, windowSeconds: 3600, key: requireUser(c).id });
    photo = Uint8Array.from(atob(p.photo), (ch) => ch.charCodeAt(0));
    mime = sniff(photo);
    if (!mime || photo.length > MAX_MEDIA_BYTES)
      throw new ApiError('VALIDATION_FAILED', undefined, { photo: 'invalid' });
  }
  const id = productId ?? newId();
  const now = Date.now();
  const values = [
    id,
    bid(c),
    p.name,
    p.description || null,
    p.priceAgorot,
    Number(p.shown),
    photo,
    mime,
    photo ? now : null,
  ];
  if (productId) {
    const result =
      await c.env.DB.prepare(`UPDATE products SET name=?3, description=?4, price_agorot=?5, shown=?6,
      photo=CASE WHEN ?10 THEN photo ELSE ?7 END, mime_type=CASE WHEN ?10 THEN mime_type ELSE ?8 END,
      photo_version=CASE WHEN ?10 THEN photo_version ELSE ?9 END WHERE id=?1 AND business_id=?2`)
        .bind(...values, Number(p.photo === undefined))
        .run();
    if (!result.meta.changes) throw new ApiError('NOT_FOUND');
    return c.json({ id });
  }
  const result =
    await c.env.DB.prepare(`INSERT INTO products (id,business_id,name,description,price_agorot,shown,photo,mime_type,photo_version,created_at)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10 WHERE (SELECT COUNT(*) FROM products WHERE business_id=?2) < 100`)
      .bind(...values, now)
      .run();
  if (!result.meta.changes) throw new ApiError('BUSINESS_RULE', undefined, { products: 'limit' });
  return c.json({ id }, 201);
}

const productLimit = bodyLimit({ maxSize: 850_000, onError: (c) => errorResponse(c, 'VALIDATION_FAILED') });
owner.post('/:businessId/products', productLimit, (c) => saveProduct(c));
owner.patch('/:businessId/products/:productId', productLimit, (c) =>
  saveProduct(c, c.req.param('productId')),
);
owner.delete('/:businessId/products/:productId', async (c) => {
  requireOwner(c);
  await ensureProductSchema(c.env.DB);
  const result = await c.env.DB.prepare('DELETE FROM products WHERE id=?1 AND business_id=?2')
    .bind(c.req.param('productId'), bid(c))
    .run();
  if (!result.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

const MAX_STAFF_PHOTO_BYTES = 300 * 1024;
owner.put('/:businessId/staff/:staffId/photo', async (c) => {
  requireOwner(c);
  const user = requireUser(c);
  await rateLimit(c, 'media-upload', { limit: 60, windowSeconds: 3600, key: user.id });
  const s = await staffRow(c);
  const len = Number(c.req.header('content-length') ?? 0);
  if (len > MAX_STAFF_PHOTO_BYTES) throw new ApiError('VALIDATION_FAILED', undefined, { file: 'too_large' });
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_STAFF_PHOTO_BYTES)
    throw new ApiError('VALIDATION_FAILED', undefined, { file: 'too_large' });
  const mime = sniff(bytes);
  if (!mime) throw new ApiError('VALIDATION_FAILED', undefined, { file: 'type' });
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO staff_photos (staff_id, business_id, mime_type, byte_size, bytes, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (staff_id) DO UPDATE SET mime_type = excluded.mime_type, byte_size = excluded.byte_size,
       bytes = excluded.bytes, updated_at = excluded.updated_at`,
  )
    .bind(s.id, bid(c), mime, bytes.byteLength, bytes, now)
    .run();
  return c.json({ photoVersion: now });
});

owner.delete('/:businessId/staff/:staffId/photo', async (c) => {
  requireOwner(c);
  const s = await staffRow(c);
  await c.env.DB.prepare('DELETE FROM staff_photos WHERE staff_id = ?1 AND business_id = ?2')
    .bind(s.id, bid(c))
    .run();
  return c.json({ ok: true });
});

// ───────────── Media (stored in D1 until R2 is configured) ─────────────
const MediaKind = z.enum(['logo', 'cover', 'gallery']);
const ALLOWED_TYPES = ['image/webp', 'image/jpeg', 'image/png', 'image/avif'] as const;

function sniff(bytes: Uint8Array): (typeof ALLOWED_TYPES)[number] | null {
  const hex = [...bytes.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('89504e47')) return 'image/png';
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'image/webp';
  if (hex.slice(8, 24) === '6674797061766966') return 'image/avif';
  return null;
}

owner.post('/:businessId/media', async (c) => {
  requireOwner(c);
  const user = requireUser(c);
  await rateLimit(c, 'media-upload', { limit: 60, windowSeconds: 3600, key: user.id });
  const kind = MediaKind.safeParse(c.req.query('kind'));
  const alt = (c.req.query('alt') ?? '').trim().slice(0, 160);
  // Display hints only (they set the <img> size attributes); anything odd is dropped.
  const dim = (v: string | undefined) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 && n <= 20_000 ? n : null;
  };
  const width = dim(c.req.query('w'));
  const height = dim(c.req.query('h'));
  if (!kind.success || !alt) throw new ApiError('VALIDATION_FAILED', undefined, { alt: 'required' });
  const len = Number(c.req.header('content-length') ?? 0);
  if (len > MAX_MEDIA_BYTES) throw new ApiError('VALIDATION_FAILED', undefined, { file: 'too_large' });
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_MEDIA_BYTES)
    throw new ApiError('VALIDATION_FAILED', undefined, { file: 'too_large' });
  // Trust the bytes, not the declared Content-Type.
  const mime = sniff(bytes);
  if (!mime) throw new ApiError('VALIDATION_FAILED', undefined, { file: 'type' });
  // Replacing a gallery photo keeps its place, its visibility and the services that use it.
  const replaceId = c.req.query('replace') || null;
  // The page editor adds new gallery photos hidden; they appear once the design is published.
  const shown = c.req.query('shown') === '0' ? 0 : 1;
  let replaced: { sort_order: number; shown: number } | null = null;
  if (replaceId) {
    if (kind.data !== 'gallery')
      throw new ApiError('VALIDATION_FAILED', undefined, { replace: 'gallery_only' });
    replaced = await c.env.DB.prepare(
      `SELECT sort_order, shown FROM media WHERE id = ?1 AND business_id = ?2 AND kind = 'gallery' AND deleted_at IS NULL`,
    )
      .bind(replaceId, bid(c))
      .first<{ sort_order: number; shown: number }>();
    if (!replaced) throw new ApiError('NOT_FOUND');
  } else if (kind.data === 'gallery') {
    const n = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM media WHERE business_id = ?1 AND kind = 'gallery' AND deleted_at IS NULL`,
    )
      .bind(bid(c))
      .first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_GALLERY)
      throw new ApiError(
        'BUSINESS_RULE',
        `אפשר להציג עד ${MAX_GALLERY} תמונות בגלריה. אפשר להחליף או למחוק תמונה קיימת.`,
      );
  }
  const id = newId();
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [];
  if (kind.data !== 'gallery') {
    // Replace the previous logo/cover.
    stmts.push(
      c.env.DB.prepare(`DELETE FROM media WHERE business_id = ?1 AND kind = ?2`).bind(bid(c), kind.data),
    );
  }
  stmts.push(
    c.env.DB.prepare(
      `INSERT INTO media (id, business_id, kind, r2_key, mime_type, byte_size, width, height, alt_he, sort_order, created_at, shown)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM media WHERE business_id = ?2 AND kind = ?3), ?10, ?11)`,
    ).bind(id, bid(c), kind.data, `d1:${id}`, mime, bytes.byteLength, width, height, alt, now, shown),
    c.env.DB.prepare('INSERT INTO media_blobs (media_id, business_id, bytes) VALUES (?1, ?2, ?3)').bind(
      id,
      bid(c),
      bytes,
    ),
  );
  if (replaceId && replaced) {
    stmts.push(
      c.env.DB.prepare(
        'UPDATE media SET sort_order = ?3, shown = ?4 WHERE id = ?1 AND business_id = ?2',
      ).bind(id, bid(c), replaced.sort_order, replaced.shown),
      c.env.DB.prepare(
        'UPDATE services SET image_media_id = ?3 WHERE business_id = ?1 AND image_media_id = ?2',
      ).bind(bid(c), replaceId, id),
      c.env.DB.prepare('DELETE FROM media WHERE id = ?1 AND business_id = ?2').bind(replaceId, bid(c)),
      // A saved draft keeps the photo's place too. Ids are UUIDs, so the quoted swap is exact.
      c.env.DB.prepare(
        `UPDATE business_profiles SET page_draft_json = replace(page_draft_json, ?2, ?3)
          WHERE business_id = ?1 AND page_draft_json IS NOT NULL`,
      ).bind(bid(c), JSON.stringify(replaceId), JSON.stringify(id)),
    );
  }
  if (kind.data === 'logo')
    stmts.push(
      c.env.DB.prepare('UPDATE business_profiles SET logo_media_id = ?2 WHERE business_id = ?1').bind(
        bid(c),
        id,
      ),
    );
  if (kind.data === 'cover')
    stmts.push(
      c.env.DB.prepare('UPDATE business_profiles SET cover_media_id = ?2 WHERE business_id = ?1').bind(
        bid(c),
        id,
      ),
    );
  await c.env.DB.batch(stmts);
  return c.json({ id, kind: kind.data }, 201);
});

owner.delete('/:businessId/media/:mediaId', async (c) => {
  requireOwner(c);
  const r = await c.env.DB.prepare('DELETE FROM media WHERE id = ?1 AND business_id = ?2')
    .bind(c.req.param('mediaId'), bid(c))
    .run();
  if (!r.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

// ───────────── Page design (theme + shown gallery), draft and publish ─────────────
async function galleryIds(c: Context<AppEnv>): Promise<Set<string>> {
  const rows = await c.env.DB.prepare(
    `SELECT id FROM media WHERE business_id = ?1 AND kind = 'gallery' AND deleted_at IS NULL`,
  )
    .bind(bid(c))
    .all<{ id: string }>();
  return new Set(rows.results.map((r) => r.id));
}

/** Only the business's own live gallery photos, each once. */
async function checkGallery(c: Context<AppEnv>, ids: string[]) {
  const own = await galleryIds(c);
  if (new Set(ids).size !== ids.length || ids.some((id) => !own.has(id)))
    throw new ApiError('VALIDATION_FAILED', undefined, { gallery: 'invalid' });
}

owner.get('/:businessId/page-design', async (c) => {
  const [profile, media] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      'SELECT theme_json, page_draft_json, page_draft_updated_at FROM business_profiles WHERE business_id = ?1',
    ).bind(bid(c)),
    c.env.DB.prepare(
      `SELECT id FROM media WHERE business_id = ?1 AND kind = 'gallery' AND deleted_at IS NULL AND shown = 1 ORDER BY sort_order, created_at`,
    ).bind(bid(c)),
  ]);
  const p = profile?.results?.[0] as
    | { theme_json: string | null; page_draft_json: string | null; page_draft_updated_at: number | null }
    | undefined;
  const own = await galleryIds(c);
  let draft: PageDesignInput | null = null;
  if (p?.page_draft_json) {
    try {
      const parsed = PageDesignInput.safeParse(JSON.parse(p.page_draft_json));
      // Photos deleted since the draft was saved simply drop out of it.
      if (parsed.success)
        draft = { ...parsed.data, gallery: parsed.data.gallery.filter((id) => own.has(id)) };
    } catch {
      draft = null;
    }
  }
  return c.json({
    published: {
      theme: parseTheme(p?.theme_json),
      gallery: ((media?.results ?? []) as { id: string }[]).map((m) => m.id).slice(0, GALLERY_LIMIT),
    },
    draft,
    draftUpdatedAt: draft ? (p?.page_draft_updated_at ?? null) : null,
  });
});

owner.put('/:businessId/page-design/draft', async (c) => {
  requireOwner(c);
  const input = await body(c, PageDesignInput);
  await checkGallery(c, input.gallery);
  const now = Date.now();
  await c.env.DB.prepare(
    'UPDATE business_profiles SET page_draft_json = ?2, page_draft_updated_at = ?3, updated_at = ?3 WHERE business_id = ?1',
  )
    .bind(bid(c), JSON.stringify(input), now)
    .run();
  return c.json({ ok: true, draftUpdatedAt: now });
});

owner.delete('/:businessId/page-design/draft', async (c) => {
  requireOwner(c);
  await c.env.DB.prepare(
    'UPDATE business_profiles SET page_draft_json = NULL, page_draft_updated_at = NULL WHERE business_id = ?1',
  )
    .bind(bid(c))
    .run();
  return c.json({ ok: true });
});

owner.post('/:businessId/page-design/publish', async (c) => {
  requireOwner(c);
  const user = requireUser(c);
  const input = await body(c, PageDesignInput);
  await checkGallery(c, input.gallery);
  const now = Date.now();
  const id = bid(c);
  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      'UPDATE business_profiles SET theme_json = ?2, page_draft_json = NULL, page_draft_updated_at = NULL, updated_at = ?3 WHERE business_id = ?1',
    ).bind(id, JSON.stringify(input.theme), now),
    // Shown photos first, in the chosen order; hidden ones keep their relative order after them.
    c.env.DB.prepare(
      `UPDATE media SET shown = 0, sort_order = 100 + (
         SELECT COUNT(*) FROM media m2 WHERE m2.business_id = media.business_id AND m2.kind = 'gallery'
            AND (m2.sort_order < media.sort_order OR (m2.sort_order = media.sort_order AND m2.id < media.id)))
        WHERE business_id = ?1 AND kind = 'gallery'`,
    ).bind(id),
    ...input.gallery.map((mediaId, i) =>
      c.env.DB.prepare(
        `UPDATE media SET shown = 1, sort_order = ?3 WHERE id = ?1 AND business_id = ?2 AND kind = 'gallery'`,
      ).bind(mediaId, id, i),
    ),
    auditStmt(c.env.DB, 'business.page_design_publish', {
      actorUserId: user.id,
      businessId: id,
      targetType: 'business',
      targetId: id,
    }),
  ];
  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

// ───────────── Overview ─────────────
/** Page performance: anonymous daily counters only (see lib/analytics.ts). */
owner.get('/:businessId/analytics', async (c) => {
  const days = Number(c.req.query('days')) === 7 ? 7 : Number(c.req.query('days')) === 90 ? 90 : 30;
  return c.json({ analytics: await summarize(c.env.DB, bid(c), days, Date.now()) });
});

owner.get('/:businessId/overview', async (c) => {
  const biz = await loadBusiness(c);
  const now = Date.now();
  const today = getZonedParts(now, biz.timezone);
  const todayStart = startOfLocalDayUtc(today, biz.timezone);
  const todayEnd = startOfLocalDayUtc(addDays(today, 1), biz.timezone);
  const weekStartDate = startOfWeek(today);
  const weekStart = startOfLocalDayUtc(weekStartDate, biz.timezone);
  const weekEnd = startOfLocalDayUtc(addDays(weekStartDate, 7), biz.timezone);
  // The overview's day strip: how many bookings each of the next seven local days holds.
  const stripDates = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const stripStarts = stripDates.map((d) => startOfLocalDayUtc(d, biz.timezone));
  const stripEnd = startOfLocalDayUtc(addDays(today, 7), biz.timezone);
  const [todayRows, upcoming, week, stripRows, requests] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT b.id, b.starts_at AS startsAt, b.ends_at AS endsAt, b.status, b.service_name AS serviceName,
              b.price_agorot AS priceAgorot, b.staff_id AS staffId, c.name AS customerName, c.phone_e164 AS customerPhone
         FROM bookings b JOIN customers c ON c.id = b.customer_id
        WHERE b.business_id = ?1 AND b.starts_at >= ?2 AND b.starts_at < ?3 ORDER BY b.starts_at`,
    ).bind(biz.id, todayStart, todayEnd),
    c.env.DB.prepare(
      `SELECT b.id, b.starts_at AS startsAt, b.ends_at AS endsAt, b.service_name AS serviceName,
              c.name AS customerName, c.phone_e164 AS customerPhone
         FROM bookings b JOIN customers c ON c.id = b.customer_id
        WHERE b.business_id = ?1 AND b.status = 'confirmed' AND b.ends_at > ?2 AND (b.starts_at < ?3 OR b.starts_at >= ?4)
        ORDER BY b.starts_at LIMIT 6`,
    ).bind(biz.id, now, todayStart, todayEnd),
    c.env.DB.prepare(
      `SELECT
         SUM(CASE WHEN status != 'canceled' THEN 1 ELSE 0 END) AS booked,
         SUM(CASE WHEN status = 'canceled' THEN 1 ELSE 0 END) AS canceled,
         SUM(CASE WHEN status IN ('confirmed','completed') THEN price_agorot ELSE 0 END) AS estimate
         FROM bookings WHERE business_id = ?1 AND starts_at >= ?2 AND starts_at < ?3`,
    ).bind(biz.id, weekStart, weekEnd),
    c.env.DB.prepare(
      `SELECT starts_at AS startsAt FROM bookings
        WHERE business_id = ?1 AND status != 'canceled' AND starts_at >= ?2 AND starts_at < ?3`,
    ).bind(biz.id, todayStart, stripEnd),
    // Requests that wait for the owner's yes (manual approval), soonest first.
    c.env.DB.prepare(
      `SELECT r.id, r.starts_at AS startsAt, r.ends_at AS endsAt, r.service_name AS serviceName,
              r.price_agorot AS priceAgorot, r.staff_id AS staffId, r.customer_note AS note, r.expires_at AS expiresAt,
              c.name AS customerName, c.phone_e164 AS customerPhone
         FROM booking_requests r JOIN customers c ON c.id = r.customer_id
        WHERE r.business_id = ?1 AND r.status = 'pending' AND r.expires_at > ?2
        ORDER BY r.starts_at LIMIT 20`,
    ).bind(biz.id, now),
  ]);
  const days = stripDates.map((d, i) => {
    const from = stripStarts[i] as number;
    const until = i + 1 < stripStarts.length ? (stripStarts[i + 1] as number) : stripEnd;
    const count = (stripRows?.results ?? []).filter((r) => {
      const t = r.startsAt as number;
      return t >= from && t < until;
    }).length;
    return { date: toIsoDate(d), count };
  });
  const [free, counts] = await Promise.all([
    freeTimeOnDate(c.env.DB, biz, today, now),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM bookings WHERE business_id = ?1 AND status = 'confirmed' AND starts_at >= ?2`,
    )
      .bind(biz.id, now)
      .first<{ n: number }>(),
  ]);
  const w = (week?.results?.[0] ?? {}) as {
    booked: number | null;
    canceled: number | null;
    estimate: number | null;
  };
  return c.json({
    timezone: biz.timezone,
    slug: biz.slug,
    status: biz.status,
    today: todayRows?.results ?? [],
    upcoming: upcoming?.results ?? [],
    week: { booked: w.booked ?? 0, canceled: w.canceled ?? 0, estimateAgorot: w.estimate ?? 0 },
    upcomingCount: counts?.n ?? 0,
    free,
    days,
    requests: requests?.results ?? [],
  });
});

// ───────────── Booking requests (manual approval) ─────────────
owner.post('/:businessId/requests/:requestId/approve', async (c) => {
  const user = requireUser(c);
  const biz = await loadBusiness(c);
  const r = await approveRequest(c.env, biz, c.req.param('requestId'), user.id);
  defer(c, processOutbox(c.env, 10));
  return c.json({ ok: true, bookingId: r.bookingId });
});

owner.post('/:businessId/requests/:requestId/decline', async (c) => {
  const user = requireUser(c);
  await closeRequest(c.env, bid(c), c.req.param('requestId'), 'declined', user.id);
  defer(c, processOutbox(c.env, 10));
  return c.json({ ok: true });
});

// ───────────── Calendar & bookings ─────────────
const RangeQuery = z.object({ from: z.coerce.number().int(), to: z.coerce.number().int() });

owner.get('/:businessId/calendar', async (c) => {
  const q = RangeQuery.safeParse(c.req.query());
  if (!q.success || q.data.to <= q.data.from || q.data.to - q.data.from > 45 * 86_400_000)
    throw new ApiError('VALIDATION_FAILED');
  const biz = await loadBusiness(c);
  const [bookings, blocks, hours, exceptions] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT b.id, b.starts_at AS startsAt, b.ends_at AS endsAt, b.status, b.service_name AS serviceName, b.staff_id AS staffId,
              b.price_agorot AS priceAgorot, b.source, c.name AS customerName, c.phone_e164 AS customerPhone
         FROM bookings b JOIN customers c ON c.id = b.customer_id
        WHERE b.business_id = ?1 AND b.starts_at < ?3 AND b.ends_at > ?2 ORDER BY b.starts_at`,
    ).bind(biz.id, q.data.from, q.data.to),
    c.env.DB.prepare(
      `SELECT id, staff_id AS staffId, starts_at AS startsAt, ends_at AS endsAt, reason FROM calendar_blocks
        WHERE business_id = ?1 AND starts_at < ?3 AND ends_at > ?2 ORDER BY starts_at`,
    ).bind(biz.id, q.data.from, q.data.to),
    c.env.DB.prepare(
      `SELECT weekday, start_minute AS startMinute, end_minute AS endMinute FROM weekly_hours WHERE business_id = ?1 AND staff_id IS NULL`,
    ).bind(biz.id),
    c.env.DB.prepare(
      `SELECT kind, starts_at AS startsAt, ends_at AS endsAt, note FROM availability_exceptions WHERE business_id = ?1 AND starts_at < ?3 AND ends_at > ?2`,
    ).bind(biz.id, q.data.from, q.data.to),
  ]);
  return c.json({
    timezone: biz.timezone,
    bookings: bookings?.results ?? [],
    blocks: blocks?.results ?? [],
    hours: hours?.results ?? [],
    exceptions: exceptions?.results ?? [],
  });
});

owner.get('/:businessId/bookings', async (c) => {
  const q = z
    .object({
      scope: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
      status: z.enum(['confirmed', 'canceled', 'completed', 'no_show']).optional(),
      q: z.string().trim().max(60).optional(),
      offset: z.coerce.number().int().min(0).max(10_000).default(0),
    })
    .safeParse(c.req.query());
  if (!q.success) throw new ApiError('VALIDATION_FAILED');
  const now = Date.now();
  const search = q.data.q ? `%${q.data.q.replace(/[%_]/g, '')}%` : null;
  const digits = q.data.q?.replace(/\D/g, '') ?? '';
  const phoneLike = digits.length >= 3 ? `%${digits.replace(/^0/, '')}%` : null;
  const { results } = await c.env.DB.prepare(
    `SELECT b.id, b.confirmation_code AS code, b.starts_at AS startsAt, b.ends_at AS endsAt, b.status, b.source,
            b.service_name AS serviceName, b.price_agorot AS priceAgorot, c.id AS customerId, c.name AS customerName, c.phone_e164 AS customerPhone
       FROM bookings b JOIN customers c ON c.id = b.customer_id
      WHERE b.business_id = ?1
        AND (?2 = 'all' OR (?2 = 'upcoming' AND b.starts_at >= ?3) OR (?2 = 'past' AND b.starts_at < ?3))
        AND (?4 IS NULL OR b.status = ?4)
        AND (?5 IS NULL OR c.name LIKE ?5 OR (?6 IS NOT NULL AND c.phone_e164 LIKE ?6))
      ORDER BY CASE WHEN ?2 = 'past' THEN -b.starts_at ELSE b.starts_at END
      LIMIT 50 OFFSET ?7`,
  )
    .bind(bid(c), q.data.scope, now, q.data.status ?? null, search, phoneLike, q.data.offset)
    .all();
  return c.json({ bookings: results });
});

owner.get('/:businessId/bookings/:bookingId', async (c) => {
  const [booking, events] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT b.id, b.confirmation_code AS code, b.starts_at AS startsAt, b.ends_at AS endsAt, b.status, b.source, b.staff_id AS staffId,
              b.service_id AS serviceId, b.service_name AS serviceName, b.price_agorot AS priceAgorot, b.duration_minutes AS durationMinutes,
              b.customer_note AS customerNote, b.canceled_by AS canceledBy, b.created_at AS createdAt,
              c.id AS customerId, c.name AS customerName, c.phone_e164 AS customerPhone, c.email AS customerEmail
         FROM bookings b JOIN customers c ON c.id = b.customer_id WHERE b.id = ?1 AND b.business_id = ?2`,
    ).bind(c.req.param('bookingId'), bid(c)),
    c.env.DB.prepare(
      `SELECT type, actor_type AS actorType, data_json AS data, created_at AS createdAt FROM booking_events WHERE booking_id = ?1 AND business_id = ?2 ORDER BY created_at`,
    ).bind(c.req.param('bookingId'), bid(c)),
  ]);
  const b = booking?.results?.[0];
  if (!b) throw new ApiError('NOT_FOUND');
  return c.json({ booking: b, events: events?.results ?? [] });
});

async function bookingRow(c: Context<AppEnv>): Promise<BookingRow> {
  const b = await c.env.DB.prepare(
    `SELECT ${BOOKING_ROW_COLUMNS} FROM bookings WHERE id = ?1 AND business_id = ?2`,
  )
    .bind(c.req.param('bookingId'), bid(c))
    .first<BookingRow>();
  if (!b) throw new ApiError('NOT_FOUND');
  return b;
}

owner.get('/:businessId/availability', async (c) => {
  const q = z
    .object({
      serviceId: z.string().max(64),
      date: z.string(),
      staffId: z.string().max(64).optional(),
      excludeBookingId: z.string().max(64).optional(),
    })
    .safeParse(c.req.query());
  const date = q.success ? parseIsoDate(q.data.date) : null;
  if (!q.success || !date) throw new ApiError('VALIDATION_FAILED');
  const biz = await loadBusiness(c);
  let service = await loadService(c.env.DB, biz.id, q.data.serviceId, false);
  let serviceIds = [service.id];
  let staffFilter = q.data.staffId ?? null;
  if (q.data.excludeBookingId) {
    // Rescheduling: offer what the reschedule will actually reserve, i.e. the booking's own
    // timing snapshot on its assigned staff member (unless another one is asked for).
    const booking = await c.env.DB.prepare(
      `SELECT ${BOOKING_ROW_COLUMNS} FROM bookings WHERE id = ?1 AND business_id = ?2`,
    )
      .bind(q.data.excludeBookingId, biz.id)
      .first<BookingRow>();
    if (!booking) throw new ApiError('NOT_FOUND');
    const bookedServices = bookingServiceIds(booking);
    if (bookedServices.length > 1) {
      if (booking.service_id !== service.id) throw new ApiError('VALIDATION_FAILED');
      serviceIds = bookedServices;
    }
    service = withBookingTiming(service, booking);
    staffFilter ??= booking.staff_id;
  }
  const staff = await eligibleStaffForAll(c.env.DB, biz.id, serviceIds, staffFilter);
  const slots = await computeSlots(
    c.env.DB,
    biz,
    service,
    staff.map((s) => s.id),
    [date],
    Date.now(),
    {
      excludeBookingId: q.data.excludeBookingId ?? null,
      ignoreLead: true,
    },
  );
  return c.json({ slots: slots.get(toIsoDate(date)) ?? [] });
});

/** Owner-created booking: conflicts are always refused; opening hours can be overridden explicitly. */
owner.post('/:businessId/bookings', async (c) => {
  const user = requireUser(c);
  const input = await body(c, ManualBookingInput);
  const biz = await loadBusiness(c);
  const service = await loadService(c.env.DB, biz.id, input.serviceId, false);
  const staff = await eligibleStaff(c.env.DB, biz.id, service.id, input.staffId ?? null);
  if (staff.length === 0) throw new ApiError('VALIDATION_FAILED', undefined, { staffId: 'invalid' });
  let staffId = staff[0]?.id as string;
  if (!input.allowOutsideHours) {
    const date = getZonedParts(input.startsAt, biz.timezone);
    const slots = await computeSlots(
      c.env.DB,
      biz,
      service,
      staff.map((s) => s.id),
      [date],
      Date.now(),
      { ignoreLead: true },
    );
    const slot = slots.get(toIsoDate(date))?.find((s) => s.startsAt === input.startsAt);
    if (!slot) throw new ApiError('SLOT_TAKEN');
    staffId = slot.staffIds[0] as string;
  }
  let customerId = input.customerId ?? null;
  if (customerId) {
    const exists = await c.env.DB.prepare('SELECT 1 FROM customers WHERE id = ?1 AND business_id = ?2')
      .bind(customerId, biz.id)
      .first();
    if (!exists) throw new ApiError('NOT_FOUND');
  } else {
    if (!input.name || !input.phone) {
      throw new ApiError(
        'VALIDATION_FAILED',
        undefined,
        input.name ? { phone: 'required' } : { name: 'required' },
      );
    }
    customerId = await upsertCustomer(c.env.DB, biz.id, {
      name: input.name,
      phone: input.phone,
      email: null,
    });
  }
  if (input.startsAt % 300_000 !== 0)
    throw new ApiError('VALIDATION_FAILED', undefined, { startsAt: 'alignment' });
  const created = await createBooking(c.env.DB, {
    business: biz,
    service,
    staffId,
    startsAt: input.startsAt,
    customerId,
    source: 'manual',
    note: input.note,
    idempotencyKey: null,
    actorUserId: user.id,
    // A customer with an email gets the confirmation with a manage link, when links can be derived.
    manageToken: manageLinksDerivable(c.env) ? await issueManageToken(c.env) : null,
  });
  defer(c, processOutbox(c.env, 10));
  return c.json({ id: created.id, code: created.code }, 201);
});

owner.post('/:businessId/bookings/:bookingId/reschedule', async (c) => {
  const user = requireUser(c);
  const input = await body(c, RescheduleInput);
  const booking = await bookingRow(c);
  if (input.startsAt % 300_000 !== 0)
    throw new ApiError('VALIDATION_FAILED', undefined, { startsAt: 'alignment' });
  const staffId = input.staffId ?? booking.staff_id;
  const staff = await c.env.DB.prepare(
    'SELECT id FROM staff WHERE id = ?1 AND business_id = ?2 AND archived_at IS NULL',
  )
    .bind(staffId, bid(c))
    .first();
  if (!staff) throw new ApiError('VALIDATION_FAILED', undefined, { staffId: 'invalid' });
  await rescheduleBooking(c.env.DB, booking, input.startsAt, staffId, { type: 'user', userId: user.id });
  defer(c, processOutbox(c.env, 10));
  return c.json({ ok: true });
});

owner.post('/:businessId/bookings/:bookingId/status', async (c) => {
  const user = requireUser(c);
  const { status } = await body(c, StatusInput);
  const booking = await bookingRow(c);
  if (status === 'canceled') {
    await cancelBooking(c.env.DB, booking, 'business', user.id);
    defer(c, processOutbox(c.env, 10));
    return c.json({ ok: true });
  }
  if (booking.status !== 'confirmed' && booking.status !== 'completed' && booking.status !== 'no_show')
    throw new ApiError('BUSINESS_RULE');
  await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE bookings SET status = ?3, updated_at = ?4 WHERE id = ?1 AND business_id = ?2',
    ).bind(booking.id, bid(c), status, Date.now()),
    eventStmt(c.env.DB, bid(c), booking.id, status, 'user', user.id),
  ]);
  return c.json({ ok: true });
});

// ───────────── Blocked time ─────────────
owner.post('/:businessId/blocks', async (c) => {
  const user = requireUser(c);
  const input = await body(c, BlockInput);
  if (input.endsAt <= input.startsAt || input.endsAt - input.startsAt > 14 * 86_400_000)
    throw new ApiError('VALIDATION_FAILED', undefined, { endsAt: 'range' });
  if (input.startsAt % 300_000 !== 0 || input.endsAt % 300_000 !== 0)
    throw new ApiError('VALIDATION_FAILED', undefined, { startsAt: 'alignment' });
  const staffRows = input.staffId
    ? await c.env.DB.prepare(
        'SELECT id FROM staff WHERE id = ?1 AND business_id = ?2 AND archived_at IS NULL',
      )
        .bind(input.staffId, bid(c))
        .all<{ id: string }>()
    : await c.env.DB.prepare(
        'SELECT id FROM staff WHERE business_id = ?1 AND is_active = 1 AND archived_at IS NULL',
      )
        .bind(bid(c))
        .all<{ id: string }>();
  if (staffRows.results.length === 0)
    throw new ApiError('VALIDATION_FAILED', undefined, { staffId: 'invalid' });
  const ticks = occupiedTicks(input.startsAt, input.endsAt);
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [];
  const ids: string[] = [];
  for (const s of staffRows.results) {
    const id = newId();
    ids.push(id);
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO calendar_blocks (id, business_id, staff_id, starts_at, ends_at, reason, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      ).bind(id, bid(c), s.id, input.startsAt, input.endsAt, input.reason, user.id, now),
    );
    for (let i = 0; i < ticks.length; i += 25) {
      const chunk = ticks.slice(i, i + 25);
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO booking_reservations (business_id, resource_id, tick, block_id) VALUES ${chunk.map((_, j) => `(?1, ?2, ?${j + 4}, ?3)`).join(',')}`,
        ).bind(bid(c), s.id, id, ...chunk),
      );
    }
  }
  try {
    await c.env.DB.batch(stmts);
  } catch (err) {
    if (String(err).includes('UNIQUE constraint failed')) throw new ApiError('CONFLICT');
    throw err;
  }
  return c.json({ ids }, 201);
});

owner.delete('/:businessId/blocks/:blockId', async (c) => {
  const blockId = c.req.param('blockId');
  const block = await c.env.DB.prepare('SELECT id FROM calendar_blocks WHERE id = ?1 AND business_id = ?2')
    .bind(blockId, bid(c))
    .first();
  if (!block) throw new ApiError('NOT_FOUND');
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM booking_reservations WHERE block_id = ?1 AND business_id = ?2').bind(
      blockId,
      bid(c),
    ),
    c.env.DB.prepare('DELETE FROM calendar_blocks WHERE id = ?1 AND business_id = ?2').bind(blockId, bid(c)),
  ]);
  return c.json({ ok: true });
});

// ───────────── Customers ─────────────
owner.get('/:businessId/customers', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  const search = q ? `%${q.replace(/[%_]/g, '')}%` : null;
  const digits = q.replace(/\D/g, '');
  const phoneLike = digits.length >= 3 ? `%${digits.replace(/^0/, '')}%` : null;
  const filter = z.enum(['all', 'upcoming', 'recent', 'inactive']).catch('all').parse(c.req.query('f'));
  const now = Date.now();
  const DAY = 86_400_000;
  // upcoming: has a confirmed booking ahead · recent: visited in the last 60 days ·
  // inactive: visited before, but not in 90 days and nothing booked.
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM (
       SELECT c.id, c.name, c.phone_e164 AS phone, c.email,
              (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.business_id = c.business_id
                 AND b.status IN ('confirmed','completed') AND b.starts_at < ?4) AS visits,
              (SELECT MAX(starts_at) FROM bookings b WHERE b.customer_id = c.id AND b.business_id = c.business_id
                 AND b.status IN ('confirmed','completed') AND b.starts_at < ?4) AS lastVisit,
              (SELECT MIN(starts_at) FROM bookings b WHERE b.customer_id = c.id AND b.business_id = c.business_id
                 AND b.status = 'confirmed' AND b.starts_at >= ?4) AS nextVisit
         FROM customers c
        WHERE c.business_id = ?1 AND c.deleted_at IS NULL
          AND (?2 IS NULL OR c.name LIKE ?2 OR (?3 IS NOT NULL AND c.phone_e164 LIKE ?3) OR c.email LIKE ?2))
      WHERE ?5 = 'all'
         OR (?5 = 'upcoming' AND nextVisit IS NOT NULL)
         OR (?5 = 'recent' AND lastVisit >= ?6)
         OR (?5 = 'inactive' AND nextVisit IS NULL AND lastVisit IS NOT NULL AND lastVisit < ?7)
      ORDER BY CASE WHEN ?5 = 'upcoming' THEN nextVisit END, CASE WHEN ?5 IN ('recent','inactive') THEN -lastVisit END, name
      LIMIT 200`,
  )
    .bind(bid(c), search, phoneLike, now, filter, now - 60 * DAY, now - 90 * DAY)
    .all();
  return c.json({ customers: results });
});

owner.get('/:businessId/customers/:customerId', async (c) => {
  const [customer, bookings] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(
      `SELECT id, name, phone_e164 AS phone, email, notes, created_at AS createdAt FROM customers WHERE id = ?1 AND business_id = ?2 AND deleted_at IS NULL`,
    ).bind(c.req.param('customerId'), bid(c)),
    c.env.DB.prepare(
      `SELECT id, starts_at AS startsAt, ends_at AS endsAt, status, service_name AS serviceName, price_agorot AS priceAgorot FROM bookings
        WHERE customer_id = ?1 AND business_id = ?2 ORDER BY starts_at DESC LIMIT 100`,
    ).bind(c.req.param('customerId'), bid(c)),
  ]);
  const row = customer?.results?.[0];
  if (!row) throw new ApiError('NOT_FOUND');
  return c.json({ customer: row, bookings: bookings?.results ?? [] });
});

owner.patch('/:businessId/customers/:customerId/notes', async (c) => {
  const { notes } = await body(c, CustomerNotesInput);
  const r = await c.env.DB.prepare(
    'UPDATE customers SET notes = ?3, updated_at = ?4 WHERE id = ?1 AND business_id = ?2 AND deleted_at IS NULL',
  )
    .bind(c.req.param('customerId'), bid(c), notes, Date.now())
    .run();
  if (!r.meta.changes) throw new ApiError('NOT_FOUND');
  return c.json({ ok: true });
});

// ───────────── In-app notifications ─────────────
owner.get('/:businessId/notifications', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT n.id, n.type, n.title, n.booking_id AS bookingId, n.read_at AS readAt, n.created_at AS createdAt,
            COALESCE(CASE WHEN json_valid(n.body) THEN json_extract(n.body, '$.startsAt') END, b.starts_at) AS startsAt,
            COALESCE(b.service_name, r.service_name) AS serviceName, COALESCE(cu.name, rc.name) AS customerName
       FROM notifications n
       LEFT JOIN bookings b ON b.id = n.booking_id
       LEFT JOIN customers cu ON cu.id = b.customer_id
       LEFT JOIN booking_requests r ON n.type = 'booking_requested' AND json_valid(n.body)
            AND r.id = json_extract(n.body, '$.requestId') AND r.business_id = n.business_id
       LEFT JOIN customers rc ON rc.id = r.customer_id
      WHERE n.business_id = ?1 AND (n.user_id IS NULL OR n.user_id = ?2)
      ORDER BY n.created_at DESC LIMIT 50`,
  )
    .bind(bid(c), requireUser(c).id)
    .all();
  const unread = await c.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM notifications WHERE business_id = ?1 AND read_at IS NULL',
  )
    .bind(bid(c))
    .first<{ n: number }>();
  return c.json({ notifications: results, unread: unread?.n ?? 0 });
});

owner.post('/:businessId/notifications/:notificationId/read', async (c) => {
  await c.env.DB.prepare(
    'UPDATE notifications SET read_at = ?3 WHERE id = ?1 AND business_id = ?2 AND read_at IS NULL',
  )
    .bind(c.req.param('notificationId'), bid(c), Date.now())
    .run();
  return c.json({ ok: true });
});

owner.post('/:businessId/notifications/read', async (c) => {
  await c.env.DB.prepare('UPDATE notifications SET read_at = ?2 WHERE business_id = ?1 AND read_at IS NULL')
    .bind(bid(c), Date.now())
    .run();
  return c.json({ ok: true });
});

/** Helper for the calendar UI: list of local dates as ISO strings for a week. */
export function weekDates(start: LocalDate): string[] {
  return Array.from({ length: 7 }, (_, i) => toIsoDate(addDays(start, i)));
}
