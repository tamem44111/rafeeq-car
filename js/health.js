// Engine health checks the car can't report by itself. For now: the weekly coolant look
// (js/coolant.js), asked only while the car stands still with the engine cold.

import { app, tr, moving, render, showBanner } from './app.js';
import { validCheck, dueCheck, answerCheck, engineCold, lowWarning } from './coolant.js';
import * as store from './store.js';

const $ = (sel) => document.querySelector(sel);

let check = validCheck(store.get('coolantCheck', null));

function renderCoolant(now) {
  const card = $('#coolantCard');
  const live = app.status === 'connected' || app.status === 'demo'; // never over the Connect button
  card.hidden = !live || moving() || !$('#duaCard').hidden || !dueCheck(check, now) || !engineCold(app.readings.coolant, now);
  $('#coolantWarn').hidden = !lowWarning(check);
}

function onAnswer(answer) {
  if (moving()) return;
  check = answerCheck(check, answer, Date.now());
  store.set('coolantCheck', check);
  if (answer === 'low' && !lowWarning(check)) showBanner(tr('coolantLowOnce'), '', 1);
  render();
}

document.querySelectorAll('#coolantCard [data-answer]').forEach((b) => b.addEventListener('click', () => onAnswer(b.dataset.answer)));
app.hooks.push(renderCoolant);
render();
