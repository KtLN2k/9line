import { occupiedTicks } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { auditStmt } from './audit';
import { BOOKING_EMAIL_SQL } from './booking-email';
import {
  type BookingBusiness,
  type BookingService,
  checkCustomerBookingLimitError,
  createBooking,
  customerBookingLimitGuard,
  loadCombinedService,
} from './bookings';
import { newId, sha256 } from './crypto';
import { ApiError } from './errors';
import { issueManageToken } from './manage-link';
import type { AppEnv } from './types';

type Env = AppEnv['Bindings'];

/** The longest an owner has to answer a request. */
export const REQUEST_TTL_MS = 24 * 3600_000;
/** A request closes this long before the booking at the latest, so the customer still has time. */
export const REQUEST_CLOSE_BEFORE_MS = 30 * 60_000;
/** A request that would leave the owner less than this to answer is not taken. */
const MIN_ANSWER_MS = 15 * 60_000;

export type RequestStatus = 'pending' | 'approved' | 'declined' | 'expired' | 'withdrawn';

export function requestExpiry(startsAt: number, now: number): number {
  return Math.min(now + REQUEST_TTL_MS, startsAt - REQUEST_CLOSE_BEFORE_MS);
}

/** Reservation rows that hold the request's time: the same ticks a booking takes, under its id. */
function holdStmts(db: D1Database, businessId: string, staffId: string, requestId: string, ticks: number[]) {
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < ticks.length; i += 25) {
    const chunk = ticks.slice(i, i + 25);
    const values = chunk.map((_, j) => `(?1, ?2, ?${j + 4}, ?3)`).join(',');
    stmts.push(
      db
        .prepare(
          `INSERT INTO booking_reservations (business_id, resource_id, tick, block_id) VALUES ${values}`,
        )
        .bind(businessId, staffId, requestId, ...chunk),
    );
  }
  return stmts;
}

function releaseStmt(db: D1Database, requestId: string) {
  return db.prepare('DELETE FROM booking_reservations WHERE block_id = ?1').bind(requestId);
}

/**
 * The owner's side of a new request: an inbox item, a phone/browser notification and an email.
 * Payloads carry the request id only; names and contacts are read when sending.
 */
function ownerRequestStmts(
  db: D1Database,
  businessId: string,
  requestId: string,
  startsAt: number,
  now: number,
) {
  const outbox = (channel: 'email' | 'push', key: string) =>
    db
      .prepare(
        `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, created_at, updated_at)
         SELECT ?1, ?2, ?3, 'owner_booking_requested', ?4, ?5, ?6, ?6, ?6 WHERE ?3 = 'push' OR ${BOOKING_EMAIL_SQL}
         ON CONFLICT (dedupe_key) DO NOTHING`,
      )
      .bind(newId(), businessId, channel, JSON.stringify({ requestId, startsAt }), key, now);
  return [
    db
      .prepare(
        `INSERT INTO notifications (id, business_id, user_id, type, title, body, created_at) VALUES (?1, ?2, NULL, 'booking_requested', ?3, ?4, ?5)`,
      )
      .bind(newId(), businessId, he.requests.inboxTitle, JSON.stringify({ startsAt, requestId }), now),
    outbox('email', `${requestId}:owner:requested`),
    outbox('push', `${requestId}:push:requested`),
  ];
}

/**
 * The customer hears when a request did not become a booking (declined or expired). Written only
 * while the request really is in that state, so a batch that closed it some other way sends nothing.
 */
function customerClosedStmt(
  db: D1Database,
  businessId: string,
  requestId: string,
  how: 'declined' | 'expired',
  now: number,
) {
  return db
    .prepare(
      `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, created_at, updated_at)
       SELECT ?1, ?2, 'email', ?3, ?4, ?5, ?6, ?6, ?6
        WHERE ${BOOKING_EMAIL_SQL} AND EXISTS (SELECT 1 FROM booking_requests WHERE id = ?7 AND status = ?8)
       ON CONFLICT (dedupe_key) DO NOTHING`,
    )
    .bind(
      newId(),
      businessId,
      `customer_request_${how}`,
      JSON.stringify({ requestId }),
      `${requestId}:customer:${how}`,
      now,
      requestId,
      how,
    );
}

