import test from 'node:test';
import assert from 'node:assert/strict';
import { POOL, SPECIES } from '../src/pool.js';
import { readFileSync } from 'node:fs';
import { PRNG } from '../src/dex.js';
import { SETS, TEAMS, team, checkTeam, parseSquad } from '../src/sets.js';
import { gen3 } from '../src/dex.js';

test('pool has 64 unique species, filed under the right generation', () => {
  assert.equal(new Set(SPECIES).size, 64);
  for (const g in POOL) for (const n of POOL[g]) {
    const num = gen3.species.get(n).num;
    assert.equal(num < 152 ? 1 : num < 252 ? 2 : 3, Number(g), n);
  }
});
test('the pool is in Pokedex order', () => {
  const nums = SPECIES.map(n => gen3.species.get(n).num);
  assert.deepEqual(nums, nums.toSorted((a, b) => a - b));
});
test('every starter set and team is legal', () => {
  assert.deepEqual(Object.keys(SETS).sort(), SPECIES.slice().sort());
  for (let i = 0; i < SPECIES.length; i += 6) assert.equal(checkTeam(team(SPECIES.slice(Math.min(i, SPECIES.length - 6)).slice(0, 6))), null);
  for (const t of Object.values(TEAMS)) assert.equal(checkTeam(team(t)), null);
});
test('outsiders, banned moves, duplicates and short teams are rejected', () => {
  const t = team(TEAMS.Kanto);
  assert.ok(checkTeam([...t.slice(0, 5), { ...t[5], species: 'Metagross', name: 'Metagross', ability: 'Clear Body', moves: ['Protect'] }]));
  assert.ok(checkTeam(team(['Camerupt', ...TEAMS.Kanto.slice(1)]).map((s, i) => i ? s : { ...s, moves: ['Swagger'] })));
  assert.ok(checkTeam([...t.slice(0, 5), t[0]]));
  assert.ok(checkTeam(t.slice(0, 5)));
});
test('random starter squads never repeat an item and stay legal', () => {
  const rng = new PRNG('1,2,3,4');
  for (let i = 0; i < 200; i++) {
    const names = SPECIES.slice(); rng.shuffle(names);
    const t = team(names.slice(0, 6));
    assert.equal(new Set(t.map(s => s.item)).size, 6, t.map(s => `${s.species} ${s.item}`).join());
    assert.equal(checkTeam(t), null);
  }
});
test('the item clause rejects a repeated item', () => {
  const t = team(TEAMS.Kanto); t[1].item = t[0].item;
  assert.match(checkTeam(t).join(), /item/i);
});
test('the example squad file is legal, and custom moves and items survive', () => {
  const t = parseSquad(readFileSync(new URL('../squads/example.txt', import.meta.url), 'utf8'));
  assert.equal(checkTeam(t), null);
  assert.equal(t[0].item, 'Salac Berry');
  assert.ok(t[0].moves.includes('Substitute'));
});
test('the setup squad file is legal', () => {
  const t = parseSquad(readFileSync(new URL('../squads/setup.txt', import.meta.url), 'utf8'));
  assert.equal(checkTeam(t), null);
});
