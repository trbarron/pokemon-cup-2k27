// Game-theoretic simultaneous-move search with realistic Gen 3 stat estimates, exact accuracy branching, and QRE/Nash solving.
import { gen3 } from '../src/dex.js';
import { TYPE_ITEMS } from '../src/calc.js';
import { argmax } from './heuristic.js';
import scout from '../data/scout.json' with { type: 'json' };

const PHYS = new Set(['Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel']);
const HEAL = new Set(['softboiled', 'recover', 'slackoff', 'synthesis', 'moonlight', 'morningsun', 'milkdrink']);
const SLEEP = new Set(['hypnosis', 'sleeppowder', 'sing', 'lovelykiss', 'spore']);
const boost = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
const clamp = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x;

// Precomputed pure caches for speed (depend only on static Gen 3 dex data).
const moveCache = Object.create(null);
function moveInfo(id) {
  let m = moveCache[id];
  if (!m) {
    const raw = gen3.moves.get(id);
    const power = raw.id === 'return' || raw.id === 'frustration' ? 102 : raw.basePower;
    m = {
      id: raw.id, type: raw.type, phys: PHYS.has(raw.type), category: raw.category,
      power, fixed: raw.damage === 'level', acc: raw.accuracy === true ? 1 : raw.accuracy / 100,
      priority: raw.priority, charge: !!raw.flags?.charge, selfdestruct: !!raw.selfdestruct,
      recoil: !!raw.recoil, target: raw.target,
    };
    moveCache[id] = m;
  }
  return m;
}

const effChart = Object.create(null);
function singleEff(atk, def) {
  let row = effChart[atk];
  if (!row) row = effChart[atk] = Object.create(null);
  let v = row[def];
  if (v === undefined) v = row[def] = gen3.getImmunity(atk, def) ? 2 ** gen3.getEffectiveness(atk, def) : 0;
  return v;
}
function typeMult(moveType, targetTypes, ability) {
  if ((moveType === 'Ground' && ability === 'levitate') || (moveType === 'Water' && ability === 'waterabsorb') ||
    (moveType === 'Electric' && ability === 'voltabsorb') || (moveType === 'Fire' && ability === 'flashfire')) return 0;
  return targetTypes.length === 1 ? singleEff(moveType, targetTypes[0]) : singleEff(moveType, targetTypes[0]) * singleEff(moveType, targetTypes[1]);
}

// Realistic Gen 3 competitive stat estimator from public species base stats alone.
const statCache = Object.create(null);
function compStats(mon) {
  if (mon.stats) return mon.stats;
  let s = statCache[mon.species];
  if (!s) {
    const b = gen3.species.get(mon.species).baseStats;
    const calc = (base, ev, nat = 1) => Math.floor((Math.floor(2 * base + 31 + ev / 4) + 5) * nat);
    const calcHp = (base, ev) => 2 * base + 31 + Math.floor(ev / 4) + 110;
    const fast = b.spe >= 80;
    const bulky = b.spe < 65 && Math.max(b.atk, b.spa) < 90;
    const mixed = fast && Math.abs(b.atk - b.spa) <= 15 && Math.max(b.atk, b.spa) >= 85;
    const phys = b.atk >= b.spa;
    const ev = bulky
      ? { hp: 252, atk: 0, def: 128, spa: 0, spd: 128, spe: 0 }
      : mixed
        ? { hp: 0, atk: 128, def: 0, spa: 128, spd: 0, spe: 252 }
        : fast
          ? { hp: 4, atk: phys ? 252 : 0, def: 0, spa: phys ? 0 : 252, spd: 0, spe: 252 }
          : { hp: 252, atk: phys ? 252 : 0, def: 0, spa: phys ? 0 : 252, spd: 4, spe: 0 };
    const nat = bulky ? { def: 1.1 } : fast ? { spe: 1.1 } : phys ? { atk: 1.1 } : { spa: 1.1 };
    s = {
      hp: calcHp(b.hp, ev.hp),
      atk: calc(b.atk, ev.atk, nat.atk ?? 1),
      def: calc(b.def, ev.def, nat.def ?? 1),
      spa: calc(b.spa, ev.spa, nat.spa ?? 1),
      spd: calc(b.spd, ev.spd, nat.spd ?? 1),
      spe: calc(b.spe, ev.spe, nat.spe ?? 1),
    };
    statCache[mon.species] = s;
  }
  return s;
}

