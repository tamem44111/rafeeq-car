// Turns raw ELM327 text into bytes or a typed error. Never guesses: anything that is not
// clean hex becomes an error, so a garbled answer can't turn into a wrong number.

const ERRORS = [
  [/NO\s*DATA/, 'NO_DATA'],
  [/UNABLE\s*TO\s*CONNECT/, 'NO_CONNECT'],
  [/CAN\s*ERROR/, 'CAN_ERROR'],
  [/STOPPED/, 'STOPPED'],
  [/BUS\s*INIT.*ERROR|BUS\s*ERROR|BUS\s*BUSY|FB\s*ERROR/, 'BUS_ERROR'],
];

/**
 * @param {string} raw everything the plug sent up to and including '>'
 * @returns {{ok: true, bytes: number[]} | {ok: false, error: string}}
 *   error: NO_DATA | UNKNOWN_CMD | NO_CONNECT | CAN_ERROR | STOPPED | BUS_ERROR | EMPTY | BAD_DATA
 */
export function cleanResponse(raw) {
  const text = String(raw).toUpperCase().replace(/>/g, '').replace(/SEARCHING\.*/g, '');
  for (const [re, error] of ERRORS) if (re.test(text)) return { ok: false, error };
  let lines = text.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => l === '?')) return { ok: false, error: 'UNKNOWN_CMD' };
  lines = lines.filter((l) => !l.startsWith('AT'));
  if (lines.length === 0) return { ok: false, error: 'EMPTY' };

  // multi-frame: a 3-hex-digit byte count, then "0:", "1:", ... frames
  if (/^[0-9A-F]{3}$/.test(lines[0]) && lines.length > 1 && /^[0-9A-F]\s*:/.test(lines[1])) {
    const count = parseInt(lines[0], 16);
    const bytes = [];
    for (const l of lines.slice(1)) {
      const frame = hexBytes(l.replace(/^[0-9A-F]\s*:/, ''));
      if (!frame) return { ok: false, error: 'BAD_DATA' };
      bytes.push(...frame);
    }
    if (bytes.length < count) return { ok: false, error: 'BAD_DATA' };
    return { ok: true, bytes: bytes.slice(0, count) };
  }

  const parsed = lines.map(hexBytes);
  if (parsed.some((b) => !b || b.length === 0)) return { ok: false, error: 'BAD_DATA' };
  // an echoed request ("010D") comes before its answer ("41 0D ..."): answer mode = request mode + 0x40
  if (parsed.length > 1 && parsed[0][0] + 0x40 === parsed[1][0]) parsed.shift();
  return { ok: true, bytes: parsed.flat() };
}

/** "41 0D 3C" or "410D3C" → [0x41, 0x0D, 0x3C]; null if it isn't whole hex bytes. */
function hexBytes(line) {
  const hex = line.replace(/\s+/g, '');
  if (!/^([0-9A-F]{2})+$/.test(hex)) return null;
  const out = [];
  for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}
