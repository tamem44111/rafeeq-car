import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeLink } from './fake-link.js';
import { Elm } from '../js/elm.js';

const OK = 'OK\r\r>';

test('splitChunksJoin: an answer in pieces is joined', async () => {
  const elm = new Elm(new FakeLink({ '010D': ['41 0', 'D 3C\r', '\r>'] }));
  assert.equal(await elm.pid(0x0D), 60);
});

test('one command at a time, in call order', async () => {
  const link = new FakeLink({ '010D': '41 0D 3C\r\r>', '010C': '41 0C 1A F8\r\r>' });
  const elm = new Elm(link);
  const [speed, rpm] = await Promise.all([elm.pid(0x0D), elm.pid(0x0C)]);
  assert.deepEqual(link.written, ['010D\r', '010C\r']);
  assert.equal(speed, 60);
  assert.equal(rpm, 1726);
});

test('a timeout rejects, and the next command still works', async () => {
  const elm = new Elm(new FakeLink({ '010D': '41 0D 3C\r\r>' }), { timeoutMs: 50 });
  await assert.rejects(elm.send('0105'), /TIMEOUT/);
  assert.equal(await elm.pid(0x0D), 60);
});

test('an answer for a different reading is not used', async () => {
  const elm = new Elm(new FakeLink({ '010C': '41 0D 3C\r\r>' }));
  assert.equal(await elm.pid(0x0C), null);
});

test('NO DATA gives null', async () => {
  const elm = new Elm(new FakeLink({ '015C': 'NO DATA\r\r>' }));
  assert.equal(await elm.pid(0x5C), null);
});

test('init finds the protocol and the supported readings', async () => {
  const link = new FakeLink({
    ATZ: '\r\rELM327 v1.5\r\r>', ATE0: OK, ATL0: OK, ATS0: OK, ATH0: OK, ATAT1: OK, ATSP0: OK,
    '0100': 'SEARCHING...\r41 00 BE 3F A8 13\r\r>', '0120': '41 20 80 00 00 00\r\r>', ATDPN: 'A6\r\r>',
  });
  const r = await new Elm(link).init();
  assert.equal(r.protocol, 'A6');
  assert.equal(r.isCan, true);
  assert.ok(r.supported.includes(0x0D) && r.supported.includes(0x21));
  assert.ok(!link.written.includes('0140\r'), 'stops when the bitmap does not list the next one');
});

test('init joins the readings of two computers', async () => {
  const link = new FakeLink({
    ATZ: 'ELM327 v1.5\r\r>', ATE0: OK, ATL0: OK, ATS0: OK, ATH0: OK, ATAT1: OK, ATSP0: OK,
    '0100': '41 00 80 00 00 00\r41 00 00 00 00 01\r\r>', '0120': '41 20 00 00 00 00\r\r>', ATDPN: '3\r\r>',
  });
  const r = await new Elm(link).init();
  assert.deepEqual(r.supported, [0x01, 0x20]);
  assert.equal(r.isCan, false);
});

test('init explains a car that does not answer', async () => {
  const link = new FakeLink({
    ATZ: 'ELM327 v1.5\r\r>', ATE0: OK, ATL0: OK, ATS0: OK, ATH0: OK, ATAT1: OK, ATSP0: OK,
    '0100': 'SEARCHING...\rUNABLE TO CONNECT\r\r>',
  });
  await assert.rejects(new Elm(link).init(), /NO_CONNECT/);
});

test('dtcs reads stored, pending and the check-engine light', async () => {
  const elm = new Elm(new FakeLink({ '0101': '41 01 81 07 E5 00\r\r>', '03': '43 01 01 33\r\r>', '07': '47 00\r\r>' }));
  const r = await elm.dtcs();
  assert.deepEqual({ ...r, monitors: undefined }, { stored: ['P0133'], pending: [], milOn: true, monitors: undefined });
  assert.ok(r.monitors.supported.includes('catalyst'));
});

test('volts from ATRV', async () => {
  const elm = new Elm(new FakeLink({ ATRV: '14.2V\r\r>' }));
  assert.equal(await elm.volts(), 14.2);
});

