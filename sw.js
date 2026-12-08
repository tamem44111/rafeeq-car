// Offline copy of the app, so it opens with no signal. Cache first; the cache name is a
// hash of the files (tools/sw-version.mjs), so a new version replaces the old one whole.
// The keep-awake video is left to the network: Safari plays video only with range requests.
const CACHE = 'rafeeq-40855af3c7';
const FILES = [
  './',
  'index.html',
  'manifest.json',
  'css/app.css',
  'data/dtc.json',
  'js/alerts.js',
  'js/app.js',
  'js/autocare.js',
  'js/ble.js',
  'js/demo-link.js',
  'js/dtc.js',
  'js/elm-parse.js',
  'js/elm.js',
  'js/i18n.js',
  'js/pids.js',
  'js/places.js',
  'js/poller.js',
  'js/prayer.js',
  'js/service.js',
  'js/sound.js',
  'js/store.js',
  'js/trip.js',
  'js/wake.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rafeeq-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/media/')) return;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
