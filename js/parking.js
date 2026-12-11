// "Where I parked": the phone's location when the engine stops after a drive (only if the
// owner turned it on). Kept on this phone only; shown for 3 days.

const KEEP_MS = 3 * 86400000;

export function validSpot(s) {
  if (!s || typeof s !== 'object') return null;
  const { lat, lon, atMs } = s;
  if (![lat, lon, atMs].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon, atMs };
}

export function spotFresh(spot, nowMs) {
  const s = validSpot(spot);
  return !!s && nowMs - s.atMs <= KEEP_MS;
}

/** Walking directions back to the car (Waze has no walking, so always Google Maps). */
/** The "where I parked" button: a fresh spot, the plug not connected, and not driving off. */
export function showParked({ live, spot, nowMs, lastSpeed }) {
  if (live || !spotFresh(spot, nowMs)) return false;
  return !(lastSpeed && lastSpeed.value > 5); // the plug dropped while driving
}

export function walkLink(spot) {
  return `https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lon}&travelmode=walking`;
}
