// Alert rules. Pure: evaluate() gets the last state and the latest readings and returns the
// new state plus the alerts to sound now. Each alert fires once, then waits to re-arm.

import { iftarHour } from './prayer.js';

export const DEFAULT_SETTINGS = {
  coolantMax: 110, coolantRearm: 105, chargeMin: 13.0, chargeSeconds: 30,
  batteryMin: 12.2, fuelMin: 15, fuelRearm: 20, speedLimit: 120,
};

const GEAR_HOT_C = 110;   // gearbox oil: over about 110 °C it ages fast
const GEAR_REARM_C = 100;

// Speed and rpm are read every second, the rest every 10 s, so each has its own age limit.
const FAST_KEYS = ['speed', 'rpm'];
const SHOW_AGE_MS = { fast: 5000, slow: 15000 };  // the screen greys out older numbers
const RULE_AGE_MS = { fast: 10000, slow: 20000 }; // rules ignore older readings
const DTC_AGE_MS = 10000;
const MOVING_AGE_MS = 5000;     // the screen treats older speed as unknown
const DROP_MOVING_MS = 120000;  // after the plug drops at speed, assume still moving this long
const CHARGE_GAP_MS = 15000;    // a longer gap in readings starts the charging timer again
const HEAT_WINDOW_MS = 180000;  // early heat warning: a climb of HEAT_RISE °C within 3 minutes…
const HEAT_RISE = 5;
const HEAT_NEAR = 8;            // …within 8 °C of the "engine hot" limit
const HEAT_REARM = 15;
const HEAT_GAP_MS = 30000;      // coolant comes every 10 s; a longer gap means the engine stopped, so the climb starts again          // quiet until coolant is 15 °C under the limit again
const speedOf = (key) => (FAST_KEYS.includes(key) ? 'fast' : 'slow');

/** True when a reading is too old to show as current. */
export function isStale(key, atMs, nowMs) {
  return nowMs - atMs > SHOW_AGE_MS[speedOf(key)];
}

const FRESH_STATE = {
  coolantArmed: true, heatArmed: true, coolantLog: [], chargeArmed: true, chargeLowSince: null, chargeAtMs: null, batteryArmed: true,
  fuelArmed: true, speedArmed: true, seenCodes: [], milOn: false, gearArmed: true, speedFiredLimit: null, speedFiredAt: null,
};
const SPEED_TIE_MS = 60000; // for a minute after a speed alert, re-arming needs the lower of the limits seen

/**
 * Has the car stopped, now that the session ended this way? 'silent': speed and rpm stopped
 * answering (engine off — or the plug lost the car at speed); 'drop': the plug went or Stop was
 * tapped. Silence can take 25 s to notice, so its last speed counts however old it is.
 */
export function stoppedAtEnd(reason, speed, nowMs) {
  if (reason === 'silent') return !speed || speed.value <= 5;
  return !!speed && speed.value <= 5 && nowMs - speed.atMs <= 10000;
}

