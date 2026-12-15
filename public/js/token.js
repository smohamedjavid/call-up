// Turning an address or a name into one model of a token, from the study files or from live data.
import { api, LiveError } from './live.js';
import { parsePool } from './lib/pools.js';
import { earliestPool, isLaunchpad, quarterOf, DAY, HOUR } from './lib/wait.js';
import { infoFields } from './lib/readiness.js';

const NET = '/onchain/networks/solana';
const SKIP_BASE = new Set(['So11111111111111111111111111111111111111112']);

/** Build a model from a record in the study files, or null. */
export function findInStudy(mint, study) {
  const c = study.cohort;
  if (c) {
    const t = c.tokens.find((x) => x.mint === mint);
    if (t) {
      return {
        source: 'study', kind: 'cohort', asOf: c.asOf, mint, name: t.name, symbol: t.symbol, coinId: t.id, listed: true, exact: true,
        listedAt: t.listedAt, firstPoolAt: t.firstPoolAt, firstPoolDex: t.firstPoolDex, waitSeconds: t.waitSeconds, negative: t.negative,
        poolCount: t.poolCount, liquidityUsd: t.liquidityUsd, volume7d: t.volume7dBefore, info: t.info, launchpad: t.launchpad,
      };
    }
    const x = c.excluded.find((e) => e.mint === mint);
    if (x) {
      const capped = /more than 200 pools/.test(x.reason || '');
      return {
        source: 'study', kind: 'excluded', asOf: c.asOf, mint, name: x.name, coinId: x.id, listed: true, exact: true, listedAt: x.listedAt,
        excludedReason: x.reason, poolsCapped: capped, atLeastDays: capped ? x.atLeastWaitDays : null,
      };
    }
  }
  const q = study.waiting && study.waiting.queue.find((x) => x.mint === mint);
  if (q) {
    return {
      source: 'study', kind: 'waiting', asOf: study.waiting.asOf, mint, name: q.name, symbol: q.symbol, listed: false, firstPoolAt: q.firstPoolAt,
      firstPoolDex: q.firstPoolDex, poolCount: q.poolCount, liquidityUsd: q.liquidityUsd, volume7d: q.volume7d, info: q.info, ticket: q.ticket,
      launchpad: q.launchpad,
    };
  }
  const r = study.long && study.long.rows.find((x) => x.mint === mint);
  if (r) {
    return {
      source: 'study', kind: 'long', asOf: study.long.asOf, mint, name: r.name, symbol: r.symbol, coinId: r.id, listed: true, exact: false,
      listedAt: r.trackedAt, firstPoolAt: r.firstPoolAt, firstPoolDex: r.dex, waitSeconds: r.waitDays * DAY, negative: r.negative, poolCount: r.poolCount, quarter: r.quarter,
    };
  }
  const ex = study.examples && study.examples.models && study.examples.models[mint];
  if (ex) return { ...ex, source: 'saved', savedAt: study.examples.savedAt };
  return null;
}

/** Matches by name or symbol in the study files. */
export function searchStudy(term, study) {
  const t = term.toLowerCase();
  const out = new Map();
  const add = (mint, name, symbol, where) => {
    if (!mint || out.has(mint)) return;
    if (`${name} ${symbol}`.toLowerCase().includes(t)) out.set(mint, { mint, name, symbol, where });
  };
  if (study.cohort) { for (const x of study.cohort.tokens) add(x.mint, x.name, x.symbol, 'Listed this month'); for (const x of study.cohort.excluded) add(x.mint, x.name, '', 'Listed this month'); }
  if (study.waiting) for (const x of study.waiting.queue) add(x.mint, x.name, x.symbol, 'In the waiting room');
  if (study.long) for (const x of study.long.rows) add(x.mint, x.name, x.symbol, 'Listed earlier');
  return [...out.values()].sort((a, b) => {
    const ea = a.name.toLowerCase() === t || (a.symbol || '').toLowerCase() === t, eb = b.name.toLowerCase() === t || (b.symbol || '').toLowerCase() === t;
    return Number(eb) - Number(ea);
  }).slice(0, 8);
}

