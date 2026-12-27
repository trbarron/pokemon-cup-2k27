// Chooses the order of the show, and which games to show in full.
import { PRNG } from '../dex.js';

/** The number of games shown before nobody can catch the leader, and how often the lead changes hands. */
export function suspense(order, entries, points) {
  const score = Array(entries).fill(0), left = Array(entries).fill(0);
  for (const g of order) for (const e of g.sides) left[e]++;
  let decided = order.length, leader = null, changes = 0;
  order.forEach((g, i) => {
    g.sides.forEach((e, side) => { score[e] += points(g, side); left[e]--; });
    let best = 0;
    for (let e = 1; e < entries; e++) if (score[e] > score[best]) best = e;
    const alone = score.every((s, e) => e === best || s < score[best]);
    if (alone && best !== leader) { if (leader !== null) changes++; leader = best; }
    if (decided === order.length && score.every((s, e) => e === best || s + left[e] < score[best])) decided = i + 1;
  });
  return { decided, changes };
}

/**
 * Returns rounds of games. Each round has every pairing once, so the standings stay fair to read.
 * Only the order changes, never a result. The same cup always gives the same order.
 */
export function planShow(games, entries, records, { featured = 2 } = {}) {
  const rng = new PRNG('20,27,2,14');
  const points = (g, side) => { const r = records.get(g.id); return r.winner === null ? 0.5 : +(r.winner === side); };
  let rounds = Object.values(Object.groupBy(games, g => g.id.split('-')[2]));
  const rate = rs => { const s = suspense(rs.flat(), entries, points); return s.decided * 100 + s.changes; };
  let best = rate(rounds);
  for (let i = 0; i < 1500; i++) {
    const next = rounds.map(r => r.slice());
    if (rng.random(2)) { const a = rng.random(next.length), b = rng.random(next.length); [next[a], next[b]] = [next[b], next[a]]; }
    else { const r = next[rng.random(next.length)], a = rng.random(r.length), b = rng.random(r.length); [r[a], r[b]] = [r[b], r[a]]; }
    const score = rate(next);
    if (score >= best) { rounds = next; best = score; }
  }
  // Show the closest games between the strongest entries in full, and always the last game.
  const total = Array(entries).fill(0);
  for (const g of games) g.sides.forEach((e, side) => { total[e] += points(g, side); });
  const top = Math.max(...total);
  const appeal = g => { const r = records.get(g.id); return (total[g.sides[0]] + total[g.sides[1]]) / top - 0.5 * Math.abs(r.left[0] - r.left[1]) + Math.min(r.turns, 20) / 20; };
  const fought = g => (records.get(g.id).forfeit ?? null) === null; // a game lost by crashing has no battle
  const full = new Set(rounds.flatMap(r => r.filter(fought).toSorted((a, b) => appeal(b) - appeal(a)).slice(0, featured).map(g => g.id)));
  if (fought(rounds.at(-1).at(-1))) full.add(rounds.at(-1).at(-1).id);
  return rounds.map(r => r.map(g => ({ ...g, full: full.has(g.id) })));
}
