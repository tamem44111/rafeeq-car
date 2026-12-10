import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeHistory, validHistory, shareText, MAX_CODES } from '../js/history.js';

test('a code seen twice on one day counts one day', () => {
  let h = mergeHistory([], ['P0420'], '2026-12-01');
  h = mergeHistory(h, ['P0420'], '2026-12-01');
  assert.deepEqual(h, [{ code: 'P0420', first: '2026-12-01', last: '2026-12-01', days: 1 }]);
});

test('a later day adds a day and moves "last"; newest first', () => {
  let h = mergeHistory([], ['P0420', 'P0171'], '2026-12-01');
  h = mergeHistory(h, ['P0171'], '2026-12-05');
  assert.deepEqual(h, [
    { code: 'P0171', first: '2026-12-01', last: '2026-12-05', days: 2 },
    { code: 'P0420', first: '2026-12-01', last: '2026-12-01', days: 1 },
  ]);
});

test('no codes changes nothing; the input list is not changed', () => {
  const h = mergeHistory([], ['P0420'], '2026-12-01');
  const copy = JSON.parse(JSON.stringify(h));
  assert.deepEqual(mergeHistory(h, [], '2026-12-09'), copy);
  mergeHistory(h, ['P0420'], '2026-12-09');
  assert.deepEqual(h, copy);
});

test(`at most ${MAX_CODES} codes: the one seen longest ago goes`, () => {
  let h = [];
  const day = (i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10); // a different day each
  for (let i = 0; i < MAX_CODES; i++) h = mergeHistory(h, [`P0${String(100 + i)}`], day(i));
  h = mergeHistory(h, ['P0999'], '2026-12-10');
  assert.equal(h.length, MAX_CODES);
  assert.equal(h[0].code, 'P0999');
  assert.ok(!h.some((e) => e.code === 'P0100')); // seen on 1 Oct, the oldest
});

test('validHistory drops anything that is not a well-formed entry', () => {
  assert.deepEqual(validHistory(null), []);
  assert.deepEqual(validHistory('x'), []);
  assert.deepEqual(validHistory([{ code: 'P0420', first: '2026-12-01', last: '2026-12-02', days: 2 }, { code: 'bad' }, 7, null,
    { code: 'P0300', first: 'x', last: '2026-12-02', days: 1 }]),
  [{ code: 'P0420', first: '2026-12-01', last: '2026-12-02', days: 2 }]);
});

const TABLE = { P0420: { sev: 2, en: { title: 'Catalyst below threshold', advice: 'a' }, ar: { title: 'كفاءة الدبة أقل من المطلوب', advice: 'b' } } };
const history = [
  { code: 'P0420', first: '2026-12-01', last: '2026-12-10', days: 3 },
  { code: 'P0171', first: '2026-11-20', last: '2026-11-22', days: 2 },
];
const current = { stored: [], pending: ['P0420'], milOn: false, monitors: { supported: ['misfire', 'catalyst', 'evap'], incomplete: ['evap'] } };

test('shareText lists the codes now, the ones that went, and the self-tests', () => {
  const s = shareText(current, history, 'en', TABLE, '2026-12-10');
  assert.match(s, /P0420/);
  assert.match(s, /Catalyst below threshold/);
  assert.match(s, /P0171/);
  assert.match(s, /2 of 3/);
  assert.match(s, /EVAP/i);
  assert.ok(!/\b\d{5,}\b/.test(s), 'no long numbers (odometer, VIN digits)');
});

test('shareText in Arabic: no line starts with a Latin letter', () => {
  const s = shareText(current, history, 'ar', TABLE, '2026-12-10');
  assert.match(s, /كفاءة الدبة/);
  for (const line of s.split('\n')) assert.ok(!/^[\s•·-]*[A-Za-z]/.test(line), line);
});

test('shareText works with no connection (no current answer)', () => {
  const s = shareText(null, history, 'en', TABLE, '2026-12-10');
  assert.match(s, /P0420/);
  assert.match(s, /P0171/);
});
