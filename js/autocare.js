// Reads an AutoCare backup into a small summary (the next services), and builds the
// file that adds one odometer reading to AutoCare. Pure: no storage, no DOM.

const KM_PER_YEAR = 15000; // assumed, to compare "km left" with "days left"
const DAY_MS = 86400000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const toInt = (v) => {
  const n = typeof v === 'number' ? Math.round(v) : parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
};
const toDay = (v) => (typeof v === 'string' && ISO_DAY.test(v.slice(0, 10)) ? v.slice(0, 10) : null);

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

  const upcoming = b.reminders
    .filter((r) => r && typeof r === 'object' && r.carId === car.id && String(r.completed).toLowerCase() !== 'true')
    .map((r) => {
      const dueMileage = toInt(r.dueMileage);
      const dueDate = toDay(r.dueDate);
      return {
        type: String(r.type || ''),
        dueMileage,
        dueDate,
        kmLeft: dueMileage === null ? null : dueMileage - mileage,
        daysLeft: daysUntil(todayIso, dueDate),
      };
    })
    .map((u) => ({ u, soon: Math.min(
      u.kmLeft === null ? Infinity : (u.kmLeft / KM_PER_YEAR) * 365,
      u.daysLeft === null ? Infinity : u.daysLeft) }))
    .sort((a, b2) => a.soon - b2.soon)
    .slice(0, 3)
    .map(({ u }) => u);

  return {
    carId: car.id,
    label: [car.make, car.model, car.year].filter(Boolean).join(' '),
    mileage,
    mileageDate,
    fileDate: toDay(b.exportedAt),
    upcoming,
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
