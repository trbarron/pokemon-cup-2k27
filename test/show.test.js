import test from 'node:test';
import assert from 'node:assert/strict';
import { playMatch } from '../src/engine.js';
import { schedule, standings } from '../src/organizer.js';
import { PRNG } from '../src/dex.js';
import { SPECIES, TEAMS, team } from '../src/sets.js';
import { readLog } from '../src/show/events.js';
import { planShow, suspense } from '../src/show/plan.js';
import { buildShow, embed } from '../src/show/build.js';
import heuristic from '../bots/heuristic.js';
import random from '../bots/random.js';

const squads = i => { const r = new PRNG(`2,4,6,${i}`); return [0, 1].map(() => { const a = SPECIES.slice(); r.shuffle(a); return team(a.slice(0, 6)); }); };
const clean = { bad: [0, 0], timeouts: [0, 0] };

test('the steps of a game lead to its real result', async () => {
  for (let i = 0; i < 40; i++) {
    const r = await playMatch({ seed: `5,6,7,${i}`, teams: squads(i), bots: [heuristic, i % 2 ? random : heuristic], keepLog: true });
    const steps = readLog(r.log), fainted = [0, 1].map(s => steps.filter(x => x.k === 'faint' && x.s === s).length);
    assert.deepEqual(fainted, r.left.map(l => 4 - Math.floor(l)));
    assert.equal(steps.findLast(x => x.k === 'turn').n, r.capped ? r.turns + 1 : r.turns);
    const active = [null, null];
    for (const x of steps) {
      if (x.k === 'in') { assert.ok(r.picked[x.s].includes(x.p)); active[x.s] = x.p; }
      if (x.k === 'hp' || x.k === 'in') assert.ok(x.hp >= 0 && x.hp <= 100, JSON.stringify(x));
      if (x.x) assert.doesNotMatch(x.x, /undefined|null|NaN|\[|\|/, x.x);
      if (x.s !== undefined) assert.ok(active[x.s], `step before a Pokemon is out: ${JSON.stringify(x)}`);
    }
  }
});
test('the show has every game once, in full rounds, and delays the decision', () => {
  const rng = new PRNG('3,3,3,1'), games = schedule(5, 10);
  // Entry 0 is far ahead, so the plain order decides the cup early.
  const records = new Map(games.map(g => [g.id, { id: g.id, winner: g.sides.includes(0) && rng.random(10) < 8 ? g.sides.indexOf(0) : rng.random(2), turns: 9, left: [1, 0], ...clean }]));
  const points = (g, side) => +(records.get(g.id).winner === side);
  const rounds = planShow(games, 5, records);
  assert.deepEqual(rounds.flat().map(g => g.id).sort(), games.map(g => g.id).sort());
  for (const r of rounds) assert.equal(new Set(r.map(g => g.id.slice(0, 3))).size, 10);
  assert.ok(suspense(rounds.flat(), 5, points).decided >= suspense(games, 5, points).decided);
  assert.ok(rounds.at(-1).at(-1).full);
  assert.deepEqual(planShow(games, 5, records), rounds);
  // A game that was lost by crashing has no battle, so it is never shown in full.
  for (const r of records.values()) if (r.id.endsWith('-3')) r.forfeit = 1 - r.winner;
  assert.ok(planShow(games, 5, records).flat().every(g => !g.full || !g.id.endsWith('-3')));
});
test('names cannot break out of the page', async () => {
  const nasty = '</script><img src=x onerror=alert(1)>';
  assert.doesNotMatch(embed({ nasty }), /[<>]/);
  const games = schedule(2, 2), names = ['Ann1', 'Bob1'], squad = team(TEAMS.Kanto), records = new Map();
  const cup = { name: nasty, entries: names.map(name => ({ name, author: nasty, squad })) };
  const replay = async g => { const result = await playMatch({ seed: `1,1,1,${g.id.at(-1)}`, teams: [squad, squad], bots: [heuristic, random], keepLog: true });
    const record = { id: g.id, winner: result.winner < 0 ? null : result.winner, turns: result.turns, picked: result.picked, ...clean }; records.set(g.id, record); return { result, record }; };
  for (const g of games) await replay(g);
  const html = await buildShow({ cup, games, table: standings(names, games, records), replay });
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /https?:\/\/(?!www\.w3\.org)/); // one file, nothing loaded from elsewhere
});
