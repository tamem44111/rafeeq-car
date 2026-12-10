// Distance driven, added up from the speed readings (most cars, the Taurus too, don't report
// the odometer). Used only to estimate the km left to the next service; never sent to AutoCare.

const MAX_GAP_MS = 10000; // a longer gap (plug lost, phone asleep) is skipped, not guessed
const MAX_KMH = 300;

const okSpeed = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_KMH;

/** Adds one speed reading (km/h at atMs); the average of two readings times the time between. */
export function addDistance(state, speedKmh, atMs) {
  const s = state && Number.isFinite(state.km) ? state : { km: 0, lastMs: null, lastSpeed: null };
  if (!okSpeed(speedKmh) || !Number.isFinite(atMs)) return s;
  if (s.lastMs !== null && atMs <= s.lastMs) return s;
  let km = s.km;
  if (s.lastMs !== null && atMs - s.lastMs <= MAX_GAP_MS) km += ((s.lastSpeed + speedKmh) / 2) * ((atMs - s.lastMs) / 3600000);
  return { km, lastMs: atMs, lastSpeed: speedKmh };
}

const fileKey = (summary) => `${summary.fileDate}|${summary.mileage}`;

/** The stored km, if they were counted since this AutoCare file; else a fresh count. */
export function sinceFile(stored, summary) {
  if (!summary) return null;
  const key = fileKey(summary);
  const km = stored && stored.key === key && Number.isFinite(stored.km) && stored.km >= 0 ? stored.km : 0;
  return { key, km };
}
