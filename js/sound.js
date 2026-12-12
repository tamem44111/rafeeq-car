// Beeps and spoken alerts. The spoken lines are recorded clips (audio/<lang>/<ID>.mp3, made by
// tools/make-voice.py); the phone's own voice reads the banner only if a clip is missing.
// iOS only allows sound after a tap, so unlock() runs on the Connect tap.

export const CLIP_IDS = ['COOLANT_HIGH', 'HEAT_RISING', 'CHARGING', 'BATTERY_WEAK', 'FUEL_LOW', 'SPEEDING', 'SPEEDING_IFTAR', 'NEW_DTC', 'MIL_ON', 'GEAR_HOT'];
export const clipPath = (id, lang) => `audio/${lang}/${id}.mp3`;

let ctx = null;
const clips = {};               // 'ar/COOLANT_HIGH' → decoded sound
let queue = Promise.resolve();  // one line at a time, in order

export function unlock() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
    loadClips();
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

/** Decodes every clip once, in both languages, so a language switch needs nothing new. */
function loadClips() {
  for (const lang of ['ar', 'en']) {
    for (const id of CLIP_IDS) {
      const key = `${lang}/${id}`;
      if (clips[key]) continue;
      clips[key] = fetch(clipPath(id, lang))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((data) => new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail)))
        .catch(() => { delete clips[key]; return null; }); // fetched again next time; meanwhile the phone's voice
    }
  }
}

/** Says an alert's recorded line after any line already playing (several alerts are all heard). */
export function play(id, lang, fallbackText) {
  queue = queue.then(async () => {
    const buffer = ctx ? await clips[`${lang}/${id}`] : null;
    if (!buffer) {
      say(fallbackText, lang);
      if (ctx) loadClips(); // a clip that failed (weak signal) is tried again for the next alert
      return;
    }
    ctx.resume();
    await new Promise((done) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.onended = done;
      setTimeout(done, buffer.duration * 1000 + 500); // in case 'ended' never comes
      src.start();
    });
  }).catch(() => {});
}

/** The phone's own voice, after anything it is already saying. */
export function say(text, lang) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
  const voices = speechSynthesis.getVoices();
  const v = voices.find((x) => x.lang === u.lang) || voices.find((x) => x.lang.toLowerCase().startsWith(lang));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
