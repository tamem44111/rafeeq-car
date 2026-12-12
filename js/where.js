// The phone's last position, kept on this page only, for features that may use it: shared so
// the GPS is asked once. Only filled while the owner has turned on a feature that uses location.

const FRESH_MS = 10 * 60000;
let fix = null;

export function setFix(lat, lon, atMs) {
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) fix = { lat, lon, atMs };
}

/** The last position if it is under 10 minutes old, else null. */
export function lastFix(nowMs) {
  return fix && nowMs - fix.atMs <= FRESH_MS ? fix : null;
}

export function clearFix() {
  fix = null;
}
