// What the look-up box was given: an address, a name, or something that cannot be searched.
import { isMint } from './urlstate.js';

// The same characters the proxy accepts in a name search.
const NAME_OK = /^[\p{L}\p{M}\p{N} ._$-]+$/u;
const ADDRESS_LIKE = /^[A-Za-z0-9]{30,50}$/;
export const MAX_NAME = 64;

/** Returns { kind, term, bad } where kind is empty, mint, name, short, long, address or chars. */
export function classifyInput(raw) {
  const term = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ');
  if (!term) return { kind: 'empty', term };
  if (isMint(term)) return { kind: 'mint', term };
  if (term.length > MAX_NAME) return { kind: 'long', term };
  if (ADDRESS_LIKE.test(term)) return { kind: 'address', term };
  if (!NAME_OK.test(term)) {
    const bad = [...new Set([...term].filter((ch) => !/^[\p{L}\p{M}\p{N} ._$-]$/u.test(ch)))].slice(0, 6).join(' ');
    return { kind: 'chars', term, bad };
  }
  if ([...term].length < 2) return { kind: 'short', term };
  return { kind: 'name', term };
}

const shown = (t) => { const s = [...t].slice(0, 40).join(''); return s.length < t.length ? `${s}...` : s; };

/** The sentence to show for an input that is not searched, in the page's voice. Null when it can be searched. */
export function inputMessage({ kind, term, bad }) {
  switch (kind) {
    case 'empty': return 'Type or paste a token address or a name first.';
    case 'short': return 'Use at least two letters to search by name.';
    case 'long': return 'That is too long for a name. Paste the token address, or type a shorter name.';
    case 'address': return 'That looks like a token address, but it is not a valid Solana address. Addresses are 32 to 44 letters and numbers, and never contain 0, O, I or l. Check it for a typo.';
    case 'chars': return `Could not search for "${shown(term)}". Names can hold letters, numbers, spaces and . _ $ - only, and ${bad} cannot be searched. Check the spelling, or paste the token's Solana address.`;
    default: return null;
  }
}
