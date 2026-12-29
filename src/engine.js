// Runs one match. Bots only ever see buildView() output and a sandbox built from it plus public guesses.
import { createHash } from 'node:crypto';
import { Battle, Dex, Teams, Pokemon, PRNG, gen3 } from './dex.js';
import { PICK } from './pool.js';
import { History } from './history.js';
import scout from '../data/scout.json' with { type: 'json' };

// Squad validation uses the full FORMAT in src/sets.js; battles only need Team Preview and Picked Team Size.
const format = Dex.formats.get(`gen3ou@@@Team Preview,Picked Team Size = ${PICK}`, true);
export const SCOUT = scout;
export const MAX_TURNS = 100;
const SIDES = ['p1', 'p2'];
export const HIDDEN_POWER_TYPES = gen3.moves.all().filter(m => /^Hidden Power ./.test(m.name)).map(m => m.type).sort();
const ALL_31 = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
const isAll31 = ivs => !ivs || ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].every(k => (ivs[k] ?? 31) === 31);
/** Sets legal Gen 3 Hidden Power IVs when a set has a typed Hidden Power and default all-31 IVs. */
function normalizeHiddenPowerIvs(set) {
  const move = set.moves?.map(m => gen3.moves.get(m)).find(m => /^Hidden Power ./.test(m.name));
  if (!move || !isAll31(set.ivs)) return set;
  const hpIvs = gen3.types.get(move.type).HPivs;
  return hpIvs ? { ...set, ivs: { ...ALL_31, ...hpIvs } } : set;
}
const seedOf = rng => [0, 0, 0, 0].map(() => rng.random(0x10000)).join(',');

/** Randomness for one decision, derived only from the view: the same view always gives the same rolls. */
export function rngFor(view) {
  const h = createHash('sha256').update(JSON.stringify(view)).digest();
  return new PRNG([0, 2, 4, 6].map(i => h.readUInt16LE(i)).join(','));
}

/** Tracks what each side has publicly revealed, from the public half of the battle log. */
class Reveals {
  constructor() { this.at = 0; this.seen = { p1: {}, p2: {} }; }
  get(side, species) { return this.seen[side][species] ??= { out: false, moves: [], item: null, ability: null }; }
  update(battle) {
    const log = battle.log;
    for (; this.at < log.length; this.at++) {
      if (log[this.at].startsWith('|split|')) { this.at++; continue; } // skip the secret copy
      const p = log[this.at].split('|');
      const who = /^(p[12])[ab]?: (.+)$/.exec(p[2] ?? '');
      const from = p.find(x => x?.startsWith('[from]')) ?? '';
      const of = /^\[of\] (p[12])[ab]?: (.+)$/.exec(p.find(x => x?.startsWith('[of]')) ?? '');
      if (!who) continue;
      const mon = this.get(who[1], who[2]);
      if (p[1] === 'switch' || p[1] === 'drag') mon.out = true;
      else if (p[1] === 'move' && !from && p[3] !== 'Struggle') {
        const id = Dex.toID(p[3]);
        if (!mon.moves.includes(id)) mon.moves.push(id);
      } else if (p[1] === '-item') mon.item = Dex.toID(p[3]);
      else if (p[1] === '-enditem') mon.item = '';
      else if (p[1] === '-ability') mon.ability = Dex.toID(p[3]);
      else if (p[1] === '-activate' || p[1] === '-block') {
        const act = /^(item|ability): (.+)$/.exec(p[3] ?? '');
        if (act) mon[act[1]] = Dex.toID(act[2]);
      }
      // On -heal, [of] is the attacker that triggered the heal (e.g. Water Absorb, Shell Bell), not the owner.
      const owner = of && p[1] !== '-heal' ? this.get(of[1], of[2]) : mon;
      const why = /^\[from\] ?(item|ability): (.+)$/.exec(from);
      if (why && p[1] !== '-enditem') owner[why[1]] = Dex.toID(why[2]);
    }
  }
}

const base = p => ({
  species: p.species.name, types: p.types, fainted: p.fainted, status: p.status || null, active: p.isActive && !p.fainted,
  hpPct: Math.ceil(100 * p.hp / p.maxhp),
  boosts: p.isActive ? { ...p.boosts } : {},
  fresh: p.isActive && p.activeMoveActions === 0,
  protectedLast: !!p.volatiles.stall,
  effects: ['substitute', 'leechseed', 'confusion', 'taunt', 'encore'].filter(v => p.volatiles[v]),
});
// The battle calls every Hidden Power just 'hiddenpower'. Its owner also sees the type, as in 'hiddenpowergrass'.
const ownMove = (id, p) => id === 'hiddenpower' ? id + Dex.toID(p.hpType) : id;
const publicMove = id => id.startsWith('hiddenpower') ? 'hiddenpower' : id;
const SEE_ALL = { get: () => ({ out: true, moves: [], item: null, ability: null }) };
const rosterOf = side => side.pokemon.map(p => p.name).sort();

