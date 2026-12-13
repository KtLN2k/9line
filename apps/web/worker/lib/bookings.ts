import {
  addDays,
  availableStarts,
  type ExceptionRange,
  freeMinutes,
  type HoursRange,
  type LocalDate,
  MAX_COMBINED_SERVICES,
  occupiedTicks,
  startOfLocalDayUtc,
  TICK_MS,
  toIsoDate,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { auditStmt } from './audit';
import { BOOKING_EMAIL_SQL } from './booking-email';
import { calendarSyncStmt } from './calendar-sync';
import { newId, sha256 } from './crypto';
import { ApiError } from './errors';

/** Everything the engine needs about a business. */
export interface BookingBusiness {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  status: string;
  booking_enabled: number;
  slot_interval_minutes: number;
  min_lead_minutes: number;
  horizon_days: number;
  cancel_window_minutes: number;
  /** 1 when online bookings are requests the owner approves first. */
  approval_required?: number;
}

export interface BookingService {
  id: string;
  name: string;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  price_agorot: number;
}

export const BUSINESS_COLUMNS =
  'id, slug, name, timezone, status, booking_enabled, slot_interval_minutes, min_lead_minutes, horizon_days, cancel_window_minutes, approval_required';

export async function loadService(db: D1Database, businessId: string, serviceId: string, activeOnly = true) {
  const s = await db
    .prepare(
      `SELECT id, name, duration_minutes, buffer_before_minutes, buffer_after_minutes, price_agorot
         FROM services WHERE id = ?1 AND business_id = ?2 AND archived_at IS NULL ${activeOnly ? 'AND is_active = 1' : ''}`,
    )
    .bind(serviceId, businessId)
    .first<BookingService>();
  if (!s) throw new ApiError('NOT_FOUND');
  return s;
}

/**
 * The service a customer books, possibly with add-ons (e.g. gel polish + manicure) as one visit.
 * Every service must be active and, when there is more than one, marked combinable by the owner.
 * The result is a single snapshot: names joined in the order chosen, durations and prices added,
 * the main service's buffer before and the longest buffer after. Its id is the main service's.
 */
export async function loadCombinedService(
  db: D1Database,
  businessId: string,
  serviceId: string,
  addOnIds: readonly string[],
): Promise<{ service: BookingService; ids: string[] }> {
  const ids = [serviceId, ...addOnIds];
  if (addOnIds.length === 0) return { service: await loadService(db, businessId, serviceId), ids };
  const invalid = () => new ApiError('VALIDATION_FAILED', undefined, { addOnIds: 'invalid' });
  if (new Set(ids).size !== ids.length || ids.length > MAX_COMBINED_SERVICES) throw invalid();
  const placeholders = ids.map((_, i) => `?${i + 2}`).join(',');
  const { results } = await db
    .prepare(
      `SELECT id, name, duration_minutes, buffer_before_minutes, buffer_after_minutes, price_agorot, combinable
         FROM services WHERE business_id = ?1 AND archived_at IS NULL AND is_active = 1 AND id IN (${placeholders})`,
    )
    .bind(businessId, ...ids)
    .all<BookingService & { combinable: number }>();
  const byId = new Map(results.map((r) => [r.id, r]));
  const list = ids.map((id) => byId.get(id));
  const [main] = list;
  if (!main) throw new ApiError('NOT_FOUND');
  const all = list.filter((x): x is BookingService & { combinable: number } => !!x);
  if (all.length !== ids.length || all.some((x) => x.combinable !== 1)) throw invalid();
  const duration = all.reduce((n, x) => n + x.duration_minutes, 0);
  if (duration > MAX_VISIT_MINUTES) throw invalid();
  return {
    ids,
    service: {
      id: main.id,
      name: all.map((x) => x.name).join(' + '),
      duration_minutes: duration,
      buffer_before_minutes: main.buffer_before_minutes,
      buffer_after_minutes: Math.max(...all.map((x) => x.buffer_after_minutes)),
      price_agorot: all.reduce((n, x) => n + x.price_agorot, 0),
    },
  };
}

/** A combined visit is at most as long as the longest single service may be. */
const MAX_VISIT_MINUTES = 720;

/** Staff who can perform every one of the services (one person does the whole visit). */
export async function eligibleStaffForAll(
  db: D1Database,
  businessId: string,
  serviceIds: readonly string[],
  staffId?: string | null,
) {
  const [first, ...rest] = serviceIds;
  if (!first) return [];
  let staff = await eligibleStaff(db, businessId, first, staffId);
  for (const id of rest) {
    const can = new Set((await eligibleStaff(db, businessId, id, staffId)).map((s) => s.id));
    staff = staff.filter((s) => can.has(s.id));
  }
  return staff;
}

/** Active staff able to perform a service. No staff_services rows for a staff member = all services. */
export async function eligibleStaff(
  db: D1Database,
  businessId: string,
  serviceId: string,
  staffId?: string | null,
) {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.display_name FROM staff s
        WHERE s.business_id = ?1 AND s.is_active = 1 AND s.archived_at IS NULL
          AND (NOT EXISTS (SELECT 1 FROM staff_services x WHERE x.staff_id = s.id)
               OR EXISTS (SELECT 1 FROM staff_services x WHERE x.staff_id = s.id AND x.service_id = ?2))
          AND (?3 IS NULL OR s.id = ?3)
        ORDER BY s.sort_order, s.created_at`,
    )
    .bind(businessId, serviceId, staffId ?? null)
    .all<{ id: string; display_name: string }>();
  return results;
}

interface ResourceData {
  hours: Map<string, HoursRange[]>;
  businessHours: HoursRange[];
  exceptions: { staffId: string | null; range: ExceptionRange }[];
  ticks: Map<string, Set<number>>;
}

async function loadResources(
  db: D1Database,
  businessId: string,
  staffIds: string[],
  fromMs: number,
  toMs: number,
  excludeBookingId: string | null,
): Promise<ResourceData> {
  const placeholders = staffIds.map((_, i) => `?${i + 5}`).join(',') || "''";
  const [hours, exceptions, reservations] = await db.batch<Record<string, number | string | null>>([
    db
      .prepare(`SELECT staff_id, weekday, start_minute, end_minute FROM weekly_hours WHERE business_id = ?1`)
      .bind(businessId),
    db
      .prepare(
        `SELECT staff_id, kind, starts_at, ends_at FROM availability_exceptions
          WHERE business_id = ?1 AND ends_at > ?2 AND starts_at < ?3`,
      )
      .bind(businessId, fromMs, toMs),
    db
      .prepare(
        `SELECT resource_id, tick FROM booking_reservations
          WHERE business_id = ?1 AND tick >= ?2 AND tick < ?3 AND (?4 IS NULL OR booking_id IS NULL OR booking_id != ?4)
            AND resource_id IN (${placeholders})`,
      )
      .bind(
        businessId,
        Math.floor(fromMs / TICK_MS) - 50,
        Math.ceil(toMs / TICK_MS) + 50,
        excludeBookingId,
        ...staffIds,
      ),
  ]);
  const data: ResourceData = { hours: new Map(), businessHours: [], exceptions: [], ticks: new Map() };
  for (const r of (hours?.results ?? []) as {
    staff_id: string | null;
    weekday: number;
    start_minute: number;
    end_minute: number;
  }[]) {
    const h = { weekday: r.weekday, startMinute: r.start_minute, endMinute: r.end_minute };
    if (r.staff_id === null) data.businessHours.push(h);
    else data.hours.set(r.staff_id, [...(data.hours.get(r.staff_id) ?? []), h]);
  }
  for (const r of (exceptions?.results ?? []) as {
    staff_id: string | null;
    kind: 'open' | 'closed';
    starts_at: number;
    ends_at: number;
  }[]) {
    data.exceptions.push({
      staffId: r.staff_id,
      range: { kind: r.kind, startsAt: r.starts_at, endsAt: r.ends_at },
    });
  }
  for (const r of (reservations?.results ?? []) as { resource_id: string; tick: number }[]) {
    const set = data.ticks.get(r.resource_id) ?? new Set<number>();
    set.add(r.tick);
    data.ticks.set(r.resource_id, set);
  }
  return data;
}

export interface Slot {
  startsAt: number;
  staffIds: string[];
}

/**
 * Bookable starts per local date for one service across the given staff. A slot lists every staff
 * member free at that time; the first one is assigned when the customer picks "any".
 */
export async function computeSlots(
  db: D1Database,
  business: BookingBusiness,
  service: BookingService,
  staffIds: string[],
  dates: LocalDate[],
  now: number,
  opts: { excludeBookingId?: string | null; ignoreLead?: boolean } = {},
): Promise<Map<string, Slot[]>> {
  const out = new Map<string, Slot[]>();
  if (staffIds.length === 0 || dates.length === 0) return out;
  const first = dates[0] as LocalDate;
  const last = dates[dates.length - 1] as LocalDate;
  const fromMs = startOfLocalDayUtc(first, business.timezone);
  const toMs = startOfLocalDayUtc(addDays(last, 1), business.timezone);
  const res = await loadResources(db, business.id, staffIds, fromMs, toMs, opts.excludeBookingId ?? null);

  for (const date of dates) {
    const byStart = new Map<number, string[]>();
    for (const staffId of staffIds) {
      const starts = availableStarts({
        timeZone: business.timezone,
        date,
        now,
        hours: res.hours.get(staffId) ?? res.businessHours,
        exceptions: res.exceptions
          .filter((e) => e.staffId === null || e.staffId === staffId)
          .map((e) => e.range),
        busyTicks: res.ticks.get(staffId) ?? new Set(),
        service: {
          durationMinutes: service.duration_minutes,
          bufferBeforeMinutes: service.buffer_before_minutes,
          bufferAfterMinutes: service.buffer_after_minutes,
        },
        policy: {
          slotIntervalMinutes: business.slot_interval_minutes,
          minLeadMinutes: opts.ignoreLead ? 0 : business.min_lead_minutes,
          horizonDays: business.horizon_days,
        },
      });
      for (const s of starts) byStart.set(s, [...(byStart.get(s) ?? []), staffId]);
    }
    out.set(
      toIsoDate(date),
      [...byStart.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([startsAt, ids]) => ({ startsAt, staffIds: ids })),
    );
  }
  return out;
}

/**
 * Unbooked opening-hours minutes left today, summed over the active staff (bookings, buffers and
 * blocked time are subtracted). `staff` is how many people those minutes are spread across.
 */
export async function freeTimeOnDate(
  db: D1Database,
  business: Pick<BookingBusiness, 'id' | 'timezone'>,
  date: LocalDate,
  now: number,
): Promise<{ minutes: number; staff: number }> {
  const { results } = await db
    .prepare('SELECT id FROM staff WHERE business_id = ?1 AND is_active = 1 AND archived_at IS NULL')
    .bind(business.id)
    .all<{ id: string }>();
  const ids = results.map((r) => r.id);
  if (ids.length === 0) return { minutes: 0, staff: 0 };
  const fromMs = startOfLocalDayUtc(date, business.timezone);
  const toMs = startOfLocalDayUtc(addDays(date, 1), business.timezone);
  const res = await loadResources(db, business.id, ids, fromMs, toMs, null);
  let minutes = 0;
  for (const id of ids)
    minutes += freeMinutes({
      timeZone: business.timezone,
      date,
      now,
      hours: res.hours.get(id) ?? res.businessHours,
      exceptions: res.exceptions.filter((e) => e.staffId === null || e.staffId === id).map((e) => e.range),
      busyTicks: res.ticks.get(id) ?? new Set(),
    });
  return { minutes, staff: ids.length };
}

function isConstraint(err: unknown, needle: string): boolean {
  const msg = String((err as Error)?.message ?? err);
  return msg.includes('UNIQUE constraint failed') && msg.includes(needle);
}

/**
 * First statement of a batch that must only run while the booking is still exactly as read
 * (confirmed, same time and staff). If another request changed it in between, this insert
 * violates the reservations CHECK and the whole D1 batch rolls back.
 */
function unchangedGuard(db: D1Database, booking: BookingRow) {
  return db
    .prepare(
      `INSERT INTO booking_reservations (business_id, resource_id, tick, booking_id, block_id)
       SELECT ?1, '__stale__', 0, NULL, NULL
        WHERE NOT EXISTS (
          SELECT 1 FROM bookings
           WHERE id = ?2 AND status = 'confirmed' AND starts_at = ?3 AND staff_id = ?4)`,
    )
    .bind(booking.business_id, booking.id, booking.starts_at, booking.staff_id);
}

function isStale(err: unknown): boolean {
  return String((err as Error)?.message ?? err).includes('CHECK constraint failed');
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function confirmationCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** Find or create the customer by phone within the business (atomic upsert on the unique index). */
export async function upsertCustomer(
  db: D1Database,
  businessId: string,
  c: { name: string; phone: string | null; email: string | null },
): Promise<string> {
  const now = Date.now();
  if (!c.phone) {
    const id = newId();
    await db
      .prepare(
        `INSERT INTO customers (id, business_id, name, phone_e164, email, created_at, updated_at) VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?5)`,
      )
      .bind(id, businessId, c.name, c.email, now)
      .run();
    return id;
  }
  const row = await db
    .prepare(
      `INSERT INTO customers (id, business_id, name, phone_e164, email, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT (business_id, phone_e164) WHERE phone_e164 IS NOT NULL
       DO UPDATE SET email = COALESCE(customers.email, excluded.email), deleted_at = NULL, updated_at = excluded.updated_at
       RETURNING id`,
    )
    .bind(newId(), businessId, c.name, c.phone, c.email, now)
    .first<{ id: string }>();
  if (!row) throw new ApiError('INTERNAL');
  return row.id;
}

export interface CreateBookingArgs {
  business: BookingBusiness;
  service: BookingService;
  addOnServiceIds?: readonly string[];
  staffId: string;
  startsAt: number;
  customerId: string;
  source: 'online' | 'manual';
  note: string | null;
  idempotencyKey: string | null;
  actorUserId: string | null;
  /** From issueManageToken: stored as a hash; the token itself goes back to the caller once. */
  manageToken: { id: string; token: string } | null;
  /** An approved request: its link, kept as a hash, becomes this booking's manage link. */
  manageTokenHash?: { id: string; hash: string };
  /** Statements that run first in the same batch (a guard, freeing a request's hold). */
  prelude?: D1PreparedStatement[];
  /** Statements that run last in the same batch, given the new booking's id. */
  after?: (bookingId: string) => D1PreparedStatement[];
  /** The owner approved it themselves: no "new booking" email or inbox item for them. */
  quietForOwner?: boolean;
}

const MAX_OPEN_PER_CUSTOMER = 4;

/** Run after inserting the new row. The reservation CHECK aborts the whole batch over the limit. */
export function customerBookingLimitGuard(
  db: D1Database,
  businessId: string,
  customerId: string,
  now: number,
) {
  return db
    .prepare(
      `INSERT INTO booking_reservations (business_id, resource_id, tick, booking_id, block_id)
       SELECT ?1, '__customer_booking_limit__', 0, NULL, NULL
        WHERE (SELECT COUNT(*) FROM bookings WHERE business_id = ?1 AND customer_id = ?2
                 AND status = 'confirmed' AND starts_at > ?3)
            + (SELECT COUNT(*) FROM booking_requests WHERE business_id = ?1 AND customer_id = ?2
                 AND status = 'pending' AND expires_at > ?3) > ?4`,
    )
    .bind(businessId, customerId, now, MAX_OPEN_PER_CUSTOMER);
}

export function checkCustomerBookingLimitError(err: unknown) {
  if (
    String((err as Error)?.message ?? err).includes(
      'CHECK constraint failed: (booking_id IS NOT NULL) <> (block_id IS NOT NULL)',
    )
  ) {
    throw new ApiError('BUSINESS_RULE', he.business.tooManyOpenBookings);
  }
}

/**
 * Writes booking + reservation ticks + event (+ manage token + notifications) in ONE D1 batch.
 * D1 runs a batch as a transaction: if any tick is already reserved the UNIQUE(resource_id, tick)
 * constraint fails and nothing is written — two customers can never hold the same time.
 */
export async function createBooking(db: D1Database, a: CreateBookingArgs) {
  if (a.idempotencyKey) {
    const existing = await db
      .prepare('SELECT id, confirmation_code FROM bookings WHERE business_id = ?1 AND idempotency_key = ?2')
      .bind(a.business.id, a.idempotencyKey)
      .first<{ id: string; confirmation_code: string }>();
    if (existing)
      return { id: existing.id, code: existing.confirmation_code, manageToken: null, replay: true };
  }
  const id = newId();
  const now = Date.now();
  const endsAt = a.startsAt + a.service.duration_minutes * 60_000;
  const ticks = occupiedTicks(
    a.startsAt,
    endsAt,
    a.service.buffer_before_minutes,
    a.service.buffer_after_minutes,
  );
  const manageToken = a.manageToken?.token ?? null;
  // Approval converts an existing hold, and manually added visits are an owner action.
  const limitCustomer = a.source === 'online' && a.actorUserId === null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = confirmationCode();
    const stmts: D1PreparedStatement[] = [
      ...(a.prelude ?? []),
      db
        .prepare(
          `INSERT INTO bookings (id, business_id, confirmation_code, customer_id, staff_id, service_id, service_name, price_agorot,
             duration_minutes, buffer_before_minutes, buffer_after_minutes, starts_at, ends_at, status, source, customer_note,
             idempotency_key, created_at, updated_at, add_on_service_ids)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'confirmed', ?14, ?15, ?16, ?17, ?17, ?18)`,
        )
        .bind(
          id,
          a.business.id,
          code,
          a.customerId,
          a.staffId,
          a.service.id,
          a.service.name,
          a.service.price_agorot,
          a.service.duration_minutes,
          a.service.buffer_before_minutes,
          a.service.buffer_after_minutes,
          a.startsAt,
          endsAt,
          a.source,
          a.note,
          a.idempotencyKey,
          now,
          JSON.stringify(a.addOnServiceIds ?? []),
        ),
      ...(limitCustomer ? [customerBookingLimitGuard(db, a.business.id, a.customerId, now)] : []),
      ...reservationStmts(db, a.business.id, a.staffId, id, ticks),
      eventStmt(db, a.business.id, id, 'created', a.actorUserId ? 'user' : 'customer', a.actorUserId, {
        source: a.source,
      }),
      ...notificationStmts(db, a.business.id, id, 'booking_created', a.startsAt, now, a.actorUserId, {
        quietForOwner: a.quietForOwner,
      }),
    ];
    if (a.manageTokenHash) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO booking_tokens (id, business_id, booking_id, token_hash, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
          )
          .bind(
            a.manageTokenHash.id,
            a.business.id,
            id,
            a.manageTokenHash.hash,
            endsAt + 30 * 86_400_000,
            now,
          ),
      );
    }
    if (a.manageToken) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO booking_tokens (id, business_id, booking_id, token_hash, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
          )
          .bind(
            a.manageToken.id,
            a.business.id,
            id,
            await sha256(a.manageToken.token),
            endsAt + 30 * 86_400_000,
            now,
          ),
      );
    }
    if (a.actorUserId) {
      stmts.push(
        auditStmt(db, 'booking.create_manual', {
          actorUserId: a.actorUserId,
          businessId: a.business.id,
          targetType: 'booking',
          targetId: id,
        }),
      );
    }
    stmts.push(...(a.after?.(id) ?? []));
    try {
      await db.batch(stmts);
      return { id, code, manageToken, replay: false };
    } catch (err) {
      if (a.prelude && isStale(err)) throw new ApiError('CONFLICT');
      if (limitCustomer) checkCustomerBookingLimitError(err);
      if (isConstraint(err, 'booking_reservations')) throw new ApiError('SLOT_TAKEN');
      if (
        isConstraint(err, 'bookings.business_id, bookings.idempotency_key') ||
        isConstraint(err, 'idempotency')
      ) {
        const existing = await db
          .prepare(
            'SELECT id, confirmation_code FROM bookings WHERE business_id = ?1 AND idempotency_key = ?2',
          )
          .bind(a.business.id, a.idempotencyKey)
          .first<{ id: string; confirmation_code: string }>();
        if (existing)
          return { id: existing.id, code: existing.confirmation_code, manageToken: null, replay: true };
      }
      if (isConstraint(err, 'confirmation_code')) continue;
      throw err;
    }
  }
  throw new ApiError('INTERNAL');
}

export function reservationStmts(
  db: D1Database,
  businessId: string,
  staffId: string,
  bookingId: string,
  ticks: number[],
) {
  // Chunked multi-row inserts keep statement count low (a 12h booking is 144 ticks).
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < ticks.length; i += 25) {
    const chunk = ticks.slice(i, i + 25);
    const values = chunk.map((_, j) => `(?1, ?2, ?${j + 4}, ?3)`).join(',');
    stmts.push(
      db
        .prepare(
          `INSERT INTO booking_reservations (business_id, resource_id, tick, booking_id) VALUES ${values}`,
        )
        .bind(businessId, staffId, bookingId, ...chunk),
    );
  }
  return stmts;
}

export function eventStmt(
  db: D1Database,
  businessId: string,
  bookingId: string,
  type: 'created' | 'rescheduled' | 'canceled' | 'completed' | 'no_show',
  actorType: 'customer' | 'user' | 'system',
  actorUserId: string | null,
  data: Record<string, unknown> | null = null,
) {
  return db
    .prepare(
      `INSERT INTO booking_events (id, business_id, booking_id, type, actor_type, actor_user_id, data_json, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    )
    .bind(
      newId(),
      businessId,
      bookingId,
      type,
      actorType,
      actorUserId,
      data ? JSON.stringify(data) : null,
      Date.now(),
    );
}

