// Battery check at start: while the engine is off Rafeeq reads the plug's own voltage a few
// times a second. Cranking pulls a healthy battery down to about 10-11 V; under 9.6 V it is
// struggling. Each start is kept (last 30), so a battery getting weaker shows over the weeks.

export const CHECKS_MAX = 30;
const DIP_V = 1.0;            // a crank pulls the battery down more than this from rest…
const CRANK_MAX_V = 11.6;     // …and under this
const CHARGING_V = 13.2;      // at or over this the alternator is running
const REST_WINDOW_MS = 20000; // resting volts: the median of the last 20 s with the engine off
const REST_MIN_SAMPLES = 3;
const START_WAIT_MS = 20000;  // no running engine this long after the dip: it didn't start
const RUNNING_RPM = 400;

const round1 = (v) => Math.round(v * 10) / 10;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export class CrankWatch {
  constructor() {
    this.samples = []; // [atMs, volts] with the engine off
    this.crank = null; // {atMs, rest, min} while cranking
  }

  /** One voltage reading. Returns a check when a start (or a failed start) is over, else null. */
  feed(atMs, volts) {
    if (typeof volts !== 'number' || !Number.isFinite(volts) || volts < 3 || volts > 20) return null;
    if (this.crank) {
      if (volts < this.crank.min) this.crank.min = volts;
      if (volts >= CHARGING_V) return this.finish(true);
      if (atMs - this.crank.atMs > START_WAIT_MS) return this.finish(false);
      return null;
    }
    const rest = this.rest(atMs);
    if (rest !== null && volts <= rest - DIP_V && volts <= CRANK_MAX_V) {
      this.crank = { atMs, rest, min: volts };
      return null;
    }
    if (volts >= CHARGING_V) this.samples = []; // engine running: not a resting value
    else this.samples = [...this.samples.filter(([t]) => atMs - t <= REST_WINDOW_MS), [atMs, volts]];
    return null;
  }

  /** The car reported the engine running (rpm). Ends a crank in progress as a start. */
  rpm(atMs, rpm) {
    return this.crank && rpm >= RUNNING_RPM ? this.finish(true) : null;
  }

  /** Same as rpm() with a running engine: kept short for the caller. */
  running(atMs) {
    return this.rpm(atMs, RUNNING_RPM);
  }

  rest(atMs) {
    const recent = this.samples.filter(([t]) => atMs - t <= REST_WINDOW_MS).map(([, v]) => v);
    return recent.length >= REST_MIN_SAMPLES ? median(recent) : null;
  }

  finish(started) {
    const { atMs, rest, min } = this.crank;
    this.crank = null;
    this.samples = [];
    return { atMs, rest: round1(rest), crankMin: round1(min), started };
  }
}

/** good / fair / weak from the lowest voltage while cranking. */
export function verdict(crankMin) {
  if (crankMin >= 10.0) return 'good';
  if (crankMin >= 9.6) return 'fair';
  return 'weak';
}

export function addCheck(list, check) {
  return [check, ...list].sort((a, b) => b.atMs - a.atMs).slice(0, CHECKS_MAX);
}

const isVolts = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 20;

/** Stored data is never trusted as is. */
export function validChecks(stored) {
  if (!Array.isArray(stored)) return [];
  return stored.filter((c) => c && Number.isFinite(c.atMs) && isVolts(c.crankMin)
    && (c.rest === null || isVolts(c.rest)) && typeof c.started === 'boolean').slice(0, CHECKS_MAX);
}
