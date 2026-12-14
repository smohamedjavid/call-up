// One command reproduces every file in public/data/.
//   set -a; . path/to/your.env; set +a; node study/run.mjs [--refresh] [--skip-long]
// The key is read from COINGECKO_API_KEY and only goes in a request header.
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { cg, counters } from './cg.mjs';
import { getMulti } from './fetchers.mjs';
import { runCohort } from './cohort.mjs';
import { runLongView, SAMPLE_SIZE, SEED } from './longview.mjs';
import { runWaitingRoom, snapshotHash, MIN_VOLUME_H24 } from './waiting.mjs';
import { summarize, quantile, median, rankAmong } from '../public/js/lib/stats.js';
import { DAY, HOUR } from '../public/js/lib/wait.js';
import { indexAround, pathSummary, sumOver } from '../public/js/lib/effect.js';
import { buildComparisons } from './comparisons.mjs';
import { runMints, summarizeMints } from './mints.mjs';

const OUT = new URL('../public/data/', import.meta.url);
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const write = (name, obj) => writeFile(new URL(name, OUT), JSON.stringify(obj));
const days = (s) => s / DAY;
const round = (x, d = 3) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

if (!process.env.COINGECKO_API_KEY) { console.error('COINGECKO_API_KEY is not set. See the README.'); process.exit(1); }
await mkdir(new URL('waiting-room/', OUT), { recursive: true });

const now = Math.floor(Date.now() / 1000);
const runDate = new Date(now * 1000).toISOString().slice(0, 10);
log(`run date ${runDate}`);

// ---- lists
const newList = (await cg('/coins/list/new', {}, { maxAgeHours: 6 })).data;
const coinList = (await cg('/coins/list', { include_platform: 'true' }, { maxAgeHours: 6 })).data;
const newIds = new Set(newList.map((c) => c.id));
const newSpan = [Math.min(...newList.map((c) => c.activated_at)), Math.max(...newList.map((c) => c.activated_at))];

// ---- A1: exact cohort
const { joined, records } = await runCohort(newList, coinList, now, log);
const ok = records.filter((r) => r.status === 'ok');
const excluded = records.filter((r) => r.status !== 'ok');
const positive = ok.filter((r) => !r.negative);
const negative = ok.filter((r) => r.negative);
const waitDays = positive.map((r) => days(r.waitSeconds));
const capped = excluded.filter((r) => r.poolsCapped && r.firstPoolSeenAt);
const lowerBounds = capped.map((r) => days(r.listedAt - r.firstPoolSeenAt));
const excludedReasons = {};
for (const r of excluded) excludedReasons[r.reason] = (excludedReasons[r.reason] || 0) + 1;

const share = (pred) => ({ n: waitDays.filter(pred).length, of: waitDays.length });
const trackedGap = ok.filter((r) => r.trackedFirstAt).map((r) => (r.trackedFirstAt - r.listedAt) / HOUR);
const dayStart = (s) => Math.floor(s / DAY) * DAY;

const cohortOut = {
  asOf: now, runDate,
  period: { from: newSpan[0], to: newSpan[1], newListSize: newList.length },
  counts: {
    newList: newList.length, solana: joined.length, used: ok.length,
    waitKnown: positive.length, negative: negative.length,
    excluded: excluded.length, excludedReasons,
    capped: capped.length,
  },
  summary: summarize(waitDays),
  lowerBoundMedianWithCapped: round(median([...waitDays, ...lowerBounds])),
  lowerBoundCappedDays: lowerBounds.map((d) => round(d, 2)),
  shares: {
    under1: share((d) => d < 1), under3: share((d) => d < 3), under7: share((d) => d < 7),
    under30: share((d) => d < 30), over30: share((d) => d >= 30),
  },
  validation: {
    n: trackedGap.length,
    firstChartPointHoursFromListing: summarize(trackedGap),
    equalsListingDayStart: ok.filter((r) => r.trackedFirstAt === dayStart(r.listedAt)).length,
    withinOneDayBefore: ok.filter((r) => r.trackedFirstAt != null && r.listedAt - r.trackedFirstAt >= 0 && r.listedAt - r.trackedFirstAt < DAY).length,
    onchainCoinIdMatches: ok.filter((r) => r.onchainCoinId === r.id).length,
  },
  tokens: ok.map((r) => {
    const { _dayVol, _dayPrice, _hourVol, _hourPrice, ...rest } = r;
    return { ...rest, waitDays: round(days(r.waitSeconds), 4) };
  }).sort((a, b) => a.waitSeconds - b.waitSeconds),
  excluded: excluded.map((r) => ({
    id: r.id, name: r.name, mint: r.mint, listedAt: r.listedAt, reason: r.reason,
    atLeastWaitDays: r.poolsCapped && r.firstPoolSeenAt ? round(days(r.listedAt - r.firstPoolSeenAt), 2) : null,
  })),
};

