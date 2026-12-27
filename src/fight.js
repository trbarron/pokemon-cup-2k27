// A person against a house bot. The website uses this file through scripts/build-browser.js.
import { effectiveness } from './calc.js';
import { gen3 } from './dex.js';
import { playMatch } from './engine.js';
import { SPECIES, PICK } from './pool.js';
import { SETS, TEAMS, team } from './sets.js';
import { readLog } from './show/events.js';
import heuristic from '../bots/heuristic.js';
import maxdamage from '../bots/maxdamage.js';
import search from '../bots/search.js';

export { PICK, SPECIES, TEAMS };
export const BOTS = { maxdamage, heuristic, search };

const moveOf = id => { const m = gen3.moves.get(id); return { id, name: m.name, type: m.type, power: m.basePower, accuracy: m.accuracy === true ? null : m.accuracy, about: m.shortDesc }; };

/** What a person can know about a species and its default set, before a battle. */
export function describe(species) {
  const { item, ability, moves } = SETS[species];
  return { species, types: gen3.species.get(species).types, item, ability, moves: moves.map(m => moveOf(gen3.moves.get(m).id)) };
}

/** The view, with names in place of IDs, and each legal choice in a form that is easy to show. */
function question(view, steps) {
  const active = view.mine.find(p => p.active), foe = view.foe.find(p => p.active);
  const mine = view.mine.map(p => ({ ...p, item: gen3.items.get(p.item).name, ability: gen3.abilities.get(p.ability).name }));
  const choices = view.phase === 'teampreview' ? [] : view.legal.map((o, index) => {
    if (o.type === 'switch') return { index, type: 'switch', species: o.species };
    const slot = active.moves.find(m => m.id === o.move);
    const move = moveOf(o.move);
    // `effect` uses only what the battle has shown, like the damage estimates that bots get.
    return { ...move, index, type: 'move', element: move.type, pp: slot?.pp ?? null, effect: move.power && foe ? effectiveness(move.type, foe) : null };
  });
  return { phase: view.phase, turn: view.turn, weather: view.weather, spikes: view.spikes, mine, foe: view.foe.map(p => ({ ...p, moves: p.moves.map(m => gen3.moves.get(m).name) })), choices, steps };
}

/**
 * Plays one battle. The person is side 0. `ask(question)` resolves to the index of a choice, or at team preview to
 * four species, with the lead first. question.steps has what happened since the last question. Resolves to
 * { winner, turns, capped, left, steps }. If `ask` rejects, the battle stops and the promise rejects.
 */
export async function fight({ squad, bot, botSquad, seed, ask }) {
  let seen = 0;
  const fresh = log => { const all = readLog(log), steps = all.slice(seen); seen = all.length; return steps; };
  const person = { name: 'You', async decide(view, { log }) {
    const q = question(view, fresh(log()));
    let answer;
    try { answer = await ask(q); } catch (err) { throw Object.assign(err instanceof Error ? err : new Error(String(err)), { fatal: true }); }
    if (view.phase !== 'teampreview') return answer;
    const [lead, ...rest] = answer;
    return view.legal.findIndex(o => o.species[0] === lead && o.species.length === answer.length && rest.every(s => o.species.includes(s)));
  } };
  const result = await playMatch({ seed, teams: [team(squad), team(botSquad)], bots: [person, BOTS[bot]], keepLog: true });
  const { winner, turns, capped, left } = result;
  return { winner, turns, capped, left: left.map(x => Math.floor(x)), steps: fresh(result.log) };
}
