import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { scoreRun, buildScorecard } from '../study/score.mjs';
import { describeRun } from '../public/js/lib/scoretext.js';

const DAY = 86400;
const snap = { runDate: '2026-12-14', asOf: 1000000, queue: [
  { mint: 'A', name: 'A', ticket: 1, liquidityUsd: 5000, volumeH24: 9000 },
  { mint: 'B', name: 'B', ticket: 2, liquidityUsd: 0, volumeH24: 4e6 },
  { mint: 'C', name: 'C', ticket: 3, liquidityUsd: 800, volumeH24: 1000 },
  { mint: 'D', name: 'D', ticket: 4, liquidityUsd: 800, volumeH24: 1000 },
  { mint: 'E', name: 'E', ticket: 5, liquidityUsd: 800, volumeH24: 1000 },
] };
const tokens = [{ address: 'A', coingecko_coin_id: 'a' }, { address: 'B', coingecko_coin_id: 'b' }, { address: 'C', coingecko_coin_id: 'c' }, { address: 'D', coingecko_coin_id: null }, { address: 'E', coingecko_coin_id: 'e' }];
const newList = [{ id: 'a', activated_at: snap.asOf + 3600 * 5 }, { id: 'b', activated_at: snap.asOf + DAY * 2 }, { id: 'c', activated_at: snap.asOf - 100 }, { id: 'zzz', activated_at: snap.asOf + 10 }];

test('scoring counts tickets listed after the list was written, and keeps the odd cases apart', () => {
  const r = scoreRun(snap, tokens, newList, snap.asOf + DAY + 60);
  assert.equal(r.queued, 5);
  assert.equal(r.listedSince, 2);
  assert.equal(r.listedWithinDay, 1);
  assert.equal(r.alreadyHadId, 1);
  assert.equal(r.idWithoutTime, 1);
  assert.equal(r.windowClosed, true);
  assert.equal(r.passRules, 4);
  assert.equal(r.listedSincePassingRules, 1);
  assert.equal(r.newListingsAnyChain, 3);
  assert.equal(r.medianDaysToListing, 1.11);
  assert.deepEqual(r.listed.map((l) => l.hoursAfter), [5, 48]);
});

test('a saved run is read, never changed', () => {
  const copy = JSON.stringify(snap);
  scoreRun(snap, tokens, newList, snap.asOf + 5);
  assert.equal(JSON.stringify(snap), copy);
});

test('before the 24 hours are over the text says so, with the time they end', () => {
  const r = scoreRun(snap, tokens.map((t) => ({ ...t, coingecko_coin_id: null })), newList, snap.asOf + 18 * 3600);
  const t = describeRun(r);
  assert.equal(r.windowClosed, false);
  assert.match(t.lead, /^0 of the 5 tickets written on .* have been listed so far\./);
  assert.match(t.lead, /18 hours after the list was written/);
  assert.match(t.hold, /too early to say how many are listed within a day/i);
  assert.match(t.hold, /The 24 hours end on .* UTC/);
  assert.match(t.scale, /3 listings since the list was written, on any chain, and none of them is a ticket/);
});

test('after the 24 hours the text gives the final count', () => {
  const r = scoreRun(snap, tokens, newList, snap.asOf + DAY + 60);
  const t = describeRun(r);
  assert.match(t.lead, /^1 of the 5 tickets written on .* were listed within 24 hours\. 2 have been listed since/);
  assert.equal(t.hold, null);
});

test('the saved scorecard is a scored run of the 14 Dec list, and the 14 Dec list was not rewritten', async () => {
  const sc = JSON.parse(await readFile(new URL('../public/data/scorecard.json', import.meta.url), 'utf8'));
  const day = JSON.parse(await readFile(new URL('../public/data/waiting-room/2026-12-14.json', import.meta.url), 'utf8'));
  const latest = JSON.parse(await readFile(new URL('../public/data/waiting-room.json', import.meta.url), 'utf8'));
  assert.equal(sc.runs.length, 1);
  assert.equal(sc.runs[0].runDate, '2026-12-14');
  assert.equal(sc.runs[0].queued, day.queue.length);
  assert.equal(sc.runs[0].asOf, day.asOf);
  assert.ok(sc.runs[0].checkedAt > day.asOf);
  assert.equal(sc.runs[0].windowClosesAt, day.asOf + DAY);
  assert.equal(latest.hash, day.hash);
  assert.equal(JSON.stringify(latest.queue), JSON.stringify(day.queue));
  assert.equal(sc.runsSaved, 1);
  assert.equal(buildScorecard([], { now: 1, saved: 1 }).scoredRuns, 0);
});
