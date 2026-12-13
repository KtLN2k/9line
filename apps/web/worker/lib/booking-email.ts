// Booking email is paused. Existing databases have no opt-in row. Keep the
// reversible switch separate from account verification and password recovery.
export const BOOKING_EMAIL_SQL =
  "EXISTS (SELECT 1 FROM feature_flags WHERE key = 'booking_email' AND enabled = 1)";

export async function bookingEmailEnabled(db: D1Database) {
  return Boolean(await db.prepare(`SELECT ${BOOKING_EMAIL_SQL} AS enabled`).first<number>('enabled'));
}
