// Wiring: connection, polling, alerts and drawing. The logic lives in the tested modules;
// this file only connects them to the page.

import { connect, reconnect } from './ble.js';
import { Elm } from './elm.js';
import { planPolling, Poller } from './poller.js';
import { evaluate, isMoving, isStopped, isStale, stoppedAtEnd, DEFAULT_SETTINGS } from './alerts.js';
import { explain } from './dtc.js';
import { mergeHistory, validHistory, readinessText, shareText, dayText } from './history.js';
import { riyadhDate } from './prayer.js';
import { CrankWatch, verdict, addCheck, validChecks } from './battery.js';
import { showDua, fitFont } from './dua.js';
import * as sound from './sound.js';
import { keepAwake } from './wake.js';
import * as store from './store.js';
import { t } from './i18n.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const DEMO = new URLSearchParams(location.search).has('demo');
const BACKOFF = [1000, 2000, 5000, 10000]; // then every 10 s
const RECONNECT_WAIT_MS = 20000; // a reconnect that hangs longer is tried again
const LEVEL = { COOLANT_HIGH: 3, HEAT_RISING: 2, CHARGING: 2, BATTERY_WEAK: 2, FUEL_LOW: 1, SPEEDING: 2, SPEEDING_IFTAR: 2, MIL_ON: 2 };
const SLOW_KEYS = { 0x05: 'coolant', 0x42: 'volts', 0x2F: 'fuel', 0x5C: 'oil', 0x46: 'ambient' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const app = {
  lang: store.get('lang', 'ar'),
  settings: { ...DEFAULT_SETTINGS, parkSpot: false, ridingDua: true, roadLimits: false, ...store.get('settings', {}) },
  readings: {},
  tripMoved: false,    // moved since the engine started (the riding dua goes, a parking spot is saved at the stop)
  wasMoving: false,
  duaDismissed: false,
  alertState: null,
  status: 'idle',
  hint: '',
  device: null,
  link: null,
  elm: null,
  poller: null,
  plan: null,
  supported: [], // PIDs the car answers (mode 01)
  session: 0,
  dtcTable: {},
  dtcHistory: validHistory(store.get('dtcHistory', null)), // every code seen, with dates
  batteryChecks: validChecks(store.get('batteryChecks', null)), // voltage at each engine start
  hooks: [], // later features add their own render functions here
};

export const tr = (key, vars) => t(key, app.lang, vars);
/** Other features may reword an alert before it is shown and spoken: (alert, nowMs) => alert. */
export const variants = [];
/** Other features that need every reading: (key, value, atMs) => void. */
export const readingHooks = [];
/** 'moving' when the car starts moving, 'stopped' when the engine stops after a drive. */
export const tripEvents = [];

function tripEvent(e) {
  for (const fn of tripEvents) {
    try { fn(e); } catch (err) { console.error(err); }
  }
}

/** The engine stopped (or the plug went / Stop was tapped while the car stood still). */
function endTrip(reason) {
  if (!stoppedAtEnd(reason, app.readings.speed, Date.now())) return; // lost at speed: the drive goes on
  if (app.tripMoved) tripEvent('stopped');
  app.tripMoved = false;
  app.wasMoving = false;
  app.duaDismissed = false;
}
export const moving = () => isMoving(app.readings, Date.now(), app.status === 'connected');
const stopped = () => isStopped(app.readings, Date.now());

// ---------- connection ----------

async function onConnectTap() {
  sound.unlock();
  keepAwake($('#awake'));
  if (DEMO) {
    const { createDemoLink } = await import('./demo-link.js');
    startSession(createDemoLink());
    return;
  }
  setStatus('connecting', tr('pickPlug'));
  try {
    const link = await connect();
    app.device = link.device;
    await startSession(link);
  } catch (e) {
    const cancelled = e && e.name === 'NotFoundError';
    setStatus(cancelled ? 'idle' : 'error', cancelled ? '' : errorText(e));
  }
}

function errorText(e) {
  const msg = (e && e.message) || String(e);
  if (msg === 'NO_BLUETOOTH') return tr('noBluetooth');
  if (msg === 'NO_OBD_SERVICE') return tr('noObdService');
  return msg;
}

async function startSession(link) {
  const id = ++app.session;
  stopPolling();
  app.link = link;
  link.onDisconnect(() => { if (id === app.session) onDrop(); });
  await waitForCar(new Elm(link), link, id, 'connecting');
}

/** Sets the plug up, trying again until the car answers (ignition off: no answer), then polls. */
async function waitForCar(elm, link, id, status) {
  app.elm = null;
  setStatus(status, '');
  for (let attempt = 0; ; attempt++) {
    try {
      // the protocol found last time answers fast; every 4th try searches, in case the car changed
      const info = await elm.init({ protocol: attempt % 4 === 3 ? null : store.get('protocol', null) });
      if (id !== app.session) return;
      if (info.protocolDigit) store.set('protocol', info.protocolDigit);
      app.elm = elm;
      app.plan = planPolling(info.supported);
      app.supported = info.supported;
      break;
    } catch (e) {
      if (id !== app.session) return;
      if (link.connected === false) { onDrop(); return; } // the plug went without saying so
      const silent = e && e.message === 'PLUG_SILENT';
      setStatus('waitingCar', tr(silent ? 'plugSilent' : 'waitingHint'));
      const wait = BACKOFF[Math.min(attempt, BACKOFF.length - 1)];
      if (silent) await sleep(wait); else await sampleVolts(elm, wait, id);
      if (id !== app.session) return;
    }
  }
  app.poller = new Poller(elm, app.plan, {
    onReading,
    onDtcs,
    onEngineOffVolts: (v, atMs) => { if (id === app.session) onCheck(crank.feed(atMs, v)); },
    // speed and rpm stopped answering: engine off, or the plug lost the car
    onSilent: () => {
      if (id !== app.session) return;
      endTrip('silent');
      waitForCar(elm, link, id, 'waitingCar');
    },
  });
  app.poller.start();
  setStatus(link.demo ? 'demo' : 'connected', '');
}

// ---------- battery check at start ----------

const crank = new CrankWatch();

/** While the car doesn't answer (ignition off) the plug still measures the battery. */
async function sampleVolts(elm, ms, id) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await elm.volts().catch(() => null);
    if (id !== app.session) return;
    onCheck(crank.feed(Date.now(), v));
    await sleep(300);
    if (id !== app.session) return;
  }
}

