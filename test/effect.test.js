import test from 'node:test';
import assert from 'node:assert/strict';
import { volumeMap, closeMap, sumOver, indexAround, pathSummary } from '../public/js/lib/effect.js';

const D = 86400;

test('volumeMap sums pools and fills missing days with zero', () => {
  const a = [[0, 1, 1, 1, 1, 10], [2 * D, 1, 1, 1, 1, 5]];
  const b = [[0, 1, 1, 1, 1, 1]];
  const m = volumeMap([a, b], D, 0, 3 * D);
  assert.equal(m.get(0), 11);
  assert.equal(m.get(D), 0);
  assert.equal(m.get(2 * D), 5);
  assert.equal(m.size, 4);
});

test('closeMap skips zero and missing prices', () => {
  const m = closeMap([[0, 1, 1, 1, 2, 0], [D, 1, 1, 1, 0, 0], [2 * D, 1, 1, 1, 3, 0]], D);
  assert.deepEqual([...m.keys()], [0, 2 * D]);
});

test('sumOver is null when a bucket is missing', () => {
  const m = new Map([[0, 1], [D, 2]]);
  assert.equal(sumOver(m, 0, D, 0, 1), 3);
  assert.equal(sumOver(m, 0, D, 0, 2), null);
});

test('indexAround indexes to the base and leaves out missing days', () => {
  const m = new Map([[-D, 50], [0, 100], [D, 300]]);
  const idx = indexAround(m, 0, D, -2, 2, 100);
  assert.deepEqual(idx, { '-1': 0.5, 0: 1, 1: 3 });
  assert.deepEqual(indexAround(m, 0, D, -1, 1, 0), {});
});

test('pathSummary reports the count behind every point and hides spread when thin', () => {
  const rows = pathSummary([{ 0: 1, 1: 2 }, { 0: 1, 1: 4 }, { 0: 1 }, { 0: 1 }, { 0: 1 }], 0, 1);
  assert.equal(rows[0].n, 5);
  assert.equal(rows[0].median, 1);
  assert.equal(rows[1].n, 2);
  assert.equal(rows[1].median, 3);
  assert.equal(rows[1].q1, null);
  assert.ok(rows[0].q1 !== null);
});
