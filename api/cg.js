// Live proxy for the look-up and the founder check.
//   GET /api/cg?path=/onchain/networks/solana/tokens/<mint>&...
// Only exact path patterns on the allowlist go upstream. The key stays on the server.

const HOST = 'https://pro-api.coingecko.com/api/v3';
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const COIN_ID = /^[a-z0-9][a-z0-9._-]{0,99}$/;
const INT = (max) => (v) => /^\d{1,10}$/.test(v) && Number(v) <= max;
const PAGE = (max) => (v) => /^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= max;
const TERM = (v) => v.length >= 1 && v.length <= 64 && /^[\p{L}\p{M}\p{N} ._$-]+$/u.test(v);

// Each entry: the exact path pattern, the query parameters it accepts (with a check for each),
// parameters forced to a fixed value, and how long the answer may be reused (seconds).
export const ALLOWLIST = [
  { name: 'token', re: /^\/onchain\/networks\/solana\/tokens\/([^/]+)$/, check: (m) => MINT.test(m[1]), params: {}, ttl: 120 },
  { name: 'token-info', re: /^\/onchain\/networks\/solana\/tokens\/([^/]+)\/info$/, check: (m) => MINT.test(m[1]), params: {}, ttl: 600 },
  { name: 'token-pools', re: /^\/onchain\/networks\/solana\/tokens\/([^/]+)\/pools$/, check: (m) => MINT.test(m[1]), params: { page: PAGE(10) }, ttl: 120 },
  { name: 'pool-candles', re: /^\/onchain\/networks\/solana\/pools\/([^/]+)\/ohlcv\/(day|hour)$/, check: (m) => MINT.test(m[1]), params: { before_timestamp: INT(4102444800), limit: (v) => /^\d{1,4}$/.test(v) && Number(v) >= 1 && Number(v) <= 1000 }, ttl: 300 },
  { name: 'search', re: /^\/onchain\/search\/pools$/, check: () => true, params: { query: TERM, page: PAGE(3) }, required: ['query'], fixed: { network: 'solana' }, ttl: 300 },
  { name: 'coin-chart', re: /^\/coins\/([^/]+)\/market_chart\/range$/, check: (m) => COIN_ID.test(m[1]), params: { from: INT(4102444800), to: INT(4102444800) }, required: ['from', 'to'], fixed: { vs_currency: 'usd' }, ttl: 3600 },
  { name: 'new-coins', re: /^\/coins\/list\/new$/, check: () => true, params: {}, ttl: 600 },
];

/** Check a request against the allowlist. Returns { upstream, ttl, name } or { error, status }. */
export function resolve(path, query) {
  if (typeof path !== 'string' || path.length > 200 || !path.startsWith('/')) return { status: 400, error: 'bad_request', message: 'Missing or malformed path.' };
  for (const rule of ALLOWLIST) {
    const m = rule.re.exec(path);
    if (!m) continue;
    if (!rule.check(m)) return { status: 400, error: 'bad_request', message: 'That does not look like a valid address or id.' };
    const out = new URLSearchParams();
    for (const [k, v] of Object.entries(query || {})) {
      if (k === 'path') continue;
      const val = Array.isArray(v) ? v[0] : v;
      const ok = Object.hasOwn(rule.params, k) ? rule.params[k] : null; // not inherited keys such as "constructor"
      if (!ok || typeof val !== 'string' || !ok(val)) return { status: 400, error: 'bad_request', message: `The parameter "${k}" is not allowed or not valid here.` };
      out.set(k, val);
    }
    for (const r of rule.required || []) if (!out.has(r)) return { status: 400, error: 'bad_request', message: `The parameter "${r}" is required.` };
    for (const [k, v] of Object.entries(rule.fixed || {})) out.set(k, v);
    out.sort(); // same parameters in any order share one cache entry
    const qs = out.toString();
    return { upstream: `${HOST}${path}${qs ? `?${qs}` : ''}`, ttl: rule.ttl, name: rule.name };
  }
  return { status: 404, error: 'not_allowed', message: 'That path is not available through this proxy.' };
}

