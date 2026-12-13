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

import { rushVariant } from '../js/alerts.js';

test('rushVariant turns SPEEDING into SPEEDING_IFTAR only in the Iftar hour of Ramadan', () => {
  const maghrib = Date.parse('2027-02-10T17:40:00+03:00');
  const at = (min) => maghrib - min * 60000;
  assert.deepEqual(rushVariant({ id: 'SPEEDING' }, at(30), maghrib, true), { id: 'SPEEDING_IFTAR' });
  assert.deepEqual(rushVariant({ id: 'SPEEDING' }, at(30), maghrib, false), { id: 'SPEEDING' });
  assert.deepEqual(rushVariant({ id: 'SPEEDING' }, at(90), maghrib, true), { id: 'SPEEDING' });
  assert.deepEqual(rushVariant({ id: 'FUEL_LOW' }, at(30), maghrib, true), { id: 'FUEL_LOW' });
});

/** Coolant read every 10 s, as the poller does. */
const coolantSteps = (from, values) => values.map((v, i) => [from + i * 10000, { coolant: v }]);
const ids = (r) => r.flat();

test('HEAT_RISING: a fast climb near the limit warns once', () => {
  // 98 → 104 in 2 minutes, limit 110
  const r = run(coolantSteps(0, [98, 98, 99, 99, 100, 100, 101, 101, 102, 102, 103, 103, 104, 104]));
  assert.deepEqual(ids(r), ['HEAT_RISING']);
});

test('HEAT_RISING: the same climb far from the limit is quiet', () => {
  assert.deepEqual(ids(run(coolantSteps(0, [90, 91, 92, 93, 94, 95, 96, 96]))), []);
});

test('HEAT_RISING: a slow climb (1 °C a minute) is quiet', () => {
  const slow = Array.from({ length: 37 }, (_, i) => 100 + Math.floor(i / 6)); // 100 → 106 over 6 min
  assert.deepEqual(ids(run(coolantSteps(0, slow))), []);
});

test('HEAT_RISING: reaching the limit gives COOLANT_HIGH only, and no rising warning after it', () => {
  const r = run(coolantSteps(0, [101, 111, 109, 104, 108, 109]));
  assert.deepEqual(ids(r), ['COOLANT_HIGH']);
});

test('HEAT_RISING re-arms only after coolant falls 15 °C under the limit', () => {
  const climb = [97, 99, 101, 103];
  const r = run(coolantSteps(0, [...climb, 99, ...climb, 95, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, 94, ...climb]));
  assert.deepEqual(ids(r), ['HEAT_RISING', 'HEAT_RISING']);
});

test('HEAT_RISING ignores an old coolant reading', () => {
  let state = null;
  for (const [ms, v] of [[0, 97], [10000, 99], [20000, 101]]) {
    state = evaluate(state, { coolant: { value: v, atMs: ms } }, DEFAULT_SETTINGS, ms).state;
  }
  const late = evaluate(state, { coolant: { value: 104, atMs: 30000 } }, DEFAULT_SETTINGS, 60000);
  assert.deepEqual(late.fired, []);
});

test('HEAT_RISING: a restart after a short stop (heat soak) is quiet', () => {
  // 96 °C, engine off for 90 s at a petrol station, restart reads 103 °C: normal, not a climb
  const r = run([[0, { coolant: 95 }], [10000, { coolant: 96 }], [100000, { coolant: 103 }], [110000, { coolant: 103 }]]);
  assert.deepEqual(ids(r), []);
});

import { stoppedAtEnd } from '../js/alerts.js';

test('a car that goes silent at speed has not stopped; one silent while standing has', () => {
  const now = 100000;
  assert.equal(stoppedAtEnd('silent', { value: 100, atMs: now - 25000 }, now), false);
  assert.equal(stoppedAtEnd('silent', { value: 0, atMs: now - 25000 }, now), true, 'silence can take 25 s to notice');
  assert.equal(stoppedAtEnd('silent', undefined, now), true);
  assert.equal(stoppedAtEnd('drop', { value: 0, atMs: now - 3000 }, now), true);
  assert.equal(stoppedAtEnd('drop', { value: 0, atMs: now - 30000 }, now), false);
  assert.equal(stoppedAtEnd('drop', { value: 60, atMs: now - 1000 }, now), false);
  assert.equal(stoppedAtEnd('drop', undefined, now), false);
});

test('GEAR_HOT at 110 °C once, again only after it drops under 100 °C', () => {
  assert.deepEqual(run([[0, { gear: 105 }], [1, { gear: 110 }], [2, { gear: 112 }], [3, { gear: 101 }], [4, { gear: 111 }], [5, { gear: 99 }], [6, { gear: 110 }]]),
    [[], ['GEAR_HOT'], [], [], [], [], ['GEAR_HOT']]);
});

test('a posted road limit lowers the speed alert to limit + 5, never raises it past the setting', () => {
  assert.deepEqual(run([[0, { speed: 84, roadLimit: 80 }], [1, { speed: 86, roadLimit: 80 }], [2, { speed: 79, roadLimit: 80 }], [3, { speed: 86, roadLimit: 80 }]]),
    [[], ['SPEEDING'], [], ['SPEEDING']]);
  assert.deepEqual(run([[0, { speed: 125, roadLimit: 140 }]]), [['SPEEDING']], 'the 120 setting stays');
  assert.deepEqual(run([[0, { speed: 100 }]]), [[]], 'no road limit known: only the setting');
});

test('a road limit that comes and goes does not repeat the speed alert', () => {
  // 100 km/h on an 80 road; the map match drops out every other fix
  const steps = [];
  for (let i = 0; i < 10; i++) steps.push([i * 1000, i % 2 ? { speed: 100 } : { speed: 100, roadLimit: 80 }]);
  assert.deepEqual(run(steps).flat(), ['SPEEDING']);
});

test('after a minute the speed alert works on the new road as usual', () => {
  assert.deepEqual(run([[0, { speed: 90, roadLimit: 80 }], [61000, { speed: 110 }], [62000, { speed: 126 }]]),
    [['SPEEDING'], [], ['SPEEDING']]);
});
