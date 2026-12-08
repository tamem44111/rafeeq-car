import { test } from 'node:test';
import assert from 'node:assert/strict';

// A stand-in for the browser's audio: records which clips were played.
const played = [];
class FakeContext {
  constructor() { this.destination = {}; this.currentTime = 0; }
  resume() {}
  createBuffer() { return {}; }
  createBufferSource() {
    const src = { connect() {}, start() { if (src.buffer.name) played.push(src.buffer.name); setTimeout(() => src.onended && src.onended(), 1); } };
    return src;
  }
  createOscillator() { return { frequency: {}, connect: (g) => g, start() {}, stop() {} }; }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (d) => d }; }
  decodeAudioData(data, ok) { ok({ name: data.name, duration: 0.01 }); }
}

let failOnce = new Set(['audio/ar/CHARGING.mp3']);
globalThis.window = globalThis;
globalThis.AudioContext = FakeContext;
globalThis.fetch = async (path) => {
  if (failOnce.has(path)) { failOnce.delete(path); throw new Error('network'); }
  return { ok: true, arrayBuffer: async () => ({ name: path }) };
};

const sound = await import('../js/sound.js');
const settle = () => new Promise((r) => setTimeout(r, 20));

test('a clip that failed to load is fetched again, so the next alert has its voice', async () => {
  sound.unlock();
  await settle();
  sound.play('CHARGING', 'ar', 'fallback');
  await settle();
  assert.deepEqual(played, [], 'first time: no clip yet');
  sound.play('CHARGING', 'ar', 'fallback');
  await settle();
  assert.deepEqual(played, ['audio/ar/CHARGING.mp3']);
});
