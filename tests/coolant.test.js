import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validCheck, dueCheck, answerCheck, engineCold, lowWarning, showCheckCard } from '../js/coolant.js';

const DAY = 86400000;
const T = Date.parse('2026-12-13T06:00:00Z');

test('a first check is due at once, then once a week', () => {
  assert.equal(dueCheck(validCheck(null), T), true);
  const s = answerCheck(validCheck(null), 'ok', T);
  assert.equal(dueCheck(s, T + 6 * DAY), false);
  assert.equal(dueCheck(s, T + 7 * DAY), true);
});

test('"later" hides the card for 12 hours without counting as a check', () => {
  const s = answerCheck(validCheck(null), 'later', T);
  assert.equal(dueCheck(s, T + 11 * 3600000), false);
  assert.equal(dueCheck(s, T + 12 * 3600000), true);
  assert.equal(s.lastAtMs, 0);
});

test('two "lower" answers in a row warn; an "ok" clears it', () => {
  let s = answerCheck(validCheck(null), 'low', T);
  assert.equal(lowWarning(s), false);
  s = answerCheck(s, 'low', T + 7 * DAY);
  assert.equal(lowWarning(s), true);
  s = answerCheck(s, 'ok', T + 14 * DAY);
  assert.equal(lowWarning(s), false);
});

test('a low answer asks again after 2 days, not a week', () => {
  const s = answerCheck(validCheck(null), 'low', T);
  assert.equal(dueCheck(s, T + 2 * DAY - 1), false);
  assert.equal(dueCheck(s, T + 2 * DAY), true);
});

test('the engine counts as cold with no reading, a reading over 30 min old, or under 50 °C', () => {
  assert.equal(engineCold(undefined, T), true);
  assert.equal(engineCold({ value: 90, atMs: T - 5 * 60000 }, T), false); // just switched off: still hot
  assert.equal(engineCold({ value: 90, atMs: T - 31 * 60000 }, T), true);
  assert.equal(engineCold({ value: 49, atMs: T }, T), true);
  assert.equal(engineCold({ value: 50, atMs: T }, T), false);
});

test('storage is never trusted as is', () => {
  assert.deepEqual(validCheck({ lastAtMs: 'x', lowStreak: -3, laterUntilMs: 1e20 }), { lastAtMs: 0, lowStreak: 0, laterUntilMs: 0, lastLow: false });
});

test('the check card: only parked before the first move of a trip, never over the dua or while moving', () => {
  const base = { live: true, moving: false, tripMoved: false, duaShown: false, due: true, cold: true };
  assert.equal(showCheckCard(base), true);
  assert.equal(showCheckCard({ ...base, tripMoved: true }), false); // a red light on the way, not a parked start
  assert.equal(showCheckCard({ ...base, moving: true }), false);
  assert.equal(showCheckCard({ ...base, duaShown: true }), false);
  assert.equal(showCheckCard({ ...base, live: false }), false);
  assert.equal(showCheckCard({ ...base, due: false }), false);
  assert.equal(showCheckCard({ ...base, cold: false }), false);
});
