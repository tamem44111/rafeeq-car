// Engine health beyond the fault codes: the weekly coolant look (js/coolant.js), asked only
// while the car stands still with the engine cold, and the fuel balance of each side of the
// engine from the fuel trims (js/trims.js), shown in the fault-codes sheet and, when it needs a
// check, as a line.

import { app, tr, moving, render, showBanner, readingHooks } from './app.js';
import { validCheck, dueCheck, answerCheck, engineCold, lowWarning, showCheckCard } from './coolant.js';
import { validTrimLog, addSample, sampleOk, verdict } from './trims.js';
import { riyadhDate } from './prayer.js';
import * as store from './store.js';

const $ = (sel) => document.querySelector(sel);

let check = validCheck(store.get('coolantCheck', null));

function renderCoolant(now) {
  const card = $('#coolantCard');
  const live = app.status === 'connected' || app.status === 'demo'; // never over the Connect button
  card.hidden = !showCheckCard({ live, moving: moving(), tripMoved: app.tripMoved, duaShown: !$('#duaCard').hidden,
    due: dueCheck(check, now), cold: engineCold(app.readings.coolant, now) });
  $('#coolantWarn').hidden = !lowWarning(check) || moving(); // lines stay off the screen while driving
}

function onAnswer(answer) {
  if (moving()) return;
  check = answerCheck(check, answer, Date.now());
  store.set('coolantCheck', check);
  if (answer === 'low' && !lowWarning(check)) showBanner(tr('coolantLowOnce'), '', 1);
  render();
}

// ---------- fuel balance ----------

const TRIM_FRESH_MS = 15000;
let trimLog = validTrimLog(store.get('trimLog', null));
let lastSaved = 0;

/** On each long-term trim: the bank's total (long + a fresh short-term) is one sample, if warm. */
function onTrim(key, value, atMs) {
  const bank = key === 'ltft1' ? 1 : key === 'ltft2' ? 2 : 0;
  if (!bank || !sampleOk(app.readings.coolant, app.readings.rpm, atMs)) return;
  const st = app.readings['stft' + bank];
  const total = value + (st && atMs - st.atMs <= TRIM_FRESH_MS ? st.value : 0);
  trimLog = addSample(trimLog, riyadhDate(atMs), bank, total);
  if (atMs - lastSaved >= 60000) { lastSaved = atMs; store.set('trimLog', trimLog); }
}

const pct = (v) => (typeof v !== 'number' ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);

function renderFuel(now) {
  const v = verdict(trimLog, riyadhDate(now));
  const bad = v.state === 'lean' || v.state === 'rich' || v.state === 'uneven';
  $('#fuelBtn').hidden = !bad || moving();
  const p = $('#fuelBalance');
  const supported = !!(app.plan && app.plan.trims && app.plan.trims.length);
  p.hidden = v.state === 'learning' && !supported;
  if (p.hidden) return;
  const banks = { b1: pct(v.b1), b2: pct(v.b2) };
  const side = v.bank === 0 ? tr('fuelBoth') : tr('fuelBank', { n: v.bank });
  p.textContent = v.state === 'learning' ? tr('fuelLearning')
    : v.state === 'good' ? tr('fuelGood', banks)
    : tr('fuel_' + v.state, { ...banks, side });
  p.classList.toggle('warn', bad);
}

function openFuel() {
  if (moving()) return;
  $('#codesBtn').click(); // the fuel balance is in the fault-codes sheet
}

$('#fuelBtn').addEventListener('click', openFuel);
readingHooks.push(onTrim);
app.hooks.push(renderFuel);
addEventListener('pagehide', () => store.set('trimLog', trimLog));

document.querySelectorAll('#coolantCard [data-answer]').forEach((b) => b.addEventListener('click', () => onAnswer(b.dataset.answer)));
app.hooks.push(renderCoolant);
render();
