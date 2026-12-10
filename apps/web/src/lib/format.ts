import {
  formatIsraeliPhone,
  formatLongDate,
  formatTime,
  getZonedParts,
  type LocalDate,
  toIsoDate,
} from '@9line/shared';

export const TZ = 'Asia/Jerusalem';

export const fmtTime = (ms: number, tz = TZ) => formatTime(ms, tz);
export const fmtLongDate = (ms: number, tz = TZ) => formatLongDate(ms, tz);
export const fmtPhone = (e164: string | null | undefined) => (e164 ? formatIsraeliPhone(e164) : '');

export function fmtShortDate(ms: number, tz = TZ): string {
  return new Intl.DateTimeFormat('he-IL', { timeZone: tz, day: 'numeric', month: 'numeric' }).format(ms);
}

export function fmtDayMonth(ms: number, tz = TZ): string {
  return new Intl.DateTimeFormat('he-IL', {
    timeZone: tz,
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  }).format(ms);
}

export function todayLocal(tz = TZ): LocalDate {
  const p = getZonedParts(Date.now(), tz);
  return { year: p.year, month: p.month, day: p.day };
}

export function isoOf(ms: number, tz = TZ): string {
  return toIsoDate(getZonedParts(ms, tz));
}

/** Durations like "שעה וחצי", "45 דק׳". */
export function fmtMinutes(m: number): string {
  if (m < 60) return `${m} דק׳`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hours = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  return r === 0 ? hours : r === 30 ? `${hours} וחצי` : `${hours} ו־${r} דק׳`;
}

export function fmtWindow(minutes: number): string {
  if (minutes === 0) return 'מועד התור';
  if (minutes % 1440 === 0) return minutes === 1440 ? '24 שעות' : `${minutes / 1440} ימים`;
  if (minutes % 60 === 0) return minutes === 60 ? 'שעה' : `${minutes / 60} שעות`;
  return `${minutes} דקות`;
}

/** "יום רביעי, 10 בדצמבר" in the business's time zone. */
export function fmtTodayLong(ms: number, tz = TZ): string {
  return new Intl.DateTimeFormat('he-IL', {
    timeZone: tz,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(ms);
}