/** Everything one side may know, as plain JSON. `foeRoster` is the species list shown at team preview. */
export function buildView(battle, me, reveals, foeRoster) {
  const mine = battle.sides[me], theirs = battle.sides[1 - me];
  const revealed = foeRoster.filter(n => reveals.get(theirs.id, n).out).length;
  const picks = Math.min(PICK, foeRoster.length);
  const view = {
    turn: battle.turn, phase: battle.requestState, weather: battle.field.weather || null,
    spikes: { mine: mine.sideConditions.spikes?.layers ?? 0, foe: theirs.sideConditions.spikes?.layers ?? 0 },
    mine: mine.pokemon.map(p => ({
      ...base(p), hp: p.hp, maxhp: p.maxhp, stats: { ...p.baseStoredStats },
      moves: p.moveSlots.map(m => ({ id: ownMove(m.id, p), pp: m.pp })), item: p.item, ability: p.ability,
    })),
    foe: foeRoster.map(name => {
      const seen = reveals.get(theirs.id, name), species = gen3.species.get(name);
      const abilities = Object.values(species.abilities).map(Dex.toID);
      const known = { moves: [...seen.moves], item: seen.item, ability: seen.ability ?? (abilities.length === 1 ? abilities[0] : null) };
      // `brought` is true once seen, false once all of the foe's picks are known, and null while unknown.
      if (seen.out) return { ...base(theirs.pokemon.find(p => p.name === name)), ...known, brought: true };
      return { species: name, types: species.types, fainted: false, status: null, active: false, hpPct: 100, boosts: {}, fresh: false,
        protectedLast: false, effects: [], ...known, brought: revealed === picks ? false : null };
    }),
  };
  view.legal = legalChoices(mine);
  return view;
}

/**
 * What the engine plays for the foe if its bot fails now, as far as this side can know: null when the foe has
 * nothing to choose, or when it is a move or a Pokemon that the battle has not shown.
 */
export function foeFallback(battle, me, view) {
  const first = legalChoices(battle.sides[1 - me])[0], seen = name => view.foe.find(p => p.species === name);
  if (first?.type === 'move') {
    const move = publicMove(first.move); // the type stays hidden
    return view.foe.find(p => p.active)?.moves.includes(move) ? { ...first, move } : null;
  }
  return first?.type === 'switch' && !seen(first.species)?.brought ? null : first ?? null;
}

/** Lists every legal choice as { choice, type, ... }. */
export function legalChoices(side) {
  const req = side.activeRequest;
  if (!req || req.wait) return [];
  const mons = side.pokemon;
  if (req.teamPreview) {
    const n = Math.min(PICK, mons.length), out = [];
    const combos = (from, k) => k === 0 ? [[]] : from.flatMap((x, i) => combos(from.slice(i + 1), k - 1).map(r => [x, ...r]));
    for (let lead = 1; lead <= mons.length; lead++) {
      for (const rest of combos(mons.map((_, i) => i + 1).filter(i => i !== lead), n - 1)) {
        const order = [lead, ...rest];
        out.push({ choice: `team ${order.join('')}`, type: 'team', species: order.map(i => mons[i - 1].name) });
      }
    }
    return out;
  }
  const bench = mons.map((p, i) => ({ choice: `switch ${i + 1}`, type: 'switch', species: p.name, p }))
    .filter(x => !x.p.isActive && !x.p.fainted).map(({ p, ...x }) => x);
  if (req.forceSwitch) return bench;
  const r = req.active[0];
  const moves = r.moves.map((m, i) => ({ choice: `move ${i + 1}`, type: 'move', move: ownMove(m.id, side.active[0]), m })).filter(x => !x.m.disabled).map(({ m, ...x }) => x);
  return r.trapped ? moves : [...moves, ...bench];
}

/**
 * A sandbox for look-ahead, holding one guess at the hidden information. The foe's unseen picks, moves,
 * items and stats are guessed, and sleep and confusion timers are resampled. Call again for another guess.
 * `own` replaces parts of the guess: { [species]: { moves, item, ability, nature, evs, ivs, brought } }, already checked.
 * What the battle has shown always wins, and nothing here may depend on whether `own` is correct.
 */
