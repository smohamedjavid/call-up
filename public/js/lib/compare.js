// Group comparisons: medians with counts, and a plain verdict.
import { median, bootstrapMedianCI, shuffleSpreadTest, quantile } from './stats.js';

/** Group rows by key. Groups smaller than minN are merged into "Other". */
export function groupBy(rows, keyFn, valueFn, { minN = 5, otherLabel = 'Other' } = {}) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    const v = valueFn(r);
    if (k == null || !Number.isFinite(v)) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  }
  const big = [], small = [];
  for (const [k, vals] of map) (vals.length >= minN ? big : small).push([k, vals]);
  const other = small.flatMap(([, v]) => v);
  const groups = big.sort((a, b) => b[1].length - a[1].length).map(([label, values]) => ({ label, values }));
  if (other.length) groups.push({ label: otherLabel, values: other, merged: small.map(([k]) => k) });
  return groups;
}

/** Split rows into low / middle / high thirds by a key, labelled. */
export function thirds(rows, keyFn, valueFn, labels = ['Lowest third', 'Middle third', 'Highest third']) {
  const keyed = rows.map((r) => ({ k: keyFn(r), v: valueFn(r) })).filter((x) => Number.isFinite(x.k) && Number.isFinite(x.v));
  const ks = keyed.map((x) => x.k);
  const c1 = quantile(ks, 1 / 3), c2 = quantile(ks, 2 / 3);
  const parts = [[], [], []];
  for (const x of keyed) parts[x.k <= c1 ? 0 : x.k <= c2 ? 1 : 2].push(x);
  return parts.map((p, i) => ({
    label: labels[i],
    values: p.map((x) => x.v),
    keyRange: p.length ? [Math.min(...p.map((x) => x.k)), Math.max(...p.map((x) => x.k))] : null,
  }));
}

/**
 * Summarise groups: n, median, interval for the median. The verdict says whether the
 * size-weighted spread of the group medians is larger than shuffling labels usually produces. Small gaps against the spread are reported as "no clear difference".
 */
export function compareGroups(groups, { seed = 11 } = {}) {
  const usable = groups.filter((g) => g.values.length >= 1);
  const rows = usable.map((g, i) => ({
    ...g,
    n: g.values.length,
    median: median(g.values),
    ci: bootstrapMedianCI(g.values, { seed: seed + i }),
  }));
  const test = rows.length >= 2 && rows.every((r) => r.n >= 3) ? shuffleSpreadTest(rows.map((r) => r.values), { seed }) : null;
  let verdict = 'too-few';
  if (test) verdict = test.share < 0.05 ? 'clear' : 'none';
  return { rows, verdict, shuffleShare: test ? test.share : null, spread: test ? test.observed : null };
}
