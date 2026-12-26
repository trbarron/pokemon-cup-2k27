// node scripts/set-trial.js <file of sets> <bot> <games> [shard/shards]
// Puts each set in random squads and compares it with the species' default set, on the same squads and seeds.
import { readFileSync } from 'node:fs';
import { playMatch } from '../src/engine.js';
import { loadBot } from '../src/bots.js';
import { PRNG, gen3 } from '../src/dex.js';
import { SPECIES } from '../src/pool.js';
import { SETS, checkTeam, parseSquad, team } from '../src/sets.js';

const [file, botName, count, shard = '0/1'] = process.argv.slice(2);
const [k, of] = shard.split('/').map(Number), games = Number(count), bot = await loadBot(botName);
const SPARE = ['Lum Berry', 'Sitrus Berry', 'Shell Bell', 'Scope Lens', 'Focus Band', "King's Rock", 'Leftovers'];
/** Five random partners, and nobody shares the tested set's item. */
function squadWith(set, partners) {
  const rest = team([set.species, ...partners]).slice(1), taken = new Set(rest.map(s => s.item));
  return [set, ...rest.map(s => s.item === set.item ? { ...s, item: SPARE.find(i => i !== set.item && !taken.has(i)) } : s)];
}
const sets = readFileSync(file, 'utf8').trim().split(/\n\s*\n/).map(t => parseSquad(t)[0]);
for (const [n, raw] of sets.entries()) {
  if (n % of !== k) continue;
  const species = gen3.species.get(raw.species || raw.name).name, set = { ...raw, species, name: species };
  const score = { set: 0, default: 0 }, picked = { set: 0, default: 0 };
  for (let i = 0; i < games; i++) {
    const rng = new PRNG(`12,${n},7,${i >> 1}`), pool = SPECIES.filter(s => s !== species);
    rng.shuffle(pool);
    const foe = team(pool.slice(5, 11)), side = i & 1;
    for (const [label, s] of [['set', set], ['default', SETS[species]]]) {
      const mine = squadWith(s, pool.slice(0, 5));
      if (i < 2) { const bad = checkTeam(mine); if (bad) throw new Error(`${species}: ${bad.join('; ')}`); }
      const r = await playMatch({ seed: `13,${n},7,${i}`, teams: side ? [foe, mine] : [mine, foe], bots: [bot, bot] });
      score[label] += r.winner < 0 ? 0.5 : +(r.winner === side);
      picked[label] += r.picked[side].includes(species);
    }
  }
  const pct = x => `${(100 * x / games).toFixed(1)}%`;
  console.log(`${species} (${set.item}; ${set.moves.join(', ')}): ${pct(score.set)}, picked ${pct(picked.set)} | default ${pct(score.default)}, picked ${pct(picked.default)} | ${games} games`);
}
