// Dedicated Boom & Setup house bot: opens with Explosion/sleep/screens, then sweeps with Belly Drum or Swords Dance.
import { gen3 } from '../src/dex.js';
import { damage, accuracy, speedOf, statsOf } from '../src/calc.js';
import { makeScorer, scoreTeams, argmax } from './heuristic.js';
import scout from '../data/scout.json' with { type: 'json' };

const BOOM = new Set(['explosion', 'selfdestruct']);
const SETUP = new Set(['bellydrum', 'swordsdance', 'dragondance', 'calmmind', 'bulkup']);
const SLEEP = new Set(['sleeppowder', 'hypnosis', 'spore', 'lovelykiss', 'sing']);
const hp = mon => Math.max(0.01, mon.hpPct / 100);
const moveIds = mon => mon.moves[0]?.id ? mon.moves.map(m => m.id) : [...new Set([...mon.moves, ...(scout[mon.species] ?? [])])].slice(0, 4);
const hasMove = (mon, set) => moveIds(mon).some(id => set.has(id));

function rawThreat(foe, target, view) {
  if (!foe) return 0;
  let best = 0;
  for (const id of moveIds(foe)) {
    const m = gen3.moves.get(id);
    if (m.selfdestruct) continue;
    const d = damage(foe, target, id, view);
    if (d > best) best = d;
  }
  return best;
}

function prioThreat(foe, target, view) {
  if (!foe) return 0;
  let best = 0;
  for (const id of moveIds(foe)) {
    const m = gen3.moves.get(id);
    if (m.priority > 0 && !(m.id === 'fakeout' && !foe.fresh)) {
      const d = damage(foe, target, id, view);
      if (d > best) best = d;
    }
  }
  return best;
}

function bestClean(a, b, view) {
  let best = 0;
  for (const id of moveIds(a)) {
    const m = gen3.moves.get(id);
    if (m.selfdestruct || (m.id === 'fakeout' && !a.fresh)) continue;
    const d = damage(a, b, id, view) * accuracy(id, view);
    if (d > best) best = d;
  }
  return best;
}

/** At team preview, pair 1-2 Explosion openers with 2-3 setup sweepers, leading with an opener. */
function scoreSetupTeams(view) {
  const base = scoreTeams(view);
  const boomers = new Set(view.mine.filter(p => hasMove(p, BOOM)).map(p => p.species));
  const sweepers = new Set(view.mine.filter(p => hasMove(p, SETUP) && !hasMove(p, BOOM)).map(p => p.species));
  if (!boomers.size || !sweepers.size) return base;
  return view.legal.map((o, i) => {
    const nBoom = o.species.filter(s => boomers.has(s)).length;
    const nSweep = o.species.filter(s => sweepers.has(s)).length;
    let bonus = 0;
    if (boomers.has(o.species[0])) bonus += 0.2;
    if (nBoom >= 1 && nBoom <= 2) bonus += 0.15;
    if (nSweep >= 2) bonus += 0.2;
    return base[i] + bonus;
  });
}

