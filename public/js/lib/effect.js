// The days and hours around a listing, indexed to a base taken before or at it.
import { DAY, HOUR } from './wait.js';
import { quantile } from './stats.js';

const startOf = (sec, step) => Math.floor(sec / step) * step;
export { DAY, HOUR };

/**
 * Volume per bucket (step seconds) summed over several pools, zeros filled from
 * first to last bucket start. A bucket with no candle counts as zero because
 * GeckoTerminal leaves out buckets without trades. candleLists: arrays of
 * [t, o, h, l, c, volume] in any order.
 */
export function volumeMap(candleLists, step, first, last) {
  const sums = new Map();
  for (const list of candleLists) for (const c of list) {
    const b = startOf(c[0], step);
    sums.set(b, (sums.get(b) || 0) + (Number(c[5]) || 0));
  }
  const out = new Map();
  for (let b = startOf(first, step); b <= last; b += step) out.set(b, sums.get(b) || 0);
  return out;
}

/** Close price per bucket of a single pool. */
export function closeMap(candles, step) {
  const m = new Map();
  for (const c of candles) {
    const p = Number(c[4]);
    if (Number.isFinite(p) && p > 0) m.set(startOf(c[0], step), p);
  }
  return m;
}

/** Sum of buckets from anchor+fromK*step to anchor+toK*step. Returns null when any bucket is missing. */
export function sumOver(map, anchor, step, fromK, toK) {
  let s = 0;
  for (let k = fromK; k <= toK; k++) {
    const v = map.get(anchor + k * step);
    if (typeof v !== 'number') return null;
    s += v;
  }
  return s;
}

/** Ratio of each bucket to base for offsets from..to around the anchor bucket. Missing buckets are left out. */
export function indexAround(map, anchor, step, from, to, base) {
  const out = {};
  if (!(base > 0)) return out;
  for (let k = from; k <= to; k++) {
    const v = map.get(anchor + k * step);
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v / base;
  }
  return out;
}

/** Median and quartiles per offset across tokens, and how many tokens sit behind each point. */
export function pathSummary(indexed, from, to, minForSpread = 4) {
  const rows = [];
  for (let k = from; k <= to; k++) {
    const vals = indexed.map((o) => o[k]).filter((v) => typeof v === 'number' && Number.isFinite(v));
    rows.push({
      k,
      n: vals.length,
      median: vals.length ? quantile(vals, 0.5) : null,
      q1: vals.length >= minForSpread ? quantile(vals, 0.25) : null,
      q3: vals.length >= minForSpread ? quantile(vals, 0.75) : null,
    });
  }
  return rows;
}
