-- 9line Phase 2C: page customization, calendar sync, calendar feeds. Additive only:
-- no existing table is rebuilt or dropped (rebuilding `media` would cascade-delete media_blobs).

-- ───────────── Page appearance ─────────────
-- Published look of the public page: {"accent":"#rrggbb"|null,"font":key|null,"logoStyle":...}.
-- NULL = 9line defaults.
ALTER TABLE business_profiles ADD COLUMN theme_json TEXT;
-- Unpublished edits from the page editor: {"theme":{...},"gallery":[media ids in display order]}.
-- NULL = no pending draft. Publishing copies it to theme_json / media.shown + sort_order.
ALTER TABLE business_profiles ADD COLUMN page_draft_json TEXT;
ALTER TABLE business_profiles ADD COLUMN page_draft_updated_at INTEGER;

-- Gallery photos shown on the public page (at most 5, enforced by the API). Businesses that had
-- more than 5 before this limit keep every photo; they choose which ones are shown.
ALTER TABLE media ADD COLUMN shown INTEGER NOT NULL DEFAULT 1 CHECK (shown IN (0, 1));

-- ───────────── OAuth purpose ─────────────
-- An authorization request is either a sign-in or connecting a business calendar.
ALTER TABLE oauth_states ADD COLUMN purpose TEXT NOT NULL DEFAULT 'login'
  CHECK (purpose IN ('login', 'calendar'));
ALTER TABLE oauth_states ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE oauth_states ADD COLUMN business_id TEXT REFERENCES businesses(id) ON DELETE CASCADE;

-- ───────────── Google Calendar sync ─────────────
-- Status 'active' only after a target calendar was chosen and a test call succeeded.
ALTER TABLE calendar_connections ADD COLUMN account_email TEXT;
ALTER TABLE calendar_connections ADD COLUMN calendar_name TEXT;
ALTER TABLE calendar_connections ADD COLUMN last_synced_at INTEGER;
ALTER TABLE calendar_connections ADD COLUMN connected_by TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX idx_calendar_connections_one_google
  ON calendar_connections(business_id, provider) WHERE staff_id IS NULL AND status != 'revoked';

-- Booking ↔ Google event mapping: what was last written, so retries never duplicate events.
ALTER TABLE calendar_events ADD COLUMN state TEXT NOT NULL DEFAULT 'synced'
  CHECK (state IN ('synced', 'deleted'));
ALTER TABLE calendar_events ADD COLUMN synced_version INTEGER;

-- ───────────── Calendar subscription feed (Apple Calendar / any ICS client) ─────────────
-- The URL carries a random token; only its SHA-256 is stored. Revoking or renewing a link
-- marks the old row revoked (its URL stops working at once).
CREATE TABLE calendar_feeds (
  id                TEXT PRIMARY KEY,
  business_id       TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  token_hash        TEXT NOT NULL UNIQUE,
  created_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at        INTEGER NOT NULL,
  last_fetched_at   INTEGER,
  revoked_at        INTEGER
);
CREATE INDEX idx_calendar_feeds_business ON calendar_feeds(business_id, revoked_at);