export type NotificationKind = 'booking_created' | 'booking_canceled' | 'booking_rescheduled';

const INBOX_TITLE: Record<NotificationKind, string> = {
  booking_created: he.notifications.newBooking,
  booking_canceled: he.notifications.canceled,
  booking_rescheduled: he.notifications.rescheduled,
};

/**
 * In-app notification for the business + email outbox rows. Outbox payloads hold ids only; the
 * sender reads names and contacts at send time, so no personal data is duplicated in the queue.
 */
export function notificationStmts(
  db: D1Database,
  businessId: string,
  bookingId: string,
  kind: NotificationKind,
  startsAt: number,
  now: number,
  /** Who made the change, when it was someone signed in. They get no phone notification about it. */
  actorUserId: string | null = null,
  opts: { quietForOwner?: boolean } = {},
): D1PreparedStatement[] {
  const version = `${now}`;
  const outbox = (template: string, runAt: number, key: string) =>
    db
      .prepare(
        `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, booking_id, created_at, updated_at)
         SELECT ?1, ?2, 'email', ?3, ?4, ?5, ?6, ?7, ?8, ?8 WHERE ${BOOKING_EMAIL_SQL}
         ON CONFLICT (dedupe_key) DO NOTHING`,
      )
      .bind(newId(), businessId, template, JSON.stringify({ bookingId }), key, runAt, bookingId, now);
  const stmts = [
    ...(opts.quietForOwner
      ? []
      : [
          db
            .prepare(
              `INSERT INTO notifications (id, business_id, user_id, type, title, body, booking_id, created_at) VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6, ?7)`,
            )
            // The time the event was about, kept as it was then (a later reschedule moves the booking).
            .bind(newId(), businessId, kind, INBOX_TITLE[kind], JSON.stringify({ startsAt }), bookingId, now),
          outbox(`owner_${kind}`, now, `${bookingId}:owner:${kind}:${version}`),
        ]),
    outbox(`customer_${kind}`, now, `${bookingId}:customer:${kind}:${version}`),
    calendarSyncStmt(db, businessId, bookingId, now),
    // A phone notification, only when an owner other than the one who made the change has the app.
    db
      .prepare(
        `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, booking_id, created_at, updated_at)
         SELECT ?1, ?2, 'push', ?3, ?4, ?5, ?6, ?7, ?6, ?6
          WHERE EXISTS (SELECT 1 FROM push_devices pd JOIN memberships m ON m.user_id = pd.user_id
                         WHERE m.business_id = ?2 AND m.role = 'business_owner' AND pd.user_id IS NOT ?8)
             OR EXISTS (SELECT 1 FROM web_push_subscriptions ws JOIN memberships m ON m.user_id = ws.user_id
                         WHERE m.business_id = ?2 AND m.role = 'business_owner' AND ws.user_id IS NOT ?8)
         ON CONFLICT (dedupe_key) DO NOTHING`,
      )
      .bind(
        newId(),
        businessId,
        `owner_${kind}`,
        JSON.stringify({ bookingId, actorUserId, startsAt }),
        `${bookingId}:push:${kind}:${version}`,
        now,
        bookingId,
        actorUserId,
      ),
  ];
  // Any earlier reminder for this booking is superseded (cancel/reschedule).
  stmts.push(
    db
      .prepare(
        `UPDATE notification_outbox SET status = 'canceled', updated_at = ?2
          WHERE booking_id = ?1 AND template = 'customer_reminder' AND status = 'pending'`,
      )
      .bind(bookingId, now),
  );
  if (kind !== 'booking_canceled') {
    stmts.push(
      db
        .prepare(
          `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, booking_id, created_at, updated_at)
           SELECT ?1, ?2, 'email', 'customer_reminder', ?3, ?4, ?5 - ns.reminder_hours * 3600000, ?6, ?7, ?7
             FROM notification_settings ns
            WHERE ${BOOKING_EMAIL_SQL} AND ns.business_id = ?2 AND ns.reminder_hours > 0 AND ?5 - ns.reminder_hours * 3600000 > ?7
           ON CONFLICT (dedupe_key) DO NOTHING`,
        )
        .bind(
          newId(),
          businessId,
          JSON.stringify({ bookingId }),
          `${bookingId}:reminder:${startsAt}:${now}`,
          startsAt,
          bookingId,
          now,
        ),
    );
  }
  return stmts;
}

