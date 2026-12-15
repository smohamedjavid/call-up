// The study sections of the page. Each function fills one section from the loaded JSON.
import { h, mount, table, toast, copyText } from './dom.js';
import { drawStrip } from './charts/strip.js';
import { drawLongView, THIN } from './charts/longview.js';
import { drawGroups } from './charts/groups.js';
import { drawEffect, MIN_N } from './charts/effectchart.js';
import { duration, days as fmtDays, usd, count, percent, date, dateTime, dexName } from './lib/format.js';
import { csvButton, COLUMNS } from './exports.js';
import { shareButton } from './share.js';
import { flapTo, feedIn } from './motion.js';
import { bigNumber } from './result.js';
import { buildState } from './lib/urlstate.js';
import { buildWaitingRows, MIN_LIQUIDITY_USD, MAX_TURNOVER } from './lib/lookalike.js';
import { describeRun } from './lib/scoretext.js';
import { DAY } from './lib/wait.js';

const D = (x) => x * DAY;
const plural = (n, a, b) => (n === 1 ? a : b);
const linkTo = (section) => `${location.origin}${location.pathname}${buildState({ section })}`;

function problem(host, what, err) {
  mount(host, h('div', { class: 'msg warn' }, h('p', { text: `${what} could not be loaded${err ? ` (${err})` : ''}.` }),
    h('p', { text: 'If you opened this file directly from disk, start the page with npm run dev instead. Otherwise reload and try again.' })));
}
export const sectionProblem = problem;

// ---------------------------------------------------------------- headline, board, distribution
/** The board carries the wait. The headline carries what the listing effect study found around it: where volume peaks. */
function volumePath(study) {
  const E = study.effect;
  if (!E || !E.daily) return null;
  const at = (k) => E.daily.volume.find((r) => r.k === k);
  const before = at(-1), day = at(1);
  if (!before || !day || before.n < MIN_N || day.n < MIN_N) return null;
  const peak = E.daily.volume.filter((r) => r.n >= MIN_N).reduce((a, r) => (r.median > a.median ? r : a));
  return { before, day, peak };
}
function headlineFor(study) {
  const v = volumePath(study);
  return v && v.peak.k === -1 && v.before.median > 1 && v.day.median < 1 ? 'Trading peaks the day before CoinGecko lists a Solana token.' : null;
}
function renderProof(study) {
  const el = document.getElementById('proof');
  const v = volumePath(study);
  if (!el || !v || !headlineFor(study)) { el?.remove(); return; }
  const x = (r) => r.median.toFixed(2).replace(/0$/, '');
  mount(el,
    `The median token traded ${x(v.before)} times its listing-day volume the day before it was listed, and ${x(v.day)} times the day after (${v.day.n} tokens). `,
    'This shows what happened around listings, not what listing did. ',
    h('a', { href: '#listing-effect', text: 'See the day-by-day curves' }), '.');
}


