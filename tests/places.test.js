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

import { nearbyLink, nearbyKinds } from '../js/places.js';

test('nearbyKinds: petrol only while fuel is under the low-fuel setting', () => {
  assert.deepEqual(nearbyKinds({ fuel: 14, fuelMin: 15, minsToNext: 120, minsSincePrev: 120 }), ['petrol']);
  assert.deepEqual(nearbyKinds({ fuel: 15, fuelMin: 15, minsToNext: 120, minsSincePrev: 120 }), []);
  assert.deepEqual(nearbyKinds({ fuel: null, fuelMin: 15, minsToNext: 120, minsSincePrev: 120 }), []);
});

test('nearbyKinds: mosque from 15 min before a prayer to 20 min after', () => {
  const k = (minsToNext, minsSincePrev) => nearbyKinds({ fuel: null, fuelMin: 15, minsToNext, minsSincePrev });
  assert.deepEqual(k(15, 200), ['mosque']);
  assert.deepEqual(k(16, 200), []);
  assert.deepEqual(k(200, 20), ['mosque']);
  assert.deepEqual(k(200, 21), []);
  assert.deepEqual(k(200, null), []); // before Fajr: nothing called yet today
  assert.deepEqual(nearbyKinds({ fuel: 5, fuelMin: 15, minsToNext: 3, minsSincePrev: null }), ['petrol', 'mosque']);
});

test('nearbyLink searches near the phone in Google Maps or Waze', () => {
  assert.equal(nearbyLink('petrol', 'google', 'en'), 'https://www.google.com/maps/search/?api=1&query=gas%20station');
  assert.equal(nearbyLink('mosque', 'google', 'ar'), `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('مسجد')}`);
  assert.equal(nearbyLink('petrol', 'waze', 'ar'), `https://waze.com/ul?q=${encodeURIComponent('محطة بنزين')}&navigate=yes`);
});

test('the petrol button does not flicker around the limit', () => {
  const k = (fuel, petrolBefore) => nearbyKinds({ fuel, fuelMin: 15, fuelRearm: 20, petrolBefore, minsToNext: 120, minsSincePrev: 120 });
  assert.deepEqual(k(14.9, false), ['petrol']);
  assert.deepEqual(k(15.3, true), ['petrol'], 'stays until the tank is above the re-arm level');
  assert.deepEqual(k(20, true), ['petrol']);
  assert.deepEqual(k(20.4, true), []);
  assert.deepEqual(k(15.3, false), []);
});
