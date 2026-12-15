// The scorecard in plain words, built from one scored run (see study/score.mjs). No DOM.
import { duration, dateTime, count } from './format.js';

const was = (n, one, many) => (n === 1 ? one : many);

/**
 * Returns { lead, hold, scale, rules }: strings, any of which may be null.
 * lead: what was written and what has happened since. hold: why a result is not final, when it will be.
 */
export function describeRun(run) {
  const hoursLater = duration(run.checkedAt - run.asOf);
  const listed = run.listedSince;
  const closes = dateTime(run.windowClosesAt);
  const lead = run.windowClosed
    ? `${count(run.listedWithinDay)} of the ${count(run.queued)} tickets written on ${dateTime(run.asOf)} were listed within 24 hours. ${count(listed)} ${was(listed, 'has', 'have')} been listed since, as of ${dateTime(run.checkedAt)}${listed ? `, after a median of ${duration(run.medianDaysToListing * 86400)}` : ''}.`
    : `${count(listed)} of the ${count(run.queued)} tickets written on ${dateTime(run.asOf)} ${was(listed, 'has', 'have')} been listed so far. This was checked on ${dateTime(run.checkedAt)}, ${hoursLater} after the list was written.`;
  const hold = run.windowClosed ? null
    : `It is too early to say how many are listed within a day. The 24 hours end on ${closes}. After that, run npm run score again and this block gives the final count.`;
  const scale = `CoinGecko's new-coins list shows ${count(run.newListingsAnyChain)} ${was(run.newListingsAnyChain, 'listing', 'listings')} since the list was written, on any chain${run.newListingsAnyChain && !listed ? ', and none of them is a ticket' : ''}.`;
  const rules = `Of the ${count(run.passRules)} tickets that pass the waiting room rules, ${count(run.listedSincePassingRules)} ${was(run.listedSincePassingRules, 'has', 'have')} been listed.`;
  const odd = run.alreadyHadId || run.idWithoutTime
    ? `${count(run.alreadyHadId)} had a coin id with a listing time from before the list was written, and ${count(run.idWithoutTime)} have a coin id but are not in the new-coins list. Neither is counted as listed since.`
    : null;
  return { lead, hold, scale, rules, odd };
}
