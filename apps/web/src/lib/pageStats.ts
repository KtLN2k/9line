/**
 * Anonymous page counters for business pages (see worker/lib/analytics.ts). The request carries
 * only the page and the event name: no cookie is set, nothing is stored on the device, and a
 * browser that asks not to be tracked sends nothing. Failures are ignored; booking never waits on it.
 */
export type PageEvent = 'page_view' | 'booking_started';

import { apiBase } from './native';

const sent = new Set<string>();

export function countPageEvent(slug: string, event: PageEvent, once = true): void {
  if (typeof navigator === 'undefined' || navigator.doNotTrack === '1') return;
  const key = `${slug}:${event}`;
  if (once && sent.has(key)) return;
  sent.add(key);
  void fetch(`${apiBase()}/api/v1/public/businesses/${encodeURIComponent(slug)}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ event }),
    credentials: apiBase() ? 'omit' : 'same-origin',
    keepalive: true,
  }).catch(() => {});
}
