// Number and duration formatting. Sentence case, plain words, tabular-friendly.

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 0 });

export function count(n) { return Number.isFinite(n) ? nf0.format(n) : 'unknown'; }

/** Dollars, compact: $4.2k, $1.3m, $950. Under $1 shows cents. */
export function usd(n) {
  if (!Number.isFinite(n)) return 'unknown';
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e9) return `${sign}$${nf1.format(a / 1e9)}b`;
  if (a >= 1e6) return `${sign}$${nf1.format(a / 1e6)}m`;
  if (a >= 1e4) return `${sign}$${nf0.format(a / 1e3)}k`;
  if (a >= 1e3) return `${sign}$${nf1.format(a / 1e3)}k`;
  if (a >= 1) return `${sign}$${nf0.format(a)}`;
  return `${sign}$${a.toFixed(2)}`;
}

/** Whole days and hours: "6 days 4 hours", "9 hours", "under an hour". Negative waits get a plain suffix. */
export function duration(seconds) {
  if (!Number.isFinite(seconds)) return 'unknown';
  const neg = seconds < 0;
  const s = Math.abs(seconds);
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  let t;
  if (s < 3600) t = 'under an hour';
  else if (days === 0) t = `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  else if (days >= 10 || hours === 0) t = `${days} ${days === 1 ? 'day' : 'days'}`;
  else t = `${days} ${days === 1 ? 'day' : 'days'} ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return neg && s >= 3600 ? `${t} before the first pool` : t;
}

/** Days as a short number: "6.2 days", "1 day". */
export function days(d) {
  if (!Number.isFinite(d)) return 'unknown';
  const v = Math.abs(d) < 10 ? Math.round(d * 10) / 10 : Math.round(d);
  return `${nf1.format(v)} ${Math.abs(v) === 1 ? 'day' : 'days'}`;
}

export function percent(x, digits = 0) {
  return Number.isFinite(x) ? `${(x * 100).toFixed(digits)}%` : 'unknown';
}

/** UTC date such as 14 Dec 2026. */
export function date(sec) {
  if (!Number.isFinite(sec)) return 'unknown';
  return new Date(sec * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** UTC date and time such as 14 Dec 2026, 09:30 UTC. */
export function dateTime(sec) {
  if (!Number.isFinite(sec)) return 'unknown';
  const d = new Date(sec * 1000);
  const t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  return `${date(sec)}, ${t} UTC`;
}

/** Shorten an address for display: 7hmV...pump */
export function shortAddress(a, head = 4, tail = 4) {
  if (!a || a.length <= head + tail + 3) return a || '';
  return `${a.slice(0, head)}...${a.slice(-tail)}`;
}

/** Ticket number such as 007. */
export function ticketNumber(i) { return String(i).padStart(3, '0'); }

const DEX_NAMES = {
  'pump-fun': 'pump.fun', pumpswap: 'PumpSwap', raydium: 'Raydium', 'raydium-clmm': 'Raydium CLMM', 'raydium-launchlab': 'Raydium LaunchLab',
  meteora: 'Meteora', 'meteora-dbc': 'Meteora DBC', 'meteora-damm-v2': 'Meteora DAMM v2', 'meteora-dlmm-pro': 'Meteora DLMM', orca: 'Orca',
  stonkfun: 'stonk.fun', hadron: 'Hadron', manifest: 'Manifest',
};

/** Readable exchange name from a GeckoTerminal exchange id. */
export function dexName(id) {
  if (!id) return 'unknown exchange';
  return DEX_NAMES[id] || String(id).replace(/-/g, ' ');
}

/** Plain compact number: 982m, 1.2b, 4,200. */
export function compact(n) {
  if (!Number.isFinite(n)) return 'unknown';
  const a = Math.abs(n);
  if (a >= 1e12) return `${nf1.format(n / 1e12)} trillion`;
  if (a >= 1e9) return `${nf1.format(n / 1e9)} billion`;
  if (a >= 1e6) return `${nf1.format(n / 1e6)} million`;
  return nf0.format(n);
}
