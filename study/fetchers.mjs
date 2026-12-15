// Typed wrappers over the endpoints the study uses.
import { cg } from './cg.mjs';
import { parsePool } from '../public/js/lib/pools.js';

const NET = '/onchain/networks/solana';

export async function getToken(mint) {
  const r = await cg(`${NET}/tokens/${mint}`);
  return r.data ? r.data.data.attributes : null;
}

export async function getTokenInfo(mint) {
  const r = await cg(`${NET}/tokens/${mint}/info`);
  return r.data ? r.data.data.attributes : null;
}

/** All pools of a token, up to ten pages of twenty. capped is true when there may be more. */
export async function getAllPools(mint, maxPages = 10) {
  const pools = [];
  let capped = false, pages = 0;
  for (let page = 1; page <= maxPages; page++) {
    const r = await cg(`${NET}/tokens/${mint}/pools`, { page });
    pages++;
    const rows = r.data ? r.data.data : [];
    pools.push(...rows.map(parsePool));
    if (rows.length < 20) break;
    if (page === maxPages) capped = true;
  }
  return { pools, pages, capped };
}

/** Candles [t, o, h, l, c, volume] strictly before beforeTs. tf is "day" or "hour". */
export async function getCandles(pool, tf, beforeTs, limit) {
  const r = await cg(`${NET}/pools/${pool}/ohlcv/${tf}`, { before_timestamp: beforeTs, limit });
  return r.data ? r.data.data.attributes.ohlcv_list : [];
}

/** Unix seconds of the first point of the coin's market chart, or null. Day resolution. */
export async function firstTracked(coinId, nowSec) {
  const r = await cg(`/coins/${coinId}/market_chart/range`, { vs_currency: 'usd', from: 0, to: nowSec });
  const pts = r.data && r.data.prices;
  if (!pts || !pts.length) return null;
  return Math.floor(pts[0][0] / 1000);
}

export async function getMulti(mints, opts) {
  const r = await cg(`${NET}/tokens/multi/${mints.join(',')}`, {}, opts);
  return r.data ? r.data.data.map((t) => t.attributes) : [];
}
