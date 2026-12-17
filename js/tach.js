// The RPM arc around the rpm number: 28 slanted bars from lower left to lower right, lit from
// the left as the revs rise. Pure maths here; js/tach-view.js draws it.

export const SEGMENTS = 28;
export const MAX_RPM = 7000;          // 250 rpm a bar
const AMBER_RPM = 4500;
const RED_RPM = 6000;
const STEP = MAX_RPM / SEGMENTS;

/** How many bars are lit for this rpm (0 to 28). */
export function litCount(rpm) {
  if (typeof rpm !== 'number' || !Number.isFinite(rpm) || rpm <= 0) return 0;
  return Math.min(SEGMENTS, Math.round(rpm / STEP));
}

/** The colour of bar i, by the revs where it starts. */
export function zoneOf(i) {
  const from = i * STEP;
  return from >= RED_RPM ? 'red' : from >= AMBER_RPM ? 'amber' : 'blue';
}

// In a 200-wide box with the centre at (100, 100): the arc spans 220°, 20° below level on each side.
const START_DEG = 200, SWEEP_DEG = 220, INNER = 82, OUTER = 97, SLANT_DEG = 3;
export const VIEW_BOX = '-4 -4 208 142';

/** Each bar as a line from the inner to the outer radius, leaning a little the way the revs climb. */
export function bars() {
  const at = (deg, r) => {
    const a = (deg * Math.PI) / 180;
    return [100 + r * Math.cos(a), 100 - r * Math.sin(a)];
  };
  return Array.from({ length: SEGMENTS }, (_, i) => {
    const deg = START_DEG - ((i + 0.5) * SWEEP_DEG) / SEGMENTS;
    const [x1, y1] = at(deg, INNER);
    const [x2, y2] = at(deg - SLANT_DEG, OUTER);
    return { x1, y1, x2, y2 };
  });
}

/** Bars that change between two readings, each with a delay (ms) so they sweep in order. */
export function sweepDelays(prevLit, nextLit, stepMs = 25) {
  const out = new Map();
  if (nextLit > prevLit) for (let i = prevLit; i < nextLit; i++) out.set(i, (i - prevLit) * stepMs);
  else for (let i = prevLit - 1; i >= nextLit; i--) out.set(i, (prevLit - 1 - i) * stepMs);
  return out;
}