export interface BookingRow {
  id: string;
  business_id: string;
  staff_id: string;
  service_id: string | null;
  add_on_service_ids: string;
  starts_at: number;
  ends_at: number;
  status: string;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
}

export function bookingServiceIds(booking: BookingRow): string[] {
  if (!booking.service_id) return [];
  const addOnIds = JSON.parse(booking.add_on_service_ids) as string[];
  return [booking.service_id, ...addOnIds];
}

/**
 * A reschedule keeps the timing the customer booked (duration and buffers), so availability for
 * it must use that snapshot rather than the service's current settings.
 */
export function withBookingTiming<T extends BookingService>(service: T, booking: BookingRow): T {
  return {
    ...service,
    duration_minutes: booking.duration_minutes,
    buffer_before_minutes: booking.buffer_before_minutes,
    buffer_after_minutes: booking.buffer_after_minutes,
  };
}

/** Move a booking: release old ticks and claim new ones atomically. */
export async function rescheduleBooking(
  db: D1Database,
  booking: BookingRow,
  startsAt: number,
  staffId: string,
  actor: { type: 'customer' | 'user'; userId: string | null },
) {
  if (booking.status !== 'confirmed') throw new ApiError('BUSINESS_RULE');
  const serviceIds = bookingServiceIds(booking);
  if (
    serviceIds.length > 1 &&
    !(await eligibleStaffForAll(db, booking.business_id, serviceIds, staffId)).length
  ) {
    throw new ApiError('VALIDATION_FAILED', undefined, { staffId: 'invalid' });
  }
  const endsAt = startsAt + booking.duration_minutes * 60_000;
  const ticks = occupiedTicks(startsAt, endsAt, booking.buffer_before_minutes, booking.buffer_after_minutes);
  const now = Date.now();
  try {
    await db.batch([
      unchangedGuard(db, booking),
      db.prepare('DELETE FROM booking_reservations WHERE booking_id = ?1').bind(booking.id),
      ...reservationStmts(db, booking.business_id, staffId, booking.id, ticks),
      db
        .prepare(
          'UPDATE bookings SET starts_at = ?2, ends_at = ?3, staff_id = ?4, updated_at = ?5 WHERE id = ?1',
        )
        .bind(booking.id, startsAt, endsAt, staffId, now),
      db
        .prepare('UPDATE booking_tokens SET expires_at = ?2 WHERE booking_id = ?1 AND revoked_at IS NULL')
        .bind(booking.id, endsAt + 30 * 86_400_000),
      eventStmt(db, booking.business_id, booking.id, 'rescheduled', actor.type, actor.userId, {
        from: booking.starts_at,
        to: startsAt,
      }),
      ...notificationStmts(
        db,
        booking.business_id,
        booking.id,
        'booking_rescheduled',
        startsAt,
        now,
        actor.userId,
      ),
    ]);
  } catch (err) {
    if (isStale(err)) throw new ApiError('BUSINESS_RULE');
    if (isConstraint(err, 'booking_reservations')) throw new ApiError('SLOT_TAKEN');
    throw err;
  }
}

