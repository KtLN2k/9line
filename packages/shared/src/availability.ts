/**
 * Availability engine (pure, no I/O). The Worker loads hours, exceptions and reservations for one
 * resource and asks this module which start times are bookable. The same function is run again
 * inside the booking transaction path, so the client's view is never trusted.
 *
 * Rules
 * - Opening hours are wall-clock minutes in the business timezone; DST is resolved per date.
 * - An `open` exception that overlaps a date replaces that date's weekly hours (special hours).
 * - `closed` exceptions (vacation, holiday, blocked time) are subtracted.
 * - The service itself must fit inside one open interval; buffers must not collide with other
 *   reservations but may extend outside opening hours.
 * - Starts are aligned to the slot interval from the start of each open interval.
 * - No start earlier than now + min lead, none later than now + horizon.
 */
import { RESERVATION_TICK_MINUTES } from './contracts';
import { addDays, type LocalDate, startOfLocalDayUtc, wallTimeToUtc, weekdayOf } from './time';

export const TICK_MS = RESERVATION_TICK_MINUTES * 60_000;
const MINUTE = 60_000;

export interface HoursRange {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface ExceptionRange {
  kind: 'open' | 'closed';
  startsAt: number;
  endsAt: number;
}

export interface ServiceTiming {
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
}

export interface BookingPolicy {
  slotIntervalMinutes: number;
  minLeadMinutes: number;
  horizonDays: number;
}

export interface DayAvailabilityInput {
  timeZone: string;
  date: LocalDate;
  now: number;
  hours: HoursRange[];
  exceptions: ExceptionRange[];
  /** Reservation ticks already taken for this resource. */
  busyTicks: ReadonlySet<number>;
  service: ServiceTiming;
  policy: BookingPolicy;
}

interface Interval {
  start: number;
  end: number;
}

/** Reservation ticks a booking occupies, buffers included. Half-open: [start, end). */
export function occupiedTicks(
  startsAt: number,
  endsAt: number,
  bufferBeforeMin = 0,
  bufferAfterMin = 0,
): number[] {
  const from = Math.floor((startsAt - bufferBeforeMin * MINUTE) / TICK_MS);
  const to = Math.ceil((endsAt + bufferAfterMin * MINUTE) / TICK_MS);
  const ticks: number[] = [];
  for (let t = from; t < to; t++) ticks.push(t);
  return ticks;
}

function resolveWall(date: LocalDate, minute: number, timeZone: string, edge: 'start' | 'end'): number {
  const r = wallTimeToUtc(date, minute, timeZone);
  if (r.kind === 'ok') return r.utcMs;
  if (r.kind === 'nonexistent') return r.nextValidUtcMs;
  // Ambiguous (clocks fall back): open at the first occurrence, close at the last.
  return edge === 'start' ? r.utcMs : r.laterUtcMs;
}

function subtract(intervals: Interval[], cut: Interval): Interval[] {
  const out: Interval[] = [];
  for (const i of intervals) {
    if (cut.end <= i.start || cut.start >= i.end) {
      out.push(i);
      continue;
    }
    if (cut.start > i.start) out.push({ start: i.start, end: cut.start });
    if (cut.end < i.end) out.push({ start: cut.end, end: i.end });
  }
  return out;
}

/** Open intervals (UTC) of a local date after weekly hours, special hours and closures. */
export function openIntervalsForDate(
  date: LocalDate,
  timeZone: string,
  hours: HoursRange[],
  exceptions: ExceptionRange[],
): Interval[] {
  const dayStart = startOfLocalDayUtc(date, timeZone);
  const dayEnd = startOfLocalDayUtc(addDays(date, 1), timeZone);

  const specials = exceptions
    .filter((e) => e.kind === 'open' && e.endsAt > dayStart && e.startsAt < dayEnd)
    .map((e) => ({ start: Math.max(e.startsAt, dayStart), end: Math.min(e.endsAt, dayEnd) }));

  let intervals: Interval[];
  if (specials.length > 0) {
    intervals = specials;
  } else {
    const weekday = weekdayOf(date);
    intervals = hours
      .filter((h) => h.weekday === weekday && h.endMinute > h.startMinute)
      .map((h) => ({
        start: resolveWall(date, h.startMinute, timeZone, 'start'),
        end: resolveWall(date, h.endMinute, timeZone, 'end'),
      }))
      .filter((i) => i.end > i.start);
  }

  for (const e of exceptions) {
    if (e.kind === 'closed') intervals = subtract(intervals, { start: e.startsAt, end: e.endsAt });
  }
  return intervals.sort((a, b) => a.start - b.start);
}

/** Bookable start instants (UTC ms) for one resource on one local date. */
export function availableStarts(input: DayAvailabilityInput): number[] {
  const { service, policy, now, busyTicks } = input;
  const durationMs = service.durationMinutes * MINUTE;
  const step = Math.max(RESERVATION_TICK_MINUTES, policy.slotIntervalMinutes) * MINUTE;
  const earliest = now + policy.minLeadMinutes * MINUTE;
  const latest = now + policy.horizonDays * 86_400_000;

  const starts = new Set<number>();
  for (const interval of openIntervalsForDate(input.date, input.timeZone, input.hours, input.exceptions)) {
    for (let start = interval.start; start + durationMs <= interval.end; start += step) {
      if (start < earliest || start > latest) continue;
      const ticks = occupiedTicks(
        start,
        start + durationMs,
        service.bufferBeforeMinutes,
        service.bufferAfterMinutes,
      );
      if (ticks.some((t) => busyTicks.has(t))) continue;
      starts.add(start);
    }
  }
  return [...starts].sort((a, b) => a - b);
}

/** Whether a specific start is bookable — used by the server right before it writes. */
export function isStartAvailable(input: DayAvailabilityInput, startsAt: number): boolean {
  return availableStarts(input).includes(startsAt);
}

/**
 * Minutes of one resource's opening hours on a local date that are still unbooked from `now`
 * onwards (bookings, buffers and blocked time all count as taken). Used for the owner's
 * "free time today" figure; it does not depend on any one service's length.
 */
export function freeMinutes(input: {
  timeZone: string;
  date: LocalDate;
  now: number;
  hours: HoursRange[];
  exceptions: ExceptionRange[];
  busyTicks: ReadonlySet<number>;
}): number {
  let free = 0;
  for (const i of openIntervalsForDate(input.date, input.timeZone, input.hours, input.exceptions)) {
    const from = Math.ceil(Math.max(i.start, input.now) / TICK_MS);
    const to = Math.floor(i.end / TICK_MS);
    for (let t = from; t < to; t++) if (!input.busyTicks.has(t)) free += RESERVATION_TICK_MINUTES;
  }
  return free;
}