// Per-instance breaker on calls to the data provider, so allowlisted cache-busting cannot burn the monthly budget.
// Counts upstream calls in a rolling hour; past the limit, no more upstream calls until old ones age out.
// Limit: UPSTREAM_HOURLY_LIMIT (default 1500). The list never holds more than the limit.
const budgetCalls = [];
export const DEFAULT_HOURLY_LIMIT = 1500;
export const BUSY_MESSAGE = "This site has used its data allowance for the hour. Try again later.";

/** Returns 0 and records a call when an upstream call may go ahead, otherwise the seconds until one may. */
export function takeUpstreamBudget(now = Date.now()) {
  const env = Number(process.env.UPSTREAM_HOURLY_LIMIT);
  const limit = Number.isFinite(env) && env >= 1 ? Math.floor(env) : DEFAULT_HOURLY_LIMIT;
  while (budgetCalls.length && now - budgetCalls[0] >= 3600000) budgetCalls.shift();
  if (budgetCalls.length >= limit) return Math.max(1, Math.ceil((3600000 - (now - budgetCalls[budgetCalls.length - limit])) / 1000));
  budgetCalls.push(now);
  return 0;
}
export const _resetBudget = () => { budgetCalls.length = 0; };

// Per-client share of the upstream budget, checked before the global breaker, so one client cannot spend the
// whole hour for everyone. Counts each client's real upstream calls in a rolling hour.
// Limit: UPSTREAM_CLIENT_HOURLY_LIMIT (default 240; a pool load or look-up costs about 5 to 12 calls).
// At most MAX_CLIENTS clients are tracked; past that the least recently seen are dropped first.
const clientCalls = new Map();
export const DEFAULT_CLIENT_HOURLY_LIMIT = 240;
export const MAX_CLIENTS = 5000;
export const CLIENT_BUSY_MESSAGE = 'Too many requests from your connection this hour. Try again later.';

const envLimit = (name, d) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 1 ? Math.floor(v) : d;
};

/**
 * Ask to make one upstream call for this client. Returns null when it may go ahead (both counts recorded),
 * or { status: 429 | 503, wait } when it may not (nothing recorded).
 */
export function takeUpstream(ip, now = Date.now()) {
  const limit = envLimit('UPSTREAM_CLIENT_HOURLY_LIMIT', DEFAULT_CLIENT_HOURLY_LIMIT);
  const key = String(ip || 'unknown');
  const list = (clientCalls.get(key) || []).filter((t) => now - t < 3600000);
  clientCalls.delete(key); // re-insert so the map stays ordered by last use
  if (list.length >= limit) {
    clientCalls.set(key, list);
    return { status: 429, wait: Math.max(1, Math.ceil((3600000 - (now - list[list.length - limit])) / 1000)) };
  }
  const wait = takeUpstreamBudget(now);
  if (wait) {
    if (list.length) clientCalls.set(key, list);
    return { status: 503, wait };
  }
  list.push(now);
  clientCalls.set(key, list);
  while (clientCalls.size > MAX_CLIENTS) clientCalls.delete(clientCalls.keys().next().value);
  return null;
}
export const _budgetCounts = () => ({ global: budgetCalls.length, clients: clientCalls.size });
export const _resetClients = () => clientCalls.clear();

// ---- memory cache and rate guard (per server instance)
const cache = new Map();
const MAX_CACHE = 400;
const hits = new Map();
export const LIMIT_PER_MINUTE = 90;

export const MAX_TRACKED = 5000;
export function rateCheck(ip, now = Date.now()) {
  const win = Math.floor(now / 60000);
  const h = hits.get(ip);
  if (!h || h.win !== win) {
    hits.delete(ip); // re-insert so the map stays ordered by last window start
    hits.set(ip, { win, n: 1 });
    while (hits.size > MAX_TRACKED) hits.delete(hits.keys().next().value); // hard cap, oldest first
    return { ok: true };
  }
  h.n++;
  return h.n > LIMIT_PER_MINUTE ? { ok: false, retryAfter: 60 - Math.floor((now % 60000) / 1000) } : { ok: true };
}

export function _resetForTests() { cache.clear(); hits.clear(); _resetBudget(); _resetClients(); }
export const _hitCount = () => hits.size;

function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

