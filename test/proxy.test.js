import test from 'node:test';
import assert from 'node:assert/strict';

process.env.VERCEL = '1'; // trust x-forwarded-for in these tests, as on Vercel
import handler, { resolve, rateCheck, clientIp, ALLOWLIST, LIMIT_PER_MINUTE, MAX_TRACKED, _hitCount, _resetForTests } from '../api/cg.js';

const MINT = '7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump';

function call(query, { method = 'GET', ip = '1.1.1.1' } = {}) {
  return new Promise((resolveP) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k] = v; }, end: (b) => resolveP({ status: res.statusCode, headers, body: b ? JSON.parse(b) : null }) };
    handler({ method, query, headers: { 'x-forwarded-for': ip }, url: '/api/cg' }, res);
  });
}

test('allowlisted paths resolve to the paid host with only valid parameters', () => {
  const r = resolve(`/onchain/networks/solana/tokens/${MINT}/pools`, { path: 'x', page: '2' });
  assert.equal(r.upstream, `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${MINT}/pools?page=2`);
  const s = resolve('/onchain/search/pools', { query: 'bitcoin cat' });
  assert.match(s.upstream, /network=solana/);
  assert.match(resolve('/coins/bayla/market_chart/range', { from: '0', to: '1797277264' }).upstream, /vs_currency=usd/);
});

test('anything off the list is refused', () => {
  assert.equal(resolve('/coins/list', {}).status, 404);
  assert.equal(resolve('/onchain/networks/eth/tokens/' + MINT, {}).status, 404);
  assert.equal(resolve(`/onchain/networks/solana/tokens/${MINT}/../../x`, {}).status, 404);
  assert.equal(resolve('/key', {}).status, 404);
  assert.equal(resolve('https://evil.example/x', {}).status, 400);
  assert.equal(resolve('/onchain/networks/solana/tokens/short', {}).status, 400);
});

test('unknown or malformed parameters are refused, not forwarded', () => {
  assert.equal(resolve(`/onchain/networks/solana/tokens/${MINT}`, { include: 'top_pools' }).status, 400);
  assert.equal(resolve(`/onchain/networks/solana/tokens/${MINT}/pools`, { page: '99' }).status, 400);
  assert.equal(resolve('/onchain/search/pools', { query: '<script>' }).status, 400);
  assert.ok(resolve('/onchain/search/pools', { query: 'หมูชาซู' }).upstream, 'names with combining marks, such as Thai vowels, are searchable');
  assert.equal(resolve('/onchain/search/pools', {}).status, 400);
  assert.equal(resolve('/onchain/search/pools', { query: 'a', network: 'eth' }).status, 400);
  // inherited object keys are not rules: "constructor" used to pass (Object('x') is truthy) and went upstream
  for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'isPrototypeOf']) {
    const r = resolve(`/onchain/networks/solana/tokens/${MINT}`, JSON.parse(`{"${k}":"x"}`));
    assert.equal(r.status, 400, k);
    assert.equal(r.upstream, undefined, k);
  }
  // encoded, smuggled or absolute paths
  for (const p of [`/onchain/networks/solana/tokens/${MINT}%2f..`, `/onchain/networks/solana/tokens/${MINT}?x=1`, `/onchain/networks/solana/tokens/${MINT}\n`, '//evil.example/onchain/search/pools', '/coins/%2e%2e/market_chart/range', '/coins/a@evil.example/market_chart/range', '/coins/.../market_chart/range']) {
    assert.ok(resolve(p, { query: 'a', from: '0', to: '1' }).status >= 400, p);
  }
});

test('every rule is covered by a path in this test file', () => {
  assert.deepEqual(ALLOWLIST.map((a) => a.name), ['token', 'token-info', 'token-pools', 'pool-candles', 'search', 'coin-chart', 'new-coins']);
});

test('only GET', async () => {
  const r = await call({}, { method: 'POST' });
  assert.equal(r.status, 405);
  assert.equal(r.headers.Allow, 'GET');
});

test('rate guard blocks after the per-minute limit', () => {
  _resetForTests();
  const t = 1_000_000_000;
  for (let i = 0; i < LIMIT_PER_MINUTE; i++) assert.equal(rateCheck('9.9.9.9', t).ok, true);
  const blocked = rateCheck('9.9.9.9', t);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter > 0);
  assert.equal(rateCheck('8.8.8.8', t).ok, true);
  assert.equal(rateCheck('9.9.9.9', t + 61000).ok, true);
});

