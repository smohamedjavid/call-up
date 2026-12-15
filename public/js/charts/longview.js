// Long view: for each quarter, the middle half of the waits, the median and the spread (log axis).
import { h, s, clear } from '../dom.js';
import { logScale } from '../lib/layout.js';
import { duration } from '../lib/format.js';

const DAY = 86400;
export const THIN = 15;

export function drawLongView(host, quarters) {
  const W = 960, H = 330, padL = 62, padR = 14, top = 14, base = 262;
  const y = logScale(0.05, 1000, base, top);
  const col = (W - padL - padR) / Math.max(1, quarters.length);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Median wait by quarter, approximate. The table below has the same numbers.', style: { minWidth: '640px' } });
  const g = s('g', { class: 'axis' });
  for (const [v, label] of [[0.1, '2.4 hours'], [1, '1 day'], [7, '1 week'], [30, '1 month'], [90, '3 months'], [365, '1 year']]) {
    g.append(s('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v) }));
    g.append(s('text', { x: padL - 8, y: y(v) + 4, 'text-anchor': 'end' }, label));
  }
  svg.append(g);
  quarters.forEach((q, i) => {
    const cx = padL + col * (i + 0.5);
    const thin = q.waitKnown < THIN;
    const [yr, qq] = q.quarter.split(' ');
    svg.append(s('text', { x: cx, y: base + 20, 'text-anchor': 'middle', class: 'label-ink' }, qq));
    if (qq === 'Q1' || i === 0) svg.append(s('text', { x: cx, y: base + 36, 'text-anchor': 'middle' }, yr));
    svg.append(s('text', { x: cx, y: base + 54, 'text-anchor': 'middle', class: 'ncount' }, `n=${q.waitKnown}`));
    if (q.medianDays == null) return;
    const grp = s('g', { opacity: thin ? 0.55 : 1 });
    if (q.p10 != null && q.p90 != null) grp.append(s('line', { x1: cx, x2: cx, y1: y(q.p90), y2: y(q.p10), stroke: '#43584F', 'stroke-width': 1.5 }));
    if (q.q1 != null && q.q3 != null) grp.append(s('rect', { x: cx - col * 0.28, width: col * 0.56, y: y(q.q3), height: Math.max(2, y(q.q1) - y(q.q3)), fill: '#C6D6CA', stroke: thin ? '#43584F' : 'none', 'stroke-dasharray': thin ? '3 2' : null }));
    grp.append(s('line', { x1: cx - col * 0.3, x2: cx + col * 0.3, y1: y(q.medianDays), y2: y(q.medianDays), stroke: '#17332B', 'stroke-width': 3 }));
    grp.append(s('title', null, `${q.quarter}: median ${duration(q.medianDays * DAY)}, middle half ${duration(q.q1 * DAY)} to ${duration(q.q3 * DAY)}, ${q.waitKnown} tokens`));
    svg.append(grp);
  });
  const scroller = h('div', { style: { overflowX: 'auto' }, tabindex: 0, role: 'region', 'aria-label': 'Long view chart, scrolls sideways on small screens' }, svg);
  clear(host).append(scroller);
}
