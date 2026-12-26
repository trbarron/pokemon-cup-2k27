// node scripts/squad-search.js <bot> <steps> <seed> [target]
// Improves a random squad one swap at a time against random squads, then tests it against new ones.
// With a target, six species names with commas between them, it looks for a squad that beats that one.
import { playMatch } from '../src/engine.js';
import { loadBot } from '../src/bots.js';
import { PRNG } from '../src/dex.js';
import { SPECIES } from '../src/pool.js';
import { team } from '../src/sets.js';

const [botName, steps, seed, target] = process.argv.slice(2);
const bot = await loadBot(botName), rng = new PRNG(`${seed},31,32,33`);
const draw = r => { const a = SPECIES.slice(); r.shuffle(a); return a.slice(0, 6); };
async function rate(names, field, games) {
  const r = new PRNG(`${field},41,42,43`), mine = team(names);
  let wins = 0;
  for (let i = 0; i < games; i++) {
    const side = i & 1, foe = team(target ? target.split(/, */) : draw(r));
    const g = await playMatch({ seed: `${field},51,52,${i}`, teams: side ? [foe, mine] : [mine, foe], bots: [bot, bot] });
    wins += g.winner < 0 ? 0.5 : +(g.winner === side);
  }
  return wins / games;
}
async function rateRandom(names) {
  const r = new PRNG('61,62,63,64'), mine = team(names);
  let wins = 0;
  for (let i = 0; i < 400; i++) { const side = i & 1, foe = team(draw(r)); const g = await playMatch({ seed: `71,72,73,${i}`, teams: side ? [foe, mine] : [mine, foe], bots: [bot, bot] }); wins += g.winner < 0 ? 0.5 : +(g.winner === side); }
  return wins / 400;
}
let best = draw(rng), score = await rate(best, seed, 100);
for (let i = 0; i < Number(steps); i++) {
  const next = best.slice(), others = SPECIES.filter(s => !best.includes(s));
  next[rng.random(6)] = others[rng.random(others.length)];
  const s = await rate(next, seed, 100);
  if (s > score) { best = next; score = s; }
}
const fresh = await rate(best, `${900 + Number(seed)}`, 600);
console.log(`${best.join(', ')}: ${(100 * score).toFixed(0)}% in the search, ${(100 * fresh).toFixed(1)}% ${target ? `in 600 new games against ${target}` : 'against 600 new squads'}`);
if (target) console.log(`  This counter wins ${(100 * await rateRandom(best)).toFixed(1)}% against 400 random squads`);
