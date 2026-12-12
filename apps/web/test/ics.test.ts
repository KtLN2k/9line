import { describe, expect, it } from 'vitest';
import { bookingIcs } from '../worker/lib/ics';

describe('calendar files', () => {
  it('never lets a line break in business text start a new calendar line', () => {
    const ics = bookingIcs({
      id: 'b1',
      startsAt: Date.UTC(2027, 0, 5, 8),
      endsAt: Date.UTC(2027, 0, 5, 9),
      title: 'תספורת\rATTENDEE:mailto:x@example.test',
      location: 'רחוב 1\r\nקומה 2',
      description: 'שורה\nשנייה',
      url: 'https://9line.co.il/m/t',
    });
    const lines = ics.split('\r\n');
    expect(lines.some((l) => l.startsWith('ATTENDEE'))).toBe(false);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });
});
