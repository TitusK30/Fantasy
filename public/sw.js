// Network first, so stats are never older than they need to be. The saved copy
// takes over offline, or when the network is too slow to be useful.
const CACHE = 'fantasy-v1';
const SLOW = 5000;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    // Built assets have a content hash in their name, so a saved one is always right.
    if (saved && url.pathname.includes('/assets/')) return saved;
    const fresh = fetch(e.request).then((r) => {
      if (r.ok) e.waitUntil(cache.put(e.request, r.clone()));
      return r;
    });
    if (!saved) return fresh;
    fresh.catch(() => {});
    return Promise.race([fresh.catch(() => saved), new Promise((r) => setTimeout(() => r(saved), SLOW))]);
  })());
});
