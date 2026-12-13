// Official weather warnings (National Center for Meteorology, CC BY 4.0). The NCM feed can't be
// read by a web page, so a GitHub job copies the warnings for the Eastern Province and the road to
// Riyadh to the repo's `feed` branch every 30 minutes (tools/ncm-feed.mjs). The phone downloads
// that one file, with nothing about itself in the request, and works out on the phone which
// warnings cover where it is.

export const FEED_URL = 'https://raw.githubusercontent.com/tamem44111/rafeeq-car/feed/warnings.json';
export const FEED_MAX_AGE_MS = 3 * 3600000;
const AHEAD_MS = 12 * 3600000;
const MAX_ALERTS = 100;
const MAX_POLYGONS = 20;
const MAX_POINTS = 2000;
const TEXT_MAX = 60;

/** Ray casting; poly is [[lat, lon], ...]. */
export function insidePolygon(lat, lon, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 1 yellow, 2 orange, 3 red: the colour in the headline, else the CAP severity. */
export function levelOf(headline, severity) {
  const h = String(headline || '');
  if (/أحمر|\bred\b/i.test(h)) return 3;
  if (/برتقالي|\borange\b/i.test(h)) return 2;
  if (/أصفر|\byellow\b/i.test(h)) return 1;
  return { Extreme: 3, Severe: 2 }[severity] || 1;
}

const text = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, TEXT_MAX) : null);
const finite = (n) => typeof n === 'number' && Number.isFinite(n);

function cleanPolygon(p) {
  if (!Array.isArray(p) || p.length < 3 || p.length > MAX_POINTS) return null;
  for (const pt of p) {
    if (!Array.isArray(pt) || pt.length !== 2 || !finite(pt[0]) || !finite(pt[1])) return null;
    if (Math.abs(pt[0]) > 90 || Math.abs(pt[1]) > 180) return null;
  }
  return p.map(([a, b]) => [a, b]);
}

function cleanAlert(a) {
  if (!a || typeof a !== 'object') return null;
  const ev = a.event && typeof a.event === 'object' ? a.event : {};
  const event = { ar: text(ev.ar), en: text(ev.en) };
  if (!event.ar && !event.en) return null;
  const onsetMs = Date.parse(a.onset), expiresMs = Date.parse(a.expires);
  if (!finite(onsetMs) || !finite(expiresMs) || expiresMs <= onsetMs) return null;
  if (![1, 2, 3].includes(a.level)) return null;
  const polygons = (Array.isArray(a.polygons) ? a.polygons.slice(0, MAX_POLYGONS) : []).map(cleanPolygon);
  if (!polygons.length || polygons.some((p) => !p)) return null;
  return { id: text(a.id) || '', event, level: a.level, onsetMs, expiresMs, polygons };
}

/** The downloaded file, checked field by field; null if it isn't a feed or is over 3 hours old. */
export function validFeed(raw, nowMs) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.alerts)) return null;
  const atMs = Date.parse(raw.at);
  if (!finite(atMs) || nowMs - atMs > FEED_MAX_AGE_MS || atMs - nowMs > 10 * 60000) return null;
  const alerts = raw.alerts.slice(0, MAX_ALERTS).map(cleanAlert).filter(Boolean);
  return { atMs, alerts };
}

/** Warnings covering the point that are on now or start within 12 hours, most serious first. */
export function activeAt(feed, lat, lon, nowMs) {
  if (!feed) return [];
  return feed.alerts
    .filter((a) => a.expiresMs > nowMs && a.onsetMs <= nowMs + AHEAD_MS)
    .filter((a) => a.polygons.some((p) => insidePolygon(lat, lon, p)))
    .sort((a, b) => b.level - a.level || a.onsetMs - b.onsetMs);
}

const DAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
};

/** "3:00 PM", "tomorrow 3:30 AM" or "Tuesday 12:00 PM" (Saudi time), so a long warning never reads as today. */
export function whenText(ms, nowMs, lang) {
  const ar = lang === 'ar';
  const local = new Date(ms + 3 * 3600000); // Riyadh is UTC+3 all year
  const h = local.getUTCHours(), m = local.getUTCMinutes();
  const time = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? (ar ? 'ص' : 'AM') : (ar ? 'م' : 'PM')}`;
  const day = (x) => Math.floor((x + 3 * 3600000) / 86400000);
  const ahead = day(ms) - day(nowMs);
  if (ahead === 0) return time;
  if (ahead === 1) return (ar ? 'غدًا ' : 'tomorrow ') + time;
  return DAYS[ar ? 'ar' : 'en'][local.getUTCDay()] + ' ' + time;
}
