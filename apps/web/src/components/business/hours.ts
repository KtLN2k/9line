import { minutesToHhmm, type WeeklyHoursEntry } from '@9line/shared';
import { he } from '@9line/shared/i18n';

export interface HoursGroup {
  /** e.g. "א׳–ה׳" or "ו׳" */
  days: string;
  /** Accessible full day names, e.g. "ראשון עד חמישי" */
  daysLong: string;
  /** e.g. ["10:00–14:00", "16:00–20:00"]; empty when closed. */
  ranges: string[];
  /** First and last weekday of the group (0 = Sunday). */
  from: number;
  to: number;
}

/** Consecutive weekdays (Sunday first) with identical hours collapse into one line. */
export function groupHours(hours: WeeklyHoursEntry[]): HoursGroup[] {
  const sig = (weekday: number) =>
    hours
      .filter((h) => h.weekday === weekday)
      .sort((a, b) => a.startMinute - b.startMinute)
      .map((h) => `${minutesToHhmm(h.startMinute)}–${minutesToHhmm(h.endMinute)}`);
  const groups: { from: number; to: number; ranges: string[] }[] = [];
  for (let d = 0; d < 7; d++) {
    const ranges = sig(d);
    const last = groups.at(-1);
    if (last && last.ranges.join() === ranges.join()) last.to = d;
    else groups.push({ from: d, to: d, ranges });
  }
  return groups.map((g) => ({
    days:
      g.from === g.to
        ? (he.weekdaysShort[g.from] ?? '')
        : `${he.weekdaysShort[g.from]}–${he.weekdaysShort[g.to]}`,
    daysLong:
      g.from === g.to ? (he.weekdays[g.from] ?? '') : `${he.weekdays[g.from]} עד ${he.weekdays[g.to]}`,
    ranges: g.ranges,
    from: g.from,
    to: g.to,
  }));
}

export type OpenStatus =
  | { open: true; until: string }
  | { open: false; next: { inDays: number; weekday: number; at: string } | null };

/**
 * Open or closed right now by the weekly hours in the business's time zone, with when it closes
 * or when it next opens (within a week). Null when the business lists no hours at all.
 * Holidays and one-off closures are not part of the weekly hours, so this is a guide, like the
 * hours list it sits next to.
 */
export function openStatus(hours: WeeklyHoursEntry[], timeZone: string, now = Date.now()): OpenStatus | null {
  if (hours.length === 0) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const minute = Number(get('hour')) * 60 + Number(get('minute'));
  const day = (d: number) =>
    hours.filter((h) => h.weekday === d).sort((a, b) => a.startMinute - b.startMinute);
  const current = day(weekday).find((h) => h.startMinute <= minute && minute < h.endMinute);
  if (current) {
    // Back-to-back ranges (10–14, 14–20) read as one: close at the end of the run.
    let end = current.endMinute;
    for (const h of day(weekday)) if (h.startMinute === end) end = h.endMinute;
    return { open: true, until: minutesToHhmm(end) };
  }
  for (let i = 0; i < 8; i++) {
    const d = (weekday + i) % 7;
    const first = day(d).find((h) => i > 0 || h.startMinute > minute);
    if (first) return { open: false, next: { inDays: i, weekday: d, at: minutesToHhmm(first.startMinute) } };
  }
  return { open: false, next: null };
}
