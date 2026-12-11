-- Keep the add-on service IDs with the booking so rescheduling checks all assigned skills.
-- Existing single-service bookings have no add-ons.
ALTER TABLE bookings ADD COLUMN add_on_service_ids TEXT NOT NULL DEFAULT '[]';
