// A judge who clones the repo has no key: the example chips must still show a result, and a live look-up
// says plainly that it needs a server key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installFakeDom } from './fakedom.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const { byId } = installFakeDom(html);
const read = async (n) => JSON.parse(await readFile(new URL(`../public/data/${n}.json`, import.meta.url), 'utf8'));
const study = { cohort: await read('cohort'), long: await read('long-view'), waiting: await read('waiting-room'), examples: await read('examples'), mints: await read('mints'), score: await read('scorecard') };
const { initLookup, exampleChips } = await import('../public/js/lookup.js');
const { findInStudy } = await import('../public/js/token.js');
const tick = () => new Promise((r) => setTimeout(r, 25));

test('the examples file is dated and holds a well-known listed token that is not capped', () => {
  assert.ok(study.examples.savedAt > 1.79e9);
  const [mint] = study.examples.chips;
  const m = study.examples.models[mint];
  assert.equal(m.name, 'Drift');
  assert.equal(m.listed, true);
  assert.equal(m.poolsCapped, false);
  assert.ok(m.waitSeconds > 0 && !m.negative);
  assert.ok(m.poolCount < 200);
});

test('every example chip is answered from saved data, with the network down', async () => {
  const chips = exampleChips(study);
  assert.equal(chips.length, 3);
  assert.equal(chips[0].name, 'Drift');
  for (const c of chips) assert.ok(findInStudy(c.mint, study), `${c.name} has a saved answer`);
  // the page's own data calls fail; only the public chain read (no CoinGecko key involved) answers
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('/api/mint')) return new Response(JSON.stringify({ mintAuthority: null, freezeAuthority: null, decimals: 6, supply: '1000000000', program: 'spl-token', extensions: [] }), { status: 200 });
    throw new TypeError('network down');
  };
  initLookup(study);
  const result = byId.get('result');
  const buttons = byId.get('examples').children.filter((k) => k.tagName === 'button');
  assert.equal(buttons.length, 3);
  const texts = [];
  for (const b of buttons) {
    b.click();
    await tick();
    texts.push(result.textContent);
  }
  assert.match(texts[0], /Saved look-up from \d+ \w+ 2026/);
  assert.match(texts[0], /Waited1\.2 days|Waited 1\.2 days/);
  assert.match(texts[1], /Waited/);
  assert.match(texts[2], /Founder check/);
  for (const t of texts) assert.doesNotMatch(t, /could not|went wrong|offline|not available/i);
});

test('a live look-up with no server key says plainly that it needs one', async () => {
  const lookup = initLookup(study);
  void lookup;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'not_configured', message: 'This server has no CoinGecko key set.' }), { status: 500 });
  byId.get('lookup-input').value = 'So11111111111111111111111111111111111111112';
  byId.get('lookup-form').dispatch('submit');
  await tick(); await tick();
  const result = byId.get('result');
  assert.match(result.textContent, /needs a CoinGecko key on the server, and this server has none/);
  assert.match(result.textContent, /The study and the example tokens still work/);
  const box = result.find((n) => n.attrs && /\bmsg\b/.test(n.attrs.class || ''))[0];
  assert.doesNotMatch(box.attrs.class, /warn/, 'a missing key is not styled as an error');
});

test('a name with odd characters gets the page voice, and nothing is sent', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('{}', { status: 400 }); };
  byId.get('lookup-input').value = 'asdf!!??<script>';
  byId.get('lookup-form').dispatch('submit');
  await tick();
  const t = byId.get('result').textContent;
  assert.match(t, /Could not search for "asdf!!\?\?<script>"/);
  assert.doesNotMatch(t, /parameter|not allowed|not valid here/);
  assert.equal(calls, 0);
});
