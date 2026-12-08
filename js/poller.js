// What to ask the car and how often: speed and rpm every second, the rest every 10 s,
// fault codes every 30 s. Only readings the car said it supports are asked.

const FAST = [0x0D, 0x0C];
const SILENT_TICKS = 5;
const SLOW = [0x05, 0x42, 0x2F, 0x5C, 0x46];
export const KEYS = { 0x0D: 'speed', 0x0C: 'rpm', 0x05: 'coolant', 0x42: 'volts', 0x2F: 'fuel', 0x5C: 'oil', 0x46: 'ambient' };

export function planPolling(supported) {
  return {
    fast: FAST.filter((p) => supported.includes(p)),
    slow: SLOW.filter((p) => supported.includes(p)),
    useAtrv: !supported.includes(0x42),
  };
}

export class Poller {
  constructor(elm, plan, { onReading = () => {}, onDtcs = () => {}, onError = () => {}, onSilent = () => {},
    now = Date.now, fastMs = 1000, slowMs = 10000, dtcMs = 30000 } = {}) {
    Object.assign(this, { elm, plan, onReading, onDtcs, onError, onSilent, now, fastMs, slowMs, dtcMs });
    this.running = false;
    this.misses = 0;
    this.timer = null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.misses = 0;
    this.nextSlow = 0;
    this.nextDtc = 0;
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
    // Speed and rpm both silent 5 times in a row: the engine is off or the plug lost the car.
    const silent = this.plan.fast.length > 0 && !heard;
    if (silent && ++this.misses >= SILENT_TICKS) {
      this.stop();
      this.onSilent();
      return;
    }
    if (heard) this.misses = 0;
    // While silent, the slower reads wait, so a dead plug is noticed in seconds, not a minute.
    if (!silent && started >= this.nextSlow) {
      this.nextSlow = started + this.slowMs;
      for (const pid of this.plan.slow) await this.guard(() => this.read(pid));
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
    this.timer = setTimeout(() => this.tick(), Math.max(0, this.fastMs - (this.now() - started)));
  }

  /** One reading; true if the car answered. */
  async read(pid) {
    const v = await this.elm.pid(pid);
    if (v !== null && this.running) this.onReading(KEYS[pid], v, this.now());
    return v !== null;
  }

  async guard(fn) {
    if (!this.running) return;
    try { await fn(); } catch (e) { this.onError(e); }
  }
}