const maxHp = mon => mon.maxhp ?? compStats(mon).hp;
const speedOf = (mon, weather) => compStats(mon).spe * boost(mon.boosts.spe ?? 0) * (mon.status === 'par' ? 0.25 : 1) *
  ((mon.ability === 'swiftswim' && weather === 'raindance') || (mon.ability === 'chlorophyll' && weather === 'sunnyday') ? 2 : 1);

function dmg(attacker, target, moveId, weather) {
  const m = moveInfo(moveId);
  const eff = typeMult(m.type, target.types, target.ability);
  if (!eff) return 0;
  if (m.fixed) return 100 / maxHp(target);
  if (!m.power) return 0;
  const A = compStats(attacker), D = compStats(target);
  let atk = A[m.phys ? 'atk' : 'spa'] * boost(attacker.boosts[m.phys ? 'atk' : 'spa'] ?? 0);
  let def = D[m.phys ? 'def' : 'spd'] * boost(target.boosts[m.phys ? 'def' : 'spd'] ?? 0);
  if (m.selfdestruct) def /= 2;
  if (m.phys && (attacker.ability === 'hugepower' || attacker.ability === 'purepower')) atk *= 2;
  if (m.phys && attacker.item === 'choiceband') atk *= 1.5;
  if (TYPE_ITEMS[attacker.item] === m.type) atk *= 1.1;
  if (target.ability === 'thickfat' && (m.type === 'Fire' || m.type === 'Ice')) atk /= 2;
  let d = 42 * m.power * atk / def / 50;
  if (m.phys && attacker.status === 'brn') d /= 2;
  if (weather === 'raindance') d *= m.type === 'Water' ? 1.5 : m.type === 'Fire' ? 0.5 : 1;
  if (weather === 'sunnyday') d *= m.type === 'Fire' ? 1.5 : m.type === 'Water' ? 0.5 : 1;
  return (d + 2) * eff * (attacker.types.includes(m.type) ? 1.5 : 1) * 0.925 / maxHp(target);
}

const moveAcc = (id, weather) => {
  const m = moveInfo(id);
  return m.id === 'thunder' && weather === 'raindance' ? 1 : m.acc;
};

const koProb = (rawD, targetHp, acc) => {
  if (rawD <= 0 || targetHp <= 0) return 0;
  const minD = rawD * (0.85 / 0.925), maxD = rawD * (1.0 / 0.925);
  return clamp((maxD - targetHp) / Math.max(1e-6, maxD - minD), 0, 1) * acc;
};

function bestHit(a, b, weather) {
  let best = 0;
  for (const id of a.moves) {
    const m = moveInfo(id);
    if (m.selfdestruct || (m.id === 'fakeout' && !a.fresh)) continue;
    let d = dmg(a, b, id, weather) * moveAcc(id, weather);
    if (m.charge && !(m.id === 'solarbeam' && weather === 'sunnyday')) d *= 0.45;
    if (d > best) best = d;
  }
  return best;
}

function isPhysMon(moves, stats) {
  let p = 0, s = 0;
  for (const id of moves) { const m = moveInfo(id); if (m.power) m.phys ? p++ : s++; }
  return p > s || (p === s && stats.atk >= stats.spa);
}

function makeMon(p, isFoe) {
  const moves = isFoe ? [...new Set([...p.moves, ...scout[p.species]])].slice(0, 4) : p.moves.map(m => m.id);
  const stats = p.stats ?? null;
  const baseStats = stats ?? compStats({ species: p.species });
  return {
    species: p.species, types: p.types, hp: p.fainted ? 0 : p.hpPct / 100,
    maxhp: p.maxhp ?? null, stats, phys: isPhysMon(moves, baseStats), status: p.status,
    boosts: { atk: p.boosts.atk ?? 0, def: p.boosts.def ?? 0, spa: p.boosts.spa ?? 0, spd: p.boosts.spd ?? 0, spe: p.boosts.spe ?? 0 },
    item: p.item ?? '', ability: p.ability ?? '', moves, active: p.active,
    fresh: p.fresh, protectedLast: p.protectedLast, brought: p.brought === true,
    sub: p.effects.includes('substitute') ? 0.25 : 0,
    leech: p.effects.includes('leechseed'),
    confused: p.effects.includes('confusion'),
    taunt: p.effects.includes('taunt'),
    locked: null,
  };
}

