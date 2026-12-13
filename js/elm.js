// Talks to the ELM327 chip in the plug over a Link (js/ble.js, or a fake in the tests):
// one command at a time, each answer read up to the '>' prompt.

import { cleanResponse } from './elm-parse.js';
import { decodePid, supportedFromBitmap, atrvVolts } from './pids.js';
import { parseDtcBytes } from './dtc.js';

const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');

// Read-only by construction: nothing else ever reaches the plug. AT commands set up the plug
// itself; mode 01 and 09 read data, 03 and 07 read fault codes, 04 clears them (offered only
// while stopped, after a confirm), and 221E1C reads Ford's gearbox temperature (a mode 22 read).
const ALLOWED = /^(?:AT(?:Z|E0|L0|S0|H0|AT1|SP[0-9A-C]|DPN|RV|SH7E0|SH7DF)|01[0-9A-F]{2}|09[0-9A-F]{2}|03|07|04|221E1C)$/;
export const allowedCommand = (cmd) => typeof cmd === 'string' && ALLOWED.test(cmd);

export class Elm {
  constructor(link, { timeoutMs = 2000, settleMs = 500 } = {}) {
    this.link = link;
    this.timeoutMs = timeoutMs;
    this.settleMs = settleMs; // after a timeout, wait this long so a late answer is not taken for the next one
    this.settle = 0;
    this.buffer = '';
    this.pending = null;
    this.queue = Promise.resolve();
    this.headerDirty = false; // the plug may still be talking to one computer only (see gearTemp)
    this.isCan = true; // set by init(); every car sold since 2008 uses CAN
    this.protocol = null;
    this.supported = [];
    link.onData((chunk) => this.onData(chunk));
  }

  onData(chunk) {
    if (!this.pending) { this.buffer = ''; return; } // nobody asked: a late or stray answer
    this.buffer += chunk;
    const end = this.buffer.indexOf('>');
    if (end < 0 || !this.pending) return;
    const raw = this.buffer.slice(0, end + 1);
    this.buffer = this.buffer.slice(end + 1);
    const done = this.pending;
    this.pending = null;
    done(raw);
  }

  /** Sends one command after the ones before it finish. Resolves with the raw answer up to '>'. */
  send(cmd, timeoutMs = this.timeoutMs) {
    if (!allowedCommand(cmd)) return Promise.reject(new Error('BLOCKED'));
    return this.exclusive(async (ask) => {
      const raw = await ask(cmd, timeoutMs);
      if (cmd === 'ATZ') this.headerDirty = false; // a reset sets the header back too
      return raw;
    }, !cmd.startsWith('AT'));
  }

