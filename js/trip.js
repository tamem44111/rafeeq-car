// Next prayer in the top bar, "nearest petrol / mosque" when they matter, and up to 4
// destination buttons that open Google Maps or Waze.

import { app, tr, moving, render, variants, tripEvents } from './app.js';
import { showParked, walkLink, validSpot } from './parking.js';
import { computeDay, nextPrayer, prevPrayer, riyadhDate, ramadanAt, timeMs } from './prayer.js';
import { rushVariant } from './alerts.js';
import { parseLatLon, mapsLink, nearbyKinds, nearbyLink } from './places.js';
import * as store from './store.js';
import { setFix } from './where.js';

const DAMMAM = { lat: 26.4207, lon: 50.0888 };
const MAX_PLACES = 4;
const LONG_PRESS_MS = 600;
const $ = (sel) => document.querySelector(sel);

let places = store.get('places', []);
let mapsApp = store.get('mapsApp', 'google');
let cache = { key: '' };

// ---------- prayer ----------

function times(nowMs) {
  const adj = app.settings.hijriAdjust || 0;
  const key = riyadhDate(nowMs) + '/' + adj;
  if (cache.key !== key) {
    cache = { key, today: computeDay(riyadhDate(nowMs), DAMMAM, adj), tomorrow: computeDay(riyadhDate(nowMs, 1), DAMMAM, adj) };
  }
  return cache;
}

const twelveHour = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
};

/** In Ramadan Maghrib is shown as Iftar and Fajr as the end of Suhoor. */
function prayerLabel(next) {
  const ramadan = ramadanAt(riyadhDate(next.atMs), app.settings.hijriAdjust || 0);
  if (ramadan && next.name === 'maghrib') return 'prayer_iftar';
  if (ramadan && next.name === 'fajr') return 'prayer_suhoor';
  return 'prayer_' + next.name;
}

function iftarRush(alert, now) {
  const day = riyadhDate(now);
  return rushVariant(alert, now, timeMs(day, times(now).today.maghrib), ramadanAt(day, app.settings.hijriAdjust || 0));
}

function renderPrayer(now) {
  const { today, tomorrow } = times(now);
  const next = nextPrayer(now, today, tomorrow);
  const hhmm = new Date(next.atMs + 3 * 3600000).toISOString().slice(11, 16); // Riyadh time
  const left = Math.max(0, Math.ceil((next.atMs - now) / 60000));
  const wait = left < 60 ? tr('inMin', { m: left }) : tr('inHours', { h: Math.floor(left / 60), m: String(left % 60).padStart(2, '0') });
  const el = $('#prayer');
  el.hidden = false;
  el.replaceChildren();
  const what = document.createElement('span');
  what.textContent = `${tr(prayerLabel(next))} `;
  const at = document.createElement('bdi');
  at.className = 'num';
  at.textContent = twelveHour(hhmm);
  const when = document.createElement('span');
  when.className = 'when';
  when.textContent = wait;
  el.append(what, at, when);
}

// ---------- destination buttons ----------

function open(url) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.click();
}

let pickFor = null;
let nearby = [];
let nearbyKey = '';
let parked = validSpot(store.get('parkedAt', null));

// ---------- where I parked (only when the owner turned it on; kept on this phone) ----------

function forgetSpot() {
  parked = null;
  store.set('parkedAt', null);
  nearbyKey = '';
}

