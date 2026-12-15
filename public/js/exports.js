// CSV definitions for every table, and one place that wires a download button.
import { h, downloadBlob, toast } from './dom.js';
import { toCSV } from './lib/csv.js';

const iso = (sec) => (Number.isFinite(sec) ? new Date(sec * 1000).toISOString() : '');

export const COLUMNS = {
  cohort: [
    { key: 'name', label: 'Name' }, { key: 'symbol', label: 'Symbol' }, { key: 'mint', label: 'Solana address' },
    { label: 'First pool (UTC)', get: (r) => iso(r.firstPoolAt) }, { label: 'Listed on CoinGecko (UTC)', get: (r) => iso(r.listedAt) },
    { label: 'Wait (days)', get: (r) => r.waitDays }, { label: 'Listed before first known pool', get: (r) => r.negative },
    { key: 'firstPoolDex', label: 'Exchange of first pool' }, { key: 'launchpad', label: 'First pool on a launchpad' },
    { label: 'Volume in the 168 hours before listing (USD)', get: (r) => (r.volume7dBefore == null ? '' : Math.round(r.volume7dBefore)) },
    { label: 'Liquidity at study date (USD)', get: (r) => Math.round(r.liquidityUsd) }, { key: 'poolCount', label: 'Pools' },
    { label: 'Volume in first 24 hours of first pool (USD)', get: (r) => Math.round(r.early24hVolume || 0) },
  ],
  long: [
    { key: 'name', label: 'Name' }, { key: 'symbol', label: 'Symbol' }, { key: 'mint', label: 'Solana address' },
    { label: 'Earliest pool (UTC)', get: (r) => iso(r.firstPoolAt) }, { label: 'First tracked on CoinGecko (UTC, day resolution)', get: (r) => iso(r.trackedAt) },
    { key: 'waitDays', label: 'Approximate wait (days)' }, { key: 'negative', label: 'Tracked before earliest known pool' },
    { key: 'dex', label: 'Exchange of first pool' }, { key: 'quarter', label: 'Quarter first tracked' },
  ],
  quarters: [
    { key: 'quarter', label: 'Quarter first tracked' }, { key: 'n', label: 'Tokens kept' }, { key: 'waitKnown', label: 'With a wait of zero or more' },
    { key: 'negative', label: 'Tracked before earliest known pool' }, { key: 'medianDays', label: 'Median wait (days)' },
    { key: 'q1', label: 'Lower quartile (days)' }, { key: 'q3', label: 'Upper quartile (days)' }, { key: 'p10', label: '10th percentile (days)' }, { key: 'p90', label: '90th percentile (days)' },
  ],
  groups: [
    { key: 'comparison', label: 'Comparison' }, { key: 'label', label: 'Group' }, { key: 'n', label: 'Tokens' },
    { key: 'medianDays', label: 'Median wait (days)' }, { label: 'Range of doubt, low (days)', get: (r) => (r.ci ? r.ci[0] : '') }, { label: 'Range of doubt, high (days)', get: (r) => (r.ci ? r.ci[1] : '') },
    { key: 'verdict', label: 'Verdict' },
  ],
  effect: [
    { key: 'series', label: 'Series' }, { key: 'step', label: 'Step' }, { key: 'k', label: 'Offset from listing' }, { key: 'n', label: 'Tokens behind the point' },
    { key: 'median', label: 'Median index' }, { key: 'q1', label: 'Lower quartile' }, { key: 'q3', label: 'Upper quartile' },
  ],
  waiting: [
    { key: 'ticket', label: 'Ticket' }, { key: 'name', label: 'Name' }, { key: 'symbol', label: 'Symbol' }, { key: 'mint', label: 'Solana address' },
    { label: 'First pool (UTC)', get: (r) => iso(r.firstPoolAt) }, { key: 'ageDays', label: 'Days since first pool' }, { key: 'firstPoolDex', label: 'Exchange of first pool' },
    { key: 'volume7d', label: 'Volume, last 168 hours (USD)' }, { key: 'volumeH24', label: 'Volume, last 24 hours (USD)' }, { key: 'liquidityUsd', label: 'Liquidity (USD)' }, { key: 'poolCount', label: 'Pools' },
    { label: 'Tokens sharing this name and symbol', get: (r) => r.lookalikes || 1 }, { label: 'Past the cohort median wait', get: (r) => r.versus.pastMedianWait }, { label: 'Above cohort median volume', get: (r) => r.versus.aboveMedianVolume }, { label: 'Above cohort median liquidity', get: (r) => r.versus.aboveMedianLiquidity },
  ],
  scorecard: [
    { key: 'runDate', label: 'Run date' }, { key: 'queued', label: 'Tickets written' }, { label: 'Checked at (UTC)', get: (r) => iso(r.checkedAt) }, { key: 'listedWithinDay', label: 'Listed within 24 hours' }, { key: 'listedSince', label: 'Listed so far' }, { key: 'passRules', label: 'Tickets passing the waiting room rules' }, { key: 'listedSincePassingRules', label: 'Of those, listed so far' }, { key: 'windowClosed', label: '24 hours over at check time' },
  ],
};

export function csvButton(label, filename, columns, rows, cls = 'btn quiet small') {
  return h('button', {
    class: cls, type: 'button',
    onclick: () => {
      downloadBlob(filename, new Blob([toCSV(columns, typeof rows === 'function' ? rows() : rows)], { type: 'text/csv;charset=utf-8' }));
      toast(`Saved ${filename}`);
    },
  }, label);
}