export function renderTop(study, errors) {
  const c = study.cohort;
  const board = document.getElementById('board');
  if (!c) { problem(document.getElementById('dist-chart'), 'The study', errors.cohort); mount(board, h('div', { class: 'serving' }, 'Now serving'), h('div', { class: 'cap' }, 'No data loaded.')); return; }
  const s = c.summary;
  const b = bigNumber(D(s.median));
  const spoken = `${b.n} ${b.unit}`;
  const big = h('div', { class: 'big', 'aria-hidden': 'true' });
  mount(board,
    h('div', { class: 'serving' }, 'Now serving'),
    h('span', { class: 'visually-hidden', text: spoken }),
    big,
    h('div', { class: 'cap' },
      h('strong', { text: 'Median wait from a Solana token\'s first pool to its CoinGecko listing.' }),
      h('span', { class: 'small', text: `${s.n} tokens, listed ${date(c.period.from)} to ${date(c.period.to)}` })));
  // the board turns over once on load, then stays still
  flapTo(big, b.n, { unitEl: h('span', { class: 'unit', text: b.unit }) });

  const med = fmtDays(s.median);
  document.getElementById('headline').textContent = headlineFor(study) || `A Solana token waits a median of ${med} between its first pool and its CoinGecko listing.`;
  renderProof(study);
  const lower = c.lowerBoundMedianWithCapped;
  document.getElementById('sample').textContent =
    `Sample: the ${s.n} Solana tokens among CoinGecko's 200 newest listings (${c.counts.solana} of the 200 are on Solana). The middle half waited ${fmtDays(s.q1)} to ${fmtDays(s.q3)}; one in ten waited about ${fmtDays(s.p10)} or less and one in ten about ${fmtDays(s.p90)} or more; the longest waited ${fmtDays(s.max)}. `
    + `${c.counts.capped ? `${c.counts.capped} more tokens have over 200 pools, so their first pool cannot be pinned down; counting them at their shortest possible wait, the median would be at least ${fmtDays(lower)}. ` : ''}`
    + `${c.counts.negative} ${plural(c.counts.negative, 'token was', 'tokens were')} listed before ${plural(c.counts.negative, 'its', 'their')} first known pool.`;

  const items = c.tokens.filter((t) => !t.negative).map((t) => ({ key: t.mint, label: t.name, days: t.waitDays }));
  const open = c.excluded.filter((x) => x.atLeastWaitDays != null).map((x) => ({ key: x.mint, label: x.name, days: x.atLeastWaitDays, open: true }));
  const host = document.getElementById('dist-chart');
  host.classList.add('settle-host');
  const pick = (it) => { window.dispatchEvent(new CustomEvent('callup:lookup', { detail: it.key })); };
  drawStrip(host, { items: [...items, ...open], median: s.median, q1: s.q1, q3: s.q3, animate: true, onPick: pick, ariaLabel: `Each ticket is one token. Median ${med}. Use the left and right arrow keys to move between tickets; Enter opens the look-up.` });

  mount(document.getElementById('dist-legend'),
    h('span', null, 'One ticket is one token, placed by how long it waited. The axis is logarithmic: each step right is a bigger multiple of time.'),
    open.length ? h('span', null, `Dashed tickets: ${open.length} tokens with over 200 pools, waited at least this long.`) : null);

  const cols = [
    { label: 'Token', get: (r) => r.name }, { label: 'Wait', get: (r) => duration(r.waitSeconds) }, { label: 'Days', num: true, get: (r) => r.waitDays.toFixed(2) },
    { label: 'First pool (UTC)', get: (r) => dateTime(r.firstPoolAt) }, { label: 'Listed (UTC)', get: (r) => dateTime(r.listedAt) }, { label: 'Exchange of first pool', get: (r) => dexName(r.firstPoolDex) },
  ];
  document.querySelector('#dist-table .table-scroll').replaceChildren(table(cols, c.tokens, `All ${c.tokens.length} tokens, shortest wait first`));

  const bn = bigNumber(D(s.median));
  const spec = { big: bn.n, unit: `${bn.unit} median wait`, title: 'Solana tokens wait for a CoinGecko listing', lines: [`Median of ${s.n} tokens listed ${date(c.period.from)} to ${date(c.period.to)}.`, `Middle half: ${fmtDays(s.q1)} to ${fmtDays(s.q3)}.`], file: 'headline' };
  mount(document.getElementById('dist-tools'),
    shareButton(spec, linkTo('top'), { label: 'the median wait' }),
    csvButton('Download CSV', 'call-up-cohort.csv', COLUMNS.cohort, c.tokens),
    h('button', { class: 'btn quiet small', type: 'button', onclick: async () => toast((await copyText(linkTo('top'))) ? 'Link copied.' : 'Could not copy the link.') }, 'Copy link'));
}

