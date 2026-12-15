import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyInput, inputMessage } from '../public/js/lib/lookupinput.js';

test('odd characters get a helpful message in the page voice, not the proxy wording', () => {
  const c = classifyInput('asdf!!??<script>');
  assert.equal(c.kind, 'chars');
  const m = inputMessage(c);
  assert.match(m, /^Could not search for "asdf!!\?\?<script>"\./);
  assert.match(m, /Check the spelling, or paste the token's Solana address\.$/);
  assert.doesNotMatch(m, /parameter|not allowed|not valid here/i);
  assert.match(m, /! \? < >/);
});

test('names, addresses, empty, short, long and address-like typos are told apart', () => {
  assert.equal(classifyInput('  Bitcoin   Cat ').term, 'Bitcoin Cat');
  assert.equal(classifyInput('Bitcoin Cat').kind, 'name');
  assert.equal(classifyInput('weights.sol').kind, 'name');
  assert.equal(classifyInput('$WIF').kind, 'name');
  assert.equal(classifyInput('หมูชาซู').kind, 'name');
  assert.equal(classifyInput('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263').kind, 'mint');
  assert.equal(classifyInput('').kind, 'empty');
  assert.equal(classifyInput('a').kind, 'short');
  assert.equal(classifyInput('x'.repeat(70)).kind, 'long');
  assert.equal(classifyInput('0OIl' + 'a'.repeat(36)).kind, 'address');
  assert.match(inputMessage(classifyInput('0OIl' + 'a'.repeat(36))), /not a valid Solana address/);
  assert.equal(inputMessage(classifyInput('Bitcoin Cat')), null);
  assert.equal(inputMessage(classifyInput('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')), null);
});

test('a long run of odd characters is shortened in the message', () => {
  const m = inputMessage(classifyInput('!'.repeat(60)));
  assert.ok(m.length < 330);
  assert.match(m, /\.\.\."/);
});
