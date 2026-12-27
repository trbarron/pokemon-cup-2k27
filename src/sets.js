// One singles starter set per species. Trials draw from these; entrants may build their own.
import { gen3, Teams, TeamValidator } from './dex.js';
import { TYPE_ITEMS } from './calc.js';
import { FORMAT, SPECIES } from './pool.js';

const EVS = {
  atk: { hp: 4, atk: 252, spe: 252 }, spa: { hp: 4, spa: 252, spe: 252 },
  tankA: { hp: 252, atk: 252, spd: 4 }, tankS: { hp: 252, spa: 252, spd: 4 },
  bulk: { hp: 252, def: 128, spd: 128 }, mix: { atk: 128, spa: 128, spe: 252 },
};
const NATURE = { atk: 'Jolly', spa: 'Timid', tankA: 'Adamant', tankS: 'Modest', bulk: 'Bold', mix: 'Hasty' };
// species | preferred item | ability | spread | moves
const RAW = `
Arbok|Leftovers|Intimidate|tankA|Sludge Bomb, Earthquake, Rock Slide, Glare
Arcanine|Leftovers|Intimidate|mix|Fire Blast, Extreme Speed, Crunch, Toxic
Blastoise|Leftovers|Torrent|bulk|Surf, Ice Beam, Toxic, Rapid Spin
Charizard|Charcoal|Blaze|mix|Fire Blast, Earthquake, Dragon Claw, Aerial Ace
Clefable|Leftovers|Cute Charm|bulk|Calm Mind, Ice Beam, Thunderbolt, Soft-Boiled
Dewgong|Leftovers|Thick Fat|bulk|Surf, Ice Beam, Toxic, Protect
Electabuzz|Magnet|Static|spa|Thunderbolt, Ice Punch, Fire Punch, Cross Chop
Electrode|Magnet|Static|spa|Thunderbolt, Thunder Wave, Toxic, Explosion
Haunter|Lum Berry|Levitate|spa|Thunderbolt, Psychic, Will-O-Wisp, Explosion
Hitmonlee|Choice Band|Limber|atk|Brick Break, Earthquake, Rock Slide, Mach Punch
Hypno|Leftovers|Insomnia|bulk|Calm Mind, Psychic, Fire Punch, Thunder Wave
Kabutops|Leftovers|Battle Armor|atk|Swords Dance, Rock Slide, Brick Break, Surf
Kangaskhan|Choice Band|Early Bird|atk|Double-Edge, Return, Earthquake, Shadow Ball
Lapras|Leftovers|Water Absorb|tankS|Surf, Ice Beam, Thunderbolt, Toxic
Magmar|Charcoal|Flame Body|spa|Fire Blast, Flamethrower, Thunder Punch, Cross Chop
Mr. Mime|Twisted Spoon|Soundproof|spa|Calm Mind, Psychic, Thunderbolt, Fire Punch
Nidoking|Soft Sand|Poison Point|mix|Earthquake, Ice Beam, Thunderbolt, Fire Blast
Nidoqueen|Leftovers|Poison Point|tankA|Earthquake, Sludge Bomb, Ice Beam, Shadow Ball
Ninetales|Charcoal|Flash Fire|spa|Fire Blast, Flamethrower, Will-O-Wisp, Hypnosis
Omastar|Leftovers|Shell Armor|tankS|Surf, Ice Beam, Spikes, Toxic
Persian|Silk Scarf|Limber|atk|Return, Shadow Ball, Hypnosis, Fake Out
Pidgeot|Choice Band|Keen Eye|atk|Return, Aerial Ace, Double-Edge, Quick Attack
Pinsir|Leftovers|Hyper Cutter|atk|Swords Dance, Earthquake, Rock Slide, Return
Poliwrath|Leftovers|Water Absorb|tankA|Bulk Up, Brick Break, Surf, Hypnosis
Primeape|Choice Band|Vital Spirit|atk|Cross Chop, Earthquake, Rock Slide, Return
Raichu|Magnet|Static|spa|Thunderbolt, Thunder Wave, Toxic, Brick Break
Rapidash|Charcoal|Flash Fire|spa|Fire Blast, Solar Beam, Sunny Day, Toxic
Sandslash|Leftovers|Sand Veil|tankA|Swords Dance, Earthquake, Rock Slide, Rapid Spin
Scyther|Leftovers|Swarm|atk|Swords Dance, Aerial Ace, Silver Wind, Quick Attack
Venomoth|Leftovers|Shield Dust|spa|Sleep Powder, Psychic, Sludge Bomb, Signal Beam
Venusaur|Leftovers|Overgrow|tankA|Sleep Powder, Swords Dance, Sludge Bomb, Synthesis
Victreebel|Leftovers|Chlorophyll|tankA|Sleep Powder, Swords Dance, Sludge Bomb, Synthesis
Weezing|Leftovers|Levitate|bulk|Sludge Bomb, Fire Blast, Will-O-Wisp, Pain Split
Ampharos|Magnet|Static|tankS|Thunderbolt, Fire Punch, Thunder Wave, Toxic
Azumarill|Choice Band|Huge Power|tankA|Return, Double-Edge, Brick Break, Surf
Elekid|Magnet|Static|spa|Thunderbolt, Ice Punch, Cross Chop, Thunder Wave
Furret|Choice Band|Keen Eye|atk|Return, Double-Edge, Shadow Ball, Brick Break
Girafarig|Leftovers|Early Bird|spa|Calm Mind, Psychic, Thunderbolt, Thunder Wave
Gligar|Leftovers|Hyper Cutter|tankA|Swords Dance, Earthquake, Rock Slide, Aerial Ace
Granbull|Leftovers|Intimidate|tankA|Return, Earthquake, Shadow Ball, Thunder Wave
Hitmontop|Leftovers|Intimidate|tankA|Bulk Up, Brick Break, Rock Slide, Rapid Spin
Lanturn|Leftovers|Volt Absorb|tankS|Surf, Thunderbolt, Ice Beam, Toxic
Mantine|Leftovers|Water Absorb|bulk|Surf, Ice Beam, Toxic, Protect
Misdreavus|Leftovers|Levitate|spa|Calm Mind, Thunderbolt, Psychic, Toxic
Piloswine|Leftovers|Oblivious|tankA|Earthquake, Ice Beam, Rock Slide, Toxic
Politoed|Leftovers|Water Absorb|bulk|Surf, Ice Beam, Hypnosis, Toxic
Qwilfish|Leftovers|Poison Point|atk|Spikes, Sludge Bomb, Surf, Toxic
Quagsire|Leftovers|Water Absorb|tankA|Earthquake, Ice Beam, Toxic, Protect
Sneasel|Choice Band|Inner Focus|atk|Return, Double-Edge, Shadow Ball, Brick Break
Stantler|Silk Scarf|Intimidate|atk|Return, Earthquake, Shadow Ball, Hypnosis
Togetic|Leftovers|Serene Grace|bulk|Seismic Toss, Toxic, Thunder Wave, Soft-Boiled
Xatu|Twisted Spoon|Early Bird|spa|Calm Mind, Psychic, Giga Drain, Thunder Wave
Absol|Silk Scarf|Pressure|atk|Swords Dance, Return, Shadow Ball, Quick Attack
Aggron|Choice Band|Rock Head|tankA|Rock Slide, Double-Edge, Earthquake, Brick Break
Altaria|Leftovers|Natural Cure|atk|Dragon Dance, Return, Earthquake, Rest
Banette|Spell Tag|Insomnia|atk|Shadow Ball, Double-Edge, Will-O-Wisp, Knock Off
Camerupt|Leftovers|Magma Armor|tankA|Earthquake, Fire Blast, Rock Slide, Explosion
Meditite|Leftovers|Pure Power|atk|Brick Break, Shadow Ball, Return, Fake Out
Metang|Leftovers|Clear Body|tankA|Meteor Mash, Earthquake, Rock Slide, Explosion
Minun|Leftovers|Minus|spa|Thunderbolt, Toxic, Protect, Thunder Wave
Plusle|Leftovers|Plus|spa|Thunderbolt, Toxic, Protect, Wish
Sableye|Leftovers|Keen Eye|bulk|Seismic Toss, Knock Off, Toxic, Recover
Shiftry|Leftovers|Chlorophyll|atk|Swords Dance, Shadow Ball, Brick Break, Explosion
Vigoroth|Leftovers|Vital Spirit|tankA|Bulk Up, Return, Shadow Ball, Slack Off`;

