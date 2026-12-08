import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLatLon, mapsLink } from '../js/places.js';

test('parseLatLon accepts plain coordinates and full Google Maps links', () => {
  const p = { lat: 26.2172, lon: 50.1971 };
  assert.deepEqual(parseLatLon('26.2172, 50.1971'), p);
  assert.deepEqual(parseLatLon('26.2172,50.1971'), p);
  assert.deepEqual(parseLatLon('https://www.google.com/maps?q=26.2,50.1'), { lat: 26.2, lon: 50.1 });
  assert.deepEqual(parseLatLon('https://www.google.com/maps/@26.2172,50.1971,15z'), p);
  assert.deepEqual(parseLatLon('https://www.google.com/maps/place/Some+Mosque/@26.2,50.1,17z/data=!3m1'), { lat: 26.2, lon: 50.1 });
  assert.deepEqual(parseLatLon('https://www.google.com/maps?q=26.2172%2C50.1971'), p);
});

test('parseLatLon rejects text, impossible numbers and short links', () => {
  assert.equal(parseLatLon('hello'), null);
  assert.equal(parseLatLon('95,50'), null);
  assert.equal(parseLatLon('26,190'), null);
  assert.equal(parseLatLon('https://maps.app.goo.gl/AbCdEf123'), null);
  assert.equal(parseLatLon(''), null);
});

test('mapsLink', () => {
  const p = { lat: 26.2172, lon: 50.1971 };
  assert.equal(mapsLink(p, 'google'), 'https://www.google.com/maps/dir/?api=1&destination=26.2172,50.1971');
  assert.equal(mapsLink(p, 'waze'), 'https://waze.com/ul?ll=26.2172,50.1971&navigate=yes');
});