// ---------------------------------------------------------------- long view
export function renderLong(study, errors) {
  const L = study.long;
  const intro = document.getElementById('long-intro');
  if (!L) { problem(intro, 'The long view', errors.long); return; }
  const c = study.cohort;
  const d = L.dropped;
  const dropText = [
    d.bridged ? `${count(d.bridged)} wrapped, bridged or on several chains` : null,
    d['no-pools'] ? `${count(d['no-pools'])} with no pools on GeckoTerminal` : null,
    d['too-many-pools'] ? `${count(d['too-many-pools'])} with over 200 pools` : null,
    d['no-pool-time'] ? `${count(d['no-pool-time'])} with no pool creation time` : null,
    d['no-chart'] ? `${count(d['no-chart'])} with no price chart` : null,
    d.error ? `${count(d.error)} that failed to load` : null,
  ].filter(Boolean);
  mount(intro,
    h('p', { class: 'lede', text: `The exact study only reaches back about 24 days. To look further, this is a seeded random sample of ${count(L.sampled)} of the ${count(L.frameSize)} listed Solana tokens: the first day CoinGecko tracked each one against its earliest pool.` }),
    h('p', { text: `This is approximate. For ${c ? c.validation.equalsListingDayStart : 'most'} of the ${c ? c.validation.n : ''} tokens in the exact cohort the first point of the chart is the start of the listing day, so the dates here are good to about a day and tend to read up to 24 hours early. Tokens are grouped by the quarter they were first tracked, as a stand-in for the quarter they were listed.` }),
    h('p', { text: `Kept ${count(L.kept)} tokens. Dropped ${count(L.sampled - L.kept)}: ${dropText.join('; ')}. ${count(L.negative)} of the kept tokens were first tracked before their earliest known pool and are counted apart from the medians. Older pools may be missing from GeckoTerminal, so waits for early quarters may be too short.` }));
  drawLongView(document.getElementById('long-chart'), L.quarters);
  mount(document.getElementById('long-legend'), h('span', null, 'Grey box: middle half. Line: 10th to 90th percentile. Black bar: median. Faded, dashed: fewer than ' + THIN + ' tokens. The number under each quarter is the count behind it.'));
  const cols = [
    { label: 'Quarter', get: (q) => q.quarter }, { label: 'Tokens', num: true, get: (q) => q.n }, { label: 'Wait known', num: true, get: (q) => q.waitKnown }, { label: 'Before pool', num: true, get: (q) => q.negative },
    { label: 'Median', num: true, get: (q) => (q.medianDays == null ? '' : fmtDays(q.medianDays)) }, { label: 'Middle half', get: (q) => (q.q1 == null ? '' : `${fmtDays(q.q1)} to ${fmtDays(q.q3)}`) },
  ];
  document.querySelector('#long-table .table-scroll').replaceChildren(table(cols, L.quarters, 'Wait by quarter first tracked (approximate)'));
  mount(document.getElementById('long-tools'), csvButton('Download quarters CSV', 'call-up-long-view-quarters.csv', COLUMNS.quarters, L.quarters), csvButton('Download all sampled tokens CSV', 'call-up-long-view-tokens.csv', COLUMNS.long, L.rows));
}

// ---------------------------------------------------------------- what goes with a short wait
/** The groups of one comparison as chart rows, with short labels. */
function compRows(cmp, label) {
  return cmp.rows.map((r) => ({ ...r, label: label(r), sub: r.keyRange ? `${usd(r.keyRange[0])} to ${usd(r.keyRange[1])}` : null }));
}