export function evaluate(state, readings, settings, nowMs) {
  const s = { ...FRESH_STATE, ...(state || {}) };
  s.seenCodes = [...s.seenCodes];
  s.coolantLog = Array.isArray(s.coolantLog) ? s.coolantLog.filter((e) => nowMs - e[0] <= HEAT_WINDOW_MS) : [];
  const cfg = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  const fired = [];
  const val = (key) => {
    const r = readings[key];
    return r && typeof r.value === 'number' && nowMs - r.atMs <= RULE_AGE_MS[speedOf(key)] ? r.value : null;
  };

  const coolant = val('coolant');
  if (coolant !== null) {
    if (s.coolantArmed && coolant >= cfg.coolantMax) { fired.push({ id: 'COOLANT_HIGH' }); s.coolantArmed = false; }
    else if (!s.coolantArmed && coolant < cfg.coolantRearm) s.coolantArmed = true;

    // Early warning: climbing fast while still under the limit (traffic, a failing fan).
    const at = readings.coolant.atMs;
    const last = s.coolantLog[s.coolantLog.length - 1];
    if (last && at - last[0] > HEAT_GAP_MS) s.coolantLog = []; // a restart after a stop: heat soak is not a climb
    if (!last || last[0] !== at) s.coolantLog = [...s.coolantLog, [at, coolant]].slice(-40);
    const low = Math.min(...s.coolantLog.map((e) => e[1]));
    if (coolant >= cfg.coolantMax) s.heatArmed = false; // the high alert has it from here
    else if (s.heatArmed && coolant >= cfg.coolantMax - HEAT_NEAR && coolant - low >= HEAT_RISE) {
      fired.push({ id: 'HEAT_RISING' });
      s.heatArmed = false;
    } else if (!s.heatArmed && coolant <= cfg.coolantMax - HEAT_REARM) s.heatArmed = true;
  }

  const rpm = val('rpm'), volts = val('volts');
  if (rpm !== null && volts !== null) {
    const at = readings.volts.atMs;
    if (s.chargeAtMs !== null && at - s.chargeAtMs > CHARGE_GAP_MS) s.chargeLowSince = null;
    s.chargeAtMs = at;
    if (rpm > 400 && volts < cfg.chargeMin) {
      if (s.chargeLowSince === null) s.chargeLowSince = nowMs;
      if (s.chargeArmed && nowMs - s.chargeLowSince >= cfg.chargeSeconds * 1000) {
        fired.push({ id: 'CHARGING' });
        s.chargeArmed = false;
      }
    } else s.chargeLowSince = null;
    if (rpm === 0 && volts < cfg.batteryMin && s.batteryArmed) { fired.push({ id: 'BATTERY_WEAK' }); s.batteryArmed = false; }
  }
  if (volts !== null) {
    if (volts >= cfg.chargeMin) s.chargeArmed = true;
    if (volts > cfg.batteryMin) s.batteryArmed = true;
  }

  const fuel = val('fuel');
  if (fuel !== null) {
    if (s.fuelArmed && fuel < cfg.fuelMin) { fired.push({ id: 'FUEL_LOW' }); s.fuelArmed = false; }
    else if (!s.fuelArmed && fuel > cfg.fuelRearm) s.fuelArmed = true;
  }

  // A posted road limit (js/limits.js, when turned on) lowers the alert to limit + 5, never past the setting.
  const speed = val('speed'), road = val('roadLimit');
  const limit = road !== null ? Math.min(cfg.speedLimit, road + 5) : cfg.speedLimit;
  if (speed !== null) {
    // a road limit that comes and goes (GPS drift, gaps in the map) must not re-arm the alert
    const tied = s.speedFiredAt !== null && nowMs - s.speedFiredAt < SPEED_TIE_MS ? Math.min(limit, s.speedFiredLimit) : limit;
    if (s.speedArmed && speed > limit) {
      fired.push({ id: 'SPEEDING' });
      s.speedArmed = false;
      s.speedFiredLimit = limit;
      s.speedFiredAt = nowMs;
    } else if (!s.speedArmed && speed <= tied - 5) s.speedArmed = true;
  }

  const gear = val('gear');
  if (gear !== null) {
    if (s.gearArmed && gear >= GEAR_HOT_C) { fired.push({ id: 'GEAR_HOT' }); s.gearArmed = false; }
    else if (!s.gearArmed && gear < GEAR_REARM_C) s.gearArmed = true;
  }

  const dtc = readings.dtc;
  if (dtc && nowMs - dtc.atMs <= DTC_AGE_MS) {
    for (const code of [...(dtc.stored || []), ...(dtc.pending || [])]) {
      if (!s.seenCodes.includes(code)) { s.seenCodes.push(code); fired.push({ id: 'NEW_DTC', code }); }
    }
    if (dtc.milOn && !s.milOn) fired.push({ id: 'MIL_ON' });
    s.milOn = !!dtc.milOn;
  }
  return { state: s, fired };
}

/**
 * True when the car is (or may be) moving: settings and editing lock then.
 * If the plug drops while moving, the car is taken as still moving for 2 minutes.
 */
export function isMoving(readings, nowMs, connected = true) {
  const r = readings.speed;
  if (r && nowMs - r.atMs <= MOVING_AGE_MS) return r.value > 5;
  if (r && r.value > 5 && nowMs - r.atMs <= DROP_MOVING_MS) return true;
  return connected;
}

/** True only when the car reported speed 0 just now: clearing codes needs this. */
export function isStopped(readings, nowMs) {
  const r = readings.speed;
  return !!r && r.value === 0 && nowMs - r.atMs <= MOVING_AGE_MS;
}

/** In Ramadan's last hour before Maghrib the speed alert speaks of Iftar: people rush home. */
export function rushVariant(alert, nowMs, maghribMs, ramadan) {
  return alert.id === 'SPEEDING' && ramadan && iftarHour(nowMs, maghribMs) ? { ...alert, id: 'SPEEDING_IFTAR' } : alert;
}
