import { env } from 'cloudflare:workers';
import { app } from '../worker/index';
import type { OptionalConfig } from '../worker/lib/types';

export type TestEnv = Partial<Env & OptionalConfig>;

/** Minimal SPA shell, standing in for the built index.html served by the ASSETS binding. */
export const SHELL = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"><title>9line</title><meta name="description" content="default"><link rel="manifest" href="/site.webmanifest"><meta name="apple-mobile-web-app-title" content="9line"></head><body><div id="root"></div></body></html>`;

export const assets = {
  fetch: async () => new Response(SHELL, { headers: { 'content-type': 'text/html' } }),
} as unknown as Fetcher;

export function call(path: string, init?: RequestInit, envOverrides: TestEnv = {}) {
  return app.fetch(new Request(`http://localhost${path}`, init), { ...env, ASSETS: assets, ...envOverrides });
}

/** Tiny browser stand-in: keeps cookies, sends JSON with a same-origin Origin header. */
let ipSeq = 0;
export class Client {
  cookies = new Map<string, string>();
  /** Each client looks like a different visitor to the per-IP rate limits. */
  ip = `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;
  /** Extra bindings (e.g. secrets) for every request this client makes. */
  env: TestEnv = {};

  async req(
    method: string,
    path: string,
    json?: unknown,
    headers: Record<string, string> = {},
    rawBody?: BodyInit,
  ) {
    const h: Record<string, string> = { origin: 'http://localhost', 'cf-connecting-ip': this.ip, ...headers };
    if (json !== undefined) h['content-type'] = 'application/json';
    if (this.cookies.size) h.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await call(
      path,
      {
        method,
        headers: h,
        body: rawBody ?? (json === undefined ? undefined : JSON.stringify(json)),
        redirect: 'manual',
      },
      this.env,
    );
    for (const line of res.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (!value || /max-age=0/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }
  get = (p: string) => this.req('GET', p);
  post = (p: string, json: unknown = {}) => this.req('POST', p, json);
  patch = (p: string, json: unknown) => this.req('PATCH', p, json);
  put = (p: string, json: unknown) => this.req('PUT', p, json);
  del = (p: string) => this.req('DELETE', p);
  /** A cross-site form POST, as Apple's response_mode=form_post sends it. */
  form = (p: string, fields: Record<string, string>, origin = 'https://appleid.apple.com') =>
    this.req(
      'POST',
      p,
      undefined,
      { origin, 'content-type': 'application/x-www-form-urlencoded' },
      new URLSearchParams(fields).toString(),
    );
}

let seq = 0;
export function uniqueEmail(tag = 'owner') {
  seq += 1;
  return `${tag}-${Date.now()}-${seq}@example.test`;
}

/** Register an owner, create + configure + publish a business. Hours: every day 09:00–17:00. */
export async function setupBusiness(
  slug: string,
  opts: { durationMinutes?: number; bufferAfterMinutes?: number } = {},
) {
  const client = new Client();
  const email = uniqueEmail();
  let res = await client.post('/api/v1/auth/register', {
    name: 'בעלת עסק',
    email,
    password: 'correct-horse-battery',
  });
  if (res.status !== 201) throw new Error(`register ${res.status} ${await res.text()}`);
  res = await client.post('/api/v1/biz', { name: `עסק ${slug}`, category: 'barber', phone: '050-1234567' });
  const { id: businessId } = (await res.json()) as { id: string };
  res = await client.post(`/api/v1/biz/${businessId}/services`, {
    name: 'תספורת',
    durationMinutes: opts.durationMinutes ?? 60,
    bufferAfterMinutes: opts.bufferAfterMinutes ?? 0,
    priceAgorot: 8000,
  });
  const { id: serviceId } = (await res.json()) as { id: string };
  await client.put(`/api/v1/biz/${businessId}/hours`, {
    hours: Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 540, endMinute: 1020 })),
  });
  res = await client.post(`/api/v1/biz/${businessId}/publish`, { slug });
  if (res.status !== 200) throw new Error(`publish ${res.status} ${await res.text()}`);
  return { client, email, businessId, serviceId, slug };
}

/** A local date N days from now in Asia/Jerusalem, as YYYY-MM-DD. */
export function localDatePlus(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** Only the legacy opt-in delivery tests enable booking mail in their isolated database. */
export async function enableBookingEmail() {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO feature_flags (key,enabled,updated_at) VALUES ('booking_email',1,0)",
  ).run();
}
