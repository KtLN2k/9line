import type { PublicService } from './contracts';

/**
 * One visit made of several services (e.g. "לק ג׳ל + מניקור"): the names joined in the order
 * chosen, durations and prices added up. The id stays the main (first) service's, so everything
 * that takes a single service (availability, the summary, the booking bar) works unchanged.
 * The server builds the same snapshot from its own records; this copy is for display only.
 */
export function combineServices(list: readonly PublicService[]): PublicService | null {
  const [main, ...rest] = list;
  if (!main) return null;
  if (rest.length === 0) return main;
  return {
    ...main,
    name: list.map((s) => s.name).join(' + '),
    description: null,
    durationMinutes: list.reduce((n, s) => n + s.durationMinutes, 0),
    priceAgorot: list.reduce((n, s) => n + s.priceAgorot, 0),
    priceIsFrom: list.some((s) => s.priceIsFrom),
  };
}

/** The services a customer can still add to `mainId`: other combinable ones, when the main one is. */
export function addOnCandidates(services: readonly PublicService[], mainId: string | null): PublicService[] {
  const main = services.find((s) => s.id === mainId);
  if (!main?.combinable) return [];
  return services.filter((s) => s.combinable && s.id !== main.id);
}
