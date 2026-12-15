// Client for the proxy at /api/cg. Every failure becomes a LiveError with a plain-words message.
export class LiveError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

const MESSAGES = {
  offline: 'You are offline, so a live look-up is not possible. Tokens in the study still work.',
  unreachable: 'The look-up service did not answer. Check your connection and try again.',
  not_found: 'CoinGecko has no record of that.',
  rate_limited: 'Too many look-ups in a short time. Wait a minute and try again.',
  busy: 'CoinGecko is limiting requests right now. Try again in a minute.',
  not_configured: 'A live look-up needs a CoinGecko key on the server, and this server has none. The study and the example tokens still work without one.',
  failed: 'The look-up failed. Try again in a moment.',
};

export async function api(path, params = {}) {
  const qs = new URLSearchParams({ path, ...params });
  let res;
  try {
    res = await fetch(`/api/cg?${qs}`, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
  } catch {
    throw new LiveError(navigator.onLine === false ? 'offline' : 'unreachable', MESSAGES[navigator.onLine === false ? 'offline' : 'unreachable']);
  }
  if (res.ok) {
    try { return await res.json(); } catch { throw new LiveError('failed', MESSAGES.failed); }
  }
  let body = null;
  try { body = await res.json(); } catch { /* not json */ }
  const code = body && body.error;
  if (res.status === 404 && (code === 'not_found' || !code)) throw new LiveError('not_found', MESSAGES.not_found);
  if (res.status === 404) throw new LiveError('unreachable', 'The look-up service is not available here. Tokens in the study still work.');
  if (res.status === 429) throw new LiveError('rate_limited', (body && body.message) || MESSAGES.rate_limited);
  if (res.status === 503) throw new LiveError('busy', MESSAGES.busy);
  if (code === 'not_configured') throw new LiveError('not_configured', MESSAGES.not_configured);
  if (res.status === 400) throw new LiveError('bad_request', 'That was not accepted. Check the spelling, or paste the token\'s Solana address.');
  throw new LiveError('failed', (body && body.message) || MESSAGES.failed);
}

const mintCache = new Map();

/** What the chain says about a mint, through /api/mint. Cached per page load. */
export function readMint(mint) {
  if (!mintCache.has(mint)) {
    const p = (async () => {
      let res;
      try { res = await fetch(`/api/mint?address=${encodeURIComponent(mint)}`, { signal: AbortSignal.timeout(15000) }); }
      catch { throw new LiveError('unreachable', 'Could not reach the look-up service for the chain data.'); }
      let body = null;
      try { body = await res.json(); } catch { /* not json */ }
      if (res.ok && body) return body;
      throw new LiveError((body && body.error) || 'failed', (body && body.message) || 'The chain read failed. Try again in a moment.');
    })();
    p.catch(() => mintCache.delete(mint));
    mintCache.set(mint, p);
  }
  return mintCache.get(mint);
}
