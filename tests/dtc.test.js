import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeDtc, parseDtcBytes, explain } from '../js/dtc.js';

const table = JSON.parse(readFileSync(new URL('../data/dtc.json', import.meta.url), 'utf8'));

test('decodeDtc', () => {
  assert.equal(decodeDtc(0x01, 0x33), 'P0133');
  assert.equal(decodeDtc(0x52, 0x34), 'C1234');
  assert.equal(decodeDtc(0x91, 0x23), 'B1123');
  assert.equal(decodeDtc(0xD1, 0x00), 'U1100');
  assert.equal(decodeDtc(0x03, 0x00), 'P0300');
});

test('parseDtcBytes on CAN: count byte, no zero pairs, no duplicates', () => {
  assert.deepEqual(parseDtcBytes([0x43, 0x02, 0x01, 0x33, 0x03, 0x00], true), ['P0133', 'P0300']);
  assert.deepEqual(parseDtcBytes([0x43, 0x03, 0x01, 0x33, 0x03, 0x00, 0x01, 0x71], true), ['P0133', 'P0300', 'P0171']);
  assert.deepEqual(parseDtcBytes([0x47, 0x00], true), []);
});

test('parseDtcBytes on CAN with two computers answering', () => {
  assert.deepEqual(parseDtcBytes([0x43, 0x01, 0x01, 0x33, 0x43, 0x02, 0x03, 0x00, 0x01, 0x33], true), ['P0133', 'P0300']);
});

test('parseDtcBytes on older protocols: 3 pairs per line', () => {
  assert.deepEqual(parseDtcBytes([0x43, 0x01, 0x33, 0x00, 0x00, 0x00, 0x00], false), ['P0133']);
  assert.deepEqual(parseDtcBytes([0x43, 0x01, 0x33, 0x03, 0x00, 0x01, 0x71, 0x43, 0x01, 0x74, 0x00, 0x00, 0x00, 0x00], false),
    ['P0133', 'P0300', 'P0171', 'P0174']);
});

test('explain uses the table', () => {
  assert.equal(explain('P0300', 'ar', table).severity, 3);
  assert.match(explain('P0420', 'en', table).title, /catalyst/i);
  assert.ok(explain('P0420', 'ar', table).title.length > 0);
});

test('explain falls back to the code family', () => {
  const ford = explain('P1234', 'en', table);
  assert.match(ford.title, /manufacturer/i);
  assert.equal(ford.severity, 2);
  assert.match(explain('U0999', 'en', table).title, /communication/i);
  assert.match(explain('P0799', 'en', table).title, /transmission/i);
  assert.ok(explain('B1234', 'ar', table).advice.length > 0);
});

test('every table entry is complete', () => {
  const codes = Object.keys(table);
  assert.ok(codes.length >= 150, `only ${codes.length} codes`);
  for (const code of codes) {
    const e = table[code];
    assert.match(code, /^[PCBU][0-3][0-9A-F]{3}$/, code);
    for (const lang of ['ar', 'en']) {
      assert.ok(e[lang] && e[lang].title && e[lang].advice, `${code} ${lang}`);
    }
    assert.ok([1, 2, 3].includes(e.sev), `${code} sev`);
    assert.ok(!/^[A-Za-z]/.test(e.ar.title) && !/^[A-Za-z]/.test(e.ar.advice), `${code}: Arabic text starts with a Latin letter`);
  }
});

test('parseDtcBytes ignores an answer that is not mode 03 or 07', () => {
  assert.deepEqual(parseDtcBytes([0x41, 0x01, 0x81, 0x07, 0xE5, 0x00], true), []);
});
