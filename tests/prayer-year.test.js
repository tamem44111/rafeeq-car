// Every day of 2027 against Aladhan's Umm al-Qura times for Dammam (tests/fixtures/dammam-2027.txt): never more than 1 minute off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeDay } from '../js/prayer.js';

// One known exception: on 9 March 2027 (1 Shawwal 1448 in the official Umm al-Qura calendar, and in Aladhan's own
// date line) Aladhan still adds Ramadan's extra 30 minutes to Isha. Ramadan is over that evening: the app's 19:15 is right.
const REFERENCE_WRONG = ['2027-03-09 isha expected 19:45 was 19:15'];
const DAMMAM = { lat: 26.4207, lon: 50.0888 };
const mins = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

test('every day of 2027 within 1 minute of Umm al-Qura', () => {
  const lines = readFileSync(new URL('./fixtures/dammam-2027.txt', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  assert.equal(lines.length, 365);
  const off = [];
  for (const line of lines) {
    const [date, ...ref] = line.trim().split(/\s+/);
    const d = computeDay(date, DAMMAM, 0);
    ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach((k, i) => {
      if (Math.abs(mins(d[k]) - mins(ref[i])) > 1) off.push(`${date} ${k} expected ${ref[i]} was ${d[k]}`);
    });
  }
  assert.deepEqual(off, REFERENCE_WRONG);
});
