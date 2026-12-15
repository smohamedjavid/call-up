// A token with 200 or more pools has no known first pool. No day count may appear for it in the headline,
// the ticket stub, the sentence, the percentile or the share card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installFakeDom } from './fakedom.js';
import { cappedHeadline, cappedBig, shareText, cappedLowerBoundDays, waitedLine, isCapped, bigNumber } from '../public/js/lib/ticket.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const { byId } = installFakeDom(html);
void byId;
const read = async (n) => JSON.parse(await readFile(new URL(`../public/data/${n}.json`, import.meta.url), 'utf8'));
const study = { cohort: await read('cohort'), long: await read('long-view'), waiting: await read('waiting-room'), examples: await read('examples'), mints: await read('mints') };
const { renderResult, shareSpecFor } = await import('../public/js/result.js');
const { findInStudy, liveModel } = await import('../public/js/token.js');

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const DAYWORD = /\b\d+(\.\d+)?\s*(days?|hours?)\b/i;
const bonk = () => ({ source: 'live', mint: BONK, name: 'Bonk', symbol: 'Bonk', listed: true, exact: false, asOf: 1797344907, listedAt: 1672272000, firstPoolAt: 1672906615, firstPoolDex: 'raydium', poolCount: 200, poolsCapped: true });

test('the headline for a capped token says plainly that the first pool cannot be pinned down', () => {
  const t = cappedHeadline(bonk());
  assert.match(t, /^Bonk has more pools than can be listed \(200 or more\), so its first pool cannot be pinned down\.$/);
  assert.doesNotMatch(t, DAYWORD);
  assert.deepEqual(cappedBig(), { n: '200+', unit: 'pools' });
  assert.equal(waitedLine(bonk()).kind, 'capped');
  assert.doesNotMatch(waitedLine(bonk()).text, DAYWORD);
});

test('the share card for a capped token has no wait, no day count, no "listed before" line', () => {
  for (const m of [bonk(), { ...bonk(), listed: false, listedAt: null }]) {
    const spec = shareText(m, { cohortWaits: [1, 2, 3], cohortMedian: 3.07 });
    const all = [spec.big, spec.unit, spec.title, ...spec.lines].join(' | ');
    assert.equal(spec.big, '200+');
    assert.match(spec.title, /more pools than can be listed/);
    assert.doesNotMatch(all, /waited|before the first pool|longer than|median/i);
    assert.doesNotMatch(all.replace(/\b\d{1,2} [A-Z][a-z]{2} \d{4}\b/g, ''), /\b\d+(\.\d+)? ?(days?|hours?)\b/i);
  }
});

test('a listed token that is not capped still gets its wait and its rank on the card', () => {
  const m = { source: 'live', mint: 'x'.repeat(40), name: 'Drift', listed: true, exact: true, asOf: 1, listedAt: 200000, firstPoolAt: 100000, waitSeconds: 100000, negative: false, poolsCapped: false };
  const spec = shareText(m, { cohortWaits: [0.5, 1, 2, 5] });
  assert.equal(spec.big, '1.2');
  assert.equal(spec.unit, 'days waited');
  assert.match(spec.title, /^Drift waited 1\.2 days$/);
  assert.match(spec.lines.join(' '), /Longer than 2 of 4/);
  assert.equal(isCapped(m), false);
  assert.deepEqual(bigNumber(100000), { n: '1.2', unit: 'days' });
});

test('a lower bound is kept only when the listing time is exact and the earliest readable pool is before it', () => {
  assert.equal(cappedLowerBoundDays({ ...bonk(), exact: false }), null, 'approximate listing time: no number');
  assert.equal(cappedLowerBoundDays({ ...bonk(), exact: true, listedAt: 1672906615 - 100 }), null, 'listed before the earliest pool read: nothing is known');
  const d = cappedLowerBoundDays({ ...bonk(), exact: true, listedAt: 1672906615 + 86400 * 3 });
  assert.ok(Math.abs(d - 3) < 1e-9);
  assert.equal(cappedLowerBoundDays({ poolsCapped: false, exact: true, atLeastDays: 5 }), null);
});

