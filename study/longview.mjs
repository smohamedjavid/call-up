// The long view: a seeded sample of listed Solana tokens, first tracked date against earliest pool.
import { pool } from './cg.mjs';
import { getAllPools, firstTracked } from './fetchers.mjs';
import { originFlag, earliestPool, waitBetween, isLaunchpad, quarterOf } from '../public/js/lib/wait.js';
import { seededSample } from '../public/js/lib/stats.js';

export const SAMPLE_SIZE = 1200;
export const SEED = 20261215;

export async function runLongView(coinList, newIds, now, log) {
  const frame = coinList
    .filter((c) => c.platforms && c.platforms.solana && !newIds.has(c.id))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const sample = seededSample(frame, SAMPLE_SIZE, SEED);
  log(`long view: frame of ${frame.length} listed Solana tokens (new-list tokens excluded), sample ${sample.length}`);

  const results = await pool(sample, 6, async (c) => {
    const base = { id: c.id, name: c.name, symbol: c.symbol, mint: c.platforms.solana };
    const otherChains = Object.keys(c.platforms).filter((k) => k !== 'solana' && c.platforms[k]);
    const flag = originFlag({ name: c.name, id: c.id, otherChains });
    if (flag) return { ...base, drop: 'bridged', detail: flag };
    const { pools, capped } = await getAllPools(base.mint);
    if (!pools.length) return { ...base, drop: 'no-pools' };
    const first = earliestPool(pools);
    if (!first) return { ...base, drop: 'no-pool-time' };
    if (capped) return { ...base, drop: 'too-many-pools' };
    const tracked = await firstTracked(c.id, now);
    if (!tracked) return { ...base, drop: 'no-chart' };
    const w = waitBetween(first.createdAt, tracked);
    return {
      ...base, firstPoolAt: first.createdAt, trackedAt: tracked, waitSeconds: w.seconds, negative: w.negative,
      dex: first.dex, launchpad: isLaunchpad(first.dex), quarter: quarterOf(tracked), poolCount: pools.length,
    };
  }, (d, n) => log(`  long view ${d}/${n}`));

  const rows = [], dropped = {};
  results.forEach((r, i) => {
    if (r.__error) { dropped.error = (dropped.error || 0) + 1; return; }
    if (r.drop) { dropped[r.drop] = (dropped[r.drop] || 0) + 1; return; }
    rows.push(r);
  });
  return { frameSize: frame.length, sampled: sample.length, rows, dropped, errors: results.filter((r) => r.__error).slice(0, 5).map((r) => r.__error) };
}
