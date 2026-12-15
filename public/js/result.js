// The look-up result: a ticket, where it sits, and for unlisted tokens the founder check.
import { h } from './dom.js';
import { drawStrip } from './charts/strip.js';
import { rangeBar } from './charts/rangebar.js';
import { duration, days as fmtDays, usd, count, percent, date, dateTime, dexName, compact, shortAddress } from './lib/format.js';
import { bigNumber, isCapped, cappedBig, cappedHeadline, cappedLowerBoundDays, shareText, POOL_CAP } from './lib/ticket.js';
import { readMint } from './live.js';
import { rankAmong, quantile } from './lib/stats.js';
import { readinessRows, infoCount } from './lib/readiness.js';
import { buildState } from './lib/urlstate.js';
import { openShare } from './share.js';
import { copyText, toast } from './dom.js';
import { DAY } from './lib/wait.js';

export { bigNumber };

const exchangeName = dexName;

export function cohortWaits(study) {
  return study.cohort ? study.cohort.tokens.filter((t) => !t.negative).map((t) => t.waitDays) : [];
}

/** What the mint account says, in plain words. */
export function chainWords(c) {
  const ext = c.extensions || [];
  return {
    mint: c.mintAuthority ? `Still active. Its holder (${shortAddress(c.mintAuthority)}) can create more supply.` : 'Revoked. No more supply can be created.',
    freeze: c.freezeAuthority ? `Active. Its holder (${shortAddress(c.freezeAuthority)}) can freeze token accounts.` : 'None. Token accounts cannot be frozen.',
    supply: compact(Number(c.supply) / 10 ** c.decimals),
    program: c.program === 'spl-token-2022' ? `Token-2022 program${ext.length ? `, with extensions: ${ext.join(', ')}` : ''}` : 'Original token program',
  };
}

function whereBlock(model, study) {
  const wrap = h('div', { class: 'where' });
  const c = study.cohort;
  if (isCapped(model)) return wrap; // no first pool, so no wait to place among the others
  if (model.listed && model.waitSeconds != null && !model.negative) {
    const d = model.waitSeconds / DAY;
    let items, summary, scope, note = null;
    if (model.exact && c) {
      items = c.tokens.filter((t) => !t.negative && t.mint !== model.mint).map((t) => ({ key: t.mint, label: t.name, days: t.waitDays }));
      const waits = cohortWaits(study);
      const r = rankAmong(waits, d);
      summary = `${r.above} of the ${r.n} tokens listed in the same 24 days waited longer, ${r.below} waited less${r.equal ? `, ${r.equal} the same` : ''}.`;
      scope = c.summary;
    } else if (study.long && model.quarter) {
      const rows = study.long.rows.filter((r) => r.quarter === model.quarter && !r.negative && r.mint !== model.mint);
      items = rows.map((r) => ({ key: r.mint, label: r.name, days: r.waitDays }));
      const r = rankAmong(rows.map((x) => x.waitDays), d);
      summary = r.n >= 10
        ? `Among ${r.n} sampled tokens first tracked in ${model.quarter}, ${r.above} waited longer and ${r.below} waited less. These dates are approximate, to about a day.`
        : `Only ${r.n} sampled tokens were first tracked in ${model.quarter}, too few to compare with.`;
      scope = null;
      note = r.n < 10 ? null : null;
      if (r.n < 10) items = [];
    }
    if (items && items.length) {
      const host = h('div', { class: 'chart' });
      wrap.append(h('p', { text: summary }), host);
      const s0 = scope || {};
      queueMicrotask(() => drawStrip(host, {
        items: [...items, { key: 'you', label: model.name, days: Math.max(d, 0.3), you: true }], compact: true,
        median: s0.median, q1: s0.q1, q3: s0.q3, ariaLabel: `Where ${model.name} sits among other tokens`,
      }));
    } else if (summary) wrap.append(h('p', { text: summary }));
    if (note) wrap.append(h('p', { class: 'muted', text: note }));
  } else if (!model.listed && model.firstPoolAt && c) {
    const age = (model.asOf - model.firstPoolAt) / DAY;
    const waits = cohortWaits(study);
    const r = rankAmong(waits, age);
    wrap.append(h('p', { text: `It has traded for ${fmtDays(age)} without a listing. ${r.below} of the ${r.n} tokens listed in the last 24 days waited less than that, and ${r.above} waited longer. Time alone does not decide a listing.` }));
    const host = h('div', { class: 'chart' });
    wrap.append(host);
    queueMicrotask(() => drawStrip(host, {
      items: [...c.tokens.filter((t) => !t.negative).map((t) => ({ key: t.mint, label: t.name, days: t.waitDays })), { key: 'you', label: `${model.name} so far`, days: Math.max(age, 0.3), you: true }],
      compact: true, median: c.summary.median, q1: c.summary.q1, q3: c.summary.q3, ariaLabel: `How long ${model.name} has traded, among the waits of listed tokens`,
    }));
  }
  return wrap;
}

