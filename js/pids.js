// Mode 01 readings. `data` is the bytes after "41 <pid>".

const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;

const DECODERS = {
  0x01: [1, ([a]) => ({ milOn: (a & 0x80) !== 0, dtcCount: a & 0x7f })],
  0x05: [1, ([a]) => a - 40],                       // coolant °C
  0x0C: [2, ([a, b]) => (a * 256 + b) / 4],          // rpm
  0x0D: [1, ([a]) => a],                            // km/h
  0x2F: [1, ([a]) => round1((a * 100) / 255)],      // fuel %
  0x42: [2, ([a, b]) => round2((a * 256 + b) / 1000)], // volts
  0x46: [1, ([a]) => a - 40],                       // outside °C
  0x5C: [1, ([a]) => a - 40],                       // oil °C
  0xA6: [4, ([a, b, c, d]) => (a * 2 ** 24 + b * 2 ** 16 + c * 2 ** 8 + d) / 10], // odometer km
};

/** @returns {number | {milOn: boolean, dtcCount: number} | null} */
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
