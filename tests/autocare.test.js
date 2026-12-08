import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarize, odometerFile, daysUntil, isOlder, rankUpcoming, validSummary } from '../js/autocare.js';

const sample = () => JSON.parse(readFileSync(new URL('./fixtures/autocare-sample.json', import.meta.url), 'utf8'));

test('summarize: mileage, label, file date', () => {
  const s = summarize(sample(), '2026-12-21');
  assert.equal(s.carId, 'c1');
  assert.equal(s.label, 'Ford Taurus 2013');
  assert.equal(s.mileage, 100000);
  assert.equal(s.mileageDate, '2026-12-01');
  assert.equal(s.fileDate, '2026-12-20');
  assert.equal('plate' in s, false);
});

test('summarize: top 3, completed and other cars left out, soonest first', () => {
  const s = summarize(sample(), '2026-12-21');
  assert.equal(s.upcoming.length, 3);
  assert.deepEqual(s.upcoming.map((u) => u.type), ['Air Filter', 'Oil Change', 'Registration Renewal']);
  assert.deepEqual(s.upcoming[0], { type: 'Air Filter', dueMileage: 100500, dueDate: null, kmLeft: 500, daysLeft: null });
  assert.deepEqual(s.upcoming[1], { type: 'Oil Change', dueMileage: 101000, dueDate: '2027-01-10', kmLeft: 1000, daysLeft: 20 });
});

test('summarize: completed as a JSON true is left out too', () => {
  const b = sample();
  b.reminders.forEach((r) => { if (r.id === 'r3') r.completed = true; });
  const s = summarize(b, '2026-12-21');
  assert.equal(s.upcoming.some((u) => u.type === 'Air Filter'), false);
});

test('summarize: a reminder with no date and no km goes last', () => {
  const b = sample();
  b.reminders = b.reminders.filter((r) => r.id === 'r6' || r.id === 'r4');
  assert.deepEqual(summarize(b, '2026-12-21').upcoming.map((u) => u.type), ['Registration Renewal', 'Inspection']);
});

test('summarize: a newer odometer reading beats the car record', () => {
  const b = sample();
  b.odometerLogs.push({ id: 'x', carId: 'c1', km: 101200, date: '2026-12-15' });
  const s = summarize(b, '2026-12-21');
  assert.equal(s.mileage, 101200);
  assert.equal(s.mileageDate, '2026-12-15');
  assert.equal(s.upcoming[0].type, 'Air Filter');
  assert.equal(s.upcoming[0].kmLeft, -700);
});

test('rejectsNonAutocare', () => {
  assert.throws(() => summarize({}, '2026-12-21'), /NOT_AUTOCARE/);
  assert.throws(() => summarize({ cars: [], services: [], reminders: [] }, '2026-12-21'), /NOT_AUTOCARE/);
  assert.throws(() => summarize(null, '2026-12-21'), /NOT_AUTOCARE/);
  assert.throws(() => summarize({ cars: [null], services: [], reminders: [] }, '2026-12-21'), /NOT_AUTOCARE/);
});

test('odometerFile: a merge-only AutoCare file with km as a whole number', () => {
  assert.deepEqual(odometerFile('c1', 437368.4, '2026-12-21', 1782000000000), {
    formatVersion: 2,
    exportedAt: new Date(1782000000000).toISOString(),
    cars: [], services: [], reminders: [],
    odometerLogs: [{ id: '1782000000000rafq', carId: 'c1', km: 437368, date: '2026-12-21' }],
  });
});

test('daysUntil: whole days between two dates, negative when past', () => {
  assert.equal(daysUntil('2026-12-21', '2027-01-10'), 20);
  assert.equal(daysUntil('2026-12-21', '2026-12-21'), 0);
  assert.equal(daysUntil('2026-12-21', '2026-12-18'), -3);
  assert.equal(daysUntil('2026-12-21', null), null);
});

test('isOlder: an older AutoCare file does not replace a newer one', () => {
  assert.equal(isOlder({ fileDate: '2026-11-01' }, { fileDate: '2026-12-20' }), true);
  assert.equal(isOlder({ fileDate: '2026-12-21' }, { fileDate: '2026-12-20' }), false);
  assert.equal(isOlder({ fileDate: '2026-11-01' }, null), false);
  assert.equal(isOlder({ fileDate: null }, { fileDate: '2026-12-20' }), false);
});

test('summarize reads numbers and dates the way AutoCare means them', () => {
  const b = sample();
  b.exportedAt = '2026-12-19T22:30:00.000Z'; // 01:30 on the 20th in Riyadh
  b.cars[0].mileage = '100000.5';
  b.reminders = [{ carId: 'c1', type: 'Battery', dueDate: '2027-01-10', dueMileage: '0', completed: false, id: 'z' }];
  const s = summarize(b, '2026-12-21');
  assert.equal(s.fileDate, '2026-12-20');
  assert.equal(s.mileage, 100001);
  assert.deepEqual(s.upcoming[0], { type: 'Battery', dueMileage: null, dueDate: '2027-01-10', kmLeft: null, daysLeft: 20 });
});

test('rankUpcoming puts the soonest first as days pass', () => {
  const items = [{ type: 'A', kmLeft: 3000, daysLeft: null }, { type: 'B', kmLeft: null, daysLeft: 30 }];
  assert.deepEqual(rankUpcoming(items).map((u) => u.type), ['B', 'A']);
});

test('validSummary keeps a good summary and drops anything else', () => {
  const good = summarize(sample(), '2026-12-21');
  assert.deepEqual(validSummary(JSON.parse(JSON.stringify(good))), good);
  assert.equal(validSummary(null), null);
  assert.equal(validSummary('x'), null);
  assert.equal(validSummary({ ...good, upcoming: 'x' }), null);
  assert.equal(validSummary({ ...good, mileage: '1e9' }), null);
  assert.equal(validSummary({ ...good, upcoming: [{ type: 5 }] }), null);
  assert.equal(validSummary({ ...good, fileDate: '<img>' }), null);
});
