const scope = self.registration.scope;
const cachePrefix = 'tripdox:' + scope + ':';
const cacheName = cachePrefix + '__BUILD_ID__';
const shell = new URL('./index.html', scope).href;
const assets = new Set(['./manifest.webmanifest', './install.js', './analytics.js', './analytics.css', './assets/icon-180.png',
  './assets/icon-192.png', './assets/icon-512.png'].map((path) => new URL(path, scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([shell, ...assets].map(file => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.hash = '';
  url.search = '';
  const isApp = request.mode === 'navigate' && (url.href === scope || url.href === shell);
  if (!isApp && !assets.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(isApp ? shell : request)) || fetch(request);
  })());
});
