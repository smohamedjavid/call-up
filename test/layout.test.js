import test from 'node:test';
import assert from 'node:assert/strict';
import { logScale, linearScale, stackRows, timeTicks, niceTicks } from '../public/js/lib/layout.js';

test('log scale maps the ends and clamps', () => {
  const s = logScale(1, 100, 0, 200);
  assert.equal(s(1), 0);
  assert.equal(s(100), 200);
  assert.ok(Math.abs(s(10) - 100) < 1e-9);
  assert.equal(s(1000), 200);
  assert.ok(Math.abs(s.invert(100) - 10) < 1e-9);
});

test('linear scale', () => {
  const s = linearScale(0, 10, 100, 200);
  assert.equal(s(5), 150);
  assert.equal(s.invert(150), 5);
});

test('stacked marks never overlap within a row', () => {
  const xs = [10, 11, 12, 30, 31, 100, 10.5, 12.5];
  const w = 8, gap = 2;
  const rows = stackRows(xs, w, gap);
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    if (rows[i] === rows[j]) assert.ok(Math.abs(xs[i] - xs[j]) >= w + gap - 1e-9, `${i} and ${j} overlap`);
  }
  assert.equal(rows[5], 0);
});

test('time ticks keep a minimum gap', () => {
  const s = logScale(0.25, 400, 0, 600);
  const t = timeTicks(s, 70);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].x - t[i - 1].x >= 70);
  assert.ok(t.length >= 3);
});

test('nice ticks', () => {
  assert.deepEqual(niceTicks(0, 10, 5), [0, 2, 4, 6, 8, 10]);
});
