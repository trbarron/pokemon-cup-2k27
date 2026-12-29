import test from 'node:test';
import assert from 'node:assert/strict';
import { playMatch, rngFor } from '../src/engine.js';
import { PRNG } from '../src/dex.js';
import { SETS, TEAMS, team } from '../src/sets.js';
import random from '../bots/random.js';
import heuristic from '../bots/heuristic.js';
import maxdamage from '../bots/maxdamage.js';
import search from '../bots/search.js';
import { damage } from '../src/calc.js';

const teams = () => [team(TEAMS.Kanto), team(TEAMS.Power)];
/** Records what side 0 sees while playing a fixed policy. */
async function watch(foeTeam, probe) {
  const seen = [];
  const spy = { name: 'spy', decide(view, ctx) { seen.push(probe(view, ctx)); return 0; } };
  await playMatch({ seed: '9,9,9,9', teams: [team(TEAMS.Kanto), foeTeam], bots: [spy, { name: 'first', decide: () => 0 }] });
  return seen;
}

test('the same seed replays the same match', async () => {
  const run = () => playMatch({ seed: '1,2,3,4', teams: teams(), bots: [heuristic, random], keepLog: true });
  const clean = r => r.log.filter(l => !l.startsWith('|t:|'));
  assert.deepEqual(clean(await run()), clean(await run()));
});
test('random bots never produce an illegal choice', async () => {
  for (let i = 0; i < 40; i++) {
    const r = await playMatch({ seed: `3,1,4,${i}`, teams: teams(), bots: [random, random] });
    for (const s of r.stats) { assert.equal(s.invalid, 0, s.lastInvalid); assert.equal(s.errors, 0, s.lastError); assert.ok(s.maxLegal <= 60); }
  }
});
test('the view hides unrevealed moves, items, stats and exact HP', async () => {
  const views = await watch(team(TEAMS.Power), v => structuredClone(v));
  const first = views.find(v => v.phase === 'move');
  assert.equal(first.foe.length, 6);
  for (const p of first.foe) {
    assert.equal(p.brought, p.active ? true : null);
    assert.deepEqual(p.moves, []); assert.equal(p.item, null);
    for (const k of ['stats', 'hp', 'maxhp']) assert.ok(!(k in p), k);
  }
  assert.ok(views.at(-1).foe.some(p => p.moves.length), 'used moves should become visible');
});
test('the sandbox does not depend on hidden parts of the opposing set', async () => {
  const other = team(TEAMS.Power).map(s => ({ ...s, item: 'Lum Berry', nature: 'Serious', moves: [s.moves[0], 'Toxic', 'Rest'] }));
  const probe = (v, ctx) => v.phase === 'move' && v.turn === 1 ? JSON.stringify(ctx.sandbox().foeView) : null;
  const a = await watch(team(TEAMS.Power), probe), b = await watch(other, probe);
  assert.ok(a.find(Boolean));
  assert.equal(a.find(Boolean), b.find(Boolean));
});
test('unseen picks stay hidden from the view and the sandbox', async () => {
  const run = async back => {
    let seen;
    const foe = { name: 'f', decide: v => v.phase === 'teampreview' ? v.legal.findIndex(o => o.choice === `team 1${back}`) : 0 };
    const spy = { name: 's', decide(v, ctx) {
      if (v.phase === 'move' && !seen) { const b = ctx.sandbox(); seen = JSON.stringify([v, b.foeView, b.step(v.legal[0].choice, b.foeView.legal[0].choice)]); }
      return 0;
    } };
    const r = await playMatch({ seed: '4,4,4,4', teams: teams(), bots: [spy, foe] });
    assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
    assert.deepEqual(r.picked[1].length, 4);
    return [seen, r.picked[1].join()];
  };
  const [a, picksA] = await run('234'), [b, picksB] = await run('356');
  assert.notEqual(picksA, picksB);
  assert.equal(a, b);
});
test('using the sandbox leaves the real match unchanged', async () => {
  const quiet = { name: 'q', decide: () => 0 };
  const noisy = { name: 'n', decide(v, ctx) { if (v.phase === 'move') { const b = ctx.sandbox(); b.step(v.legal[0].choice, b.foeView.legal[0].choice); } return 0; } };
  const run = b => playMatch({ seed: '2,7,1,8', teams: teams(), bots: [b, quiet], keepLog: true });
  const clean = r => r.log.filter(l => !l.startsWith('|t:|'));
  assert.deepEqual(clean(await run(quiet)), clean(await run(noisy)));
});
test('a crashing bot forfeits its choice, not the match', async () => {
  const r = await playMatch({ seed: '1,1,1,1', teams: teams(), bots: [{ name: 'x', decide() { throw new Error('boom'); } }, heuristic] });
  assert.ok(r.stats[0].errors > 0); assert.ok([0, 1, -1].includes(r.winner));
});
test('search finishes a match without errors', async () => {
  const r = await playMatch({ seed: '5,5,5,5', teams: teams(), bots: [search, heuristic] });
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError); assert.equal(r.stats[0].invalid, 0, r.stats[0].lastInvalid);
});
test('every house bot gives the same answer to the same view', async () => {
  for (const bot of [random, maxdamage, heuristic, search]) {
    const twice = { name: 'twice', async decide(view, ctx) {
      const again = rngFor(view), first = await bot.decide(view, ctx);
      const real = ctx.sandbox;
      assert.equal(first, await bot.decide(structuredClone(view), { rng: again, sandbox: () => real(again) }), bot.name);
      return first;
    } };
    const r = await playMatch({ seed: '6,2,8,3', teams: teams(), bots: [twice, maxdamage] });
    assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
  }
});
test('nicknames do not affect a match', async () => {
  const [a, b] = teams();
  const run = t => playMatch({ seed: '8,1,8,1', teams: [t, b], bots: [heuristic, heuristic], keepLog: true });
  const clean = r => r.log.filter(l => !l.startsWith('|t:|'));
  assert.deepEqual(clean(await run(a)), clean(await run(a.map((s, i) => ({ ...s, name: `Nick ${i}` })))));
});
const withHiddenPower = type => {
  const [lead, ...rest] = team(['Electabuzz', 'Nidoking', 'Arcanine', 'Lapras', 'Hypno', 'Scyther']);
  return [{ ...lead, moves: [`Hidden Power ${type}`, 'Thunderbolt', 'Ice Punch', 'Cross Chop'] }, ...rest];
};
test('a bot sees the type of its own Hidden Power, and the choice works', async () => {
  const seen = [], used = [];
  const own = { name: 'own', decide(view) {
    const me = view.mine.find(p => p.active);
    if (view.phase !== 'move' || me?.species !== 'Electabuzz') return 0;
    seen.push(me.moves[0].id, view.legal[0].move);
    used.push(damage(me, view.foe.find(p => p.active), view.legal[0].move, view));
    return 0;
  } };
  const r = await playMatch({ seed: '9,9,9,9', teams: [withHiddenPower('Grass'), team(['Quagsire', 'Lapras', 'Hypno', 'Scyther', 'Arcanine', 'Pinsir'])], bots: [own, { name: 'first', decide: () => 0 }], keepLog: true });
  assert.ok(seen.length && seen.every(id => id === 'hiddenpowergrass'), seen.join());
  assert.ok(used[0] > 0.5, `${used[0]} against Quagsire`);
  assert.equal(r.stats[0].invalid + r.stats[0].errors, 0);
  assert.ok(r.log.some(l => l.startsWith('|-supereffective|p2a: Quagsire')));
});
test('the type of an opposing Hidden Power stays hidden from the view, the fallback and the sandbox', async () => {
  const probe = (view, { sandbox, foeFallback }) => {
    if (view.phase !== 'move') return null;
    const box = sandbox();
    const hit = box.step(view.legal[0].choice, box.foeView.legal[0].choice, '5,6,7,8');
    return { view, fallback: foeFallback(), foe: box.foeView, hit };
  };
  // Clefable uses Calm Mind and takes the same damage from the two types, so only a leak can make a difference.
  const run = async type => {
    const seen = [], spy = { name: 'spy', decide(view, ctx) { if (seen.length < 3) { const s = probe(view, ctx); if (s) seen.push(s); } return 0; } };
    await playMatch({ seed: '9,9,9,9', maxTurns: 4, teams: [team(['Clefable', 'Lapras', 'Hypno', 'Scyther', 'Arcanine', 'Pinsir']), withHiddenPower(type)], bots: [spy, { name: 'first', decide: () => 0 }] });
    return JSON.parse(JSON.stringify(seen));
  };
  const water = await run('Water'), psychic = await run('Psychic');
  assert.deepEqual(water[1].view.foe.find(p => p.active).moves, ['hiddenpower']);
  assert.equal(water[1].fallback.move, 'hiddenpower');
  assert.deepEqual(water, psychic);
});
test('Hidden Power Fire uses legal Gen 3 IVs in battle even when IVs are omitted', async () => {
  let spe = null;
  const watch = { name: 'watch', decide(view) { if (spe === null) spe = view.mine.find(p => p.species === 'Raichu').stats.spe; return 0; } };
  const squad = team(TEAMS.Kanto);
  squad[3] = { ...squad[3], moves: ['Thunderbolt', 'Hidden Power Fire', 'Thunder Wave', 'Brick Break'] };
  await playMatch({ seed: '1,2,3,4', maxTurns: 1, teams: [squad, team(TEAMS.Power)], bots: [watch, { name: 'first', decide: () => 0 }] });
  assert.equal(spe, 327); // Timid 252 Spe Raichu with 30 Spe IV, not illegal 31 Spe IV (328)
});
test('a guess replaces the hidden data only, and never shows whether it is correct', async () => {
  // The two real squads look the same in the battle. In one, a Choice Band locks the first move.
  const squad = item => team(TEAMS.Kanto).map((s, i) => i ? s : { ...s, species: 'Pinsir', name: 'Pinsir', item, ability: 'Hyper Cutter', moves: ['Swords Dance', 'Rock Slide', 'Return', 'Earthquake'] })
    .filter((s, i, all) => all.findIndex(x => x.species === s.species) === i);
  const own = { Pinsir: { item: 'choiceband', nature: 'Adamant', evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 }, moves: ['hiddenpowerbug', 'return'] }, Raichu: { brought: false }, Blastoise: { brought: true, item: 'leftovers', ability: 'Torrent' } };
  const probe = async (item, back) => {
    const seen = [];
    const foe = { name: 'foe', decide: v => v.phase === 'teampreview' ? v.legal.findIndex(o => o.species[0] === 'Pinsir' && o.species.includes(back)) : 0 };
    const spy = { name: 'spy', decide(v, ctx) {
      if (v.phase === 'move' && v.turn <= 2) for (const guess of [undefined, own, { Pinsir: { item: 'leftovers' } }]) {
        const box = ctx.sandbox(new PRNG('1,2,3,4'), guess), last = box.foeView.legal.at(-1);
        seen.push(box.foeView, box.step(v.legal[0].choice, last.choice, '5,6,7,8'), box.after(v.legal[0].choice, last.choice, '5,6,7,8').foeView);
      }
      return 0;
    } };
    const tank = team(TEAMS.Kanto).map((s, i) => i ? s : { ...s, species: 'Blastoise', name: 'Blastoise', item: 'Leftovers', ability: 'Torrent', moves: ['Splash'] }).filter((s, i, all) => all.findIndex(x => x.species === s.species) === i);
    const r = await playMatch({ seed: '10,11,12,13', maxTurns: 2, teams: [tank, squad(item)], bots: [spy, foe] });
    assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
    return seen;
  };
  const [band, lum] = [await probe('Choice Band', 'Raichu'), await probe('Lum Berry', 'Blastoise')];
  assert.equal(band.length, 18);
  assert.deepEqual(band, lum);
  const at = (view, name) => view.mine.find(p => p.species === name), first = band[3], second = band[12];
  assert.deepEqual([at(first, 'Pinsir').item, at(first, 'Pinsir').moves.map(m => m.id).slice(0, 2)], ['choiceband', ['hiddenpowerbug', 'return']]);
  assert.ok(at(first, 'Pinsir').stats.atk > at(band[0], 'Pinsir').stats.atk);
  assert.ok(at(first, 'Blastoise')); assert.ok(!at(first, 'Raichu'));
  assert.equal(at(first, 'Blastoise').item, 'leftovers');
  assert.equal(second.legal.filter(o => o.type === 'move').length, 1, 'a guessed Choice Band locks the move that it used');
  assert.ok(band[9].legal.filter(o => o.type === 'move').length > 1);
});
test('sandbox resets baseStoredStats.hp and substitute HP on seen foes', async () => {
  // Both spreads have identical Speed and round to 76% public HP after Substitute against Splash,
  // while differing in secret max HP / substitute HP (95 vs 80).
  const makeFoe = evs => team(TEAMS.Kanto).map((s, i) => i ? s : { ...s, evs, moves: ['Substitute', 'Flamethrower', 'Return', 'Crunch'] });
  const spyTeam = team(TEAMS.Power).map((s, i) => i ? s : { ...s, moves: ['Splash'] });
  const probe = async foeTeam => {
    let out = null;
    const foe = { name: 'foe', decide: v => v.phase === 'teampreview' ? 0 : v.turn === 1 ? v.legal.findIndex(o => o.move === 'substitute') : 0 };
    const spy = { name: 'spy', decide(v, ctx) {
      if (v.phase === 'move' && v.turn === 2 && !out) {
        const box = ctx.sandbox(new PRNG('1,2,3,4'));
        out = JSON.stringify([box.foeView.mine[0].stats, box.step(v.legal[0].choice, box.foeView.legal[0].choice, '1,2,3,4').foe]);
      }
      return 0;
    } };
    const r = await playMatch({ seed: '10,11,12,13', maxTurns: 3, teams: [spyTeam, foeTeam], bots: [spy, foe] });
    assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
    return out;
  };
  const a = await probe(makeFoe({ hp: 248, atk: 0, def: 0, spa: 0, spd: 8, spe: 252 }));
  const b = await probe(makeFoe({ hp: 0, atk: 0, def: 0, spa: 252, spd: 4, spe: 252 }));
  assert.ok(a);
  assert.equal(a, b);
});
test('calling sandbox() multiple times per decision uses independent seeds and leaves the match unchanged', async () => {
  const quiet = { name: 'q', decide: () => 0 };
  let checked = false;
  const multi = { name: 'm', decide(v, ctx) {
    if (v.phase === 'move' && !checked) {
      checked = true;
      const a1 = ctx.sandbox(new PRNG('1,2,3,4'));
      const a2 = ctx.sandbox(new PRNG('1,2,3,4'));
      const b = ctx.sandbox(new PRNG('9,8,7,6'));
      assert.deepEqual(a1.foeView, a2.foeView);
      assert.notDeepEqual(a1.foeView, b.foeView);
      assert.deepEqual(
        a1.step(v.legal[0].choice, a1.foeView.legal[0].choice, '5,6,7,8'),
        a2.step(v.legal[0].choice, a2.foeView.legal[0].choice, '5,6,7,8'),
      );
      assert.ok(b.step(v.legal[0].choice, b.foeView.legal[0].choice, '5,6,7,8'));
    }
    return 0;
  } };
  const run = b => playMatch({ seed: '2,7,1,8', teams: teams(), bots: [b, quiet], keepLog: true });
  const clean = r => r.log.filter(l => !l.startsWith('|t:|'));
  const [rq, rm] = [await run(quiet), await run(multi)];
  assert.ok(checked);
  assert.equal(rm.stats[0].errors, 0, rm.stats[0].lastError);
  assert.deepEqual(clean(rq), clean(rm));
});
test('playMatch opens bots concurrently and closes an opened bot if its sibling fails to open', async () => {
  let started = 0, release;
  const bothStarted = new Promise(r => { release = r; });
  const makeBarrier = () => ({
    name: 'b',
    async open() {
      if (++started === 2) release();
      await Promise.race([bothStarted, new Promise((_, bad) => setTimeout(() => bad(new Error('open did not run in parallel')), 500))]);
      return { name: 'b', decide: () => 0 };
    },
  });
  const ok = await playMatch({ seed: '1,2,3,4', maxTurns: 1, teams: teams(), bots: [makeBarrier(), makeBarrier()] });
  assert.equal(started, 2);
  assert.equal(ok.stats[0].errors + ok.stats[1].errors, 0);

  let closed = false;
  const opener = { name: 'ok', async open() { return { name: 'ok', decide: () => 0, close() { closed = true; } }; } };
  const broken = { name: 'bad', async open() { throw new Error('boom open'); } };
  await assert.rejects(playMatch({ seed: '1,2,3,4', teams: teams(), bots: [opener, broken] }), /boom open/);
  assert.equal(closed, true);
});
test('lazy history() returns identical events whether called every turn or only from turn 3', async () => {
  const collect = async fromTurn => {
    let seen = null;
    const bot = { name: 'h', decide(v, ctx) {
      if (v.turn >= fromTurn) seen = ctx.history();
      return 0;
    } };
    const r = await playMatch({ seed: '3,1,4,1', maxTurns: 5, teams: teams(), bots: [bot, maxdamage] });
    assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
    return seen;
  };
  const eager = await collect(0), lazy = await collect(3);
  assert.ok(Array.isArray(lazy) && lazy.length > 0);
  assert.deepEqual(lazy, eager);
});
test('heal reveals like Water Absorb and Shell Bell belong to the healed Pokemon, not [of]', async () => {
  const a = team(['Blastoise', 'Arcanine', 'Raichu', 'Pinsir', 'Nidoqueen', 'Pidgeot']);
  const b = team(['Quagsire', 'Dewgong', 'Lanturn', 'Meditite', 'Omastar', 'Kangaskhan']);
  a[0] = { ...a[0], item: 'Mystic Water' };
  b[0] = { ...b[0], item: 'Shell Bell', ability: 'Water Absorb' };
  let seenQuag = null, seenBlastoiseFromFoe = null;
  const spy = { name: 'spy', decide(v) {
    if (v.phase === 'move' && v.turn === 1) return v.legal.findIndex(o => o.move === 'icebeam');
    if (v.phase === 'move' && v.turn === 2) return v.legal.findIndex(o => o.move === 'surf');
    if (v.phase === 'move' && v.turn === 3) seenQuag = v.foe.find(p => p.species === 'Quagsire');
    return 0;
  } };
  const foe = { name: 'foe', decide(v) {
    if (v.phase === 'move' && v.turn === 3) seenBlastoiseFromFoe = v.foe.find(p => p.species === 'Blastoise');
    return 0;
  } };
  await playMatch({ seed: '1,2,3,4', maxTurns: 4, teams: [a, b], bots: [spy, foe] });
  assert.equal(seenQuag?.ability, 'waterabsorb');
  assert.equal(seenQuag?.item, 'shellbell');
  assert.equal(seenBlastoiseFromFoe?.ability, 'torrent');
  assert.equal(seenBlastoiseFromFoe?.item, null);
});
