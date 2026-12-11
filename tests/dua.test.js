import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showDua, fitFont } from '../js/dua.js';

const base = { live: true, tripMoved: false, dismissed: false, enabled: true };

test('the riding dua shows when the car is connected and has not moved yet', () => {
  assert.equal(showDua(base), true);
});

test('it goes once the car moves, when tapped away, when turned off, or with no car', () => {
  assert.equal(showDua({ ...base, tripMoved: true }), false);
  assert.equal(showDua({ ...base, dismissed: true }), false);
  assert.equal(showDua({ ...base, enabled: false }), false);
  assert.equal(showDua({ ...base, live: false }), false);
});

import { readFileSync } from 'node:fs';

test('the card has the full riding dua (Ali\'s hadith, as in Hisn al-Muslim)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const text = html.match(/<p class="dua-text"[^>]*>([^<]*)<\/p>/)[1];
  const count = (s) => text.split(s).length - 1;
  assert.ok(text.startsWith('بِسْمِ اللهِ، وَالْحَمْدُ لِلهِ،'));
  assert.ok(text.includes('وَإِنَّا إِلَى رَبِّنَا لَمُنْقَلِبُونَ'));
  assert.equal(count('الْحَمْدُ لِلهِ'), 4, 'once at the start, then three times');
  assert.equal(count('اللهُ أَكْبَرُ'), 3);
  assert.ok(text.endsWith('سُبْحَانَكَ اللَّهُمَّ إِنِّي ظَلَمْتُ نَفْسِي فَاغْفِرْ لِي، فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ'));
});

test('the dua text gets the largest size that fits, never below the smallest', () => {
  assert.equal(fitFont((px) => px <= 27, 40, 16), 27);
  assert.equal(fitFont(() => true, 40, 16), 40);
  assert.equal(fitFont(() => false, 40, 16), 16, 'too small a screen: smallest size, the card scrolls');
});
