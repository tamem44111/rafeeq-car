// Small JSON storage on the phone (Bluefy's localStorage), every key prefixed "rafeeq.".
const PREFIX = 'rafeeq.';

export function get(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** @returns {boolean} false if it could not be saved (storage full or blocked) */
export function set(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
