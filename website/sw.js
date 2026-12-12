// build.py prepends version and the list of offline assets.
const prefix = 'cookbook:' + self.registration.scope + ':';
const name = prefix + version;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name);
    await cache.addAll(core.map(path => new Request(path, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== name) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = event.request.url;
  if (!url.startsWith(self.registration.scope) || event.request.method !== 'GET') return;
  const path = url.slice(self.registration.scope.length).split('?')[0] || 'index.html';
  const page = /^page-\d+\.jpg$/.test(path);
  if (!core.includes(path) && !page) return;
  event.respondWith((async () => {
    const cache = await caches.open(name);
    const stored = await cache.match(path);
    if (stored) return stored;
    const response = await fetch(event.request, {cache: 'reload'});
    if (page && response.ok) await cache.put(path, response.clone()).catch(() => {});
    return response;
  })());
});
