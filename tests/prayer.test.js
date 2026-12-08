import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeDay, hijri, nextPrayer } from '../js/prayer.js';

const ref = JSON.parse(readFileSync(new URL('./fixtures/prayer-reference.json', import.meta.url), 'utf8'));
const mins = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

for (const [date, expected] of Object.entries(ref.days)) {
  test(`Dammam ${date} within 1 minute of Umm al-Qura`, () => {
    const got = computeDay(date, ref.city, 0);
    for (const [name, at] of Object.entries(expected)) {
      assert.ok(Math.abs(mins(got[name]) - mins(at)) <= 1, `${name}: expected ${at}, got ${got[name]}`);
    }
  });
}

test('Isha is 120 min after Maghrib in Ramadan, 90 otherwise', () => {
  const gap = (date) => { const d = computeDay(date, ref.city, 0); return mins(d.isha) - mins(d.maghrib); };
  assert.equal(gap('2027-02-08'), 120);
  assert.equal(gap('2027-03-09'), 90);
});

test('hijri (Umm al-Qura) with the adjustment', () => {
  assert.deepEqual(hijri('2026-12-21', 0), { year: 1448, month: 7, day: 12 });
  assert.equal(hijri('2027-02-07', 0).month, 8);
  assert.equal(hijri('2027-02-07', 1).month, 9);
});

test('nextPrayer: after Isha comes tomorrow\'s Fajr; sunrise is never next', () => {
  const today = computeDay('2026-12-21', ref.city, 0);
  const tomorrow = computeDay('2026-12-22', ref.city, 0);
  const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+03:00`);
  const late = nextPrayer(at('2026-12-21', '18:30'), today, tomorrow);
  assert.equal(late.name, 'fajr');
  assert.equal(late.atMs, at('2026-12-22', tomorrow.fajr));
  assert.equal(nextPrayer(at('2026-12-21', '05:30'), today, tomorrow).name, 'dhuhr');
  assert.equal(nextPrayer(at('2026-12-21', '14:00'), today, tomorrow).name, 'asr');
});
