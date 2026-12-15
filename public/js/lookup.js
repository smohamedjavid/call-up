// The look-up form: addresses, names, states, history.
import { h, mount, clear, transition } from './dom.js';
import { buildState } from './lib/urlstate.js';
import { classifyInput, inputMessage } from './lib/lookupinput.js';
import { buildWaitingRows } from './lib/lookalike.js';
import { findInStudy, searchStudy, searchLive, liveModel } from './token.js';
import { renderResult } from './result.js';
import { LiveError } from './live.js';
import { shortAddress } from './lib/format.js';
import { icon } from './icons.js';

/** The example chips, in order. Pure, so a test can check that every chip has a saved answer. */
export function exampleChips(study) {
  const picks = [];
  const known = study.examples && study.examples.chips && study.examples.models ? study.examples.chips.filter((m) => study.examples.models[m]) : [];
  for (const m of known.slice(0, 1)) picks.push({ mint: m, name: study.examples.models[m].name });
  if (study.cohort && study.cohort.tokens.length) {
    const t = study.cohort.tokens;
    picks.push(t[Math.floor(t.length / 2)]);
  }
  const rows = study.waiting ? buildWaitingRows(study.waiting.queue).rows : [];
  if (rows.length) picks.push(rows[0]);
  return picks;
}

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
    const live = e instanceof LiveError;
    const plain = live && e.kind === 'not_configured';
    const offline = live && (e.kind === 'offline' || e.kind === 'unreachable' || plain);
    show(h('div', { class: plain ? 'msg' : 'msg warn' },
      h('p', { text: live ? e.message : 'Something went wrong while reading that token. Try again.' }),
      h('div', { class: 'tools' },
        retry && !(live && ['not_found', 'bad_request', 'not_configured'].includes(e.kind)) ? h('button', { class: 'btn small', type: 'button', onclick: retry }, 'Try again') : null,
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
          h('p', { text: liveError ? `${liveError.message} The study has nothing under that name either.` : 'Try the token address instead. It is the long code on its page at GeckoTerminal or CoinGecko.' })));
      } else {
        show(h('div', null, h('p', { text: `${all.length} matches for "${term}". Pick one.` }),
          h('ul', { class: 'pick' }, all.map((x) => h('li', null, h('button', { type: 'button', onclick: () => resolveMint(x.mint) },
            h('span', null, h('strong', { text: x.name }), x.symbol ? ` ${x.symbol}` : ''), h('span', { class: 'small muted', text: `${x.where}, ${shortAddress(x.mint)}` })))))));
        if (liveError) result.append(h('p', { class: 'small muted', text: `${liveError.message} Only study results are shown.` }));
      }
    } finally { if (my === runId) busy(false); }
  }

  async function run(term, opts) {
    const c = classifyInput(term);
    const msg = inputMessage(c);
    if (msg) { show(h('div', { class: 'msg' }, h('p', { text: msg }))); if (c.kind === 'empty') input.focus(); return; }
    if (c.kind === 'mint') return resolveMint(c.term, opts);
    return byName(c.term, opts);
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); run(input.value, { push: true }); });

  // examples: one well-known listed token, one long-tail token from the study, one token in the waiting room.
  // All three are answered from the saved files, so they work with no key and no connection.
  const ex = document.getElementById('examples');
  const picks = exampleChips(study);
  if (picks.length) {
    ex.append(h('span', { class: 'small muted', text: 'Try:' }));
    for (const p of picks) ex.append(h('button', { class: 'chip', type: 'button', onclick: () => run(p.mint, { push: true }) }, icon('ticket'), p.name));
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
