import test from 'node:test';
import assert from 'node:assert/strict';
import { toCSV } from '../public/js/lib/csv.js';

test('csv quotes commas, quotes and newlines', () => {
  const out = toCSV(['a', 'b'], [{ a: 'x,y', b: 'say "hi"' }, { a: 'line\nbreak', b: 1 }]);
  assert.equal(out, 'a,b\r\n"x,y","say ""hi"""\r\n"line\nbreak",1\r\n');
});

test('csv neutralises spreadsheet formulas but keeps negative numbers', () => {
  const out = toCSV(['a', 'n'], [{ a: '=SUM(A1)', n: -5 }, { a: '@cmd', n: null }]);
  assert.match(out, /'=SUM\(A1\),-5/);
  assert.match(out, /'@cmd,\r\n/);
});

test('csv uses labels and getters', () => {
  const out = toCSV([{ key: 'x', label: 'Wait (days)', get: (r) => r.x * 2 }], [{ x: 2 }]);
  assert.equal(out, 'Wait (days)\r\n4\r\n');
});
