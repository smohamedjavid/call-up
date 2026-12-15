// The waiting room as shown: look-alike tokens collapsed to one row, implausible rows left out.
// The saved list is never changed. This is applied when the list is read, so any saved day can be shown the same way.

export const MIN_LIQUIDITY_USD = 100; // under this, a token has no real market to measure
export const MAX_TURNOVER = 100; // 24-hour volume above this many times its liquidity; the highest among the listed tokens was 70

const norm = (s) => String(s == null ? '' : s).trim().replace(/\s+/g, ' ').toLowerCase();
export const lookalikeKey = (t) => `${norm(t.name)}|${norm(t.symbol)}`;

/** Why a single ticket is left out, or null. Liquidity is checked first, so each ticket has one reason. */
export function leftOutReason(t) {
  const liq = Number(t.liquidityUsd);
  if (!(liq >= MIN_LIQUIDITY_USD)) return 'liquidity';
  const vol = Number(t.volumeH24);
  if (Number.isFinite(vol) && vol > MAX_TURNOVER * liq) return 'volume';
  return null;
}

/**
 * queue: the saved tickets. Returns { rows, counts }.
 * A row is { ...ticket, lookalikes } where lookalikes is how many saved tickets share its name and symbol (1 for a
 * single token). A set of look-alikes becomes one row, shown with the numbers of its member that has most liquidity
 * among those that pass the rules. A set where no member passes is left out whole.
 * counts: every ticket is in exactly one of single, lookalike (tickets inside kept sets), liquidity, volume.
 */
export function buildWaitingRows(queue) {
  const sets = new Map();
  for (const t of queue || []) {
    const k = lookalikeKey(t);
    if (!sets.has(k)) sets.set(k, []);
    sets.get(k).push(t);
  }
  const rows = [];
  const counts = { tickets: (queue || []).length, rows: 0, single: 0, sets: 0, lookalike: 0, liquidity: 0, volume: 0 };
  for (const members of sets.values()) {
    const pass = members.filter((m) => !leftOutReason(m));
    if (!pass.length) {
      for (const m of members) counts[leftOutReason(m)]++;
      continue;
    }
    const rep = pass.slice().sort((a, b) => b.liquidityUsd - a.liquidityUsd)[0];
    if (members.length === 1) { counts.single++; rows.push({ ...rep, lookalikes: 1 }); continue; }
    counts.sets++;
    counts.lookalike += members.length;
    rows.push({ ...rep, lookalikes: members.length });
  }
  rows.sort((a, b) => a.ticket - b.ticket);
  counts.rows = rows.length;
  return { rows, counts };
}