/** What the mint account says, as facts a founder can act on. */
export function chainFacts(c) {
  const mint = c.mintAuthority
    ? `Mint authority is still active. ${shortAddress(c.mintAuthority)} can create more supply, and anyone can see that on the chain. Revoking it cannot be undone.`
    : 'Mint authority is revoked. Nobody can create more supply, and anyone can check that on the chain.';
  const freeze = c.freezeAuthority
    ? `Freeze authority is active. ${shortAddress(c.freezeAuthority)} can freeze any holder's token account. Revoking it cannot be undone.`
    : 'There is no freeze authority. No holder\'s token account can be frozen.';
  return { mint, freeze, mintActive: !!c.mintAuthority, freezeActive: !!c.freezeAuthority };
}

function founderSheet(model, study, chain) {
  const c = study.cohort;
  const tokens = c ? c.tokens.filter((t) => !t.negative) : [];
  const capped = isCapped(model);
  const age = model.firstPoolAt && !capped ? (model.asOf - model.firstPoolAt) / DAY : null;
  const rows = readinessRows([
    { key: 'age', label: 'Time since first pool', value: age, cohort: tokens.map((t) => t.waitDays), fmt: (v) => fmtDays(v), what: 'Days from first pool to listing' },
    { key: 'liq', label: 'Liquidity', value: model.liquidityUsd, cohort: tokens.map((t) => t.liquidityUsd), fmt: usd, what: 'Liquidity of listed tokens, measured at the study date' },
    { key: 'vol', label: 'Volume in the last seven days', value: model.volume7d, cohort: tokens.map((t) => t.volume7dBefore), fmt: usd, what: 'Volume in the 168 hours before listing' },
    { key: 'pools', label: 'Number of pools', value: capped ? null : model.poolCount, cohort: tokens.map((t) => t.poolCount), fmt: (v) => count(v), what: 'Pools of listed tokens, at the study date' },
  ]);
  const sheet = h('div', { class: 'sheet', id: 'founder-check' });
  sheet.append(h('h3', { text: 'Founder check' }));
  sheet.append(h('p', { text: `Solana first: what the token's mint account says. Then where this token stands against the ${tokens.length} Solana tokens CoinGecko listed in the last 24 days, measured around the moment they were listed. It is a comparison, not a score and not a prediction. CoinGecko decides listings by its own rules.` }));

  // what the chain says: the first lines of the check
  const chainValue = h('span', { class: 'value', text: 'Reading the chain' });
  const chainWordsEl = h('div', null);
  const mints = study.mints;
  const compare = mints && mints.cohort && mints.cohort.n
    ? `Among the ${mints.cohort.n} listed tokens, ${mints.cohort.mintRevoked} had the mint authority revoked and ${mints.cohort.freezeNone} had no freeze authority, read at the study date. A revoked authority cannot be restored, but it may have been revoked after listing.`
    : null;
  sheet.append(h('div', { class: 'sheet-row chain-row' },
    h('div', { class: 'what' }, 'Mint and freeze authority', h('span', { class: 'small muted', style: { display: 'block', fontWeight: 400 }, text: 'Read from the token\'s mint account on Solana' })),
    h('div', null, chainValue, chainWordsEl, compare ? h('p', { class: 'words', style: { marginTop: '.4rem' }, text: compare }) : null)));
  chain.then((ch) => {
    const f = chainFacts(ch);
    const w = chainWords(ch);
    chainValue.textContent = `Mint authority ${ch.mintAuthority ? 'active' : 'revoked'}, freeze authority ${ch.freezeAuthority ? 'active' : 'none'}`;
    chainWordsEl.replaceChildren(h('ul', { class: 'checks', style: { display: 'block' } },
      h('li', { class: f.mintActive ? 'no' : '', text: f.mint }), h('li', { class: f.freezeActive ? 'no' : '', text: f.freeze }),
      h('li', { text: `Decimals: ${ch.decimals}. Supply: ${w.supply}.` }), h('li', { text: `Program: ${w.program}.` })));
  }).catch((e) => { chainValue.textContent = 'Could not read the chain just now'; chainWordsEl.replaceChildren(h('p', { class: 'words', text: `${e.message} The rest of the sheet does not depend on it.` })); });

  for (const r of rows) {
    const words = r.key === 'age' && capped
      ? `Cannot be worked out. This token has ${POOL_CAP} or more pools, so its first pool cannot be pinned down.`
      : r.key === 'pools' && capped
        ? `${POOL_CAP} or more, which is more than any listed token in the comparison.`
        : r.band === 'unknown'
          ? 'Not enough data to compare.'
          : `${r.band === 'inside' ? 'Inside' : r.band === 'below' ? 'Below' : 'Above'} the middle half of listed tokens, which ran from ${r.fmt(r.q1)} to ${r.fmt(r.q3)} (median ${r.fmt(r.median)}). Higher than ${percent(r.share)} of them.`;
    sheet.append(h('div', { class: 'sheet-row' },
      h('div', { class: 'what' }, r.label, h('span', { class: 'small muted', style: { display: 'block', fontWeight: 400 }, text: r.what })),
      h('div', null,
        h('span', { class: 'value', text: r.key === 'age' && capped ? 'Not known' : r.key === 'pools' && capped ? `${POOL_CAP} or more` : Number.isFinite(r.value) ? r.fmt(r.value) : 'Unknown' }),
        h('p', { class: 'words', text: words }),
        r.band !== 'unknown' && r.value > 0 && !capped ? rangeBar({ value: r.value, q1: r.q1, median: r.median, q3: r.q3, p5: quantile(r.cohort, 0.05), p95: quantile(r.cohort, 0.95), format: r.fmt }) : null)));
  }
  // public information
  const inf = model.info || {};
  const labels = [['website', 'Website'], ['socials', 'Social links'], ['description', 'Description'], ['image', 'Image']];
  const share = (k) => (tokens.length ? tokens.filter((t) => t.info && t.info[k]).length : 0);
  sheet.append(h('div', { class: 'sheet-row' },
    h('div', { class: 'what' }, 'Public information on GeckoTerminal', h('span', { class: 'small muted', style: { display: 'block', fontWeight: 400 }, text: 'Filled in or missing' })),
    h('div', null,
      h('span', { class: 'value', text: `${infoCount(inf)} of 4 filled in` }),
      h('ul', { class: 'checks' }, labels.map(([k, l]) => h('li', { class: inf[k] ? '' : 'no' }, `${l}: ${inf[k] ? 'filled in' : 'missing'}`))),
      h('p', { class: 'words', style: { marginTop: '.4rem' }, text: `Among the ${tokens.length} listed tokens: ${labels.map(([k, l]) => `${l.toLowerCase()} ${share(k)}`).join(', ')}.` }))));
  sheet.append(h('p', { class: 'sheet-note small muted', text: 'Liquidity and pool counts for listed tokens are read at the study date, up to 24 days after they were listed. GeckoTerminal does not keep their value on the day.' }));
  sheet.append(h('p', { class: 'sheet-note' }, 'What CoinGecko requires is set out in ', h('a', { href: 'https://support.coingecko.com/hc/en-us/articles/7291312302617-How-to-list-new-cryptocurrencies-on-CoinGecko', target: '_blank', rel: 'noopener' }, "CoinGecko's own listing guide"), '. Nothing on this page promises a listing or a timeline.'));
  return sheet;
}

