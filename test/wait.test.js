import test from 'node:test';
import assert from 'node:assert/strict';
import { joinNewWithSolana, originFlag, earliestPool, waitBetween, isoToSec, isLaunchpad, quarterOf } from '../public/js/lib/wait.js';

test('join keeps only Solana tokens of the new list and their mint', () => {
  const newList = [
    { id: 'a', name: 'A', symbol: 'a', activated_at: 1000 },
    { id: 'b', name: 'B', symbol: 'b', activated_at: 2000 },
    { id: 'c', name: 'C', symbol: 'c', activated_at: 3000 },
  ];
  const coins = [
    { id: 'a', platforms: { solana: 'MintA' } },
    { id: 'b', platforms: { ethereum: '0x1' } },
    { id: 'c', platforms: { solana: 'MintC', base: '0x2' } },
  ];
  const j = joinNewWithSolana(newList, coins);
  assert.deepEqual(j.map((x) => x.id), ['a', 'c']);
  assert.equal(j[0].mint, 'MintA');
  assert.deepEqual(j[1].otherChains, ['base']);
  assert.equal(j[0].listedAt, 1000);
});

test('origin flag catches other chains and wrapped names, not plain tokens', () => {
  assert.match(originFlag({ name: 'X', otherChains: ['base'] }), /also on base/);
  assert.ok(originFlag({ name: 'Wrapped Foo', id: 'wrapped-foo' }));
  assert.ok(originFlag({ name: 'Foo (Wormhole)' }));
  assert.equal(originFlag({ name: 'Bayla', id: 'bayla', otherChains: [] }), null);
});

test('earliest pool ignores pools without a time', () => {
  const p = earliestPool([{ address: 'x', createdAt: null }, { address: 'y', createdAt: 50 }, { address: 'z', createdAt: 20 }]);
  assert.equal(p.address, 'z');
  assert.equal(earliestPool([{ createdAt: null }]), null);
});

test('wait is listing minus first pool, and a negative wait is kept as negative', () => {
  const w = waitBetween(1000, 1000 + 86400 * 3);
  assert.equal(w.days, 3);
  assert.equal(w.negative, false);
  const n = waitBetween(5000, 1000);
  assert.equal(n.negative, true);
  assert.ok(n.seconds < 0);
  assert.equal(waitBetween(1000, 1500).sameHour, true);
});

test('isoToSec and quarter', () => {
  assert.equal(isoToSec('2026-08-07T16:42:29Z'), 1786120949);
  assert.equal(isoToSec(null), null);
  assert.equal(isoToSec('nonsense'), null);
  assert.equal(quarterOf(Date.UTC(2025, 6, 1) / 1000), '2025 Q3');
});

test('launchpad exchanges by id', () => {
  assert.equal(isLaunchpad('pump-fun'), true);
  assert.equal(isLaunchpad('raydium'), false);
  assert.equal(isLaunchpad(null), false);
});

import { parsePool } from '../public/js/lib/pools.js';
test('parsePool reads the fields the study needs', () => {
  const p = parsePool({ attributes: { address: 'P', name: 'A / SOL', pool_created_at: '2026-08-07T16:42:29Z', reserve_in_usd: '35477.2', volume_usd: { h24: '12.5' } }, relationships: { dex: { data: { id: 'pumpswap' } }, quote_token: { data: { id: 'solana_So11' } }, base_token: { data: { id: 'solana_Mint' } } } });
  assert.equal(p.dex, 'pumpswap');
  assert.equal(p.createdAt, 1786120949);
  assert.equal(p.reserveUsd, 35477.2);
  assert.equal(p.quote, 'So11');
  assert.equal(p.base, 'Mint');
  assert.equal(parsePool({}).createdAt, null);
});
