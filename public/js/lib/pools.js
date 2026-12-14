// GeckoTerminal pool records, parsed the same way in the study and in the browser.
import { isoToSec } from './wait.js';

export function parsePool(p) {
  const a = p.attributes || {};
  const rel = p.relationships || {};
  return {
    address: a.address,
    name: a.name,
    createdAt: isoToSec(a.pool_created_at),
    reserveUsd: Number(a.reserve_in_usd) || 0,
    volumeH24: Number((a.volume_usd || {}).h24) || 0,
    dex: (rel.dex && rel.dex.data && rel.dex.data.id) || null,
    quote: ((rel.quote_token && rel.quote_token.data && rel.quote_token.data.id) || '').replace(/^solana_/, ''),
    base: ((rel.base_token && rel.base_token.data && rel.base_token.data.id) || '').replace(/^solana_/, ''),
  };
}