  /**
   * Runs `fn` with the plug to itself: nothing else is sent until it finishes. `toCar`: the
   * commands go to the car, so a header left on one computer is put back first.
   */
  exclusive(fn, toCar = true) {
    const ask = async (cmd, timeoutMs = this.timeoutMs) => {
      if (this.settle) {
        const ms = this.settle;
        this.settle = 0;
        await new Promise((r) => setTimeout(r, ms));
      }
      return this.ask(cmd, timeoutMs);
    };
    const run = async () => {
      if (toCar && this.headerDirty) {
        await ask('ATSH7DF');
        this.headerDirty = false;
      }
      return fn(ask);
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  ask(cmd, timeoutMs = this.timeoutMs) {
    if (!allowedCommand(cmd)) return Promise.reject(new Error('BLOCKED'));
    return new Promise((resolve, reject) => {
      this.buffer = '';
      const timer = setTimeout(() => { this.pending = null; this.settle = this.settleMs; reject(new Error('TIMEOUT')); }, timeoutMs);
      this.pending = (raw) => { clearTimeout(timer); resolve(raw); };
      this.link.write(cmd).catch((e) => { clearTimeout(timer); this.pending = null; reject(e); });
    });
  }

  /**
   * Resets the plug and asks the car what it supports. `protocol` (a digit from an earlier
   * connect) skips the automatic search, so a car that is off says so in a second, not ten.
   */
  async init({ protocol = null } = {}) {
    const sp = typeof protocol === 'string' && /^[1-9A-C]$/i.test(protocol) ? `ATSP${protocol.toUpperCase()}` : 'ATSP0';
    // The plug itself answers these, car or no car: no answer means the plug is stuck.
    try {
      for (const [cmd, ms] of [['ATZ', this.timeoutMs * 2.5], ['ATE0'], ['ATL0'], ['ATS0'], ['ATH0'], ['ATAT1'], [sp]]) {
        await this.send(cmd, ms);
      }
    } catch (e) {
      throw new Error(e && e.message === 'TIMEOUT' ? 'PLUG_SILENT' : (e && e.message) || String(e));
    }
    const first = cleanResponse(await this.send('0100', 10000));
    if (!first.ok) throw new Error(first.error);
    const supported = new Set(bitmaps(first.bytes, 0x00));
    this.protocol = (await this.send('ATDPN')).replace(/[\s>]/g, '');
    this.isCan = /^A?[6-9]$/i.test(this.protocol);
    const digit = this.protocol.replace(/^A/i, '');
    this.protocolDigit = /^[1-9A-C]$/i.test(digit) ? digit.toUpperCase() : null;
    for (let base = 0x20; base <= 0xA0 && supported.has(base); base += 0x20) {
      const r = cleanResponse(await this.send('01' + hex2(base)));
      if (!r.ok) break;
      bitmaps(r.bytes, base).forEach((p) => supported.add(p));
    }
    this.supported = [...supported].sort((a, b) => a - b);
    return { protocol: this.protocol, protocolDigit: this.protocolDigit, isCan: this.isCan, supported: this.supported };
  }

  /** One mode 01 reading, or null if the car has no answer for it. */
  async pid(pid) {
    const r = cleanResponse(await this.send('01' + hex2(pid)));
    if (!r.ok || r.bytes[0] !== 0x41 || r.bytes[1] !== pid) return null;
    return decodePid(pid, r.bytes.slice(2));
  }

  /** Battery voltage measured by the plug itself (for cars without PID 0x42). */
  async volts() {
    return atrvVolts(await this.send('ATRV'));
  }

  /**
   * Stored and pending codes, the check-engine light and the self-tests. Throws unless every answer is clean, so a failed read never
   * shows as "no fault codes" (the screen keeps the last good list instead).
   */
  async dtcs() {
    const status = await this.pid(0x01);
    if (!status) throw new Error('NO_STATUS');
    const codes = async (cmd, mode) => {
      const r = cleanResponse(await this.send(cmd, 5000));
      if (!r.ok) {
        if (r.error === 'NO_DATA') return [];
        throw new Error(r.error);
      }
      if (r.bytes[0] !== mode) throw new Error('BAD_DATA');
      return parseDtcBytes(r.bytes, this.isCan);
    };
    const stored = await codes('03', 0x43);
    const pending = await codes('07', 0x47);
    return { stored, pending, milOn: status.milOn, monitors: status.monitors };
  }

  /**
   * Gearbox temperature in °C from Ford's engine computer (it also runs the gearbox), or null if
   * the car has no sensible answer. Asked of the engine computer alone, then the header goes back.
   */
  async gearTemp() {
    if (!this.isCan) return null;
    // One block: nothing else (say a Clear codes tap) can slip in while the header is changed.
    return this.exclusive(async (ask) => {
      this.headerDirty = true; // from the first try: a timed-out ATSH7E0 may still have been taken
      try {
        await ask('ATSH7E0');
        const r = cleanResponse(await ask('221E1C'));
        if (!r.ok || r.bytes.length < 5 || r.bytes[0] !== 0x62 || r.bytes[1] !== 0x1E || r.bytes[2] !== 0x1C) return null;
        const raw = r.bytes[3] * 256 + r.bytes[4];
        const c = (raw >= 0x8000 ? raw - 0x10000 : raw) / 16;
        return c >= -40 && c <= 180 ? Math.round(c) : null;
      } finally {
        try {
          await ask('ATSH7DF');
          this.headerDirty = false;
        } catch { /* tried again before the next request to the car */ }
      }
    }, false);
  }

  /** Mode 04. The screen only offers it while stopped, after a confirm. */
  async clearDtcs() {
    const r = cleanResponse(await this.send('04', 5000));
    return r.ok && r.bytes[0] === 0x44;
  }
}

/** The supported PIDs in a bitmap answer, from every computer that answered. */
function bitmaps(bytes, base) {
  const out = [];
  for (let i = 0; i + 5 < bytes.length; ) {
    if (bytes[i] === 0x41 && bytes[i + 1] === base) {
      out.push(...supportedFromBitmap(base, bytes.slice(i + 2, i + 6)));
      i += 6;
    } else i++;
  }
  return [...new Set(out)];
}
