// Copies the National Center for Meteorology's weather warnings (CC BY 4.0) that touch the
// Eastern Province or the road to Riyadh into one small JSON file, because the NCM feed can't be
// read by a web page. Run by .github/workflows/ncm-feed.yml every 30 minutes:
//   node tools/ncm-feed.mjs out/warnings.json
// The XML is read with plain patterns, never an XML parser, so nothing in it is ever expanded or
// fetched; only links to ncm.gov.sa/cap/<lang>/alerts/<id>.xml are followed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { levelOf } from '../js/warnings.js';

const RSS = 'https://www.ncm.gov.sa/ar/cap-alerts';
const CAP = (lang, id) => `https://www.ncm.gov.sa/cap/${lang}/alerts/${id}.xml`;
const LINK = /^https:\/\/www\.ncm\.gov\.sa\/cap\/ar\/alerts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.xml$/;
// The Eastern Province's towns and the road to Riyadh: [south, west, north, east]
const REGION = [22.5, 45.5, 28.6, 51.0];
const MAX_BYTES = 1024 * 1024;
const MAX_ITEMS = 80;
const MAX_POINTS = 400;

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')
  .trim();
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
};

/** The alert ids the RSS links to (only well-formed ncm.gov.sa alert links). */
export function capLinks(rssXml) {
  const ids = [];
  for (const m of String(rssXml).matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const link = tag(m[1], 'link');
    const ok = link.match(LINK);
    if (ok && !ids.includes(ok[1])) ids.push(ok[1]);
    if (ids.length >= MAX_ITEMS) break;
  }
  return ids;
}

function polygon(text) {
  let pts = text.trim().split(/\s+/).map((pair) => pair.split(',').map(Number));
  if (pts.some((p) => p.length !== 2 || !p.every(Number.isFinite))) return null;
  if (pts.length > MAX_POINTS) { const step = Math.ceil(pts.length / MAX_POINTS); pts = pts.filter((_, i) => i % step === 0); }
  return pts.length >= 3 ? pts : null;
}

/** One CAP 1.2 alert: {event, level, onset, expires, polygons} or null. */
export function parseCap(xml) {
  const s = String(xml);
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) return null;
  // only real alerts: no tests, exercises, cancellations or all-clears
  const msgType = tag(s, 'msgType');
  if (tag(s, 'status') !== 'Actual' || !(msgType === 'Alert' || msgType === 'Update')) return null;
  const info = (s.match(/<info>([\s\S]*?)<\/info>/) || [])[1];
  if (!info || tag(info, 'responseType') === 'AllClear') return null;
  const onset = Date.parse(tag(info, 'onset') || tag(info, 'effective'));
  const expires = Date.parse(tag(info, 'expires'));
  const polygons = [...info.matchAll(/<polygon>([^<]*)<\/polygon>/g)].map((m) => polygon(m[1])).filter(Boolean);
  const event = tag(info, 'event').slice(0, 60);
  if (!event || !Number.isFinite(onset) || !Number.isFinite(expires) || !polygons.length) return null;
  return {
    event, level: levelOf(tag(info, 'headline'), tag(info, 'severity')),
    onset: new Date(onset).toISOString(), expires: new Date(expires).toISOString(), polygons,
  };
}

/** True if any polygon's box overlaps the region box. */
export function inRegion(alert) {
  const [s, w, n, e] = REGION;
  return !!alert && alert.polygons.some((p) => {
    const lats = p.map((x) => x[0]), lons = p.map((x) => x[1]);
    return Math.min(...lats) <= n && Math.max(...lats) >= s && Math.min(...lons) <= e && Math.max(...lons) >= w;
  });
}

const r3 = (x) => Math.round(x * 1000) / 1000;

/** entries: [{id, ar, en}] where en may be null. */
export function buildFeed(entries, now) {
  return {
    at: now.toISOString(),
    source: 'National Center for Meteorology, Saudi Arabia (ncm.gov.sa)',
    licence: 'CC BY 4.0',
    alerts: entries.map(({ id, ar, en }) => ({
      id, event: { ar: ar.event, en: en ? en.event : null }, level: ar.level,
      onset: ar.onset, expires: ar.expires, polygons: ar.polygons.map((p) => p.map(([a, b]) => [r3(a), r3(b)])),
    })),
  };
}

async function get(url) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const body = await res.text();
  if (body.length > MAX_BYTES) throw new Error(`${url} too big`);
  return body;
}

async function main(out) {
  const ids = capLinks(await get(RSS));
  const entries = [];
  for (const id of ids) {
    const ar = parseCap(await get(CAP('ar', id)).catch(() => ''));
    if (!inRegion(ar)) continue;
    const en = parseCap(await get(CAP('en', id)).catch(() => ''));
    entries.push({ id, ar, en });
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(buildFeed(entries, new Date())));
  console.log(`${ids.length} warnings in the feed, ${entries.length} for the region`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv[2] || 'warnings.json').catch((e) => { console.error(e.message); process.exit(1); });
}
