// One comparison: a dot for each group's median wait, a line for its range of doubt, and the count.
import { h, s, clear } from '../dom.js';
import { logScale, timeTicks } from '../lib/layout.js';
import { days as fmtDays, duration } from '../lib/format.js';

const DAY = 86400;

export function drawGroups(host, rows, { domain = [0.3, 400] } = {}) {
  const W = Math.max(260, host.clientWidth || 640), labelW = Math.min(180, W * 0.4), padR = 44;
  const rowH = rows.some((r) => r.sub) ? 40 : 32, top = 6, H = top + rows.length * rowH + 28;
  const x = logScale(domain[0], domain[1], labelW + 8, W - padR);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Median wait for each group, with counts. The text above and the table give the same numbers.' });
  const base = top + rows.length * rowH;
  for (const t of timeTicks(x, 64, domain)) {
    svg.append(s('line', { class: 'rule', x1: t.x, x2: t.x, y1: top, y2: base }));
    svg.append(s('text', { x: t.x, y: base + 18, 'text-anchor': 'middle' }, t.label));
  }
  rows.forEach((r, i) => {
    const cy = top + i * rowH + rowH / 2;
    const max = Math.floor(labelW / 8);
    svg.append(s('text', { class: 'l', x: 0, y: r.sub ? cy - 2 : cy + 5 }, r.label.length > max ? `${r.label.slice(0, max - 1)}...` : r.label));
    if (r.sub) svg.append(s('text', { class: 'sub', x: 0, y: cy + 13 }, r.sub));
    if (r.ci) svg.append(s('line', { class: 'ci', x1: x(Math.max(domain[0], r.ci[0])), x2: x(Math.min(domain[1], r.ci[1])), y1: cy, y2: cy }));
    svg.append(s('circle', { class: 'dot', cx: x(r.medianDays), cy, r: 6 }, s('title', null, `${r.label}: median ${duration(r.medianDays * DAY)}, ${r.n} tokens`)));
    svg.append(s('text', { x: W - 4, y: cy + 5, 'text-anchor': 'end' }, `n=${r.n}`));
  });
  clear(host).append(svg);
}
export { fmtDays };
