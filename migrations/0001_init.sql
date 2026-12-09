-- 9line V1 schema. Forward-only. Times: UTC epoch milliseconds. Money: integer agorot.
-- Every tenant-scoped table carries business_id with FK + index.

-- ───────────── Identity & auth (Better Auth maps onto these, ADR-0003) ─────────────
CREATE TABLE users (
  id               TEXT PRIMARY KEY,
  email            TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email_verified   INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  name             TEXT,
  image_url        TEXT,
  is_super_admin   INTEGER NOT NULL DEFAULT 0 CHECK (is_super_admin IN (0, 1)),
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  deleted_at       INTEGER
);

CREATE TABLE auth_accounts (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id        TEXT NOT NULL,          -- 'google' | 'email' | 'apple'
  account_id         TEXT NOT NULL,          -- provider subject
  access_token_enc   TEXT,                   -- AES-GCM ciphertext, never plaintext
  refresh_token_enc  TEXT,
  token_expires_at   INTEGER,
  scope              TEXT,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  UNIQUE (provider_id, account_id)
);
CREATE INDEX idx_auth_accounts_user ON auth_accounts(user_id);

CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,         -- SHA-256 of the cookie token
  expires_at   INTEGER NOT NULL,
  ip_hash      TEXT,
  user_agent   TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE auth_verifications (
  id           TEXT PRIMARY KEY,
  identifier   TEXT NOT NULL,                -- e.g. email for magic link
  value_hash   TEXT NOT NULL,
  expires_at   INTEGER NOT NULL,
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_auth_verifications_identifier ON auth_verifications(identifier);

-- ───────────── Tenancy ─────────────
CREATE TABLE businesses (
  id                 TEXT PRIMARY KEY,
  slug               TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name               TEXT NOT NULL,
  category           TEXT NOT NULL CHECK (category IN ('barber','hair','nails','brows_lashes','cosmetics','grooming','fitness','other')),
  timezone           TEXT NOT NULL DEFAULT 'Asia/Jerusalem',
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','suspended','closed')),
  suspended_reason   TEXT,
  is_demo            INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  booking_enabled    INTEGER NOT NULL DEFAULT 0 CHECK (booking_enabled IN (0, 1)),
  -- booking policy
  slot_interval_minutes      INTEGER NOT NULL DEFAULT 15 CHECK (slot_interval_minutes IN (5,10,15,20,30,60)),
  min_lead_minutes           INTEGER NOT NULL DEFAULT 60 CHECK (min_lead_minutes >= 0),
  horizon_days               INTEGER NOT NULL DEFAULT 60 CHECK (horizon_days BETWEEN 1 AND 365),
  cancel_window_minutes      INTEGER NOT NULL DEFAULT 1440 CHECK (cancel_window_minutes >= 0),
  customer_contact_required  TEXT NOT NULL DEFAULT 'phone' CHECK (customer_contact_required IN ('phone','email','phone_or_email')),
  published_at       INTEGER,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX idx_businesses_status ON businesses(status);

CREATE TABLE memberships (
  id           TEXT PRIMARY KEY,
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('business_owner','staff')),
  created_at   INTEGER NOT NULL,
  UNIQUE (business_id, user_id)
);
CREATE INDEX idx_memberships_user ON memberships(user_id);

CREATE TABLE media (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('logo','cover','gallery')),
  r2_key        TEXT NOT NULL UNIQUE,
  mime_type     TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp','image/avif')),
  byte_size     INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  width         INTEGER,
  height        INTEGER,
  alt_he        TEXT NOT NULL,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  deleted_at    INTEGER
);
CREATE INDEX idx_media_business ON media(business_id, kind, sort_order);

CREATE TABLE business_profiles (
  business_id      TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  description      TEXT,
  address          TEXT,
  city             TEXT,
  phone            TEXT,
  public_email     TEXT,
  instagram        TEXT,
  facebook         TEXT,
  website          TEXT,
  logo_media_id    TEXT REFERENCES media(id) ON DELETE SET NULL,
  cover_media_id   TEXT REFERENCES media(id) ON DELETE SET NULL,
  updated_at       INTEGER NOT NULL
);

-- ───────────── Catalog & staff ─────────────
CREATE TABLE services (
  id                    TEXT PRIMARY KEY,
  business_id           TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name                  TEXT NOT NULL,
  description           TEXT,
  duration_minutes      INTEGER NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 720 AND duration_minutes % 5 = 0),
  buffer_before_minutes INTEGER NOT NULL DEFAULT 0 CHECK (buffer_before_minutes >= 0 AND buffer_before_minutes % 5 = 0),
  buffer_after_minutes  INTEGER NOT NULL DEFAULT 0 CHECK (buffer_after_minutes >= 0 AND buffer_after_minutes % 5 = 0),
  price_agorot          INTEGER NOT NULL CHECK (price_agorot >= 0),
  price_is_from         INTEGER NOT NULL DEFAULT 0 CHECK (price_is_from IN (0, 1)),
  color                 TEXT,
  sort_order            INTEGER NOT NULL DEFAULT 0,
  is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  archived_at           INTEGER,                 -- soft delete keeps booking history intact
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL
);
CREATE INDEX idx_services_business ON services(business_id, sort_order);

