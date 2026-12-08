import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cacheName, readSw } from '../tools/sw-version.mjs';

const root = new URL('../', import.meta.url);

test('sw.js lists only files that exist', () => {
  const { files } = readSw();
  for (const f of files.filter((f) => f !== './')) assert.ok(existsSync(new URL(f, root)), `${f} is missing`);
});

test('sw.js lists every app file the page needs offline', () => {
  const { files } = readSw();
  const js = readdirSync(new URL('js/', root)).filter((n) => n.endsWith('.js') && n !== 'spike.js').map((n) => 'js/' + n);
  for (const f of ['./', 'index.html', 'css/app.css', 'data/dtc.json', 'manifest.json', ...js]) assert.ok(files.includes(f), `${f} is not cached`);
});

test('the cache name changes whenever a cached file changes', () => {
  const { cache, files } = readSw();
  assert.equal(cache, cacheName(files), 'run: node tools/sw-version.mjs');
});

test('manifest.json is valid and landscape', () => {
  const m = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));
  assert.equal(m.name, 'Rafeeq');
  assert.equal(m.orientation, 'landscape');
  assert.equal(m.start_url, './');
});

test('the offline copy is fetched past any web cache', () => {
  assert.match(readSw().text, /'\?v=' \+ CACHE/);
});