// ---- A4: listing effect
const toMap = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const dailyVol = [], dailyPrice = [], hourlyVol = [], hourlyPrice = [];
let dayUnusable = 0, hourUnusable = 0;
const paired = { volume: { up: 0, down: 0, n: 0 }, price: { up: 0, down: 0, n: 0 } };
for (const r of positive) {
  const D0 = dayStart(r.listedAt), Lh = Math.floor(r.listedAt / HOUR) * HOUR;
  const dv = toMap(r._dayVol), dp = toMap(r._dayPrice), hv = toMap(r._hourVol), hp = toMap(r._hourPrice);
  const iv = indexAround(dv, D0, DAY, -7, 14, dv.get(D0));
  if (Object.keys(iv).length) { dailyVol.push(iv); dailyPrice.push(indexAround(dp, D0, DAY, -7, 14, dp.get(D0))); } else dayUnusable++;
  const before = sumOver(dv, D0, DAY, -3, -1), after = sumOver(dv, D0, DAY, 1, 3);
  if (before != null && after != null && before > 0) { paired.volume.n++; (after > before ? paired.volume.up++ : paired.volume.down++); }
  const p0 = dp.get(D0 - DAY), p3 = dp.get(D0 + 3 * DAY);
  if (p0 && p3) { paired.price.n++; (p3 > p0 ? paired.price.up++ : paired.price.down++); }
  const hb = sumOver(hv, Lh, HOUR, -24, -1);
  if (hb != null && hb > 0) {
    hourlyVol.push(indexAround(hv, Lh, HOUR, -72, 72, hb / 24));
    hourlyPrice.push(indexAround(hp, Lh, HOUR, -72, 72, hp.get(Lh - HOUR)));
  } else hourUnusable++;
}
const effectOut = {
  asOf: now,
  daily: {
    tokens: dailyVol.length, unusable: dayUnusable,
    volume: pathSummary(dailyVol, -7, 14), price: pathSummary(dailyPrice, -7, 14),
    paired,
  },
  hourly: {
    tokens: hourlyVol.length, unusable: hourUnusable,
    volume: pathSummary(hourlyVol, -72, 72), price: pathSummary(hourlyPrice, -72, 72),
  },
};

// ---- A2: long view
let longOut = null;
if (!process.argv.includes('--skip-long')) {
  const lv = await runLongView(coinList, newIds, now, log);
  const byQ = new Map();
  for (const r of lv.rows) { if (!byQ.has(r.quarter)) byQ.set(r.quarter, []); byQ.get(r.quarter).push(r); }
  const quarters = [...byQ.keys()].sort().map((q) => {
    const rows = byQ.get(q);
    const pos = rows.filter((r) => !r.negative);
    const s = summarize(pos.map((r) => days(r.waitSeconds)));
    return { quarter: q, n: rows.length, waitKnown: pos.length, negative: rows.length - pos.length, medianDays: round(s.median, 2), q1: round(s.q1, 2), q3: round(s.q3, 2), p10: round(s.p10, 2), p90: round(s.p90, 2) };
  });
  const posAll = lv.rows.filter((r) => !r.negative);
  longOut = {
    asOf: now, seed: SEED, frameSize: lv.frameSize, sampled: lv.sampled, kept: lv.rows.length,
    dropped: lv.dropped, errors: lv.errors,
    waitKnown: posAll.length, negative: lv.rows.length - posAll.length,
    summary: summarize(posAll.map((r) => days(r.waitSeconds))),
    quarters,
    rows: lv.rows.map((r) => ({ id: r.id, name: r.name, symbol: r.symbol, mint: r.mint, firstPoolAt: r.firstPoolAt, trackedAt: r.trackedAt, waitDays: round(days(r.waitSeconds), 3), negative: r.negative, dex: r.dex, launchpad: r.launchpad, quarter: r.quarter, poolCount: r.poolCount })),
  };
} else {
  try { longOut = JSON.parse(await readFile(new URL('long-view.json', OUT), 'utf8')); } catch { /* none yet */ }
}

const built = buildComparisons(cohortOut.tokens, longOut ? longOut.rows : null);
if (longOut) longOut.comparisons = built.long;
const comparisons = { asOf: now, cohort: built.cohort, long: built.long };

// ---- A5: waiting room
const wr = await runWaitingRoom(now, log);
const cohortVol = positive.map((r) => r.volume7dBefore).filter(Number.isFinite);
const cohortLiq = positive.map((r) => r.liquidityUsd);
const medWait = quantile(waitDays, 0.5);
const queue = wr.rows
  .sort((a, b) => a.firstPoolAt - b.firstPoolAt)
  .map((r, i) => {
    const ageDays = days(r.ageSeconds);
    const vRank = rankAmong(cohortVol, r.volume7d), lRank = rankAmong(cohortLiq, r.liquidityUsd), aRank = rankAmong(waitDays, ageDays);
    return {
      ticket: i + 1, mint: r.mint, name: r.name, symbol: r.symbol,
      firstPoolAt: r.firstPoolAt, firstPoolDex: r.firstPoolDex, launchpad: r.launchpad, ageDays: round(ageDays, 2),
      volume7d: Math.round(r.volume7d), volumeH24: Math.round(r.volumeH24), liquidityUsd: Math.round(r.liquidityUsd), poolCount: r.poolCount,
      fdvUsd: r.fdvUsd, info: r.info, sources: r.sources,
      versus: {
        ageShare: round(aRank.share, 3), volumeShare: round(vRank.share, 3), liquidityShare: round(lRank.share, 3),
        pastMedianWait: ageDays > medWait, aboveMedianVolume: r.volume7d > median(cohortVol), aboveMedianLiquidity: r.liquidityUsd > median(cohortLiq),
      },
    };
  });