export async function cancelBooking(
  db: D1Database,
  booking: BookingRow,
  by: 'customer' | 'business',
  actorUserId: string | null,
) {
  if (booking.status !== 'confirmed') throw new ApiError('BUSINESS_RULE');
  const now = Date.now();
  const batch = [
    unchangedGuard(db, booking),
    db
      .prepare(
        `UPDATE bookings SET status = 'canceled', canceled_at = ?2, canceled_by = ?3, updated_at = ?2 WHERE id = ?1 AND status = 'confirmed'`,
      )
      .bind(booking.id, now, by),
    db.prepare('DELETE FROM booking_reservations WHERE booking_id = ?1').bind(booking.id),
    eventStmt(
      db,
      booking.business_id,
      booking.id,
      'canceled',
      by === 'customer' ? 'customer' : 'user',
      actorUserId,
    ),
    ...notificationStmts(
      db,
      booking.business_id,
      booking.id,
      'booking_canceled',
      booking.starts_at,
      now,
      actorUserId,
    ),
  ];
  try {
    await db.batch(batch);
  } catch (err) {
    if (isStale(err)) throw new ApiError('BUSINESS_RULE');
    throw err;
  }
}

export const BOOKING_ROW_COLUMNS =
  'id, business_id, staff_id, service_id, starts_at, ends_at, status, duration_minutes, buffer_before_minutes, buffer_after_minutes, add_on_service_ids';
