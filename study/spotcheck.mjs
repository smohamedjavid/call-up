// Re-derives the wait for ten tokens straight from the raw API responses, without the study's helpers,
// and compares with public/data/cohort.json. Uses the cache when it can.
//   set -a; . your.env; set +a; node study/spotcheck.mjs
import { readFile } from 'node:fs/promises';
import { cg } from './cg.mjs';

const cohort = JSON.parse(await readFile(new URL('../public/data/cohort.json', import.meta.url), 'utf8'));
const newList = (await cg('/coins/list/new', {}, { maxAgeHours: 48 })).data;
const sorted = cohort.tokens.slice().sort((a, b) => a.waitSeconds - b.waitSeconds);
const picks = Array.from({ length: 10 }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / 9)]);
let bad = 0;
for (const t of picks) {
  let earliest = Infinity, earliestName = '', pools = 0;
  for (let page = 1; page <= 10; page++) {
    const raw = (await cg(`/onchain/networks/solana/tokens/${t.mint}/pools`, { page })).data.data;
    pools += raw.length;
    for (const p of raw) {
      const ms = Date.parse(p.attributes.pool_created_at);
      if (ms < earliest) { earliest = ms; earliestName = `${p.attributes.name} on ${p.relationships.dex.data.id}`; }
    }
    if (raw.length < 20) break;
  }
  const listed = newList.find((c) => c.id === t.id).activated_at;
  const waitDays = (listed - earliest / 1000) / 86400;
  const ok = Math.abs(waitDays - t.waitDays) < 0.001 && pools === t.poolCount;
  if (!ok) bad++;
  console.log(`${ok ? 'match   ' : 'MISMATCH'} ${t.name.padEnd(18)} pools ${String(pools).padStart(3)}  first pool ${new Date(earliest).toISOString()} (${earliestName})  listed ${new Date(listed * 1000).toISOString()}  wait ${waitDays.toFixed(3)} d  study ${t.waitDays.toFixed(3)} d`);
}
console.log(bad ? `${bad} mismatches` : 'All ten match the raw responses.');
process.exit(bad ? 1 : 0);