function onCheck(check) {
  if (!check) return;
  app.batteryChecks = addCheck(app.batteryChecks, check);
  store.set('batteryChecks', app.batteryChecks);
  if (verdict(check.crankMin) === 'weak') showBanner(tr('crankWeak', { v: check.crankMin.toFixed(1) }), '', 2);
  render();
}

function onDrop() {
  endTrip('drop');
  const id = ++app.session;
  closeLink();
  setStatus('reconnecting', tr('reconnectHint'));
  const attempt = async (n) => {
    if (id !== app.session) return;
    try {
      const link = await withTimeout(reconnect(app.device), RECONNECT_WAIT_MS);
      if (id !== app.session) { link.close(); return; }
      await startSession(link);
    } catch {
      if (id !== app.session) return;
      setTimeout(() => attempt(n + 1), BACKOFF[Math.min(n + 1, BACKOFF.length - 1)]);
    }
  };
  setTimeout(() => attempt(0), BACKOFF[0]);
}

/** The Stop button: gives up on this plug, so Connect can pick it (or another) again. */
function stopSession() {
  endTrip('drop');
  ++app.session;
  closeLink();
  setStatus('idle', '');
}

function closeLink() {
  const old = app.link;
  app.link = null;
  stopPolling();
  try { if (old) old.close(); } catch { /* already gone */ }
}