export interface CreateRequestArgs {
  business: BookingBusiness;
  service: BookingService;
  addOnServiceIds: readonly string[];
  /** Free staff for the slot, in order of preference; the first whose time is still free holds it. */
  staffIds: readonly string[];
  startsAt: number;
  customerId: string;
  note: string | null;
  idempotencyKey: string | null;
}

/**
 * Writes the request, its hold on the time and the owner's notifications in one batch. The same
 * UNIQUE(resource_id, tick) constraint as a booking keeps two customers off the same time.
 */
export async function createRequest(env: Env, a: CreateRequestArgs) {
  const db = env.DB;
  const now = Date.now();
  if (a.idempotencyKey) {
    const existing = await db
      .prepare('SELECT id, expires_at FROM booking_requests WHERE business_id = ?1 AND idempotency_key = ?2')
      .bind(a.business.id, a.idempotencyKey)
      .first<{ id: string; expires_at: number }>();
    if (existing) return { id: existing.id, token: null, expiresAt: existing.expires_at, replay: true };
  }
  const expiresAt = requestExpiry(a.startsAt, now);
  if (expiresAt - now < MIN_ANSWER_MS) throw new ApiError('BUSINESS_RULE', he.requests.tooSoon);
  const endsAt = a.startsAt + a.service.duration_minutes * 60_000;
  const ticks = occupiedTicks(
    a.startsAt,
    endsAt,
    a.service.buffer_before_minutes,
    a.service.buffer_after_minutes,
  );
  const token = await issueManageToken(env);
  const hash = await sha256(token.token);
  for (const staffId of a.staffIds) {
    const id = newId();
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO booking_requests (id, business_id, customer_id, staff_id, service_id, service_name, price_agorot,
               duration_minutes, buffer_before_minutes, buffer_after_minutes, add_on_service_ids, starts_at, ends_at,
               customer_note, idempotency_key, token_id, token_hash, expires_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)`,
          )
          .bind(
            id,
            a.business.id,
            a.customerId,
            staffId,
            a.service.id,
            a.service.name,
            a.service.price_agorot,
            a.service.duration_minutes,
            a.service.buffer_before_minutes,
            a.service.buffer_after_minutes,
            JSON.stringify(a.addOnServiceIds),
            a.startsAt,
            endsAt,
            a.note,
            a.idempotencyKey,
            token.id,
            hash,
            expiresAt,
            now,
          ),
        customerBookingLimitGuard(db, a.business.id, a.customerId, now),
        ...holdStmts(db, a.business.id, staffId, id, ticks),
        ...ownerRequestStmts(db, a.business.id, id, a.startsAt, now),
      ]);
      return { id, token: token.token, expiresAt, replay: false };
    } catch (err) {
      checkCustomerBookingLimitError(err);
      const msg = String((err as Error)?.message ?? err);
      if (msg.includes('UNIQUE constraint failed') && msg.includes('booking_reservations')) continue;
      if (msg.includes('UNIQUE constraint failed') && msg.includes('idempotency')) {
        const existing = await db
          .prepare(
            'SELECT id, expires_at FROM booking_requests WHERE business_id = ?1 AND idempotency_key = ?2',
          )
          .bind(a.business.id, a.idempotencyKey)
          .first<{ id: string; expires_at: number }>();
        if (existing) return { id: existing.id, token: null, expiresAt: existing.expires_at, replay: true };
      }
      throw err;
    }
  }
  throw new ApiError('SLOT_TAKEN');
}

interface RequestRow {
  id: string;
  business_id: string;
  customer_id: string;
  staff_id: string;
  service_id: string | null;
  service_name: string;
  price_agorot: number;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  add_on_service_ids: string;
  starts_at: number;
  customer_note: string | null;
  token_id: string;
  token_hash: string;
  status: RequestStatus;
  expires_at: number;
}

async function pendingRequest(db: D1Database, businessId: string, requestId: string, now: number) {
  const r = await db
    .prepare('SELECT * FROM booking_requests WHERE id = ?1 AND business_id = ?2')
    .bind(requestId, businessId)
    .first<RequestRow>();
  if (!r) throw new ApiError('NOT_FOUND');
  if (r.status !== 'pending' || r.expires_at <= now)
    throw new ApiError('CONFLICT', he.requests.alreadyClosed);
  return r;
}

/** A guard for the batch: it fails (CHECK) unless the request is still pending and open. */
function stillPendingGuard(db: D1Database, r: RequestRow, now: number) {
  return db
    .prepare(
      `INSERT INTO booking_reservations (business_id, resource_id, tick, booking_id, block_id)
       SELECT ?1, '__stale__', 0, NULL, NULL
        WHERE NOT EXISTS (SELECT 1 FROM booking_requests WHERE id = ?2 AND status = 'pending' AND expires_at > ?3)`,
    )
    .bind(r.business_id, r.id, now);
}

/**
 * The owner says yes: in one batch the hold is freed and an ordinary confirmed booking takes the
 * same time, with the request's link as its manage link. The customer gets the usual confirmation.
 */
export async function approveRequest(
  env: Env,
  business: BookingBusiness,
  requestId: string,
  userId: string,
): Promise<{ bookingId: string; code: string }> {
  const db = env.DB;
  const now = Date.now();
  const r = await pendingRequest(db, business.id, requestId, now);
  let service: BookingService;
  let addOns: string[] = [];
  try {
    addOns = JSON.parse(r.add_on_service_ids) as string[];
  } catch {
    addOns = [];
  }
  if (r.service_id) {
    // The service as it was asked for: name, price and length stay as the customer saw them.
    const loaded = await loadCombinedService(db, business.id, r.service_id, addOns).catch(() => null);
    service = {
      ...(loaded?.service ?? { id: r.service_id }),
      id: r.service_id,
      name: r.service_name,
      price_agorot: r.price_agorot,
      duration_minutes: r.duration_minutes,
      buffer_before_minutes: r.buffer_before_minutes,
      buffer_after_minutes: r.buffer_after_minutes,
    } as BookingService;
  } else {
    throw new ApiError('BUSINESS_RULE', he.requests.serviceGone);
  }
  const created = await createBooking(db, {
    business,
    service,
    addOnServiceIds: addOns,
    staffId: r.staff_id,
    startsAt: r.starts_at,
    customerId: r.customer_id,
    source: 'online',
    note: r.customer_note,
    idempotencyKey: null,
    actorUserId: userId,
    manageToken: null,
    manageTokenHash: { id: r.token_id, hash: r.token_hash },
    quietForOwner: true,
    prelude: [stillPendingGuard(db, r, now), releaseStmt(db, r.id)],
    after: (bookingId) => [
      db
        .prepare(
          `UPDATE booking_requests SET status = 'approved', booking_id = ?2, decided_at = ?3, decided_by = ?4 WHERE id = ?1`,
        )
        .bind(r.id, bookingId, now, userId),
      db
        .prepare(`DELETE FROM notifications WHERE type = 'booking_requested' AND body LIKE ?1`)
        .bind(`%"${r.id}"%`),
    ],
  });
  return { bookingId: created.id, code: created.code };
}

/** The owner says no, or the customer withdraws: the time is free again. */
export async function closeRequest(
  env: Env,
  businessId: string,
  requestId: string,
  how: 'declined' | 'withdrawn',
  userId: string | null,
) {
  const db = env.DB;
  const now = Date.now();
  const r = await pendingRequest(db, businessId, requestId, now);
  const stmts = [
    stillPendingGuard(db, r, now),
    db
      .prepare(`UPDATE booking_requests SET status = ?2, decided_at = ?3, decided_by = ?4 WHERE id = ?1`)
      .bind(r.id, how, now, userId),
    releaseStmt(db, r.id),
    db
      .prepare(`DELETE FROM notifications WHERE type = 'booking_requested' AND body LIKE ?1`)
      .bind(`%"${r.id}"%`),
  ];
  if (how === 'declined') {
    stmts.push(customerClosedStmt(db, businessId, r.id, 'declined', now));
    stmts.push(
      auditStmt(db, 'booking_request.decline', {
        actorUserId: userId,
        businessId,
        targetType: 'booking_request',
        targetId: r.id,
      }),
    );
  }
  try {
    await db.batch(stmts);
  } catch (err) {
    if (String((err as Error)?.message ?? err).includes('CHECK constraint failed'))
      throw new ApiError('CONFLICT', he.requests.alreadyClosed);
    throw err;
  }
}

/**
 * From the cron: requests nobody answered in time free their time, and the customer is told. Each
 * request closes in one batch of its own (status, hold, the owner's inbox item, the customer's
 * email), so a run cut short never leaves a request expired with its time still held.
 */
export async function expireRequests(env: Env, now = Date.now()): Promise<number> {
  const db = env.DB;
  const { results } = await db
    .prepare(
      `SELECT id, business_id FROM booking_requests WHERE status = 'pending' AND expires_at <= ?1 LIMIT 200`,
    )
    .bind(now)
    .all<{ id: string; business_id: string }>();
  let expired = 0;
  for (const r of results) {
    // Every step after the first runs only if this run is the one that closed it.
    const closedHere = `EXISTS (SELECT 1 FROM booking_requests WHERE id = ?1 AND status = 'expired' AND decided_at = ?2)`;
    const [update] = await db.batch([
      db
        .prepare(
          `UPDATE booking_requests SET status = 'expired', decided_at = ?2
            WHERE id = ?1 AND status = 'pending' AND expires_at <= ?2`,
        )
        .bind(r.id, now),
      db.prepare(`DELETE FROM booking_reservations WHERE block_id = ?1 AND ${closedHere}`).bind(r.id, now),
      db
        .prepare(
          `DELETE FROM notifications WHERE type = 'booking_requested' AND body LIKE ?3 AND ${closedHere}`,
        )
        .bind(r.id, now, `%"${r.id}"%`),
      customerClosedStmt(db, r.business_id, r.id, 'expired', now),
    ]);
    if ((update?.meta.changes ?? 0) > 0) expired++;
  }
  return expired;
}

/** The customer's link before approval: the request, read by the token's hash. */
export async function requestForToken(db: D1Database, token: string) {
  return db
    .prepare(
      `SELECT r.id, r.business_id, r.status, r.starts_at, r.ends_at, r.service_name, r.price_agorot, r.expires_at,
              biz.slug AS b_slug, biz.name AS b_name, biz.timezone AS b_timezone,
              p.address AS b_address, p.city AS b_city, p.phone AS b_phone
         FROM booking_requests r
         JOIN businesses biz ON biz.id = r.business_id
         LEFT JOIN business_profiles p ON p.business_id = biz.id
        WHERE r.token_hash = ?1 AND r.ends_at > ?2`,
    )
    .bind(await sha256(token), Date.now() - 30 * 86_400_000)
    .first<{
      id: string;
      business_id: string;
      status: RequestStatus;
      starts_at: number;
      ends_at: number;
      service_name: string;
      price_agorot: number;
      expires_at: number;
      b_slug: string;
      b_name: string;
      b_timezone: string;
      b_address: string | null;
      b_city: string | null;
      b_phone: string | null;
    }>();
}
