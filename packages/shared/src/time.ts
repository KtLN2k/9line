/**
 * Timezone helpers built on Intl only (works in Workers and browsers, no tz database shipped).
 * Storage rule: every instant is UTC epoch milliseconds. Wall-clock values (opening hours,
 * a customer's chosen "10:00") are interpreted in the business timezone.
 */

export const DEFAULT_TIMEZONE = 'Asia/Jerusalem';
export const LOCALE = 'he-IL';
/** Israeli week starts on Sunday. Index matches Date#getUTCDay (0 = Sunday). */
export const WEEK_START_DAY = 0;

export interface LocalDate {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export interface ZonedParts extends LocalDate {
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
}

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'short',
    });
    partsFormatterCache.set(timeZone, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of a UTC instant in a timezone. */
export function getZonedParts(utcMs: number, timeZone: string): ZonedParts {
  const out: Record<string, string> = {};
  for (const p of partsFormatter(timeZone).formatToParts(new Date(utcMs))) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS[out.weekday ?? ''] ?? 0,
  };
}

/** Offset (ms) of the timezone from UTC at a given instant. Israel: +2h winter, +3h summer. */
export function getOffsetMs(utcMs: number, timeZone: string): number {
  const p = getZonedParts(utcMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

export type WallTimeResolution =
  | { kind: 'ok'; utcMs: number }
  /** Clocks jumped forward; this wall time never happens on that date. */
  | { kind: 'nonexistent'; nextValidUtcMs: number }
  /** Clocks fell back; this wall time happens twice. `utcMs` is the earlier occurrence. */
  | { kind: 'ambiguous'; utcMs: number; laterUtcMs: number };

/** Resolve a local date + minutes-from-midnight in a timezone into UTC. */
export function wallTimeToUtc(date: LocalDate, minutesOfDay: number, timeZone: string): WallTimeResolution {
  if (!Number.isInteger(minutesOfDay) || minutesOfDay < 0 || minutesOfDay > 24 * 60) {
    throw new RangeError(`minutesOfDay out of range: ${minutesOfDay}`);
  }
  const naive = Date.UTC(date.year, date.month - 1, date.day, 0, minutesOfDay);
  // Offsets in effect a day before/after bracket any single transition on that date.
  const candidates = new Set<number>();
  for (const probe of [naive - 86_400_000, naive, naive + 86_400_000]) {
    candidates.add(naive - getOffsetMs(probe, timeZone));
  }
  const matches = [...candidates]
    .filter((utc) => {
      const back = Date.UTC(date.year, date.month - 1, date.day, 0, minutesOfDay);
      return utc + getOffsetMs(utc, timeZone) === back;
    })
    .sort((a, b) => a - b);

  if (matches.length === 1) return { kind: 'ok', utcMs: matches[0] as number };
  if (matches.length >= 2) {
    return {
      kind: 'ambiguous',
      utcMs: matches[0] as number,
      laterUtcMs: matches[matches.length - 1] as number,
    };
  }
  // Gap: the first valid instant after the jump is the transition itself (e.g. 03:00 when 02:00 → 03:00).
  const a = naive - getOffsetMs(naive + 86_400_000, timeZone);
  const b = naive - getOffsetMs(naive - 86_400_000, timeZone);
  return { kind: 'nonexistent', nextValidUtcMs: findTransition(Math.min(a, b), Math.max(a, b), timeZone) };
}

/** Binary-search the first minute in (lo, hi] whose offset differs from lo's offset. */
function findTransition(lo: number, hi: number, timeZone: string): number {
  const base = getOffsetMs(lo, timeZone);
  let low = lo;
  let high = hi;
  while (high - low > 60_000) {
    const mid = low + Math.max(1, Math.floor((high - low) / 120_000)) * 60_000;
    if (getOffsetMs(mid, timeZone) === base) low = mid;
    else high = mid;
  }
  return high;
}

/** UTC instant of local midnight (start of day) for a date; handles zones where midnight may be skipped. */
export function startOfLocalDayUtc(date: LocalDate, timeZone: string): number {
  const r = wallTimeToUtc(date, 0, timeZone);
  return r.kind === 'nonexistent' ? r.nextValidUtcMs : r.utcMs;
}

/** Calendar arithmetic on local dates (no timezone involved). */
export function addDays(date: LocalDate, days: number): LocalDate {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function weekdayOf(date: LocalDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

/** Sunday-based week containing the date. */
export function startOfWeek(date: LocalDate): LocalDate {
  return addDays(date, -((weekdayOf(date) - WEEK_START_DAY + 7) % 7));
}

export function toIsoDate(date: LocalDate): string {
  return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

export function parseIsoDate(value: string): LocalDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const date = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  const check = addDays(date, 0);
  return check.year === date.year && check.month === date.month && check.day === date.day ? date : null;
}

/** "14:05" — 24h clock in the given timezone. */
export function formatTime(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(utcMs));
}

/** "יום שלישי, 9 בדצמבר" */
export function formatLongDate(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(utcMs),
  );
}

/** "HH:MM" ↔ minutes from midnight, used for weekly hours. */
export function minutesToHhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function hhmmToMinutes(value: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : value === '24:00' ? 1440 : null;
}

/** "30 דקות", "שעה", "שעה ו־15 דקות", "שעתיים", "3 שעות ו־30 דקות". */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return m === 1 ? 'דקה' : `${m} דקות`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hours = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  return r ? `${hours} ו־${r === 1 ? 'דקה' : `${r} דקות`}` : hours;
}
