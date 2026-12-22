/* This file is compiled with the exact production-build asset list. */
const VERSION = __BUILD_VERSION__;
const ASSETS = __BUILD_ASSETS__;
const PREFIX = 'study-hub-app-shell-v1-';
const CACHE = PREFIX + VERSION;
const allowed = new Set(ASSETS);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      await cache.addAll(ASSETS.map((path) => new Request(new URL(path, self.location.origin), { cache: 'reload' })));
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    // Never force an update during installation. A first installation activates normally.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'STUDY_HUB_CHECK_CACHE' && event.ports[0]) {
    event.waitUntil((async () => {
      try {
        const cache = await caches.open(CACHE);
        const entries = await Promise.all(ASSETS.map((path) => cache.match(new URL(path, self.location.origin).href)));
        event.ports[0].postMessage({ ready: entries.every(Boolean) });
      } catch { event.ports[0].postMessage({ ready: false }); }
    })());
    return;
  }
  if (event.data?.type !== 'STUDY_HUB_ACTIVATE_UPDATE' || !event.source) return;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (clients.length !== 1 || clients[0].id !== event.source.id) {
      event.source.postMessage({ type: 'STUDY_HUB_UPDATE_BLOCKED' });
      return;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  let path = url.pathname;
  if (request.mode === 'navigate' && (path === '/' || path === '/index.html')) path = '/index.html';
  else if (url.search) return; // No query-specific/private data caching.
  if (!allowed.has(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(new URL(path, self.location.origin).href);
    // Only the build's allowlist is ever cached. Never cache dynamic responses or writes.
    return cached || fetch(request);
  })());
});
