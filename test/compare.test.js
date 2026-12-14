import test from 'node:test';
import assert from 'node:assert/strict';
import { groupBy, thirds, compareGroups } from '../public/js/lib/compare.js';

test('groupBy merges small groups into Other and says which', () => {
  const rows = [
    ...Array.from({ length: 6 }, () => ({ k: 'a', v: 1 })),
    { k: 'b', v: 2 }, { k: 'c', v: 3 },
  ];
  const g = groupBy(rows, (r) => r.k, (r) => r.v, { minN: 5 });
  assert.deepEqual(g.map((x) => x.label), ['a', 'Other']);
  assert.deepEqual(g[1].merged.sort(), ['b', 'c']);
  assert.equal(g[1].values.length, 2);
});

test('thirds split by the key and keep the count', () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({ k: i, v: i * 10 }));
  const t = thirds(rows, (r) => r.k, (r) => r.v);
  assert.deepEqual(t.map((x) => x.values.length), [3, 3, 3]);
  assert.deepEqual(t[0].values, [0, 10, 20]);
});

test('similar groups give no clear difference, separated groups give a clear one', () => {
  const noise = (n, off) => Array.from({ length: n }, (_, i) => off + ((i * 37) % 11));
  const same = compareGroups([{ label: 'x', values: noise(25, 0) }, { label: 'y', values: noise(25, 1) }]);
  assert.equal(same.verdict, 'none');
  const apart = compareGroups([{ label: 'x', values: noise(25, 0) }, { label: 'y', values: noise(25, 40) }]);
  assert.equal(apart.verdict, 'clear');
  assert.equal(apart.rows[0].n, 25);
});

test('groups with fewer than three tokens are not tested', () => {
  const r = compareGroups([{ label: 'x', values: [1, 2] }, { label: 'y', values: [3] }]);
  assert.equal(r.verdict, 'too-few');
});

test('several groups: two large groups with clearly different medians give a clear verdict', () => {
  const mk = (n, base) => Array.from({ length: n }, (_, i) => base + ((i * 37) % 13) / 2);
  const r = compareGroups([
    { label: 'pump', values: mk(291, 1) }, { label: 'raydium', values: mk(257, 8) },
    { label: 'pumpswap', values: mk(74, 1) }, { label: 'dbc', values: mk(43, 8) }, { label: 'meteora', values: mk(32, 4) }, { label: 'Other', values: mk(74, 4) },
  ]);
  assert.equal(r.verdict, 'clear');
  assert.equal(r.rows[0].n, 291);
});
