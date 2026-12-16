// Vite supplies the names and revision of the built shell, including its local font.
const cacheName = 'pentarx-__REVISION__';
const files = __FILES__;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const previous = (await caches.keys()).filter(key => key.startsWith('pentarx-') && key !== cacheName);
    await Promise.all(previous.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!files.includes(path)) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(cacheName)).match(path);
    return cached || fetch(request);
  })());
});
