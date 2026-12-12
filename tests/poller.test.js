import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planPolling, Poller } from '../js/poller.js';

test('planSkipsUnsupported', () => {
  assert.deepEqual(planPolling([0x0C, 0x0D, 0x05, 0x42]), { fast: [0x0D, 0x0C], slow: [0x05, 0x42], trims: [], useAtrv: false });
});

test('atrvWhenNo42', () => {
  const plan = planPolling([0x0C, 0x0D, 0x05]);
  assert.equal(plan.useAtrv, true);
  assert.deepEqual(plan.slow, [0x05]);
});

test('the poller reads fast, slow and fault codes, then fast again', async () => {
  const asked = [];
  const elm = {
    async pid(p) { asked.push(p); return { 0x0D: 50, 0x0C: 1500, 0x05: 90 }[p] ?? null; },
    async volts() { asked.push('ATRV'); return 14.1; },
    async dtcs() { asked.push('DTC'); return { stored: [], pending: [], milOn: false }; },
  };
  const readings = {};
  let dtcs = null;
  const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [0x05], useAtrv: true }, {
    onReading: (k, v) => { readings[k] = v; }, onDtcs: (r) => { dtcs = r; },
    fastMs: 10, slowMs: 1000, dtcMs: 1000,
  });
  poller.start();
  await new Promise((r) => setTimeout(r, 35));
  poller.stop();
  assert.deepEqual(readings, { speed: 50, rpm: 1500, coolant: 90, volts: 14.1 });
  assert.equal(dtcs.milOn, false);
  assert.deepEqual(asked.slice(0, 5), [0x0D, 0x0C, 0x05, 'ATRV', 'DTC']);
  assert.deepEqual(asked.slice(5, 7), [0x0D, 0x0C], 'slow and codes wait for their own interval');
});

test('one failed reading does not stop the others', async () => {
  const errors = [];
  const readings = {};
  const elm = {
    async pid(p) { if (p === 0x0D) throw new Error('TIMEOUT'); return 1500; },
    async volts() { return null; },
    async dtcs() { return { stored: [], pending: [], milOn: false }; },
  };
  const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [], useAtrv: false }, {
    onReading: (k, v) => { readings[k] = v; }, onError: (e) => errors.push(e.message), fastMs: 1000,
  });
  poller.start();
  await new Promise((r) => setTimeout(r, 15));
  poller.stop();
  assert.equal(readings.rpm, 1500);
  assert.deepEqual(errors, ['TIMEOUT']);
});

test('a car that stops answering is reported once, and polling stops', async () => {
  let silent = 0, t = 0;
  const elm = { async pid() { t += 600; return null; }, async volts() { return null; }, async dtcs() { throw new Error('NO_DATA'); } };
  const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [], useAtrv: false }, { onSilent: () => silent++, now: () => t, fastMs: 2 });
  poller.start();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(silent, 1);
  assert.equal(poller.running, false);
});

test('while speed and rpm are silent, the slower reads wait', async () => {
  const asked = [];
  const elm = { async pid(p) { asked.push(p); return null; }, async volts() { asked.push('ATRV'); return null; }, async dtcs() { asked.push('03'); return null; } };
  const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [0x05], useAtrv: true }, { fastMs: 2 });
  poller.start();
  await new Promise((r) => setTimeout(r, 60));
  poller.stop();
  assert.deepEqual([...new Set(asked)], [0x0D, 0x0C]);
});

test('engine off (rpm under 400): the plug voltage is read every tick for the battery check', async () => {
  const asked = [];
  let rpm = 0;
  const elm = {
    async pid(p) { asked.push(p); return { 0x0D: 0, 0x0C: rpm }[p] ?? null; },
    async volts() { asked.push('ATRV'); return 12.5; },
    async dtcs() { return { stored: [], pending: [], milOn: false }; },
  };
  const got = [];
  const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [], useAtrv: false }, {
    onEngineOffVolts: (v, at) => got.push([v, typeof at]),
    fastMs: 1000, crankMs: 5, slowMs: 100000, dtcMs: 100000,
  });
  poller.start();
  await new Promise((r) => setTimeout(r, 40));
  const whileOff = got.length;
  rpm = 800;
  await new Promise((r) => setTimeout(r, 30));
  poller.stop();
  assert.ok(whileOff >= 3, `ticks fast while the engine is off (${whileOff})`);
  assert.deepEqual(got[0], [12.5, 'number']);
  assert.ok(got.length <= whileOff + 1, 'stops once the engine runs');
});

test('no battery-check callback: no extra voltage reads', async () => {
  const asked = [];
  const elm = {
    async pid(p) { asked.push(p); return { 0x0D: 0, 0x0C: 0 }[p] ?? null; },
    async volts() { asked.push('ATRV'); return 12.5; },
    async dtcs() { return { stored: [], pending: [], milOn: false }; },
  };
  const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [], useAtrv: false }, { fastMs: 5, slowMs: 100000, dtcMs: 100000 });
  poller.start();
  await new Promise((r) => setTimeout(r, 25));
  poller.stop();
  assert.ok(!asked.includes('ATRV'));
});

test('silence means 5 s without an answer, not 5 quick engine-off ticks', async () => {
  // with the engine off the ticks come every 300 ms; a 1.5 s hiccup at ignition-on is not "engine off"
  let t = 0, silentAt = null;
  const elm = {
    async pid(p) { t += 150; return p === 0x0C && t < 200 ? 0 : null; }, // rpm 0 once, then nothing
    async volts() { return 12.4; },
    async dtcs() { return { stored: [], pending: [], milOn: false }; },
  };
  const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [], useAtrv: false }, {
    onSilent: () => { silentAt = t; }, onEngineOffVolts: () => {}, now: () => t, fastMs: 1, crankMs: 1,
  });
  poller.start();
  await new Promise((r) => setTimeout(r, 300));
  poller.stop();
  assert.ok(silentAt !== null && silentAt >= 5000, `declared silent at ${silentAt} ms`);
});

test('gearbox temperature: tried once per drive, then read with the slow readings only if it answered', async () => {
  const make = (answer) => {
    const asked = [];
    const elm = {
      isCan: true,
      async pid(p) { return { 0x0D: 50, 0x0C: 1500 }[p] ?? null; },
      async volts() { return 14.1; },
      async dtcs() { return { stored: [], pending: [], milOn: false }; },
      async gearTemp() { asked.push('gear'); return answer; },
    };
    return { asked, elm };
  };
  for (const [answer, times] of [[null, 1], [85, 2]]) {
    const { asked, elm } = make(answer);
    const readings = {};
    const poller = new Poller(elm, { fast: [0x0D, 0x0C], slow: [], trims: [], useAtrv: false }, {
      onReading: (k, v) => { readings[k] = v; }, fastMs: 5, slowMs: 10, dtcMs: 1000,
    });
    poller.start();
    await new Promise((r) => setTimeout(r, 28));
    poller.stop();
    assert.equal(asked.length >= times && (answer === null ? asked.length === 1 : true), true, `${answer}: ${asked.length}`);
    assert.equal(readings.gear, answer === null ? undefined : 85);
  }
});
