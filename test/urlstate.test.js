import test from 'node:test';
import assert from 'node:assert/strict';
import { parseState, buildState, isMint } from '../public/js/lib/urlstate.js';

test('state round trips through the address bar', () => {
  const s = buildState({ token: '7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump', section: 'waiting-room' });
  assert.equal(s, '?token=7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump#waiting-room');
  const [search, hash] = s.split('#');
  assert.deepEqual(parseState({ search, hash }), { token: '7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump', section: 'waiting-room' });
});

test('unknown sections and empty state are dropped', () => {
  assert.deepEqual(parseState({ search: '', hash: '#nope' }), { token: null, section: null });
  assert.equal(buildState({}), '');
  assert.equal(buildState({ section: 'bogus' }), '');
});

test('names with spaces survive', () => {
  const s = buildState({ token: 'Bitcoin Cat' });
  assert.equal(parseState({ search: s }).token, 'Bitcoin Cat');
});

test('isMint accepts base58 of the right length only', () => {
  assert.equal(isMint('7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump'), true);
  assert.equal(isMint('bitcoin cat'), false);
  assert.equal(isMint('0OIl'), false);
  assert.equal(isMint(''), false);
});
