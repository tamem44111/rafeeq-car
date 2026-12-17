import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEGMENTS, MAX_RPM, litCount, zoneOf, bars, sweepDelays } from '../js/tach.js';

test('28 bars of 250 rpm up to 7,000', () => {
  assert.equal(SEGMENTS, 28);
  assert.equal(MAX_RPM, 7000);
});

test('bars lit follow the revs, never past the ends', () => {
  assert.equal(litCount(0), 0);
  assert.equal(litCount(750), 3);      // idle
  assert.equal(litCount(3500), 14);    // half way
  assert.equal(litCount(7000), 28);
  assert.equal(litCount(9000), 28);
  assert.equal(litCount(-20), 0);
  assert.equal(litCount(NaN), 0);
  assert.equal(litCount(null), 0);
});

test('blue to 4,500, amber to 6,000, red from 6,000', () => {
  assert.equal(zoneOf(0), 'blue');
  assert.equal(zoneOf(17), 'blue');  // 4,250–4,500
  assert.equal(zoneOf(18), 'amber'); // 4,500–4,750
  assert.equal(zoneOf(23), 'amber'); // 5,750–6,000
  assert.equal(zoneOf(24), 'red');   // 6,000–6,250
  assert.equal(zoneOf(27), 'red');
});

test('the arc runs from lower left to lower right, the same on both sides', () => {
  const b = bars();
  assert.equal(b.length, SEGMENTS);
  const first = b[0], last = b[SEGMENTS - 1];
  assert.ok(first.x1 < 100 && last.x1 > 100, 'left to right');
  assert.ok(first.y1 > 100 && last.y1 > 100, 'both ends dip below the centre');
  assert.ok(Math.abs(first.x1 + last.x1 - 200) < 0.6, 'mirror image around the middle');
  assert.ok(Math.abs(first.y1 - last.y1) < 0.6);
  const top = b[SEGMENTS / 2];
  assert.ok(top.y1 < 20, 'the middle bar is at the top');
  for (const s of b) assert.ok(Math.hypot(s.x2 - 100, s.y2 - 100) > Math.hypot(s.x1 - 100, s.y1 - 100), 'bars point outwards');
});

test('a jump in revs sweeps the bars one after another, not all at once', () => {
  assert.deepEqual(sweepDelays(3, 6), new Map([[3, 0], [4, 25], [5, 50]]));      // rising: from the left
  assert.deepEqual(sweepDelays(6, 3), new Map([[5, 0], [4, 25], [3, 50]]));      // falling: from the right
  assert.deepEqual(sweepDelays(5, 5), new Map());
});
