// The exact cohort: Solana tokens in CoinGecko's newest-listings list.
import { cg, pool } from './cg.mjs';
import { getToken, getTokenInfo, getAllPools, getCandles, firstTracked } from './fetchers.mjs';
import { joinNewWithSolana, originFlag, earliestPool, waitBetween, isLaunchpad, DAY, HOUR } from '../public/js/lib/wait.js';
import { volumeMap, closeMap, sumOver, indexAround } from '../public/js/lib/effect.js';
import { infoFields } from '../public/js/lib/readiness.js';

const hourStart = (s) => Math.floor(s / HOUR) * HOUR;
const dayStart = (s) => Math.floor(s / DAY) * DAY;

async function oneToken(t, now) {
  const rec = {
    id: t.id, name: t.name, symbol: t.symbol, mint: t.mint, listedAt: t.listedAt,
    status: 'ok', reason: null,
  };
  const exclude = (reason) => { rec.status = 'excluded'; rec.reason = reason; return rec; };

  const flag = originFlag(t);
  if (flag) return exclude(`Solana pool may not be the origin (${flag})`);

  const token = await getToken(t.mint);
  if (!token) return exclude('GeckoTerminal has no record of this address');
  rec.onchainCoinId = token.coingecko_coin_id || null;
  rec.fdvUsd = Number(token.fdv_usd) || null;
  rec.marketCapUsd = Number(token.market_cap_usd) || null;
  rec.liquidityUsd = Number(token.total_reserve_in_usd) || 0;
  rec.volumeH24 = Number((token.volume_usd || {}).h24) || 0;
  rec.launchpadCompleted = token.launchpad_details ? !!token.launchpad_details.completed : null;

  const info = await getTokenInfo(t.mint);
  rec.info = infoFields(info);
  rec.gtScore = info && info.gt_score != null ? Number(info.gt_score) : null;

  const { pools, capped } = await getAllPools(t.mint);
  rec.poolCount = pools.length;
  rec.poolsCapped = capped;
  if (!pools.length) return exclude('GeckoTerminal lists no pools for it');
  const first = earliestPool(pools);
  if (!first) return exclude('no pool has a creation time');
  rec.firstPoolSeenAt = first.createdAt;
  if (capped) return exclude('more than 200 pools, so the earliest pool cannot be established');

  rec.firstPoolAt = first.createdAt;
  rec.firstPoolDex = first.dex;
  rec.firstPoolAddress = first.address;
  rec.launchpad = isLaunchpad(first.dex);
  const w = waitBetween(first.createdAt, t.listedAt);
  rec.waitSeconds = w.seconds;
  rec.negative = w.negative;
  rec.dexes = [...new Set(pools.map((p) => p.dex).filter(Boolean))];

  // coin-chart start, used only to check the approximate method against the exact times
  try { rec.trackedFirstAt = await firstTracked(t.id, now); } catch { rec.trackedFirstAt = null; }

  const top = pools.slice().sort((a, b) => b.reserveUsd - a.reserveUsd).slice(0, 3);
  rec.topPools = top.map((p) => ({ address: p.address, dex: p.dex, name: p.name, reserveUsd: p.reserveUsd }));

  const Lh = hourStart(t.listedAt);
  const D0 = dayStart(t.listedAt);
  const nowH = hourStart(now), nowD = dayStart(now);

  // hours: 168 before listing .. 72 after
  const hourBefore = Math.min(Lh + 73 * HOUR, nowH);
  const hourLists = await Promise.all(top.map((p) => getCandles(p.address, 'hour', hourBefore, 241)));
  const lastHour = hourBefore - HOUR;
  const firstHour = hourStart(first.createdAt);
  const hv = volumeMap(hourLists, HOUR, firstHour, lastHour);
  // 168 hours before the listing hour; hours before the first pool count as zero volume
  let v7 = 0, complete = true;
  for (let k = -168; k <= -1; k++) {
    const b = Lh + k * HOUR;
    if (b > lastHour) { complete = false; break; }
    v7 += hv.get(b) || 0;
  }
  rec.volume7dBefore = complete ? v7 : null;

  // days: 7 before .. 14 after the listing day (complete days only)
  const dayBefore = Math.min(D0 + 15 * DAY, nowD);
  const dayLists = await Promise.all(top.map((p) => getCandles(p.address, 'day', dayBefore, 22)));
  const lastDay = dayBefore - DAY;
  const dv = volumeMap(dayLists, DAY, dayStart(first.createdAt), lastDay);
  const mainDay = closeMap(dayLists[0] || [], DAY);

  // first 24 hours of the first pool, on that pool alone
  const early = await getCandles(first.address, 'hour', first.createdAt + 24 * HOUR, 25);
  rec.early24hVolume = early.filter((c) => c[0] >= hourStart(first.createdAt)).reduce((s, c) => s + (Number(c[5]) || 0), 0);

  rec._dayVol = Object.fromEntries(dv);
  rec._dayPrice = Object.fromEntries(mainDay);
  rec._hourVol = Object.fromEntries(hv);
  rec._hourPrice = Object.fromEntries(closeMap(hourLists[0] || [], HOUR));
  return rec;
}

export async function runCohort(newList, coinList, now, log) {
  const joined = joinNewWithSolana(newList, coinList);
  log(`cohort: ${newList.length} new coins, ${joined.length} with a Solana address`);
  const recs = await pool(joined, 5, (t) => oneToken(t, now), (d, n) => log(`  cohort ${d}/${n}`));
  const out = recs.map((r, i) => (r.__error ? { ...joined[i], status: 'excluded', reason: `fetch failed: ${r.__error}` } : r));
  return { joined, records: out };
}
