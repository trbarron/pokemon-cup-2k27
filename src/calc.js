// A small Gen 3 damage estimator that works from a view. Unknown foe stats use a neutral spread.
import { gen3 } from './dex.js';
const PHYS = new Set(['Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel']);
const cache = new Map();
export function statsOf(mon) {
  if (mon.stats) return mon.stats;
  let s = cache.get(mon.species);
  if (!s) {
    const b = gen3.species.get(mon.species).baseStats;
    const f = x => Math.floor((2 * x + 31 + 21)) + 5;
    s = { hp: 2 * b.hp + 31 + 21 + 110, atk: f(b.atk), def: f(b.def), spa: f(b.spa), spd: f(b.spd), spe: f(b.spe) };
    cache.set(mon.species, s);
  }
  return s;
}
export const maxHp = mon => mon.maxhp ?? statsOf(mon).hp;
const boost = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
export const speedOf = (mon, view) => statsOf(mon).spe * boost(mon.boosts.spe ?? 0) * (mon.status === 'par' ? 0.25 : 1) *
  ((mon.ability === 'swiftswim' && view.weather === 'raindance') || (mon.ability === 'chlorophyll' && view.weather === 'sunnyday') ? 2 : 1);
/** The lowest and highest Speed that an opposing Pokemon can have, for any EVs, IVs and nature. */
export function speedRange(mon, view) {
  const base = gen3.species.get(mon.species).baseStats.spe, factor = speedOf(mon, view) / statsOf(mon).spe;
  return [Math.floor((2 * base + 5) * 0.9) * factor, Math.floor((2 * base + 99) * 1.1) * factor];
}
export const TYPE_ITEMS = {
  silkscarf: 'Normal', charcoal: 'Fire', mysticwater: 'Water', magnet: 'Electric', miracleseed: 'Grass', nevermeltice: 'Ice',
  blackbelt: 'Fighting', poisonbarb: 'Poison', softsand: 'Ground', sharpbeak: 'Flying', twistedspoon: 'Psychic', silverpowder: 'Bug',
  hardstone: 'Rock', spelltag: 'Ghost', dragonfang: 'Dragon', blackglasses: 'Dark', metalcoat: 'Steel',
};

export function effectiveness(type, target) {
  const a = target.ability;
  if ((type === 'Ground' && a === 'levitate') || (type === 'Water' && a === 'waterabsorb') ||
    (type === 'Electric' && a === 'voltabsorb') || (type === 'Fire' && a === 'flashfire')) return 0;
  if (!gen3.getImmunity(type, target.types)) return 0;
  return 2 ** gen3.getEffectiveness(type, target.types);
}

/** Average damage as a fraction of the target's full HP, ignoring accuracy and critical hits. */
export function damage(attacker, target, moveId, view) {
  const m = gen3.moves.get(moveId);
  if (m.damage === 'level') return effectiveness(m.type, target) ? 100 / maxHp(target) : 0;
  let power = m.basePower;
  if (m.id === 'return' || m.id === 'frustration') power = 102;
  if (!power) return 0;
  const eff = effectiveness(m.type, target);
  if (!eff) return 0;
  const phys = PHYS.has(m.type), A = statsOf(attacker), D = statsOf(target);
  let atk = A[phys ? 'atk' : 'spa'] * boost(attacker.boosts[phys ? 'atk' : 'spa'] ?? 0);
  let def = D[phys ? 'def' : 'spd'] * boost(target.boosts[phys ? 'def' : 'spd'] ?? 0);
  if (m.selfdestruct) def /= 2;
  if (phys && ['hugepower', 'purepower'].includes(attacker.ability)) atk *= 2;
  if (phys && attacker.item === 'choiceband') atk *= 1.5;
  if (TYPE_ITEMS[attacker.item] === m.type) atk *= 1.1;
  if (target.ability === 'thickfat' && (m.type === 'Fire' || m.type === 'Ice')) atk /= 2;
  let d = 42 * power * atk / def / 50;
  if (phys && attacker.status === 'brn') d /= 2;
  if (view.weather === 'raindance') d *= m.type === 'Water' ? 1.5 : m.type === 'Fire' ? 0.5 : 1;
  if (view.weather === 'sunnyday') d *= m.type === 'Fire' ? 1.5 : m.type === 'Water' ? 0.5 : 1;
  d = (d + 2) * eff * (attacker.types.includes(m.type) ? 1.5 : 1) * 0.925;
  return d / maxHp(target);
}
export const accuracy = (moveId, view) => {
  const m = gen3.moves.get(moveId);
  if (m.id === 'thunder' && view.weather === 'raindance') return 1;
  return m.accuracy === true ? 1 : m.accuracy / 100;
};
