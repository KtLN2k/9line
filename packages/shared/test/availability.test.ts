import { describe, expect, it } from 'vitest';
import { availableStarts, freeMinutes, occupiedTicks, openIntervalsForDate } from '../src/availability';

const TZ = 'Asia/Jerusalem';
const allWeek = (start: number, end: number) =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: start, endMinute: end }));
const base = {
  timeZone: TZ,
  now: Date.UTC(2026, 0, 1),
  exceptions: [],
  busyTicks: new Set<number>(),
  service: { durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 0 },
  policy: { slotIntervalMinutes: 30, minLeadMinutes: 0, horizonDays: 365 },
};
const hhmm = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ms);

describe('availability engine', () => {
  it('fits the whole service inside opening hours', () => {
    const starts = availableStarts({
      ...base,
      date: { year: 2026, month: 2, day: 10 },
      hours: allWeek(540, 720),
    });
    expect(starts.map(hhmm)).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00']);
  });

  it('treats several ranges a day as breaks', () => {
    const hours = [
      { weekday: 2, startMinute: 540, endMinute: 660 },
      { weekday: 2, startMinute: 720, endMinute: 840 },
    ];
    const starts = availableStarts({ ...base, date: { year: 2026, month: 2, day: 10 }, hours });
    expect(starts.map(hhmm)).toEqual(['09:00', '09:30', '10:00', '12:00', '12:30', '13:00']);
  });

  it('skips busy ticks including the after-buffer', () => {
    const date = { year: 2026, month: 2, day: 10 };
    const open = openIntervalsForDate(date, TZ, allWeek(540, 720), []);
    const nineAm = open[0]?.start as number;
    const busy = new Set(occupiedTicks(nineAm + 60 * 60_000, nineAm + 90 * 60_000));
    const starts = availableStarts({
      ...base,
      date,
      hours: allWeek(540, 720),
      busyTicks: busy,
      service: { durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 15 },
    });
    // 09:30 + 30min + 15min buffer would run into 10:00 → excluded.
    expect(starts.map(hhmm)).toEqual(['09:00', '10:30', '11:00', '11:30']);
  });

  it('respects lead time and horizon', () => {
    const date = { year: 2026, month: 2, day: 10 };
    const nineAm = openIntervalsForDate(date, TZ, allWeek(540, 720), [])[0]?.start as number;
    const lead = availableStarts({
      ...base,
      date,
      hours: allWeek(540, 720),
      now: nineAm,
      policy: { ...base.policy, minLeadMinutes: 90 },
    });
    expect(lead.map(hhmm)[0]).toBe('10:30');
    const tooFar = availableStarts({
      ...base,
      date,
      hours: allWeek(540, 720),
      now: nineAm - 2 * 86_400_000,
      policy: { ...base.policy, horizonDays: 1 },
    });
    expect(tooFar).toEqual([]);
  });

  it('closed exceptions remove time; open exceptions replace the day', () => {
    const date = { year: 2026, month: 2, day: 10 };
    const nineAm = openIntervalsForDate(date, TZ, allWeek(540, 720), [])[0]?.start as number;
    const closed = availableStarts({
      ...base,
      date,
      hours: allWeek(540, 720),
      exceptions: [{ kind: 'closed', startsAt: nineAm, endsAt: nineAm + 2 * 3_600_000 }],
    });
    expect(closed.map(hhmm)).toEqual(['11:00']);
    const special = availableStarts({
      ...base,
      date,
      hours: allWeek(540, 720),
      exceptions: [{ kind: 'open', startsAt: nineAm + 8 * 3_600_000, endsAt: nineAm + 10 * 3_600_000 }],
    });
    expect(special.map(hhmm)).toEqual(['17:00', '17:30', '18:00']);
  });

  it('handles the spring-forward day (2026-03-27, 02:00→03:00) without phantom slots', () => {
    const starts = availableStarts({
      ...base,
      date: { year: 2026, month: 3, day: 27 },
      hours: allWeek(60, 300),
    });
    const labels = starts.map(hhmm);
    expect(labels).not.toContain('02:00');
    expect(labels).not.toContain('02:30');
    // 01:00 local is still winter time (+02:00); 04:00 local is summer (+03:00).
    expect(new Date(starts[0] as number).toISOString()).toBe('2026-03-26T23:00:00.000Z');
    expect(labels.at(-1)).toBe('04:00');
    // Real elapsed time between consecutive starts is never zero or negative.
    for (let i = 1; i < starts.length; i++)
      expect((starts[i] as number) - (starts[i - 1] as number)).toBeGreaterThan(0);
  });

  it('handles the fall-back day (2026-10-25) with a working day in local time', () => {
    const starts = availableStarts({
      ...base,
      date: { year: 2026, month: 10, day: 25 },
      hours: allWeek(540, 660),
    });
    expect(starts.map(hhmm)).toEqual(['09:00', '09:30', '10:00']);
    expect(new Date(starts[0] as number).toISOString()).toBe('2026-10-25T07:00:00.000Z');
  });

  it('occupiedTicks covers buffers on both sides', () => {
    const t0 = 1_800_000_000_000 - (1_800_000_000_000 % 300_000);
    expect(occupiedTicks(t0, t0 + 30 * 60_000, 5, 10)).toHaveLength(9);
  });
});

describe('freeMinutes', () => {
  const date = { year: 2026, month: 2, day: 10 };
  const nine = Date.UTC(2026, 1, 10, 7, 0); // 09:00 in Israel (UTC+2)
  it('counts the whole open day before it starts', () => {
    expect(freeMinutes({ ...base, date, hours: allWeek(540, 1020) })).toBe(480);
  });
  it('only counts time left after now, and subtracts busy ticks', () => {
    const busy = new Set(occupiedTicks(nine + 3_600_000, nine + 2 * 3_600_000)); // 10:00–11:00
    expect(
      freeMinutes({ ...base, date, now: nine + 30 * 60_000, busyTicks: busy, hours: allWeek(540, 1020) }),
    ).toBe(480 - 30 - 60);
  });
  it('is zero on a closed day', () => {
    expect(freeMinutes({ ...base, date, hours: [] })).toBe(0);
  });
});
