import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, matchLimit, bearing, validLimits, heldLimit } from '../js/limits.js';
import { parseMaxspeed, simplify, buildLimits } from '../tools/osm-limits.mjs';

// Made up: an east-west highway (120, both ways), a service road (80) 22 m north of it,
// and a one-way ramp (60) running north from beside them.
const DATA = {
  licence: 'ODbL 1.0', ways: [
    { s: 120, o: 0, p: [[26.40000, 50.00000], [26.40000, 50.01000], [26.40000, 50.02000]] },
    { s: 80, o: 0, p: [[26.40020, 50.00600], [26.40020, 50.01500]] },
    { s: 60, o: 1, p: [[26.40018, 50.00500], [26.40100, 50.00500]] },
  ],
};
const index = buildIndex(validLimits(DATA));

test('on the highway going east or west: 120', () => {
  assert.equal(matchLimit(index, 26.40005, 50.00800, 90), 120);
  assert.equal(matchLimit(index, 26.39995, 50.00800, 270), 120);
});

test('a road heading the other way, too far away, or no heading: no limit', () => {
  assert.equal(matchLimit(index, 26.40005, 50.00800, 0), null, 'going north across it');
  assert.equal(matchLimit(index, 26.40060, 50.00800, 90), null, 'about 67 m away');
  assert.equal(matchLimit(index, 26.40005, 50.00800, null), null);
});

test('a one-way road counts only in its own direction', () => {
  assert.equal(matchLimit(index, 26.40050, 50.00502, 0), 60);
  assert.equal(matchLimit(index, 26.40050, 50.00502, 180), null);
});

test('the nearest matching road wins', () => {
  assert.equal(matchLimit(index, 26.40008, 50.00800, 90), 120);
  assert.equal(matchLimit(index, 26.40012, 50.00800, 90), 80);
});

test('bearing: north 0, east 90', () => {
  assert.equal(Math.round(bearing(26, 50, 26.01, 50)), 0);
  assert.equal(Math.round(bearing(26, 50, 26, 50.01)), 90);
});

test('the shipped file is checked: odd ways are dropped', () => {
  const v = validLimits({ ways: [{ s: 120, o: 0, p: [[26, 50]] }, { s: 'x', o: 0, p: [[26, 50], [26, 51]] },
    { s: 90, o: 2, p: [[26, 50], [26, 50.1]] }, { s: 70, o: 0, p: [[26, 'x'], [26, 50.1]] }, { s: 80, o: 0, p: [[26, 50], [26, 50.1]] }] });
  assert.deepEqual(v.ways, [{ s: 80, o: 0, p: [[26, 50], [26, 50.1]] }]);
  assert.deepEqual(validLimits(null).ways, []);
});

test('maxspeed: plain km/h in steps of 5 (as Saudi signs are), anything else is skipped', () => {
  assert.equal(parseMaxspeed('120'), 120);
  assert.equal(parseMaxspeed(' 80 '), 80);
  assert.equal(parseMaxspeed('55'), 55);
  for (const odd of ['SA:urban', 'none', '120;100', 'signals', '', undefined, '3', '250', '60 mph', '36', '84', '129']) {
    assert.equal(parseMaxspeed(odd), null, String(odd));
  }
});

test('simplify drops points on a straight line, keeps corners', () => {
  const line = [[26, 50], [26, 50.001], [26, 50.002], [26.001, 50.002]];
  assert.deepEqual(simplify(line, 5), [[26, 50], [26, 50.002], [26.001, 50.002]]);
});

test('buildLimits keeps ways with a usable limit, rounds to 5 decimals, credits OpenStreetMap', () => {
  const out = buildLimits([
    { type: 'way', tags: { highway: 'motorway', maxspeed: '140', oneway: 'yes' }, geometry: [{ lat: 26.1234567, lon: 50.1 }, { lat: 26.2, lon: 50.2 }] },
    { type: 'way', tags: { highway: 'trunk', maxspeed: 'SA:rural' }, geometry: [{ lat: 26, lon: 50 }, { lat: 26.1, lon: 50 }] },
    { type: 'way', tags: { highway: 'primary', maxspeed: '80', oneway: '-1' }, geometry: [{ lat: 26, lon: 50 }, { lat: 26.1, lon: 50 }] },
  ]);
  assert.deepEqual(out.ways, [
    { s: 140, o: 1, p: [[26.12346, 50.1], [26.2, 50.2]] },
    { s: 80, o: 1, p: [[26.1, 50], [26, 50]] },
  ]);
  assert.match(out.licence, /OpenStreetMap contributors.*ODbL/);
});

test('a missed match keeps the last limit for 10 s, then lets it go', () => {
  const last = { value: 80, atMs: 1000 };
  assert.deepEqual(heldLimit(last, 120, 2000), { value: 120, atMs: 2000 }); // a new match wins at once
  assert.equal(heldLimit(last, null, 9000), last);                           // GPS drift: keep 80
  assert.equal(heldLimit(last, null, 11001), null);                          // really left the road
  assert.equal(heldLimit(null, null, 5000), null);
});