CREATE TABLE staff (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,  -- null = no login (e.g. solo owner's chair)
  display_name  TEXT NOT NULL,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  archived_at   INTEGER,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_staff_business ON staff(business_id);

CREATE TABLE staff_services (
  business_id  TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  staff_id     TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  service_id   TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (staff_id, service_id)
);
CREATE INDEX idx_staff_services_business ON staff_services(business_id);
CREATE INDEX idx_staff_services_service ON staff_services(service_id);

-- Weekly recurring hours in local wall time (minutes from midnight). Multiple rows per day = breaks.
CREATE TABLE weekly_hours (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  staff_id      TEXT REFERENCES staff(id) ON DELETE CASCADE,   -- null = business opening hours
  weekday       INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),  -- 0 = Sunday
  start_minute  INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1440),
  end_minute    INTEGER NOT NULL CHECK (end_minute BETWEEN 0 AND 1440),
  CHECK (end_minute > start_minute)
);
CREATE INDEX idx_weekly_hours_business ON weekly_hours(business_id, staff_id, weekday);

-- Date-specific overrides: closed days, vacations, special hours.
CREATE TABLE availability_exceptions (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  staff_id      TEXT REFERENCES staff(id) ON DELETE CASCADE,   -- null = whole business
  kind          TEXT NOT NULL CHECK (kind IN ('closed','open')),
  starts_at     INTEGER NOT NULL,
  ends_at       INTEGER NOT NULL,
  note          TEXT,
  created_at    INTEGER NOT NULL,
  CHECK (ends_at > starts_at)
);
CREATE INDEX idx_exceptions_business ON availability_exceptions(business_id, starts_at);

