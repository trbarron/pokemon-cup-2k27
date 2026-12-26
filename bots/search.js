import { makeScorer, scoreTeams, argmax } from './heuristic.js';

const ranked = (view, n) => {
  const score = makeScorer(view);
  return view.legal.map((o, i) => ({ i, choice: o.choice, h: score(o) })).sort((a, b) => b.h - a.h).slice(0, n);
};
const policy = view => {
  const score = makeScorer(view);
  let best = 0, high = -Infinity;
  view.legal.forEach((o, i) => { const h = score(o); if (h > high) { high = h; best = i; } });
  return best;
};
const COST = { slp: 0.25, tox: 0.2, par: 0.15, brn: 0.15, psn: 0.1, frz: 0.3 };
const value = mon => mon.fainted ? 0 : 0.5 + mon.hpPct / 100 - (COST[mon.status] ?? 0) + 0.06 * Object.values(mon.boosts).reduce((a, b) => a + b, 0);
const total = team => team.reduce((s, p) => s + value(p), 0) - (team.every(p => p.fainted) ? 3 : 0);

/** Tests the three most promising options against the foe's likely replies in several guessed worlds. */
export function makeSearch({ name = 'Search Sage', worlds = 6, replies = 2, extraTurns = 1, prior = 0.015, top = 3 } = {}) {
  return {
    name,
    decide(view, { rng, sandbox }) {
      if (view.phase === 'teampreview') return argmax(scoreTeams(view), rng);
      const options = ranked(view, top);
      if (view.phase !== 'move') return options[0].i;
      const sums = options.map(() => 0), weights = options.map(() => 0);
      for (let w = 0; w < worlds; w++) {
        const box = sandbox(), seed = box.newSeed();
        ranked(box.foeView, replies).forEach((f, k) => {
          const weight = [0.5, 0.3, 0.2][k] ?? 0.1;
          options.forEach((o, j) => {
            const after = box.step(o.choice, f.choice, seed, policy, extraTurns);
            if (after) { sums[j] += weight * (total(after.mine) - total(after.foe)); weights[j] += weight; }
          });
        });
      }
      return options[argmax(options.map((o, j) => weights[j] ? sums[j] / weights[j] + prior * o.h : -Infinity), rng)].i;
    },
  };
}
export default makeSearch();
