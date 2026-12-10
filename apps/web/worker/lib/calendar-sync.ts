import { newId } from './crypto';
import type { AppEnv } from './types';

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

/** Bookings synced per resync job run: bounded so one run stays well inside Worker limits. */
export const RESYNC_PAGE = 25;

interface ResyncCursor {
  /** Upcoming window start, fixed when the resync began. */
  since: number;
  startsAt: number;
  id: string;
}

/**
 * Bookings that need a write: upcoming ones whose event is missing or out of date, and any
 * booking whose event changed or was canceled since its last sync. Bookings already in sync
 * are skipped, so history does not crowd out upcoming appointments. Keyset-paged on
 * (starts_at, id), soonest first.
 */
const NEEDS_SYNC = `
  FROM bookings bk
  JOIN calendar_connections cc
    ON cc.business_id = bk.business_id AND cc.provider = 'google' AND cc.staff_id IS NULL
   AND cc.status = 'active' AND cc.external_calendar_id IS NOT NULL
  LEFT JOIN calendar_events ce ON ce.connection_id = cc.id AND ce.booking_id = bk.id
 WHERE bk.business_id = ?1
   AND ((bk.ends_at > ?2 AND bk.status != 'canceled'
         AND (ce.id IS NULL OR ce.state != 'synced' OR ce.synced_version IS NOT bk.updated_at))
     OR (ce.state = 'synced' AND (bk.status = 'canceled' OR ce.synced_version IS NOT bk.updated_at)))`;

function resyncJobStmt(db: D1Database, businessId: string, cursor: ResyncCursor, now: number, runId: string) {
  return db
    .prepare(
      `INSERT INTO notification_outbox (id, business_id, channel, template, payload_json, dedupe_key, run_at, created_at, updated_at)
       VALUES (?1, ?2, 'calendar', 'google_resync', ?3, ?4, ?5, ?5, ?5)
       ON CONFLICT (dedupe_key) DO NOTHING`,
    )
    .bind(
      newId(),
      businessId,
      JSON.stringify({ runId, ...cursor }),
      `${businessId}:gcal:resync:${runId}:${cursor.startsAt}:${cursor.id}`,
      now,
    );
}

/**
 * Starts a full resync (after choosing a calendar, reconnecting or "sync now"): one outbox job
 * that walks every booking needing a write, RESYNC_PAGE at a time, and queues its own next page.
 * A newer resync replaces a pending one. Returns how many bookings are waiting to be written.
 */
export async function enqueueBusinessSync(
  db: D1Database,
  businessId: string,
  now = Date.now(),
): Promise<number> {
  const since = now - 86_400_000;
  const count = await db
    .prepare(`SELECT COUNT(*) AS n ${NEEDS_SYNC}`)
    .bind(businessId, since)
    .first<{ n: number }>();
  await db.batch([
    db
      .prepare(
        `UPDATE notification_outbox SET status = 'canceled', last_error = 'superseded', updated_at = ?2
          WHERE business_id = ?1 AND template = 'google_resync' AND status = 'pending'`,
      )
      .bind(businessId, now),
    resyncJobStmt(db, businessId, { since, startsAt: -1, id: '' }, now, newId()),
  ]);
  return count?.n ?? 0;
}

export type ResyncOutcome = 'sent' | 'stale' | 'not_configured' | 'provider_error';

/**
 * One page of a resync job. A temporary Google failure keeps the job's place (the outbox retries
 * it from the booking that failed); a connection that needs reconnecting ends the job, and the
 * reconnect starts a new one.
 */
export async function runResyncPage(
  env: Bindings,
  row: { id: string; business_id: string | null; payload_json: string },
  sync: (env: Bindings, bookingId: string) => Promise<string>,
  now = Date.now(),
): Promise<ResyncOutcome> {
  if (!row.business_id) return 'stale';
  const p = JSON.parse(row.payload_json) as Partial<ResyncCursor> & { runId?: string };
  if (typeof p.since !== 'number' || typeof p.startsAt !== 'number' || typeof p.id !== 'string')
    return 'stale';
  const runId = p.runId ?? row.id;
  const { results } = await env.DB.prepare(
    `SELECT bk.id, bk.starts_at ${NEEDS_SYNC}
       AND (bk.starts_at > ?3 OR (bk.starts_at = ?3 AND bk.id > ?4))
     ORDER BY bk.starts_at, bk.id LIMIT ?5`,
  )
    .bind(row.business_id, p.since, p.startsAt, p.id, RESYNC_PAGE)
    .all<{ id: string; starts_at: number }>();
  let cursor: ResyncCursor = { since: p.since, startsAt: p.startsAt, id: p.id };
  for (const b of results) {
    const outcome = await sync(env, b.id);
    if (outcome === 'provider_error') {
      // Retry later from this booking: save the progress made so far.
      await env.DB.prepare('UPDATE notification_outbox SET payload_json = ?2 WHERE id = ?1')
        .bind(row.id, JSON.stringify({ runId, ...cursor }))
        .run();
      return 'provider_error';
    }
    if (outcome === 'not_configured') return 'not_configured';
    if (outcome === 'reauth_required' || outcome === 'calendar_unavailable') return 'stale';
    cursor = { since: p.since, startsAt: b.starts_at, id: b.id };
  }
  if (results.length === RESYNC_PAGE) await resyncJobStmt(env.DB, row.business_id, cursor, now, runId).run();
  return 'sent';
}

type Bindings = AppEnv['Bindings'];