const waitingOut = {
  asOf: now, runDate, threshold: { minVolumeH24: MIN_VOLUME_H24 },
  counts: { tokensChecked: wr.checked, withoutCoinId: wr.unlisted, heavy: wr.heavy, queued: queue.length, skipped: wr.skipped },
  cohortReference: { medianWaitDays: round(medWait, 2), medianVolume7d: Math.round(median(cohortVol)), medianLiquidity: Math.round(median(cohortLiq)), n: waitDays.length },
  hash: snapshotHash(queue.map((q) => ({ mint: q.mint, firstPoolAt: q.firstPoolAt }))),
  queue,
};

// ---- scorecard from earlier snapshots
const histDir = new URL('waiting-room/', OUT);
const prior = [];
for (const f of (await readdir(histDir)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()) {
  if (f.slice(0, 10) >= runDate) continue;
  prior.push(JSON.parse(await readFile(new URL(f, histDir), 'utf8')));
}
const newById = new Map(newList.map((c) => [c.id, c]));
const scoreRuns = [];
for (const snap of prior) {
  const mints = snap.queue.map((q) => q.mint);
  const tokens = [];
  for (let i = 0; i < mints.length; i += 30) tokens.push(...(await getMulti(mints.slice(i, i + 30))));
  const listed = tokens.filter((t) => t.coingecko_coin_id).map((t) => {
    const n = newById.get(t.coingecko_coin_id);
    return { mint: t.address, name: t.name, coinId: t.coingecko_coin_id, listedAt: n ? n.activated_at : null, daysAfterSnapshot: n ? round((n.activated_at - snap.asOf) / DAY, 2) : null };
  });
  scoreRuns.push({ runDate: snap.runDate, asOf: snap.asOf, queued: snap.queue.length, listedSince: listed.length, medianDaysToListing: round(median(listed.map((l) => l.daysAfterSnapshot).filter(Number.isFinite)), 2), listed });
}
const scorecard = {
  asOf: now,
  runsSaved: prior.length + 1,
  scoredRuns: scoreRuns.length,
  message: scoreRuns.length
    ? `${scoreRuns.length} earlier run${scoreRuns.length === 1 ? '' : 's'} checked against today's coin list.`
    : `Only one run exists (${runDate}), so there is nothing to score yet. Run the study again on a later day and this table fills in.`,
  runs: scoreRuns,
};

// ---- write
await write('cohort.json', cohortOut);
await write('effect.json', effectOut);
await write('comparisons.json', comparisons);
if (longOut) await write('long-view.json', longOut);
await write('waiting-room.json', waitingOut);
await write(`waiting-room/${runDate}.json`, waitingOut);
await write('waiting-room/index.json', { dates: [...prior.map((p) => p.runDate), runDate] });
await write('scorecard.json', scorecard);
await write('meta.json', {
  generatedAt: now, runDate, apiCalls: { network: counters.network, cached: counters.cached, retried: counters.retried },
  seed: SEED, sampleSize: SAMPLE_SIZE, minVolumeH24: MIN_VOLUME_H24,
  endpoints: ['/coins/list/new', '/coins/list?include_platform=true', '/onchain/networks/solana/tokens/{address}', '/onchain/networks/solana/tokens/{address}/info', '/onchain/networks/solana/tokens/{address}/pools', '/onchain/networks/solana/tokens/multi/{addresses}', '/onchain/networks/solana/pools/{pool}/ohlcv/{day|hour}', '/onchain/networks/solana/trending_pools', '/onchain/networks/solana/pools', '/onchain/networks/solana/new_pools', '/coins/{id}/market_chart/range'],
});

// ---- what the chain says (public Solana RPC, no CoinGecko calls)
{
  const r = await runMints([...cohortOut.tokens, ...waitingOut.queue], log);
  r.cohort = summarizeMints(r.tokens, cohortOut.tokens.map((t) => t.mint));
  r.waiting = summarizeMints(r.tokens, waitingOut.queue.map((t) => t.mint));
  await write('mints.json', r);
}

log(`done. network calls ${counters.network}, cache hits ${counters.cached}, retried ${counters.retried}, failed ${counters.failed}`);
console.log(JSON.stringify({ cohort: cohortOut.counts, summary: cohortOut.summary, lowerBound: cohortOut.lowerBoundMedianWithCapped, comparisons: Object.fromEntries(Object.entries(built.cohort).filter(([, v]) => v && v.verdict).map(([k, v]) => [k, v.verdict])), paired, effectDay: effectOut.daily.tokens, effectHour: effectOut.hourly.tokens, waiting: waitingOut.counts }, null, 1));
