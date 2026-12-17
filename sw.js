// Offline copy of the app, so it opens with no signal. Cache first; the cache name is a
// hash of the files (tools/sw-version.mjs), so a new version replaces the old one whole.
// The keep-awake video is left to the network: Safari plays video only with range requests.
const CACHE = 'rafeeq-6cbc09cc21';
const FILES = [
  './',
  'audio/ar/BATTERY_WEAK.mp3',
  'audio/ar/CHARGING.mp3',
  'audio/ar/COOLANT_HIGH.mp3',
  'audio/ar/FUEL_LOW.mp3',
  'audio/ar/GEAR_HOT.mp3',
  'audio/ar/HEAT_RISING.mp3',
  'audio/ar/MIL_ON.mp3',
  'audio/ar/NEW_DTC.mp3',
  'audio/ar/SPEEDING.mp3',
  'audio/ar/SPEEDING_IFTAR.mp3',
  'audio/en/BATTERY_WEAK.mp3',
  'audio/en/CHARGING.mp3',
  'audio/en/COOLANT_HIGH.mp3',
  'audio/en/FUEL_LOW.mp3',
  'audio/en/GEAR_HOT.mp3',
  'audio/en/HEAT_RISING.mp3',
  'audio/en/MIL_ON.mp3',
  'audio/en/NEW_DTC.mp3',
  'audio/en/SPEEDING.mp3',
  'audio/en/SPEEDING_IFTAR.mp3',
  'css/app.css',
  'data/dtc.json',
  'data/limits.json',
  'index.html',
  'js/alerts.js',
  'js/app.js',
  'js/autocare.js',
  'js/battery.js',
  'js/ble.js',
  'js/coolant.js',
  'js/demo-link.js',
  'js/dtc.js',
  'js/dua.js',
  'js/elm-parse.js',
  'js/elm.js',
  'js/health.js',
  'js/history.js',
  'js/i18n.js',
  'js/limits.js',
  'js/odo.js',
  'js/parking.js',
  'js/pids.js',
  'js/places.js',
  'js/poller.js',
  'js/prayer.js',
  'js/road.js',
  'js/service.js',
  'js/sound.js',
  'js/speedlimit.js',
  'js/store.js',
  'js/tach-view.js',
  'js/tach.js',
  'js/trims.js',
  'js/trip.js',
  'js/wake.js',
  'js/warnings.js',
  'js/where.js',
  'manifest.json',
];

self.addEventListener('install', (e) => {
  // '?v=' + CACHE gets past any web cache in between; each answer is kept under its plain path.
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(FILES.map((f) => fetch(new Request(f + '?v=' + CACHE, { cache: 'reload' }))
      .then((res) => {
        if (!res.ok) throw new Error(f + ' ' + res.status);
        return c.put(f, res);
      }))))
    .then(() => self.skipWaiting()));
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
