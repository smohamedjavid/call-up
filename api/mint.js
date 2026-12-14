// What the chain itself says about a token: its mint account, read from a public Solana RPC.
//   GET /api/mint?address=<mint>
// One RPC method only (getAccountInfo, jsonParsed) and only on an address that looks like a mint.
// Set SOLANA_RPC_URL to use your own endpoint; the default is the public mainnet one.

const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com';
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const PROGRAMS = new Set(['spl-token', 'spl-token-2022']);
export const LIMIT_PER_MINUTE = 60;

/** Turn the RPC's account value into a short, fixed shape. Returns { error } when it is not a mint. */
export function parseMintAccount(value) {
  if (!value) return { error: 'not_found' };
  const data = value.data;
  const parsed = data && data.parsed;
  if (!parsed || parsed.type !== 'mint' || !PROGRAMS.has(data.program)) return { error: 'not_a_mint' };
  const i = parsed.info || {};
  return {
    program: data.program,
    decimals: Number(i.decimals),
    supply: String(i.supply),
    mintAuthority: i.mintAuthority || null,
    freezeAuthority: i.freezeAuthority || null,
    isInitialized: i.isInitialized !== false,
    extensions: Array.isArray(i.extensions) ? i.extensions.map((e) => String(e.extension)).filter(Boolean) : [],
  };
}

/** Ask the RPC for the mint account. Throws an Error with .kind on failure. */
export async function readMint(address, { rpc = process.env.SOLANA_RPC_URL || DEFAULT_RPC, fetchImpl = fetch } = {}) {
  if (!ADDRESS.test(address)) { const e = new Error('bad address'); e.kind = 'bad_request'; throw e; }
  let res;
  try {
    res = await fetchImpl(rpc, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(9000),
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, { encoding: 'jsonParsed' }] }),
    });
  } catch (err) {
    const e = new Error('unreachable'); e.kind = err && (err.name === 'TimeoutError' || err.name === 'AbortError') ? 'timeout' : 'unreachable'; throw e;
  }
  if (res.status === 429 || res.status === 403) { const e = new Error('busy'); e.kind = 'busy'; throw e; }
  if (!res.ok) { const e = new Error('rpc'); e.kind = 'failed'; throw e; }
  let j;
  try { j = await res.json(); } catch { const e = new Error('rpc'); e.kind = 'failed'; throw e; }
  if (j.error) { const e = new Error('rpc'); e.kind = /rate|limit|too many/i.test(String(j.error.message)) ? 'busy' : 'failed'; throw e; }
  const m = parseMintAccount(j.result && j.result.value);
  if (m.error) { const e = new Error(m.error); e.kind = m.error; throw e; }
  return { mint: address, ...m, slot: j.result.context ? j.result.context.slot : null };
}

const cache = new Map();
const hits = new Map();
export function _resetForTests() { cache.clear(); hits.clear(); }
export const _hitCount = () => hits.size;

export const MAX_TRACKED = 5000;
export function rate(ip, now = Date.now()) {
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

function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

const MESSAGES = {
  not_found: ['404', 'No account exists at that address on Solana mainnet.'],
  not_a_mint: ['422', 'That address is an account, but not a token mint.'],
  busy: ['503', 'The Solana RPC is limiting requests right now. Try again in a minute.'],
  timeout: ['504', 'The Solana RPC took too long to answer. Try again in a moment.'],
  unreachable: ['502', 'Could not reach the Solana RPC. Try again in a moment.'],
  failed: ['502', 'The Solana RPC answered with an error. Try again in a moment.'],
};

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed', message: 'Only GET is supported.' }, { Allow: 'GET', 'Cache-Control': 'no-store' });
  const query = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const address = Array.isArray(query.address) ? query.address[0] : query.address;
  if (typeof address !== 'string' || !ADDRESS.test(address) || Object.keys(query).some((k) => k !== 'address')) {
    return send(res, 400, { error: 'bad_request', message: 'Give one Solana address as ?address=.' }, { 'Cache-Control': 'no-store' });
  }
  const r = rate(clientIp(req));
  if (!r.ok) return send(res, 429, { error: 'rate_limited', message: `Too many look-ups from this connection. Try again in ${r.retryAfter} seconds.`, retryAfter: r.retryAfter }, { 'Retry-After': String(r.retryAfter), 'Cache-Control': 'no-store' });

  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < 300000) return send(res, 200, hit.body, { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600', 'X-Cache': 'hit' });
  try {
    const body = await readMint(address);
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    cache.set(address, { at: Date.now(), body });
    return send(res, 200, body, { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600', 'X-Cache': 'miss' });
  } catch (e) {
    const [status, message] = MESSAGES[e.kind] || MESSAGES.failed;
    return send(res, Number(status), { error: e.kind || 'failed', message }, { 'Cache-Control': 'no-store' });
  }
}
