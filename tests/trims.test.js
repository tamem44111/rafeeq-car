import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validTrimLog, addSample, sampleOk, verdict, MIN_SAMPLES } from '../js/trims.js';
import { decodePid } from '../js/pids.js';
import { planPolling, KEYS } from '../js/poller.js';

const T = Date.parse('2026-12-13T06:00:00Z');
const fresh = (value) => ({ value, atMs: T - 2000 });
const fill = (log, date, bank, pct, n) => { for (let i = 0; i < n; i++) log = addSample(log, date, bank, pct); return log; };

test('fuel trims decode as percent: 128 is 0, 0 is -100, 255 is +99.2', () => {
  assert.equal(decodePid(0x06, [128]), 0);
  assert.equal(decodePid(0x07, [0]), -100);
  assert.equal(decodePid(0x08, [255]), 99.2);
  assert.equal(decodePid(0x09, [141]), 10.2);
});

test('the trims are read with the slow readings, only when the car has them', () => {
  assert.deepEqual(planPolling([0x0C, 0x0D, 0x06, 0x07, 0x09]).trims, [0x06, 0x07, 0x09]);
  assert.deepEqual(planPolling([0x0C, 0x0D]).trims, []);
  assert.deepEqual([KEYS[0x06], KEYS[0x07], KEYS[0x08], KEYS[0x09]], ['stft1', 'ltft1', 'stft2', 'ltft2']);
});

test('samples count only with a warm engine at 500-3000 rpm, readings fresh', () => {
  assert.equal(sampleOk(fresh(80), fresh(1500), T), true);
  assert.equal(sampleOk(fresh(74), fresh(1500), T), false);
  assert.equal(sampleOk(fresh(80), fresh(499), T), false);
  assert.equal(sampleOk(fresh(80), fresh(3001), T), false);
  assert.equal(sampleOk({ value: 80, atMs: T - 60000 }, fresh(1500), T), false);
  assert.equal(sampleOk(undefined, fresh(1500), T), false);
});

test('daily averages per bank, only the last 14 days kept', () => {
  let log = validTrimLog(null);
  for (let d = 1; d <= 16; d++) log = addSample(log, `2026-12-${String(d).padStart(2, '0')}`, 1, d);
  assert.equal(log.days.length, 14);
  assert.equal(log.days[0].date, '2026-12-03');
  log = addSample(log, '2026-12-16', 2, -4);
  const last = log.days.at(-1);
  assert.deepEqual([last.b1n, last.b1sum, last.b2n, last.b2sum], [1, 16, 1, -4]);
});

test('too few samples: still learning', () => {
  const log = fill(validTrimLog(null), '2026-12-13', 1, 3, MIN_SAMPLES - 1);
  assert.deepEqual(verdict(log, '2026-12-13'), { state: 'learning', n: MIN_SAMPLES - 1, b1: null, b2: null }); // the sheet prints b1/b2
});

test('both banks within 10 % and close together: good', () => {
  let log = fill(validTrimLog(null), '2026-12-12', 1, 4, 30);
  log = fill(log, '2026-12-12', 2, 2, 30);
  assert.deepEqual(verdict(log, '2026-12-13'), { state: 'good', b1: 4, b2: 2 });
});

test('one bank adding over 10 %: lean on that bank', () => {
  let log = fill(validTrimLog(null), '2026-12-12', 1, 14, 30);
  log = fill(log, '2026-12-12', 2, 6, 30);
  assert.deepEqual(verdict(log, '2026-12-13'), { state: 'lean', bank: 1, b1: 14, b2: 6 });
});

test('both banks taking away over 10 %: rich on both', () => {
  let log = fill(validTrimLog(null), '2026-12-12', 1, -12, 30);
  log = fill(log, '2026-12-12', 2, -15, 30);
  assert.deepEqual(verdict(log, '2026-12-13'), { state: 'rich', bank: 0, b1: -12, b2: -15 });
});

test('banks over 10 points apart but each within 10 %: uneven', () => {
  let log = fill(validTrimLog(null), '2026-12-12', 1, 8, 30);
  log = fill(log, '2026-12-12', 2, -5, 30);
  assert.deepEqual(verdict(log, '2026-12-13'), { state: 'uneven', b1: 8, b2: -5 });
});

test('only the last 7 days count', () => {
  let log = fill(validTrimLog(null), '2026-12-01', 1, 20, 30);
  log = fill(log, '2026-12-01', 2, 20, 30);
  assert.equal(verdict(log, '2026-12-13').state, 'learning');
});

test('a single-bank car is judged on its one bank', () => {
  const log = fill(validTrimLog(null), '2026-12-12', 1, 12, 30);
  assert.deepEqual(verdict(log, '2026-12-13'), { state: 'lean', bank: 1, b1: 12, b2: null });
});

test('storage is never trusted as is', () => {
  assert.deepEqual(validTrimLog({ days: [{ date: 'x' }, { date: '2026-12-12', b1n: 2, b1sum: 4, b2n: -1, b2sum: 0 }, 5] }).days,
    [{ date: '2026-12-12', b1n: 2, b1sum: 4, b2n: 0, b2sum: 0 }]);
  assert.deepEqual(validTrimLog('junk').days, []);
});
