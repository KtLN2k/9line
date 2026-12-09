import { PublicBusiness } from '@9line/shared';

export type LoadResult<T> =
  | { state: 'ok'; data: T }
  | { state: 'not_found' }
  | { state: 'offline' }
  | { state: 'error' };

export async function fetchPublicBusiness(
  slug: string,
  signal?: AbortSignal,
): Promise<LoadResult<PublicBusiness>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { state: 'offline' };
  try {
    const res = await fetch(`/api/v1/public/businesses/${encodeURIComponent(slug)}`, {
      signal,
      headers: { accept: 'application/json' },
    });
    if (res.status === 404) return { state: 'not_found' };
    if (!res.ok) return { state: 'error' };
    const json = (await res.json()) as { business: unknown };
    const parsed = PublicBusiness.safeParse(json.business);
    return parsed.success ? { state: 'ok', data: parsed.data } : { state: 'error' };
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return { state: navigator.onLine === false ? 'offline' : 'error' };
  }
}
