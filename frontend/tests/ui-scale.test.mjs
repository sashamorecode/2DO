import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

// Illustrations are drawn to their own geometry.
const artwork = /Celebration|SantaSleigh|Snowfall|ChristmasArtwork/;
const raw = /\b(borderRadius|fontSize|(?:row|column)?[gG]ap|(?:padding|margin)\w*): -?(?!0\b)\d+|\bfontWeight: '(?!600|700|800)\d+'|\bborderWidth: (?![12]\b)[\d.]+|\bborderWidth: 1\.\d/;

test('screens and components take shape, spacing and type from constants/layout', () => {
  const offences = globSync('{app,components}/**/*.tsx')
    .filter((file) => !artwork.test(file))
    .flatMap((file) => readFileSync(file, 'utf8').split('\n')
      .flatMap((line, index) => raw.test(line) && !line.includes('ui-scale:') ? `${file}:${index + 1} ${line.trim()}` : []));
  assert.deepEqual(offences, []);
});