test('a saved capped example renders with no day count and no "listing came first" text', () => {
  const m = findInStudy(BONK, study);
  assert.equal(m.source, 'saved');
  assert.equal(m.poolsCapped, true);
  const out = renderResult(m, study).textContent;
  assert.match(out, /200\+/);
  assert.match(out, /More pools than can be listed/);
  assert.match(out, /Its first pool cannot be pinned down/);
  assert.doesNotMatch(out, /Waited|before the first pool|the listing came first|Listed \d+ days|waited longer|waited less/i);
  assert.doesNotMatch(out.replace(/\b\d{1,2} [A-Z][a-z]{2} \d{4}(, \d\d:\d\d UTC)?/g, ''), /\b\d+(\.\d+)? (days?|hours?)\b/i);
  const { spec } = shareSpecFor(m, study);
  assert.equal(spec.big, '200+');
});

test('a capped token from the exact cohort keeps a labelled lower bound, and only in one sentence', () => {
  const ex = study.cohort.excluded.find((e) => e.atLeastWaitDays != null);
  const m = findInStudy(ex.mint, study);
  assert.equal(m.poolsCapped, true);
  assert.equal(m.exact, true);
  const out = renderResult(m, study).textContent;
  assert.match(out, /the wait was at least/);
  assert.match(out, /real wait is longer/);
  assert.doesNotMatch(out, /Waited |waited longer|waited less/);
  const { spec } = shareSpecFor(m, study);
  assert.doesNotMatch([spec.title, ...spec.lines].join(' '), /at least|\d+ days/);
});

test('a live look-up of a token with 200 pools gives no wait, whatever the listing time', async () => {
  const pool = (i, created) => ({ attributes: { address: `P${i}`, name: 'X / SOL', pool_created_at: created, reserve_in_usd: '5', volume_usd: { h24: '1' } }, relationships: { dex: { data: { id: 'raydium' } }, quote_token: { data: { id: 'solana_So1' } }, base_token: { data: { id: `solana_${BONK}` } } } });
  globalThis.fetch = async (url) => {
    const u = new URL(url, 'http://x');
    const path = u.searchParams.get('path');
    const body = path.endsWith('/info') ? { data: { attributes: {} } }
      : path.includes('/pools') && path.includes('/tokens/') ? { data: Array.from({ length: 20 }, (_, i) => pool(i, '2025-12-01T00:00:00Z')) }
      : path === '/coins/list/new' ? [{ id: 'bonk', activated_at: 1796000000 }]
      : { data: { attributes: { name: 'Bonk', symbol: 'Bonk', coingecko_coin_id: 'bonk', total_reserve_in_usd: '9', volume_usd: {} } } };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const m = await liveModel(BONK, study);
  assert.equal(m.poolsCapped, true);
  assert.equal(m.listed, true);
  assert.equal(m.exact, true);
  assert.equal(m.waitSeconds, undefined);
  assert.equal(m.negative, undefined);
  const out = renderResult(m, study).textContent;
  assert.match(out, /More pools than can be listed/);
  assert.doesNotMatch(out, /Waited |before the first pool/);
  // this one has an exact listing time and an earlier pool, so the labelled lower bound is allowed
  assert.match(out, /at least/);
});

test('an unlisted token with 200 pools gets no trading age, and the founder check says why', () => {
  const m = { ...bonk(), listed: false, listedAt: null, coinId: null, exact: undefined, liquidityUsd: 9000, volume7d: 5000, info: { website: true } };
  const out = renderResult(m, study).textContent;
  assert.match(out, /More pools than can be listed/);
  assert.doesNotMatch(out, /Trading for|trading\b.*days/i);
  assert.match(out, /Founder check/);
  assert.match(out, /Cannot be worked out\. This token has 200 or more pools/);
  assert.match(out, /Mint and freeze authority/);
  const { spec } = shareSpecFor(m, study);
  assert.equal(spec.big, '200+');
  assert.doesNotMatch([spec.title, ...spec.lines].join(' '), /has traded|trading|median/);
});
