import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('vercel.json and the dev server send the same strict security headers', () => {
  const v = JSON.parse(read('vercel.json'));
  const all = v.headers.find((h) => h.source === '/(.*)').headers;
  const get = (k) => all.find((h) => h.key === k)?.value;
  const csp = get('Content-Security-Policy');
  for (const d of ["default-src 'self'", "script-src 'self'", "style-src 'self';", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) assert.ok(csp.includes(d), d);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp));
  assert.equal(get('X-Content-Type-Options'), 'nosniff');
  assert.equal(get('Referrer-Policy'), 'no-referrer');
  assert.ok(read('server.mjs').includes(`'Content-Security-Policy': "${csp}"`));
});

test('the pages have nothing that policy would block: no inline script, style or handlers', () => {
  for (const f of readdirSync(new URL('public/', root)).filter((x) => x.endsWith('.html'))) {
    const html = read(`public/${f}`);
    assert.ok(!/\sstyle\s*=/i.test(html), `${f}: style attribute`);
    assert.ok(!/<style[\s>]/i.test(html), `${f}: style element`);
    assert.ok(!/\son[a-z]+\s*=/i.test(html), `${f}: inline handler`);
    for (const m of html.matchAll(/<script\b[^>]*>/gi)) assert.match(m[0], /\ssrc=/, `${f}: inline script`);
    assert.ok(!/(src|href)\s*=\s*["']?(https?:)?\/\/(?!support\.coingecko\.com|www\.coingecko\.com)/i.test(html.replace(/<a\b[^>]*>/gi, '')), `${f}: external resource`);
  }
  for (const f of readdirSync(new URL('public/js/', root), { recursive: true }).filter((x) => x.endsWith('.js'))) {
    const js = read(`public/js/${f}`);
    assert.ok(!/setAttribute\(\s*['"]style['"]|\.innerHTML|insertAdjacentHTML|cssText/.test(js), `${f}: markup or style string`);
  }
});