const cloneMon = m => ({ ...m, boosts: { ...m.boosts } });
const cloneState = st => ({
  turn: st.turn, weather: st.weather,
  spikes: { mine: st.spikes.mine, foe: st.spikes.foe },
  mine: st.mine.map(cloneMon), foe: st.foe.map(cloneMon),
});

function buildState(view) {
  const mine = view.mine.map(p => makeMon(p, false));
  const brought = view.foe.filter(p => p.brought === true);
  const unseen = view.foe.filter(p => p.brought === null);
  const need = Math.max(0, 4 - brought.length);
  const pickedUnseen = unseen.map(f => {
    const fm = makeMon(f, true);
    const sc = mine.filter(p => p.hp > 0).reduce((s, p) => s + bestHit(fm, p, view.weather) - bestHit(p, fm, view.weather), 0);
    return { fm, sc };
  }).sort((a, b) => b.sc - a.sc).slice(0, need).map(x => x.fm);
  const foe = [...brought.map(p => makeMon(p, true)), ...pickedUnseen];
  const myActive = mine.find(p => p.active);
  if (myActive && myActive.item === 'choiceband') {
    const legalMoves = view.legal.filter(o => o.type === 'move');
    if (legalMoves.length === 1) myActive.locked = legalMoves[0].move;
  }
  return { turn: view.turn, weather: view.weather, spikes: { ...view.spikes }, mine, foe };
}

function legalActs(team, isFoe) {
  const act = team.find(p => p.active && p.hp > 0);
  const out = [];
  if (act) {
    const moves = act.locked ? [act.locked] : act.moves;
    for (const id of moves) out.push({ type: 'move', move: id });
  }
  for (let i = 0; i < team.length; i++) {
    if (!team[i].active && team[i].hp > 0 && (!isFoe || team[i].brought === true)) {
      out.push({ type: 'switch', idx: i, species: team[i].species });
    }
  }
  return out;
}

function doSwitch(team, idx, spikes) {
  for (const p of team) if (p.active) {
    p.active = false; p.boosts = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    p.sub = 0; p.leech = false; p.confused = false; p.taunt = false; p.locked = null; p.protectedLast = false; p.fresh = false;
  }
  const inn = team[idx];
  inn.active = true; inn.fresh = true; inn.protectedLast = false;
  if (spikes && !inn.types.includes('Flying') && inn.ability !== 'levitate') {
    inn.hp = Math.max(0, inn.hp - ([0, 0.125, 0.167, 0.25][spikes] ?? 0));
  }
}

function autoReplace(team, oppActive, spikes, weather) {
  if (team.some(p => p.active && p.hp > 0)) return;
  let best = -1, bestSc = -Infinity;
  for (let i = 0; i < team.length; i++) {
    const p = team[i];
    if (p.hp <= 0) continue;
    const sc = oppActive
      ? 60 * Math.min(oppActive.hp, bestHit(p, oppActive, weather)) - 45 * Math.min(1.5, bestHit(oppActive, p, weather) / Math.max(0.01, p.hp))
        + (speedOf(p, weather) > speedOf(oppActive, weather) && bestHit(p, oppActive, weather) >= oppActive.hp ? 40 : 0) + 10 * p.hp
      : p.hp;
    if (sc > bestSc) { bestSc = sc; best = i; }
  }
  if (best >= 0) doSwitch(team, best, spikes);
}

