-- 9line Phase 3: staff photos and a private-by-default Apple/ICS calendar feed.
-- Additive only: two new objects, no table is rebuilt, dropped or rewritten, no data is changed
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