/** A link that opens late (after the wait) is closed, not left half open. */
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('TIMEOUT'));
      promise.then((link) => { try { link.close(); } catch { /* ignore */ } }, () => {});
    }, ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

function stopPolling() {
  if (app.poller) app.poller.stop();
  app.poller = null;
  app.elm = null;
}

function setStatus(status, hint) {
  app.status = status;
  if (hint !== undefined) app.hint = hint;
  render();
}

// ---------- readings and alerts ----------

function onReading(key, value, atMs) {
  app.readings[key] = { value, atMs };
  if (key === 'rpm') onCheck(crank.rpm(atMs, value));
  if (key === 'speed') {
    const now = value > 5;
    if (now) app.tripMoved = true;
    if (now && !app.wasMoving) tripEvent('moving');
    app.wasMoving = now;
  }
  for (const fn of readingHooks) {
    try { fn(key, value, atMs); } catch (e) { console.error(e); }
  }
  runRules();
  scheduleRender();
}

function onDtcs(result) {
  app.readings.dtc = result;
  const next = mergeHistory(app.dtcHistory, [...result.stored, ...result.pending], riyadhDate(result.atMs));
  if (JSON.stringify(next) !== JSON.stringify(app.dtcHistory)) {
    app.dtcHistory = next;
    store.set('dtcHistory', next);
  }
  runRules();
  scheduleRender();
}

function runRules() {
  const { state, fired } = evaluate(app.alertState, app.readings, app.settings, Date.now());
  app.alertState = state;
  fired.forEach(announce);
}

function announce(fired) {
  const now = Date.now();
  const alert = variants.reduce((a, fn) => {
    try { return fn(a, now) || a; } catch (e) { console.error(e); return a; }
  }, fired);
  let text, level, code = '';
  if (alert.id === 'NEW_DTC') {
    const e = explain(alert.code, app.lang, app.dtcTable);
    text = tr('alert_NEW_DTC', { title: e.title });
    level = e.severity;
    code = alert.code;
  } else {
    text = tr('alert_' + alert.id);
    level = LEVEL[alert.id] || 2;
  }
  showBanner(text, code, level);
  sound.beep(level);
  setTimeout(() => sound.play(alert.id, app.lang, text), 700);
}

let bannerTimer = null, bannerLevel = 0;
/** Shows an alert for 8 s. A less urgent alert does not cover a more urgent one (it is still spoken). */
export function showBanner(text, code, level) {
  const b = $('#banner');
  if (!b.hidden && level < bannerLevel) return;
  bannerLevel = level;
  b.className = `banner level${level}`;
  b.textContent = text;
  if (code) {
    const c = document.createElement('bdi');
    c.textContent = code;
    b.append(' ', c); // the space outside the isolate, or it lands on the wrong side in Arabic
  }
  b.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.hidden = true; }, 8000);
}

// ---------- drawing ----------

let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}

const FORMAT = {
  speed: (v) => String(Math.round(v)),
  rpm: (v) => (Math.round(v / 10) * 10).toLocaleString('en-US'),
  volts: (v) => v.toFixed(1),
  coolant: (v) => String(Math.round(v)),
  oil: (v) => String(Math.round(v)),
  ambient: (v) => String(Math.round(v)),
  fuel: (v) => String(Math.round(v)),
  gear: (v) => String(Math.round(v)),
};

