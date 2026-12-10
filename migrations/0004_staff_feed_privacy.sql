-- 9line Phase 3: staff photos, a private-by-default Apple/ICS calendar feed, inbox indexes and a cron heartbeat.
-- Additive only: new tables, columns and indexes; no table is rebuilt, dropped or rewritten, no data is changed
-- other than the new column's default on existing feed rows.

-- ───────────── Staff photo ─────────────
-- One optional photo per staff member, stored in D1 like business media (media.kind has a CHECK
-- that cannot be widened without rebuilding the table, which would cascade-delete media_blobs).
-- Deleting the staff member or the business removes the photo.
CREATE TABLE staff_photos (
  staff_id     TEXT PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE,
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  mime_type    TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp','image/avif')),
  byte_size    INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 2097152),
  bytes        BLOB NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX idx_staff_photos_business ON staff_photos(business_id);

-- ───────────── Calendar feed privacy ─────────────
-- Whether the subscription feed may carry customer names, phone numbers and notes.
-- 0 (default) = private: events show only the service, so a leaked link exposes no customer data.
-- Existing feeds become private too; the owner can turn details back on in the integrations screen.
ALTER TABLE calendar_feeds ADD COLUMN include_details INTEGER NOT NULL DEFAULT 0
  CHECK (include_details IN (0, 1));

-- ───────────── In-app "starting soon" alerts ─────────────
-- A cron job looks for confirmed bookings starting within the hour across all businesses, then
-- checks whether each one was already announced. These two indexes keep both lookups narrow.
CREATE INDEX idx_bookings_status_start ON bookings(status, starts_at);
CREATE INDEX idx_notifications_booking ON notifications(booking_id, type);

-- ───────────── Scheduled job heartbeat ─────────────
-- The cron handler records each run here, so the platform admin can see whether scheduled work
-- (reminders, retries, "starting soon" items) is running and when it last failed. One row per job.
CREATE TABLE system_heartbeats (
  name         TEXT PRIMARY KEY,
  last_run_at  INTEGER NOT NULL,
  last_ok_at   INTEGER,
  last_error   TEXT,
  runs         INTEGER NOT NULL DEFAULT 0
);
