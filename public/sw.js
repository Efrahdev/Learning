/*
 * Learning Library service worker.
 * It lets the site install and open as an app, and keeps a copy of every page you visit,
 * so those pages still open with no internet. Pages always try the network first, so you
 * never see an old version while online. All paths are relative to this file's folder,
 * so the site can move without editing this file.
 */
const VERSION = 'v1';
const PAGES = `library-pages-${VERSION}`;
const FILES = `library-files-${VERSION}`;
const SCOPE = self.registration.scope; // e.g. https://efrahdev.github.io/Learning/
const READER_URL = new URL('readers/csverse-reader-v4d.html', SCOPE).href;
// CacheStorage is shared across Pages project paths. Never sweep unknown cache keys.
// Explicitly list exact retired Learning cache names only when a migration needs one.
const RETIRED_LEARNING_CACHES = [];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.add(SCOPE)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of RETIRED_LEARNING_CACHES) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return;

  // This versioned document is large and immutable. Never add it during installation.
  // Stream the first actual visit while keeping the worker alive for the parallel copy.
  if (req.mode === 'navigate' && req.url === READER_URL) {
    const result = (async () => {
      const cache = await caches.open(PAGES).catch(() => null);
      const hit = cache && await cache.match(READER_URL).catch(() => undefined);
      if (hit) return { response: hit };
      try {
        const response = await fetch(req);
        const save = cache && response.ok && response.type === 'basic'
          ? cache.put(READER_URL, response.clone()).catch(() => {}) : undefined;
        return { response, save };
      } catch {
        return { response: new Response('CSverse Reader is not saved on this device. Reconnect and open it once, or open a downloaded copy.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        }) };
      }
    })();
    event.respondWith(result.then(({ response }) => response));
    event.waitUntil(result.then(({ save }) => save).catch(() => {}));
    return;
  }

  // Pages: network first; with no network, the saved copy (or the home page).
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(PAGES)).put(req, res.clone());
        return res;
      } catch {
        return (await caches.match(req)) || (await caches.match(SCOPE)) || Response.error();
      }
    })());
    return;
  }

  // Build files in /_astro/ have the content's fingerprint in their names, so they never change:
  // use the saved copy first. Everything else (images, fonts, files inside older lessons): network
  // first, saved copy when offline.
  const fingerprinted = new URL(req.url).pathname.includes('/_astro/');
  event.respondWith((async () => {
    const cache = await caches.open(FILES);
    if (fingerprinted) {
      const hit = await cache.match(req);
      if (hit) return hit;
    }
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match(req)) || Response.error();
    }
  })());
});