export function render() {
  const now = Date.now();
  document.documentElement.lang = app.lang;
  document.documentElement.dir = app.lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-t]').forEach((el) => { el.textContent = tr(el.dataset.t); });
  $$('[data-t-label]').forEach((el) => el.setAttribute('aria-label', tr(el.dataset.tLabel)));

  const live = app.status === 'connected' || app.status === 'demo';
  $('.status').className = `status ${app.status}`;
  $('#statusText').textContent = tr(app.status);
  const busy = app.status === 'reconnecting' || app.status === 'waitingCar' || (app.status === 'connecting' && !!app.link);
  $('#connectBox').hidden = live;
  $('#connectBtn').hidden = busy;
  $('#connectBtn').disabled = app.status === 'connecting';
  $('#stopBtn').hidden = !busy;
  $('#connectHint').textContent = app.hint;

  const shown = new Set(['speed', 'rpm', 'volts']);
  if (app.plan) app.plan.slow.forEach((p) => shown.add(SLOW_KEYS[p]));
  if (app.readings.gear) shown.add('gear'); // only once the car has answered the gearbox read
  $$('[data-key]').forEach((el) => {
    const key = el.dataset.key;
    const r = app.readings[key];
    el.hidden = (!!app.plan && !shown.has(key)) || (key === 'gear' && !r);
    el.querySelector('.num').textContent = r ? FORMAT[key](r.value) : '—';
    el.classList.toggle('stale', !r || isStale(key, r.atMs, now));
  });

  $('#duaCard').hidden = !showDua({ live, tripMoved: app.tripMoved, dismissed: app.duaDismissed, enabled: app.settings.ridingDua });
  fitDua();

  renderCodesLine();
  renderBatteryLine();
  for (const fn of app.hooks) {
    try { fn(now); } catch (e) { console.error(e); } // one broken part never stops the screen
  }
  if ($('#settingsDlg').open) lockSettings();
  if ($('#codesDlg').open) renderClearButton();
}

function renderCodesLine() {
  const d = app.readings.dtc;
  const btn = $('#codesBtn');
  const codes = d ? [...d.stored, ...d.pending] : [];
  btn.classList.toggle('warn', !!d && (codes.length > 0 || d.milOn));
  if (!d) btn.textContent = app.plan ? tr('codesChecking') : tr('codesTitle');
  else if (codes.length === 0) btn.textContent = d.milOn ? tr('milOn') : tr('noCodes');
  else btn.textContent = codes.length === 1 ? tr('codeOne') : tr('codesCount', { n: codes.length });
  // also opens with no codes: the self-tests and the history are in the sheet
  btn.disabled = !d && !app.dtcHistory.length;
}

// ---------- battery checks ----------

const voltsText = (v) => v.toFixed(1);

let duaFitFor = ''; // the screen size and language the dua text was last fitted to

/** The whole dua on one screen: the largest text that fits the card without scrolling. */
function fitDua() {
  const card = $('#duaCard');
  if (card.hidden) { duaFitFor = ''; return; }
  const key = `${innerWidth}x${innerHeight}:${app.lang}:${document.body.classList.contains('warn-on')}`;
  if (key === duaFitFor) return;
  duaFitFor = key;
  const text = card.querySelector('.dua-text');
  const px = fitFont((n) => { text.style.fontSize = `${n}px`; return card.scrollHeight <= card.clientHeight; }, 40, 16);
  text.style.fontSize = `${px}px`;
}

function renderBatteryLine() {
  const btn = $('#batteryBtn');
  const last = app.batteryChecks[0];
  btn.hidden = !last;
  if (!last) return;
  btn.disabled = moving(); // nothing new to read while driving
  btn.textContent = last.started
    ? tr('batteryLine', { v: voltsText(last.crankMin), verdict: tr('bat_' + verdict(last.crankMin)) })
    : tr('batteryNoStart', { v: voltsText(last.crankMin) });
  btn.classList.toggle('warn', !last.started || verdict(last.crankMin) !== 'good');
}

