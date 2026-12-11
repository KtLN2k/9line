-- An ad spot on the website's home page, off by default like every other placement.
-- ad_placements has a fixed key list, so it is rebuilt; nothing references it.
-- 'search_results' is allowed here too, for the customer search page that comes next.
CREATE TABLE ad_placements_new (
  key         TEXT PRIMARY KEY CHECK (key IN ('business_after_services', 'booking_confirmation', 'landing_page', 'search_results')),
  is_enabled  INTEGER NOT NULL DEFAULT 0 CHECK (is_enabled IN (0, 1)),
  updated_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at  INTEGER NOT NULL
);
INSERT INTO ad_placements_new (key, is_enabled, updated_by, updated_at)
  SELECT key, is_enabled, updated_by, updated_at FROM ad_placements;
DROP TABLE ad_placements;
ALTER TABLE ad_placements_new RENAME TO ad_placements;
INSERT INTO ad_placements (key, is_enabled, updated_at) VALUES ('landing_page', 0, 0);
