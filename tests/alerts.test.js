import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, isMoving, isStopped, isStale, DEFAULT_SETTINGS } from '../js/alerts.js';

/** Runs a list of [ms, readings] steps and returns the alert ids fired at each step. */
function run(steps) {
  let state = null;
  return steps.map(([ms, values]) => {
    const readings = {};
    for (const [k, v] of Object.entries(values)) readings[k] = k === 'dtc' ? { ...v, atMs: ms } : { value: v, atMs: ms };
    const r = evaluate(state, readings, DEFAULT_SETTINGS, ms);
    state = JSON.parse(JSON.stringify(r.state)); // state must be plain JSON
    return r.fired.map((a) => (a.code ? `${a.id}:${a.code}` : a.id));
  });
}

test('coolantHysteresis', () => {
  assert.deepEqual(run([[0, { coolant: 108 }], [1, { coolant: 110 }], [2, { coolant: 111 }], [3, { coolant: 109 }],
    [4, { coolant: 110 }], [5, { coolant: 104 }], [6, { coolant: 110 }]]),
  [[], ['COOLANT_HIGH'], [], [], [], [], ['COOLANT_HIGH']]);
});

test('chargingNeeds30s', () => {
  // volts is read every 10 s
  const low = { rpm: 800, volts: 12.8 };
  const r = run([[0, low], [10000, low], [20000, low], [29000, low], [30000, low],
    [31000, { rpm: 800, volts: 13.5 }], [32000, low], [42000, low], [52000, low], [62000, low]]);
  assert.deepEqual(r, [[], [], [], [], ['CHARGING'], [], [], [], [], ['CHARGING']]);
});

test('batteryWeakEngineOff', () => {
  assert.deepEqual(run([[0, { rpm: 0, volts: 12.1 }]]), [['BATTERY_WEAK']]);
  assert.deepEqual(run([[0, { rpm: 800, volts: 12.1 }]]), [[]]);
});

test('fuelRearm', () => {
  assert.deepEqual(run([[0, { fuel: 14 }], [1, { fuel: 18 }], [2, { fuel: 21 }], [3, { fuel: 14 }]]),
    [['FUEL_LOW'], [], [], ['FUEL_LOW']]);
});

test('speedingOncePerCrossing', () => {
  assert.deepEqual(run([[0, { speed: 121 }], [1, { speed: 125 }], [2, { speed: 115 }], [3, { speed: 121 }]]),
    [['SPEEDING'], [], [], ['SPEEDING']]);
});

test('newDtcOnce', () => {
  const dtc = (stored, milOn = false) => ({ dtc: { stored, pending: [], milOn } });
  assert.deepEqual(run([[0, dtc(['P0133'])], [1, dtc(['P0133'])], [2, dtc(['P0133', 'P0300'])]]),
    [['NEW_DTC:P0133'], [], ['NEW_DTC:P0300']]);
});

test('milOn fires once when the light comes on', () => {
  const dtc = (milOn) => ({ dtc: { stored: [], pending: [], milOn } });
  assert.deepEqual(run([[0, dtc(false)], [1, dtc(true)], [2, dtc(true)]]), [[], ['MIL_ON'], []]);
});

test('staleReadingsNeverAlert', () => {
  // speed is read every second, coolant every 10 s: each has its own limit
  const r = evaluate(null, { coolant: { value: 120, atMs: 0 }, speed: { value: 200, atMs: 10000 } }, DEFAULT_SETTINGS, 21000);
  assert.deepEqual(r.fired, []);
});

test('a slow reading between two polls still counts', () => {
  const r = evaluate(null, { coolant: { value: 120, atMs: 0 } }, DEFAULT_SETTINGS, 12000);
  assert.deepEqual(r.fired.map((a) => a.id), ['COOLANT_HIGH']);
});

test('isMoving', () => {
  assert.equal(isMoving({ speed: { value: 6, atMs: 1000 } }, 1000), true);
  assert.equal(isMoving({ speed: { value: 0, atMs: 1000 } }, 1000), false);
  assert.equal(isMoving({ speed: { value: 0, atMs: 1000 } }, 7000), true);
  assert.equal(isMoving({}, 7000, true), true, 'connected but no speed yet: assume moving');
  assert.equal(isMoving({}, 7000, false), false, 'not connected: settings stay open');
});

test('isStale: each reading has its own limit', () => {
  assert.equal(isStale('speed', 0, 4000), false);
  assert.equal(isStale('speed', 0, 6000), true);
  assert.equal(isStale('coolant', 0, 6000), false, 'read every 10 s, so 6 s old is normal');
  assert.equal(isStale('volts', 0, 12000), false);
  assert.equal(isStale('coolant', 0, 16000), true);
});

test('isMoving: the plug drops while driving', () => {
  assert.equal(isMoving({ speed: { value: 100, atMs: 0 } }, 6000, false), true, 'last known speed was 100');
  assert.equal(isMoving({ speed: { value: 100, atMs: 0 } }, 130000, false), false, 'two minutes with no news');
  assert.equal(isMoving({ speed: { value: 0, atMs: 0 } }, 6000, false), false, 'parked, then the plug went');
});

test('isStopped: clearing codes needs a fresh speed of exactly 0', () => {
  assert.equal(isStopped({ speed: { value: 0, atMs: 1000 } }, 2000), true);
  assert.equal(isStopped({ speed: { value: 3, atMs: 1000 } }, 2000), false);
  assert.equal(isStopped({ speed: { value: 0, atMs: 0 } }, 6000), false);
  assert.equal(isStopped({}, 1000), false);
});

test('charging timer starts again after a gap in readings', () => {
  const low = { rpm: 800, volts: 12.5 };
  const fired = run([[0, low], [46000, low], [56000, low], [66000, low], [76000, low]]);
  assert.deepEqual(fired, [[], [], [], [], ['CHARGING']]);
});
