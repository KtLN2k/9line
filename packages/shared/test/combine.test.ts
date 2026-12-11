import { describe, expect, it } from 'vitest';
import { addOnCandidates, combineServices } from '../src/combine';
import type { PublicService } from '../src/contracts';

const svc = (id: string, over: Partial<PublicService> = {}): PublicService => ({
  id,
  name: id,
  description: `about ${id}`,
  durationMinutes: 30,
  priceAgorot: 5000,
  priceIsFrom: false,
  image: null,
  combinable: true,
  ...over,
});

describe('combineServices', () => {
  it('returns null for nothing and the service itself for one', () => {
    expect(combineServices([])).toBeNull();
    const one = svc('a');
    expect(combineServices([one])).toBe(one);
  });

  it('joins names in order, adds durations and prices, keeps the main id', () => {
    const out = combineServices([
      svc('gel', { name: 'לק ג׳ל', durationMinutes: 45, priceAgorot: 12000 }),
      svc('mani', { name: 'מניקור', durationMinutes: 30, priceAgorot: 8000 }),
    ]);
    expect(out).toMatchObject({
      id: 'gel',
      name: 'לק ג׳ל + מניקור',
      description: null,
      durationMinutes: 75,
      priceAgorot: 20000,
      priceIsFrom: false,
    });
  });

  it('is "from" when any part is', () => {
    expect(combineServices([svc('a'), svc('b', { priceIsFrom: true })])?.priceIsFrom).toBe(true);
  });
});

describe('addOnCandidates', () => {
  const list = [svc('a'), svc('b'), svc('c', { combinable: false }), svc('d')];

  it('offers the other combinable services', () => {
    expect(addOnCandidates(list, 'a').map((s) => s.id)).toEqual(['b', 'd']);
  });

  it('offers nothing when the main service is not combinable or unknown', () => {
    expect(addOnCandidates(list, 'c')).toEqual([]);
    expect(addOnCandidates(list, 'zzz')).toEqual([]);
    expect(addOnCandidates(list, null)).toEqual([]);
  });
});