const zero = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
export const SETS = Object.fromEntries(RAW.trim().split('\n').map(line => {
  const [species, item, ability, spread, moves] = line.split('|');
  return [species, {
    name: species, species, item, ability, nature: NATURE[spread], level: 100,
    evs: { ...zero, ...EVS[spread] }, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    moves: moves.split(', '),
  }];
}));

// Balanced starter squads; Control uses Clefable over Togetic so all four sit near 50%.
export const TEAMS = {
  Kanto: ['Arcanine', 'Pidgeot', 'Blastoise', 'Raichu', 'Pinsir', 'Nidoqueen'],
  Johto: ['Politoed', 'Stantler', 'Misdreavus', 'Gligar', 'Elekid', 'Lanturn'],
  Power: ['Arcanine', 'Lapras', 'Electabuzz', 'Scyther', 'Nidoking', 'Hypno'],
  Control: ['Clefable', 'Blastoise', 'Venomoth', 'Quagsire', 'Arcanine', 'Hypno'],
};
// Item clause: bulky Pokemon get first call on Leftovers, everyone else falls back to the next useful item.
const SPARE = ['Lum Berry', 'Sitrus Berry', 'Shell Bell', 'Scope Lens', 'Focus Band', "King's Rock"];
const BULK = { bulk: 0, tankS: 1, tankA: 1, mix: 2, spa: 2, atk: 2 };
const SPREAD = Object.fromEntries(RAW.trim().split('\n').map(l => [l.split('|')[0], l.split('|')[3]]));
function itemWishes({ species, item, moves }) {
  const types = gen3.species.get(species).types;
  const boosters = moves.map(m => gen3.moves.get(m)).filter(m => m.basePower && types.includes(m.type))
    .map(m => gen3.items.get(Object.keys(TYPE_ITEMS).find(k => TYPE_ITEMS[k] === m.type)).name);
  return [item, ...(moves.includes('Rest') ? ['Chesto Berry'] : []), ...boosters, ...SPARE];
}
/** Builds a starter squad from species names, with no item repeated. */
export function team(names) {
  const taken = new Set(), items = {};
  const order = [...names].sort((a, b) => (SETS[a].item === 'Leftovers') - (SETS[b].item === 'Leftovers') || BULK[SPREAD[a]] - BULK[SPREAD[b]] || (a < b ? -1 : 1));
  for (const n of order) taken.add(items[n] = itemWishes(SETS[n]).find(i => !taken.has(i)));
  return names.map(n => ({ ...structuredClone(SETS[n]), item: items[n] }));
}
/** Reads a squad in Showdown's text export format. */
export const parseSquad = text => Teams.import(text) ?? [];

const validator = TeamValidator.get(FORMAT);
/** Returns a list of problems, or null when the team is legal. Legal teams get Showdown's Gen 3 Hidden Power IVs. */
export function checkTeam(sets) {
  if (sets.length !== 6) return ['A team needs exactly 6 Pokemon.'];
  const copy = structuredClone(sets);
  const problems = validator.validateTeam(copy);
  if (problems) return problems;
  sets.forEach((s, i) => { s.ivs = copy[i].ivs; });
  return null;
}
export { SPECIES, gen3 };
