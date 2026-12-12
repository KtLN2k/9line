/**
 * "Add to my calendar" links for one booking, used on the confirmation screen, the customer's manage
 * page and the confirmation email. Google and Outlook take a prefilled event in the URL; Apple
 * calendars (and anything else) use the booking's .ics file, which the server builds.
 */
export interface CalendarEventInput {
  title: string;
  startsAt: number;
  endsAt: number;
  details: string;
  location: string | null;
  timeZone: string;
}

/** UTC basic format, as Google's `dates` parameter wants it: 20261212T071500Z. */
export function utcStamp(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

export function googleCalendarUrl(e: CalendarEventInput): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${utcStamp(e.startsAt)}/${utcStamp(e.endsAt)}`,
    details: e.details,
    ctz: e.timeZone,
  });
  if (e.location) params.set('location', e.location);
  return `https://calendar.google.com/calendar/render?${params}`;
}

export function outlookCalendarUrl(e: CalendarEventInput): string {
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: e.title,
    startdt: new Date(e.startsAt).toISOString(),
    enddt: new Date(e.endsAt).toISOString(),
    body: e.details,
  });
  if (e.location) params.set('location', e.location);
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params}`;
}
