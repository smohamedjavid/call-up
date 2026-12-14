// Set one token's numbers against the range seen in the exact cohort at listing.
import { quantile, rankAmong } from './stats.js';

/**
 * rows: [{key, label, value, cohort: number[], unit}]
 * Returns each row with the cohort quartiles, the share of cohort tokens below the value
 * and a band: below the middle half, inside it, or above it. No score, no total.
 */
export function readinessRows(rows) {
  return rows.map((r) => {
    const cohort = r.cohort.filter((x) => Number.isFinite(x));
    const q1 = quantile(cohort, 0.25), med = quantile(cohort, 0.5), q3 = quantile(cohort, 0.75);
    if (!Number.isFinite(r.value) || cohort.length < 5) return { ...r, n: cohort.length, q1, median: med, q3, share: null, band: 'unknown' };
    const rank = rankAmong(cohort, r.value);
    const band = r.value < q1 ? 'below' : r.value > q3 ? 'above' : 'inside';
    return { ...r, n: cohort.length, q1, median: med, q3, share: rank.share, band };
  });
}

/** The public information fields GeckoTerminal shows for a token. */
export function infoFields(info) {
  const a = (info && info.attributes) || info || {};
  const has = (v) => Array.isArray(v) ? v.filter(Boolean).length > 0 : typeof v === 'string' ? v.trim().length > 0 : !!v;
  const image = has(a.image_url) && !/missing/i.test(String(a.image_url));
  return {
    website: has(a.websites),
    socials: has(a.twitter_handle) || has(a.telegram_handle) || has(a.discord_url),
    description: has(a.description),
    image,
  };
}

export const infoCount = (f) => Object.values(f).filter(Boolean).length;