export async function searchLive(term) {
  const j = await api('/onchain/search/pools', { query: term });
  const seen = new Map();
  for (const p of j.data || []) {
    const base = parsePool(p).base;
    if (!base || SKIP_BASE.has(base) || seen.has(base)) continue;
    seen.set(base, { mint: base, name: String((p.attributes.name || '').split(' / ')[0] || base), symbol: '', where: 'On GeckoTerminal' });
  }
  return [...seen.values()].slice(0, 8);
}

const hourStart = (s) => Math.floor(s / HOUR) * HOUR;

/** Read one token from live data through the proxy. progress(message) tells the page what is happening. */
export async function liveModel(mint, study, progress = () => {}) {
  const now = Math.floor(Date.now() / 1000);
  progress('Reading the token');
  const tok = (await api(`${NET}/tokens/${mint}`)).data.attributes;
  let info = null;
  try { info = (await api(`${NET}/tokens/${mint}/info`)).data.attributes; } catch (e) { if (e instanceof LiveError && e.kind === 'rate_limited') throw e; }

  const model = {
    source: 'live', kind: 'live', asOf: now, mint, name: tok.name, symbol: tok.symbol, image: tok.image_url && !/missing/.test(tok.image_url) ? tok.image_url : null,
    coinId: tok.coingecko_coin_id || null, listed: !!tok.coingecko_coin_id, fdvUsd: Number(tok.fdv_usd) || null,
    liquidityUsd: Number(tok.total_reserve_in_usd) || 0, info: infoFields(info), volumeH24: Number((tok.volume_usd || {}).h24) || 0,
  };

  progress('Reading its pools');
  const pools = [];
  let capped = false;
  const page1 = (await api(`${NET}/tokens/${mint}/pools`, { page: '1' })).data || [];
  pools.push(...page1.map(parsePool));
  if (page1.length === 20) {
    // a full first page: read the other nine pages together
    const rest = await Promise.all(Array.from({ length: 9 }, (_, i) => api(`${NET}/tokens/${mint}/pools`, { page: String(i + 2) }).then((j) => j.data || [])));
    let full = true;
    for (const rows of rest) { if (!full) break; pools.push(...rows.map(parsePool)); full = rows.length === 20; }
    capped = full;
  }
  model.poolCount = pools.length;
  model.poolsCapped = capped;
  const first = earliestPool(pools);
  if (!first) { model.noPools = true; return model; }
  model.firstPoolAt = first.createdAt;
  model.firstPoolDex = first.dex;
  model.launchpad = isLaunchpad(first.dex);

  if (!model.listed) {
    progress('Adding up its last seven days of trading');
    const top = pools.slice().sort((a, b) => b.reserveUsd - a.reserveUsd).slice(0, 3);
    const nowH = hourStart(now);
    const lists = await Promise.all(top.map((p) => api(`${NET}/pools/${p.address}/ohlcv/hour`, { before_timestamp: String(nowH), limit: '168' }).then((j) => j.data.attributes.ohlcv_list).catch(() => null)));
    if (lists.every((l) => l)) {
      model.volume7d = lists.flat().filter((c) => c[0] >= nowH - 168 * HOUR).reduce((s2, c) => s2 + (Number(c[5]) || 0), 0);
    } else model.volume7d = null;
    return model;
  }

  // listed: exact time if it is in the new-coins list, otherwise the first point of the coin chart
  progress('Finding when it was listed');
  let exactAt = null;
  try {
    const list = await api('/coins/list/new');
    const hit = (Array.isArray(list) ? list : []).find((c) => c.id === model.coinId);
    if (hit) exactAt = Number(hit.activated_at);
  } catch (e) { if (e instanceof LiveError && e.kind === 'rate_limited') throw e; }
  if (exactAt) { model.listedAt = exactAt; model.exact = true; }
  else {
    try {
      const j = await api(`/coins/${model.coinId}/market_chart/range`, { from: '0', to: String(now) });
      const p0 = j.prices && j.prices[0];
      if (p0) { model.listedAt = Math.floor(p0[0] / 1000); model.exact = false; model.quarter = quarterOf(model.listedAt); }
    } catch (e) { if (e instanceof LiveError && e.kind === 'rate_limited') throw e; }
  }
  // With 200 or more pools the first pool cannot be pinned down, so there is no wait: only the listing time is kept.
  if (model.listedAt && !capped) {
    model.waitSeconds = model.listedAt - model.firstPoolAt;
    model.negative = model.waitSeconds < 0;
  }
  return model;
}