function applyMove(st, sideIdx, moveId, defendedByProtect, actScale = 1, forceHit = null) {
  const mine = sideIdx === 0 ? st.mine : st.foe;
  const theirs = sideIdx === 0 ? st.foe : st.mine;
  const atk = mine.find(p => p.active && p.hp > 0);
  const def = theirs.find(p => p.active && p.hp > 0);
  if (!atk || !def) return { flinch: false, pKO: 0 };
  const m = moveInfo(moveId);
  if (atk.item === 'choiceband') atk.locked = moveId;

  let actP = actScale;
  if (atk.status === 'slp') actP *= 0.33;
  else if (atk.status === 'frz') actP *= 0.2;
  if (atk.status === 'par') actP *= 0.75;
  if (atk.confused) { actP *= 0.5; atk.hp = Math.max(0, atk.hp - 0.06); if (atk.hp <= 0) return { flinch: false, pKO: 0 }; }

  if (m.id === 'protect') { atk.protectedLast = !atk.protectedLast; return { flinch: false, pKO: 0 }; }
  atk.protectedLast = false;
  if (m.id === 'fakeout' && !atk.fresh) return { flinch: false, pKO: 0 };
  if (defendedByProtect && m.target !== 'self' && m.target !== 'allySide' && m.target !== 'foeSide') return { flinch: false, pKO: 0 };

  const acc = forceHit === true ? 1 : forceHit === false ? 0 : moveAcc(moveId, st.weather);
  if (acc <= 0) return { flinch: false, pKO: 0 };

  if (m.category !== 'Status') {
    let rawD = dmg(atk, def, moveId, st.weather);
    if (m.charge && !(m.id === 'solarbeam' && st.weather === 'sunnyday')) rawD *= 0.45;
    if (m.selfdestruct) atk.hp = 0;
    const pKO = def.sub > 0 ? 0 : koProb(rawD, def.hp, acc) * actP;
    const d = rawD * acc * actP;
    if (d > 0) {
      if (def.sub > 0) {
        if (d >= def.sub) def.sub = 0; else def.sub -= d;
      } else {
        const dealt = Math.min(def.hp, d);
        def.hp = Math.max(0, def.hp - dealt);
        if (m.recoil && atk.ability !== 'rockhead') atk.hp = Math.max(0, atk.hp - dealt * 0.33);
        if (m.id === 'knockoff') def.item = '';
        if (m.id === 'rapidspin') { st.spikes[sideIdx === 0 ? 'mine' : 'foe'] = 0; atk.leech = false; }
        if (m.id === 'fakeout' && atk.fresh && def.hp > 0) return { flinch: true, pKO };
      }
    }
    return { flinch: false, pKO };
  }

  if (HEAL.has(m.id)) { atk.hp = Math.min(1, atk.hp + 0.5 * actP); return { flinch: false, pKO: 0 }; }
  if (m.id === 'rest') {
    atk.hp = 1;
    if (atk.item === 'chestoberry') { atk.item = ''; atk.status = null; } else atk.status = 'slp';
    return { flinch: false, pKO: 0 };
  }
  if (m.id === 'wish') { atk.hp = Math.min(1, atk.hp + 0.35 * actP); return { flinch: false, pKO: 0 }; }
  if (m.id === 'substitute') { if (!atk.sub && atk.hp > 0.25) { atk.hp -= 0.25; atk.sub = 0.25; } return { flinch: false, pKO: 0 }; }
  if (m.id === 'swordsdance') { atk.boosts.atk = Math.min(6, atk.boosts.atk + 2 * actP); return { flinch: false, pKO: 0 }; }
  if (m.id === 'calmmind') { atk.boosts.spa = Math.min(6, atk.boosts.spa + actP); atk.boosts.spd = Math.min(6, atk.boosts.spd + actP); return { flinch: false, pKO: 0 }; }
  if (m.id === 'dragondance') { atk.boosts.atk = Math.min(6, atk.boosts.atk + actP); atk.boosts.spe = Math.min(6, atk.boosts.spe + actP); return { flinch: false, pKO: 0 }; }
  if (m.id === 'bulkup') { atk.boosts.atk = Math.min(6, atk.boosts.atk + actP); atk.boosts.def = Math.min(6, atk.boosts.def + actP); return { flinch: false, pKO: 0 }; }
  if (m.id === 'bellydrum') {
    if (atk.hp > 0.5) {
      atk.hp -= 0.5; atk.boosts.atk = 6;
      if (atk.item === 'salacberry' && atk.hp <= 0.25) { atk.item = ''; atk.boosts.spe = Math.min(6, atk.boosts.spe + 1); }
    }
    return { flinch: false, pKO: 0 };
  }
  if (m.id === 'spikes') { const k = sideIdx === 0 ? 'foe' : 'mine'; st.spikes[k] = Math.min(3, st.spikes[k] + 1); return { flinch: false, pKO: 0 }; }
  if (m.id === 'sunnyday') { st.weather = 'sunnyday'; return { flinch: false, pKO: 0 }; }
  if (m.id === 'raindance') { st.weather = 'raindance'; return { flinch: false, pKO: 0 }; }
  if (def.sub > 0 || def.status) return { flinch: false, pKO: 0 };
  const p = actP * acc;
  if (SLEEP.has(m.id)) {
    const anySlp = theirs.some(x => x.status === 'slp' && x.hp > 0);
    if (!anySlp && !['insomnia', 'vitalspirit'].includes(def.ability)) {
      if (def.item === 'lumberry') def.item = '';
      else if (forceHit === true || p >= 0.5) def.status = 'slp';
    }
  } else if (m.id === 'toxic' && !def.types.includes('Poison') && !def.types.includes('Steel') && def.ability !== 'immunity') {
    if (def.item === 'lumberry') def.item = ''; else def.status = 'tox';
  } else if ((m.id === 'thunderwave' || m.id === 'glare') && typeMult(m.type, def.types, def.ability) && def.ability !== 'limber') {
    if (def.item === 'lumberry') def.item = ''; else def.status = 'par';
  } else if (m.id === 'willowisp' && !def.types.includes('Fire')) {
    if (def.item === 'lumberry') def.item = ''; else def.status = 'brn';
  }
  return { flinch: false, pKO: 0 };
}