-- ───────────── Customers & bookings ─────────────
CREATE TABLE customers (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  phone_e164    TEXT,
  email         TEXT COLLATE NOCASE,
  notes         TEXT,                         -- owner's private notes
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  deleted_at    INTEGER,
  CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX idx_customers_business ON customers(business_id, name);
CREATE UNIQUE INDEX idx_customers_business_phone ON customers(business_id, phone_e164) WHERE phone_e164 IS NOT NULL;

CREATE TABLE bookings (
  id                    TEXT PRIMARY KEY,
  business_id           TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  confirmation_code     TEXT NOT NULL,               -- short human code, unique per business
  customer_id           TEXT NOT NULL REFERENCES customers(id),
  staff_id              TEXT NOT NULL REFERENCES staff(id),
  service_id            TEXT REFERENCES services(id) ON DELETE SET NULL,
  -- snapshot at booking time
  service_name          TEXT NOT NULL,
  price_agorot          INTEGER NOT NULL CHECK (price_agorot >= 0),
  duration_minutes      INTEGER NOT NULL CHECK (duration_minutes > 0),
  buffer_before_minutes INTEGER NOT NULL DEFAULT 0,
  buffer_after_minutes  INTEGER NOT NULL DEFAULT 0,
  starts_at             INTEGER NOT NULL,
  ends_at               INTEGER NOT NULL,
  status                TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','canceled','completed','no_show')),
  source                TEXT NOT NULL CHECK (source IN ('online','manual','external')),
  customer_note         TEXT,
  idempotency_key       TEXT,
  canceled_at           INTEGER,
  canceled_by           TEXT CHECK (canceled_by IN ('customer','business','system')),
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL,
  CHECK (ends_at > starts_at),
  UNIQUE (business_id, confirmation_code)
);
CREATE INDEX idx_bookings_business_start ON bookings(business_id, starts_at);
CREATE INDEX idx_bookings_staff_start ON bookings(staff_id, starts_at);
CREATE INDEX idx_bookings_customer ON bookings(customer_id);
CREATE UNIQUE INDEX idx_bookings_idempotency ON bookings(business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Concurrency guard (ADR-0002): one row per 5-minute tick a booking occupies, incl. buffers.
-- booking_id NULL + block_id set = external/manual busy block (e.g. Google free/busy).
CREATE TABLE booking_reservations (
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  resource_id   TEXT NOT NULL,                -- staff id (future: room/chair)
  tick          INTEGER NOT NULL,             -- floor(epoch_ms / 300000)
  booking_id    TEXT REFERENCES bookings(id) ON DELETE CASCADE,
  block_id      TEXT,
  CHECK ((booking_id IS NOT NULL) <> (block_id IS NOT NULL)),
  UNIQUE (resource_id, tick)
);
CREATE INDEX idx_reservations_booking ON booking_reservations(booking_id);
CREATE INDEX idx_reservations_block ON booking_reservations(block_id);
CREATE INDEX idx_reservations_business_tick ON booking_reservations(business_id, tick);

-- Audit trail for every booking state change.
CREATE TABLE booking_events (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  booking_id    TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('created','rescheduled','canceled','completed','no_show','note')),
  actor_type    TEXT NOT NULL CHECK (actor_type IN ('customer','user','system')),
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  data_json     TEXT,                         -- e.g. {"from":…,"to":…}; no free-text PII
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_booking_events_booking ON booking_events(booking_id, created_at);

-- Customer manage links. Only the SHA-256 hash of the token is stored.
CREATE TABLE booking_tokens (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  booking_id    TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,
  scope         TEXT NOT NULL DEFAULT 'manage' CHECK (scope IN ('manage')),
  expires_at    INTEGER NOT NULL,
  revoked_at    INTEGER,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_booking_tokens_booking ON booking_tokens(booking_id);

-- ───────────── Calendar integrations ─────────────
CREATE TABLE calendar_connections (
  id                 TEXT PRIMARY KEY,
  business_id        TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  staff_id           TEXT REFERENCES staff(id) ON DELETE CASCADE,
  provider           TEXT NOT NULL CHECK (provider IN ('google')),
  external_calendar_id TEXT,
  access_token_enc   TEXT,
  refresh_token_enc  TEXT,
  token_expires_at   INTEGER,
  scope              TEXT,
  sync_freebusy      INTEGER NOT NULL DEFAULT 0 CHECK (sync_freebusy IN (0, 1)),
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked','error')),
  last_error         TEXT,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX idx_calendar_connections_business ON calendar_connections(business_id);

CREATE TABLE calendar_events (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  connection_id       TEXT NOT NULL REFERENCES calendar_connections(id) ON DELETE CASCADE,
  booking_id          TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  external_event_id   TEXT NOT NULL,           -- stable id derived from booking id → idempotent upserts
  last_synced_at      INTEGER,
  UNIQUE (connection_id, booking_id)
);
CREATE INDEX idx_calendar_events_business ON calendar_events(business_id);

-- ───────────── Notifications ─────────────
CREATE TABLE notification_outbox (
  id              TEXT PRIMARY KEY,
  business_id     TEXT REFERENCES businesses(id) ON DELETE CASCADE,
  channel         TEXT NOT NULL CHECK (channel IN ('email','push','inbox','calendar')),
  template        TEXT NOT NULL,
  payload_json    TEXT NOT NULL,
  dedupe_key      TEXT NOT NULL UNIQUE,
  run_at          INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed','dead','canceled')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  last_error      TEXT,
  booking_id      TEXT REFERENCES bookings(id) ON DELETE CASCADE,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX idx_outbox_due ON notification_outbox(status, run_at);
CREATE INDEX idx_outbox_booking ON notification_outbox(booking_id);

CREATE TABLE notifications (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id       TEXT REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  title         TEXT NOT NULL,
  body          TEXT,
  booking_id    TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  read_at       INTEGER,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_notifications_inbox ON notifications(business_id, user_id, created_at);

-- ───────────── Advertising (house ads; off by default, Stage 6) ─────────────
CREATE TABLE campaigns (
  id               TEXT PRIMARY KEY,
  advertiser_name  TEXT NOT NULL,
  name             TEXT NOT NULL,
  categories_json  TEXT NOT NULL DEFAULT '[]',   -- business categories to show on
  starts_at        INTEGER NOT NULL,
  ends_at          INTEGER NOT NULL,
  status           TEXT NOT NULL DEFAULT 'paused' CHECK (status IN ('active','paused','ended')),
  weight           INTEGER NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 100),
  created_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  CHECK (ends_at > starts_at)
);

CREATE TABLE creatives (
  id                TEXT PRIMARY KEY,
  campaign_id       TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  headline          TEXT NOT NULL,
  body              TEXT,
  image_r2_key      TEXT,
  image_alt_he      TEXT,
  image_rights_note TEXT NOT NULL,               -- who owns the image and on what license
  target_url        TEXT NOT NULL CHECK (target_url LIKE 'https://%'),
  approved_at       INTEGER,
  approved_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at        INTEGER NOT NULL
);
CREATE INDEX idx_creatives_campaign ON creatives(campaign_id);

-- Aggregates only — no per-visitor rows, no identifiers.
CREATE TABLE daily_analytics (
  day            TEXT NOT NULL,                  -- YYYY-MM-DD (Asia/Jerusalem)
  business_id    TEXT NOT NULL DEFAULT '',       -- '' = platform-wide
  metric         TEXT NOT NULL,                  -- page_view, booking_created, ad_impression, ad_click …
  dimension      TEXT NOT NULL DEFAULT '',       -- e.g. creative id
  value          INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, business_id, metric, dimension)
);

CREATE TABLE feature_flags (
  key          TEXT PRIMARY KEY,
  enabled      INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  updated_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at   INTEGER NOT NULL
);
INSERT INTO feature_flags (key, enabled, updated_at) VALUES
  ('ads_house', 0, 0),
  ('ads_external_provider', 0, 0),
  ('google_calendar', 0, 0),
  ('web_push', 0, 0);

CREATE TABLE audit_logs (
  id            TEXT PRIMARY KEY,
  business_id   TEXT REFERENCES businesses(id) ON DELETE SET NULL,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action        TEXT NOT NULL,                  -- e.g. business.publish, admin.suspend
  target_type   TEXT,
  target_id     TEXT,
  data_json     TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_audit_business ON audit_logs(business_id, created_at);
CREATE INDEX idx_audit_actor ON audit_logs(actor_user_id, created_at);
