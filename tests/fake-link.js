// A scripted stand-in for the BLE link: each command maps to the chunks the "plug" sends back.
export class FakeLink {
  constructor(script = {}) {
    this.script = script;   // { '010D': ['41 0', 'D 3C\r', '\r>'] } or { '010D': '41 0D 3C\r\r>' }
    this.written = [];
    this.listeners = [];
    this.device = { name: 'FAKE' };
  }
  onData(cb) { this.listeners.push(cb); }
  onDisconnect() {}
  close() {}
  async write(text) {
    this.written.push(text + '\r');
    const answer = this.script[text];
    if (answer === undefined) return;          // no answer: the caller times out
    const chunks = Array.isArray(answer) ? answer : [answer];
    for (const c of chunks) {
      await new Promise((r) => setTimeout(r, 1));
      this.listeners.forEach((cb) => cb(c));
    }
  }
}
