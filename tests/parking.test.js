import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spotFresh, walkLink, validSpot } from '../js/parking.js';

const DAY = 86400000;
const spot = { lat: 26.4207, lon: 50.0888, atMs: 1000 };

test('a parking spot is shown for 3 days', () => {
  assert.equal(spotFresh(spot, 1000 + 3 * DAY), true);
  assert.equal(spotFresh(spot, 1000 + 3 * DAY + 1), false);
  assert.equal(spotFresh(null, 1000), false);
});

test('validSpot drops bad stored data', () => {
  assert.deepEqual(validSpot(spot), spot);
  assert.equal(validSpot({ lat: 91, lon: 50, atMs: 1 }), null);
  assert.equal(validSpot({ lat: 26, lon: 'x', atMs: 1 }), null);
  assert.equal(validSpot({ lat: 26, lon: 50 }), null);
  assert.equal(validSpot('x'), null);
});

test('walkLink gives walking directions in Google Maps', () => {
  assert.equal(walkLink(spot), 'https://www.google.com/maps/dir/?api=1&destination=26.4207,50.0888&travelmode=walking');
});

import { showParked } from '../js/parking.js';

test('"where I parked" shows only while not connected and not driving', () => {
  const spot = { lat: 26.4, lon: 50.1, atMs: 0 };
  const now = 3600000;
  assert.equal(showParked({ live: false, spot, nowMs: now, lastSpeed: { value: 0, atMs: 0 } }), true);
  assert.equal(showParked({ live: false, spot, nowMs: now, lastSpeed: undefined }), true);
  assert.equal(showParked({ live: true, spot, nowMs: now, lastSpeed: undefined }), false);
  assert.equal(showParked({ live: false, spot, nowMs: now, lastSpeed: { value: 80, atMs: now - 2000 } }), false, 'plug dropped while driving');
  assert.equal(showParked({ live: false, spot: null, nowMs: now, lastSpeed: undefined }), false);
});