export function shareSpecFor(model, study) {
  const c = study.cohort;
  const link = `${location.origin}${location.pathname}${buildState({ token: model.mint, section: 'lookup' })}`;
  const spec = shareText(model, { cohortWaits: cohortWaits(study), cohortMedian: c ? c.summary.median : null });
  return { spec, link };
}

export function renderResult(model, study, { onRefresh } = {}) {
  const frag = document.createDocumentFragment();
  const unlisted = !model.listed;
  const capped = isCapped(model);
  if (model.noPools) {
    frag.append(h('div', { class: 'msg warn' }, h('p', { text: `${model.name || 'This token'} is known to GeckoTerminal, but it has no pools. With no pool there is no first pool to measure from.` }),
      h('p', { class: 'small muted', text: `Address ${model.mint}` })));
    return frag;
  }
  if (model.listed && model.listedAt == null && !capped) {
    // listed, but no time found
    frag.append(h('div', { class: 'msg' }, h('p', { text: `${model.name} is listed on CoinGecko, but the listing time could not be read just now.` }), h('p', { class: 'muted', text: 'Try again in a minute. If it keeps happening, the proxy may be rate limited.' })));
    return frag;
  }
  if (model.kind === 'excluded' && !capped) {
    frag.append(h('div', { class: 'msg' }, h('p', { text: `${model.name} was listed on ${dateTime(model.listedAt)}.` }),
      h('p', { text: `It is left out of the numbers: ${model.excludedReason}.` })));
    return frag;
  }
  const secs = capped ? null : unlisted ? model.asOf - model.firstPoolAt : model.waitSeconds;
  const big = capped ? cappedBig() : bigNumber(secs);
  const chain = readMint(model.mint);
  const mintDd = h('dd', { text: 'Reading the chain' }), freezeDd = h('dd', { text: 'Reading the chain' });
  chain.then((c) => { const w = chainWords(c); mintDd.textContent = w.mint; freezeDd.textContent = w.freeze; })
    .catch(() => { mintDd.textContent = 'Could not read just now'; freezeDd.textContent = 'Could not read just now'; });
  const stubLabel = capped ? 'pools' : model.negative ? `${big.unit} before the first pool` : `${big.unit} ${unlisted ? 'trading' : 'waited'}`;
  const waited = capped
    ? h('div', { class: 'waited' }, h('em', { text: 'More pools than can be listed.' }), ' Its first pool cannot be pinned down.')
    : unlisted
      ? h('div', { class: 'waited' }, 'Not listed on CoinGecko. Trading for ', h('em', { text: duration(secs) }))
      : model.negative
        ? h('div', { class: 'waited' }, 'Listed ', h('em', { text: duration(model.waitSeconds) }))
        : h('div', { class: 'waited' }, 'Waited ', h('em', { text: duration(secs) }), ' for a listing');
  const firstPool = capped
    ? (model.firstPoolAt
      ? `Cannot be pinned down. GeckoTerminal can list ${POOL_CAP} pools for a token and this one has that many or more. The earliest of those ${POOL_CAP} is ${dateTime(model.firstPoolAt)} on ${exchangeName(model.firstPoolDex)}, and an earlier pool may exist.`
      : `Cannot be pinned down. GeckoTerminal can list ${POOL_CAP} pools for a token and this one has that many or more.`)
    : `${dateTime(model.firstPoolAt)} on ${exchangeName(model.firstPoolDex)}`;
  const ticket = h('div', { class: 'ticket', style: { viewTransitionName: 'result' } },
    h('div', { class: 'ticket-main' },
      h('div', { class: 'stub' }, h('span', { class: big.n.length > 3 ? 'no wide' : 'no', text: big.n }), h('span', { class: 'small', text: stubLabel })),
      h('div', { class: 'body' },
        h('h3', { text: model.name }),
        h('span', { class: 'sym', text: model.symbol || '' }),
        waited,
        h('dl', null,
          h('dt', { text: 'First pool' }), h('dd', { text: firstPool }),
          unlisted ? null : h('dt', { text: 'Listed' }), unlisted ? null : h('dd', { text: `${dateTime(model.listedAt)}${model.exact ? '' : ', approximate (first point of CoinGecko\'s chart, to about a day)'}` }),
          h('dt', { text: 'Pools' }), h('dd', { text: capped ? `${POOL_CAP} or more` : count(model.poolCount) }),
          h('dt', { text: 'Mint authority' }), mintDd, h('dt', { text: 'Freeze authority' }), freezeDd,
          h('dt', { text: 'Address' }), h('dd', { class: 'addr', title: model.mint, text: model.mint })))));
  frag.append(ticket);
  if (capped) {
    const lb = cappedLowerBoundDays(model);
    frag.append(h('p', { class: 'msg', text: lb != null
      ? `CoinGecko's new-coins list gives the exact listing time. Counting from the earliest pool that could be read, the wait was at least ${fmtDays(lb)}. The first pool may be older, so the real wait is longer by an amount nobody can read from this data.`
      : 'With no first pool there is no wait to show, and the page does not guess one.' }));
  }
  if (model.negative && !capped) frag.append(h('p', { class: 'msg', text: 'CoinGecko listed this token before the first pool GeckoTerminal knows about. That happens when the listing came first, when the token had its first pool somewhere GeckoTerminal does not cover, or when its earliest pool was never indexed. It is counted separately and not treated as a wait.' }));
  frag.append(whereBlock(model, study));

  const { spec, link } = shareSpecFor(model, study);
  frag.append(h('div', { class: 'tools' },
    h('button', { class: 'btn', type: 'button', onclick: () => openShare(spec, link) }, 'Make share card'),
    h('button', { class: 'btn quiet', type: 'button', onclick: async () => toast((await copyText(link)) ? 'Link copied.' : 'Could not copy. Copy the address bar instead.') }, 'Copy link'),
    (model.source === 'study' || model.source === 'saved') && onRefresh ? h('button', { class: 'btn quiet', type: 'button', onclick: onRefresh }, 'Refresh from CoinGecko now') : null));
  if (model.source === 'study') frag.append(h('p', { class: 'small muted', text: `From the study run on ${date(model.asOf)}.` }));
  else if (model.source === 'saved') frag.append(h('p', { class: 'small muted', text: `Saved look-up from ${dateTime(model.asOf)}, so this page did not read it just now. A new read needs a CoinGecko key on the server. Data by CoinGecko API.` }));
  else frag.append(h('p', { class: 'small muted', text: `Read live on ${dateTime(model.asOf)} through GeckoTerminal. Data by CoinGecko API.` }));
  if (unlisted && study.cohort) frag.append(founderSheet(model, study, chain));
  return frag;
}
