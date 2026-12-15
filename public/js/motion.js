// The page's two bits of motion that run by themselves: the board turning over once, and tickets feeding in.
// Everything else on the page moves only when the reader asks it to. All of it stands still for reduced motion.
import { h, reducedMotion } from './dom.js';

let audio;
/** A soft tick. Browsers keep audio locked until the reader has touched the page, so this is silent on a cold load. */
function tick(strength = 1) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') return;
    const t = audio.currentTime;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(1900 + Math.random() * 500, t); o.frequency.exponentialRampToValueAtTime(500, t + 0.03);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.014 * strength, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.04);
  } catch { /* no sound is fine */ }
}

const WHEEL = '0123456789';

/**
 * Fill `el` with the characters of `text`, each in a flap cell that turns through the digit wheel to its value, one after another,
 * like a split-flap board. The cells are sized by the final character, so nothing moves when they land.
 * The caller keeps the spoken value in a visually hidden sibling.
 */
export function flapTo(el, text, { unitEl } = {}) {
  const chars = [...text];
  const cells = chars.map((ch) => {
    const mk = (cls) => h('span', { class: `f ${cls}`, text: ch });
    const cell = h('span', { class: 'flap' },
      h('span', { class: 'f-size', text: ch }),
      mk('f-up'), mk('f-low'), mk('f-leaf-up'), mk('f-leaf-low'));
    return cell;
  });
  el.replaceChildren(h('span', { class: 'digits' }, ...cells), ...(unitEl ? [unitEl] : []));
  if (reducedMotion() || !el.animate) return Promise.resolve();

  const step = (cell, from, to) => new Promise((resolve) => {
    const [up, low, leafUp, leafLow] = ['.f-up', '.f-low', '.f-leaf-up', '.f-leaf-low'].map((q) => cell.querySelector(q));
    up.textContent = to; low.textContent = from; leafUp.textContent = from; leafLow.textContent = to;
    const o = { duration: 85, easing: 'ease-in', fill: 'both' };
    leafUp.style.visibility = 'visible'; leafLow.style.visibility = 'hidden';
    const a = leafUp.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], o);
    a.onfinish = () => {
      leafUp.style.visibility = 'hidden'; leafLow.style.visibility = 'visible';
      const b = leafLow.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }], { ...o, easing: 'ease-out' });
      b.onfinish = () => { low.textContent = to; leafLow.style.visibility = 'hidden'; resolve(); };
    };
  });

  // each digit starts on a wheel position that is `turns` clicks before its value, so every cell lands on its own answer
  const plan = chars.map((ch, i) => {
    if (!WHEEL.includes(ch)) return null;
    const turns = 5 + i * 2;
    return { turns, start: (WHEEL.indexOf(ch) + 10 - (turns % 10)) % 10, wait: 150 + i * 190 };
  });
  cells.forEach((c, i) => {
    for (const f of c.querySelectorAll('.f')) f.textContent = plan[i] ? WHEEL[plan[i].start] : chars[i];
    c.querySelectorAll('.f-leaf-up, .f-leaf-low').forEach((l) => { l.style.visibility = 'hidden'; });
  });
  const run = async (cell, p) => {
    if (!p) return; // the point and unit marks are fixed plates: they do not turn
    await new Promise((r) => setTimeout(r, p.wait));
    let cur = p.start;
    for (let n = 0; n < p.turns; n++) {
      const next = (cur + 1) % 10;
      await step(cell, WHEEL[cur], WHEEL[next]);
      tick(n === p.turns - 1 ? 1.4 : 0.7);
      cur = next;
    }
  };
  return Promise.all(cells.map((c, i) => run(c, plan[i])));
}

/** Feed list items in, once, the first time they are seen: one after another, each printing down from the top edge. */
export function feedIn(items) {
  if (reducedMotion() || typeof IntersectionObserver === 'undefined') return;
  const pending = new Set(items);
  for (const li of items) li.classList.add('feed');
  const io = new IntersectionObserver((entries) => {
    const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    seen.forEach((e, i) => {
      const li = e.target;
      io.unobserve(li);
      pending.delete(li);
      li.style.setProperty('--feed-delay', `${i * 90}ms`);
      li.classList.add('feed-go');
      li.addEventListener('animationend', (ev) => { if (!ev.target.classList.contains('row')) return; li.classList.remove('feed', 'feed-go'); li.style.removeProperty('--feed-delay'); }, { once: false });
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.2 });
  for (const li of items) io.observe(li);
}
