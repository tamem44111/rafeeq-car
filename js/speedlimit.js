// Posted speed limits on the main roads (opt-in, off by default). While on and connected, the
// phone's GPS is watched; the position never leaves the phone and is matched against the map
// shipped with the app (js/limits.js). The matched limit shows beside the speed and lowers the
// speed alert to limit + 5; the owner's own speed setting still applies as the upper bound.

import { app, render } from './app.js';
import { validLimits, buildIndex, matchLimit, bearing, heldLimit } from './limits.js';
import { setFix } from './where.js';

const $ = (sel) => document.querySelector(sel);
const MIN_MOVE_M = 15;

let index = null;
let loading = null;
let watch = null;
let prev = null; // last fix, for a heading when the GPS gives none

function loadMap() {
  if (!loading) {
    loading = fetch('data/limits.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => { index = buildIndex(validLimits(raw)); })
      .catch(() => { loading = null; });
  }
  return loading;
}

function metres(a, b) {
  const k = 111320;
  return Math.hypot((b.lat - a.lat) * k, (b.lon - a.lon) * k * Math.cos((a.lat * Math.PI) / 180));
}

function onFix(pos) {
  const now = Date.now();
  const here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
  setFix(here.lat, here.lon, now);
  let heading = pos.coords.heading;
  const fast = Number.isFinite(pos.coords.speed) && pos.coords.speed > 2;
  if (!(Number.isFinite(heading) && fast)) {
    heading = prev && metres(prev, here) >= MIN_MOVE_M ? bearing(prev.lat, prev.lon, here.lat, here.lon) : null;
  }
  if (!prev || metres(prev, here) >= MIN_MOVE_M) prev = here;
  const limit = index ? matchLimit(index, here.lat, here.lon, heading) : null;
  const held = heldLimit(app.readings.roadLimit || null, limit, now);
  if (held === null) delete app.readings.roadLimit;
  else app.readings.roadLimit = held;
  render();
}

function stopWatch() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  prev = null;
  delete app.readings.roadLimit;
}

function sync() {
  const live = app.status === 'connected' || app.status === 'demo';
  const want = !!app.settings.roadLimits && live && !!navigator.geolocation;
  if (want && watch === null) {
    loadMap();
    watch = navigator.geolocation.watchPosition(onFix, () => {}, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  } else if (!want && watch !== null) stopWatch();
}

function renderSign(now) {
  sync();
  const r = app.readings.roadLimit;
  const sign = $('#roadSign');
  const show = !!r && now - r.atMs <= 20000;
  sign.hidden = !show;
  if (show) sign.querySelector('bdi').textContent = String(r.value);
}

app.hooks.push(renderSign);
render();
