/*
 * 9line service worker: app-like install, a clear offline screen, and booking notifications for
 * owners (web push: shown here, and a tap opens the booking).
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

// ───────────── Booking notifications for owners (web push) ─────────────

/** Only paths the app itself opens from a tapped notification (the same rules as in the app). */
function safePath(path) {
  if (typeof path !== 'string' || path.length > 200) return '/app';
  if (/^\/app(?:\/[a-z-]+)*$/.test(path)) return path;
  // A request for one of several businesses opens the owner's home on that business.
  if (/^\/app\?business=[A-Za-z0-9_-]{1,64}$/.test(path)) return path;
  // A customer's reminder opens that booking, or the list of their bookings.
  if (/^\/m\/[A-Za-z0-9_-]{20,100}$/.test(path) || path === '/my') return path;
  return /^\/app\/bookings\?booking=[A-Za-z0-9_-]{1,64}(?:&business=[A-Za-z0-9_-]{1,64})?$/.test(path)
    ? path
    : '/app';
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const path = safePath(data.path);
  const tag = typeof data.tag === 'string' ? data.tag.slice(0, 64) : undefined;
  event.waitUntil(
    (async () => {
      // An open 9line refreshes what it shows, and may chime.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of windows) w.postMessage({ type: '9line-push', path });
      await self.registration.showNotification(typeof data.title === 'string' ? data.title : '9line', {
        body: typeof data.body === 'string' ? data.body : '',
        tag,
        renotify: Boolean(tag),
        lang: 'he',
        dir: 'rtl',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        data: { path },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = safePath(event.notification.data?.path);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        open.postMessage({ type: '9line-push-open', path });
        return;
      }
      await self.clients.openWindow(path);
    })(),
  );
});