function simTurn(state, myAct, foeAct, myForceHit = null) {
  const st = cloneState(state);
  st.turn++;
  if (myAct.type === 'switch') doSwitch(st.mine, myAct.idx, st.spikes.mine);
  if (foeAct && foeAct.type === 'switch') doSwitch(st.foe, foeAct.idx, st.spikes.foe);

  const myM = myAct.type === 'move' ? moveInfo(myAct.move) : null;
  const foeM = foeAct?.type === 'move' ? moveInfo(foeAct.move) : null;
  const me = st.mine.find(p => p.active && p.hp > 0), foe = st.foe.find(p => p.active && p.hp > 0);
  const myProt = myM?.id === 'protect' && me && !me.protectedLast;
  const foeProt = foeM?.id === 'protect' && foe && !foe.protectedLast;

  const order = [];
  if (myM && me) order.push({ side: 0, move: myAct.move, prio: myM.priority, spe: speedOf(me, st.weather), blocked: foeProt, fh: myForceHit });
  if (foeM && foe) order.push({ side: 1, move: foeAct.move, prio: foeM.priority, spe: speedOf(foe, st.weather), blocked: myProt, fh: null });
  order.sort((a, b) => b.prio - a.prio || b.spe - a.spe);

  let flinchedSide = -1, secondScale = 1;
  for (let idx = 0; idx < order.length; idx++) {
    const step = order[idx];
    if (step.side === flinchedSide) continue;
    const { flinch, pKO } = applyMove(st, step.side, step.move, step.blocked, idx === 1 ? secondScale : 1, step.fh);
    if (flinch) flinchedSide = 1 - step.side;
    if (idx === 0 && pKO > 0) secondScale = Math.max(0.05, 1 - pKO);
  }

  for (const t of [st.mine, st.foe]) {
    const p = t.find(x => x.active && x.hp > 0);
    if (!p) continue;
    if (p.item === 'leftovers') p.hp = Math.min(1, p.hp + 0.0625);
    if (p.status === 'brn' || p.status === 'psn' || p.status === 'tox') p.hp = Math.max(0, p.hp - 0.125);
    if (p.leech) p.hp = Math.max(0, p.hp - 0.125);
    p.fresh = false;
  }
  const meAfter = st.mine.find(p => p.active && p.hp > 0), foeAfter = st.foe.find(p => p.active && p.hp > 0);
  if (!meAfter) autoReplace(st.mine, foeAfter, st.spikes.mine, st.weather);
  if (!foeAfter) autoReplace(st.foe, st.mine.find(p => p.active && p.hp > 0), st.spikes.foe, st.weather);
  return st;
}

