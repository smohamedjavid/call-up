// Geometry for the hand-drawn charts. Pure, so it can be tested.

/** Log scale from [d0, d1] (positive) to [r0, r1]. Values outside are clamped. */
export function logScale(d0, d1, r0, r1) {
  const a = Math.log(d0), b = Math.log(d1);
  const f = (v) => r0 + ((Math.log(Math.min(d1, Math.max(d0, v))) - a) / (b - a)) * (r1 - r0);
  f.invert = (px) => Math.exp(a + ((px - r0) / (r1 - r0)) * (b - a));
  return f;
}

export function linearScale(d0, d1, r0, r1) {
  const f = (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
  f.invert = (px) => d0 + ((px - r0) / (r1 - r0)) * (d1 - d0);
  return f;
}

/**
 * Stack marks of width w so none overlap. xs: array of x centres in order of items.
 * Returns the row (0 = bottom) of each item. Each mark takes the lowest free row.
 */
export function stackRows(xs, w, gap = 2) {
  const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const rows = []; // rows[r] = right edge of the last mark placed in row r
  const out = new Array(xs.length);
  for (const [x, i] of order) {
    let r = 0;
    while (r < rows.length && x - w / 2 < rows[r] + gap) r++;
    rows[r] = x + w / 2;
    out[i] = r;
  }
  return out;
}

/** Axis ticks for a time axis in days: [{value, label}] kept at least minGap pixels apart. */
export function timeTicks(scale, minGap = 60, domain = null) {
  const all = [
    [0.25, '6 hours'], [0.5, '12 hours'], [1, '1 day'], [3, '3 days'], [7, '1 week'], [14, '2 weeks'],
    [30, '1 month'], [91, '3 months'], [182, '6 months'], [365, '1 year'],
  ];
  const out = [];
  let last = -Infinity;
  for (const [value, label] of all) {
    if (domain && (value < domain[0] || value > domain[1])) continue;
    const x = scale(value);
    if (x - last >= minGap) { out.push({ value, label, x }); last = x; }
  }
  return out;
}

/** "Nice" y ticks for a linear scale. */
export function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
