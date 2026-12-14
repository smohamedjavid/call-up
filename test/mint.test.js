import test from 'node:test';
import assert from 'node:assert/strict';

process.env.VERCEL = '1'; // trust x-forwarded-for in these tests, as on Vercel
import handler, { parseMintAccount, readMint, rate, clientIp, MAX_TRACKED, _hitCount, _resetForTests } from '../api/mint.js';
import { summarizeMints } from '../study/mints.mjs';

const MINT = '7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump';
const AUTH = 'AuthAuthAuthAuthAuthAuthAuthAuthAuthAuth1';
const value = (info = {}, program = 'spl-token-2022') => ({ owner: 'x', data: { program, parsed: { type: 'mint', info: { decimals: 6, supply: '982397654723620', mintAuthority: null, freezeAuthority: null, isInitialized: true, extensions: [{ extension: 'metadataPointer' }, { extension: 'tokenMetadata' }], ...info } } } });
const rpc = (result) => async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { context: { slot: 9 }, value: result } }), { status: 200 });

test('parseMintAccount keeps the fields that matter and nothing else', () => {
  const p = parseMintAccount(value());
  assert.deepEqual(p, { program: 'spl-token-2022', decimals: 6, supply: '982397654723620', mintAuthority: null, freezeAuthority: null, isInitialized: true, extensions: ['metadataPointer', 'tokenMetadata'] });
  assert.equal(parseMintAccount(value({ mintAuthority: AUTH, freezeAuthority: AUTH }, 'spl-token')).mintAuthority, AUTH);
  assert.equal(parseMintAccount(null).error, 'not_found');
  assert.equal(parseMintAccount({ data: { program: 'spl-token', parsed: { type: 'account', info: {} } } }).error, 'not_a_mint');
  assert.equal(parseMintAccount({ data: ['abc', 'base64'] }).error, 'not_a_mint');
});

test('readMint sends exactly one method, getAccountInfo with jsonParsed, for the address', async () => {
  let sent;
  const out = await readMint(MINT, { rpc: 'http://rpc.test', fetchImpl: async (url, opts) => { sent = { url, body: JSON.parse(opts.body) }; return rpc(value())(); } });
  assert.equal(sent.body.method, 'getAccountInfo');
  assert.deepEqual(sent.body.params, [MINT, { encoding: 'jsonParsed' }]);
  assert.equal(out.mint, MINT);
  assert.equal(out.slot, 9);
  await assert.rejects(() => readMint('not an address', { fetchImpl: rpc(null) }), (e) => e.kind === 'bad_request');
  await assert.rejects(() => readMint(MINT, { fetchImpl: rpc(null) }), (e) => e.kind === 'not_found');
  await assert.rejects(() => readMint(MINT, { fetchImpl: async () => new Response('', { status: 429 }) }), (e) => e.kind === 'busy');
  await assert.rejects(() => readMint(MINT, { fetchImpl: async () => { throw new TypeError('down'); } }), (e) => e.kind === 'unreachable');
});

function call(query, { method = 'GET', ip = '1.1.1.1' } = {}) {
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k] = v; }, end: (b) => resolve({ status: res.statusCode, headers, body: JSON.parse(b) }) };
    handler({ method, query, headers: { 'x-forwarded-for': ip } }, res);
  });
}

test('the handler is GET only, takes one address, caches, and maps failures to plain errors', async () => {
  _resetForTests();
  assert.equal((await call({}, { method: 'POST' })).status, 405);
  assert.equal((await call({ address: 'nope' })).status, 400);
  assert.equal((await call({ address: MINT, method: 'getBalance' })).status, 400);
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (...a) => { calls++; return rpc(value({ mintAuthority: AUTH }))(...a); };
  try {
    const a = await call({ address: MINT }, { ip: '2.2.2.2' });
    const b = await call({ address: MINT }, { ip: '2.2.2.2' });
    assert.equal(a.status, 200);
    assert.equal(a.body.mintAuthority, AUTH);
    assert.equal(b.headers['X-Cache'], 'hit');
    assert.equal(calls, 1);
    globalThis.fetch = rpc(null);
    const miss = await call({ address: '1111111111111111111111111111111Z'.replace('Z', '2') }, { ip: '3.3.3.3' });
    assert.equal(miss.status, 404);
    assert.match(miss.body.message, /No account/);
    globalThis.fetch = async () => new Response('', { status: 429 });
    const busy = await call({ address: 'So11111111111111111111111111111111111111112' }, { ip: '4.4.4.4' });
    assert.equal(busy.status, 503);
  } finally { globalThis.fetch = real; }
});

test('summarizeMints counts active and revoked authorities', () => {
  const all = { a: { mintActive: false, freezeActive: false, program: 'spl-token' }, b: { mintActive: true, freezeActive: false, program: 'spl-token-2022' } };
  assert.deepEqual(summarizeMints(all, ['a', 'b', 'missing']), { n: 2, mintRevoked: 1, mintActive: 1, freezeNone: 2, freezeActive: 0, token2022: 1 });
});

test('the rate map has a hard cap, oldest dropped first, even inside one window', () => {
  _resetForTests();
  const t = 1_700_000_000_000;
  for (let i = 0; i < MAX_TRACKED + 500; i++) rate(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, t);
  assert.equal(_hitCount(), MAX_TRACKED);
  _resetForTests();
});

test('client address: forwarding headers only on Vercel, socket address otherwise', () => {
  const req = { headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(clientIp(req), '203.0.113.5');
  delete process.env.VERCEL;
  assert.equal(clientIp(req), '127.0.0.1');
  process.env.VERCEL = '1';
});
