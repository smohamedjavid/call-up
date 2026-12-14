// Joins, wait calculation and cohort rules. Times are unix seconds throughout.

export const DAY = 86400;
export const HOUR = 3600;

/** Tokens in CoinGecko's new list that have a Solana address, with that address. */
export function joinNewWithSolana(newList, coinList) {
  const byId = new Map();
  for (const c of coinList) if (c && c.platforms && c.platforms.solana) byId.set(c.id, c);
  const out = [];
  for (const n of newList) {
    const c = byId.get(n.id);
    if (!c) continue;
    out.push({
      id: n.id, name: n.name, symbol: n.symbol,
      listedAt: Number(n.activated_at),
      mint: c.platforms.solana,
      otherChains: Object.keys(c.platforms).filter((k) => k !== 'solana' && c.platforms[k]),
    });
  }
  return out;
}

const WRAPPED_NAME = /\b(wrapped|bridged|wormhole|portal|allbridge|layerzero|axelar|binance-peg|\(sol\)|via )/i;

/**
 * A token whose Solana pool is probably not where it started. Returns a short
 * reason or null. Flagged tokens are kept out of the headline numbers and counted.
 */
export function originFlag({ name = '', id = '', otherChains = [] }) {
  if (otherChains.length) return `also on ${otherChains.slice(0, 3).join(', ')}${otherChains.length > 3 ? '...' : ''}`;
  if (WRAPPED_NAME.test(name) || /^(wrapped|bridged)-/.test(id)) return 'wrapped or bridged by name';
  return null;
}

/** Earliest pool among those listed. Pools without a valid creation time are ignored. */
export function earliestPool(pools) {
  let best = null;
  for (const p of pools) {
    if (!Number.isFinite(p.createdAt)) continue;
    if (!best || p.createdAt < best.createdAt) best = p;
  }
  return best;
}

/** Wait between first pool and listing. Negative means listed before the first known pool. */
export function waitBetween(firstPoolAt, listedAt) {
  const seconds = listedAt - firstPoolAt;
  return {
    seconds,
    days: seconds / DAY,
    negative: seconds < 0,
    sameHour: Math.abs(seconds) < HOUR,
  };
}

/** Parse an ISO time from GeckoTerminal into unix seconds, or null. */
export function isoToSec(s) {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

/**
 * Launchpad exchanges, by the GeckoTerminal exchange id of the first pool. Only ids that
 * appear as a first pool in the study data are listed, so each one was checked by eye.
 */
export const LAUNCHPAD_DEXES = new Set(['pump-fun', 'raydium-launchlab', 'letsbonk-fun', 'meteora-dbc', 'stonkfun']);

export const isLaunchpad = (dexId) => LAUNCHPAD_DEXES.has(String(dexId || '').toLowerCase());

/** UTC quarter label such as 2025 Q3. */
export function quarterOf(sec) {
  const d = new Date(sec * 1000);
  return `${d.getUTCFullYear()} Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

/** UTC day start in seconds. */
export const dayStart = (sec) => Math.floor(sec / DAY) * DAY;
