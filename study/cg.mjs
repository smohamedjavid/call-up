// CoinGecko client for the study: on-disk cache, spacing between calls, retries.
// The key comes from the environment and is only ever put in a request header.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const HOST = 'https://pro-api.coingecko.com/api/v3';
const CACHE_DIR = new URL('./.cache/', import.meta.url);
const GAP_MS = 160; // about 375 calls a minute, under the 500 limit
const CACHE_HOURS = Number(process.env.CALLUP_CACHE_HOURS || 36);
const REFRESH = process.argv.includes('--refresh');

export const counters = { network: 0, cached: 0, retried: 0, failed: 0 };
let lastStart = 0;
let gate = Promise.resolve();

function slot() {
  // serialise call starts so concurrent workers share one steady pace
  const mine = gate.then(async () => {
    const wait = lastStart + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastStart = Date.now();
  });
  gate = mine.catch(() => {});
  return mine;
}

function keyFor(path, params) {
  const q = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  return createHash('sha1').update(`${path}?${q}`).digest('hex');
}

/** Returns { status, data }. 404 returns data null. Other failures throw. */
export async function cg(path, params = {}, { maxAgeHours = CACHE_HOURS } = {}) {
  const file = new URL(`${keyFor(path, params)}.json`, CACHE_DIR);
  if (!REFRESH) {
    try {
      const hit = JSON.parse(await readFile(file, 'utf8'));
      if ((Date.now() - hit.at) / 3.6e6 < maxAgeHours) { counters.cached++; return { status: hit.status, data: hit.data }; }
    } catch { /* miss */ }
  }
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error('COINGECKO_API_KEY is not set in the environment');
  const qs = new URLSearchParams(params).toString();
  const url = `${HOST}${path}${qs ? `?${qs}` : ''}`;
  let lastErr;
  for (let attempt = 0; attempt < 6; attempt++) {
    await slot();
    counters.network++;
    try {
      const res = await fetch(url, { headers: { 'x-cg-pro-api-key': key, accept: 'application/json' } });
      if (res.status === 429 || res.status >= 500) {
        counters.retried++;
        const ra = Number(res.headers.get('retry-after')) || 0;
        await new Promise((r) => setTimeout(r, Math.max(ra * 1000, 1500 * 2 ** attempt)));
        lastErr = new Error(`HTTP ${res.status} for ${path}`);
        continue;
      }
      if (res.status === 404) {
        await save(file, { at: Date.now(), status: 404, data: null });
        return { status: 404, data: null };
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
      const data = await res.json();
      await save(file, { at: Date.now(), status: res.status, data });
      return { status: res.status, data };
    } catch (e) {
      lastErr = e;
      if (/HTTP 4\d\d/.test(String(e.message))) break;
      counters.retried++;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  counters.failed++;
  throw lastErr;
}

async function save(file, obj) {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(file, JSON.stringify(obj));
}

/** Run fn over items with a fixed number of workers. Results keep input order. */
export async function pool(items, size, fn, onProgress) {
  const out = new Array(items.length);
  let next = 0, done = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try { out[i] = await fn(items[i], i); } catch (e) { out[i] = { __error: String(e.message || e) }; }
      done++;
      if (onProgress && done % 25 === 0) onProgress(done, items.length);
    }
  }
  await Promise.all(Array.from({ length: size }, worker));
  return out;
}