export function renderWhat(study, errors) {
  const C = study.comps;
  const intro = document.getElementById('what-intro'), body = document.getElementById('what-body');
  if (!C) { problem(intro, 'The comparisons', errors.comps); return; }
  mount(body);
  const csvRows = [];
  const panel = (title, note, cmp, label, host) => {
    const rows = compRows(cmp, label);
    for (const r of rows) csvRows.push({ comparison: title, ...r, verdict: cmp.verdict });
    const chart = h('div', { class: 'chart' });
    host.append(h('div', { class: 'mini' }, h('h3', { text: title }), note ? h('p', { class: 'small muted', text: note }) : null, chart));
    return { chart, rows };
  };
  const draws = [];
  const lp = C.long && C.long.launchpad, lx = C.long && C.long.exchange;
  if (lp && lp.rows.length === 2 && lp.verdict === 'clear') {
    const lo = lp.rows.find((r) => /launchpad/.test(r.label) && !/another/.test(r.label)), hi = lp.rows.find((r) => /another/.test(r.label));
    mount(intro,
      h('p', { class: 'lede', text: `In the longer sample, first pools on launchpads were tracked sooner: a median of ${fmtDays(lo.medianDays)} (${count(lo.n)} tokens) against ${fmtDays(hi.medianDays)} (${count(hi.n)} tokens) for first pools elsewhere. By exchange it reads the same way.` }),
      h('p', { text: 'Take it with care. The dates in the longer sample are approximate, to about a day, and nothing is adjusted for what else differs between the groups, such as when each token launched.' }));
  } else {
    mount(intro, h('p', { class: 'lede', text: 'Simple comparisons of the median wait, one group against another.' }));
  }
  const lead = h('div', { class: 'minis lead' });
  const rest = h('div', { class: 'minis' });
  body.append(lead);
  if (lp) draws.push(panel('Launchpad or not', `Longer sample, ${count(study.long.waitKnown)} tokens`, lp, (r) => (/another/.test(r.label) ? 'Other exchange' : 'Launchpad'), lead));
  if (lx) draws.push(panel('By exchange of the first pool', 'Longer sample. Exchanges with under 25 tokens are in Other.', lx, (r) => dexName(r.label), lead));
  const cohortAll = [C.cohort.exchange, C.cohort.launchpad, C.cohort.earlyVolume, C.cohort.liquidity];
  body.append(h('p', { class: 'small muted rest-note', text: cohortAll.every((x) => x.verdict !== 'clear')
    ? `The other four comparisons use the ${C.cohort.n} tokens of the exact cohort. None showed a clear difference.`
    : `The other four comparisons use the ${C.cohort.n} tokens of the exact cohort.` }), rest);
  const flat = [['By exchange of the first pool', 'Exact cohort. Under 5 tokens go in Other.', C.cohort.exchange, (r) => dexName(r.label)],
    ['Launchpad or not', 'Exact cohort.', C.cohort.launchpad, (r) => (/another/.test(r.label) ? 'Other exchange' : 'Launchpad')],
    ['Trading in the first 24 hours', 'Exact cohort, in thirds by volume on the first pool.', C.cohort.earlyVolume, (r) => r.label],
    ['Liquidity', 'Exact cohort, in thirds, as read at the study date.', C.cohort.liquidity, (r) => r.label]];
  for (const [t, n, cmp, lab] of flat) draws.push(panel(t, n, cmp, lab, rest));
  body.append(h('p', { class: 'small muted shared-caption', text: 'Dot: the median wait of the group. Line: the range that median could plausibly sit in (a 90% interval, found by redrawing the group\'s own tokens many times). A difference is called clear when mixing up the group labels at random spreads the medians that far apart less than 1 time in 20. n: tokens in the group.' }));
  // draw after everything is in the page, so each chart reads its real width
  const drawAll = () => { for (const d of draws) drawGroups(d.chart, d.rows, { domain: [0.5, 200] }); };
  drawAll();
  let t;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(drawAll, 150); });
  mount(document.getElementById('what-tools'), csvButton('Download comparisons CSV', 'call-up-comparisons.csv', COLUMNS.groups, csvRows));
}

