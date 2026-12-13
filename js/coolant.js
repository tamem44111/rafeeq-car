// The weekly coolant look. On the 3.5 V6 the water pump sits inside the engine: when it leaks,
// coolant goes into the oil and the tank slowly empties with no puddle under the car. The car's
// computer can't see the coolant level, so once a week, while parked with the engine cold,
// Rafeeq asks. Two "lower" answers in a row (asked again 2 days after a low one) give a warning.

const DAY = 86400000;
const WEEK = 7 * DAY;
const LOW_AGAIN = 2 * DAY;
const LATER = 12 * 3600000;
const HOT_C = 50;
const FRESH = 30 * 60000;
const MAX_MS = 8.64e15; // the last valid Date

const ms = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_MS ? v : 0);

/** Storage is never trusted as is. */
export function validCheck(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const streak = Number.isInteger(r.lowStreak) && r.lowStreak >= 0 && r.lowStreak < 1000 ? r.lowStreak : 0;
  return { lastAtMs: ms(r.lastAtMs), lowStreak: streak, laterUntilMs: ms(r.laterUntilMs), lastLow: r.lastLow === true };
}

export function dueCheck(s, nowMs) {
  if (nowMs < s.laterUntilMs) return false;
  return nowMs - s.lastAtMs >= (s.lastLow ? LOW_AGAIN : WEEK);
}

/** answer: 'ok' (at the line), 'low' (below it) or 'later'. */
export function answerCheck(s, answer, nowMs) {
  if (answer === 'later') return { ...s, laterUntilMs: nowMs + LATER };
  if (answer === 'low') return { lastAtMs: nowMs, lowStreak: s.lowStreak + 1, laterUntilMs: 0, lastLow: true };
  return { lastAtMs: nowMs, lowStreak: 0, laterUntilMs: 0, lastLow: false };
}

/** No reading, one over 30 minutes old, or under 50 °C. */
export function engineCold(reading, nowMs) {
  return !reading || nowMs - reading.atMs > FRESH || reading.value < HOT_C;
}

export const lowWarning = (s) => s.lowStreak >= 2;

/** The check card: parked before the first move of a trip (never at a red light), not over the dua. */
export function showCheckCard({ live, moving, tripMoved, duaShown, due, cold }) {
  return !!(live && !moving && !tripMoved && !duaShown && due && cold);
}
