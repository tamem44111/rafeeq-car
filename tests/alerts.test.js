import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, isMoving, DEFAULT_SETTINGS } from '../js/alerts.js';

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
  const r = run([[0, { rpm: 800, volts: 12.8 }], [29000, { rpm: 800, volts: 12.8 }], [30000, { rpm: 800, volts: 12.8 }],
    [31000, { rpm: 800, volts: 13.5 }], [32000, { rpm: 800, volts: 12.8 }], [62000, { rpm: 800, volts: 12.8 }]]);
  assert.deepEqual(r, [[], [], ['CHARGING'], [], [], ['CHARGING']]);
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
  const r = evaluate(null, { coolant: { value: 120, atMs: 0 } }, DEFAULT_SETTINGS, 11000);
  assert.deepEqual(r.fired, []);
});

test('isMoving', () => {
  assert.equal(isMoving({ speed: { value: 6, atMs: 1000 } }, 1000), true);
  assert.equal(isMoving({ speed: { value: 0, atMs: 1000 } }, 1000), false);
  assert.equal(isMoving({ speed: { value: 0, atMs: 1000 } }, 7000), true);
  assert.equal(isMoving({}, 7000, true), true, 'connected but no speed yet: assume moving');
  assert.equal(isMoving({}, 7000, false), false, 'not connected: settings stay open');
});
