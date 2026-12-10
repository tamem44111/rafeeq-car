import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDistance, sinceFile } from '../js/odo.js';

const drive = (state, speeds, from = 0, step = 1000) => speeds.reduce((s, v, i) => addDistance(s, v, from + i * step), state);

test('60 km/h for one minute is 1 km', () => {
  const s = drive(null, Array(61).fill(60));
  assert.ok(Math.abs(s.km - 1) < 1e-9, String(s.km));
});

test('a gap over 10 s between readings adds nothing (plug lost, phone asleep)', () => {
  let s = drive(null, [60]);
  s = addDistance(s, 60, 12001);
  assert.equal(s.km, 0);
  s = addDistance(s, 60, 13001); // the next one counts again
  assert.ok(s.km > 0);
});

test('standing still adds nothing; nonsense speeds are ignored', () => {
  assert.equal(drive(null, [0, 0, 0, 0]).km, 0);
  const s = drive(null, [50, NaN, -5, 999, null, 50], 0, 1000);
  assert.ok(s.km > 0 && s.km < 0.1);
});

test('readings that go back in time add nothing', () => {
  let s = drive(null, [60, 60], 5000);
  const before = s.km;
  s = addDistance(s, 60, 1000);
  assert.equal(s.km, before);
});

test('sinceFile: the km belong to one AutoCare file; a new file starts from 0', () => {
  const file = { fileDate: '2026-12-01', mileage: 98000 };
  assert.equal(sinceFile({ key: '2026-12-01|98000', km: 12.4 }, file).km, 12.4);
  assert.equal(sinceFile({ key: '2026-11-01|97000', km: 900 }, file).km, 0);
  assert.equal(sinceFile(null, file).km, 0);
  assert.equal(sinceFile({ key: '2026-12-01|98000', km: 'x' }, file).km, 0);
  assert.equal(sinceFile({ key: '2026-12-01|98000', km: 12 }, null), null);
});
