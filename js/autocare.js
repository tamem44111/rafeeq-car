// Reads an AutoCare backup into a small summary (the next services), and builds the
// file that adds one odometer reading to AutoCare. Pure: no storage, no DOM.

const KM_PER_YEAR = 15000; // assumed, to compare "km left" with "days left"
const DAY_MS = 86400000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const RIYADH_MS = 3 * 3600000; // UTC+3, no daylight saving

const toInt = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
};
const toDay = (v) => (typeof v === 'string' && ISO_DAY.test(v.slice(0, 10)) ? v.slice(0, 10) : null);
/** A timestamp's date in Riyadh; a plain date stays as it is. */
const riyadhDay = (v) => {
  if (typeof v !== 'string' || v.length <= 10) return toDay(v);
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms + RIYADH_MS).toISOString().slice(0, 10) : toDay(v);
};
const soon = (u) => Math.min(
  u.kmLeft === null ? Infinity : (u.kmLeft / KM_PER_YEAR) * 365,
  u.daysLeft === null ? Infinity : u.daysLeft);

/** Soonest first, comparing km left and days left at 15,000 km a year. */
export function rankUpcoming(items) {
  return [...items].sort((a, b) => soon(a) - soon(b));
}

/** True when a newly picked AutoCare file is older than the one already loaded. */
export function isOlder(next, current) {
  return !!(next && current && next.fileDate && current.fileDate && next.fileDate < current.fileDate);
}

/** Whole days from todayIso to dueIso (negative when past), or null with no due date. */
export function daysUntil(todayIso, dueIso) {
  if (!toDay(dueIso)) return null;
  return Math.round((Date.parse(toDay(dueIso) + 'T00:00:00Z') - Date.parse(todayIso + 'T00:00:00Z')) / DAY_MS);
}

/** The car's latest km, as AutoCare works it out: the car record or a newer odometer reading. */
function latestKm(car, logs) {
  let km = toInt(car.mileage) ?? 0;
  let date = toDay(car.mileageDate);
  for (const o of Array.isArray(logs) ? logs : []) {
    if (!o || o.carId !== car.id) continue;
    const k = toInt(o.km);
    if (k !== null && k > km) { km = k; date = toDay(o.date); }
  }
  return { km, date };
}

export function summarize(backup, todayIso) {
  const b = backup && typeof backup === 'object' ? backup : null;
  if (!b || !Array.isArray(b.cars) || !Array.isArray(b.services) || !Array.isArray(b.reminders)
      || !b.cars.length || !b.cars[0] || typeof b.cars[0] !== 'object') {
    throw new Error('NOT_AUTOCARE');
  }
  const car = b.cars[0];
  const { km: mileage, date: mileageDate } = latestKm(car, b.odometerLogs);

  const all = b.reminders
    .filter((r) => r && typeof r === 'object' && r.carId === car.id && String(r.completed).toLowerCase() !== 'true')
    .map((r) => {
      const dm = toInt(r.dueMileage);
      const dueMileage = dm !== null && dm > 0 ? dm : null; // AutoCare saves "0" for none
      const dueDate = toDay(r.dueDate);
      return {
        type: String(r.type || ''),
        dueMileage,
        dueDate,
        kmLeft: dueMileage === null ? null : dueMileage - mileage,
        daysLeft: daysUntil(todayIso, dueDate),
      };
    });

  return {
    carId: car.id,
    label: [car.make, car.model, car.year].filter(Boolean).join(' '),
    mileage,
    mileageDate,
    fileDate: riyadhDay(b.exportedAt),
    upcoming: rankUpcoming(all).slice(0, 3),
  };
}

/** A file AutoCare's "Add to what is here" merges as one new odometer reading. */
export function odometerFile(carId, km, dateIso, nowMs) {
  return {
    formatVersion: 2,
    exportedAt: new Date(nowMs).toISOString(),
    cars: [],
    services: [],
    reminders: [],
    odometerLogs: [{ id: nowMs + 'rafq', carId, km: Math.round(km), date: dateIso }],
  };
}

const numOrNull = (v) => v === null || (typeof v === 'number' && Number.isFinite(v));
const dayOrNull = (v) => v === null || (typeof v === 'string' && ISO_DAY.test(v));

/** A summary read back from this phone's storage, or null if it is not one this file made. */
export function validSummary(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.upcoming) || s.upcoming.length > 3) return null;
  if (typeof s.mileage !== 'number' || !Number.isFinite(s.mileage)) return null;
  if (!dayOrNull(s.fileDate) || !dayOrNull(s.mileageDate)) return null;
  for (const u of s.upcoming) {
    if (!u || typeof u !== 'object' || typeof u.type !== 'string') return null;
    if (!numOrNull(u.dueMileage) || !numOrNull(u.kmLeft) || !numOrNull(u.daysLeft) || !dayOrNull(u.dueDate)) return null;
  }
  return s;
}
