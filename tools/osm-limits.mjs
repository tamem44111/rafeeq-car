// Makes data/limits.json: posted speed limits of the main roads in the Eastern Province and on
// the road to Riyadh, from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0). Run by hand
// when the map should be refreshed:  node tools/osm-limits.mjs
// Only ways with a plain km/h maxspeed are kept, simplified to about 5 m and rounded to ~1 m.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
// [south, west, north, east]: motorways and trunks toward Riyadh; primaries in the Dammam area.
const REGION = '24.4,46.4,26.7,50.3';
const DAMMAM = '26.1,49.8,26.6,50.3';
const QUERY = `[out:json][timeout:180];(
way["highway"~"^(motorway|trunk|motorway_link|trunk_link)$"]["maxspeed"](${REGION});
way["highway"~"^(primary|primary_link|secondary)$"]["maxspeed"](${DAMMAM});
);out geom;`;
const M_PER_DEG = 111320;

/** km/h from a plain maxspeed tag ("120"), or null. Saudi signs are km/h in steps of 5. */
export function parseMaxspeed(tag) {
  const m = String(tag ?? '').trim().match(/^\d{2,3}$/);
  const kmh = m ? Number(m[0]) : NaN;
  return kmh >= 20 && kmh <= 140 && kmh % 5 === 0 ? kmh : null;
}

function offM(p, a, b) {
  const kx = M_PER_DEG * Math.cos((p[0] * Math.PI) / 180);
  const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * M_PER_DEG, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * M_PER_DEG;
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Douglas-Peucker: drops points within toleranceM of the line between the kept ones. */
export function simplify(points, toleranceM) {
  if (points.length <= 2) return points.slice();
  let worst = 0, at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = offM(points[i], points[0], points[points.length - 1]);
    if (d > worst) { worst = d; at = i; }
  }
  if (worst <= toleranceM) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, at + 1), toleranceM).slice(0, -1), ...simplify(points.slice(at), toleranceM)];
}

const r5 = (x) => Math.round(x * 1e5) / 1e5;

/** Overpass elements → {licence, ways: [{s: km/h, o: 1 one-way | 0, p: [[lat, lon], ...]}]} */
export function buildLimits(elements) {
  const ways = [];
  for (const e of elements) {
    if (e.type !== 'way' || !e.tags || !Array.isArray(e.geometry) || e.geometry.length < 2) continue;
    const s = parseMaxspeed(e.tags.maxspeed);
    if (s === null) continue;
    const ow = e.tags.oneway;
    const implied = e.tags.highway === 'motorway' || e.tags.junction === 'roundabout';
    const o = ow === 'yes' || ow === '1' || ow === 'true' || ow === '-1' || (implied && ow !== 'no') ? 1 : 0;
    let p = e.geometry.map((g) => [g.lat, g.lon]);
    if (ow === '-1') p.reverse();
    p = simplify(p, 5).map(([a, b]) => [r5(a), r5(b)]);
    ways.push({ s, o, p });
  }
  return {
    licence: 'Speed limits © OpenStreetMap contributors, ODbL 1.0 (openstreetmap.org/copyright)',
    ways,
  };
}

async function main(out) {
  const res = await fetch(OVERPASS, {
    method: 'POST', body: new URLSearchParams({ data: QUERY }),
    headers: { 'User-Agent': 'rafeeq-car limits builder' }, signal: AbortSignal.timeout(240000),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const data = buildLimits((await res.json()).elements || []);
  writeFileSync(out, JSON.stringify(data));
  console.log(`${data.ways.length} ways, ${data.ways.reduce((n, w) => n + w.p.length, 0)} points`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(fileURLToPath(new URL('../data/limits.json', import.meta.url))).catch((e) => { console.error(e.message); process.exit(1); });
}
