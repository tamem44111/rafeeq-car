import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insidePolygon, validFeed, activeAt, levelOf, FEED_URL } from '../js/warnings.js';
import { whenText } from '../js/warnings.js';

const SQUARE = [[26, 49.5], [26, 50.5], [27, 50.5], [27, 49.5]]; // around Dammam
const NOW = Date.parse('2026-12-13T06:00:00Z');
const feed = (alerts, at = '2026-12-13T05:40:00Z') => ({ at, source: 'NCM', alerts });
const fog = { id: 'a1', event: { ar: 'ضباب', en: 'Fog' }, level: 1, onset: '2026-12-13T03:00:00Z', expires: '2026-12-13T09:00:00Z', polygons: [SQUARE] };

test('a point inside the polygon is covered, one outside is not', () => {
  assert.equal(insidePolygon(26.42, 50.09, SQUARE), true);
  assert.equal(insidePolygon(24.7, 46.7, SQUARE), false);
});

test('a broken polygon covers nothing', () => {
  assert.equal(insidePolygon(26.4, 50.1, [[26, 49]]), false);
  assert.equal(insidePolygon(26.4, 50.1, null), false);
});

test('the feed is read from GitHub, never with a location in the address', () => {
  assert.equal(FEED_URL, 'https://raw.githubusercontent.com/tamem44111/rafeeq-car/feed/warnings.json');
});

test('validFeed keeps good alerts and drops broken ones', () => {
  const f = validFeed(feed([fog, { id: 'x', event: 'no', level: 9 }, null]), NOW);
  assert.equal(f.alerts.length, 1);
  assert.equal(f.alerts[0].event.en, 'Fog');
  assert.equal(f.alerts[0].expiresMs, Date.parse(fog.expires));
});

test('a feed older than 3 hours is not used (the copying job may have stopped)', () => {
  assert.equal(validFeed(feed([fog], '2026-12-13T02:30:00Z'), NOW), null);
});

test('junk is not a feed', () => {
  for (const junk of [null, 'x', [], { alerts: 'no' }, { at: 'bad', alerts: [] }]) assert.equal(validFeed(junk, NOW), null);
});

test('long text is cut and odd numbers are refused', () => {
  const long = { ...fog, event: { ar: 'ض'.repeat(500), en: 'F'.repeat(500) } };
  assert.ok(validFeed(feed([long]), NOW).alerts[0].event.en.length <= 60);
  const nan = { ...fog, polygons: [[[26, 'x'], [26, 50], [27, 50]]] };
  assert.equal(validFeed(feed([nan]), NOW).alerts.length, 0);
});

test('activeAt: covering the point, not yet over, starting within 12 hours, most serious first', () => {
  const red = { ...fog, id: 'a2', event: { ar: 'أتربة', en: 'Dust' }, level: 3 };
  const over = { ...fog, id: 'a3', expires: '2026-12-13T05:00:00Z' };
  const later = { ...fog, id: 'a4', onset: '2026-12-14T03:00:00Z', expires: '2026-12-14T09:00:00Z' };
  const away = { ...fog, id: 'a5', polygons: [[[20, 40], [20, 41], [21, 41]]] };
  const f = validFeed(feed([fog, red, over, later, away]), NOW);
  assert.deepEqual(activeAt(f, 26.42, 50.09, NOW).map((a) => a.id), ['a2', 'a1']);
});

test('levelOf reads the colour in Arabic or English, else the severity', () => {
  assert.equal(levelOf('الإنذار أصفر, أمطار خفيفة', 'Moderate'), 1);
  assert.equal(levelOf('الإنذار برتقالي, أتربة مثارة', 'Severe'), 2);
  assert.equal(levelOf('Red warning, heavy rain', 'Severe'), 3);
  assert.equal(levelOf('', 'Extreme'), 3);
  assert.equal(levelOf('', 'Severe'), 2);
  assert.equal(levelOf('', ''), 1);
});

test('warning times say the day when it is not today, with AM/PM', () => {
  const now = Date.parse('2026-12-13T09:00:00+03:00'); // a Sunday
  assert.equal(whenText(Date.parse('2026-12-13T15:00:00+03:00'), now, 'en'), '3:00 PM');
  assert.equal(whenText(Date.parse('2026-12-13T15:00:00+03:00'), now, 'ar'), '3:00 م');
  assert.equal(whenText(Date.parse('2026-12-14T03:30:00+03:00'), now, 'en'), 'tomorrow 3:30 AM');
  assert.equal(whenText(Date.parse('2026-12-14T03:30:00+03:00'), now, 'ar'), 'غدًا 3:30 ص');
  assert.equal(whenText(Date.parse('2026-12-15T12:00:00+03:00'), now, 'en'), 'Tuesday 12:00 PM');
  assert.equal(whenText(Date.parse('2026-12-15T00:10:00+03:00'), now, 'ar'), 'الثلاثاء 12:10 ص');
});
