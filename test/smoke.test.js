import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installFakeDom } from './fakedom.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const { byId } = installFakeDom(html);
const read = async (n) => JSON.parse(await readFile(new URL(`../public/data/${n}.json`, import.meta.url), 'utf8'));
const study = { cohort: await read('cohort'), long: await read('long-view'), comps: await read('comparisons'), effect: await read('effect'), waiting: await read('waiting-room'), score: await read('scorecard'), meta: await read('meta'), examples: await read('examples'), mints: await read('mints') };

const sections = await import('../public/js/sections.js');
const { findInStudy, searchStudy, liveModel } = await import('../public/js/token.js');
const { renderResult, shareSpecFor, bigNumber } = await import('../public/js/result.js');
const { LiveError } = await import('../public/js/live.js');

test('the top of the page fills from the study files', () => {
  sections.renderTop(study, {});
  assert.match(byId.get('headline').textContent, /^Trading peaks the day before CoinGecko lists a Solana token\.$/);
  assert.match(byId.get('sample').textContent, /about 20 hours or less/);
  assert.doesNotMatch(byId.get('sample').textContent, /under 0\.8|under 20 hours/);
  assert.match(byId.get('sample').textContent, /63 Solana tokens/);
  assert.match(byId.get('board').textContent, /Now serving/);
  assert.ok(byId.get('dist-chart').children.length > 0, 'chart drawn');
  assert.ok(byId.get('dist-tools').children.length >= 3);
});

test('long view, comparisons, listing effect, waiting room, scorecard all render', () => {
  sections.renderLong(study, {});
  assert.match(byId.get('long-intro').textContent, /seeded random sample of 1,200/);
  sections.renderWhat(study, {});
  assert.match(byId.get('what-intro').textContent, /first pools on launchpads were tracked sooner/);
  assert.match(byId.get('what-intro').textContent, /approximate/);
  assert.match(byId.get('what-body').textContent, /None showed a clear difference/);
  assert.equal((byId.get('what-body').textContent.match(/Dot: the median wait/g) || []).length, 1, 'one shared caption');
  sections.renderEffect(study, {});
  assert.match(byId.get('effect-intro').textContent, /Median across tokens/);
  assert.ok(byId.get('effect-body').children.length === 3, 'two charts and one shared caption');
  sections.renderWaiting(study, {}, () => {});
  assert.equal(byId.get('queue').children.length, 20);
  assert.match(byId.get('waiting-intro').textContent, /shows \d+ rows, not 163/);
  sections.renderScore(study, {});
  assert.match(byId.get('score-body').textContent, /tickets written on 14 Dec 2026/);
  assert.doesNotMatch(byId.get('score-body').textContent, /nothing to score yet/);
  sections.renderFooter(study);
  assert.match(byId.get('foot-meta').textContent, /CoinGecko API calls/);
});

test('a missing data file shows a plain message instead of throwing', () => {
  sections.renderLong({ ...study, long: null }, { long: 'HTTP 404' });
  assert.match(byId.get('long-intro').textContent, /could not be loaded/);
});

