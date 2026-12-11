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
