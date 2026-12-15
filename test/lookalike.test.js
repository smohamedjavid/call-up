import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildWaitingRows, leftOutReason, lookalikeKey, MIN_LIQUIDITY_USD, MAX_TURNOVER } from '../public/js/lib/lookalike.js';

const t = (ticket, name, symbol, liquidityUsd, volumeH24, extra = {}) => ({ ticket, mint: `M${ticket}`, name, symbol, liquidityUsd, volumeH24, volume7d: volumeH24, ...extra });

test('tickets that share a name and symbol collapse into one row that says how many', () => {
  const q = [t(1, 'Brok', 'BROK', 5000, 10000), t(2, 'brok ', 'brok', 9000, 20000), t(3, 'Brok', 'BROK', 150, 900), t(4, 'Solo', 'SOLO', 4000, 8000)];
  const { rows, counts } = buildWaitingRows(q);
  const brok = rows.find((r) => r.name.trim().toLowerCase() === 'brok');
  assert.equal(brok.lookalikes, 3);
  assert.equal(brok.mint, 'M2', 'the row shows the member with most liquidity');
  assert.equal(rows.find((r) => r.name === 'Solo').lookalikes, 1);
  assert.equal(rows.length, 2);
  assert.deepEqual({ single: counts.single, sets: counts.sets, lookalike: counts.lookalike }, { single: 1, sets: 1, lookalike: 3 });
});

test('liquidity under $100 and implausible volume are left out, each ticket for one reason only', () => {
  assert.equal(MIN_LIQUIDITY_USD, 100);
  assert.equal(leftOutReason(t(1, 'a', 'a', 99, 5000)), 'liquidity');
  assert.equal(leftOutReason(t(1, 'a', 'a', 0, 5e6)), 'liquidity');
  assert.equal(leftOutReason(t(1, 'a', 'a', null, 5e6)), 'liquidity');
  assert.equal(leftOutReason(t(1, 'a', 'a', 100, 100 * MAX_TURNOVER)), null, 'exactly the limit is kept');
  assert.equal(leftOutReason(t(1, 'a', 'a', 100, 100 * MAX_TURNOVER + 1)), 'volume');
  assert.equal(leftOutReason(t(1, 'a', 'a', 50000, 60000)), null);
});

test('every ticket is counted exactly once, and a set where no member passes is left out whole', () => {
  const q = [t(1, 'Ghost', 'G', 0, 4e6), t(2, 'Ghost', 'G', 3, 5e6), t(3, 'Wash', 'W', 200, 9e6), t(4, 'Real', 'R', 20000, 40000), t(5, 'Twin', 'T', 900, 1000), t(6, 'Twin', 'T', 0, 6e6)];
  const { rows, counts } = buildWaitingRows(q);
  assert.deepEqual(rows.map((r) => r.name), ['Real', 'Twin']);
  assert.equal(rows[1].lookalikes, 2);
  assert.equal(counts.single + counts.lookalike + counts.liquidity + counts.volume, counts.tickets);
  assert.deepEqual({ liquidity: counts.liquidity, volume: counts.volume, lookalike: counts.lookalike, single: counts.single }, { liquidity: 2, volume: 1, lookalike: 2, single: 1 });
});

test('the saved 14 Dec list: look-alikes and clearly drained rows no longer pass as separate waiting tokens', async () => {
  const w = JSON.parse(await readFile(new URL('../public/data/waiting-room.json', import.meta.url), 'utf8'));
  const { rows, counts } = buildWaitingRows(w.queue);
  assert.equal(counts.tickets, w.queue.length);
  assert.equal(counts.single + counts.lookalike + counts.liquidity + counts.volume, counts.tickets);
  assert.equal(rows.length, counts.single + counts.sets);
  const keys = rows.map(lookalikeKey);
  assert.equal(new Set(keys).size, keys.length, 'one row per name and symbol');
  assert.ok(rows.every((r) => !leftOutReason(r)), 'every row passes the rules');
  const xmr = rows.filter((r) => /^xmr$/i.test(r.name));
  assert.equal(xmr.length, 1);
  assert.ok(xmr[0].lookalikes >= 2);
  assert.ok(!rows.some((r) => r.liquidityUsd < 100));
  assert.ok(rows.length < w.queue.length / 3);
});
