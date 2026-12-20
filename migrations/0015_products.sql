-- Display-only catalog. No relation to services, bookings or reservation ticks.
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
  description TEXT CHECK(length(description) <= 500),
  price_agorot INTEGER NOT NULL CHECK(price_agorot BETWEEN 0 AND 99999999),
  shown INTEGER NOT NULL DEFAULT 1 CHECK(shown IN (0, 1)),
  photo BLOB CHECK(length(photo) <= 614400),
  mime_type TEXT,
  photo_version INTEGER,
  created_at INTEGER NOT NULL,
  CHECK ((photo IS NULL) = (mime_type IS NULL) AND (photo IS NULL) = (photo_version IS NULL))
);
CREATE INDEX IF NOT EXISTS products_business ON products(business_id, created_at DESC);
