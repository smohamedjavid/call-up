import test from 'node:test';
import assert from 'node:assert/strict';
import { quantile, median, summarize, rankAmong, seededSample, bootstrapMedianCI, shuffleSpreadTest, mulberry32 } from '../public/js/lib/stats.js';

test('median of odd and even lists', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});

test('quantile interpolates and ignores non-numbers', () => {
  assert.equal(quantile([1, 2, 3, 4, 5], 0.25), 2);
  assert.equal(quantile([10, 20], 0.5), 15);
  assert.equal(quantile([1, NaN, null, 3], 0.5), 2);
  assert.equal(quantile([7], 0.9), 7);
});

test('summarize gives the spread, not only a centre', () => {
  const s = summarize([1, 2, 3, 4, 100]);
  assert.equal(s.n, 5);
  assert.equal(s.median, 3);
  assert.equal(s.min, 1);
  assert.equal(s.max, 100);
  assert.ok(s.q3 < s.max);
});

test('rankAmong counts below, equal and above', () => {
  const r = rankAmong([1, 2, 3, 4], 3);
  assert.deepEqual([r.below, r.equal, r.above], [2, 1, 1]);
  assert.equal(r.share, 0.625);
  assert.equal(rankAmong([], 1).share, null);
});

test('seededSample is repeatable and has no repeats', () => {
  const items = Array.from({ length: 100 }, (_, i) => i);
  const a = seededSample(items, 20, 5), b = seededSample(items, 20, 5), c = seededSample(items, 20, 6);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(new Set(a).size, 20);
  assert.equal(seededSample(items, 500, 1).length, 100);
});

test('mulberry32 stays in [0,1)', () => {
  const r = mulberry32(1);
  for (let i = 0; i < 1000; i++) { const x = r(); assert.ok(x >= 0 && x < 1); }
});

test('bootstrap interval contains the median of a tight sample', () => {
  const ci = bootstrapMedianCI([5, 5, 6, 6, 7, 7, 8, 8], { seed: 3 });
  assert.ok(ci[0] <= 6.5 && ci[1] >= 6.5);
  assert.equal(bootstrapMedianCI([1]), null);
});

test('shuffle test: same distributions give a large share, far apart give a small one', () => {
  const lo = Array.from({ length: 30 }, (_, i) => i % 10);
  const lo2 = Array.from({ length: 30 }, (_, i) => (i * 7) % 10);
  const hi = Array.from({ length: 30 }, (_, i) => 100 + (i % 10));
  assert.ok(shuffleSpreadTest([lo, lo2], { seed: 1 }).share > 0.2);
  assert.ok(shuffleSpreadTest([lo, hi], { seed: 1 }).share < 0.01);
  assert.equal(shuffleSpreadTest([lo], {}), null);
});

test('spread test is not fooled by small noisy groups: two big groups far apart are clear even beside small noisy ones', () => {
  const tail = (n, scale, off) => Array.from({ length: n }, (_, i) => off + scale * Math.exp(((i * 53) % 17) / 4 - 2)); // skewed, like waits
  const big1 = tail(300, 1, 0), big2 = tail(300, 1, 6);
  const small1 = tail(30, 6, 0), small2 = tail(30, 6, 1);
  const r = shuffleSpreadTest([big1, big2, small1, small2], { seed: 2 });
  assert.ok(r.share < 0.01, `share was ${r.share}`);
  // and the same four groups drawn from one pool are not flagged
  const pooled = tail(660, 1, 0);
  const parts = [pooled.filter((_, i) => i % 4 === 0), pooled.filter((_, i) => i % 4 === 1), pooled.filter((_, i) => i % 4 === 2).slice(0, 30), pooled.filter((_, i) => i % 4 === 3).slice(0, 30)];
  assert.ok(shuffleSpreadTest(parts, { seed: 2 }).share > 0.05);
});
