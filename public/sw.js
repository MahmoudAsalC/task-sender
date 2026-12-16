// Service worker: offline app shell + offline task files.
//
// * Pages:            network first, cached index.html when offline.
// * /assets/*         hashed by Vite → cache first.
// * content/*.json    network first; offline answers are marked with the
//                     x-task-sender-cache header so the app can say so.
// * content/tasks/*   URLs carry ?v=<content hash> → cache first. The app
//                     prunes versions that are no longer published.
//
// The build id below is stamped at build time (vite.config.ts).
const BUILD_ID = '__BUILD_ID__';
const SHELL = `shell-${BUILD_ID}`;
const DATA = 'content-data';
const FILES = 'task-files'; // keep in sync with src/core/content/offline-cache.ts
const FROM_CACHE = 'x-task-sender-cache'; // keep in sync with content-repository.ts

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const index = await fetch('./index.html', { cache: 'no-cache' });
      const html = await index.clone().text();
      // The hashed JS/CSS of this build, read from index.html.
      const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
      await cache.put('./index.html', index);
      await cache.addAll([...new Set(assets), './manifest.webmanifest', './icons/icon.svg']);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('shell-') && key !== SHELL) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL, './index.html'));
  } else if (path.startsWith('assets/')) {
    event.respondWith(cacheFirst(request, SHELL));
  } else if (path.startsWith('content/tasks/')) {
    // Videos may be requested with a Range header by a player; only whole
    // files (the app's own fetch) are cached.
    if (request.headers.has('range')) return;
    event.respondWith(cacheFirst(request, FILES));
  } else if (path.startsWith('content/')) {
    event.respondWith(networkFirst(request, DATA, null, true));
  }
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function networkFirst(request, cacheName, fallbackKey, markOffline = false) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) await cache.put(fallbackKey ?? request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(fallbackKey ?? request, { ignoreSearch: true });
    if (!cached) throw error;
    if (!markOffline) return cached;
    const headers = new Headers(cached.headers);
    headers.set(FROM_CACHE, '1');
    return new Response(cached.body, { status: cached.status, headers });
  }
}
