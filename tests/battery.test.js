import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CrankWatch, verdict, addCheck, validChecks, CHECKS_MAX } from '../js/battery.js';

/** Feeds [ms, volts] pairs; returns every result. */
function feed(watch, samples) {
  const out = [];
  for (const [ms, v] of samples) {
    const r = watch.feed(ms, v);
    if (r) out.push(r);
  }
  return out;
}
const every = (from, step, values) => values.map((v, i) => [from + i * step, v]);

test('a start: resting volts, the lowest while cranking, then charging', () => {
  const w = new CrankWatch();
  const r = feed(w, [...every(0, 300, [12.5, 12.5, 12.4, 12.5, 12.5]), ...every(1500, 300, [10.6, 10.3, 10.5, 11.8, 14.1])]);
  assert.deepEqual(r, [{ atMs: 1500, rest: 12.5, crankMin: 10.3, started: true }]);
});

test('rpm above 400 also ends the crank as a start', () => {
  const w = new CrankWatch();
  feed(w, [...every(0, 300, [12.4, 12.4, 12.4]), [900, 10.8], [1200, 10.6]]);
  assert.deepEqual(w.running(1500), { atMs: 900, rest: 12.4, crankMin: 10.6, started: true });
  assert.equal(w.running(1800), null, 'nothing more until the next crank');
});

test('small dips (lights, fan, fuel pump) are not a crank', () => {
  const w = new CrankWatch();
  assert.deepEqual(feed(w, every(0, 300, [12.6, 12.6, 12.6, 12.3, 12.0, 12.2, 12.5, 12.6])), []);
  assert.equal(w.running(3000), null);
});

test('no resting volts yet (fewer than 3 readings): a dip is not taken as a crank', () => {
  const w = new CrankWatch();
  assert.deepEqual(feed(w, [[0, 12.5], [300, 10.2], [600, 14.0]]), []);
});

test('a crank that does not start the engine is reported after 20 s', () => {
  const w = new CrankWatch();
  const r = feed(w, [...every(0, 300, [12.3, 12.3, 12.3]), [1000, 9.4], [1300, 9.8], [10000, 11.9], [21001, 12.0]]);
  assert.deepEqual(r, [{ atMs: 1000, rest: 12.3, crankMin: 9.4, started: false }]);
});

test('readings with the engine running (charging) are never a resting value', () => {
  const w = new CrankWatch();
  assert.deepEqual(feed(w, every(0, 300, [14.2, 14.1, 14.2, 13.4, 14.2])), []);
});

test('nonsense readings are ignored', () => {
  const w = new CrankWatch();
  assert.deepEqual(feed(w, [[0, 12.5], [300, NaN], [600, 0], [900, 12.5], [1200, null], [1500, 12.5], [1800, 99]]), []);
  assert.equal(w.samples.length, 3);
});

test('verdict: 9.6 V while cranking is the classic limit', () => {
  assert.equal(verdict(9.59), 'weak');
  assert.equal(verdict(9.6), 'fair');
  assert.equal(verdict(9.99), 'fair');
  assert.equal(verdict(10.0), 'good');
});

test(`addCheck keeps the newest ${CHECKS_MAX}, newest first`, () => {
  let list = [];
  for (let i = 0; i < CHECKS_MAX + 3; i++) list = addCheck(list, { atMs: i, rest: 12.5, crankMin: 10.5, started: true });
  assert.equal(list.length, CHECKS_MAX);
  assert.equal(list[0].atMs, CHECKS_MAX + 2);
});

test('validChecks drops malformed stored entries', () => {
  assert.deepEqual(validChecks(undefined), []);
  assert.deepEqual(validChecks([{ atMs: 5, rest: 12.4, crankMin: 10.1, started: true }, { atMs: 'x' }, null,
    { atMs: 6, rest: null, crankMin: 10.1, started: true }]),
  [{ atMs: 5, rest: 12.4, crankMin: 10.1, started: true }, { atMs: 6, rest: null, crankMin: 10.1, started: true }]);
});