function makeSetupScorer(view) {
  const base = makeScorer(view);
  const me = view.mine.find(p => p.active), foe = view.foe.find(p => p.active);
  const myAlive = view.mine.filter(p => !p.fainted);
  const aliveSweepers = myAlive.filter(p => !p.active && hasMove(p, SETUP) && !hasMove(p, BOOM));
  const asleep = view.foe.some(p => p.status === 'slp' && !p.fainted);
  const foeAsleep = foe?.status === 'slp';
  const statusOk = foe && !foe.status && !foe.effects.includes('substitute');
  const faster = mon => !foe || speedOf(mon, view) > speedOf(foe, view);
  const maxHit = mon => foe ? (foeAsleep ? 0.2 : 1) * rawThreat(foe, mon, view) : 0;

  return function score(o) {
    let s = base(o);
    // Double-KO forced switch (foe is unknown): pick a healthy bulky opener or sweeper.
    if (view.phase === 'switch' && !foe && o.type === 'switch') {
      const inn = view.mine.find(p => p.species === o.species);
      const isBoomer = hasMove(inn, BOOM);
      return (isBoomer ? 10 : 0) + 12 * hp(inn) + (statsOf(inn).def + statsOf(inn).spd) / 60;
    }
    if (!foe) return s;

    // Forced switch against a known active foe: bring in a sweeper with a safe setup window, or a clean attacker.
    if (view.phase === 'switch' && o.type === 'switch') {
      const inn = view.mine.find(p => p.species === o.species);
      const t = maxHit(inn), inFast = faster(inn);
      const isSweeper = hasMove(inn, SETUP) && !hasMove(inn, BOOM);
      if (isSweeper) {
        const hasDrum = moveIds(inn).includes('bellydrum');
        const safeWindow = foeAsleep || (hasDrum ? t < hp(inn) - 0.54 : t < hp(inn) * 0.4);
        if (safeWindow) s += 35;
        else if (!inFast && t >= hp(inn) * 0.85) s -= 35;
      }
      return s;
    }

    if (!me) return s;
    const myMoves = moveIds(me);
    const isBoomer = hasMove(me, BOOM);
    const isSweeper = hasMove(me, SETUP);
    const atkBoost = me.boosts.atk ?? 0, spaBoost = me.boosts.spa ?? 0;
    const boosted = atkBoost >= 2 || spaBoost >= 2;
    const hasSub = me.effects.includes('substitute');
    const maxD = maxHit(me);
    const prioD = foeAsleep ? 0 : prioThreat(foe, me, view);
    const clean = bestClean(me, foe, view);
    const cleanKO = faster(me) && clean >= hp(foe) * 0.96;

    // Never pass up a clean faster KO to click a setup move or Explosion.
    if (cleanKO && o.type === 'move') {
      const m = gen3.moves.get(o.move), acc = accuracy(o.move, view);
      if (m.category !== 'Status' && !m.selfdestruct) {
        const raw = damage(me, foe, o.move, view);
        if (raw * 0.918 >= hp(foe)) return 170 + (acc === 1 ? 20 : 10 * acc);
        if (raw * acc >= hp(foe) * 0.96) return 155 + 10 * acc;
      }
    }

    // Sweep mode: keep boosts and take guaranteed KOs.
    if (boosted) {
      if (o.type === 'switch') return s - 60;
      const m = gen3.moves.get(o.move);
      if (SETUP.has(m.id)) return -35;
      if (m.category !== 'Status' && !m.selfdestruct) {
        const raw = damage(me, foe, o.move, view), acc = accuracy(o.move, view);
        if (raw * 0.918 >= hp(foe) && acc === 1) s += 40;
      }
      return s;
    }

    if (o.type === 'switch') return s;
    const m = gen3.moves.get(o.move), acc = accuracy(o.move, view);

    // Safety: never explode on the last Pokemon.
    if (BOOM.has(m.id) && myAlive.length === 1) return -99;

    // Opener / Boomer logic: screen/sleep when we don't already 2HKO, and explode to break walls or when low HP.
    if (isBoomer && aliveSweepers.length > 0) {
      const foeStats = statsOf(foe);
      const can2HKO = clean >= hp(foe) * 0.5 && (faster(me) || maxD < hp(me) * 0.45);
      if (m.id === 'lightscreen' && me.fresh && !can2HKO && (faster(me) || maxD < hp(me) * 0.85) && foeStats.spa >= foeStats.atk) return 82;
      if (m.id === 'reflect' && me.fresh && !can2HKO && (faster(me) || maxD < hp(me) * 0.85) && foeStats.atk >= foeStats.spa) return 82;
      if (SLEEP.has(m.id) && statusOk && !asleep && !['insomnia', 'vitalspirit'].includes(foe.ability) && !can2HKO && (faster(me) || maxD < hp(me) * 0.85)) {
        return 100 * acc;
      }
      if (BOOM.has(m.id)) {
        const boomDmg = damage(me, foe, o.move, view);
        if (!boomDmg) return -99;
        if (!faster(me) && maxD >= hp(me) * 0.92 && !foeAsleep) return -40;
        // Explode when low HP for big value, or when walled/losing the 1v1 and Explosion gets a KO or huge chunk.
        if (hp(me) < 0.48 && boomDmg >= hp(foe) * 0.55) return 115;
        if (!can2HKO && boomDmg >= hp(foe) * 0.88) return 110;
      }
    }

    // Sweeper logic: Substitute -> Belly Drum (Salac), Sleep -> Setup, or safe Belly Drum / Swords Dance.
    if (isSweeper) {
      const hasDrum = myMoves.includes('bellydrum');
      const hasSalac = me.item === 'salacberry';
      if (m.id === 'substitute' && hasDrum && hasSalac && !hasSub && hp(me) > 0.75) {
        if (foeAsleep || (faster(me) && maxD < 0.5 && prioD < 0.25)) return 135;
      }
      if (m.id === 'bellydrum') {
        if (atkBoost >= 4 || hp(me) <= 0.51) return -30;
        const afterDrum = hp(me) - 0.5;
        const hitsSalac = hasSalac && hp(me) <= 0.76;
        const safeThisTurn = hasSub || foeAsleep || (maxD < afterDrum - 0.05);
        const safePrio = hasSub || foeAsleep || prioD < Math.max(0.01, afterDrum - (hasSub ? 0 : maxD)) * 0.9;
        // Also require that we will outspeed after drumming (or have Sub/sleep), otherwise don't suicide!
        const fastAfter = hasSub || foeAsleep || faster(me) || (hitsSalac && speedOf(me, view) * 1.5 > speedOf(foe, view));
        if (safeThisTurn && safePrio && fastAfter) return hitsSalac ? 155 : 128;
        return -25; // override Hank's unsafe Belly Drum score
      }
      if (SLEEP.has(m.id) && statusOk && !asleep && !['insomnia', 'vitalspirit'].includes(foe.ability)) {
        if (faster(me) || maxD < hp(me) * 0.85) return 112 * acc;
      }
      if (m.id === 'swordsdance' || m.id === 'dragondance' || m.id === 'bulkup' || m.id === 'calmmind') {
        const cur = m.id === 'calmmind' ? spaBoost : atkBoost;
        if (cur < 2) {
          if (foeAsleep || hasSub) return 120 - 15 * cur;
          if (maxD < hp(me) * (faster(me) ? 0.4 : 0.34) && clean < hp(foe) * 0.55) return 92 - 15 * cur;
        }
      }
    }

    return s;
  };
}

export default {
  name: 'Setup Sam',
  decide: (view, { rng }) => argmax(view.phase === 'teampreview' ? scoreSetupTeams(view) : view.legal.map(makeSetupScorer(view)), rng),
};
