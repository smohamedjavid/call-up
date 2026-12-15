// Fills the numbers on the methods page from the saved study files.
import { count, days, usd, date, dateTime } from './lib/format.js';
import { MIN_LIQUIDITY_USD, MAX_TURNOVER } from './lib/lookalike.js';

const files = { cohort: 'data/cohort.json', long: 'data/long-view.json', waiting: 'data/waiting-room.json', score: 'data/scorecard.json', meta: 'data/meta.json', mints: 'data/mints.json' };
const data = {};
await Promise.all(Object.entries(files).map(async ([k, u]) => { try { data[k] = await (await fetch(u)).json(); } catch { data[k] = null; } }));

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const FMT = {
  count: (v) => count(Number(v)), days: (v) => days(Number(v)), usd: (v) => usd(Number(v)), date: (v) => date(Number(v)), datetime: (v) => dateTime(Number(v)),
  hours: (v) => (Number.isFinite(Number(v)) ? Math.abs(Number(v)).toFixed(1) : 'unknown'),
};

for (const el of document.querySelectorAll('[data-fill]')) {
  const [file, path] = el.dataset.fill.split(':');
  let v;
  if (file === 'cohort' && path === 'excluded.bridged') v = data.cohort ? data.cohort.excluded.filter((x) => /may not be the origin/.test(x.reason)).length : null;
  else v = data[file] ? get(data[file], path) : null;
  el.textContent = v == null ? 'unknown' : (FMT[el.dataset.fmt] || String)(v);
}

const list = document.getElementById('dropped-list');
if (data.long) {
  const d = data.long.dropped;
  const names = { bridged: 'wrapped, bridged or on several chains', 'no-pools': 'no pools on GeckoTerminal', 'too-many-pools': 'more than 200 pools, so the earliest pool cannot be established', 'no-pool-time': 'pools without a creation time', 'no-chart': 'no price chart on CoinGecko', error: 'failed to load' };
  for (const [k, v] of Object.entries(d)) { const li = document.createElement('li'); li.textContent = `${count(v)}: ${names[k] || k}`; list.append(li); }
  const li = document.createElement('li'); li.textContent = `Kept: ${count(data.long.kept)} of ${count(data.long.sampled)}.`; list.append(li);
}

for (const el of document.querySelectorAll('[data-rule]')) el.textContent = String(el.dataset.rule === 'liq' ? MIN_LIQUIDITY_USD : MAX_TURNOVER);
