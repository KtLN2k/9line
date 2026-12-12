/*
 * 9line service worker: app-like install and a clear offline screen, nothing more.
 *
 * What it stores: only the offline screen and the build's content-hashed files under
 * /assets/ (JS, CSS, fonts, images): the same bytes for everyone, never personal.
 * What it never stores: API responses (/api/*), pages, public business pages (/b/*),
 * bookings, customers, or anything that needs a session. Those always go to the network,
 * so nothing old is ever shown as if it were current. Offline, a page load gets the
 * offline screen instead.
 */
const VERSION = 'v1';
const SHELL = `9line-offline-${VERSION}`;
const ASSETS = '9line-assets';
const OFFLINE_URL = '/offline';
const OFFLINE_FILES = [OFFLINE_URL, '/offline.css', '/offline.js', '/brand/9line-favicon.svg'];
const MAX_ASSETS = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(OFFLINE_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('9line-offline-') && k !== SHELL).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** Keep the asset cache small: hashed files of old builds are never asked for again. */
async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Keep the browser's document navigation and its isolation headers intact.
  if (url.pathname === '/my') return;

  // Page loads: always the network. Only when it fails, the offline screen.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()));
    return;
  }

  // Content-hashed build files: immutable and the same for every visitor.
  if (url.pathname.startsWith('/assets/') && !url.search) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') {
          await cache.put(req, res.clone());
          void trim(cache);
        }
        return res;
      }),
    );
    return;
  }

  // The offline screen's own files, so it can render without a connection.
  if (OFFLINE_FILES.includes(url.pathname) && url.pathname !== OFFLINE_URL) {
    event.respondWith(caches.match(req).then((hit) => hit ?? fetch(req)));
  }
  // Everything else (API, pages, photos, public business pages): untouched, network only.
});
