// Group comparisons, built from the saved cohort and long-view files (no API calls, no key).
//   node study/comparisons.mjs      rewrites public/data/comparisons.json and the comparisons in long-view.json
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { groupBy, thirds, compareGroups } from '../public/js/lib/compare.js';

const round = (x, d = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const strip = (c) => ({
  verdict: c.verdict, shuffleShare: round(c.shuffleShare, 4),
  rows: c.rows.map((g) => ({ label: g.label, n: g.n, medianDays: round(g.median, 2), ci: g.ci ? g.ci.map((x) => round(x, 2)) : null, keyRange: g.keyRange || null, merged: g.merged || null })),
});
const LAUNCH = (r) => (r.launchpad ? 'First pool on a launchpad' : 'First pool on another exchange');

export function buildComparisons(cohortTokens, longRows) {
  const pos = cohortTokens.filter((r) => !r.negative);
  const w = (r) => r.waitDays;
  const cohort = {
    n: pos.length,
    exchange: strip(compareGroups(groupBy(pos, (r) => r.firstPoolDex, w, { minN: 5 }))),
    launchpad: strip(compareGroups(groupBy(pos, LAUNCH, w, { minN: 3 }))),
    earlyVolume: strip(compareGroups(thirds(pos, (r) => r.early24hVolume, w))),
    liquidity: strip(compareGroups(thirds(pos, (r) => r.liquidityUsd, w))),
  };
  const lp = (longRows || []).filter((r) => !r.negative);
  const long = longRows ? {
    exchange: strip(compareGroups(groupBy(lp, (r) => r.dex, w, { minN: 25 }))),
    launchpad: strip(compareGroups(groupBy(lp, LAUNCH, w, { minN: 10 }))),
  } : null;
  return { cohort, long };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = new URL('../public/data/', import.meta.url);
  const cohort = JSON.parse(await readFile(new URL('cohort.json', dir), 'utf8'));
  const longFile = new URL('long-view.json', dir);
  const long = JSON.parse(await readFile(longFile, 'utf8'));
  const { cohort: c, long: l } = buildComparisons(cohort.tokens, long.rows);
  long.comparisons = l;
  await writeFile(longFile, JSON.stringify(long));
  await writeFile(new URL('comparisons.json', dir), JSON.stringify({ asOf: cohort.asOf, cohort: c, long: l }));
  for (const [name, x] of [['exact: exchange', c.exchange], ['exact: launchpad', c.launchpad], ['exact: early volume', c.earlyVolume], ['exact: liquidity', c.liquidity], ['long: exchange', l.exchange], ['long: launchpad', l.launchpad]]) {
    console.log(`${name.padEnd(22)} ${x.verdict.padEnd(6)} share ${x.shuffleShare}  ${x.rows.map((r) => `${r.label} n=${r.n} med=${r.medianDays}`).join(' | ')}`);
  }
}
