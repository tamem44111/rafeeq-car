// AutoCare link: the next services on the main screen (from an AutoCare backup the owner
// picks), and, if the car reports its odometer, a file that adds the km to AutoCare.
// Only the short summary is kept on this phone, never the backup itself.

import { app, tr, moving, render } from './app.js';
import { summarize, odometerFile, daysUntil } from './autocare.js';
import { riyadhDate } from './prayer.js';
import * as store from './store.js';

const ODOMETER_PID = 0xA6;
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

let summary = store.get('autocare', null);

const nf = () => new Intl.NumberFormat('en-US');
const svcName = (type) => {
  const key = 'svc_' + type;
  const s = tr(key);
  return s === key ? type : s;
};

/** Days left are worked out again each day; km left stay as of the AutoCare file. */
function live(u, today) {
  return { ...u, daysLeft: daysUntil(today, u.dueDate) };
}

function soonText(u) {
  const parts = [];
  if (u.kmLeft !== null) parts.push(u.kmLeft < 0 ? tr('kmOver', { n: nf().format(-u.kmLeft) }) : tr('kmIn', { n: nf().format(u.kmLeft) }));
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
  const first = summary && summary.upcoming[0] ? live(summary.upcoming[0], riyadhDate(now)) : null;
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
  const today = riyadhDate(Date.now());
  const items = summary ? summary.upcoming.map((u) => live(u, today)) : [];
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
    d.textContent = summary.fileDate
      ? new Intl.DateTimeFormat(app.lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB',
        { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(summary.fileDate + 'T00:00:00Z'))
      : '—';
    const km = document.createElement('bdi');
    km.dir = 'ltr';
    km.textContent = nf().format(summary.mileage);
    from.append(`${tr('fromFile')} `, d, `. ${tr('carKm')}: `, km, ` ${tr('km')}.`);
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
    summary = next;
    store.set('autocare', next);
    note(tr('autocareLoaded'));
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
render();
