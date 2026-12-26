import { gen3 } from '../src/dex.js';
import { damage, accuracy, effectiveness, speedOf } from '../src/calc.js';
import scout from '../data/scout.json' with { type: 'json' };

const knownMoves = mon => mon.moves[0]?.id ? mon.moves.map(m => m.id) : [...new Set([...mon.moves, ...scout[mon.species]])].slice(0, 4);
const HEAL = new Set(['softboiled', 'recover', 'slackoff', 'synthesis', 'moonlight', 'morningsun', 'milkdrink']);
const SLEEP = new Set(['hypnosis', 'sleeppowder', 'sing', 'lovelykiss', 'spore']);
const hp = mon => Math.max(0.01, mon.hpPct / 100);

/** Expected share of the target's full HP from the attacker's best move. */
export const bestHit = (a, b, view) => Math.max(0, ...knownMoves(a).map(m => damage(a, b, m, view) * accuracy(m, view)));

/** Returns a function that scores one legal choice. Higher is better. */
export function makeScorer(view) {
  const me = view.mine.find(p => p.active), foe = view.foe.find(p => p.active);
  const threat = mon => foe ? bestHit(foe, mon, view) : 0;
  const attack = mon => foe ? Math.min(hp(foe), bestHit(mon, foe, view)) : 0;
  const faster = mon => !foe || speedOf(mon, view) > speedOf(foe, view);
  const asleep = view.foe.some(p => p.status === 'slp' && !p.fainted);
  const danger = me ? threat(me) / hp(me) : 0;
  const statusOk = foe && !foe.status && !foe.effects.includes('substitute');

  return function score(o) {
    if (o.type === 'switch') {
      const inn = view.mine.find(p => p.species === o.species);
      const risk = threat(inn) / hp(inn);
      if (view.phase === 'switch' || !me) {
        const kills = foe && attack(inn) >= hp(foe) && faster(inn);
        return 60 * attack(inn) - 40 * Math.min(1.5, risk) + (kills ? 40 : 0) + 10 * hp(inn);
      }
      const boosts = Object.values(me.boosts).reduce((a, b) => a + b, 0);
      return 35 * (Math.min(1.2, danger) - Math.min(1.2, risk)) + 45 * (attack(inn) - attack(me)) - 24 - 8 * boosts - 5 * view.spikes.mine;
    }
    if (!foe) return 0;
    const m = gen3.moves.get(o.move), acc = accuracy(o.move, view);
    if (m.category !== 'Status') {
      let d = damage(me, foe, o.move, view) * acc;
      if (m.flags.charge && !(m.id === 'solarbeam' && view.weather === 'sunnyday')) d *= 0.4;
      if (m.id === 'fakeout' && !me.fresh) return -30;
      const kill = d >= hp(foe) * 0.98;
      let s = 100 * Math.min(d, hp(foe)) + (kill ? 35 : 12 * d / hp(foe));
      if (kill && (m.priority > 0 || faster(me))) s += 25 * Math.min(1, danger);
      if (!faster(me) && danger >= 1) s *= m.priority > 0 ? 1.3 : 0.6; // likely to faint before moving
      if (m.id === 'fakeout') s += 10;
      if (m.selfdestruct) s -= 70 * hp(me) + 15;
      if (m.recoil && me.ability !== 'rockhead') s -= 25 * d;
      if (m.id === 'rapidspin') s += 8 * view.spikes.mine;
      if (m.id === 'knockoff' && foe.item !== '') s += 6;
      return s;
    }
    const setup = (stat, ok = danger < 0.5) => (ok ? 26 : -5) - 9 * (me.boosts[stat] ?? 0);
    if (SLEEP.has(m.id)) return statusOk && !asleep && !['insomnia', 'vitalspirit'].includes(foe.ability) ? 50 * acc : -20;
    if (HEAL.has(m.id)) return 100 * Math.min(0.5, 1 - hp(me)) * (threat(me) < 0.45 ? 0.9 : 0.35) - 6;
    switch (m.id) {
      case 'toxic': return statusOk && !foe.types.some(t => t === 'Poison' || t === 'Steel') && foe.ability !== 'immunity' ? 30 * acc * (hp(foe) > 0.4 ? 1 : 0.4) : -20;
      case 'thunderwave': case 'glare': return statusOk && effectiveness(m.type, foe) && foe.ability !== 'limber' ? (faster(me) ? 12 : 26) * acc : -20;
      case 'willowisp': return statusOk && !foe.types.includes('Fire') ? (gen3.species.get(foe.species).baseStats.atk > 85 ? 26 : 12) * acc : -20;
      case 'protect': return me.protectedLast ? -25 : (foe.status === 'tox' || foe.status === 'brn' ? 18 : -6) + (me.item === 'leftovers' && hp(me) < 0.9 ? 3 : 0) - (me.status === 'tox' ? 15 : 0);
      case 'rest': return 55 * (1 - hp(me)) + (me.status ? 12 : 0) - 22;
      case 'wish': return 26 * (1 - hp(me)) + 2;
      case 'calmmind': return setup('spa');
      case 'swordsdance': case 'dragondance': case 'bulkup': return setup('atk');
      case 'bellydrum': return (me.boosts.atk ?? 0) < 3 && hp(me) > 0.55 && threat(me) < hp(me) - 0.5 ? 60 : -20; // costs half of max HP
      case 'spikes': return view.spikes.foe >= 3 || view.foe.filter(p => !p.fainted && !p.active && p.brought !== false).length === 0 ? -20 : 20 - 7 * view.spikes.foe - (danger > 1 ? 10 : 0);
      case 'sunnyday': return view.weather === 'sunnyday' ? -20 : knownMoves(me).includes('solarbeam') ? 12 : 4;
      default: return 2;
    }
  };
}

/** Picks four: cover every opposing species, prefer good all-rounders, then lead with the safest. */
export function scoreTeams(view) {
  const v = { ...view, weather: null };
  const match = Object.fromEntries(view.mine.map(p => [p.species, view.foe.map(f =>
    Math.min(1, bestHit(p, f, v)) - Math.min(1, bestHit(f, p, v)) + (speedOf(p, v) > speedOf(f, v) ? 0.12 : 0))]));
  const avg = Object.fromEntries(Object.entries(match).map(([k, xs]) => [k, xs.reduce((a, b) => a + b, 0) / xs.length]));
  return view.legal.map(o => view.foe.reduce((s, _, i) => s + Math.max(...o.species.map(n => match[n][i])), 0) / view.foe.length
    + 0.5 * o.species.reduce((s, n) => s + avg[n], 0) / o.species.length + 0.3 * avg[o.species[0]]);
}
export const argmax = (xs, rng) => {
  let best = [], top = -Infinity;
  xs.forEach((x, i) => { if (x > top + 1e-9) { top = x; best = [i]; } else if (Math.abs(x - top) <= 1e-9) best.push(i); });
  return best.length > 1 ? best[rng.random(best.length)] : best[0];
};
export default {
  name: 'Heuristic Hank',
  decide: (view, { rng }) => argmax(view.phase === 'teampreview' ? scoreTeams(view) : view.legal.map(makeScorer(view)), rng),
};
