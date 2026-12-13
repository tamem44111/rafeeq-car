import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capLinks, parseCap, inRegion, buildFeed } from '../tools/ncm-feed.mjs';

// Shapes follow the National Center for Meteorology's public feed; the content is made up.
const rss = (links) => `<?xml version="1.0"?><rss><channel>${links.map((l) => `<item><title>x</title><link>${l}</link></item>`).join('')}</channel></rss>`;
const cap = ({ event = 'ضباب', headline = 'الإنذار أصفر, ضباب', severity = 'Moderate', polygon = '26.0,49.5 26.0,50.5 27.0,50.5 27.0,49.5 26.0,49.5',
  status = 'Actual', msgType = 'Alert', response = 'Prepare' } = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?><alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>abc</identifier>`
  + `<status>${status}</status><msgType>${msgType}</msgType><info><responseType>${response}</responseType><event>${event}</event>`
  + `<severity>${severity}</severity><onset>2026-12-13T04:00:00+03:00</onset><expires>2026-12-13T14:00:00+03:00</expires>`
  + `<headline>${headline}</headline><area><areaDesc>x</areaDesc><polygon>${polygon}</polygon></area></info></alert>`;
const ID = '645f1225-b203-49f6-9b61-5fc79b1c20cc';

test('only alert links on ncm.gov.sa are followed', () => {
  const links = capLinks(rss([
    `https://www.ncm.gov.sa/cap/ar/alerts/${ID}.xml`,
    'https://evil.example/cap/ar/alerts/x.xml',
    'https://www.ncm.gov.sa/../../etc/passwd',
    `http://www.ncm.gov.sa/cap/ar/alerts/${ID}.xml`,
  ]));
  assert.deepEqual(links, [ID]);
});

test('parseCap reads the event, level, times and polygon', () => {
  const a = parseCap(cap());
  assert.equal(a.event, 'ضباب');
  assert.equal(a.level, 1);
  assert.equal(a.onset, '2026-12-13T01:00:00.000Z');
  assert.equal(a.expires, '2026-12-13T11:00:00.000Z');
  assert.deepEqual(a.polygons[0][0], [26, 49.5]);
});

test('parseCap refuses a file with a DOCTYPE or ENTITY (no XML tricks)', () => {
  assert.equal(parseCap('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>' + cap({ event: '&e;' })), null);
});

test('parseCap decodes &amp; and drops markup', () => {
  assert.equal(parseCap(cap({ event: 'Dust &amp; wind' })).event, 'Dust & wind');
});

test('inRegion keeps warnings touching the Eastern Province or the road to Riyadh', () => {
  assert.equal(inRegion(parseCap(cap())), true); // Dammam
  assert.equal(inRegion(parseCap(cap({ polygon: '24.5,46.5 24.5,47 25,47 25,46.5' }))), true); // Riyadh
  assert.equal(inRegion(parseCap(cap({ polygon: '28.9,38.8 28.9,38.9 29,38.9 29,38.8' }))), false); // Tabuk
});

test('buildFeed keeps both languages and rounds the corners', () => {
  const ar = parseCap(cap({ polygon: '26.123456,49.5 26,50.5 27,50.5' }));
  const en = parseCap(cap({ event: 'Fog', headline: 'Yellow warning, Fog' }));
  const f = buildFeed([{ id: ID, ar, en }], new Date('2026-12-13T05:00:00Z'));
  assert.equal(f.at, '2026-12-13T05:00:00.000Z');
  assert.deepEqual(f.alerts[0].event, { ar: 'ضباب', en: 'Fog' });
  assert.deepEqual(f.alerts[0].polygons[0][0], [26.123, 49.5]);
  assert.match(f.licence, /CC BY 4\.0/);
});

test('only real alerts count: no tests, exercises, cancellations or all-clears', () => {
  assert.notEqual(parseCap(cap({ msgType: 'Update' })), null);
  assert.equal(parseCap(cap({ status: 'Test' })), null);
  assert.equal(parseCap(cap({ status: 'Exercise' })), null);
  assert.equal(parseCap(cap({ msgType: 'Cancel' })), null);
  assert.equal(parseCap(cap({ response: 'AllClear' })), null);
});
