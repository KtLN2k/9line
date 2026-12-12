import { getZonedParts } from '@9line/shared';

/** RFC 5545 calendar files: one booking (UTC times), and the owner's subscription feed. */
function stamp(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

function escapeText(v: string): string {
  return v
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Fold lines at 75 octets as the RFC requires. */
export function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = '';
  for (const ch of line) {
    if (new TextEncoder().encode(current + ch).length > (out.length ? 74 : 75)) {
      out.push(current);
      current = ch;
    } else current += ch;
  }
  out.push(current);
  return out.join('\r\n ');
}

export function bookingIcs(b: {
  id: string;
  startsAt: number;
  endsAt: number;
  title: string;
  location: string | null;
  description: string;
  url: string;
  canceled?: boolean;
}): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//9line//booking//HE',
    'CALSCALE:GREGORIAN',
    `METHOD:${b.canceled ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT',
    `UID:${b.id}@9line`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(b.startsAt)}`,
    `DTEND:${stamp(b.endsAt)}`,
    `SUMMARY:${escapeText(b.title)}`,
    b.location ? `LOCATION:${escapeText(b.location)}` : '',
    `DESCRIPTION:${escapeText(b.description)}`,
    `URL:${b.url}`,
    `STATUS:${b.canceled ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(b.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/**
 * Israel's rules since 2013 (tzdb): summer time from the Friday before the last Sunday of March,
 * 02:00, to the last Sunday of October, 02:00. Calendar apps apply these to TZID times, so events
 * keep their wall-clock time across the switch.
 */
const JERUSALEM_VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Asia/Jerusalem',
  'X-LIC-LOCATION:Asia/Jerusalem',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0300',
  'TZNAME:IDT',
  'DTSTART:19700327T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=23,24,25,26,27,28,29;BYDAY=FR',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0300',
  'TZOFFSETTO:+0200',
  'TZNAME:IST',
  'DTSTART:19701025T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** `;TZID=Asia/Jerusalem:20260327T103000` for Israel, plain UTC (`:…Z`) for any other zone. */
function zoned(ms: number, timeZone: string): string {
  if (timeZone !== 'Asia/Jerusalem') return `:${stamp(ms)}`;
  const p = getZonedParts(ms, timeZone);
  return `;TZID=Asia/Jerusalem:${pad(p.year, 4)}${pad(p.month)}${pad(p.day)}T${pad(p.hour)}${pad(p.minute)}${pad(p.second)}`;
}

export interface FeedEvent {
  id: string;
  startsAt: number;
  endsAt: number;
  updatedAt: number;
  createdAt: number;
  /** Times the booking was moved or changed: clients use it to replace their copy. */
  sequence: number;
  title: string;
  description: string;
  url: string;
}

/**
 * The owner's read-only subscription feed. Canceled bookings are left out: subscribed calendars
 * mirror the feed, so a booking that disappears is removed on the next refresh.
 * UIDs are `<booking id>@9line`, stable across reschedules.
 */
export function bookingsFeed(opts: { name: string; timeZone: string; events: FeedEvent[] }): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//9line//bookings feed//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(opts.name)}`,
    `X-WR-TIMEZONE:${opts.timeZone}`,
    // Hints only: Apple Calendar refreshes subscriptions on its own schedule.
    'REFRESH-INTERVAL;VALUE=DURATION:PT15M',
    'X-PUBLISHED-TTL:PT15M',
    ...(opts.timeZone === 'Asia/Jerusalem' ? JERUSALEM_VTIMEZONE : []),
  ];
  for (const e of opts.events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@9line`,
      `DTSTAMP:${stamp(e.updatedAt)}`,
      `CREATED:${stamp(e.createdAt)}`,
      `LAST-MODIFIED:${stamp(e.updatedAt)}`,
      `SEQUENCE:${e.sequence}`,
      `DTSTART${zoned(e.startsAt, opts.timeZone)}`,
      `DTEND${zoned(e.endsAt, opts.timeZone)}`,
      `SUMMARY:${escapeText(e.title)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      `URL:${e.url}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
