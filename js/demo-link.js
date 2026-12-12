// A pretend plug for trying the screen without a car (open index.html?demo).
// It answers like an ELM327 on a CAN car: engine off, a start, then speed and rpm that change.

const OK = 'OK\r\r>';
const hex = (n, len = 2) => Math.round(n).toString(16).toUpperCase().padStart(len, '0');

export function createDemoLink() {
  const listeners = [];
  const t0 = Date.now();
  const answer = (cmd) => {
    const s = (Date.now() - t0) / 1000;
    // engine off for 4 s (12.5 V), cranks for 1.5 s (10.4 V), then drives off after 8 s
    const phase = s < 4 ? 'off' : s < 5.5 ? 'crank' : 'run';
    const speed = s < 8 ? 0 : 50 * (1 - Math.cos((s - 8) / 9));
    const rpm = phase === 'off' ? 0 : phase === 'crank' ? 200 : speed < 3 ? 750 : 900 + speed * 22;
    if (cmd === 'ATZ') return '\r\rELM327 v1.5\r\r>';
    if (cmd.startsWith('AT') && cmd !== 'ATDPN' && cmd !== 'ATRV') return OK;
    switch (cmd) {
      case 'ATDPN': return 'A6\r\r>';
      case 'ATRV': return `${phase === 'off' ? '12.5' : phase === 'crank' ? '10.4' : '14.3'}V\r\r>`;
      case '0100': return '41 00 9F BB 80 11\r\r>';           // 01 04 05 06 07 08 09 0B 0C 0D 0F 10 11 1C 20
      case '0106': return '41 06 82\r\r>';                   // fuel trims: a healthy engine, about +2 %
      case '0107': return '41 07 84\r\r>';
      case '0108': return '41 08 81\r\r>';
      case '0109': return '41 09 83\r\r>';
      case '221E1C': return '62 1E 1C 05 50\r\r>';            // gearbox 85 °C
      case '0120': return '41 20 80 03 00 01\r\r>';           // 21 2F 30 40
      case '0140': return '41 40 44 00 00 10\r\r>';           // 42 46 5C
      case '010D': return `41 0D ${hex(speed)}\r\r>`;
      case '010C': { const v = rpm * 4; return `41 0C ${hex(v >> 8)} ${hex(v & 0xff)}\r\r>`; }
      case '0105': return `41 05 ${hex(40 + Math.min(92, 60 + s))}\r\r>`;
      case '0142': return '41 42 37 A0\r\r>';
      case '012F': return `41 2F ${hex(52 * 2.55)}\r\r>`;
      case '015C': return `41 5C ${hex(40 + 88)}\r\r>`;
      case '0146': return `41 46 ${hex(40 + 24)}\r\r>`;
      case '0101': return '41 01 01 07 E5 00\r\r>';
      case '03': return '43 00\r\r>';
      case '07': return '47 01 04 20\r\r>';                   // one pending code: P0420
      default: return 'NO DATA\r\r>';
    }
  };
  return {
    device: null,
    demo: true,
    async write(text) {
      const reply = answer(text);
      setTimeout(() => listeners.forEach((cb) => cb(reply)), 15);
    },
    onData(cb) { listeners.push(cb); },
    onDisconnect() {},
    close() {},
  };
}
