import test from 'node:test';
import assert from 'node:assert/strict';
import { playMatch, rngFor } from '../src/engine.js';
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
