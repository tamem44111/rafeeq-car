import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarize, odometerFile, daysUntil } from '../js/autocare.js';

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