export function makeSandbox(battle, me, reveals, rng, foeRoster, snapshot = null, own = {}) {
  let copy;
  if (snapshot) {
    copy = Battle.fromJSON(snapshot);
  } else {
    const { log, inputLog, messageLog } = battle;
    battle.log = []; battle.inputLog = []; battle.messageLog = [];
    try { copy = Battle.fromJSON(battle.toJSON()); } finally { Object.assign(battle, { log, inputLog, messageLog }); }
  }
  let foeView, template;
  try {
    copy.prng = new PRNG(seedOf(rng));
    const foe = copy.sides[1 - me];
    const unseen = foeRoster.filter(n => !reveals.get(foe.id, n).out);
    rng.shuffle(unseen);
    const wanted = n => own[n]?.brought === true ? 1 : own[n]?.brought === false ? -1 : 0;
    unseen.sort((a, b) => wanted(a) - wanted(b)); // the picks come from the end
    foe.pokemon.forEach((old, i) => {
      const seen = reveals.get(foe.id, old.name);
      const name = seen.out ? old.name : unseen.pop();
      const known = seen.out ? seen : { moves: [], item: null, ability: null };
      const abilities = Object.values(gen3.species.get(name).abilities);
      const mine = own[name] ?? {}, item = known.item ?? mine.item ?? '', anyAbility = rng.sample(abilities);
      const guess = [...new Set([...known.moves, ...(mine.moves ?? []).map(publicMove), ...SCOUT[name]])].slice(0, 4);
      const set = { name, species: name, level: 100, nature: mine.nature ?? 'Serious', item, ability: mine.ability ?? anyAbility, gender: seen.out ? old.gender : '',
        moves: guess, evs: mine.evs ?? { hp: 84, atk: 84, def: 84, spa: 84, spd: 84, spe: 84 }, ivs: mine.ivs ?? { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } };
      const typed = mine.moves?.find(m => publicMove(m) !== m), hiddenPower = typed && HIDDEN_POWER_TYPES.find(t => typed.endsWith(Dex.toID(t)));
      if (!seen.out) {
        const p = new Pokemon(set, foe);
        if (hiddenPower) { p.hpType = p.baseHpType = hiddenPower; p.hpPower = p.baseHpPower = 70; }
        p.position = i;
        foe.team[foe.team.indexOf(old.set)] = p.set;
        foe.pokemon[i] = p;
        return;
      }
      const hpPct = Math.ceil(100 * old.hp / old.maxhp) / 100; // players only see a rounded percentage
      old.baseMoveSlots = guess.map(id => {
        const m = gen3.moves.get(id);
        return { move: m.name, id: m.id, pp: m.pp, maxpp: m.pp, target: m.target, disabled: false, disabledSource: '', used: false };
      });
      old.moveSlots = old.baseMoveSlots.slice();
      // Nobody announces the type of a Hidden Power, so it is a guess too.
      if (guess.includes('hiddenpower')) { const any = rng.sample(HIDDEN_POWER_TYPES); old.hpType = old.baseHpType = hiddenPower ?? any; old.hpPower = old.baseHpPower = 70; }
      if (known.item === null) {
        old.item = item;
        old.itemState = copy.initEffectState({ id: item, target: old });
        // The real lock would show that the real item is a Choice Band. Work it out from the last move, which is public.
        delete old.volatiles.choicelock;
        const locked = gen3.items.get(item).isChoice && old.isActive && old.activeMoveActions > 0 && old.moveSlots.find(m => m.id === old.lastMove?.id);
        if (locked) {
          old.volatiles.choicelock = copy.initEffectState({ id: 'choicelock', name: 'choicelock', target: old, move: locked.id });
          for (const m of old.moveSlots) m.disabled = m !== locked;
        }
      }
      if (!known.ability) old.ability = old.baseAbility = Dex.toID(set.ability);
      old.happiness = 255;
      const stats = copy.spreadModify(old.species.baseStats, set);
      old.maxhp = old.baseMaxhp = stats.hp;
      if (!old.fainted) old.hp = Math.max(1, Math.ceil(hpPct * stats.hp));
      if (old.volatiles.substitute) old.volatiles.substitute.hp = Math.floor(stats.hp / 4);
      for (const k of ['hp', 'atk', 'def', 'spa', 'spd', 'spe']) old.storedStats[k] = old.baseStoredStats[k] = stats[k];
      old.speed = old.storedStats.spe;
    });
    const requestState = copy.requestState;
    for (const s of copy.sides) s.clearChoice();
    copy.makeRequest(requestState);
    const rosters = copy.sides.map(rosterOf);
    const look = (b, k) => buildView(b, k, SEE_ALL, rosters[1 - k]);
    foeView = look(copy, 1 - me);
    const state = copy.toJSON();
    state.formatid = 'gen3ou'; // same battle rules without re-reading our pool list on every copy
    template = JSON.stringify(state);
  } finally {
    copy.destroy();
  }
  return { newSeed: () => seedOf(rng), ...simulated(template, me, foeView, () => seedOf(rng), true) };
}

