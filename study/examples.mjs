// Saved look-up results for the example chips, so they show a result with no CoinGecko key on the server.
//   set -a; . path/to/your.env; set +a; node study/examples.mjs
// It runs the page's own look-up code (public/js/token.js) with its proxy calls answered straight from CoinGecko,
// then writes public/data/examples.json with the date it was read. The key goes only in a request header.
import { writeFile } from 'node:fs/promises';
import { cg } from './cg.mjs';

if (!process.env.COINGECKO_API_KEY) { console.error('COINGECKO_API_KEY is not set. See the README.'); process.exit(1); }

// The chip is the first mint. The rest are saved too, so a pasted address of a famous token also answers without a key.
const MINTS = [
  'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7', // Drift: well known, listed, 175 pools, so a clean result
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', // Bonk: 200 or more pools
  'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', // dogwifhat: 200 or more pools
];

// answer the page's /api/cg?path=...&k=v calls from the study's cached client
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('/api/cg')) return realFetch(url, init); // the study client's own calls go out as they are
  const u = new URL(url, 'http://x');
  const path = u.searchParams.get('path');
  const params = {};
  for (const [k, v] of u.searchParams) if (k !== 'path') params[k] = v;
  if (/\/market_chart\/range$/.test(path)) params.vs_currency = 'usd'; // the proxy adds this one itself
  const r = await cg(path, params, { maxAgeHours: 0 });
  return new Response(JSON.stringify(r.data ?? { error: 'not_found' }), { status: r.status === 404 ? 404 : 200 });
};
globalThis.navigator ??= { onLine: true };

const { liveModel } = await import('../public/js/token.js');
const models = {};
for (const mint of MINTS) {
  const m = await liveModel(mint, {}, (p) => console.log('  ', mint.slice(0, 4), p));
  if (m.listed && !m.listedAt) throw new Error(`${m.name}: listed but no listing time was read, not saving`);
  delete m.image; // an image address from outside; the page does not need it
  models[mint] = m;
  console.log(m.name, 'pools', m.poolCount, m.poolsCapped ? 'capped' : '', m.listed ? 'listed' : 'not listed');
}
await writeFile(new URL('../public/data/examples.json', import.meta.url), JSON.stringify({ savedAt: Math.floor(Date.now() / 1000), chips: [MINTS[0]], models }));
