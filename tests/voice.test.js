import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { CLIP_IDS, clipPath } from '../js/sound.js';
import { readSw } from '../tools/sw-version.mjs';

const root = new URL('../', import.meta.url);
const alertIds = [...new Set([...readFileSync(new URL('js/alerts.js', root), 'utf8').matchAll(/id: '([A-Z_]+)'/g)].map((m) => m[1]))];

test('every alert has a recorded line', () => {
  assert.deepEqual([...CLIP_IDS].sort(), alertIds.sort());
});

test('every line exists in Arabic and English, and is kept offline', () => {
  const lines = JSON.parse(readFileSync(new URL('tools/voice-lines.json', root), 'utf8'));
  const cached = readSw().files;
  for (const lang of ['ar', 'en']) {
    for (const id of CLIP_IDS) {
      const path = clipPath(id, lang);
      assert.ok(statSync(new URL(path, root)).size > 1000, path);
      assert.ok(lines.lines[lang][id], `text for ${lang} ${id}`);
      assert.ok(cached.includes(path), `${path} in sw.js`);
    }
  }
});