/**
 * A point in a simulation, to play on from. step() and after() play one choice per side. Use null for a side that has
 * nothing to choose. They return null if a choice is not legal. Reuse a seed to compare options on the same dice.
 */
function simulated(template, me, foeView, newSeed, first = false) {
  const look = (b, k) => {
    const view = buildView(b, k, SEE_ALL, b.sides.map(rosterOf)[1 - k]);
    if (!b.ended) return view;
    const won = SIDES.indexOf(b.winner);
    return { ...view, phase: 'over', winner: won < 0 ? 'tie' : won === k ? 'me' : 'foe' };
  };
  const play = (myChoice, foeChoice, seed, then) => {
    const b = Battle.fromJSON(template);
    try {
      if (b.ended) return null;
      b.prng = new PRNG(seed);
      // The timers are hidden, so the first step guesses them. Later steps keep that guess.
      if (first) for (const s of b.sides) for (const p of s.pokemon) resampleTimers(p, b.prng);
      const ok = [[me, myChoice], [1 - me, foeChoice]].every(([k, choice]) => choice == null || b.sides[k].choose(choice));
      if (!ok || !b.allChoicesDone()) return null;
      b.commitChoices();
      return then(b);
    } finally {
      b.destroy();
    }
  };
  return {
    foeView,
    /** Returns my view after the choices. With a policy, both sides then play on for extraTurns first. */
    step: (myChoice, foeChoice, seed = newSeed(), policy = null, extraTurns = 0) => play(myChoice, foeChoice, seed, b => {
      const stop = b.turn + extraTurns;
      for (let guard = 0; policy && !b.ended && b.turn < stop && guard < 40; guard++) {
        const views = [0, 1].map(k => b.sides[k].activeRequest?.wait || b.sides[k].isChoiceDone() ? null : look(b, k));
        views.forEach((v, k) => { if (v && !b.sides[k].choose(v.legal[policy(v)]?.choice ?? 'default')) { b.sides[k].clearChoice(); b.sides[k].autoChoose(); } });
        if (!b.allChoicesDone()) break;
        b.commitChoices();
      }
      return look(b, me);
    }),
    /** Returns the next point, with my view in `view` and theirs in `foeView`. */
    after: (myChoice, foeChoice, seed = newSeed()) => play(myChoice, foeChoice, seed, b => {
      b.log = []; b.inputLog = []; b.messageLog = [];
      return { view: look(b, me), ...simulated(JSON.stringify(b.toJSON()), me, look(b, 1 - me), newSeed) };
    }),
  };
}
function resampleTimers(p, prng) {
  const redo = s => {
    if (!s || !s.time) return;
    const elapsed = Math.max(0, (s.startTime ?? s.time) - s.time);
    const start = prng.random(Math.min(elapsed + 1, 4) + 1, 6);
    s.time = Math.max(1, start - elapsed);
    if (s.startTime) s.startTime = start;
  };
  if (p.status === 'slp') redo(p.statusState);
  redo(p.volatiles.confusion);
}

