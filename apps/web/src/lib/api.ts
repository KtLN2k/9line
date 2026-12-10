import { type ApiErrorBody, type ErrorCode, PublicBusiness } from '@9line/shared';
import { he } from '@9line/shared/i18n';

export type LoadResult<T> =
  | { state: 'ok'; data: T }
  | { state: 'not_found' }
  | { state: 'offline' }
  | { state: 'error' };

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'OFFLINE',
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** JSON API call. Throws ApiFailure with a Hebrew message; never returns error bodies as data. */
export async function api<T>(
  path: string,
  init: { method?: string; json?: unknown; body?: BodyInit; contentType?: string; signal?: AbortSignal } = {},
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiFailure(0, 'OFFLINE', he.booking.offline);
  }
  const headers: Record<string, string> = { accept: 'application/json' };
  let body = init.body;
  if (init.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(init.json);
  } else if (init.contentType) headers['content-type'] = init.contentType;
  else if (init.method && init.method !== 'GET' && init.method !== 'DELETE') {
    headers['content-type'] = 'application/json';
    body = '{}';
  }
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers,
      body,
      credentials: 'same-origin',
      signal: init.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiFailure(0, 'OFFLINE', he.booking.offline);
  }
  if (res.ok) return (await res.json()) as T;
  let parsed: ApiErrorBody | null = null;
  try {
    parsed = (await res.json()) as ApiErrorBody;
  } catch {
    parsed = null;
  }
  const code = parsed?.error.code ?? 'INTERNAL';
  throw new ApiFailure(
    res.status,
    code,
    parsed?.error.message ?? he.errors.INTERNAL,
    parsed?.error.fields ?? {},
  );
}

export async function fetchPublicBusiness(
  slug: string,
  signal?: AbortSignal,
): Promise<LoadResult<PublicBusiness>> {
  try {
    const json = await api<{ business: unknown }>(`/public/businesses/${encodeURIComponent(slug)}`, {
      signal,
    });
    const parsed = PublicBusiness.safeParse(json.business);
    return parsed.success ? { state: 'ok', data: parsed.data } : { state: 'error' };
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    if (err instanceof ApiFailure)
      return err.code === 'NOT_FOUND'
        ? { state: 'not_found' }
        : err.code === 'OFFLINE'
          ? { state: 'offline' }
          : { state: 'error' };
    return { state: 'error' };
  }
}

export function mediaUrl(id: string): string {
  return `/api/v1/media/${encodeURIComponent(id)}`;
}

/** Image URL for a media reference: a bundled static asset, or the media endpoint. */
export function imageSrc(ref: { id: string; src?: string }): string {
  return ref.src ?? mediaUrl(ref.id);
}
