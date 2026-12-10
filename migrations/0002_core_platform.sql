-- 9line Phase 2B: core platform. Additive only — no existing table is rebuilt or dropped.

-- ───────────── Auth ─────────────
-- PBKDF2-SHA256 hash "pbkdf2-sha256$<iterations>$<salt b64url>$<hash b64url>". NULL for OAuth-only users.
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN last_login_at INTEGER;

-- What an auth_verifications row is for (email verification, password reset).
ALTER TABLE auth_verifications ADD COLUMN purpose TEXT NOT NULL DEFAULT 'email_verify'
  CHECK (purpose IN ('email_verify', 'password_reset'));
ALTER TABLE auth_verifications ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE auth_verifications ADD COLUMN used_at INTEGER;
CREATE UNIQUE INDEX idx_auth_verifications_value ON auth_verifications(value_hash);
CREATE INDEX idx_auth_verifications_user ON auth_verifications(user_id, purpose);

-- OAuth authorization requests (state + PKCE verifier), single use, 10-minute lifetime.
CREATE TABLE oauth_states (
  state_hash     TEXT PRIMARY KEY,
  provider       TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  code_verifier  TEXT NOT NULL,
  nonce          TEXT NOT NULL,
  return_to      TEXT,
  expires_at     INTEGER NOT NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX idx_oauth_states_expires ON oauth_states(expires_at);

-- Fixed-window counters for rate limiting. Keys are hashed (no raw IPs or emails stored).
CREATE TABLE rate_limits (
  key            TEXT NOT NULL,
  window_start   INTEGER NOT NULL,
  count          INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- ───────────── Business profile & onboarding ─────────────
ALTER TABLE business_profiles ADD COLUMN whatsapp TEXT;
ALTER TABLE business_profiles ADD COLUMN cancellation_policy TEXT;
-- Highest onboarding step the owner has completed (0 = none, 5 = published at least once).
ALTER TABLE businesses ADD COLUMN onboarding_step INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_step BETWEEN 0 AND 5);
ALTER TABLE businesses ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE services ADD COLUMN image_media_id TEXT REFERENCES media(id) ON DELETE SET NULL;

-- Image bytes kept in D1 until an R2 bucket is configured (media.r2_key = 'd1:<media id>').
-- Images are resized client-side to WebP; the API caps one image at 600 KB.
CREATE TABLE media_blobs (
  media_id     TEXT PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE,
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  bytes        BLOB NOT NULL
);
CREATE INDEX idx_media_blobs_business ON media_blobs(business_id);

-- ───────────── Calendar blocks (owner-blocked time) ─────────────
-- booking_reservations.block_id points here; deleting a block frees its ticks.
CREATE TABLE calendar_blocks (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  staff_id      TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  starts_at     INTEGER NOT NULL,
  ends_at       INTEGER NOT NULL,
  reason        TEXT,
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  CHECK (ends_at > starts_at)
);
CREATE INDEX idx_calendar_blocks_business ON calendar_blocks(business_id, starts_at);

-- ───────────── Notifications ─────────────
CREATE TABLE notification_settings (
  business_id          TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  email_new_booking    INTEGER NOT NULL DEFAULT 1 CHECK (email_new_booking IN (0, 1)),
  email_canceled       INTEGER NOT NULL DEFAULT 1 CHECK (email_canceled IN (0, 1)),
  email_rescheduled    INTEGER NOT NULL DEFAULT 1 CHECK (email_rescheduled IN (0, 1)),
  reminder_hours       INTEGER NOT NULL DEFAULT 24 CHECK (reminder_hours IN (0, 2, 12, 24)),
  updated_at           INTEGER NOT NULL
);

-- Outbox rows may target a platform email (verification/reset) with no business.
-- Channel list stays as in 0001; 'email' covers transactional mail. Future: 'whatsapp' / 'sms' via a new table.

-- ───────────── Moderation & admin ─────────────
CREATE TABLE business_reports (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  reason        TEXT NOT NULL CHECK (reason IN ('spam', 'fake', 'inappropriate', 'other')),
  details       TEXT,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  reporter_hash TEXT,
  created_at    INTEGER NOT NULL,
  resolved_at   INTEGER,
  resolved_by   TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_business_reports_status ON business_reports(status, created_at);

-- Category labels and visibility, managed by admins. Keys are fixed by businesses.category CHECK.
CREATE TABLE categories (
  key         TEXT PRIMARY KEY,
  label_he    TEXT NOT NULL,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL
);
INSERT INTO categories (key, label_he, sort_order, updated_at) VALUES
  ('barber', 'מספרה', 1, 0),
  ('hair', 'עיצוב שיער', 2, 0),
  ('nails', 'ציפורניים', 3, 0),
  ('brows_lashes', 'גבות וריסים', 4, 0),
  ('cosmetics', 'קוסמטיקה', 5, 0),
  ('grooming', 'טיפוח', 6, 0),
  ('fitness', 'כושר', 7, 0),
  ('other', 'אחר', 8, 0);

-- Ad placements (house ads only for now; external networks stay off — see feature_flags).
CREATE TABLE ad_placements (
  key         TEXT PRIMARY KEY CHECK (key IN ('business_after_services', 'booking_confirmation')),
  is_enabled  INTEGER NOT NULL DEFAULT 0 CHECK (is_enabled IN (0, 1)),
  updated_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at  INTEGER NOT NULL
);
INSERT INTO ad_placements (key, is_enabled, updated_at) VALUES
  ('business_after_services', 0, 0),
  ('booking_confirmation', 0, 0);

CREATE INDEX idx_bookings_business_status ON bookings(business_id, status, starts_at);
CREATE INDEX idx_customers_business_email ON customers(business_id, email);
