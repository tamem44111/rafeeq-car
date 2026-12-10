import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showDua } from '../js/dua.js';

const base = { live: true, tripMoved: false, dismissed: false, enabled: true };

test('the riding dua shows when the car is connected and has not moved yet', () => {
  assert.equal(showDua(base), true);
});

test('it goes once the car moves, when tapped away, when turned off, or with no car', () => {
  assert.equal(showDua({ ...base, tripMoved: true }), false);
  assert.equal(showDua({ ...base, dismissed: true }), false);
  assert.equal(showDua({ ...base, enabled: false }), false);
  assert.equal(showDua({ ...base, live: false }), false);
});
