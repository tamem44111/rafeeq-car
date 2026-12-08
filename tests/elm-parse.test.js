import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanResponse } from '../js/elm-parse.js';

test('drops SEARCHING and the prompt', () => {
  assert.deepEqual(cleanResponse('SEARCHING...\r41 0D 3C\r\r>'), { ok: true, bytes: [0x41, 0x0D, 0x3C] });
});

test('hex without spaces', () => {
  assert.deepEqual(cleanResponse('410D3C\r\r>'), { ok: true, bytes: [0x41, 0x0D, 0x3C] });
});

test('drops an echoed command', () => {
  assert.deepEqual(cleanResponse('010D\r41 0D 3C\r\r>'), { ok: true, bytes: [0x41, 0x0D, 0x3C] });
  assert.deepEqual(cleanResponse('ATRV\r410D3C\r>'), { ok: true, bytes: [0x41, 0x0D, 0x3C] });
});

test('errorsAreTyped', () => {
  const cases = {
    'NO DATA\r\r>': 'NO_DATA',
    '?\r>': 'UNKNOWN_CMD',
    'UNABLE TO CONNECT\r>': 'NO_CONNECT',
    'CAN ERROR\r>': 'CAN_ERROR',
    'STOPPED\r>': 'STOPPED',
    'BUS INIT: ...ERROR\r>': 'BUS_ERROR',
    '>': 'EMPTY',
    'SEARCHING...\r\r>': 'EMPTY',
    'BUFFER FULL\r>': 'BAD_DATA',
    '41 0D 3\r>': 'BAD_DATA',
  };
  for (const [raw, error] of Object.entries(cases)) {
    assert.deepEqual(cleanResponse(raw), { ok: false, error }, JSON.stringify(raw));
  }
});

test('joins a multi-frame answer and cuts it to the byte count', () => {
  assert.deepEqual(cleanResponse('008\r0: 43 03 01 33 03 00\r1: 01 71 00 00 00 00 00\r\r>'),
    { ok: true, bytes: [0x43, 0x03, 0x01, 0x33, 0x03, 0x00, 0x01, 0x71] });
  assert.deepEqual(cleanResponse('008\r0:430301330300\r1:01710000000000\r\r>'),
    { ok: true, bytes: [0x43, 0x03, 0x01, 0x33, 0x03, 0x00, 0x01, 0x71] });
});
