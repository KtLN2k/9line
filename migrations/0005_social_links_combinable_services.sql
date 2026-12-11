-- 9line: social links on the business page, and services a customer can combine in one booking.
-- Additive only: two new columns with safe defaults. No table is rebuilt, dropped or rewritten,
-- and no existing row changes (existing services stay single-only until the owner marks them).

-- ───────────── Social links ─────────────
-- Stored as a handle or page name (never a full URL), like `instagram`; the page builds the link.
-- `facebook` already exists (0001_init) and is now filled in from the details form.
ALTER TABLE business_profiles ADD COLUMN tiktok TEXT;

-- ───────────── Combined bookings ─────────────
-- 1 = the customer may book this service together with other combinable services in one visit
-- (e.g. gel polish + manicure). The booking keeps one snapshot row with the combined name,
-- duration and price, so the calendar, emails, feeds and reschedule work unchanged.
ALTER TABLE services ADD COLUMN combinable INTEGER NOT NULL DEFAULT 0 CHECK (combinable IN (0, 1));
