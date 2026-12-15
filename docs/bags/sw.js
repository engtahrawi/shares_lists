/* Daily Bags offline cache. Bump VERSION when any file below changes. */
const VERSION = 'bags-v1';
const FILES = [
  './', './index.html', './app.css', './core.js', './app.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-180.png', './icons/maskable-512.png',
  './fonts/plex-arabic-arabic-400.woff2', './fonts/plex-arabic-arabic-600.woff2', './fonts/plex-arabic-arabic-700.woff2',
  './fonts/plex-arabic-latin-400.woff2', './fonts/plex-arabic-latin-600.woff2', './fonts/plex-arabic-latin-700.woff2'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bags-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* Network first, so a new version shows as soon as it is online; the cache when offline. */
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