function openBattery() {
  if (moving()) return;
  const list = $('#batteryList');
  list.replaceChildren();
  const when = new Intl.DateTimeFormat(app.lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB',
    { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
  for (const c of app.batteryChecks) {
    const row = document.createElement('div');
    row.className = `svc bat-${c.started ? verdict(c.crankMin) : 'weak'}`;
    const day = document.createElement('span');
    day.className = 'svc-name';
    day.textContent = when.format(new Date(c.atMs));
    const what = document.createElement('span');
    what.className = 'svc-when';
    const parts = [tr('batteryLow', { v: voltsText(c.crankMin) })];
    if (c.rest !== null) parts.push(tr('batteryRest', { v: voltsText(c.rest) }));
    parts.push(c.started ? tr('bat_' + verdict(c.crankMin)) : tr('noStart'));
    what.textContent = parts.join(' · ');
    row.append(day, what);
    list.append(row);
  }
  $('#batteryDlg').showModal();
  $('#batteryDlg').scrollTop = 0;
}

// ---------- fault codes sheet ----------

function codeItem(code, seen) {
  const e = explain(code, app.lang, app.dtcTable);
  const item = document.createElement('div');
  item.className = `code sev${e.severity}${seen ? ' gone' : ''}`;
  item.innerHTML = '<div class="code-head"><bdi class="code-id"></bdi><span class="sev"></span></div><p class="code-title"></p><p class="code-advice"></p>';
  item.querySelector('.code-id').textContent = code;
  item.querySelector('.sev').textContent = tr('sev' + e.severity);
  item.querySelector('.code-title').textContent = e.title;
  item.querySelector('.code-advice').textContent = seen
    ? tr('seenDays', { n: seen.days, when: seen.first === seen.last ? dayText(seen.last, app.lang)
      : `${dayText(seen.first, app.lang)} – ${dayText(seen.last, app.lang)}` })
    : e.advice;
  return item;
}

function openCodes() {
  const d = app.readings.dtc;
  if (!d && !app.dtcHistory.length) return;
  const list = $('#codesList');
  list.replaceChildren();
  const heading = (text) => {
    const h = document.createElement('h3');
    h.textContent = text;
    list.append(h);
  };
  const now = d ? [...d.stored, ...d.pending] : [];
  if (d && !now.length) heading(d.milOn ? tr('milOn') : tr('noCodes'));
  for (const [title, codes] of d ? [[tr('stored'), d.stored], [tr('pending'), d.pending]] : []) {
    if (!codes.length) continue;
    heading(title);
    for (const code of codes) list.append(codeItem(code, null));
  }
  const gone = app.dtcHistory.filter((e) => !now.includes(e.code));
  if (gone.length) {
    heading(d ? tr('seenGone') : tr('seenBefore'));
    for (const e of gone) list.append(codeItem(e.code, e));
  }
  $('#readiness').textContent = (d && readinessText(d.monitors, app.lang)) || '';
  $('#readiness').hidden = !$('#readiness').textContent;
  $('#clearConfirm').hidden = true;
  $('#clearNote').textContent = '';
  renderClearButton();
  $('#codesDlg').showModal();
  $('#codesDlg').scrollTop = 0;
}

function renderClearButton() {
  $('#shareCodes').hidden = moving();
  const can = stopped() && !!app.elm && !!app.readings.dtc;
  $('#clearBtn').hidden = !can;
  if (!can) { $('#clearConfirm').hidden = true; $('#clearNote').textContent = tr('stopToClear'); }
}

async function clearCodes() {
  $('#clearConfirm').hidden = true;
  if (!stopped() || !app.elm) return;
  let ok = false;
  try { ok = await app.elm.clearDtcs(); } catch { ok = false; }
  $('#clearNote').textContent = ok ? tr('cleared') : tr('clearFailed');
  if (ok) {
    try { onDtcs({ ...(await app.elm.dtcs()), atMs: Date.now() }); } catch { /* next poll updates it */ }
    $('#codesDlg').close();
  }
}

/** The codes, the ones that came and went, and the self-tests, as text for the mechanic. */
async function shareCodes() {
  const text = shareText(app.readings.dtc || null, app.dtcHistory, app.lang, app.dtcTable, riyadhDate(Date.now()));
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // closed the share sheet
  }
  const a = document.createElement('a'); // no share sheet: WhatsApp
  a.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  a.target = '_blank';
  a.rel = 'noopener';
  a.click();
}

// ---------- settings sheet ----------

const NUMBER_FIELDS = ['speedLimit', 'coolantMax', 'fuelMin', 'chargeMin', 'batteryMin'];
const SWITCHES = ['ridingDua', 'parkSpot', 'roadLimits'];

function openSettings() {
  for (const name of NUMBER_FIELDS) $(`[name="${name}"]`).value = app.settings[name];
  for (const name of SWITCHES) $(`[name="${name}"]`).checked = !!app.settings[name];
  markLanguage();
  $('#savedNote').textContent = '';
  lockSettings();
  $('#settingsDlg').showModal();
  $('#settingsDlg').scrollTop = 0;
}

/** Settings and editing are locked while the car moves (or may be moving). */
function lockSettings() {
  const locked = moving();
  $('#settingsFields').disabled = locked;
  $('#settingsLocked').hidden = !locked;
}

function markLanguage() {
  $$('.lang').forEach((b) => b.classList.toggle('on', b.dataset.lang === app.lang));
}

function setLanguage(lang) {
  if (moving()) return;
  app.lang = lang;
  store.set('lang', lang);
  markLanguage();
  render();
}

function saveSettings() {
  if (moving()) return;
  const next = { ...app.settings };
  for (const name of NUMBER_FIELDS) {
    const input = $(`[name="${name}"]`);
    const v = Number(input.value);
    if (Number.isFinite(v) && input.value !== '') next[name] = Math.min(Number(input.max), Math.max(Number(input.min), v));
  }
  for (const name of SWITCHES) next[name] = $(`[name="${name}"]`).checked;
  next.coolantRearm = next.coolantMax - 5;
  next.fuelRearm = next.fuelMin + 5;
  const askLocation = (next.parkSpot && !app.settings.parkSpot) || (next.roadLimits && !app.settings.roadLimits);
  app.settings = next;
  store.set('settings', next);
  openSettings();
  $('#savedNote').textContent = tr('saved');
  render();
  if (askLocation) askForLocation();
}

/** Turning "where I parked" on asks for location now, not later at the car park. */
function askForLocation() {
  if (!navigator.geolocation) { $('#savedNote').textContent = tr('parkNoGps'); return; }
  navigator.geolocation.getCurrentPosition(() => {}, () => { $('#savedNote').textContent = tr('parkDenied'); },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
}

// ---------- start ----------

async function loadTable() {
  try { app.dtcTable = await (await fetch('data/dtc.json')).json(); } catch { app.dtcTable = {}; }
}

function start() {
  $('#connectBtn').addEventListener('click', onConnectTap);
  $('#codesBtn').addEventListener('click', openCodes);
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#clearBtn').addEventListener('click', () => { if (stopped()) $('#clearConfirm').hidden = false; });
  $('#stopBtn').addEventListener('click', stopSession);
  $('#clearYes').addEventListener('click', clearCodes);
  $('#clearNo').addEventListener('click', () => { $('#clearConfirm').hidden = true; });
  $('#shareCodes').addEventListener('click', shareCodes);
  $('#batteryBtn').addEventListener('click', openBattery);
  $('#duaCard').addEventListener('click', () => { app.duaDismissed = true; render(); });
  addEventListener('resize', fitDua); // turning the phone gives the card a new size
  $('#saveSettings').addEventListener('click', saveSettings);
  $$('.lang').forEach((b) => b.addEventListener('click', () => setLanguage(b.dataset.lang)));
  $$('dialog .close').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  if (!navigator.bluetooth && !DEMO) app.hint = tr('noBluetooth');
  loadTable();
  // Offline copy (sw.js). Not on this Mac's test server, so edits show up at once there.
  if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  render();
  setInterval(render, 1000); // greys out old readings, moves the countdowns
}

start();
