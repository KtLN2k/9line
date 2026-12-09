import { describe, expect, it } from 'vitest';
import { PublicService } from '../src/contracts';

describe('contracts', () => {
  const base = { id: 's1', name: 'תספורת', description: null, priceAgorot: 9000, priceIsFrom: false };
  it('accepts 5-minute multiples', () => {
    expect(PublicService.safeParse({ ...base, durationMinutes: 45 }).success).toBe(true);
  });
  it('rejects durations that do not fit the reservation tick', () => {
    expect(PublicService.safeParse({ ...base, durationMinutes: 42 }).success).toBe(false);
    expect(PublicService.safeParse({ ...base, durationMinutes: 0 }).success).toBe(false);
  });
});
