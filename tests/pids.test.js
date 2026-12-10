import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodePid, supportedFromBitmap, atrvVolts } from '../js/pids.js';

test('decodePid', () => {
  assert.equal(decodePid(0x0C, [0x1A, 0xF8]), 1726);
  assert.equal(decodePid(0x0D, [0x3C]), 60);
  assert.equal(decodePid(0x05, [0x7B]), 83);
  assert.equal(decodePid(0x46, [0x50]), 40);
  assert.equal(decodePid(0x2F, [0x80]), 50.2);
  assert.equal(decodePid(0x42, [0x37, 0xA0]), 14.24);
  assert.equal(decodePid(0x5C, [0x82]), 90);
  assert.equal(decodePid(0xA6, [0x00, 0x42, 0xBC, 0xB0]), 437368);
  const spark = ['misfire', 'fuel', 'components', 'catalyst', 'evap', 'o2Sensor', 'o2Heater', 'egr'];
  assert.deepEqual(decodePid(0x01, [0x81, 0x07, 0xE5, 0x00]),
    { milOn: true, dtcCount: 1, monitors: { supported: spark, incomplete: [] } });
  assert.deepEqual(decodePid(0x01, [0x00, 0x07, 0xE5, 0x00]),
    { milOn: false, dtcCount: 0, monitors: { supported: spark, incomplete: [] } });
  assert.equal(decodePid(0x99, [0x01]), null);
});

test('decodePid returns null when the answer is too short', () => {
  assert.equal(decodePid(0x0C, [0x1A]), null);
  assert.equal(decodePid(0x0D, []), null);
  assert.equal(decodePid(0xA6, [0x00, 0x42, 0xBC]), null);
});

test('supportedFromBitmap', () => {
  assert.deepEqual(supportedFromBitmap(0x00, [0xBE, 0x3F, 0xA8, 0x13]),
    [0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x13, 0x15, 0x1C, 0x1F, 0x20]);
  assert.deepEqual(supportedFromBitmap(0x20, [0x80, 0x00, 0x00, 0x01]), [0x21, 0x40]);
});

test('atrvVolts', () => {
  assert.equal(atrvVolts('14.2V\r>'), 14.2);
  assert.equal(atrvVolts('12.6 V\r\r>'), 12.6);
  assert.equal(atrvVolts('?\r>'), null);
});

test('atrvVolts reads only a voltage line', () => {
  assert.equal(atrvVolts('12.4V\r\r>'), 12.4);
  assert.equal(atrvVolts('14.2V'), 14.2);
  assert.equal(atrvVolts('ELM327 v1.5\r\r>'), null);
  assert.equal(atrvVolts('41 0D 3C\r\r>'), null);
});

test('PID 01 self-tests: supported ones, and which are not done yet', () => {
  // C = catalyst, evap, O2 sensor, O2 heater; D = evap and O2 sensor not done
  assert.deepEqual(decodePid(0x01, [0x00, 0x07, 0x65, 0x24]).monitors,
    { supported: ['misfire', 'fuel', 'components', 'catalyst', 'evap', 'o2Sensor', 'o2Heater'], incomplete: ['evap', 'o2Sensor'] });
  // a "not done" bit for a test the car doesn't have is ignored
  assert.deepEqual(decodePid(0x01, [0x00, 0x01, 0x01, 0x80]).monitors, { supported: ['misfire', 'catalyst'], incomplete: [] });
  // the continuous tests can be "not done" too (bits 4-6 of B)
  assert.deepEqual(decodePid(0x01, [0x00, 0x13, 0x00, 0x00]).monitors, { supported: ['misfire', 'fuel'], incomplete: ['misfire'] });
  // a diesel (bit 3 of B) has other tests in C and D
  assert.deepEqual(decodePid(0x01, [0x00, 0x08, 0x81, 0x01]).monitors, { supported: ['nmhcCatalyst', 'egrVvt'], incomplete: ['nmhcCatalyst'] });
  // a short answer has no self-test part
  assert.deepEqual(decodePid(0x01, [0x80]), { milOn: true, dtcCount: 0, monitors: null });
});
