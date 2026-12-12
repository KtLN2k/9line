-- Manual approval (off by default): with approval_required on, an online booking is first a
-- request. It holds its time (booking_reservations rows whose block_id is the request id) until
-- the owner approves it, declines it, the customer withdraws it, or it expires. Approval turns it
-- into an ordinary confirmed booking, so the bookings table and everything that reads it are
-- unchanged.
ALTER TABLE businesses ADD COLUMN approval_required INTEGER NOT NULL DEFAULT 0 CHECK (approval_required IN (0, 1));

CREATE TABLE booking_requests (
  id                    TEXT PRIMARY KEY,
  business_id           TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  customer_id           TEXT NOT NULL REFERENCES customers(id),
  staff_id              TEXT NOT NULL REFERENCES staff(id),
  service_id            TEXT REFERENCES services(id) ON DELETE SET NULL,
  service_name          TEXT NOT NULL,
  price_agorot          INTEGER NOT NULL CHECK (price_agorot >= 0),
  duration_minutes      INTEGER NOT NULL CHECK (duration_minutes > 0),
  buffer_before_minutes INTEGER NOT NULL DEFAULT 0,
  buffer_after_minutes  INTEGER NOT NULL DEFAULT 0,
  add_on_service_ids    TEXT NOT NULL DEFAULT '[]',
  starts_at             INTEGER NOT NULL,
  ends_at               INTEGER NOT NULL,
  customer_note         TEXT,
  idempotency_key       TEXT,
  -- The customer's link: the same token becomes the booking's manage link once approved.
  token_id              TEXT NOT NULL,
  token_hash            TEXT NOT NULL UNIQUE,
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','expired','withdrawn')),
  booking_id            TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  expires_at            INTEGER NOT NULL,
  decided_at            INTEGER,
  decided_by            TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at            INTEGER NOT NULL,
  CHECK (ends_at > starts_at)
);
CREATE INDEX idx_booking_requests_business ON booking_requests(business_id, status, starts_at);
CREATE INDEX idx_booking_requests_expiry ON booking_requests(status, expires_at);
CREATE UNIQUE INDEX idx_booking_requests_idempotency ON booking_requests(business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
