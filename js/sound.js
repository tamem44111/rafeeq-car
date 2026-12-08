// Beeps (Web Audio) and spoken alerts (speechSynthesis). iOS only allows sound after a tap,
// so unlock() runs on the Connect tap.

let ctx = null;

export function unlock() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* no audio: alerts stay visual */ }
  try {
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  } catch { /* no speech */ }
}

// level 1: one low beep, 2: two, 3: three high, fast beeps
const PATTERNS = { 1: [[660, 0]], 2: [[880, 0], [880, 0.25]], 3: [[1040, 0], [1040, 0.18], [1040, 0.36]] };

export function beep(level) {
  if (!ctx) return;
  ctx.resume();
  for (const [freq, at] of PATTERNS[level] || PATTERNS[2]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    const start = ctx.currentTime + at;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.5, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
    o.connect(g).connect(ctx.destination);
    o.start(start);
    o.stop(start + 0.16);
  }
}

/** Speaks after anything already queued (several alerts at once are all heard). */
export function say(text, lang) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
  const voices = speechSynthesis.getVoices();
  const v = voices.find((x) => x.lang === u.lang) || voices.find((x) => x.lang.toLowerCase().startsWith(lang));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
