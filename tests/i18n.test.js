import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { STRINGS, t } from '../js/i18n.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('en and ar have the same keys', () => {
  assert.deepEqual(Object.keys(STRINGS.ar).sort(), Object.keys(STRINGS.en).sort());
});

test('no string is empty', () => {
  for (const lang of ['en', 'ar']) {
    for (const [k, v] of Object.entries(STRINGS[lang])) assert.ok(typeof v === 'string' && v.trim(), `${lang}.${k} is empty`);
  }
});

test("t('missing','ar') returns the key", () => {
  assert.equal(t('missing', 'ar'), 'missing');
});

test('t fills {vars}', () => {
  assert.equal(t('inMin', 'en', { m: 7 }), 'in 7 min');
});

test('every key the page and the scripts use exists', () => {
  const used = new Set();
  for (const m of read('index.html').matchAll(/data-t(?:-label)?="([^"]+)"/g)) used.add(m[1]);
  for (const f of readdirSync(new URL('js/', root)).filter((n) => n.endsWith('.js'))) {
    for (const m of read('js/' + f).matchAll(/\btr\('([^']+)'\s*[,)]/g)) used.add(m[1]);
  }
  const missing = [...used].filter((k) => !(k in STRINGS.en));
  assert.deepEqual(missing, []);
});

test('no Arabic string starts with a Latin letter', () => {
  const bad = Object.entries(STRINGS.ar).filter(([, v]) => /^[A-Za-z]/.test(v)).map(([k]) => k);
  assert.deepEqual(bad, []);
});