const STATUS = '41 01 81 07 E5 00\r\r>'; // light on, codes present

test('a failed code read is an error, not "no codes"', async () => {
  const elm = new Elm(new FakeLink({ '0101': STATUS, '03': 'CAN ERROR\r\r>', '07': 'STOPPED\r\r>' }));
  await assert.rejects(elm.dtcs());
});

test('NO DATA for codes means none', async () => {
  const elm = new Elm(new FakeLink({ '0101': STATUS, '03': 'NO DATA\r\r>', '07': 'NO DATA\r\r>' }));
  const r = await elm.dtcs();
  assert.deepEqual([r.stored, r.pending, r.milOn], [[], [], true]);
  assert.deepEqual(r.monitors.incomplete, []);
});

test('no status answer, no code list', async () => {
  const elm = new Elm(new FakeLink({ '0101': 'NO DATA\r\r>', '03': '43 00\r\r>', '07': '47 00\r\r>' }));
  await assert.rejects(elm.dtcs());
});

test('a codes answer with the wrong mode byte is an error', async () => {
  const elm = new Elm(new FakeLink({ '0101': STATUS, '03': '41 01 81 07 E5 00\r\r>', '07': '47 00\r\r>' }));
  await assert.rejects(elm.dtcs());
});

/** A link whose answers come after a set delay, to make an answer arrive late. */
class TimedLink {
  constructor(script) { this.script = script; this.l = []; this.written = []; }
  onData(cb) { this.l.push(cb); }
  onDisconnect() {}
  close() {}
  async write(t) {
    this.written.push(t);
    const a = this.script[t];
    if (!a) return;
    setTimeout(() => this.l.forEach((cb) => cb(a[1])), a[0]);
  }
}

test('a late answer after a timeout is not taken for the next command', async () => {
  const link = new TimedLink({ '0146': [55, '41 46 40\r\r>'], '0101': [20, STATUS], '03': [20, '43 00\r\r>'], '07': [20, '47 00\r\r>'] });
  const elm = new Elm(link, { timeoutMs: 50, settleMs: 100 });
  const late = elm.pid(0x46).catch((e) => e.message);
  const codes = await elm.dtcs();
  assert.equal(await late, 'TIMEOUT');
  assert.deepEqual([codes.stored, codes.pending, codes.milOn], [[], [], true]);
});

test('text with no command waiting is dropped', () => {
  const elm = new Elm(new FakeLink());
  elm.onData('41 0D 3C\r\r>');
  assert.equal(elm.buffer, '');
});

test('a plug that says nothing at all is told apart from a car that is off', async () => {
  const elm = new Elm(new FakeLink({}), { timeoutMs: 20, settleMs: 1 });
  await assert.rejects(elm.init(), /PLUG_SILENT/);
});

test('init uses a known protocol directly (a car that is off answers fast), and reports the digit', async () => {
  const link = new FakeLink({
    ATZ: '\r\rELM327 v1.5\r\r>', ATE0: OK, ATL0: OK, ATS0: OK, ATH0: OK, ATAT1: OK, ATSP6: OK,
    '0100': '41 00 BE 3F A8 13\r\r>', '0120': '41 20 00 00 00 00\r\r>', ATDPN: '6\r\r>',
  });
  const r = await new Elm(link).init({ protocol: '6' });
  assert.ok(link.written.includes('ATSP6\r') && !link.written.includes('ATSP0\r'));
  assert.equal(r.protocolDigit, '6');
  assert.equal(r.isCan, true);
});

test('init ignores a stored protocol that is not a protocol digit', async () => {
  const link = new FakeLink({
    ATZ: '\r\rELM327 v1.5\r\r>', ATE0: OK, ATL0: OK, ATS0: OK, ATH0: OK, ATAT1: OK, ATSP0: OK,
    '0100': '41 00 BE 3F A8 13\r\r>', '0120': '41 20 00 00 00 00\r\r>', ATDPN: 'A6\r\r>',
  });
  const r = await new Elm(link).init({ protocol: '6; ATMA' });
  assert.ok(link.written.includes('ATSP0\r'));
  assert.equal(r.protocolDigit, '6');
});