test('look-up models: cohort, waiting room, excluded, unknown', () => {
  const t = study.cohort.tokens[10];
  const m = findInStudy(t.mint, study);
  assert.equal(m.kind, 'cohort');
  assert.equal(m.listed, true);
  const out = renderResult(m, study);
  assert.match(out.textContent, new RegExp(t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(out.textContent, /Waited/);
  const q = study.waiting.queue[0];
  const wm = findInStudy(q.mint, study);
  assert.equal(wm.listed, false);
  const wout = renderResult(wm, study);
  assert.match(wout.textContent, /Founder check/);
  assert.match(wout.textContent, /Not listed on CoinGecko/);
  assert.match(wout.textContent, /not a score and not a prediction/);
  const ex = study.cohort.excluded.find((e) => e.atLeastWaitDays != null);
  assert.match(renderResult(findInStudy(ex.mint, study), study).textContent, /more pools than can be listed/i);
  assert.equal(findInStudy('nope', study), null);
  assert.ok(searchStudy(t.name.slice(0, 4), study).length >= 1);
});

test('share spec says what the token did', () => {
  const m = findInStudy(study.cohort.tokens[0].mint, study);
  const { spec, link } = shareSpecFor(m, study);
  assert.match(spec.title, /waited \d/);
  assert.match(link, /token=/);
  assert.deepEqual(bigNumber(86400 * 6.2), { n: '6.2', unit: 'days' });
  assert.deepEqual(bigNumber(86400 * 3.072), { n: '3.1', unit: 'days' });
  assert.deepEqual(bigNumber(3600 * 9), { n: '9', unit: 'hours' });
});

// ---- live path with a mocked proxy
const MINT = '7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump';
const pool = (i, created) => ({ attributes: { address: `P${i}`, name: 'X / SOL', pool_created_at: created, reserve_in_usd: String(1000 * (i + 1)), volume_usd: { h24: '5' } }, relationships: { dex: { data: { id: 'pump-fun' } }, quote_token: { data: { id: 'solana_So1' } }, base_token: { data: { id: `solana_${MINT}` } } } });
function mockFetch(handler) {
  globalThis.fetch = async (url) => {
    const u = new URL(url, 'http://x');
    const r = handler(u.searchParams.get('path'), Object.fromEntries(u.searchParams));
    return new Response(JSON.stringify(r.body), { status: r.status || 200 });
  };
}

test('live look-up of an unlisted token reads pools, candles and info', async () => {
  const nowH = Math.floor(Date.now() / 3600000) * 3600;
  mockFetch((path, q) => {
    if (path.endsWith('/info')) return { body: { data: { attributes: { websites: ['https://a.io'], description: 'd', image_url: 'https://i/x.png' } } } };
    if (path.includes('/pools') && path.includes('/tokens/')) return { body: { data: q.page === '1' ? [pool(0, '2026-12-01T00:00:00Z'), pool(1, '2026-12-05T00:00:00Z')] : [] } };
    if (path.includes('/ohlcv/hour')) return { body: { data: { attributes: { ohlcv_list: [[nowH - 3600, 1, 1, 1, 1, 100], [nowH - 7200, 1, 1, 1, 1, 50]] } } } };
    if (path.includes('/tokens/')) return { body: { data: { attributes: { name: 'Mock', symbol: 'MCK', coingecko_coin_id: null, total_reserve_in_usd: '12000', fdv_usd: '99999', volume_usd: { h24: '70000' } } } } };
    return { status: 404, body: { error: 'not_found' } };
  });
  const steps = [];
  const m = await liveModel(MINT, study, (s) => steps.push(s));
  assert.equal(m.listed, false);
  assert.equal(m.poolCount, 2);
  assert.equal(m.firstPoolAt, Date.parse('2026-12-01T00:00:00Z') / 1000);
  assert.equal(m.volume7d, 300); // two pools, 150 each
  assert.equal(m.info.website, true);
  assert.ok(steps.length >= 3);
  assert.match(renderResult(m, study).textContent, /Founder check/);
});

test('live look-up: no pools, unknown address and rate limit are plain results', async () => {
  mockFetch((path) => {
    if (path.endsWith('/info')) return { status: 404, body: { error: 'not_found' } };
    if (path.includes('/pools')) return { body: { data: [] } };
    return { body: { data: { attributes: { name: 'Empty', symbol: 'E', coingecko_coin_id: null, total_reserve_in_usd: '0', volume_usd: {} } } } };
  });
  const m = await liveModel(MINT, study);
  assert.equal(m.noPools, true);
  assert.match(renderResult(m, study).textContent, /no pools/);

  mockFetch(() => ({ status: 404, body: { error: 'not_found', message: 'x' } }));
  await assert.rejects(() => liveModel(MINT, study), (e) => e instanceof LiveError && e.kind === 'not_found');

  mockFetch(() => ({ status: 429, body: { error: 'rate_limited', message: 'Slow down for 30 seconds.' } }));
  await assert.rejects(() => liveModel(MINT, study), (e) => e instanceof LiveError && e.kind === 'rate_limited');

  globalThis.fetch = async () => { throw new TypeError('network down'); };
  await assert.rejects(() => liveModel(MINT, study), (e) => e instanceof LiveError && /connection|offline/i.test(e.message));
});

test('live look-up of a listed token outside the cohort uses the first chart point and is marked approximate', async () => {
  const first = 1700000000;
  mockFetch((path) => {
    if (path.endsWith('/info')) return { body: { data: { attributes: {} } } };
    if (path.includes('/pools') && path.includes('/tokens/')) return { body: { data: [pool(0, '2023-11-01T00:00:00Z')] } };
    if (path === '/coins/list/new') return { body: [] };
    if (path.includes('market_chart')) return { body: { prices: [[first * 1000, 1], [first * 1000 + 86400000, 2]] } };
    return { body: { data: { attributes: { name: 'Old', symbol: 'OLD', coingecko_coin_id: 'old-coin', total_reserve_in_usd: '1', volume_usd: {} } } } };
  });
  const m = await liveModel(MINT, study);
  assert.equal(m.listed, true);
  assert.equal(m.exact, false);
  assert.equal(m.listedAt, first);
  assert.equal(m.quarter, '2023 Q4');
  assert.match(renderResult(m, study).textContent, /approximate/);
});

// ---- the look-up form end to end, with a fake page
const { initLookup } = await import('../public/js/lookup.js');
const tick = () => new Promise((r) => setTimeout(r, 20));

test('look-up form: study token, unknown address, name with no match, offline', async () => {
  const lookup = initLookup(study);
  const input = byId.get('lookup-input'), form = byId.get('lookup-form'), result = byId.get('result');
  assert.ok(byId.get('examples').children.length >= 3, 'example chips from the study');

  input.value = study.cohort.tokens[5].mint;
  form.dispatch('submit');
  await tick();
  assert.match(result.textContent, /Waited/);
  assert.equal(result.getAttribute('aria-busy'), 'false');

  mockFetch(() => ({ status: 404, body: { error: 'not_found' } }));
  input.value = '11111111111111111111111111111111';
  form.dispatch('submit');
  await tick();
  assert.match(result.textContent, /no record/i);

  input.value = '';
  form.dispatch('submit');
  await tick();
  assert.match(result.textContent, /Type or paste/);

  globalThis.fetch = async () => { throw new TypeError('offline'); };
  input.value = 'zzzzqq';
  form.dispatch('submit');
  await tick();
  await tick();
  assert.match(result.textContent, /Nothing matched/);
  assert.match(result.textContent, /connection|offline/i);

  input.value = study.waiting.queue[2].mint;
  form.dispatch('submit');
  await tick();
  assert.match(result.textContent, /Founder check/);
  lookup.apply(null);
  assert.equal(result.children.length, 0);
});

test('chain words say plainly what the authorities allow', async () => {
  const { chainWords } = await import('../public/js/result.js');
  const a = chainWords({ mintAuthority: null, freezeAuthority: null, supply: '1000000000000000', decimals: 6, program: 'spl-token' });
  assert.match(a.mint, /^Revoked/);
  assert.match(a.freeze, /^None/);
  assert.equal(a.supply, '1 billion');
  const b = chainWords({ mintAuthority: 'AuthAuthAuthAuthAuthAuthAuthAuthAuthAuth1', freezeAuthority: 'AuthAuthAuthAuthAuthAuthAuthAuthAuthAuth1', supply: '5000', decimals: 0, program: 'spl-token-2022', extensions: ['transferFeeConfig'] });
  assert.match(b.mint, /^Still active.*create more supply/);
  assert.match(b.freeze, /^Active.*freeze/);
  assert.match(b.program, /transferFeeConfig/);
});
