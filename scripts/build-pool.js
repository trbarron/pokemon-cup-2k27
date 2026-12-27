// Regenerates docs/species-pool.md and data/scout.json (the public guess used for unseen moves).
import { writeFileSync } from 'node:fs';
import { Dex, gen3, TeamValidator } from '../src/dex.js';
import { SPECIES } from '../src/pool.js';
import { SETS } from '../src/sets.js';
import { TYPE_ITEMS } from '../src/calc.js';

const v = TeamValidator.get('gen3ou');
const learns = (x, m) => v.checkCanLearn(m, x, v.allSources(x), { name: x.name, species: x.name, level: 100, moves: [m.name] }) === null;
const usable = gen3.moves.all().filter(m => m.gen <= 3 && !m.isNonstandard && (m.basePower >= 40 || m.id === 'return') && !m.selfdestruct &&
  !m.flags.recharge && !m.flags.charge && !m.self?.volatileStatus && (m.accuracy === true || m.accuracy >= 70) &&
  !['focuspunch', 'dreameater', 'hiddenpower', 'futuresight', 'spitup', 'fakeout', 'snore', 'uproar', 'volttackle'].includes(m.id) && !m.multihit);
const scout = {};
for (const n of SPECIES) {
  const x = gen3.species.get(n);
  const abilities = Object.values(x.abilities);
  const atk = abilities.some(a => a === 'Huge Power' || a === 'Pure Power') ? x.baseStats.atk * 2 : x.baseStats.atk;
  const rockHead = abilities.includes('Rock Head');
  const score = m => {
    const bp = m.id === 'return' ? 102 : m.basePower;
    const stab = x.types.includes(m.type) ? 1.5 : m.type === 'Normal' ? 0.55 : 1;
    const stat = m.category === 'Physical' ? atk : x.baseStats.spa;
    const acc = m.accuracy === true ? 1 : (m.accuracy / 100) ** 2;
    const recoil = m.recoil && !rockHead ? 0.65 : 1;
    const drop = ['overheat', 'superpower', 'psychoboost'].includes(m.id) ? 0.7 : 1;
    return bp * acc * stab * (stat / 100) * recoil * drop;
  };
  const ranked = usable.filter(m => learns(x, m)).sort((a, b) => score(b) - score(a));
  const picks = [];
  for (const m of ranked) {
    if (picks.length < 4 && !picks.some(p => p.type === m.type)) picks.push(m);
  }
  const setAtk = SETS[n].moves.map(name => gen3.moves.get(name)).filter(m => m.exists && m.category !== 'Status' && !m.selfdestruct);
  for (const m of [...setAtk, ...ranked]) {
    if (picks.length >= 4) break;
    if (!picks.some(p => p.id === m.id)) picks.push(m);
  }
  scout[n] = picks.map(m => m.id);
}
writeFileSync(new URL('../data/scout.json', import.meta.url), JSON.stringify(scout, null, 1) + '\n');

const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const rows = SPECIES.map(n => `| ${n} | ${gen3.species.get(n).bst} | [Smogon](https://www.smogon.com/dex/rs/pokemon/${slug(n)}/) | ${SETS[n].moves.join(', ')} |`);
writeFileSync(new URL('../docs/species-pool.md', import.meta.url), `# Species pool\n\n| Species | Base stat total | Gen 3 entry | Default moves |\n|---|---|---|---|\n${rows.join('\n')}\n`);

// Move and species facts for Python bots.
const learnset = Object.fromEntries(SPECIES.map(n => {
  const x = gen3.species.get(n);
  return [n, [...new Set(gen3.moves.all().filter(m => m.gen <= 3 && !m.isNonstandard && learns(x, m)).map(m => m.id))]];
}));
const typed = gen3.moves.all().filter(m => /^Hidden Power ./.test(m.name)).map(m => Dex.toID(m.name)); // a bot sees the type of its own Hidden Power
const ids = [...new Set([...Object.values(learnset).flat(), ...typed, 'struggle'])].sort();
const line = o => Object.entries(o).map(([k, val]) => `${JSON.stringify(k)}: ${JSON.stringify(val)}`).join(',\n');
const moves = Object.fromEntries(ids.map(id => { const m = gen3.moves.get(id); const fixedDamage = m.damage === 'level' ? 100 : typeof m.damage === 'number' ? m.damage : 0; return [id, { name: m.name, type: m.type, category: m.category,
  power: id === 'return' || id === 'frustration' ? 102 : m.basePower, accuracy: m.accuracy === true ? 1 : m.accuracy / 100, priority: m.priority, pp: m.pp, description: m.shortDesc || 'The IVs of the user set the type and the power.', ...(fixedDamage && { fixed: true, fixed_damage: fixedDamage }), ...(m.selfdestruct && { self_destruct: true }),
  ...(id === 'bellydrum' ? { boosts: { atk: 12 } } : m.category === 'Status' && m.target === 'self' && m.boosts && { boosts: m.boosts }), ...(m.category === 'Status' && m.target !== 'self' && m.status && { status: m.status }), ...((m.heal || ['rest', 'wish', 'moonlight', 'morningsun', 'synthesis'].includes(id)) && m.category === 'Status' && { heals: true }) }]; }));
const species = Object.fromEntries(SPECIES.map(n => { const x = gen3.species.get(n); return [n, { types: x.types, base_stats: x.baseStats, weight_kg: x.weightkg, abilities: Object.values(x.abilities), moves: learnset[n] }]; }));
const TYPES = gen3.types.all().filter(t => !t.isNonstandard && t.name !== '???' && t.name !== 'Fairy' && t.name !== 'Stellar').map(t => t.name);
const chart = Object.fromEntries(TYPES.map(a => [a, Object.fromEntries(TYPES.map(d => [d, gen3.getImmunity(a, [d]) ? 2 ** gen3.getEffectiveness(a, [d]) : 0]))]));
writeFileSync(new URL('../python/gamedata.json', import.meta.url), `{"type_chart": ${JSON.stringify(chart)},\n"type_items": ${JSON.stringify(TYPE_ITEMS)},\n"scout": ${JSON.stringify(scout)},\n"moves": {\n${line(moves)}\n},\n"species": {\n${line(species)}\n}}\n`);
