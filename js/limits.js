// Posted speed limits on the region's main roads, from OpenStreetMap (© OpenStreetMap
// contributors, ODbL 1.0), shipped with the app as data/limits.json (made by tools/osm-limits.mjs).
// The match runs on the phone only: the nearest road within 30 m that goes the car's way.

const MATCH_M = 30;
const HEADING_DEG = 40;
const CELL = 0.01;          // index grid, about 1 km
const PAD = 0.0004;         // a road is filed in every cell within about 40 m of it
const M_PER_DEG = 111320;
const MAX_WAYS = 50000;
const MAX_POINTS = 5000;

const rad = (d) => (d * Math.PI) / 180;
const finite = (n) => typeof n === 'number' && Number.isFinite(n);

/** Initial compass bearing from the first point to the second, 0–360°. */
export function bearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The shipped file, checked way by way. */
export function validLimits(raw) {
  const ways = raw && Array.isArray(raw.ways) ? raw.ways.slice(0, MAX_WAYS) : [];
  return {
    ways: ways.filter((w) => w && Number.isInteger(w.s) && w.s >= 5 && w.s <= 160 && (w.o === 0 || w.o === 1)
      && Array.isArray(w.p) && w.p.length >= 2 && w.p.length <= MAX_POINTS
      && w.p.every((q) => Array.isArray(q) && q.length === 2 && finite(q[0]) && finite(q[1]) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180))
      .map((w) => ({ s: w.s, o: w.o, p: w.p })),
  };
}

const cellKey = (i, j) => `${i},${j}`;

/** Road segments filed in a grid of about 1 km cells. */
export function buildIndex(data) {
  const segs = [];
  const grid = new Map();
  for (const w of data.ways) {
    for (let k = 0; k + 1 < w.p.length; k++) {
      const [a, b] = [w.p[k], w.p[k + 1]];
      const id = segs.push({ a, b, s: w.s, o: w.o, dir: bearing(a[0], a[1], b[0], b[1]) }) - 1;
      const i0 = Math.floor((Math.min(a[0], b[0]) - PAD) / CELL), i1 = Math.floor((Math.max(a[0], b[0]) + PAD) / CELL);
      const j0 = Math.floor((Math.min(a[1], b[1]) - PAD) / CELL), j1 = Math.floor((Math.max(a[1], b[1]) + PAD) / CELL);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue; // a broken segment tens of km long is skipped
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const key = cellKey(i, j);
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(id);
        }
      }
    }
  }
  return { segs, grid };
}

/** Metres from the point to the segment, on a flat local map (fine at these distances). */
function distanceM(lat, lon, a, b) {
  const kx = M_PER_DEG * Math.cos(rad(lat)), ky = M_PER_DEG;
  const ax = (a[1] - lon) * kx, ay = (a[0] - lat) * ky, bx = (b[1] - lon) * kx, by = (b[0] - lat) * ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

const turn = (x, y) => { const d = Math.abs(x - y) % 360; return d > 180 ? 360 - d : d; };

/** The posted limit of the nearest road within 30 m going the car's way, or null. */
export function matchLimit(index, lat, lon, heading) {
  if (!finite(lat) || !finite(lon) || !finite(heading)) return null;
  const ids = index.grid.get(cellKey(Math.floor(lat / CELL), Math.floor(lon / CELL))) || [];
  let best = null, bestM = MATCH_M;
  for (const id of ids) {
    const g = index.segs[id];
    const along = turn(heading, g.dir) <= HEADING_DEG || (!g.o && turn(heading, g.dir + 180) <= HEADING_DEG);
    if (!along) continue;
    const m = distanceM(lat, lon, g.a, g.b);
    if (m <= bestM) { bestM = m; best = g.s; }
  }
  return best;
}

export const HOLD_MS = 10000;

/** The road limit to keep after a fix: a new match at once; a missed one keeps the last for 10 s (GPS drift). */
export function heldLimit(last, matched, nowMs) {
  if (matched !== null) return { value: matched, atMs: nowMs };
  return last && nowMs - last.atMs <= HOLD_MS ? last : null;
}
