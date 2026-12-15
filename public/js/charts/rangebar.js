// A single value set against the middle half of the cohort, on a log axis.
import { s } from '../dom.js';
import { logScale } from '../lib/layout.js';

export function rangeBar({ value, q1, median, q3, p5, p95, format, width = 480 }) {
  const pad = 10, W = width, H = 34;
  const vals = [p5, p95, q1, q3, value].filter((v) => Number.isFinite(v) && v > 0);
  const lo = Math.min(...vals) * 0.7, hi = Math.max(...vals) * 1.4;
  const x = logScale(lo, hi, pad, W - pad);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `This token ${format(value)}. Middle half of tokens at listing: ${format(q1)} to ${format(q3)}.` });
  svg.append(s('line', { x1: x(Math.max(lo, p5 || lo)), x2: x(Math.min(hi, p95 || hi)), y1: 20, y2: 20, stroke: '#9DB4A6', 'stroke-width': 2 }));
  svg.append(s('rect', { x: x(q1), y: 12, width: Math.max(3, x(q3) - x(q1)), height: 16, fill: '#C6D6CA' }));
  svg.append(s('line', { x1: x(median), x2: x(median), y1: 10, y2: 30, stroke: '#17332B', 'stroke-width': 3 }));
  if (Number.isFinite(value) && value > 0) {
    const vx = x(value);
    svg.append(s('path', { d: `M${vx - 6} 0h12l-6 9z`, fill: '#BE2219' }));
    svg.append(s('line', { x1: vx, x2: vx, y1: 9, y2: 32, stroke: '#BE2219', 'stroke-width': 2 }));
  } else {
    svg.append(s('text', { x: pad, y: 8 }, 'Zero or unknown'));
  }
  return svg;
}