test('upstream errors become short plain JSON, caching works, the key is never echoed', async () => {
  _resetForTests();
  process.env.COINGECKO_API_KEY = 'TESTKEY-not-real';
  const realFetch = globalThis.fetch;
  let calls = 0, seenKey = null;
  globalThis.fetch = async (url, opts) => {
    calls++; seenKey = opts.headers['x-cg-pro-api-key'];
    if (String(url).includes('/info')) return new Response('{}', { status: 429 });
    if (String(url).includes('/pools')) return new Response('nope', { status: 404 });
    return new Response(JSON.stringify({ data: { ok: true } }), { status: 200 });
  };
  try {
    const q = { path: `/onchain/networks/solana/tokens/${MINT}` };
    const a = await call(q, { ip: '2.2.2.2' });
    const b = await call(q, { ip: '2.2.2.2' });
    assert.equal(a.status, 200);
    assert.equal(b.headers['X-Cache'], 'hit');
    assert.equal(calls, 1);
    assert.match(a.headers['Cache-Control'], /s-maxage=120/);
    assert.equal(seenKey, 'TESTKEY-not-real');
    assert.ok(!JSON.stringify(a).includes('TESTKEY'));
    const busy = await call({ path: `/onchain/networks/solana/tokens/${MINT}/info` }, { ip: '3.3.3.3' });
    assert.equal(busy.status, 503);
    assert.equal(busy.body.error, 'upstream_busy');
    const missing = await call({ path: `/onchain/networks/solana/tokens/${MINT}/pools`, page: '1' }, { ip: '4.4.4.4' });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error, 'not_found');
    delete process.env.COINGECKO_API_KEY;
    const noKey = await call({ path: '/coins/list/new' }, { ip: '5.5.5.5' });
    assert.equal(noKey.status, 500);
    assert.equal(noKey.body.error, 'not_configured');
  } finally { globalThis.fetch = realFetch; }
});

test('the rate map has a hard cap, oldest dropped first, even inside one window', () => {
  _resetForTests();
  const t = 1_700_000_000_000;
  for (let i = 0; i < MAX_TRACKED + 500; i++) rateCheck(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, t);
  assert.equal(_hitCount(), MAX_TRACKED);
  assert.equal(rateCheck('10.0.0.0', t).ok, true); // the oldest was evicted, so it starts over
  _resetForTests();
});

test('client address: forwarding headers only on Vercel', () => {
  const req = { headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1', 'x-real-ip': '198.51.100.1' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(clientIp(req), '203.0.113.5');
  delete process.env.VERCEL;
  assert.equal(clientIp(req), '127.0.0.1');
  process.env.VERCEL = '1';
});

test('upstream budget breaker: past the hourly limit, cache still answers and the rest get 503', async () => {
  _resetForTests();
  process.env.COINGECKO_API_KEY = 'TESTKEY-not-real';
  process.env.UPSTREAM_HOURLY_LIMIT = '2';
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ data: {} }), { status: 200 }); };
  try {
    const page = (n) => ({ path: `/onchain/networks/solana/tokens/${MINT}/pools`, page: String(n) });
    assert.equal((await call(page(1), { ip: '6.6.6.1' })).status, 200);
    assert.equal((await call(page(2), { ip: '6.6.6.2' })).status, 200);
    const third = await call(page(3), { ip: '6.6.6.3' });
    assert.equal(third.status, 503);
    assert.equal(third.body.error, 'upstream_busy');
    assert.ok(Number(third.headers['Retry-After']) > 0);
    assert.ok(!JSON.stringify(third).includes('TESTKEY'));
    assert.equal((await call(page(1), { ip: '6.6.6.4' })).status, 200); // cached
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.UPSTREAM_HOURLY_LIMIT;
    delete process.env.COINGECKO_API_KEY;
    _resetForTests();
  }
});

test('per-client share: one client over its hourly share gets 429, others still get answers, refusals cost nothing', async () => {
  const { _budgetCounts } = await import('../api/cg.js');
  _resetForTests();
  process.env.COINGECKO_API_KEY = 'TESTKEY-not-real';
  process.env.UPSTREAM_CLIENT_HOURLY_LIMIT = '2';
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ data: {} }), { status: 200 }); };
  try {
    const page = (n) => ({ path: `/onchain/networks/solana/tokens/${MINT}/pools`, page: String(n) });
    const A = { ip: '7.7.7.7' };
    assert.equal((await call(page(1), A)).status, 200);
    assert.equal((await call(page(2), A)).status, 200);
    const over = await call(page(3), A);
    assert.equal(over.status, 429);
    assert.equal(over.body.error, 'rate_limited');
    assert.ok(Number(over.headers['Retry-After']) > 0);
    assert.equal((await call(page(1), A)).status, 200); // cached
    assert.equal(_budgetCounts().global, 2);
    assert.equal((await call(page(3), { ip: '7.7.7.8' })).status, 200); // another client
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.UPSTREAM_CLIENT_HOURLY_LIMIT;
    delete process.env.COINGECKO_API_KEY;
    _resetForTests();
  }
});

test('the same parameters in any order share one cache entry', () => {
  const a = resolve(`/onchain/networks/solana/pools/${MINT}/ohlcv/day`, { limit: '10', before_timestamp: '1700000000' });
  const b = resolve(`/onchain/networks/solana/pools/${MINT}/ohlcv/day`, { before_timestamp: '1700000000', limit: '10' });
  assert.equal(a.upstream, b.upstream);
});
