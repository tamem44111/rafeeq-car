// Small JSON storage on the phone (Bluefy's localStorage), every key prefixed "rafeeq.".
// The demo (index.html?demo) reads the owner's values but keeps its own writes in memory,
// so its pretend fault codes, battery checks and kilometres never land in his real data.
const PREFIX = 'rafeeq.';
const demo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
const memory = new Map(); // demo only: key → JSON text

export function get(key, fallback) {
  try {
    if (demo && memory.has(key)) return JSON.parse(memory.get(key));
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** @returns {boolean} false if it could not be saved (storage full or blocked) */
export function set(key, value) {
  try {
    if (demo) { memory.set(key, JSON.stringify(value)); return true; }
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
