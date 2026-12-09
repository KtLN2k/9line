import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatTime,
  getOffsetMs,
  hhmmToMinutes,
  minutesToHhmm,
  parseIsoDate,
  startOfLocalDayUtc,
  startOfWeek,
  wallTimeToUtc,
} from '../src/time';

const TZ = 'Asia/Jerusalem';
const H = 3_600_000;

describe('wallTimeToUtc in Asia/Jerusalem', () => {
  it('winter (UTC+2)', () => {
    const r = wallTimeToUtc({ year: 2026, month: 1, day: 15 }, 10 * 60, TZ);
    expect(r).toEqual({ kind: 'ok', utcMs: Date.UTC(2026, 0, 15, 8, 0) });
  });

  it('summer (UTC+3)', () => {
    const r = wallTimeToUtc({ year: 2026, month: 7, day: 1 }, 10 * 60, TZ);
    expect(r).toEqual({ kind: 'ok', utcMs: Date.UTC(2026, 6, 1, 7, 0) });
  });

  it('DST start 2026-03-27: 02:30 does not exist, next valid instant is 03:00 local', () => {
    const r = wallTimeToUtc({ year: 2026, month: 3, day: 27 }, 2 * 60 + 30, TZ);
    expect(r).toEqual({ kind: 'nonexistent', nextValidUtcMs: Date.UTC(2026, 2, 27, 0, 0) });
    expect(formatTime(Date.UTC(2026, 2, 27, 0, 0), TZ)).toBe('03:00');
  });

  it('DST start day: 01:59 and 03:00 are one real minute apart', () => {
    const a = wallTimeToUtc({ year: 2026, month: 3, day: 27 }, 119, TZ);
    const b = wallTimeToUtc({ year: 2026, month: 3, day: 27 }, 180, TZ);
    expect(a.kind).toBe('ok');
    expect(b.kind).toBe('ok');
    if (a.kind === 'ok' && b.kind === 'ok') expect(b.utcMs - a.utcMs).toBe(60_000);
  });

  it('DST end 2026-10-25: 01:30 happens twice, earliest returned first', () => {
    const r = wallTimeToUtc({ year: 2026, month: 10, day: 25 }, 90, TZ);
    expect(r).toEqual({
      kind: 'ambiguous',
      utcMs: Date.UTC(2026, 9, 24, 22, 30),
      laterUtcMs: Date.UTC(2026, 9, 24, 23, 30),
    });
  });

  it('DST end day is 25 hours long', () => {
    const start = startOfLocalDayUtc({ year: 2026, month: 10, day: 25 }, TZ);
    const next = startOfLocalDayUtc({ year: 2026, month: 10, day: 26 }, TZ);
    expect(next - start).toBe(25 * H);
  });

  it('DST start day is 23 hours long', () => {
    const start = startOfLocalDayUtc({ year: 2026, month: 3, day: 27 }, TZ);
    const next = startOfLocalDayUtc({ year: 2026, month: 3, day: 28 }, TZ);
    expect(next - start).toBe(23 * H);
  });

  it('end of day (24:00) equals next local midnight', () => {
    const r = wallTimeToUtc({ year: 2026, month: 1, day: 15 }, 1440, TZ);
    expect(r.kind === 'ok' && r.utcMs).toBe(startOfLocalDayUtc({ year: 2026, month: 1, day: 16 }, TZ));
  });

  it('offsets', () => {
    expect(getOffsetMs(Date.UTC(2026, 0, 1), TZ)).toBe(2 * H);
    expect(getOffsetMs(Date.UTC(2026, 6, 1), TZ)).toBe(3 * H);
  });

  it('works for a zone without DST and for UTC', () => {
    const r = wallTimeToUtc({ year: 2026, month: 3, day: 27 }, 150, 'UTC');
    expect(r).toEqual({ kind: 'ok', utcMs: Date.UTC(2026, 2, 27, 2, 30) });
  });
});

describe('calendar helpers', () => {
  it('week starts on Sunday', () => {
    // 2026-12-09 is a Wednesday
    expect(startOfWeek({ year: 2026, month: 12, day: 9 })).toEqual({ year: 2026, month: 12, day: 6 });
    expect(startOfWeek({ year: 2026, month: 12, day: 6 })).toEqual({ year: 2026, month: 12, day: 6 });
  });

  it('addDays crosses months and years', () => {
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
  });

  it('parseIsoDate rejects impossible dates', () => {
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('2026-2-3')).toBeNull();
    expect(parseIsoDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('24h formatting', () => {
    expect(formatTime(Date.UTC(2026, 0, 15, 15, 5), TZ)).toBe('17:05');
  });

  it('hh:mm conversion', () => {
    expect(hhmmToMinutes('09:30')).toBe(570);
    expect(hhmmToMinutes('24:00')).toBe(1440);
    expect(hhmmToMinutes('25:00')).toBeNull();
    expect(minutesToHhmm(570)).toBe('09:30');
  });
});