/** Plays one match. House bots are pure functions of the view. Each bot is { name, decide(view, ctx) }, where decide returns an index into view.legal. */
export async function playMatch({ seed, teams, bots, keepLog = false, maxTurns = MAX_TURNS, onEvent = null, replays = [] }) {
  // A bot with open() gets a fresh player for each match, such as a Python process.
  const players = [];
  try {
    const opened = await Promise.allSettled(bots.map(async (b, i) => b.open ? b.open(i, replays[i]) : b));
    for (const r of opened) if (r.status === 'fulfilled') players.push(r.value);
    const failed = opened.find(r => r.status === 'rejected');
    if (failed) throw failed.reason;
    const result = await runMatch({ seed, teams, bots: players, keepLog, maxTurns, onEvent });
    result.stats.forEach((s, i) => { s.clockUsed = players[i].clockUsed?.() ?? s.ms / 1000; s.outAt = players[i].outAt?.() ?? null; });
    return result;
  } finally { for (const p of players) p.close?.(); }
}
async function runMatch({ seed, teams, bots, keepLog, maxTurns, onEvent }) {
  const rng = new PRNG(seed);
  // Nicknames are dropped: the engine and views identify Pokemon by species.
  teams = teams.map(t => t.map(s => { const species = gen3.species.get(s.species || s.name).name; return normalizeHiddenPowerIvs({ ...s, species, name: species }); }));
  const battle = new Battle({
    format, formatid: format.id, seed: seedOf(rng),
    p1: { name: 'p1', team: Teams.pack(teams[0]) }, p2: { name: 'p2', team: Teams.pack(teams[1]) },
  });
  const reveals = new Reveals(), history = new History();
  const rosters = battle.sides.map(rosterOf); // species lists shown at team preview
  let picked = null;
  const stats = SIDES.map(() => ({ decisions: 0, maxLegal: 0, invalid: 0, errors: 0, timeouts: 0, ms: 0, maxMs: 0 }));
  // Reports each step for verify/ and for anyone watching a match live.
  const emit = onEvent && ((type, extra) => onEvent({ type, phase: battle.ended ? 'over' : battle.requestState, turn: battle.turn,
    alive: battle.sides.map(s => battle.requestState === 'teampreview' ? Math.min(PICK, s.pokemon.length) : s.pokemon.filter(p => !p.fainted).length),
    needs: [0, 1].filter(k => !battle.ended && battle.sides[k].activeRequest && !battle.sides[k].activeRequest.wait), ...extra }));
  emit?.('start');
  while (!battle.ended && battle.turn <= maxTurns) {
    reveals.update(battle);
    let snapshot = null;
    const getSnapshot = () => {
      if (snapshot === null) {
        const { log, inputLog, messageLog } = battle;
        battle.log = []; battle.inputLog = []; battle.messageLog = [];
        try { snapshot = JSON.stringify(battle.toJSON()); } finally { Object.assign(battle, { log, inputLog, messageLog }); }
      }
      return snapshot;
    };
    const picks = await Promise.all([0, 1].map(async me => {
      const req = battle.sides[me].activeRequest;
      if (!req || req.wait || battle.sides[me].isChoiceDone()) return null;
      const view = buildView(battle, me, reveals, rosters[1 - me]);
      const t = performance.now();
      let index = 0, failed = false;
      stats[me].decisions++;
      stats[me].maxLegal = Math.max(stats[me].maxLegal, view.legal.length);
      try {
        if (view.legal.length > 1) {
          const rng = rngFor(view);
          index = await bots[me].decide(view, { rng, history: () => (history.update(battle), history.for(me)), log: () => battle.log.slice(), foeFallback: () => foeFallback(battle, me, view), sandbox: (r = rng, own) => makeSandbox(battle, me, reveals, r, rosters[1 - me], getSnapshot(), own) });
        }
      } catch (err) {
        if (err?.fatal) throw Object.assign(err, err.crashed && { side: me }); // a crash: abandon the match, and play it again
        failed = true; stats[me].errors++; if (err?.timeout) stats[me].timeouts++; stats[me].lastError = String(err?.stack ?? err); }
      const ms = performance.now() - t;
      stats[me].ms += ms;
      stats[me].maxMs = Math.max(stats[me].maxMs, ms);
      if (!failed && !view.legal[index]) { failed = true; stats[me].invalid++; stats[me].lastInvalid = `choice ${index} of ${view.legal.length}`; }
      emit?.('answer', { side: me, how: failed ? 'fallback' : 'bot' });
      return view.legal[failed ? 0 : index]?.choice ?? 'default';
    }));
    for (const me of [0, 1]) {
      if (picks[me] === null) continue;
      const side = battle.sides[me];
      if (!side.choose(picks[me])) {
        stats[me].invalid++;
        stats[me].lastInvalid = `${picks[me]} :: ${side.choice.error}`;
        side.clearChoice(); side.autoChoose();
      }
    }
    battle.commitChoices();
    emit?.('commit');
    picked ??= battle.sides.map(s => s.pokemon.map(p => p.name));
  }
  const left = battle.sides.map(s => s.pokemon.reduce((n, p) => n + (p.fainted ? 0 : 1 + p.hp / p.maxhp / 10), 0));
  let winner = battle.ended ? SIDES.indexOf(battle.winner) : -1;
  const capped = !battle.ended;
  if (capped) winner = left[0] === left[1] ? -1 : left[0] > left[1] ? 0 : 1; // most Pokemon, then most HP
  const result = { winner, capped, turns: Math.min(battle.turn, maxTurns), left, picked, stats };
  onEvent?.({ type: 'result', winner, capped });
  if (keepLog) result.log = battle.log.slice();
  battle.destroy();
  return result;
}
