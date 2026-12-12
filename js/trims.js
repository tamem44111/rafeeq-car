// Engine fuel balance from the fuel trims: how much fuel the engine computer adds (+) or takes
// away (−) to keep the mixture right, per side of the V6 ("bank"). A side that keeps adding over
// 10 % usually has an air leak or weak fuel delivery; taking away over 10 % points to a leaking
// injector or a sensor. Only warm, ordinary driving counts; the verdict uses the last 7 days.

const DAY = 86400000;
const KEEP_DAYS = 14;
const WINDOW_DAYS = 7;
const LIMIT = 10;
const FRESH_MS = 30000;
export const MIN_SAMPLES = 30;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const count = (n) => (Number.isInteger(n) && n >= 0 && n < 1e7 ? n : 0);
const round1 = (x) => Math.round(x * 10) / 10;

function cleanDay(d) {
  if (!d || typeof d !== 'object' || typeof d.date !== 'string' || !DATE.test(d.date)) return null;
  const out = { date: d.date };
  for (const b of ['b1', 'b2']) {
    const n = count(d[b + 'n']);
    const sum = d[b + 'sum'];
    const ok = Number.isFinite(sum) && Math.abs(sum) <= n * 100; // a bad sum drops that bank's day
    out[b + 'n'] = ok ? n : 0;
    out[b + 'sum'] = ok && n ? sum : 0;
  }
  return out;
}

/** Storage is never trusted as is. */
export function validTrimLog(raw) {
  const days = raw && Array.isArray(raw.days) ? raw.days.map(cleanDay).filter(Boolean) : [];
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { days: days.slice(-KEEP_DAYS) };
}

/** One sample: the bank's total trim (short + long) in %, on a Riyadh date. */
export function addSample(log, date, bank, pct) {
  const days = log.days.map((d) => ({ ...d }));
  let day = days.find((d) => d.date === date);
  if (!day) {
    day = { date, b1n: 0, b1sum: 0, b2n: 0, b2sum: 0 };
    days.push(day);
    days.sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  const b = bank === 2 ? 'b2' : 'b1';
  day[b + 'n'] += 1;
  day[b + 'sum'] += Math.max(-100, Math.min(100, pct));
  return { days: days.slice(-KEEP_DAYS) };
}

/** Warm engine (≥ 75 °C) at 500–3000 rpm, both readings under 30 s old. */
export function sampleOk(coolant, rpm, nowMs) {
  const ok = (r) => r && nowMs - r.atMs <= FRESH_MS;
  return !!(ok(coolant) && ok(rpm) && coolant.value >= 75 && rpm.value >= 500 && rpm.value <= 3000);
}

/**
 * The last 7 days (today included): 'learning' until a bank has 30 samples, then 'good',
 * 'lean' or 'rich' (bank 1, 2, or 0 for both) beyond ±10 %, or 'uneven' if the banks are
 * more than 10 points apart.
 */
export function verdict(log, today) {
  const from = new Date(Date.parse(today + 'T00:00:00Z') - (WINDOW_DAYS - 1) * DAY).toISOString().slice(0, 10);
  const t = { b1n: 0, b1sum: 0, b2n: 0, b2sum: 0 };
  for (const d of log.days) {
    if (d.date < from || d.date > today) continue;
    for (const k of Object.keys(t)) t[k] += d[k];
  }
  const b1 = t.b1n >= MIN_SAMPLES ? round1(t.b1sum / t.b1n) : null;
  const b2 = t.b2n >= MIN_SAMPLES ? round1(t.b2sum / t.b2n) : null;
  if (b1 === null && b2 === null) return { state: 'learning', n: Math.max(t.b1n, t.b2n), b1, b2 };
  const banks = [[1, b1], [2, b2]].filter(([, v]) => v !== null);
  const lean = banks.filter(([, v]) => v > LIMIT).map(([b]) => b);
  const rich = banks.filter(([, v]) => v < -LIMIT).map(([b]) => b);
  const which = (list) => (list.length === 2 ? 0 : list[0]);
  if (lean.length && !rich.length) return { state: 'lean', bank: which(lean), b1, b2 };
  if (rich.length && !lean.length) return { state: 'rich', bank: which(rich), b1, b2 };
  if (lean.length || (b1 !== null && b2 !== null && Math.abs(b1 - b2) > LIMIT)) return { state: 'uneven', b1, b2 };
  return { state: 'good', b1, b2 };
}
