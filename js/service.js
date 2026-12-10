// AutoCare link: the next services on the main screen (from an AutoCare backup the owner
// picks), and, if the car reports its odometer, a file that adds the km to AutoCare.
// Only the short summary is kept on this phone, never the backup itself. The km left are
// lowered by the distance driven since the file (from speed), shown as an estimate.

import { app, tr, moving, render, readingHooks } from './app.js';
import { addDistance, sinceFile } from './odo.js';
import { summarize, odometerFile, daysUntil, isOlder, rankUpcoming, validSummary } from './autocare.js';
import { riyadhDate } from './prayer.js';
import * as store from './store.js';

const ODOMETER_PID = 0xA6;
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

let summary = validSummary(store.get('autocare', null)); // storage is never trusted as is
let driven = sinceFile(store.get('kmSince', null), summary); // {key, km} since this file, or null
let odo = null; // the speed adder, this page only
let savedTenth = driven ? Math.floor(driven.km * 10) : 0;

function onSpeed(key, value, atMs) {
  if (key !== 'speed' || !driven) return;
  const before = odo ? odo.km : 0;
  odo = addDistance(odo, value, atMs);
  driven.km += odo.km - before;
  if (Math.floor(driven.km * 10) !== savedTenth) { // saved every 100 m, not every second
    savedTenth = Math.floor(driven.km * 10);
    store.set('kmSince', driven);
  }
}

/** Whole km driven since the file, once there is at least 1. */
const drivenKm = () => (driven && driven.km >= 1 ? Math.round(driven.km) : 0);

const nf = () => new Intl.NumberFormat('en-US');
const svcName = (type) => {
  const key = 'svc_' + type;
  const s = tr(key);
  return s === key ? type : s;
};

/** Days left are worked out again each day (km left stay as of the AutoCare file), then re-ranked. */
function liveList(today) {
  if (!summary) return [];
  const km = drivenKm();
  return rankUpcoming(summary.upcoming.map((u) => ({
    ...u,
    daysLeft: daysUntil(today, u.dueDate),
    kmLeft: u.kmLeft === null ? null : u.kmLeft - km,
    estimated: km > 0 && u.kmLeft !== null,
  })));
}

function dateText(iso) {
  return new Intl.DateTimeFormat(app.lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB',
    { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
}

function soonText(u) {
  const parts = [];
  if (u.kmLeft !== null) {
    const n = (u.estimated ? '≈' : '') + nf().format(Math.abs(u.kmLeft));
    parts.push(u.kmLeft < 0 ? tr('kmOver', { n }) : tr('kmIn', { n }));
  }
  if (u.daysLeft !== null) {
    parts.push(u.daysLeft < 0 ? tr('daysOver', { n: -u.daysLeft }) : u.daysLeft === 0 ? tr('dueToday') : tr('daysIn', { n: u.daysLeft }));
  }
  return parts.length ? parts : [tr('noDue')];
}

/** The part of soonText that comes first: the one closer in time. */
function mostUrgent(u) {
  const parts = soonText(u);
  if (parts.length < 2) return parts[0];
  const kmDays = (u.kmLeft / 15000) * 365;
  return kmDays <= u.daysLeft ? parts[0] : parts[1];
}

const over = (u) => (u.kmLeft !== null && u.kmLeft < 0) || (u.daysLeft !== null && u.daysLeft < 0);

// ---------- main screen line ----------

function renderLine(now) {
  const btn = $('#serviceBtn');
  const first = liveList(riyadhDate(now))[0] || null;
  btn.hidden = !first;
  if (!first) return;
  btn.textContent = tr('serviceNext', { name: svcName(first.type), when: mostUrgent(first) });
  btn.classList.toggle('warn', over(first));
  if ($('#serviceDlg').open) renderSheetButtons();
}

// ---------- sheet ----------

function openSheet() {
  renderSheet();
  note('');
  $('#serviceDlg').showModal();
  $('#serviceDlg').scrollTop = 0;
}

function renderSheet() {
  const list = $('#serviceList');
  list.replaceChildren();
  const items = liveList(riyadhDate(Date.now()));
  if (!items.length) {
    const p = document.createElement('p');
    p.textContent = tr('serviceNone');
    list.append(p);
  }
  for (const u of items) {
    const row = document.createElement('div');
    row.className = 'svc' + (over(u) ? ' over' : '');
    const name = document.createElement('span');
    name.className = 'svc-name';
    name.textContent = svcName(u.type);
    const when = document.createElement('span');
    when.className = 'svc-when';
    when.textContent = soonText(u).join(' · ');
    row.append(name, when);
    list.append(row);
  }
  const from = $('#serviceFrom');
  from.replaceChildren();
  if (summary) {
    const d = document.createElement('span');
    d.textContent = summary.fileDate ? dateText(summary.fileDate) : '—';
    const km = document.createElement('bdi');
    km.dir = 'ltr';
    km.textContent = nf().format(summary.mileage);
    from.append(`${tr('fromFile')} `, d, `. ${tr('carKm')}: `, km, ` ${tr('km')}.`);
    if (drivenKm()) from.append(` ${tr('kmDriven', { n: nf().format(drivenKm()) })}`);
  }
  renderSheetButtons();
}

function renderSheetButtons() {
  const still = !moving();
  $('#serviceFileBtn').hidden = !still;
  const canKm = !!summary && !!app.elm && app.status === 'connected' && app.supported.includes(ODOMETER_PID);
  $('#sendKmBtn').hidden = !(canKm && still);
  $('#sendKmHint').hidden = !(canKm && still);
}

function note(text) {
  $$('.autocare-note').forEach((el) => { el.textContent = text; });
}

// ---------- read an AutoCare backup ----------

async function onFile(e) {
  const input = e.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file || moving()) return;
  try {
    const data = JSON.parse(await file.text());
    const next = summarize(data, riyadhDate(Date.now()));
    if (isOlder(next, summary)) {
      note(tr('autocareOlder', { date: dateText(summary.fileDate) }));
    } else {
      summary = next;
      store.set('autocare', next);
      driven = sinceFile(store.get('kmSince', null), next); // the same file again keeps its km
      savedTenth = Math.floor(driven.km * 10);
      store.set('kmSince', driven);
      note(tr('autocareLoaded'));
    }
  } catch {
    note(tr('autocareBad'));
  }
  if ($('#serviceDlg').open) renderSheet();
  render();
}

// ---------- send km to AutoCare ----------

async function sendKm() {
  if (moving() || !summary || !app.elm) { note(tr('stopForKm')); return; }
  const km = await app.elm.pid(ODOMETER_PID).catch(() => null);
  if (typeof km !== 'number' || !(km > 0)) { note(tr('kmNoAnswer')); return; }
  const now = Date.now();
  const json = JSON.stringify(odometerFile(summary.carId, km, riyadhDate(now), now), null, 2);
  const name = `rafeeq-km-${riyadhDate(now)}.json`;
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      await navigator.share({ files: [file] });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    note(tr('kmFileReady'));
  } catch (err) {
    if (!(err && err.name === 'AbortError')) note(String((err && err.message) || err));
  }
}

// ---------- start ----------

$('#serviceBtn').addEventListener('click', openSheet);
$('#sendKmBtn').addEventListener('click', sendKm);
$$('.autocare-file').forEach((el) => el.addEventListener('change', onFile));
$('#settingsBtn').addEventListener('click', () => note(''));
app.hooks.push(renderLine);
readingHooks.push(onSpeed);
render();
