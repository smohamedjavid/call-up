// What a look-up result says in words, and what its share card prints. Pure functions, no DOM.
// One rule above all: a token whose pool list is capped has no known first pool, so no wait, no day count
// in the headline, the stub, the sentence, the percentile or the share card.
import { duration, spanParts, date } from './format.js';
import { rankAmong } from './stats.js';

export const POOL_CAP = 200;
const DAY = 86400;

export const isCapped = (model) => !!(model && model.poolsCapped);

/** The red number on the ticket stub. A capped token prints its pool count, never a wait. */
export function bigNumber(seconds) {
  const p = spanParts(seconds);
  if (!Number.isFinite(Math.abs(seconds))) return { n: '?', unit: '' };
  if (Math.abs(seconds) < 3600) return { n: '<1', unit: 'hour' };
  return { n: p.n, unit: p.unit };
}

export const cappedBig = () => ({ n: `${POOL_CAP}+`, unit: 'pools' });

/** One plain sentence for a capped token. Used as the headline, the card title and the aria label. */
export function cappedHeadline(model) {
  return `${model.name || 'This token'} has more pools than can be listed (${POOL_CAP} or more), so its first pool cannot be pinned down.`;
}

/**
 * Is "waited at least N days" an honest statement for this capped token? Only when the listing time is exact
 * (it comes from CoinGecko's new-coins list) and the earliest pool that could be read is before it: the true first
 * pool can only be earlier, so the true wait can only be longer. An approximate listing time (the first point of a
 * price chart, good to a day) does not carry that guarantee, so it gets no number.
 */
export function cappedLowerBoundDays(model) {
  if (!isCapped(model) || !model.exact) return null;
  const d = model.atLeastDays;
  if (Number.isFinite(d) && d > 0) return d;
  if (Number.isFinite(model.listedAt) && Number.isFinite(model.firstPoolAt) && model.listedAt > model.firstPoolAt) return (model.listedAt - model.firstPoolAt) / DAY;
  return null;
}

/** The line under the headline on the ticket. Returns an array of strings/parts for the page to wrap. */
export function waitedLine(model, asOfSeconds) {
  if (isCapped(model)) return { kind: 'capped', text: 'More pools than can be listed. First pool cannot be pinned down.' };
  if (!model.listed) return { kind: 'trading', secs: (asOfSeconds ?? model.asOf) - model.firstPoolAt };
  if (model.negative) return { kind: 'before', secs: model.waitSeconds };
  return { kind: 'waited', secs: model.waitSeconds };
}

/**
 * The share card for a result. ctx: { cohortWaits: number[] (days), cohortMedian: number|null, approximate: bool }.
 * Returns { big, unit, title, lines, file }.
 */
export function shareText(model, ctx = {}) {
  const file = String(model.mint || 'card').slice(0, 6);
  const approx = model.exact === false ? ' (approximate)' : '';
  if (isCapped(model)) {
    const lines = ['GeckoTerminal lists at most 200 pools. With that many or more, there is no first pool to count from.'];
    if (model.listed && model.listedAt) lines.push(`Listed on CoinGecko ${date(model.listedAt)}${approx}.`);
    else if (!model.listed) lines.push(`Not listed on CoinGecko as of ${date(model.asOf)}.`);
    const b = cappedBig();
    return { big: b.n, unit: b.unit, title: `${model.name} has more pools than can be listed`, lines, file };
  }
  if (model.listed && model.waitSeconds != null) {
    if (model.negative) {
      return {
        big: 'n/a', unit: 'no wait to show', title: `${model.name} was listed before its first known pool`,
        lines: [`First known pool ${date(model.firstPoolAt)}. Listed on CoinGecko ${date(model.listedAt)}${approx}.`], file,
      };
    }
    const b = bigNumber(model.waitSeconds);
    const lines = [`First pool ${date(model.firstPoolAt)}. Listed on CoinGecko ${date(model.listedAt)}${approx}.`];
    if (model.exact && ctx.cohortWaits && ctx.cohortWaits.length) {
      const r = rankAmong(ctx.cohortWaits, model.waitSeconds / DAY);
      lines.push(`Longer than ${r.below} of ${r.n} tokens listed in the same 24 days.`);
    }
    return { big: b.n, unit: `${b.unit} waited`, title: `${model.name} waited ${duration(model.waitSeconds)}`, lines, file };
  }
  const secs = model.asOf - model.firstPoolAt;
  const b = bigNumber(secs);
  const lines = [`First pool ${date(model.firstPoolAt)}. Not listed on CoinGecko as of ${date(model.asOf)}.`];
  if (Number.isFinite(ctx.cohortMedian)) lines.push(`Tokens listed in the last 24 days waited a median of ${duration(ctx.cohortMedian * DAY)}.`);
  return { big: b.n, unit: `${b.unit} trading`, title: `${model.name} has traded ${duration(secs)}`, lines, file };
}
