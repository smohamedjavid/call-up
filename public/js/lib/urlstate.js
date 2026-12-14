// The address bar is the state: ?token=<mint or name>#<section>.

export const SECTIONS = ['top', 'lookup', 'long-view', 'what-goes-with', 'listing-effect', 'waiting-room', 'scorecard'];

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isMint = (s) => MINT.test(String(s || '').trim());

/** Read state from a location-like object ({search, hash}). Unknown parts are dropped. */
export function parseState({ search = '', hash = '' } = {}) {
  const q = new URLSearchParams(search);
  const token = (q.get('token') || '').trim().slice(0, 80);
  const section = decodeURIComponent(String(hash).replace(/^#/, ''));
  return { token: token || null, section: SECTIONS.includes(section) ? section : null };
}

export function buildState({ token = null, section = null } = {}) {
  const q = new URLSearchParams();
  if (token) q.set('token', token);
  const s = q.toString();
  return `${s ? `?${s}` : ''}${section && SECTIONS.includes(section) ? `#${section}` : ''}`;
}
