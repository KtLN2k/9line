import {
  addDays,
  formatPrice,
  getZonedParts,
  type LocalDate,
  normalizeIsraeliPhone,
  PublicBookingInput,
  parseIsoDate,
  ReportInput,
  RescheduleInput,
  toIsoDate,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { externalAdsOn } from '../lib/adsense';
import { countStmt, deviceOf } from '../lib/analytics';
import { bookingEmailEnabled } from '../lib/booking-email';
import {
  BOOKING_ROW_COLUMNS,
  type BookingBusiness,
  type BookingRow,
  BUSINESS_COLUMNS,
  bookingServiceIds,
  cancelBooking,
  computeSlots,
  createBooking,
  eligibleStaffForAll,
  loadCombinedService,
  loadService,
  rescheduleBooking,
  upsertCustomer,
  withBookingTiming,
} from '../lib/bookings';
import { getPublishedBusiness } from '../lib/businesses';
import { newId, sha256 } from '../lib/crypto';
import { emailConfigured } from '../lib/email';
import { ApiError, errorResponse } from '../lib/errors';
import { body, clientIp, defer, isLocalEnv } from '../lib/http';
import { bookingIcs } from '../lib/ics';
import { issueManageToken, manageLinksDerivable, pendingManageToken } from '../lib/manage-link';
import { hasMyBookingsViewKey } from '../lib/my-bookings-view';
import { processOutbox } from '../lib/notify';
import { rateLimit } from '../lib/ratelimit';
import { closeRequest, createRequest, requestForToken } from '../lib/requests';
import { checkSmsCode, isIsraeliMobile, sendSmsCode, smsConfigured } from '../lib/sms';
import type { AppEnv } from '../lib/types';

export const publicApi = new Hono<AppEnv>();

const MAX_DAYS = 14;

async function bookableBusiness(
  c: Context<AppEnv>,
  slug: string,
): Promise<BookingBusiness & { is_demo: number }> {
  const b = await c.env.DB.prepare(
    `SELECT ${BUSINESS_COLUMNS}, is_demo FROM businesses WHERE slug = ?1 AND status = 'published'`,
  )
    .bind(slug.toLowerCase())
    .first<BookingBusiness & { is_demo: number }>();
  if (!b) throw new ApiError('NOT_FOUND');
  return b;
}

function dateRange(from: LocalDate, days: number): LocalDate[] {
  return Array.from({ length: days }, (_, i) => addDays(from, i));
}

function slotsJson(map: Map<string, { startsAt: number; staffIds: string[] }[]>) {
  return [...map.entries()].map(([date, slots]) => ({ date, slots }));
}

publicApi.get('/businesses/:slug', async (c) => {
  const user = c.get('user');
  const business = await getPublishedBusiness(c.env.DB, c.req.param('slug'), user?.id ?? null);
  if (!business) return errorResponse(c, 'NOT_FOUND');
  // Responses can differ per viewer (draft preview), so they must not be shared by caches.
  c.header('Cache-Control', user ? 'private, no-store' : 'public, max-age=30');
  c.header('Vary', 'Cookie');
  return c.json({ business });
});

publicApi.get('/businesses/:slug/availability', async (c) => {
  await rateLimit(c, 'availability', { limit: 240, windowSeconds: 300 });
  const q = z
    .object({
      serviceId: z.string().max(64),
      /** Comma-separated add-on service ids, for a combined visit. */
      addOnIds: z.string().max(200).optional(),
      staffId: z.string().max(64).optional(),
      from: z.string(),
      days: z.coerce.number().int().min(1).max(MAX_DAYS).default(7),
    })
    .safeParse(c.req.query());
  const from = q.success ? parseIsoDate(q.data.from) : null;
  if (!q.success || !from) throw new ApiError('VALIDATION_FAILED');
  const biz = await bookableBusiness(c, c.req.param('slug'));
  if (!biz.booking_enabled || biz.is_demo) throw new ApiError('BUSINESS_RULE', he.business.bookingSoon);
  const addOnIds = (q.data.addOnIds ?? '').split(',').filter(Boolean);
  const { service, ids } = await loadCombinedService(c.env.DB, biz.id, q.data.serviceId, addOnIds);
  const staff = await eligibleStaffForAll(c.env.DB, biz.id, ids, q.data.staffId ?? null);
  const now = Date.now();
  // Never earlier than the business's "today".
  const today = getZonedParts(now, biz.timezone);
  const start = toIsoDate(from) < toIsoDate(today) ? today : from;
  const slots = await computeSlots(
    c.env.DB,
    biz,
    service,
    staff.map((s) => s.id),
    dateRange(start, q.data.days),
    now,
  );
  c.header('Cache-Control', 'no-store');
  return c.json({ timezone: biz.timezone, days: slotsJson(slots) });
});

publicApi.post('/businesses/:slug/bookings', async (c) => {
  await rateLimit(c, 'booking-ip', { limit: 20, windowSeconds: 3600 });
  const input = await body(c, PublicBookingInput);
  await rateLimit(c, 'booking-phone', { limit: 6, windowSeconds: 3600, key: input.phone });
  const biz = await bookableBusiness(c, c.req.param('slug'));
  if (!biz.booking_enabled || biz.is_demo) throw new ApiError('BUSINESS_RULE', he.business.bookingSoon);
  const { service, ids } = await loadCombinedService(c.env.DB, biz.id, input.serviceId, input.addOnIds);
  // A retried submission (double tap, flaky network) returns the booking it already created.
  const replay = await c.env.DB.prepare(
    'SELECT id, confirmation_code AS code, starts_at AS startsAt, ends_at AS endsAt, service_name AS serviceName, price_agorot AS priceAgorot FROM bookings WHERE business_id = ?1 AND idempotency_key = ?2',
  )
    .bind(biz.id, input.idempotencyKey)
    .first();
  if (replay) return c.json({ booking: replay, manageToken: null, replay: true }, 200);
  // The same for a request (manual approval), before the time it holds makes the slot look taken.
  const asked = await c.env.DB.prepare(
    `SELECT r.starts_at, r.ends_at, r.service_name, r.price_agorot, r.expires_at,
            bk.id AS booking_id, bk.confirmation_code AS code
       FROM booking_requests r
       LEFT JOIN bookings bk ON bk.id = r.booking_id
      WHERE r.business_id = ?1 AND r.idempotency_key = ?2`,
  )
    .bind(biz.id, input.idempotencyKey)
    .first<{
      starts_at: number;
      ends_at: number;
      service_name: string;
      price_agorot: number;
      expires_at: number;
      booking_id: string | null;
      code: string | null;
    }>();
  if (asked) {
    const booking = {
      code: asked.code ?? '',
      startsAt: asked.starts_at,
      endsAt: asked.ends_at,
      serviceName: asked.service_name,
      priceAgorot: asked.price_agorot,
    };
    if (asked.booking_id)
      return c.json({ booking: { id: asked.booking_id, ...booking }, manageToken: null, replay: true }, 200);
    return c.json(
      {
        booking,
        manageToken: null,
        replay: true,
        pending: true,
        expiresAt: asked.expires_at,
        confirmationEmail:
          Boolean(input.email) && emailConfigured(c.env) && (await bookingEmailEnabled(c.env.DB)),
      },
      200,
    );
  }
  // One network cannot fill a business's calendar (retries above are not counted).
  const network = `${biz.id}|${clientIp(c)}`;
  await rateLimit(c, 'booking-business-ip', { limit: 10, windowSeconds: 86_400, key: network });
  const staff = await eligibleStaffForAll(c.env.DB, biz.id, ids, input.staffId ?? null);
  if (staff.length === 0) throw new ApiError('VALIDATION_FAILED', undefined, { staffId: 'invalid' });

  // Server-side availability check — the client's slot list is never trusted.
  const date = getZonedParts(input.startsAt, biz.timezone);
  const slots = await computeSlots(
    c.env.DB,
    biz,
    service,
    staff.map((s) => s.id),
    [date],
    Date.now(),
  );
  const slot = slots.get(toIsoDate(date))?.find((s) => s.startsAt === input.startsAt);
  if (!slot) throw new ApiError('SLOT_TAKEN');

  const customerId = await upsertCustomer(c.env.DB, biz.id, {
    name: input.name,
    phone: input.phone,
    email: input.email,
  });
  if (biz.approval_required === 1) {
    // Manual approval: a request that holds the time until the owner answers.
    const req = await createRequest(c.env, {
      business: biz,
      service,
      addOnServiceIds: ids.slice(1),
      staffIds: slot.staffIds,
      startsAt: input.startsAt,
      customerId,
      note: input.note,
      idempotencyKey: input.idempotencyKey,
    });
    defer(c, processOutbox(c.env, 10));
    return c.json(
      {
        booking: {
          code: '',
          startsAt: input.startsAt,
          endsAt: input.startsAt + service.duration_minutes * 60_000,
          serviceName: service.name,
          priceAgorot: service.price_agorot,
        },
        manageToken: req.token,
        replay: req.replay,
        pending: true,
        expiresAt: req.expiresAt,
        confirmationEmail:
          Boolean(input.email) && emailConfigured(c.env) && (await bookingEmailEnabled(c.env.DB)),
      },
      req.replay ? 200 : 201,
    );
  }
  const manageToken = await issueManageToken(c.env);
  // Try each free staff member in order; the reservation constraint arbitrates concurrent requests.
  let created: Awaited<ReturnType<typeof createBooking>> | null = null;
  for (const staffId of slot.staffIds) {
    try {
      created = await createBooking(c.env.DB, {
        business: biz,
        service,
        addOnServiceIds: ids.slice(1),
        staffId,
        startsAt: input.startsAt,
        customerId,
        source: 'online',
        note: input.note,
        idempotencyKey: input.idempotencyKey,
        actorUserId: null,
        manageToken,
      });
      break;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SLOT_TAKEN') continue;
      throw err;
    }
  }
  if (!created) throw new ApiError('SLOT_TAKEN');
  if (!created.replay)
    defer(
      c,
      countStmt(
        c.env.DB,
        biz.id,
        'booking_completed',
        deviceOf(c.req.header('user-agent')),
        Date.now(),
      ).run(),
    );
  defer(c, processOutbox(c.env, 10));
  return c.json(
    {
      booking: {
        id: created.id,
        code: created.code,
        startsAt: input.startsAt,
        endsAt: input.startsAt + service.duration_minutes * 60_000,
        serviceName: service.name,
        priceAgorot: service.price_agorot,
      },
      manageToken: created.manageToken,
      replay: created.replay,
      // True only when a confirmation email will actually be attempted — the UI must not claim otherwise.
      confirmationEmail:
        Boolean(input.email) && emailConfigured(c.env) && (await bookingEmailEnabled(c.env.DB)),
    },
    created.replay ? 200 : 201,
  );
});

/**
 * Anonymous page counters (see lib/analytics.ts). Always answers 204, so a blocked, rate-limited
 * or unknown request looks the same as a counted one. The owner's own visits are not counted.
 */
publicApi.post('/businesses/:slug/events', async (c) => {
  const parsed = z
    .object({ event: z.enum(['page_view', 'booking_started']) })
    .safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.body(null, 204);
  try {
    await rateLimit(c, 'analytics', { limit: 120, windowSeconds: 3600 });
  } catch {
    return c.body(null, 204);
  }
  const biz = await c.env.DB.prepare(
    `SELECT id FROM businesses WHERE slug = ?1 AND status = 'published' AND is_demo = 0`,
  )
    .bind(c.req.param('slug').toLowerCase())
    .first<{ id: string }>();
  const user = c.get('user');
  const own =
    biz &&
    user &&
    (await c.env.DB.prepare('SELECT 1 FROM memberships WHERE business_id = ?1 AND user_id = ?2')
      .bind(biz.id, user.id)
      .first());
  if (biz && !own)
    await countStmt(
      c.env.DB,
      biz.id,
      parsed.data.event,
      deviceOf(c.req.header('user-agent')),
      Date.now(),
    ).run();
  return c.body(null, 204);
});

publicApi.post('/businesses/:slug/report', async (c) => {
  await rateLimit(c, 'report', { limit: 5, windowSeconds: 3600 });
  const input = await body(c, ReportInput);
  const biz = await bookableBusiness(c, c.req.param('slug'));
  await c.env.DB.prepare(
    `INSERT INTO business_reports (id, business_id, reason, details, reporter_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
  )
    .bind(newId(), biz.id, input.reason, input.details, await sha256(`report:${clientIp(c)}`), Date.now())
    .run();
  return c.json({ ok: true }, 201);
});

// ───────────── Customer manage link (/m/:token) ─────────────
interface ManageRow extends BookingRow {
  code: string;
  service_name: string;
  price_agorot: number;
  customer_name: string;
  b_slug: string;
  b_name: string;
  b_timezone: string;
  b_cancel_window: number;
  b_address: string | null;
  b_city: string | null;
  b_phone: string | null;
  b_policy: string | null;
}

async function manageBooking(c: Context<AppEnv>): Promise<ManageRow> {
  await rateLimit(c, 'manage', { limit: 120, windowSeconds: 300 });
  const token = c.req.param('token') ?? '';
  if (token.length < 20 || token.length > 100) throw new ApiError('NOT_FOUND');
  const row = await c.env.DB.prepare(
    `SELECT ${BOOKING_ROW_COLUMNS.split(', ')
      .map((col) => `bk.${col}`)
      .join(', ')}, bk.confirmation_code AS code, bk.service_name, bk.price_agorot, cu.name AS customer_name,
            biz.slug AS b_slug, biz.name AS b_name, biz.timezone AS b_timezone, biz.cancel_window_minutes AS b_cancel_window,
            p.address AS b_address, p.city AS b_city, p.phone AS b_phone, p.cancellation_policy AS b_policy
       FROM booking_tokens t
       JOIN bookings bk ON bk.id = t.booking_id
       JOIN customers cu ON cu.id = bk.customer_id
       JOIN businesses biz ON biz.id = bk.business_id
       LEFT JOIN business_profiles p ON p.business_id = biz.id
      WHERE t.token_hash = ?1 AND t.revoked_at IS NULL AND t.expires_at > ?2`,
  )
    .bind(await sha256(token), Date.now())
    .first<ManageRow>();
  if (!row) throw new ApiError('NOT_FOUND');
  return row;
}

function canChange(b: ManageRow): boolean {
  return b.status === 'confirmed' && Date.now() <= b.starts_at - b.b_cancel_window * 60_000;
}

/** A link whose booking is still a request (manual approval): its state, for the customer. */
async function requestView(c: Context<AppEnv>) {
  const token = c.req.param('token') ?? '';
  if (token.length < 20 || token.length > 100) return null;
  const r = await requestForToken(c.env.DB, token);
  if (!r || r.status === 'approved') return null;
  const status = r.status === 'pending' && r.expires_at <= Date.now() ? 'expired' : r.status;
  return {
    request: {
      status,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      serviceName: r.service_name,
      priceAgorot: r.price_agorot,
      expiresAt: r.expires_at,
    },
    business: {
      slug: r.b_slug,
      name: r.b_name,
      timezone: r.b_timezone,
      address: [r.b_address, r.b_city].filter(Boolean).join(', ') || null,
      phone: r.b_phone,
    },
    row: r,
  };
}

publicApi.get('/manage/:token', async (c) => {
  const b = await manageBooking(c).catch(async (err) => {
    if (!(err instanceof ApiError) || err.code !== 'NOT_FOUND') throw err;
    const view = await requestView(c);
    if (!view) throw err;
    return view;
  });
  if ('request' in b) {
    c.header('Cache-Control', 'no-store');
    return c.json({ request: b.request, business: b.business });
  }
  c.header('Cache-Control', 'no-store');
  return c.json({
    booking: {
      code: b.code,
      status: b.status,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      serviceId: b.service_id,
      serviceName: b.service_name,
      priceAgorot: b.price_agorot,
      customerName: b.customer_name,
      canChange: canChange(b),
      changeDeadline: b.starts_at - b.b_cancel_window * 60_000,
    },
    business: {
      slug: b.b_slug,
      name: b.b_name,
      timezone: b.b_timezone,
      address: [b.b_address, b.b_city].filter(Boolean).join(', ') || null,
      phone: b.b_phone,
      cancellationPolicy: b.b_policy,
    },
  });
});

publicApi.post('/manage/:token/cancel', async (c) => {
  const b = await manageBooking(c);
  if (!canChange(b)) throw new ApiError('BUSINESS_RULE', he.manage.tooLate);
  await cancelBooking(c.env.DB, b, 'customer', null);
  defer(c, processOutbox(c.env, 10));
  return c.json({ ok: true });
});

publicApi.get('/manage/:token/availability', async (c) => {
  const b = await manageBooking(c);
  const from = parseIsoDate(c.req.query('from') ?? '');
  const days = Math.min(MAX_DAYS, Math.max(1, Number(c.req.query('days') ?? 7) || 7));
  if (!from || !b.service_id) throw new ApiError('VALIDATION_FAILED');
  const biz = await c.env.DB.prepare(`SELECT ${BUSINESS_COLUMNS} FROM businesses WHERE id = ?1`)
    .bind(b.business_id)
    .first<BookingBusiness>();
  if (!biz) throw new ApiError('NOT_FOUND');
  // Reschedule keeps the snapshot timing the customer booked.
  const service = withBookingTiming(await loadService(c.env.DB, biz.id, b.service_id, false), b);
  const staff = await eligibleStaffForAll(c.env.DB, biz.id, bookingServiceIds(b));
  const now = Date.now();
  const today = getZonedParts(now, biz.timezone);
  const start = toIsoDate(from) < toIsoDate(today) ? today : from;
  const slots = await computeSlots(
    c.env.DB,
    biz,
    service,
    staff.map((s) => s.id),
    dateRange(start, days),
    now,
    { excludeBookingId: b.id },
  );
  return c.json({ timezone: biz.timezone, days: slotsJson(slots) });
});

publicApi.post('/manage/:token/reschedule', async (c) => {
  const b = await manageBooking(c);
  if (!canChange(b)) throw new ApiError('BUSINESS_RULE', he.manage.tooLate);
  const input = await body(c, RescheduleInput);
  const biz = await c.env.DB.prepare(`SELECT ${BUSINESS_COLUMNS} FROM businesses WHERE id = ?1`)
    .bind(b.business_id)
    .first<BookingBusiness>();
  if (!biz || !b.service_id) throw new ApiError('NOT_FOUND');
  const service = withBookingTiming(await loadService(c.env.DB, biz.id, b.service_id, false), b);
  const staff = await eligibleStaffForAll(c.env.DB, biz.id, bookingServiceIds(b));
  const date = getZonedParts(input.startsAt, biz.timezone);
  const slots = await computeSlots(
    c.env.DB,
    biz,
    service,
    staff.map((s) => s.id),
    [date],
    Date.now(),
    { excludeBookingId: b.id },
  );
  const slot = slots.get(toIsoDate(date))?.find((s) => s.startsAt === input.startsAt);
  if (!slot) throw new ApiError('SLOT_TAKEN');
  const staffId = slot.staffIds.includes(b.staff_id) ? b.staff_id : (slot.staffIds[0] as string);
  await rescheduleBooking(c.env.DB, b, input.startsAt, staffId, { type: 'customer', userId: null });
  defer(c, processOutbox(c.env, 10));
  return c.json({ ok: true });
});

/** The customer takes back a request that still waits for the owner. */
publicApi.post('/manage/:token/withdraw', async (c) => {
  await rateLimit(c, 'manage', { limit: 120, windowSeconds: 300 });
  const view = await requestView(c);
  if (!view) throw new ApiError('NOT_FOUND');
  await closeRequest(c.env, view.row.business_id, view.row.id, 'withdrawn', null);
  return c.json({ ok: true });
});

// ───────────── Finding a booking again: phone and confirmation code ─────────────
const LookupInput = z.object({
  phone: z.string().trim().min(7).max(20),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/),
});

/**
 * For a customer who lost the link: the phone the booking was made with and its confirmation code
 * give a fresh manage link. Both must match; strict limits per network and per phone keep guessing
 * out of reach, and a miss says only that nothing was found.
 */
publicApi.post('/manage-lookup', async (c) => {
  await rateLimit(c, 'manage-lookup', { limit: 10, windowSeconds: 3600 });
  const input = await body(c, LookupInput);
  const phone = normalizeIsraeliPhone(input.phone);
  if (!phone) throw new ApiError('VALIDATION_FAILED', he.myBookings.lookupPhoneInvalid, { phone: 'invalid' });
  await rateLimit(c, 'manage-lookup-phone', { limit: 10, windowSeconds: 86_400, key: phone });
  const { results } = await c.env.DB.prepare(
    `SELECT bk.id, bk.business_id, bk.ends_at FROM bookings bk JOIN customers cu ON cu.id = bk.customer_id
      WHERE bk.confirmation_code = ?1 AND cu.phone_e164 = ?2 AND bk.ends_at > ?3
      ORDER BY bk.starts_at DESC LIMIT 3`,
  )
    .bind(input.code, phone, Date.now() - 30 * 86_400_000)
    .all<{ id: string; business_id: string; ends_at: number }>();
  if (results.length === 0) throw new ApiError('NOT_FOUND', he.myBookings.lookupNotFound);
  const tokens = await issueManageTokens(c, results);
  c.header('Cache-Control', 'no-store');
  return c.json({ tokens });
});

/** A fresh manage link for each booking, working until 30 days after the booking ends. */
async function issueManageTokens(
  c: Context<AppEnv>,
  rows: { id: string; business_id: string; ends_at: number }[],
): Promise<string[]> {
  if (rows.length === 0) return [];
  const now = Date.now();
  const tokens: string[] = [];
  const stmts: D1PreparedStatement[] = [];
  for (const r of rows) {
    const t = await issueManageToken(c.env);
    tokens.push(t.token);
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO booking_tokens (id, business_id, booking_id, token_hash, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
      ).bind(t.id, r.business_id, r.id, await sha256(t.token), r.ends_at + 30 * 86_400_000, now),
    );
  }
  await c.env.DB.batch(stmts);
  return tokens;
}

// ───────────── "My bookings" on this device ─────────────
// The manage links a customer keeps on this device, without an account. They are bearer links,
// so they live in an HttpOnly cookie that only these routes receive, never in storage that a page
// script can read: the website's ad pages run Google's scripts in the same origin.
const MY_COOKIE = 'nl_my_bookings';
const MY_PATH = '/api/v1/public/my';
const MY_MAX = 30;
/** Manage links stop working 30 days after the booking; the cookie outlives none of them by much. */
const MY_MAX_AGE = 32 * 86_400;
const MANAGE_TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;

function myTokens(c: Context<AppEnv>): string[] {
  const raw = getCookie(c, MY_COOKIE) ?? '';
  return [...new Set(raw.split('.').filter((t) => MANAGE_TOKEN_RE.test(t)))].slice(0, MY_MAX);
}

function keepMyTokens(c: Context<AppEnv>, tokens: string[]): void {
  const secure = !isLocalEnv(c);
  if (tokens.length === 0) {
    deleteCookie(c, MY_COOKIE, { path: MY_PATH, secure });
    return;
  }
  setCookie(c, MY_COOKIE, tokens.slice(0, MY_MAX).join('.'), {
    httpOnly: true,
    secure,
    sameSite: 'Strict',
    path: MY_PATH,
    maxAge: MY_MAX_AGE,
  });
}

interface MyRow {
  token_hash: string;
  /** The booking (or request) behind the link, so two links to one booking show once. */
  item_id: string;
  code: string;
  status: string;
  starts_at: number;
  ends_at: number;
  service_name: string;
  b_slug: string;
  b_name: string;
  b_timezone: string;
  /** Still a request (manual approval): its state, the way the manage page shows it. */
  request?: 'pending' | 'declined' | 'expired' | 'withdrawn';
}

/** The bookings (or requests not yet approved) behind these links that still work, keyed by the link's hash. */
async function myRows(c: Context<AppEnv>, tokens: string[]): Promise<Map<string, MyRow>> {
  if (tokens.length === 0) return new Map();
  const hashes = await Promise.all(tokens.map((t) => sha256(t)));
  const { results } = await c.env.DB.prepare(
    `SELECT t.token_hash, bk.id AS item_id, bk.confirmation_code AS code, bk.status, bk.starts_at, bk.ends_at, bk.service_name,
            biz.slug AS b_slug, biz.name AS b_name, biz.timezone AS b_timezone
       FROM booking_tokens t
       JOIN bookings bk ON bk.id = t.booking_id
       JOIN businesses biz ON biz.id = bk.business_id
      WHERE t.token_hash IN (${hashes.map((_, i) => `?${i + 2}`).join(', ')})
        AND t.revoked_at IS NULL AND t.expires_at > ?1`,
  )
    .bind(Date.now(), ...hashes)
    .all<MyRow>();
  const rows = new Map(results.map((r) => [r.token_hash, r]));
  // A request keeps its link from the moment it is sent; once approved, the link moves to the booking.
  const now = Date.now();
  const requests = await c.env.DB.prepare(
    `SELECT r.token_hash, 'request:' || r.id AS item_id, r.status, r.expires_at, r.starts_at, r.ends_at, r.service_name,
            biz.slug AS b_slug, biz.name AS b_name, biz.timezone AS b_timezone
       FROM booking_requests r
       JOIN businesses biz ON biz.id = r.business_id
      WHERE r.token_hash IN (${hashes.map((_, i) => `?${i + 2}`).join(', ')})
        AND r.status != 'approved' AND r.ends_at > ?1`,
  )
    .bind(now - 30 * 86_400_000, ...hashes)
    .all<Omit<MyRow, 'code' | 'request'> & { status: NonNullable<MyRow['request']>; expires_at: number }>();
  for (const r of requests.results) {
    if (rows.has(r.token_hash)) continue;
    const request = r.status === 'pending' && r.expires_at <= now ? 'expired' : r.status;
    rows.set(r.token_hash, {
      token_hash: r.token_hash,
      item_id: r.item_id,
      code: '',
      status: request === 'pending' ? 'confirmed' : 'canceled',
      starts_at: r.starts_at,
      ends_at: r.ends_at,
      service_name: r.service_name,
      b_slug: r.b_slug,
      b_name: r.b_name,
      b_timezone: r.b_timezone,
      request,
    });
  }
  return rows;
}

const MyAddInput = z.object({ tokens: z.array(z.string().regex(MANAGE_TOKEN_RE)).min(1).max(3) });
const MyForgetInput = z.object({ token: z.string().regex(MANAGE_TOKEN_RE) });

/** The list, read fresh from each booking; links that stopped working drop out of the cookie. */
publicApi.get('/my', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  if (!hasMyBookingsViewKey(c)) return errorResponse(c, 'FORBIDDEN');
  await rateLimit(c, 'my-bookings', { limit: 120, windowSeconds: 300 });
  const tokens = myTokens(c);
  const rows = await myRows(c, tokens);
  const bookings = [];
  const live: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    const r = rows.get(await sha256(token));
    // Newest link first: an older link to the same booking drops out of the list and the cookie.
    if (!r || seen.has(r.item_id)) continue;
    seen.add(r.item_id);
    live.push(token);
    bookings.push({
      token,
      code: r.code,
      status: r.status,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      serviceName: r.service_name,
      businessName: r.b_name,
      slug: r.b_slug,
      timezone: r.b_timezone,
      ...(r.request ? { request: r.request } : {}),
    });
  }
  if (live.length !== tokens.length) keepMyTokens(c, live);
  return c.json({ bookings, phoneLookup: smsConfigured(c.env) });
});

/** Keeps working links on this device, newest first. */
publicApi.post('/my', async (c) => {
  await rateLimit(c, 'my-bookings-add', { limit: 60, windowSeconds: 3600 });
  const { tokens } = await body(c, MyAddInput);
  const rows = await myRows(c, tokens);
  const found: string[] = [];
  for (const t of tokens) if (rows.has(await sha256(t))) found.push(t);
  if (found.length === 0) throw new ApiError('NOT_FOUND');
  keepMyTokens(c, [...new Set([...found, ...myTokens(c)])]);
  return c.json({ ok: true });
});

publicApi.post('/my/forget', async (c) => {
  const { token } = await body(c, MyForgetInput);
  keepMyTokens(
    c,
    myTokens(c).filter((t) => t !== token),
  );
  return c.json({ ok: true });
});

// ───────────── All my bookings by phone: a code by SMS (Twilio Verify) ─────────────
// A customer with no account proves the phone is theirs with a one-time code, and every booking made
// with that number, at any business, joins the list on this device. Codes go only to Israeli mobile
// numbers, only when the number has bookings, and under tight limits per network, per number and in
// all, because each SMS costs money and open SMS forms attract abuse.
const SMS_LOOKBACK_MS = 30 * 86_400_000;
const PhoneStartInput = z.object({ phone: z.string().trim().min(7).max(20) });
const SMS_CODE_RE = /^\d{4,10}$/;
const PhoneVerifyInput = z.object({
  phone: z.string().trim().min(7).max(20),
  code: z.string().trim().regex(SMS_CODE_RE),
});

function smsPhone(raw: string): string {
  const phone = normalizeIsraeliPhone(raw);
  if (!phone) throw new ApiError('VALIDATION_FAILED', he.myBookings.lookupPhoneInvalid, { phone: 'invalid' });
  if (!isIsraeliMobile(phone)) {
    throw new ApiError('VALIDATION_FAILED', he.myBookings.smsMobileOnly, { phone: 'mobile' });
  }
  return phone;
}

function bookingsByPhone(c: Context<AppEnv>, phone: string, limit: number) {
  return c.env.DB.prepare(
    `SELECT bk.id, bk.business_id, bk.ends_at, bk.starts_at, NULL AS token_id, NULL AS token_hash
       FROM bookings bk JOIN customers cu ON cu.id = bk.customer_id
      WHERE cu.phone_e164 = ?1 AND bk.ends_at > ?2
      UNION ALL
     SELECT 'request:' || r.id, r.business_id, r.ends_at, r.starts_at, r.token_id, r.token_hash
       FROM booking_requests r JOIN customers cu ON cu.id = r.customer_id
      WHERE cu.phone_e164 = ?1 AND r.status = 'pending' AND r.expires_at > ?4 AND ?5 = 1
      ORDER BY starts_at DESC LIMIT ?3`,
  )
    .bind(phone, Date.now() - SMS_LOOKBACK_MS, limit, Date.now(), Number(manageLinksDerivable(c.env)))
    .all<{
      id: string;
      business_id: string;
      ends_at: number;
      token_id: string | null;
      token_hash: string | null;
    }>();
}

publicApi.post('/my/phone/start', async (c) => {
  c.header('Cache-Control', 'no-store');
  if (!smsConfigured(c.env)) throw new ApiError('BUSINESS_RULE', he.myBookings.smsUnavailable);
  await rateLimit(c, 'my-phone-start', { limit: 5, windowSeconds: 3600 });
  const input = await body(c, PhoneStartInput);
  const phone = smsPhone(input.phone);
  await rateLimit(c, 'my-phone-start-phone', { limit: 3, windowSeconds: 3600, key: phone });
  await rateLimit(c, 'my-phone-start-phone-day', { limit: 6, windowSeconds: 86_400, key: phone });
  // Eligibility for a paid message is narrower than the history visible after verification.
  // Do not tell the caller whether the number has appointments.
  const active = await c.env.DB.prepare(
    `SELECT 1 FROM customers cu JOIN bookings bk ON bk.customer_id = cu.id
       JOIN businesses biz ON biz.id = bk.business_id
      WHERE cu.phone_e164 = ?1 AND cu.deleted_at IS NULL AND biz.is_demo = 0
        AND bk.status = 'confirmed' AND bk.ends_at > ?2 LIMIT 1`,
  )
    .bind(phone, Date.now())
    .first();
  if (!active) return c.json({ ok: true });
  await rateLimit(c, 'my-phone-start-all', { limit: 500, windowSeconds: 86_400, key: 'all' });
  const sent = await sendSmsCode(c.env, phone);
  if (!sent.ok) throw new ApiError('BUSINESS_RULE', he.myBookings.smsUnavailable);
  return c.json({ ok: true });
});

publicApi.post('/my/phone/verify', async (c) => {
  c.header('Cache-Control', 'no-store');
  if (!smsConfigured(c.env)) throw new ApiError('BUSINESS_RULE', he.myBookings.smsUnavailable);
  await rateLimit(c, 'my-phone-verify', { limit: 20, windowSeconds: 3600 });
  const input = await body(c, PhoneVerifyInput);
  const phone = smsPhone(input.phone);
  await rateLimit(c, 'my-phone-verify-phone', { limit: 10, windowSeconds: 3600, key: phone });
  const result = await checkSmsCode(c.env, phone, input.code);
  if (result === 'provider_error') throw new ApiError('BUSINESS_RULE', he.myBookings.smsUnavailable);
  if (result === 'wrong') throw new ApiError('VALIDATION_FAILED', he.myBookings.smsWrong, { code: 'wrong' });
  const kept = myTokens(c);
  const keptItems = new Set([...(await myRows(c, kept)).values()].map((r) => r.item_id));
  const { results } = await bookingsByPhone(c, phone, MY_MAX);
  const fresh = results.filter((r) => !keptItems.has(r.id));
  const tokens = await issueManageTokens(
    c,
    fresh.filter((r) => r.token_id === null),
  );
  let found = results.length;
  for (const r of fresh) {
    if (!r.token_id || !r.token_hash) continue;
    const token = await pendingManageToken(c.env, r.token_id, r.token_hash);
    if (token) tokens.push(token);
    else found--;
  }
  keepMyTokens(c, [...new Set([...tokens, ...kept])]);
  return c.json({ found });
});

publicApi.get('/manage/:token/ics', async (c) => {
  const b = await manageBooking(c);
  const origin = c.env.APP_ENV === 'development' ? new URL(c.req.url).origin : c.env.PUBLIC_ORIGIN;
  const ics = bookingIcs({
    id: b.id,
    startsAt: b.starts_at,
    endsAt: b.ends_at,
    title: `${b.service_name} · ${b.b_name}`,
    location: [b.b_address, b.b_city].filter(Boolean).join(', ') || null,
    description: `${he.manage.icsDescription} ${b.code} · ${formatPrice(b.price_agorot)}`,
    url: `${origin}/b/${b.b_slug}`,
    canceled: b.status === 'canceled',
  });
  return new Response(ics, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      // Inline, so Safari on iPhone and Mac offers "Add to Calendar" instead of saving a file.
      // Other browsers still download it (they do not display calendars), and the page's own
      // button asks for a download there.
      'content-disposition': `inline; filename="9line-${b.code}.ics"`,
      'cache-control': 'no-store',
    },
  });
});

const Placement = z.enum([
  'business_after_services',
  'booking_confirmation',
  'landing_page',
  'search_results',
]);

/**
 * Returns at most one approved house creative for a placement, chosen by business CATEGORY only.
 * Nothing about the visitor or their booking is read or sent anywhere.
 */
publicApi.get('/ads', async (c) => {
  const placement = Placement.safeParse(c.req.query('placement'));
  const category = z
    .string()
    .max(30)
    .safeParse(c.req.query('category') ?? '');
  if (!placement.success || !category.success) throw new ApiError('VALIDATION_FAILED');
  const now = Date.now();
  const gate = await c.env.DB.prepare(
    `SELECT (SELECT enabled FROM feature_flags WHERE key = 'ads_house') AS flag,
            (SELECT is_enabled FROM ad_placements WHERE key = ?1) AS placement`,
  )
    .bind(placement.data)
    .first<{ flag: number | null; placement: number | null }>();
  c.header('Cache-Control', 'public, max-age=60');
  // Google ads fill the business-page and home-page slots when no house ad does. Never the booking
  // confirmation, which is part of booking. The page itself only loads them when its policy allows
  // (see public-pages).
  const fallback = async () => {
    // The search results spot takes house ads only for now: /search has no Google policy.
    if (
      (placement.data !== 'business_after_services' && placement.data !== 'landing_page') ||
      c.get('client') === 'native'
    )
      return c.json({ ad: null });
    const adsense = await externalAdsOn(c.env, placement.data);
    return c.json(adsense ? { ad: null, adsense } : { ad: null });
  };
  if (!gate?.flag || !gate.placement) return fallback();
  const { results } = await c.env.DB.prepare(
    `SELECT cr.id, cr.headline, cr.body, cr.target_url AS url, ca.advertiser_name AS advertiser, ca.weight, ca.categories_json
       FROM creatives cr JOIN campaigns ca ON ca.id = cr.campaign_id
      WHERE ca.status = 'active' AND ca.starts_at <= ?1 AND ca.ends_at > ?1 AND cr.approved_at IS NOT NULL
      LIMIT 50`,
  )
    .bind(now)
    .all<{
      id: string;
      headline: string;
      body: string | null;
      url: string;
      advertiser: string;
      weight: number;
      categories_json: string;
    }>();
  const eligible = results.filter((r) => {
    try {
      const cats = JSON.parse(r.categories_json) as string[];
      return cats.length === 0 || cats.includes(category.data);
    } catch {
      return false;
    }
  });
  if (eligible.length === 0) return fallback();
  const total = eligible.reduce((s, r) => s + r.weight, 0);
  let pick = Math.random() * total;
  const chosen =
    eligible.find((r) => {
      pick -= r.weight;
      return pick < 0;
    }) ?? eligible[0];
  if (!chosen) return c.json({ ad: null });
  return c.json({
    ad: {
      id: chosen.id,
      headline: chosen.headline,
      body: chosen.body,
      url: chosen.url,
      advertiser: chosen.advertiser,
    },
  });
});
