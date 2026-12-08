// Saved destinations: read coordinates from pasted text or a Google Maps link, and build the
// link that opens Google Maps or Waze with directions.

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';
const PATTERNS = [
  new RegExp(`[?&](?:q|query|ll|destination|daddr)=${NUM}\\s*,\\s*${NUM}`),
  new RegExp(`@${NUM},${NUM}`),
  new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`),
];

/** {lat, lon} or null. Short links (maps.app.goo.gl) can't be read without opening them: null. */
export function parseLatLon(text) {
  if (!text) return null;
  let s = String(text).trim();
  if (/(?:maps\.app\.)?goo\.gl\//i.test(s)) return null;
  try { s = decodeURIComponent(s); } catch { /* keep as typed */ }
  for (const re of PATTERNS) {
    const m = s.match(re);
    if (!m) continue;
    const lat = Number(m[1]), lon = Number(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon };
  }
  return null;
}

export function mapsLink(p, app) {
  return app === 'waze'
    ? `https://waze.com/ul?ll=${p.lat},${p.lon}&navigate=yes`
    : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
}