function monVal(m) {
  if (m.hp <= 0) return 0;
  let v = 0.5 + 0.95 * m.hp;
  if (m.status === 'slp') v -= 0.38 * (0.4 + 0.6 * m.hp);
  else if (m.status === 'frz') v -= 0.44 * (0.4 + 0.6 * m.hp);
  else if (m.status === 'tox') v -= 0.24 * m.hp;
  else if (m.status === 'psn') v -= 0.12 * m.hp;
  else if (m.status === 'brn') v -= (m.phys ? 0.34 : 0.11) * (0.35 + 0.65 * m.hp);
  else if (m.status === 'par') v -= (compStats(m).spe >= 230 ? 0.28 : 0.14) * (0.35 + 0.65 * m.hp);
  if (m.active) {
    const offB = m.phys ? m.boosts.atk : m.boosts.spa;
    v += (offB > 0 ? 0.18 : 0.1) * offB * m.hp;
    v += (m.boosts.spe > 0 ? 0.16 : 0.09) * m.boosts.spe * m.hp;
    v += 0.08 * (m.boosts.def + m.boosts.spd) * m.hp;
    if (m.sub > 0) v += 0.28;
    if (m.leech) v -= 0.15 * m.hp;
    if (m.confused) v -= 0.12 * m.hp;
  }
  return v;
}

/** Evaluates a state, using precomputed base matchup table for fast team-wide endgame coverage. */
function evalSt(st, baseCov) {
  const myAlive = st.mine.filter(p => p.hp > 0), foeAlive = st.foe.filter(p => p.hp > 0);
  if (!foeAlive.length && !myAlive.length) return 0;
  if (!foeAlive.length) return 20 - 0.02 * st.turn;
  if (!myAlive.length) return -20 + 0.02 * st.turn;

  let s = 0;
  for (const p of myAlive) s += monVal(p);
  for (const p of foeAlive) s -= monVal(p);

  const me = myAlive.find(p => p.active), foe = foeAlive.find(p => p.active);
  if (me && foe) {
    const myB = bestHit(me, foe, st.weather), foeB = bestHit(foe, me, st.weather);
    const iFast = speedOf(me, st.weather) > speedOf(foe, st.weather);
    const iKO = koProb(myB, foe.hp, 1), foeKO = koProb(foeB, me.hp, 1);
    if (iFast) s += 0.34 * iKO - 0.34 * foeKO * (1 - iKO);
    else s += 0.34 * iKO * (1 - foeKO) - 0.34 * foeKO;
    s += 0.16 * (Math.min(1, myB / Math.max(0.01, foe.hp)) - Math.min(1, foeB / Math.max(0.01, me.hp)));
  }

  if (baseCov) {
    let myCov = 0, foeCov = 0;
    for (const f of foeAlive) {
      let best = -1;
      for (const p of myAlive) { const d = baseCov[p.species][f.species]; if (d > best) best = d; }
      myCov += best;
    }
    for (const p of myAlive) {
      let best = -1;
      for (const f of foeAlive) { const d = -baseCov[p.species][f.species]; if (d > best) best = d; }
      foeCov += best;
    }
    s += 0.15 * (myCov / foeAlive.length - foeCov / myAlive.length);
  }

  const gnd = t => t.filter(p => !p.active && !p.types.includes('Flying') && p.ability !== 'levitate').length;
  s += 0.045 * st.spikes.foe * gnd(foeAlive) - 0.045 * st.spikes.mine * gnd(myAlive);
  return s;
}

