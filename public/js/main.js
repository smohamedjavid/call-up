// Call-Up: wires the study sections, the look-up and the address bar together.
import { loadStudy } from './data.js';
import { renderTop, renderLong, renderWhat, renderEffect, renderWaiting, renderScore, renderFooter } from './sections.js';
import { initLookup } from './lookup.js';
import { wireShareDialog } from './share.js';
import { parseState, SECTIONS } from './lib/urlstate.js';

const { study, errors } = await loadStudy();

renderTop(study, errors);
renderLong(study, errors);
renderWhat(study, errors);
renderEffect(study, errors);
renderFooter(study);
wireShareDialog();

const lookup = initLookup(study);
const goToLookup = () => document.getElementById('lookup').scrollIntoView({ block: 'start' });
renderWaiting(study, errors, (mint) => { goToLookup(); lookup.run(mint); });
renderScore(study, errors);
window.addEventListener('callup:lookup', (e) => { goToLookup(); lookup.run(e.detail); });

// address bar: ?token=...#section
const state = () => parseState({ search: location.search, hash: location.hash });
window.addEventListener('popstate', () => {
  const s = state();
  lookup.apply(s.token);
  if (s.section) document.getElementById(s.section)?.scrollIntoView({ block: 'start' });
});
{
  const s = state();
  if (s.token) {
    // a shared link: load the token and bring its ticket into view, unless the reader has already moved
    let moved = false;
    for (const ev of ['wheel', 'touchmove', 'keydown', 'pointerdown']) window.addEventListener(ev, () => { moved = true; }, { once: true, passive: true });
    const toLookup = () => { if (!moved) goToLookup(); };
    requestAnimationFrame(toLookup);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(toLookup);
    Promise.resolve(lookup.apply(s.token)).then(() => setTimeout(toLookup, 350));
  } else if (s.section) requestAnimationFrame(() => document.getElementById(s.section)?.scrollIntoView({ block: 'start' }));
}

// keep the section in the address bar while reading, without adding history entries
if ('IntersectionObserver' in window) {
  let userScrolled = false;
  window.addEventListener('scroll', () => { userScrolled = true; }, { once: true, passive: true });
  const visible = new Map();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) visible.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
    if (!userScrolled) return;
    const best = [...visible].sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] === 0) return;
    const hash = best[0] === 'top' ? '' : `#${best[0]}`;
    if (location.hash !== hash && (hash || location.hash)) history.replaceState(history.state, '', `${location.pathname}${location.search}${hash}`);
  }, { rootMargin: '-20% 0px -60% 0px', threshold: [0, 0.1, 0.5] });
  for (const id of SECTIONS) { const el = document.getElementById(id); if (el) io.observe(el); }
}

// offline notice
const note = document.getElementById('offline-note');
const sync = () => { note.hidden = navigator.onLine !== false; };
window.addEventListener('online', sync);
window.addEventListener('offline', sync);
sync();
