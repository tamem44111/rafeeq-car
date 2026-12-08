import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { if (v.length > 1000) throw new Error('QuotaExceededError'); mem.set(k, String(v)); },
  removeItem: (k) => mem.delete(k),
};
const store = await import('../js/store.js');

test('values are saved as JSON under the rafeeq. prefix', () => {
  store.set('lang', 'ar');
  assert.equal(mem.get('rafeeq.lang'), '"ar"');
  assert.equal(store.get('lang', 'en'), 'ar');
});

test('missing, broken or unsaveable values fall back quietly', () => {
  assert.equal(store.get('nothing', 5), 5);
  mem.set('rafeeq.broken', '{not json');
  assert.equal(store.get('broken', 'x'), 'x');
  assert.equal(store.set('big', 'a'.repeat(2000)), false);
});
