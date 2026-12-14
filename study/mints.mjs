// What the chain says about the exact-cohort tokens: mint and freeze authority, read from a public Solana RPC.
//   node study/mints.mjs        (no CoinGecko key needed; about one RPC call per token)
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readMint } from '../api/mint.js';

export async function runMints(tokens, log = console.log) {
  const out = {};
  const failed = [];
  let n = 0;
  for (const t of tokens) {
    let done = false;
    for (let attempt = 0; attempt < 4 && !done; attempt++) {
      try {
        const m = await readMint(t.mint);
        out[t.mint] = { program: m.program, decimals: m.decimals, mintActive: !!m.mintAuthority, freezeActive: !!m.freezeAuthority, extensions: m.extensions };
        done = true;
      } catch (e) {
        if (e.kind === 'busy' || e.kind === 'timeout' || e.kind === 'unreachable') await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        else { failed.push({ mint: t.mint, reason: e.kind }); break; }
      }
    }
    if (!done && !failed.find((f) => f.mint === t.mint)) failed.push({ mint: t.mint, reason: 'busy' });
    if (++n % 20 === 0) log(`  mints ${n}/${tokens.length}`);
    await new Promise((r) => setTimeout(r, 250));
  }
  return { asOf: Math.floor(Date.now() / 1000), failed, tokens: out };
}

export function summarizeMints(all, mints) {
  const vals = mints.map((m) => all[m]).filter(Boolean);
  return {
    n: vals.length, mintRevoked: vals.filter((v) => !v.mintActive).length, mintActive: vals.filter((v) => v.mintActive).length,
    freezeNone: vals.filter((v) => !v.freezeActive).length, freezeActive: vals.filter((v) => v.freezeActive).length,
    token2022: vals.filter((v) => v.program === 'spl-token-2022').length,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = new URL('../public/data/', import.meta.url);
  const cohort = JSON.parse(await readFile(new URL('cohort.json', dir), 'utf8'));
  const waiting = JSON.parse(await readFile(new URL('waiting-room.json', dir), 'utf8'));
  const r = await runMints([...cohort.tokens, ...waiting.queue]);
  r.cohort = summarizeMints(r.tokens, cohort.tokens.map((t) => t.mint));
  r.waiting = summarizeMints(r.tokens, waiting.queue.map((t) => t.mint));
  await writeFile(new URL('mints.json', dir), JSON.stringify(r));
  console.log(JSON.stringify({ failed: r.failed, cohort: r.cohort, waiting: r.waiting }));
}
