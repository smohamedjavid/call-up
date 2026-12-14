// The waiting room: tokens that trade heavily on Solana today and have no CoinGecko coin id.
import { createHash } from 'node:crypto';
import { cg, pool } from './cg.mjs';
import { getTokenInfo, getAllPools, getCandles, getMulti } from './fetchers.mjs';
import { earliestPool, isLaunchpad, isoToSec, HOUR } from '../public/js/lib/wait.js';
import { infoFields } from '../public/js/lib/readiness.js';

const NET = '/onchain/networks/solana';
export const MIN_VOLUME_H24 = 50000; // trades "heavily": at least $50,000 in the last 24 hours across its pools
const hourStart = (s) => Math.floor(s / HOUR) * HOUR;

const BASE_QUOTES = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
]);

async function candidatesFromSources(log) {
  const found = new Map(); // address -> { sources:Set, poolVolume }
  const add = (pools, source) => {
    for (const p of pools) {
      const base = (p.relationships?.base_token?.data?.id || '').replace(/^solana_/, '');
      if (!base || BASE_QUOTES.has(base)) continue;
      const e = found.get(base) || { sources: new Set(), poolVolume: 0 };
      e.sources.add(source);
      e.poolVolume += Number((p.attributes.volume_usd || {}).h24) || 0;
      found.set(base, e);
    }
  };
  const grab = async (path, params, source, pages) => {
    for (let page = 1; page <= pages; page++) {
      const r = await cg(`${NET}/${path}`, { ...params, page }, { maxAgeHours: 6 });
      const rows = (r.data && r.data.data) || [];
      add(rows, source);
      if (rows.length < 20) break;
    }
  };
  await grab('trending_pools', {}, 'trending', 5);
  await grab('pools', { sort: 'h24_volume_usd_desc' }, 'top-volume', 10);
  await grab('new_pools', {}, 'new', 5);
  log(`waiting room: ${found.size} distinct base tokens from trending, top-volume and new pools`);
  return found;
}

export async function runWaitingRoom(now, log) {
  const found = await candidatesFromSources(log);
  const addrs = [...found.keys()];
  const tokens = [];
  const chunks = [];
  for (let i = 0; i < addrs.length; i += 30) chunks.push(addrs.slice(i, i + 30));
  const got = await pool(chunks, 3, (c) => getMulti(c));
  for (const g of got) if (Array.isArray(g)) tokens.push(...g);
  const unlisted = tokens.filter((t) => !t.coingecko_coin_id);
  const heavy = unlisted
    .map((t) => ({ t, vol: Number((t.volume_usd || {}).h24) || 0 }))
    .filter((x) => x.vol >= MIN_VOLUME_H24)
    .sort((a, b) => b.vol - a.vol);
  log(`waiting room: ${tokens.length} tokens checked, ${unlisted.length} without a CoinGecko coin id, ${heavy.length} trade at least $${MIN_VOLUME_H24} a day`);

  const nowH = hourStart(now);
  const rows = await pool(heavy, 5, async ({ t, vol }) => {
    const mint = t.address;
    const { pools, capped } = await getAllPools(mint);
    const first = earliestPool(pools);
    const rec = {
      mint, name: t.name, symbol: t.symbol,
      volumeH24: vol, liquidityUsd: Number(t.total_reserve_in_usd) || 0,
      fdvUsd: Number(t.fdv_usd) || null, marketCapUsd: Number(t.market_cap_usd) || null,
      poolCount: pools.length, poolsCapped: capped,
      sources: [...found.get(mint).sources],
    };
    if (!first || capped) return { ...rec, firstPoolAt: first ? first.createdAt : null, status: capped ? 'capped' : 'no-pools' };
    const top = pools.slice().sort((a, b) => b.reserveUsd - a.reserveUsd).slice(0, 3);
    const lists = await Promise.all(top.map((p) => getCandles(p.address, 'hour', nowH, 168)));
    const cutoff = nowH - 168 * HOUR;
    const volume7d = lists.flat().filter((c) => c[0] >= cutoff).reduce((s, c) => s + (Number(c[5]) || 0), 0);
    const info = await getTokenInfo(mint);
    return {
      ...rec, status: 'ok',
      firstPoolAt: first.createdAt, firstPoolDex: first.dex, launchpad: isLaunchpad(first.dex),
      ageSeconds: now - first.createdAt, volume7d, info: infoFields(info),
      launchpadCompleted: t.launchpad_details ? !!t.launchpad_details.completed : null,
    };
  }, (d, n) => log(`  waiting room ${d}/${n}`));

  const ok = [], skipped = {};
  rows.forEach((r) => {
    if (r.__error) { skipped.error = (skipped.error || 0) + 1; return; }
    if (r.status !== 'ok') { skipped[r.status] = (skipped[r.status] || 0) + 1; return; }
    ok.push(r);
  });
  return { checked: tokens.length, unlisted: unlisted.length, heavy: heavy.length, rows: ok, skipped };
}

/** Stable hash of the list so a later run, or anyone, can show it was not edited. */
export function snapshotHash(rows) {
  const canon = rows.map((r) => [r.mint, r.firstPoolAt]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return createHash('sha256').update(JSON.stringify(canon)).digest('hex');
}
