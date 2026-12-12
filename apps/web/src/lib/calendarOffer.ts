import type { IntegrationsStatus } from '@9line/shared';

/**
 * Pure helpers for the two calendar shortcuts: the owner's "put your bookings in your calendar" card
 * and the customer's "add this booking to my calendar" buttons. Kept free of React for unit tests.
 */

/** iPhone, iPad (which reports itself as a Mac) and Mac: the .ics file opens Apple Calendar there. */
export function isAppleDevice(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && (maxTouchPoints > 1 || !/Android/.test(userAgent));
}

/** Which calendar the owner is offered first, and whether the card shows at all. */
export interface CalendarOffer {
  show: boolean;
  google: boolean;
  apple: boolean;
  /** The option that goes first: Apple on Apple devices, Google elsewhere. */
  first: 'google' | 'apple';
}

/**
 * The card shows only while no calendar receives the bookings yet. A Google account that is
 * connected but still needs a calendar chosen counts as "almost done", so the card points there.
 */
export function calendarOffer(status: IntegrationsStatus, apple: boolean): CalendarOffer {
  const g = status.google.state;
  const googleInUse = g === 'connected' || g === 'error';
  const feedInUse = status.feed.active;
  const google = g === 'disconnected' || g === 'needs_calendar';
  const show = !googleInUse && !feedInUse;
  return { show, google, apple: true, first: apple || !google ? 'apple' : 'google' };
}

export const CALENDAR_PROMPT_DISMISSED = (businessId: string) =>
  `9line:calendar-prompt-dismissed:${businessId}`;

/** Set by the card before it sends the owner to Google, so the return can finish in one step. */
export const QUICK_GOOGLE_CONNECT = '9line:gcal-quick-connect';

/** Same-origin .ics path for a booking's manage token. */
export function bookingIcsPath(manageToken: string): string {
  return `/api/v1/public/manage/${encodeURIComponent(manageToken)}/ics`;
}