/** Blends Nash equilibrium and Quantal Response Equilibrium on a noise-free payoff matrix U[i][j]. */
function solveMatrix(U, nashW = 0.35, qreTemp = 5) {
  const m = U.length, n = U[0]?.length ?? 0;
  if (!m || !n) return { val: 0, rowScores: U.map(() => 0) };
  const rowPay = Array(m).fill(0), colPay = Array(n).fill(0), colCnt = Array(n).fill(0);
  let r = 0, c = 0;
  const ITERS = 20;
  for (let t = 0; t < ITERS; t++) {
    if (t > 0) {
      let br = 0, mv = -Infinity; for (let i = 0; i < m; i++) if (rowPay[i] > mv) { mv = rowPay[i]; br = i; } r = br;
      let bc = 0, nv = Infinity; for (let j = 0; j < n; j++) if (colPay[j] < nv) { nv = colPay[j]; bc = j; } c = bc;
    }
    colCnt[c]++;
    for (let i = 0; i < m; i++) rowPay[i] += U[i][c];
    for (let j = 0; j < n; j++) colPay[j] += U[r][j];
  }
  const p = new Array(m).fill(1 / m), q = new Array(n).fill(1 / n);
  const cVals = new Array(n), qRaw = new Array(n), rVals = new Array(m), pRaw = new Array(m);
  for (let it = 0; it < 12; it++) {
    let minC = Infinity;
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = 0; i < m; i++) s += p[i] * U[i][j];
      cVals[j] = s;
      if (s < minC) minC = s;
    }
    let qSum = 0;
    for (let j = 0; j < n; j++) {
      const w = Math.exp(clamp((minC - cVals[j]) * qreTemp, -15, 0));
      qRaw[j] = w;
      qSum += w;
    }
    for (let j = 0; j < n; j++) q[j] = 0.5 * q[j] + 0.5 * (qRaw[j] / qSum);
    let maxR = -Infinity;
    for (let i = 0; i < m; i++) {
      const row = U[i];
      let s = 0;
      for (let j = 0; j < n; j++) s += q[j] * row[j];
      rVals[i] = s;
      if (s > maxR) maxR = s;
    }
    let pSum = 0;
    for (let i = 0; i < m; i++) {
      const w = Math.exp(clamp((rVals[i] - maxR) * qreTemp, -15, 0));
      pRaw[i] = w;
      pSum += w;
    }
    for (let i = 0; i < m; i++) p[i] = 0.5 * p[i] + 0.5 * (pRaw[i] / pSum);
  }
  const qMix = qRaw;
  for (let j = 0; j < n; j++) qMix[j] = nashW * (colCnt[j] / ITERS) + (1 - nashW) * q[j];
  const rowScores = rVals;
  let val = -Infinity;
  for (let i = 0; i < m; i++) {
    const row = U[i];
    let s = 0;
    for (let j = 0; j < n; j++) s += qMix[j] * row[j];
    rowScores[i] = s;
    if (s > val) val = s;
  }
  return { val, rowScores };
}

function prunedActs(st, isFoe) {
  const acts = legalActs(isFoe ? st.foe : st.mine, isFoe);
  if (acts.length <= 4) return acts;
  const atk = (isFoe ? st.foe : st.mine).find(p => p.active && p.hp > 0);
  const def = (isFoe ? st.mine : st.foe).find(p => p.active && p.hp > 0);
  const attacks = [], statuses = [], switches = [];
  for (const a of acts) {
    if (a.type === 'switch') {
      const inn = (isFoe ? st.foe : st.mine)[a.idx];
      const sc = def ? bestHit(inn, def, st.weather) - bestHit(def, inn, st.weather) : inn.hp;
      switches.push({ a, sc });
    } else {
      const m = moveInfo(a.move);
      if (m.category === 'Status') statuses.push({ a, sc: 0 });
      else attacks.push({ a, sc: atk && def ? dmg(atk, def, a.move, st.weather) * moveAcc(a.move, st.weather) : 0 });
    }
  }
  attacks.sort((x, y) => y.sc - x.sc);
  switches.sort((x, y) => y.sc - x.sc);
  return [...attacks.slice(0, 2), ...statuses.slice(0, 1), ...switches.slice(0, 2)].map(x => x.a);
}

function buildBaseCov(st) {
  const cov = {};
  for (const p of st.mine) {
    cov[p.species] = {};
    for (const f of st.foe) {
      cov[p.species][f.species] = Math.min(1, bestHit(p, f, st.weather)) - Math.min(1, bestHit(f, p, st.weather))
        + (speedOf(p, st.weather) > speedOf(f, st.weather) ? 0.12 : -0.12);
    }
  }
  return cov;
}

