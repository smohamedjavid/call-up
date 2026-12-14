// Median path with the middle half as a band, indexed to the listing. Points need at least MIN_N tokens.
import { s, clear } from '../dom.js';
import { logScale, linearScale } from '../lib/layout.js';

export const MIN_N = 5;

/**
 * rows: [{k,n,median,q1,q3}], unit 'day' or 'hour'. Returns nothing; draws into host.
 */
export function drawEffect(host, rows, { unit, label }) {
  const W = Math.max(300, host.clientWidth || 440), H = 290, padL = 52, padR = 12, top = 12, base = 220;
  const ks = rows.map((r) => r.k);
  const x = linearScale(Math.min(...ks), Math.max(...ks), padL, W - padR);
  const good = rows.filter((r) => r.n >= MIN_N && r.median != null);
  const all = good.flatMap((r) => [r.median, r.q1, r.q3].filter((v) => v != null && v > 0));
  const lo = Math.max(0.01, Math.min(0.5, ...all) * 0.8), hi = Math.max(2, ...all) * 1.2;
  const y = logScale(lo, hi, base, top);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `${label}, median across tokens indexed to the listing. The table below gives every point and its count.` });
  const axis = s('g', { class: 'axis' });
  for (const v of [0.1, 0.25, 0.5, 1, 2, 4, 10, 100].filter((v) => v >= lo && v <= hi)) {
    axis.append(s('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), class: v === 1 ? 'base' : '' }));
    axis.append(s('text', { x: padL - 6, y: y(v) + 4, 'text-anchor': 'end' }, v === 1 ? '1 (same)' : String(v)));
  }
  svg.append(axis);
  // band
  const spreadRows = good.filter((r) => r.q1 != null && r.q3 != null);
  if (spreadRows.length > 1) {
    const top2 = spreadRows.map((r) => `${x(r.k)},${y(r.q3)}`);
    const bot = spreadRows.slice().reverse().map((r) => `${x(r.k)},${y(r.q1)}`);
    svg.append(s('polygon', { class: 'spread', points: [...top2, ...bot].join(' ') }));
  }
  // listing moment
  svg.append(s('line', { class: 'listing', x1: x(0), x2: x(0), y1: top, y2: base }));
  svg.append(s('text', { class: 'listing-label', x: x(0) + 5, y: top + 10 }, 'Listing'));
  // line in runs of consecutive points with enough tokens
  let run = [];
  const flush = () => { if (run.length > 1) svg.append(s('polyline', { class: 'line', points: run.join(' ') })); else if (run.length === 1) { const [px, py] = run[0].split(',').map(Number); svg.append(s('circle', { cx: px, cy: py, r: 3, fill: '#1C1B1A' })); } run = []; };
  for (const r of rows) { if (r.n >= MIN_N && r.median != null && r.median > 0) run.push(`${x(r.k)},${y(r.median)}`); else flush(); }
  flush();
  // x labels and counts
  const step = unit === 'hour' ? 24 : 7;
  const tickKs = []; for (let k = Math.ceil(Math.min(...ks) / step) * step; k <= Math.max(...ks); k += step) tickKs.push(k);
  if (!tickKs.includes(0)) tickKs.push(0);
  for (const k of tickKs.sort((a, b) => a - b)) {
    const word = unit === 'hour' ? `${k > 0 ? '+' : ''}${k} h` : (k === 0 ? 'Listing day' : `${k > 0 ? '+' : ''}${k} d`);
    svg.append(s('text', { x: x(k), y: base + 18, 'text-anchor': 'middle' }, word));
  }
  svg.append(s('text', { x: padL - 6, y: base + 42, 'text-anchor': 'end', class: 'ncount' }, 'Tokens'));
  const every = unit === 'hour' ? 12 : 1;
  for (const r of rows) if ((r.k % every === 0) || r.k === 0) svg.append(s('text', { x: x(r.k), y: base + 42, 'text-anchor': 'middle', class: 'ncount' }, String(r.n)));
  clear(host).append(svg);
}
