import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planPolling, Poller } from '../js/poller.js';

test('planSkipsUnsupported', () => {
  assert.deepEqual(planPolling([0x0C, 0x0D, 0x05, 0x42]), { fast: [0x0D, 0x0C], slow: [0x05, 0x42], useAtrv: false });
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
