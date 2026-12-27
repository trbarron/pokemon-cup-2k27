// npm run play -- <botA> <squadA> <botB> <squadB> [pairs] [--mock-models]     a bot is a house bot or a .py file; a squad is a starter team or a squad file
// Each pair is two games on the same seed. Bots swap squads for the second game.
import { playMatch } from '../src/engine.js';
import { loadBot, loadSquad } from '../src/bots.js';
import { ModelDesk, mockProvider } from '../src/models.js';

const rawArgs = process.argv.slice(2);
const useMockModels = rawArgs.includes('--mock-models');
const [a, sa, b, sb, pairsArg = '10'] = rawArgs.filter(x => x !== '--mock-models');
const stop = err => { console.error(err?.message ?? err); process.exit(1); };
if (!a || !sa || !b || !sb) stop(new Error('usage: npm run play -- <botA> <squadA> <botB> <squadB> [pairs] [--mock-models]'));
const pairs = Number(pairsArg);
if (!Number.isInteger(pairs) || pairs < 1) stop(new Error('pairs must be a whole number, 1 or more'));
let squads;
try { squads = [loadSquad(sa), loadSquad(sb)]; } catch (err) { stop(err); }
const bots = await Promise.all([a, b].map(x => loadBot(x, { output: 'inherit' }))).catch(stop);
const provider = useMockModels ? mockProvider() : null;
const wins = { own: 0, swapped: 0 };
for (let i = 0; i < pairs; i++) for (const flip of [0, 1]) {
  const models = provider ? [new ModelDesk({ provider }), new ModelDesk({ provider })] : [];
  const r = await playMatch({ seed: `21,22,23,${i}`, teams: squads, bots: flip ? [bots[1], bots[0]] : bots, models }).catch(stop);
  wins[flip ? 'swapped' : 'own'] += r.winner < 0 ? 0.5 : +(r.winner === flip);
  for (const [k, s] of r.stats.entries()) if (s.errors || s.invalid) console.log(`${bots[flip ? 1 - k : k].name}: ${s.lastError ?? s.lastInvalid}`);
}
console.log(`${bots[0].name} v ${bots[1].name}: ${wins.own}/${pairs} with own squad, ${wins.swapped}/${pairs} after swapping${useMockModels ? ' (mock models on)' : ''}`);
