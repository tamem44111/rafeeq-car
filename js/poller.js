// What to ask the car and how often: speed and rpm every second, the rest every 10 s,
// fault codes every 30 s. Only readings the car said it supports are asked.

const FAST = [0x0D, 0x0C];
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
  constructor(elm, plan, { onReading = () => {}, onDtcs = () => {}, onError = () => {}, now = Date.now,
    fastMs = 1000, slowMs = 10000, dtcMs = 30000 } = {}) {
    Object.assign(this, { elm, plan, onReading, onDtcs, onError, now, fastMs, slowMs, dtcMs });
    this.running = false;
    this.timer = null;
  }

  start() {
    if (this.running) return;
    this.running = true;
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
    for (const pid of this.plan.fast) await this.guard(() => this.read(pid));
    if (started >= this.nextSlow) {
      this.nextSlow = started + this.slowMs;
      for (const pid of this.plan.slow) await this.guard(() => this.read(pid));
      if (this.plan.useAtrv) {
        await this.guard(async () => {
          const v = await this.elm.volts();
          if (v !== null && this.running) this.onReading('volts', v, this.now());
        });
      }
    }
    if (started >= this.nextDtc) {
      this.nextDtc = started + this.dtcMs;
      await this.guard(async () => {
        const r = await this.elm.dtcs();
        if (this.running) this.onDtcs({ ...r, atMs: this.now() });
      });
    }
    if (!this.running) return;
    this.timer = setTimeout(() => this.tick(), Math.max(0, this.fastMs - (this.now() - started)));
  }

  async read(pid) {
    const v = await this.elm.pid(pid);
    if (v !== null && this.running) this.onReading(KEYS[pid], v, this.now());
  }

  async guard(fn) {
    if (!this.running) return;
    try { await fn(); } catch (e) { this.onError(e); }
  }
}
