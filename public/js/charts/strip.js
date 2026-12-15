// The distribution: one small ticket per token along a log time axis.
import { h, s, clear } from '../dom.js';
import { logScale, stackRows, timeTicks } from '../lib/layout.js';
import { duration } from '../lib/format.js';

const DAY = 86400;

function ticketPath(w, hgt) {
  const r = Math.min(2.2, w / 4);
  return `M0 0H${w / 2 - r}a${r} ${r} 0 0 0 ${2 * r} 0H${w}V${hgt}H0Z`;
}

/**
 * opts: items [{key,label,days,open}], median, q1, q3, domain [minDays,maxDays], highlight {days,label},
 * compact, onPick(item), ariaLabel, animate, note
 * Returns { redraw } and re-draws when the host width changes.
 */
export function drawStrip(host, opts) {
  const state = { w: 0, animate: !!opts.animate };
  const tip = h('div', { class: 'tip', hidden: true, role: 'presentation' });
  let focusIndex = 0;

  function render() {
    const W = Math.max(280, Math.round(host.clientWidth || 640));
    state.w = W;
    const compact = !!opts.compact;
    const markW = compact ? 5 : 11, markH = compact ? 11 : 17, step = markH + (compact ? 2 : 3);
    const padL = 10, padR = 14, top = compact ? 22 : 56, axisH = 30;
    const [d0, d1] = opts.domain || [0.3, 500];
    const x = logScale(d0, d1, padL + markW / 2, W - padR - markW / 2);
    const items = opts.items.slice().sort((a, b) => a.days - b.days);
    const xs = items.map((it) => x(it.days));
    const rows = stackRows(xs, markW, compact ? 1 : 2);
    const maxRow = rows.length ? Math.max(...rows) : 0;
    const plotH = (maxRow + 1) * step + 4;
    const H = top + plotH + axisH;
    const base = top + plotH; // y of the axis line

    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': opts.ariaLabel || 'Distribution of waits' });

    // middle half band
    if (Number.isFinite(opts.q1) && Number.isFinite(opts.q3)) {
      svg.append(s('rect', { class: 'band', x: x(opts.q1), y: top - 4, width: Math.max(2, x(opts.q3) - x(opts.q1)), height: plotH + 4 }));
      if (!compact) svg.append(s('path', { d: `M${x(opts.q1)} 30V24H${x(opts.q3)}V30`, fill: 'none', stroke: '#43584F', 'stroke-width': 1.5 }));
      if (!compact) svg.append(s('text', { x: Math.min(x(opts.q1) + 4, W - 80), y: 15, class: 'label-ink' }, 'Middle half'));
    }
    // axis
    const axis = s('g', { class: 'axis' });
    axis.append(s('line', { x1: padL, x2: W - padR, y1: base, y2: base }));
    for (const t of timeTicks(x, compact ? 70 : 64)) {
      axis.append(s('line', { x1: t.x, x2: t.x, y1: base, y2: base + 5 }));
      // keep the first and last labels inside the chart: a label that would run past an edge is anchored to it instead
      const half = t.label.length * 3.6;
      const anchor = t.x - half < 0 ? 'start' : t.x + half > W ? 'end' : 'middle';
      axis.append(s('text', { x: anchor === 'start' ? Math.max(0, t.x - half) : anchor === 'end' ? Math.min(W, t.x + half) : t.x, y: base + 20, 'text-anchor': anchor }, t.label));
    }
    svg.append(axis);

    // marks
    const gMarks = s('g', { class: state.animate ? 'marks settle' : 'marks' });
    items.forEach((it, i) => {
      const cx = xs[i];
      const y = base - (rows[i] + 1) * step + (step - markH);
      const label = `${it.label}: ${it.open ? 'at least ' : ''}${duration(it.days * DAY)}`;
      const g = s('g', {
        class: `mark${it.you ? ' you' : ''}`, role: opts.onPick ? 'button' : 'img', tabindex: i === focusIndex ? 0 : -1,
        'aria-label': label, style: { '--i': i, transformBox: 'fill-box' }, 'data-i': i,
      });
      const body = s('g', { transform: `translate(${cx - markW / 2},${y})` });
      body.append(s('rect', { class: 'focus-ring', x: -3, y: -3, width: markW + 6, height: markH + 6 }));
      body.append(s('path', { class: `tickmark${it.open ? ' is-open' : ''}`, d: ticketPath(markW, markH) }));
      if (it.open) body.append(s('path', { d: `M${markW + 1} ${markH / 2}h6`, stroke: '#17332B', 'stroke-width': 1.5, 'stroke-dasharray': '2 2' }));
      g.append(body);
      const show = () => {
        tip.hidden = false;
        tip.replaceChildren(h('b', { text: it.label }), document.createElement('br'), document.createTextNode(`${it.open ? 'At least ' : 'Waited '}${duration(it.days * DAY)}`));
        const hb = host.getBoundingClientRect(), mb = g.getBoundingClientRect();
        const left = Math.min(Math.max(mb.left - hb.left + mb.width / 2, 100), hb.width - 100);
        tip.style.left = `${left}px`;
        tip.style.top = `${mb.top - hb.top - 8}px`;
      };
      g.addEventListener('pointerenter', show);
      g.addEventListener('pointerleave', () => { if (document.activeElement !== g) tip.hidden = true; });
      g.addEventListener('focus', show);
      g.addEventListener('blur', () => { tip.hidden = true; });
      g.addEventListener('click', () => opts.onPick && opts.onPick(it));
      g.addEventListener('keydown', (e) => {
        const all = [...gMarks.children];
        let j = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = Math.min(all.length - 1, i + 1);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = Math.max(0, i - 1);
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = all.length - 1;
        else if ((e.key === 'Enter' || e.key === ' ') && opts.onPick) { e.preventDefault(); opts.onPick(it); return; }
        if (j == null) return;
        e.preventDefault();
        all[i].setAttribute('tabindex', '-1');
        all[j].setAttribute('tabindex', '0');
        focusIndex = j;
        all[j].focus();
      });
      gMarks.append(g);
    });
    svg.append(gMarks);

    // median line and label
    if (Number.isFinite(opts.median)) {
      const mx = x(opts.median);
      svg.append(s('line', { class: 'median-line', x1: mx, x2: mx, y1: top - 4, y2: base }));
      const right = mx > W - 150;
      svg.append(s('text', { class: 'median-label', x: right ? mx - 6 : mx + 6, y: compact ? top - 8 : top - 12, 'text-anchor': right ? 'end' : 'start' }, `Median ${duration(opts.median * DAY)}`));
    }
    clear(host).append(svg, tip);
  }

  render();
  if (typeof ResizeObserver !== 'undefined') {
    let last = host.clientWidth;
    let timer;
    new ResizeObserver(() => {
      if (Math.abs(host.clientWidth - last) < 24) return;
      clearTimeout(timer);
      timer = setTimeout(() => { last = host.clientWidth; state.animate = false; if (host.clientWidth) render(); }, 120);
    }).observe(host);
  }
  return { redraw: () => { state.animate = false; render(); } };
}
