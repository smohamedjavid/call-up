// Scoring the saved waiting rooms against what has been listed since. Never rewrites a saved run.
//   set -a; . path/to/your.env; set +a; node study/score.mjs
// Reads public/data/waiting-room/<date>.json for every date before today, looks the same addresses up again,
// and writes only public/data/scorecard.json. The CoinGecko key stays in the environment.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { median } from '../public/js/lib/stats.js';
import { leftOutReason } from '../public/js/lib/lookalike.js';

const DAY = 86400;
const round = (x, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

/**
 * Score one saved run. now is unix seconds. tokens are GeckoTerminal token attributes read now (coingecko_coin_id),
 * newList is the current /coins/list/new. Pure, so a test can run it on made-up data.
 */
export function scoreRun(snap, tokens, newList, now) {
  const newById = new Map(newList.map((c) => [c.id, c]));
  const byMint = new Map(tokens.map((t) => [t.address, t]));
  // tickets that pass the two waiting-room rules on their own (look-alike sets are not collapsed here)
  const keptAny = new Set();
  for (const q of snap.queue) if (!leftOutReason(q)) keptAny.add(q.mint);
  const listed = [];
  const alreadyHadId = [];
  const idNoTime = [];
  for (const q of snap.queue) {
    const t = byMint.get(q.mint);
    if (!t || !t.coingecko_coin_id) continue;
    const n = newById.get(t.coingecko_coin_id);
    const item = { mint: q.mint, name: q.name, coinId: t.coingecko_coin_id, ticket: q.ticket, passesRules: keptAny.has(q.mint) };
    if (!n) { idNoTime.push(item); continue; }
    const listedAt = Number(n.activated_at);
    const hours = (listedAt - snap.asOf) / 3600;
    if (listedAt <= snap.asOf) alreadyHadId.push({ ...item, listedAt });
    else listed.push({ ...item, listedAt, hoursAfter: round(hours, 1), daysAfterSnapshot: round(hours / 24, 2) });
  }
  const closesAt = snap.asOf + DAY;
  const within = (l) => l.listedAt <= closesAt;
  const lookedUpAt = now;
  return {
    runDate: snap.runDate, asOf: snap.asOf, queued: snap.queue.length,
    passRules: keptAny.size,
    checkedAt: lookedUpAt,
    windowClosesAt: closesAt, windowClosed: lookedUpAt >= closesAt,
    newListingsAnyChain: newList.filter((c) => Number(c.activated_at) > snap.asOf).length,
    listedSince: listed.length,
    listedWithinDay: listed.filter(within).length,
    listedSincePassingRules: listed.filter((l) => l.passesRules).length,
    listedWithinDayPassingRules: listed.filter((l) => l.passesRules && within(l)).length,
    alreadyHadId: alreadyHadId.length, idWithoutTime: idNoTime.length,
    medianDaysToListing: round(median(listed.map((l) => l.daysAfterSnapshot))),
    listed, alreadyHadIdList: alreadyHadId, idWithoutTimeList: idNoTime,
  };
}

export function buildScorecard(runs, { now, saved }) {
  return {
    asOf: now,
    runsSaved: saved,
    scoredRuns: runs.length,
    runs,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { cg } = await import('./cg.mjs');
  const { getMulti } = await import('./fetchers.mjs');
  if (!process.env.COINGECKO_API_KEY) { console.error('COINGECKO_API_KEY is not set. See the README.'); process.exit(1); }
  const OUT = new URL('../public/data/', import.meta.url);
  const now = Math.floor(Date.now() / 1000);
  const runDate = new Date(now * 1000).toISOString().slice(0, 10);
  const dir = new URL('waiting-room/', OUT);
  const files = (await readdir(dir)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < runDate).sort();
  // the new-coins list and the token lookups are read fresh (maxAgeHours 0), never from the study cache
  const newList = (await cg('/coins/list/new', {}, { maxAgeHours: 0 })).data;
  const runs = [];
  for (const f of files) {
    const snap = JSON.parse(await readFile(new URL(f, dir), 'utf8'));
    const tokens = [];
    const mints = snap.queue.map((q) => q.mint);
    for (let i = 0; i < mints.length; i += 30) tokens.push(...(await getMulti(mints.slice(i, i + 30), { maxAgeHours: 0 })));
    runs.push(scoreRun(snap, tokens, newList, now));
  }
  await writeFile(new URL('scorecard.json', OUT), JSON.stringify(buildScorecard(runs, { now, saved: files.length })));
  for (const r of runs) console.log(JSON.stringify({ ...r, listed: undefined, alreadyHadIdList: undefined, idWithoutTimeList: undefined }));
}
