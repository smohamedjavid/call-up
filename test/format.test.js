import test from 'node:test';
import assert from 'node:assert/strict';
import { usd, duration, days, percent, date, dateTime, shortAddress, ticketNumber, count } from '../public/js/lib/format.js';

test('usd is compact and handles small and missing values', () => {
  assert.equal(usd(950), '$950');
  assert.equal(usd(4200), '$4.2k');
  assert.equal(usd(12400), '$12k');
  assert.equal(usd(1300000), '$1.3m');
  assert.equal(usd(0.5), '$0.50');
  assert.equal(usd(null), 'unknown');
});

test('duration reads in whole days and hours', () => {
  assert.equal(duration(30 * 60), 'under an hour');
  assert.equal(duration(3600), '1 hour');
  assert.equal(duration(9 * 3600), '9 hours');
  assert.equal(duration(86400 * 6 + 4 * 3600), '6 days 4 hours');
  assert.equal(duration(86400 * 2), '2 days');
  assert.equal(duration(86400 * 40 + 3600), '40 days');
  assert.match(duration(-86400 * 2), /before the first pool/);
  assert.equal(duration(NaN), 'unknown');
});

test('days and percent', () => {
  assert.equal(days(1), '1 day');
  assert.equal(days(3.07), '3.1 days');
  assert.equal(days(41.6), '42 days');
  assert.equal(percent(0.456), '46%');
});

test('dates are UTC', () => {
  assert.equal(date(1797277264), '14 Dec 2026');
  assert.match(dateTime(1797277264), /UTC$/);
});

test('short address, ticket number and counts', () => {
  assert.equal(shortAddress('7hmVkPXmVagxoptAEpx4jBzZVHwGLdFj6c1y42qxpump'), '7hmV...pump');
  assert.equal(shortAddress('abc'), 'abc');
  assert.equal(ticketNumber(7), '007');
  assert.equal(count(1234567), '1,234,567');
});

import { dexName } from '../public/js/lib/format.js';
test('exchange names are readable', () => {
  assert.equal(dexName('pump-fun'), 'pump.fun');
  assert.equal(dexName('some-new-dex'), 'some new dex');
  assert.equal(dexName(null), 'unknown exchange');
});
