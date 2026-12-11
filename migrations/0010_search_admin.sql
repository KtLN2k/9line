-- 0010: business search (off until the platform admin turns it on) and admin tools.
-- Forward-only. Apply to preview before production, e.g.
--   wrangler d1 migrations apply 9line-preview-db --env preview --remote

-- Search stays off until the platform admin turns it on.
INSERT INTO feature_flags (key, enabled, updated_at) VALUES ('customer_search', 0, 0);

-- Moderation blocks are reversible and separate from deletion.
ALTER TABLE users ADD COLUMN blocked_at INTEGER;

-- The category a business is listed under. The original `category` column keeps its fixed set
-- (design defaults rely on it); categories the admin adds later live only here, with `category`
-- set to 'other'. NULL means "same as category".
ALTER TABLE businesses ADD COLUMN category_key TEXT REFERENCES categories(key);
UPDATE businesses SET category_key = category;
-- Owners explicitly choose whether their business appears in search results.
ALTER TABLE businesses ADD COLUMN search_listed INTEGER NOT NULL DEFAULT 0 CHECK (search_listed IN (0, 1));
-- Fixed area of the country (keys in packages/shared/src/search.ts), for search.
ALTER TABLE business_profiles ADD COLUMN area TEXT;
CREATE INDEX idx_businesses_search ON businesses(status, category_key);

-- Fixed service types per category, managed by the platform admin. Services may point to one,
-- so search filters by type instead of free text.
CREATE TABLE service_types (
  key           TEXT PRIMARY KEY,
  category_key  TEXT NOT NULL REFERENCES categories(key),
  label_he      TEXT NOT NULL,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_service_types_category ON service_types(category_key, sort_order);
INSERT INTO service_types (key, category_key, label_he, sort_order, updated_at) VALUES
  ('mens_cut', 'barber', 'תספורת גברים', 1, 0),
  ('beard', 'barber', 'עיצוב זקן', 2, 0),
  ('kids_cut', 'barber', 'תספורת ילדים', 3, 0),
  ('womens_cut', 'hair', 'תספורת נשים', 1, 0),
  ('hair_color', 'hair', 'צבע וגוונים', 2, 0),
  ('blowout', 'hair', 'פן ועיצוב', 3, 0),
  ('straightening', 'hair', 'החלקה', 4, 0),
  ('manicure', 'nails', 'מניקור', 1, 0),
  ('pedicure', 'nails', 'פדיקור', 2, 0),
  ('gel_polish', 'nails', 'לק ג׳ל', 3, 0),
  ('nail_extensions', 'nails', 'בניית ציפורניים', 4, 0),
  ('brow_shaping', 'brows_lashes', 'עיצוב גבות', 1, 0),
  ('lash_lift', 'brows_lashes', 'הרמת ריסים', 2, 0),
  ('lash_extensions', 'brows_lashes', 'הארכת ריסים', 3, 0),
  ('facial', 'cosmetics', 'טיפול פנים', 1, 0),
  ('waxing', 'cosmetics', 'הסרת שיער בשעווה', 2, 0),
  ('laser_removal', 'cosmetics', 'הסרת שיער בלייזר', 3, 0),
  ('massage', 'grooming', 'עיסוי', 1, 0),
  ('personal_training', 'fitness', 'אימון אישי', 1, 0),
  ('pilates', 'fitness', 'פילאטיס', 2, 0),
  ('yoga', 'fitness', 'יוגה', 3, 0);
ALTER TABLE services ADD COLUMN service_type_key TEXT REFERENCES service_types(key);

-- Suggestions for a new category or service type, from owners or visitors. No contact details.
CREATE TABLE taxonomy_suggestions (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('category', 'service_type')),
  category_key  TEXT REFERENCES categories(key),
  label         TEXT NOT NULL,
  note          TEXT,
  source        TEXT NOT NULL CHECK (source IN ('owner', 'visitor')),
  user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'dismissed')),
  created_at    INTEGER NOT NULL,
  resolved_at   INTEGER,
  resolved_by   TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_taxonomy_suggestions_status ON taxonomy_suggestions(status, created_at);

-- An ad spot on the search results page, off by default. 0009 already allows the key.
INSERT INTO ad_placements (key, is_enabled, updated_at) VALUES ('search_results', 0, 0);