function evalPair(st, ma, fa, depth, rootDepth, baseCov, cfg) {
  if (depth === rootDepth && ma.type === 'move') {
    const acc = moveAcc(ma.move, st.weather);
    if (acc > 0 && acc < 1) {
      const hitSt = simTurn(st, ma, fa, true), missSt = simTurn(st, ma, fa, false);
      const vHit = depth <= 1 || hitSt.mine.every(p => p.hp <= 0) || hitSt.foe.every(p => p.hp <= 0)
        ? evalSt(hitSt, baseCov) : search(hitSt, depth - 1, rootDepth, baseCov, cfg).val;
      const vMiss = depth <= 1 || missSt.mine.every(p => p.hp <= 0) || missSt.foe.every(p => p.hp <= 0)
        ? evalSt(missSt, baseCov) : search(missSt, depth - 1, rootDepth, baseCov, cfg).val;
      return acc * vHit + (1 - acc) * vMiss;
    }
  }
  const next = simTurn(st, ma, fa);
  if (depth <= 1 || next.mine.every(p => p.hp <= 0) || next.foe.every(p => p.hp <= 0)) return evalSt(next, baseCov);
  return search(next, depth - 1, rootDepth, baseCov, cfg).val;
}

function search(st, depth, rootDepth, baseCov, cfg) {
  const myActs = depth < rootDepth ? prunedActs(st, false) : legalActs(st.mine, false);
  const foeActs = depth < rootDepth ? prunedActs(st, true) : legalActs(st.foe, true);
  if (!myActs.length) return { val: evalSt(st, baseCov), rowScores: [] };
  if (!foeActs.length) return { val: evalSt(st, baseCov), rowScores: myActs.map(() => evalSt(st, baseCov)) };
  const U = myActs.map(ma => foeActs.map(fa => evalPair(st, ma, fa, depth, rootDepth, baseCov, cfg)));
  return solveMatrix(U, cfg.nashW, cfg.qreTemp);
}

/** Team preview using realistic Gen 3 opponent stat estimates. */
function scoreTeamsComp(view) {
  const match = Object.fromEntries(view.mine.map(p => {
    const pm = makeMon(p, false);
    return [p.species, view.foe.map(f => {
      const fm = makeMon(f, true);
      return Math.min(1, bestHit(pm, fm, null)) - Math.min(1, bestHit(fm, pm, null)) + (speedOf(pm, null) > speedOf(fm, null) ? 0.14 : 0);
    })];
  }));
  const avg = Object.fromEntries(Object.entries(match).map(([k, xs]) => [k, xs.reduce((a, b) => a + b, 0) / xs.length]));
  return view.legal.map(o => view.foe.reduce((s, _, i) => s + Math.max(...o.species.map(n => match[n][i])), 0) / view.foe.length
    + 0.5 * o.species.reduce((s, n) => s + avg[n], 0) / o.species.length + 0.3 * avg[o.species[0]]);
}

export function makeSearch({ name = 'Search Sage', depth = 2, nashW = 0.35, qreTemp = 5 } = {}) {
  const cfg = { depth, nashW, qreTemp };
  return {
    name,
    decide(view, { rng }) {
      if (view.phase === 'teampreview') return argmax(scoreTeamsComp(view), rng);
      const st = buildState(view);
      const baseCov = buildBaseCov(st);
      if (view.phase === 'switch') {
        const scores = view.legal.map(o => {
          const idx = st.mine.findIndex(p => p.species === o.species);
          const next = cloneState(st);
          doSwitch(next.mine, idx, next.spikes.mine);
          return search(next, Math.min(2, depth), depth, baseCov, cfg).val;
        });
        return argmax(scores, rng);
      }
      if (view.phase !== 'move') return 0;
      const myActs = view.legal.map(o => o.type === 'switch'
        ? { type: 'switch', idx: st.mine.findIndex(p => p.species === o.species), species: o.species }
        : { type: 'move', move: o.move });
      const foeActs = legalActs(st.foe, true);
      if (!foeActs.length) return 0;
      const myAlive = st.mine.filter(p => p.hp > 0).length;
      const foeAlive = st.foe.filter(p => p.hp > 0).length;
      const useDepth = myAlive <= 2 && foeAlive <= 2 ? depth + 1 : depth;
      const U = myActs.map(ma => foeActs.map(fa => evalPair(st, ma, fa, useDepth, useDepth, baseCov, cfg)));
      return argmax(solveMatrix(U, nashW, qreTemp).rowScores, rng);
    },
  };
}

export default makeSearch();