/**
 * The caller's address. On Vercel (process.env.VERCEL is set) the platform overwrites x-forwarded-for with the
 * client's address, so its first entry is trusted; x-real-ip, also set by Vercel, is the fallback.
 * Anywhere else (the local dev server) those headers come from the client, so the socket address is used.
 */
export function clientIp(req) {
  const h = req.headers || {};
  let ip = '';
  if (process.env.VERCEL) {
    const xf = h['x-forwarded-for'];
    ip = (Array.isArray(xf) ? xf[0] : typeof xf === 'string' ? xf : '').split(',')[0].trim() || String(h['x-real-ip'] || '').trim();
  }
  return (ip || (req.socket && req.socket.remoteAddress) || 'unknown').slice(0, 64);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed', message: 'Only GET is supported.' }, { Allow: 'GET', 'Cache-Control': 'no-store' });

  const query = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const r = resolve(Array.isArray(query.path) ? query.path[0] : query.path, query);
  if (r.error) return send(res, r.status, { error: r.error, message: r.message }, { 'Cache-Control': 'no-store' });

  const rate = rateCheck(clientIp(req));
  if (!rate.ok) return send(res, 429, { error: 'rate_limited', message: `Too many look-ups from this connection. Try again in ${rate.retryAfter} seconds.`, retryAfter: rate.retryAfter }, { 'Retry-After': String(rate.retryAfter), 'Cache-Control': 'no-store' });

  const cacheHeaders = { 'Cache-Control': `public, s-maxage=${r.ttl}, stale-while-revalidate=${r.ttl * 2}` };
  const hit = cache.get(r.upstream);
  if (hit && Date.now() - hit.at < r.ttl * 1000) return send(res, hit.status, hit.body, { ...(hit.status === 200 ? cacheHeaders : { 'Cache-Control': 'no-store' }), 'X-Cache': 'hit' });

  const key = process.env.COINGECKO_API_KEY;
  if (!key) return send(res, 500, { error: 'not_configured', message: 'This server has no CoinGecko key set, so live look-ups are off. The study data on the page still works.' }, { 'Cache-Control': 'no-store' });

  const refused = takeUpstream(clientIp(req));
  if (refused) {
    if (hit && hit.status === 200) return send(res, 200, hit.body, { 'Cache-Control': 'no-store', 'X-Cache': 'stale' });
    if (refused.status === 429) return send(res, 429, { error: 'rate_limited', message: CLIENT_BUSY_MESSAGE, retryAfter: refused.wait }, { 'Retry-After': String(refused.wait), 'Cache-Control': 'no-store' });
    return send(res, 503, { error: 'upstream_busy', message: BUSY_MESSAGE }, { 'Retry-After': String(refused.wait), 'Cache-Control': 'no-store' });
  }

  let up;
  try {
    up = await fetch(r.upstream, { headers: { 'x-cg-pro-api-key': key, accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  } catch (e) {
    const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return send(res, timeout ? 504 : 502, { error: timeout ? 'upstream_timeout' : 'upstream_unreachable', message: timeout ? 'CoinGecko took too long to answer. Try again in a moment.' : 'Could not reach CoinGecko. Check the connection and try again.' }, { 'Cache-Control': 'no-store' });
  }

  if (up.status === 404) {
    const body = JSON.stringify({ error: 'not_found', message: 'CoinGecko has no record of that.' });
    remember(r.upstream, 404, body);
    return send(res, 404, body, { 'Cache-Control': 'no-store' });
  }
  if (up.status === 429) return send(res, 503, { error: 'upstream_busy', message: 'CoinGecko is limiting requests right now. Try again in a minute.' }, { 'Retry-After': '30', 'Cache-Control': 'no-store' });
  if (!up.ok) return send(res, 502, { error: 'upstream_error', message: `CoinGecko answered with an error (${up.status}). Try again in a moment.` }, { 'Cache-Control': 'no-store' });

  const text = await up.text();
  try { JSON.parse(text); } catch { return send(res, 502, { error: 'upstream_error', message: 'CoinGecko sent something unreadable. Try again in a moment.' }, { 'Cache-Control': 'no-store' }); }
  remember(r.upstream, 200, text);
  return send(res, 200, text, { ...cacheHeaders, 'X-Cache': 'miss' });
}

function remember(upstream, status, body) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(upstream, { at: Date.now(), status, body });
}
