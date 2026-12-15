// Loads the static study files. Each one fails on its own so the rest of the page still renders.
const FILES = {
  cohort: 'data/cohort.json',
  long: 'data/long-view.json',
  comps: 'data/comparisons.json',
  effect: 'data/effect.json',
  waiting: 'data/waiting-room.json',
  score: 'data/scorecard.json',
  meta: 'data/meta.json',
  mints: 'data/mints.json',
  examples: 'data/examples.json',
};

export async function loadStudy() {
  const study = {};
  const errors = {};
  await Promise.all(Object.entries(FILES).map(async ([key, url]) => {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      study[key] = await r.json();
    } catch (e) { study[key] = null; errors[key] = String(e.message || e); }
  }));
  return { study, errors };
}
