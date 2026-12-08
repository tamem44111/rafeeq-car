// Keeps sw.js's cache name in step with the files it caches: the name is a hash of
// their contents, so any change gives phones a fresh copy. Run after every change:
//   node tools/sw-version.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const SW = new URL('sw.js', root);

export function readSw() {
  const text = readFileSync(SW, 'utf8');
  const cache = (text.match(/const CACHE = '([^']+)';/) || [])[1];
  const list = (text.match(/const FILES = \[([\s\S]*?)\];/) || [])[1] || '';
  const files = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  return { text, cache, files };
}

export function cacheName(files) {
  const h = createHash('sha256');
  for (const f of [...files].sort()) {
    if (f === './') continue;
    h.update(f + '\0');
    h.update(readFileSync(new URL(f, root)));
  }
  return 'rafeeq-' + h.digest('hex').slice(0, 10);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { text, files } = readSw();
  const name = cacheName(files);
  writeFileSync(SW, text.replace(/const CACHE = '[^']*';/, `const CACHE = '${name}';`));
  console.log(name);
}
