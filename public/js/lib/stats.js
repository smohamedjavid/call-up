// Small statistics helpers. No dependencies, no randomness unless a seed is given.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clean = (values) => values.filter((v) => typeof v === 'number' && Number.isFinite(v));

/** Quantile with linear interpolation between ranks (the common "type 7" rule). */
export function quantile(values, p) {
  const v = clean(values).sort((a, b) => a - b);
  if (!v.length) return null;
  if (v.length === 1) return v[0];
  const pos = (v.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}

export const median = (values) => quantile(values, 0.5);

export function summarize(values) {
  const v = clean(values).sort((a, b) => a - b);
  if (!v.length) return { n: 0, min: null, p10: null, q1: null, median: null, q3: null, p90: null, max: null };
  return {
    n: v.length,
    min: v[0],
    p10: quantile(v, 0.1),
    q1: quantile(v, 0.25),
    median: quantile(v, 0.5),
    q3: quantile(v, 0.75),
    p90: quantile(v, 0.9),
    max: v[v.length - 1],
  };
}

/** How many values are below, equal to and above x. share = fraction strictly below plus half of equal. */
export function rankAmong(values, x) {
  const v = clean(values);
  let below = 0, equal = 0, above = 0;
  for (const y of v) { if (y < x) below++; else if (y > x) above++; else equal++; }
  const n = v.length;
  return { n, below, equal, above, share: n ? (below + equal / 2) / n : null };
}

/** Deterministic sample of k items, same input and seed give the same output. */
export function seededSample(items, k, seed) {
  const rng = mulberry32(seed);
  const a = items.slice();
  const n = Math.min(k, a.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rng() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

/** Bootstrap interval for the median of one group. */
export function bootstrapMedianCI(values, { reps = 1000, level = 0.9, seed = 1 } = {}) {
  const v = clean(values);
  if (v.length < 2) return null;
  const rng = mulberry32(seed);
  const meds = [];
  for (let r = 0; r < reps; r++) {
    const s = new Array(v.length);
    for (let i = 0; i < v.length; i++) s[i] = v[Math.floor(rng() * v.length)];
    meds.push(median(s));
  }
  const tail = (1 - level) / 2;
  return [quantile(meds, tail), quantile(meds, 1 - tail)];
}

/**
 * Shuffle test across groups. The statistic is the size-weighted spread of the group medians:
 * the sum over groups of n * (group median - overall median)^2. Weighting by n matters: a plain
 * gap between the highest and lowest median is dominated by the noise of the smallest groups,
 * so with several groups it hides real differences between the large ones.
 * Returns the share of label shuffles that give a statistic at least as large as the observed one
 * (a small share means chance rarely produces that much separation).
 */
export function shuffleSpreadTest(groups, { reps = 2000, seed = 7 } = {}) {
  const sets = groups.map((g) => clean(g));
  const sizes = sets.map((s) => s.length);
  const all = sets.flat();
  if (sets.length < 2 || sizes.some((n) => n < 1)) return null;
  const spread = (parts) => {
    const overall = median(parts.flat());
    return parts.reduce((t, p) => t + p.length * (median(p) - overall) ** 2, 0);
  };
  const observed = spread(sets);
  const rng = mulberry32(seed);
  let atLeast = 0;
  const pool = all.slice();
  for (let r = 0; r < reps; r++) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let at = 0;
    const parts = sizes.map((n) => { const part = pool.slice(at, at + n); at += n; return part; });
    if (spread(parts) >= observed - 1e-12) atLeast++;
  }
  return { observed, share: (atLeast + 1) / (reps + 1), reps };
}
