const CACHE = 'travelshield-shell-v2';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './store.js', './manifest.webmanifest',
  './assets/icon-192.png', './assets/icon-512.png', './assets/route-map.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('travelshield-shell-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const scope = self.registration.scope;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const shellUrls = SHELL.map((path) => new URL(path, scope).href);
  if (request.mode !== 'navigate' && !shellUrls.includes(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
      try {
        return await fetch(request);
      } catch {
        return new Response('TravelShield is unavailable offline. Open it once while connected.', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }, status: 503,
        });
      }
    }
    return (await cache.match(request)) || fetch(request);
  })());
});