function onTrip(e) {
  if (e === 'moving' && parked) forgetSpot();
  if (e !== 'stopped' || !app.settings.parkSpot || !navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition((pos) => {
    const round = (v) => Math.round(v * 1e5) / 1e5; // about 1 m
    parked = { lat: round(pos.coords.latitude), lon: round(pos.coords.longitude), atMs: Date.now() };
    setFix(parked.lat, parked.lon, parked.atMs);
    store.set('parkedAt', parked);
    nearbyKey = '';
    render();
  }, () => {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

/** Petrol while fuel is low (the last reading, so a reconnect doesn't hide it), mosque from 15 min before a prayer to 20 min after. */
function renderNearby(now) {
  const r = app.readings.fuel;
  const fuel = r ? r.value : null;
  const { today, tomorrow } = times(now);
  const next = nextPrayer(now, today, tomorrow);
  const prev = prevPrayer(now, today);
  const kinds = nearbyKinds({
    fuel, fuelMin: app.settings.fuelMin, fuelRearm: app.settings.fuelRearm, petrolBefore: nearby.includes('petrol'),
    minsToNext: (next.atMs - now) / 60000, minsSincePrev: prev ? (now - prev.atMs) / 60000 : null,
  });
  if (parked && !app.settings.parkSpot) forgetSpot(); // turned off: the place is deleted too
  const live = app.status === 'connected' || app.status === 'demo';
  if (showParked({ live, spot: parked, nowMs: now, lastSpeed: app.readings.speed })) kinds.push('parked');
  const key = `${kinds.join(',')}|${app.lang}|${mapsApp}`;
  if (key === nearbyKey) return;
  nearbyKey = key;
  nearby = kinds;
  renderPlaces();
}

function nearbyButton(kind) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'nearby';
  b.textContent = tr({ petrol: 'nearPetrol', mosque: 'nearMosque', parked: 'whereParked' }[kind]);
  b.addEventListener('click', () => open(kind === 'parked' ? walkLink(parked) : nearbyLink(kind, mapsApp, app.lang)));
  return b;
}

function renderPlaces() {
  const nav = $('#places');
  nav.hidden = places.length === 0 && nearby.length === 0;
  // saved places first and always in the same spot; the nearby buttons come and go after them
  nav.replaceChildren(...places.map((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = p.name;
    let timer = null, long = false;
    b.addEventListener('pointerdown', () => {
      long = false;
      timer = setTimeout(() => { long = true; pickFor = p; $('#mapsDlg').showModal(); }, LONG_PRESS_MS);
    });
    const cancel = () => clearTimeout(timer);
    b.addEventListener('pointerup', cancel);
    b.addEventListener('pointerleave', cancel);
    b.addEventListener('pointercancel', cancel);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', () => { if (!long) open(mapsLink(p, mapsApp)); });
    return b;
  }), ...nearby.map(nearbyButton));
}

// ---------- settings section ----------

function renderSettingsSection() {
  const box = $('#settingsExtra');
  box.replaceChildren();
  const adj = app.settings.hijriAdjust || 0;
  box.insertAdjacentHTML('beforeend', `
    <div class="field"><span data-t="hijriAdjust"></span>
      <div class="row">${[-1, 0, 1].map((v) => `<button type="button" class="adj${v === adj ? ' on' : ''}" data-adj="${v}"><bdi dir="ltr">${v > 0 ? '+' + v : v}</bdi></button>`).join('')}</div>
    </div>
    <h3 data-t="places"></h3>
    <div id="placeList"></div>
    <div class="place-add">
      <input id="placeName" maxlength="20" autocomplete="off">
      <input id="placeWhere" autocomplete="off" inputmode="url" dir="ltr">
      <button type="button" id="placeAdd" data-t="add"></button>
    </div>
    <p id="placeNote" class="hint" data-t="mapsHint"></p>`);
  $('#placeName').placeholder = tr('placeName');
  $('#placeWhere').placeholder = tr('placeWhere');
  const list = $('#placeList');
  places.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'place-row';
    const name = document.createElement('span');
    name.textContent = p.name;
    const where = document.createElement('bdi');
    where.className = 'hint num';
    where.textContent = `${p.lat}, ${p.lon}`;
    const del = document.createElement('button');
    del.type = 'button';
    del.dataset.t = 'remove';
    del.textContent = tr('remove');
    del.addEventListener('click', () => {
      if (moving()) return;
      places = places.filter((_, k) => k !== i);
      store.set('places', places);
      renderPlaces();
      renderSettingsSection();
    });
    row.append(name, where, del);
    list.append(row);
  });
  box.querySelectorAll('.adj').forEach((b) => b.addEventListener('click', () => {
    if (moving()) return;
    app.settings = { ...app.settings, hijriAdjust: Number(b.dataset.adj) };
    store.set('settings', app.settings);
    renderSettingsSection();
    render();
  }));
  $('#placeAdd').addEventListener('click', addPlace);
}

function note(key) {
  const n = $('#placeNote');
  n.dataset.t = key;
  n.textContent = tr(key);
}

function addPlace() {
  if (moving()) return;
  const name = $('#placeName').value.trim();
  const where = parseLatLon($('#placeWhere').value);
  if (places.length >= MAX_PLACES) return note('placeFull');
  if (!name) return note('placeNeedName');
  if (!where) return note('placeBad');
  places = [...places, { name, ...where }];
  store.set('places', places);
  renderPlaces();
  renderSettingsSection();
}

// ---------- start ----------

$('#settingsBtn').addEventListener('click', renderSettingsSection);
document.querySelectorAll('.maps-pick').forEach((b) => b.addEventListener('click', () => {
  mapsApp = b.dataset.app;
  store.set('mapsApp', mapsApp);
  $('#mapsDlg').close();
  if (pickFor) open(mapsLink(pickFor, mapsApp));
}));
app.hooks.push(renderPrayer, renderNearby);
variants.push(iftarRush);
tripEvents.push(onTrip);
renderPlaces();
render();
