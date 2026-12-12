-- A customer's own reminder in the browser, about two hours before a booking, asked for from the
-- booking's confirmation or manage page. Kept with the booking only: no account, and the row goes
-- when the booking does (and is cleared a day after it). `reminded_for` is the start time the
-- reminder was sent for, so a booking moved to a new time is reminded again.
CREATE TABLE booking_push_subscriptions (
  id            TEXT PRIMARY KEY,
  booking_id    TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  endpoint      TEXT NOT NULL,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  reminded_for  INTEGER,
  created_at    INTEGER NOT NULL,
  UNIQUE (booking_id, endpoint)
);
CREATE INDEX idx_booking_push_booking ON booking_push_subscriptions(booking_id);
