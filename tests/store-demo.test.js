import { test } from 'node:test';
import assert from 'node:assert/strict';

// The demo (index.html?demo) runs on the owner's phone: it may read his language and settings,
// but nothing it does may be saved over his real data (fault history, battery checks, km).
const mem = new Map([['rafeeq.lang', '"en"'], ['rafeeq.dtcHistory', '[]']]);
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => mem.delete(k),
};
globalThis.location = { search: '?demo' };
const store = await import('../js/store.js');

test('the demo reads the owner\'s values but never saves over them', () => {
  assert.equal(store.get('lang', 'ar'), 'en');
  store.set('dtcHistory', [{ code: 'P0420' }]);
  store.set('batteryChecks', [{ crankMin: 10.4 }]);
  store.set('kmSince', { key: 'x', km: 12 });
  assert.equal(mem.get('rafeeq.dtcHistory'), '[]');
  assert.equal(mem.has('rafeeq.batteryChecks'), false);
  assert.equal(mem.has('rafeeq.kmSince'), false);
  assert.deepEqual(store.get('dtcHistory', null), [{ code: 'P0420' }], 'the demo still sees its own values');
});