// ---------------------------------------------------------------- listing effect
export function renderEffect(study, errors) {
  const E = study.effect;
  const intro = document.getElementById('effect-intro'), grid = document.getElementById('effect-body');
  if (!E) { problem(intro, 'The listing effect', errors.effect); return; }
  const pv = E.daily.paired.volume;
  const at = (series, k) => E.daily[series].find((r) => r.k === k);
  const v1 = at('volume', 1), v3 = at('volume', 3), p1 = at('price', 1), p3 = at('price', 3);
  const words = (r, name) => (r && r.n >= MIN_N ? `${name} ${(r.median * 100).toFixed(0)}% of the listing day (n=${r.n})` : null);
  const finding = [words(v1, 'volume the day after listing was'), words(v3, 'three days after'), words(p1, 'price the day after was'), words(p3, 'three days after')].filter(Boolean);
  mount(intro,
    h('p', { class: 'lede', text: `For the ${E.daily.tokens} exact-cohort tokens with a usable listing day, each token's volume (its three deepest pools added together) and price are divided by its own value on the listing day, so 1 means no change.` }),
    finding.length ? h('p', { text: `Median across tokens: ${finding.join('; ')}.` }) : null,
    pv.n ? h('p', { text: `Token by token, volume in the three full days after listing was higher than in the three days before for ${pv.up} of ${pv.n} tokens and lower for ${pv.down}.` }) : null,
    h('p', { class: 'small muted', text: 'This shows what happened around listings, not what listing did. Tokens are listed after they have traded for a while, new tokens often cool off by themselves, and there is no group of unlisted tokens to compare against.' }));
  const charts = [];
  const draw = (step) => {
    const d = E[step];
    const unit = step === 'daily' ? 'day' : 'hour';
    mount(grid);
    charts.length = 0;
    for (const [key, title] of [['volume', 'Volume'], ['price', 'Price']]) {
      const host = h('div', { class: 'chart' });
      grid.append(h('div', null, h('h3', { text: `${title}, ${step === 'daily' ? 'by day' : 'by hour'}` }), host));
      charts.push([host, d[key], { unit, label: `${title} ${step === 'daily' ? 'by day' : 'by hour'}` }]);
    }
    grid.append(h('p', { class: 'small muted effect-caption', text: `${d.tokens} tokens. Line: median across tokens. Grey band: middle half. The number under each point is how many tokens stand behind it, and points with fewer than ${MIN_N} are not drawn. ${step === 'hourly' ? 'Volume is divided by the average hour of the 24 hours before the listing hour, price by the hour before.' : 'Volume is the three deepest pools added together; price is the close of the deepest pool.'}` }));
    // both charts are drawn after both are in the grid, so each reads the width it will keep
    for (const [host, rows, o] of charts) drawEffect(host, rows, o);
    const rows = [];
    for (const [key] of [['volume'], ['price']]) for (const r of d[key]) rows.push({ series: key, step: unit, ...r });
    const cols = [{ label: 'Series', get: (r) => r.series }, { label: `Offset (${unit}s)`, num: true, get: (r) => r.k }, { label: 'Tokens', num: true, get: (r) => r.n }, { label: 'Median index', num: true, get: (r) => (r.median == null ? '' : r.median.toFixed(2)) }, { label: 'Lower quartile', num: true, get: (r) => (r.q1 == null ? '' : r.q1.toFixed(2)) }, { label: 'Upper quartile', num: true, get: (r) => (r.q3 == null ? '' : r.q3.toFixed(2)) }];
    document.querySelector('#effect-table .table-scroll').replaceChildren(table(cols, rows, `Median path by ${unit}, indexed to the listing ${unit === 'day' ? 'day' : 'hours before'}`));
    mount(document.getElementById('effect-tools'), csvButton('Download CSV', `call-up-listing-effect-${step}.csv`, COLUMNS.effect, rows));
  };
  draw('daily');
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { for (const [host, rows, o] of charts) drawEffect(host, rows, o); }, 150); });
  document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-step]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw(b.dataset.step);
  }));
}

