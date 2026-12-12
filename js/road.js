// Official weather warnings for where the car is, and a Help sheet with the emergency numbers.
// Both only while the car is not moving. The warnings file comes from the repo's `feed` branch
// (see js/warnings.js); the request carries nothing about the phone, and the "where" is worked
// out here: the phone's position if the owner turned on a location feature, else Dammam.

import { app, tr, moving, render, tripEvents } from './app.js';
import { FEED_URL, validFeed, activeAt } from './warnings.js';
import { lastFix } from './where.js';

const DAMMAM = { lat: 26.4207, lon: 50.0888 };
const EVERY_MS = 15 * 60000;
const MAX_BYTES = 512 * 1024;
const $ = (sel) => document.querySelector(sel);

let feed = null;
let lastTry = 0;

export function clock12(ms) {
  const [h, m] = new Date(ms + 3 * 3600000).toISOString().slice(11, 16).split(':').map(Number); // Riyadh time
  return `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
}

async function refresh() {
  const now = Date.now();
  if (now - lastTry < EVERY_MS || !navigator.onLine) return;
  lastTry = now;
  try {
    const res = await fetch(FEED_URL, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) });
    if (!res.ok) return;
    const body = await res.text();
    if (body.length > MAX_BYTES) return;
    feed = validFeed(JSON.parse(body), Date.now());
    render();
  } catch (e) { /* no signal or a bad file: no line */ }
}

function here() {
  const fix = lastFix(Date.now());
  return fix || DAMMAM;
}

const eventName = (w) => w.event[app.lang] || w.event.ar || w.event.en;

function current(now) {
  const { lat, lon } = here();
  return activeAt(feed && now - feed.atMs <= 3 * 3600000 ? feed : null, lat, lon, now);
}

function renderLine(now) {
  const still = !moving();
  const list = still ? current(now) : [];
  const btn = $('#warnBtn');
  btn.hidden = list.length === 0;
  if (list.length) {
    const w = list[0];
    btn.textContent = w.onsetMs > now
      ? tr('warnLineSoon', { event: eventName(w), from: clock12(w.onsetMs) })
      : tr('warnLine', { event: eventName(w), until: clock12(w.expiresMs) });
    btn.classList.toggle('alarm', w.level >= 2);
  }
  $('#helpBtn').hidden = !still;
  if (!still) {
    if ($('#warnDlg').open) $('#warnDlg').close();
    if ($('#helpDlg').open) $('#helpDlg').close();
  }
}

function openWarnings() {
  if (moving()) return;
  const now = Date.now();
  const list = $('#warnList');
  list.replaceChildren(...current(now).map((w) => {
    const item = document.createElement('div');
    item.className = 'warn-item';
    const name = document.createElement('strong');
    name.textContent = `${eventName(w)} · ${tr('warnLevel' + w.level)}`;
    const when = document.createElement('div');
    when.className = 'hint';
    const times = document.createElement('bdi');
    times.textContent = tr('warnTimes', { from: clock12(w.onsetMs), until: clock12(w.expiresMs) });
    when.append(times);
    item.append(name, when);
    return item;
  }));
  $('#warnSource').textContent = tr('warnSource', { at: clock12(feed ? feed.atMs : now) });
  $('#warnDlg').showModal();
}

$('#warnBtn').addEventListener('click', openWarnings);
$('#helpBtn').addEventListener('click', () => { if (!moving()) $('#helpDlg').showModal(); });
tripEvents.push((e) => { if (e === 'stopped') { lastTry = 0; refresh(); } });
app.hooks.push(renderLine);
setInterval(refresh, 60000);
refresh();
render();
