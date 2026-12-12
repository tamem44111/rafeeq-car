// What to ask the car and how often: speed and rpm every second, the rest every 10 s,
// fault codes every 30 s. Only readings the car said it supports are asked. While the engine
// is off (rpm under 400) the plug's own voltage is read every tick, faster, for the battery check.

const FAST = [0x0D, 0x0C];
const SILENT_TICKS = 5;
const SILENT_MS = 5000; // engine-off ticks are 300 ms: count time too, or a 1.5 s hiccup restarts the plug
const RUNNING_RPM = 400;
const SLOW = [0x05, 0x42, 0x2F, 0x5C, 0x46];
const TRIMS = [0x06, 0x07, 0x08, 0x09]; // fuel trims: read with the slow ones, never shown as tiles
export const KEYS = {
  0x0D: 'speed', 0x0C: 'rpm', 0x05: 'coolant', 0x42: 'volts', 0x2F: 'fuel', 0x5C: 'oil', 0x46: 'ambient',
  0x06: 'stft1', 0x07: 'ltft1', 0x08: 'stft2', 0x09: 'ltft2',
};

export function planPolling(supported) {
  return {
    fast: FAST.filter((p) => supported.includes(p)),
    slow: SLOW.filter((p) => supported.includes(p)),
    trims: TRIMS.filter((p) => supported.includes(p)),
    useAtrv: !supported.includes(0x42),
  };
}

export class Poller {
  constructor(elm, plan, { onReading = () => {}, onDtcs = () => {}, onError = () => {}, onSilent = () => {},
    onEngineOffVolts = null, now = Date.now, fastMs = 1000, crankMs = 300, slowMs = 10000, dtcMs = 30000 } = {}) {
    Object.assign(this, { elm, plan, onReading, onDtcs, onError, onSilent, onEngineOffVolts, now, fastMs, crankMs, slowMs, dtcMs });
    this.lastRpm = null;
    this.running = false;
    this.misses = 0;
    this.silentSince = null;
    this.timer = null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.misses = 0;
    this.silentSince = null;
    this.nextSlow = 0;
    this.nextDtc = 0;
    this.gear = 'try'; // gearbox temperature: tried once per drive, kept only if the car answers
    this.tick();
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
  }

  async tick() {
    if (!this.running) return;
    const started = this.now();
    let heard = false;
    for (const pid of this.plan.fast) await this.guard(async () => { if (await this.read(pid)) heard = true; });
    if (!this.running) return;
    // Speed and rpm both silent 5 times in a row and for 5 s: the engine is off or the plug lost the car.
    const silent = this.plan.fast.length > 0 && !heard;
    if (silent) {
      if (this.silentSince === null) this.silentSince = started;
      if (++this.misses >= SILENT_TICKS && this.now() - this.silentSince >= SILENT_MS) {
        this.stop();
        this.onSilent();
        return;
      }
    }
    if (heard) { this.misses = 0; this.silentSince = null; }
    const engineOff = !!this.onEngineOffVolts && this.lastRpm !== null && this.lastRpm < RUNNING_RPM;
    if (engineOff) {
      await this.guard(async () => {
        const v = await this.elm.volts();
        if (v !== null && this.running) this.onEngineOffVolts(v, this.now());
      });
    }
    // While silent, the slower reads wait, so a dead plug is noticed in seconds, not a minute.
    if (!silent && started >= this.nextSlow) {
      this.nextSlow = started + this.slowMs;
      for (const pid of [...this.plan.slow, ...(this.plan.trims || [])]) await this.guard(() => this.read(pid));
      if (this.gear !== 'no' && this.elm.isCan && this.elm.gearTemp) await this.guard(() => this.readGear());
      if (this.plan.useAtrv) {
        await this.guard(async () => {
          const v = await this.elm.volts();
          if (v !== null && this.running) this.onReading('volts', v, this.now());
        });
      }
    }
    if (!silent && started >= this.nextDtc) {
      this.nextDtc = started + this.dtcMs;
      await this.guard(async () => {
        const r = await this.elm.dtcs();
        if (this.running) this.onDtcs({ ...r, atMs: this.now() });
      });
    }
    if (!this.running) return;
    const every = engineOff ? this.crankMs : this.fastMs;
    this.timer = setTimeout(() => this.tick(), Math.max(0, every - (this.now() - started)));
  }

  async readGear() {
    const v = await this.elm.gearTemp().catch((e) => { if (this.gear === 'try') return null; throw e; });
    if (v === null) { if (this.gear === 'try') this.gear = 'no'; return; }
    this.gear = 'yes';
    if (this.running) this.onReading('gear', v, this.now());
  }

  /** One reading; true if the car answered. */
  async read(pid) {
    const v = await this.elm.pid(pid);
    if (pid === 0x0C && v !== null) this.lastRpm = v;
    if (v !== null && this.running) this.onReading(KEYS[pid], v, this.now());
    return v !== null;
  }

  async guard(fn) {
    if (!this.running) return;
    try { await fn(); } catch (e) { this.onError(e); }
  }
}