// ---------------------------------------------------------------- waiting room
const SORTS = {
  age: (a, b) => b.ageDays - a.ageDays,
  volume: (a, b) => b.volume7d - a.volume7d,
  liquidity: (a, b) => b.liquidityUsd - a.liquidityUsd,
  recent: (a, b) => a.ageDays - b.ageDays,
};

export function renderWaiting(study, errors, onPick) {
  const W = study.waiting;
  const intro = document.getElementById('waiting-intro'), list = document.getElementById('queue');
  if (!W) { problem(intro, 'The waiting room', errors.waiting); return; }
  const ref = W.cohortReference;
  const { rows, counts: rc } = buildWaitingRows(W.queue);
  mount(intro,
    h('p', { class: 'lede', text: `Tokens that traded at least ${usd(W.threshold.minVolumeH24)} in the last 24 hours across their Solana pools and have no CoinGecko coin id. Written on ${date(W.asOf)} (UTC) and saved as it was, so a later run can check which of them were listed since, and after how long.` }),
    h('p', { text: `${count(W.counts.tokensChecked)} tokens were checked from trending, top-volume and newest pools; ${count(W.counts.withoutCoinId)} had no coin id; ${count(W.counts.heavy)} cleared the volume line; ${count(W.counts.queued)} were saved as tickets${Object.keys(W.counts.skipped).length ? ` (${Object.entries(W.counts.skipped).map(([k, v]) => `${v} left out: ${k === 'capped' ? 'over 200 pools' : k}`).join(', ')})` : ''}.` }),
    h('p', { text: `The list below shows ${count(rc.rows)} rows, not ${count(rc.tickets)}. ${count(rc.single)} are single tokens. ${count(rc.sets)} are sets of look-alikes: ${count(rc.lookalike)} tokens that share a name and symbol, shown as one row each. ${count(rc.liquidity)} tickets are left out for liquidity under ${usd(MIN_LIQUIDITY_USD)}, and ${count(rc.volume)} for a 24-hour volume of more than ${MAX_TURNOVER} times their liquidity.` }),
    h('p', { text: `For comparison, the ${ref.n} listed tokens in the exact cohort waited a median of ${fmtDays(ref.medianWaitDays)}, traded a median of ${usd(ref.medianVolume7d)} in the 168 hours before listing, and held a median of ${usd(ref.medianLiquidity)} of liquidity.` }),
    h('p', { class: 'small muted', text: 'A row is a token that trades and has no coin id. It is not a prediction or a recommendation. A token may be missing a coin id because it is in review, because it does not meet CoinGecko\'s rules, or because nobody has applied. A look-alike row only says that the name is in use, not that CoinGecko is expected to list any of them. Ticket numbers follow arrival: number 1 has traded longest.' }));
  document.getElementById('waiting-sort').hidden = false;
  let showAll = false, fed = false;
  const sel = document.getElementById('queue-sort');
  const draw = () => {
    const sorted = rows.slice().sort(SORTS[sel.value]);
    const shown = showAll ? sorted : sorted.slice(0, 20);
    mount(list, shown.map((q) => {
      const many = q.lookalikes > 1;
      return h('li', { class: 'ticket' }, h('button', { class: 'row', type: 'button', onclick: () => onPick(q.mint), 'aria-label': many ? `${q.name}, ${q.lookalikes} look-alike tokens share this name. Look up the one with most liquidity.` : `Look up ${q.name}, ticket ${q.ticket}` },
        h('div', { class: 'stub' }, h('span', { class: 'no', text: String(q.ticket).padStart(3, '0') })),
        h('div', { class: 'body' },
          h('span', { class: 'nm', text: `${q.name}${q.symbol && q.symbol !== q.name ? ` (${q.symbol})` : ''}` }),
          many ? h('span', { class: 'flag alike', text: `${count(q.lookalikes)} look-alike tokens share this name and symbol` }) : null,
          h('div', { class: 'facts' },
            h('span', null, 'Trading ', h('b', { text: fmtDays(q.ageDays) })), h('span', null, '7-day volume ', h('b', { text: usd(q.volume7d) })),
            h('span', null, 'Liquidity ', h('b', { text: usd(q.liquidityUsd) })), h('span', null, count(q.poolCount), ' ', plural(q.poolCount, 'pool', 'pools')),
            h('span', null, `${q.info ? Object.values(q.info).filter(Boolean).length : 0} of 4 info fields`)),
          many
            ? h('span', { class: 'small muted', text: 'Numbers are for the one with most liquidity. Not counted as waiting for a listing.' })
            : h('span', { class: `flag${q.versus.pastMedianWait ? ' past' : ''}`, text: q.versus.pastMedianWait ? `Past the median wait of ${fmtDays(ref.medianWaitDays)}` : `Under the median wait of ${fmtDays(ref.medianWaitDays)}` }))));
    }));
    if (!fed) { fed = true; feedIn([...list.children]); }
    const more = document.getElementById('waiting-tools');
    mount(more,
      sorted.length > 20 ? h('button', { class: 'btn quiet', type: 'button', onclick: () => { showAll = !showAll; draw(); } }, showAll ? 'Show the first 20' : `Show all ${sorted.length} rows`) : null,
      csvButton('Download CSV', `call-up-waiting-room-${W.runDate}.csv`, COLUMNS.waiting, rows));
  };
  sel.addEventListener('change', draw);
  draw();
}

