// npm run play -- <botA> <squadA> <botB> <squadB> [pairs]     a bot is a house bot or a .py file; a squad is a starter team or a squad file
// Each pair is two games on the same seed. Bots swap squads for the second game.
import { playMatch } from '../src/engine.js';
import { loadBot, loadSquad } from '../src/bots.js';

const [a, sa, b, sb, pairs = 10] = process.argv.slice(2);
const squads = [loadSquad(sa), loadSquad(sb)];
const bots = await Promise.all([a, b].map(x => loadBot(x, { output: 'inherit' })));
const stop = err => { console.error(err.message); process.exit(1); };
const wins = { own: 0, swapped: 0 };
for (let i = 0; i < pairs; i++) for (const flip of [0, 1]) {
  const r = await playMatch({ seed: `21,22,23,${i}`, teams: squads, bots: flip ? [bots[1], bots[0]] : bots }).catch(stop);
  wins[flip ? 'swapped' : 'own'] += r.winner < 0 ? 0.5 : +(r.winner === flip);
  for (const [k, s] of r.stats.entries()) if (s.errors || s.invalid) console.log(`${bots[flip ? 1 - k : k].name}: ${s.lastError ?? s.lastInvalid}`);
}
console.log(`${bots[0].name} v ${bots[1].name}: ${wins.own}/${pairs} with own squad, ${wins.swapped}/${pairs} after swapping`);
