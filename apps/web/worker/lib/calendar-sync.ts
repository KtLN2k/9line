import { newId } from './crypto';

/**
 * Queue a Google Calendar sync for a booking, in the same batch as the booking change. Only
 * businesses with a working connection and a chosen calendar get a job. The payload holds the
 * booking id only; the job reads the current booking when it runs.
 */
export function calendarSyncStmt(
  db: D1Database,
  businessId: string,
  bookingId: string,
  now: number,
  reason = 'change',
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, booking_id, created_at, updated_at)
       SELECT ?1, ?2, 'calendar', 'google_sync', ?3, ?4, ?5, ?6, ?5, ?5
         FROM calendar_connections cc
        WHERE cc.business_id = ?2 AND cc.provider = 'google' AND cc.staff_id IS NULL
          AND cc.status = 'active' AND cc.external_calendar_id IS NOT NULL
       ON CONFLICT (dedupe_key) DO NOTHING`,
    )
    .bind(
      newId(),
      businessId,
      JSON.stringify({ bookingId }),
      `${bookingId}:gcal:${reason}:${now}`,
      now,
      bookingId,
    );
}

/**
 * Jobs for every upcoming booking and every booking that already has an event. Used when a
 * calendar is chosen and for "sync now". Jobs are idempotent, so overlapping runs are harmless.
 */
export async function enqueueBusinessSync(
  db: D1Database,
  businessId: string,
  now = Date.now(),
): Promise<number> {
  const { results } = await db
    .prepare(
      `SELECT id FROM bookings
        WHERE business_id = ?1 AND ((ends_at > ?2 AND status != 'canceled')
           OR id IN (SELECT booking_id FROM calendar_events WHERE business_id = ?1 AND state = 'synced'))
        ORDER BY starts_at LIMIT 1000`,
    )
    .bind(businessId, now - 86_400_000)
    .all<{ id: string }>();
  for (let i = 0; i < results.length; i += 50) {
    await db.batch(
      results.slice(i, i + 50).map((r) => calendarSyncStmt(db, businessId, r.id, now, 'resync')),
    );
  }
  return results.length;
}