// ---------------------------------------------------------------- scorecard
export function renderScore(study, errors) {
  const S = study.score, W = study.waiting;
  const body = document.getElementById('score-body');
  if (!S) { problem(body, 'The scorecard', errors.score); return; }
  const parts = [h('p', { class: 'lede', text: 'Each run of the study saves the waiting room as it was written. Later, the same tokens are looked up again to see which now have a CoinGecko coin id, and how long that took. A saved run is never edited.' })];
  if (!S.runs.length) {
    parts.push(h('div', { class: 'msg' }, h('p', { text: `Only one run is saved${W ? ` (${date(W.asOf)})` : ''}, so there is nothing to score yet. Run the study again on a later day.` })));
  }
  for (const r of S.runs) {
    const t = describeRun(r);
    parts.push(h('div', { class: 'msg score-run' },
      h('p', { class: 'score-lead', text: t.lead }),
      t.hold ? h('p', { text: t.hold }) : null,
      h('p', { text: t.rules }),
      h('p', { class: 'small muted', text: t.scale }),
      t.odd ? h('p', { class: 'small muted', text: t.odd }) : null));
    if (r.listed && r.listed.length) {
      const cols = [{ label: 'Token', get: (x) => x.name }, { label: 'Listed (UTC)', get: (x) => dateTime(x.listedAt) }, { label: 'Hours after the list was written', num: true, get: (x) => x.hoursAfter }];
      parts.push(h('div', { class: 'table-scroll' }, table(cols, r.listed, `Tickets from ${date(r.asOf)} that have been listed`)));
    }
  }
  if (W) parts.push(h('p', { class: 'small muted', text: `Saved run: ${date(W.asOf)}, ${count(W.counts.queued)} tickets. Fingerprint of the list (sha-256): ${W.hash.slice(0, 16)}...` }));
  if (S.runs.length) parts.push(h('div', { class: 'tools' }, csvButton('Download CSV', 'call-up-scorecard.csv', COLUMNS.scorecard, S.runs)));
  mount(body, ...parts);
}

export function renderFooter(study) {
  const m = study.meta;
  if (m) document.getElementById('foot-meta').textContent = `Study run on ${date(m.generatedAt)} (UTC), ${count(m.apiCalls.network)} CoinGecko API calls.`;
}
