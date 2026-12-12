// Mode 01 readings. `data` is the bytes after "41 <pid>".

const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;

// PID 01 self-tests (readiness monitors): bit n of C says the car has the test, the same bit
// of D that it hasn't finished since the codes were last cleared. B holds the 3 continuous ones.
const CONTINUOUS = ['misfire', 'fuel', 'components'];
const SPARK = ['catalyst', 'heatedCatalyst', 'evap', 'secondaryAir', 'acRefrigerant', 'o2Sensor', 'o2Heater', 'egr'];
const DIESEL = ['nmhcCatalyst', 'noxScr', null, 'boostPressure', null, 'exhaustSensor', 'pmFilter', 'egrVvt'];

function monitors(b, c, d) {
  const supported = [], incomplete = [];
  CONTINUOUS.forEach((name, i) => {
    if (!(b & (1 << i))) return;
    supported.push(name);
    if (b & (1 << (i + 4))) incomplete.push(name);
  });
  (b & 0x08 ? DIESEL : SPARK).forEach((name, i) => {
    if (!name || !(c & (1 << i))) return;
    supported.push(name);
    if (d & (1 << i)) incomplete.push(name);
  });
  return { supported, incomplete };
}

const DECODERS = {
  0x01: [1, ([a, b, c, d]) => ({
    milOn: (a & 0x80) !== 0, dtcCount: a & 0x7f, monitors: d === undefined ? null : monitors(b, c, d),
  })],
  0x05: [1, ([a]) => a - 40],                       // coolant °C
  0x06: [1, ([a]) => round1(((a - 128) * 100) / 128)], // fuel trim %, bank 1 short
  0x07: [1, ([a]) => round1(((a - 128) * 100) / 128)], // bank 1 long
  0x08: [1, ([a]) => round1(((a - 128) * 100) / 128)], // bank 2 short
  0x09: [1, ([a]) => round1(((a - 128) * 100) / 128)], // bank 2 long
  0x0C: [2, ([a, b]) => (a * 256 + b) / 4],          // rpm
  0x0D: [1, ([a]) => a],                            // km/h
  0x2F: [1, ([a]) => round1((a * 100) / 255)],      // fuel %
  0x42: [2, ([a, b]) => round2((a * 256 + b) / 1000)], // volts
  0x46: [1, ([a]) => a - 40],                       // outside °C
  0x5C: [1, ([a]) => a - 40],                       // oil °C
  0xA6: [4, ([a, b, c, d]) => (a * 2 ** 24 + b * 2 ** 16 + c * 2 ** 8 + d) / 10], // odometer km
};

/** @returns {number | {milOn: boolean, dtcCount: number, monitors: ?{supported: string[], incomplete: string[]}} | null} */
export function decodePid(pid, data) {
  const d = DECODERS[pid];
  if (!d || !Array.isArray(data) || data.length < d[0]) return null;
  return d[1](data);
}

/** The PIDs a "supported PIDs" answer lists: bit 7 of the first byte is base + 1. */
export function supportedFromBitmap(base, data) {
  const out = [];
  data.slice(0, 4).forEach((byte, i) => {
    for (let bit = 0; bit < 8; bit++) if (byte & (0x80 >> bit)) out.push(base + i * 8 + bit + 1);
  });
  return out;
}

/** "14.2V" → 14.2; null if there is no voltage in the answer. */
export function atrvVolts(raw) {
  const m = String(raw).match(/^\s*(\d{1,2}(?:\.\d+)?)\s*V\s*$/im);
  return m ? Number(m[1]) : null;
}
