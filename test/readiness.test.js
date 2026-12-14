import test from 'node:test';
import assert from 'node:assert/strict';
import { readinessRows, infoFields, infoCount } from '../public/js/lib/readiness.js';

const cohort = Array.from({ length: 20 }, (_, i) => (i + 1) * 100);

test('a value is placed against the middle half of the cohort', () => {
  const [low, mid, high] = readinessRows([
    { key: 'a', value: 50, cohort }, { key: 'b', value: 1000, cohort }, { key: 'c', value: 5000, cohort },
  ]);
  assert.equal(low.band, 'below');
  assert.equal(mid.band, 'inside');
  assert.equal(high.band, 'above');
  assert.equal(low.share, 0);
  assert.equal(high.share, 1);
  assert.equal(mid.n, 20);
});

test('too small a cohort or a missing value is unknown, never a guess', () => {
  assert.equal(readinessRows([{ value: 5, cohort: [1, 2] }])[0].band, 'unknown');
  assert.equal(readinessRows([{ value: NaN, cohort }])[0].band, 'unknown');
});

test('info fields read GeckoTerminal info', () => {
  const f = infoFields({ attributes: { websites: ['https://x.io'], twitter_handle: 'x', description: ' ', image_url: 'https://img/x.png' } });
  assert.deepEqual(f, { website: true, socials: true, description: false, image: true });
  assert.equal(infoCount(f), 3);
  assert.deepEqual(infoFields(null), { website: false, socials: false, description: false, image: false });
  assert.equal(infoFields({ websites: [null, ''], image_url: 'https://assets/missing.png' }).image, false);
});
