import { type ApiErrorBody, type ErrorCode, PublicBusiness } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { apiBase, currentSessionToken, isNativeApp, storeSessionToken } from './native';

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
  init: {
    method?: string;
    json?: unknown;
    body?: BodyInit;
    contentType?: string;
    signal?: AbortSignal;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiFailure(0, 'OFFLINE', he.booking.offline);
  }
  const headers: Record<string, string> = { accept: 'application/json', ...init.headers };
  // In the iOS/Android app the session is a Bearer token, never a cookie (ADR-0005).
  const native = isNativeApp();
  const token = currentSessionToken();
  if (token) headers.authorization = `Bearer ${token}`;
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
    res = await fetch(`${apiBase()}/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers,
      body,
      credentials: native ? 'omit' : 'same-origin',
      signal: init.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiFailure(0, 'OFFLINE', he.booking.offline);
  }
  if (res.ok) {
    const json = (await res.json()) as T;
    // Sign-in, sign-up and password reset hand the app its token in the body.
    const issued = native ? (json as { sessionToken?: unknown } | null)?.sessionToken : undefined;
    if (typeof issued === 'string') await storeSessionToken(issued);
    return json;
  }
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
  return `${apiBase()}/api/v1/media/${encodeURIComponent(id)}`;
}

/** Image URL for a media reference: a bundled static asset, or the media endpoint. */
export function imageSrc(ref: { id: string; src?: string }): string {
  return ref.src ?? mediaUrl(ref.id);
}

export function productPhotoUrl(product: { id: string; photoVersion: number | null }) {
  const sample = /^sample-(product-[0-5])$/.exec(product.id);
  if (sample) return `/demo/mila/${sample[1]}.webp`;
  return product.photoVersion
    ? `${apiBase()}/api/v1/product-photo/${encodeURIComponent(product.id)}?v=${product.photoVersion}`
    : null;
}
