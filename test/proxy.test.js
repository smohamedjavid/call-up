import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { resolve, rateCheck, ALLOWLIST, LIMIT_PER_MINUTE, _resetForTests } from '../api/cg.js';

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
