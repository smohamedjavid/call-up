// The look-up form: addresses, names, states, history.
import { h, mount, clear, transition } from './dom.js';
import { isMint, buildState } from './lib/urlstate.js';
import { findInStudy, searchStudy, searchLive, liveModel } from './token.js';
import { renderResult } from './result.js';
import { LiveError } from './live.js';
import { shortAddress } from './lib/format.js';

export function initLookup(study) {
  const form = document.getElementById('lookup-form');
  const input = document.getElementById('lookup-input');
  const go = document.getElementById('lookup-go');
  const result = document.getElementById('result');
  let runId = 0;

  function busy(on) { result.setAttribute('aria-busy', on ? 'true' : 'false'); go.disabled = on; }
  const show = (...kids) => transition(() => mount(result, ...kids));

  function skeleton(text) {
    mount(result, h('div', null, h('div', { class: 'skel skel-ticket', role: 'status', 'aria-label': text }), h('p', { class: 'status-line', text }), h('div', { class: 'skel skel-line' })));
  }

  function problem(e, retry) {
    const offline = e instanceof LiveError && (e.kind === 'offline' || e.kind === 'unreachable' || e.kind === 'not_configured');
    show(h('div', { class: 'msg warn' },
      h('p', { text: e instanceof LiveError ? e.message : 'Something went wrong while reading that token. Try again.' }),
      h('div', { class: 'tools' },
        retry && !(e instanceof LiveError && ['not_found', 'bad_request', 'not_configured'].includes(e.kind)) ? h('button', { class: 'btn small', type: 'button', onclick: retry }, 'Try again') : null,
        offline ? h('span', { class: 'small muted', text: 'Tokens that are in the study still work. Pick one of the examples above.' }) : null)));
  }

  function setUrl(token, push) {
    const next = `${location.pathname}${buildState({ token, section: token ? 'lookup' : null })}`;
    if (next === `${location.pathname}${location.search}${location.hash}`) return;
    history[push ? 'pushState' : 'replaceState']({ token }, '', next);
  }

  async function resolveMint(mint, { push = true, refresh = false } = {}) {
    const my = ++runId;
    input.value = mint;
    busy(true);
    try {
      let model = refresh ? null : findInStudy(mint, study);
      if (!model) {
        skeleton('Reading the token');
        model = await liveModel(mint, study, (m) => { if (my === runId) skeleton(m); });
      }
      if (my !== runId) return;
      show(renderResult(model, study, { onRefresh: () => resolveMint(mint, { push: false, refresh: true }) }));
      setUrl(mint, push);
      result.querySelector('.ticket, .msg')?.setAttribute('tabindex', '-1');
    } catch (e) {
      if (my !== runId) return;
      problem(e, () => resolveMint(mint, { push: false, refresh }));
    } finally { if (my === runId) busy(false); }
  }

  async function byName(term, { push = true } = {}) {
    const my = ++runId;
    busy(true);
    skeleton(`Searching for "${term}"`);
    try {
      const local = searchStudy(term, study);
      let live = [];
      let liveError = null;
      try { live = await searchLive(term); } catch (e) { liveError = e; }
      if (my !== runId) return;
      const seen = new Set(local.map((x) => x.mint));
      const all = [...local, ...live.filter((x) => !seen.has(x.mint))];
      if (all.length === 1) { busy(false); return resolveMint(all[0].mint, { push }); }
      if (!all.length) {
        show(h('div', { class: 'msg warn' }, h('p', { text: `Nothing matched "${term}".` }),
          h('p', { text: liveError ? `${liveError.message} Searching the study found nothing either.` : 'Try the token address instead. It is the long code on its page at GeckoTerminal or CoinGecko.' })));
      } else {
        show(h('div', null, h('p', { text: `${all.length} matches for "${term}". Pick one.` }),
          h('ul', { class: 'pick' }, all.map((x) => h('li', null, h('button', { type: 'button', onclick: () => resolveMint(x.mint) },
            h('span', null, h('strong', { text: x.name }), x.symbol ? ` ${x.symbol}` : ''), h('span', { class: 'small muted', text: `${x.where}, ${shortAddress(x.mint)}` })))))));
        if (liveError) result.append(h('p', { class: 'small muted', text: `${liveError.message} Only study results are shown.` }));
      }
    } finally { if (my === runId) busy(false); }
  }

  async function run(term, opts) {
    const t = String(term || '').trim();
    if (!t) { show(h('div', { class: 'msg' }, h('p', { text: 'Type or paste a token address or a name first.' }))); input.focus(); return; }
    if (isMint(t)) return resolveMint(t, opts);
    if (t.length < 2) { show(h('div', { class: 'msg' }, h('p', { text: 'Use at least two letters to search by name.' }))); return; }
    return byName(t, opts);
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); run(input.value, { push: true }); });

  // examples from the study itself
  const ex = document.getElementById('examples');
  const picks = [];
  if (study.cohort && study.cohort.tokens.length) {
    const t = study.cohort.tokens;
    picks.push(t[Math.floor(t.length / 2)], t[t.length - 1]);
  }
  if (study.waiting && study.waiting.queue.length) picks.push(study.waiting.queue[0]);
  if (picks.length) {
    ex.append(h('span', { class: 'small muted', text: 'Try:' }));
    for (const p of picks) ex.append(h('button', { class: 'chip', type: 'button', onclick: () => run(p.mint, { push: true }) }, p.name));
  }

  return {
    run: (term) => run(term, { push: true }),
    /** Apply the address bar. Does not add history entries. */
    apply(token) {
      if (!token) { runId++; busy(false); input.value = ''; clear(result); return; }
      return run(token, { push: false });
    },
  };
}
