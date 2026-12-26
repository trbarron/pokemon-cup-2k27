// Regenerates docs/species-pool.md and data/scout.json (the public guess used for unseen moves).
import { writeFileSync } from 'node:fs';
import { gen3, TeamValidator } from '../src/dex.js';
import { POOL, SPECIES, FORMAT } from '../src/pool.js';
import { SETS } from '../src/sets.js';
import { TYPE_ITEMS } from '../src/calc.js';

const v = TeamValidator.get('gen3ou');
const learns = (x, m) => v.checkCanLearn(m, x, v.allSources(x), { name: x.name, species: x.name, level: 100, moves: [m.name] }) === null;
const usable = gen3.moves.all().filter(m => m.gen <= 3 && !m.isNonstandard && m.basePower >= 40 && !m.selfdestruct &&
  !m.flags.recharge && !m.flags.charge && !m.self?.volatileStatus && !['focuspunch', 'dreameater', 'hiddenpower', 'futuresight', 'spitup', 'fakeout', 'snore', 'uproar'].includes(m.id) && !m.multihit);
const scout = {};
for (const n of SPECIES) {
  const x = gen3.species.get(n);
  const score = m => m.basePower * (m.accuracy === true ? 1 : (m.accuracy / 100) ** 2) * (x.types.includes(m.type) ? 1.5 : 1) *
    (m.category === 'Physical' ? x.baseStats.atk : x.baseStats.spa) / 100 * (m.recoil ? 0.8 : 1) * (['overheat', 'superpower', 'psychoboost'].includes(m.id) ? 0.7 : 1);
  const picks = [];
  for (const m of usable.filter(m => learns(x, m)).sort((a, b) => score(b) - score(a))) {
    if (picks.length < 4 && !picks.some(p => p.type === m.type)) picks.push(m);
  }
  scout[n] = picks.map(m => m.id);
}
writeFileSync(new URL('../data/scout.json', import.meta.url), JSON.stringify(scout, null, 1) + '\n');

const label = { 1: 'Gen 1', 2: 'Gen 2', 3: 'Gen 3' };
const types = {};
SPECIES.forEach(n => gen3.species.get(n).types.forEach(t => types[t] = (types[t] || 0) + 1));
const evolvers = SPECIES.filter(n => gen3.species.get(n).evos.some(e => gen3.species.get(e).gen <= 3)).join(', ');
let md = `# Species pool

The pool has ${SPECIES.length} species: ${Object.entries(POOL).map(([g, l]) => `${l.length} from ${label[g]}`).join(', ')}. The tables use the Pokédex sequence.

- There are no legendary Pokémon.
- Venusaur, Charizard and Blastoise are the only starters: one Grass, one Fire and one Water.
- Venusaur and Charizard are in the two highest Showdown tiers for Gen 3 single battles. The other species are in lower tiers.
- These species can evolve in Gen 3: ${evolvers}.

The sets are defaults for the house bots and the starter squads. You select your own moves and items. If two defaults have the same item, one of them gets a different item.

\`npm run pool\` makes this file. To change the pool, edit \`src/pool.js\`. The [trial results](trials.md) show the balance.
`;
for (const g in POOL) {
  md += `\n## ${label[g]} (${POOL[g].length})\n\n| No. | Species | Type | Speed | House bot default |\n|---|---|---|---|---|\n`;
  for (const n of POOL[g]) { const x = gen3.species.get(n); md += `| ${x.num} | ${n} | ${x.types.join(' / ')} | ${x.baseStats.spe} | ${SETS[n].ability}; ${SETS[n].item}; ${SETS[n].moves.join(', ')} |\n`; }
}
md += `\n## Type counts\n\nA species with two types counts two times.\n\n${Object.entries(types).sort((a, b) => b[1] - a[1]).map(([t, c]) => `${t} ${c}`).join(' · ')}\n\n## Showdown rule\n\n\`\`\`text\n${FORMAT}\n\`\`\`\n`;
writeFileSync(new URL('../docs/species-pool.md', import.meta.url), md);

// Move and species facts for Python bots.
const learnset = Object.fromEntries(SPECIES.map(n => {
  const x = gen3.species.get(n);
  return [n, gen3.moves.all().filter(m => m.gen <= 3 && !m.isNonstandard && learns(x, m)).map(m => m.id)];
}));
const ids = [...new Set([...Object.values(learnset).flat(), 'struggle'])].sort();
const line = o => Object.entries(o).map(([k, val]) => `${JSON.stringify(k)}: ${JSON.stringify(val)}`).join(',\n');
const moves = Object.fromEntries(ids.map(id => { const m = gen3.moves.get(id); return [id, { name: m.name, type: m.type, category: m.category,
  power: id === 'return' || id === 'frustration' ? 102 : m.basePower, accuracy: m.accuracy === true ? 1 : m.accuracy / 100, priority: m.priority, pp: m.pp, description: m.shortDesc, ...(m.damage === 'level' && { fixed: true }), ...(m.selfdestruct && { self_destruct: true }) }]; }));
const species = Object.fromEntries(SPECIES.map(n => { const x = gen3.species.get(n); return [n, { types: x.types, base_stats: x.baseStats, abilities: Object.values(x.abilities), moves: learnset[n] }]; }));
const TYPES = gen3.types.all().filter(t => !t.isNonstandard && t.name !== '???' && t.name !== 'Fairy' && t.name !== 'Stellar').map(t => t.name);
const chart = Object.fromEntries(TYPES.map(a => [a, Object.fromEntries(TYPES.map(d => [d, gen3.getImmunity(a, [d]) ? 2 ** gen3.getEffectiveness(a, [d]) : 0]))]));
writeFileSync(new URL('../python/gamedata.json', import.meta.url), `{"type_chart": ${JSON.stringify(chart)},\n"type_items": ${JSON.stringify(TYPE_ITEMS)},\n"scout": ${JSON.stringify(scout)},\n"moves": {\n${line(moves)}\n},\n"species": {\n${line(species)}\n}}\n`);
