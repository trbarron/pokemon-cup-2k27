import test from 'node:test';
import assert from 'node:assert/strict';
import { POOL, RULES, SPECIES } from '../src/pool.js';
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
test('every place that gives the rules version agrees', () => {
  const { version, date } = RULES, read = p => readFileSync(p, 'utf8'), rules = read('RULES.md');
  assert.ok(rules.includes(`**Rules version ${version}, ${date}.**`), 'the top of RULES.md');
  const newest = /^\| \[(\d+)\]\(.*\/rules-v(\d+)\/RULES\.md\) \| ([^|]+) \|/m.exec(rules);
  assert.deepEqual(newest.slice(1), [String(version), String(version), date], 'the first row of "Versions"');
  for (const p of ['python/pokemoncup.py', 'docs/writing-a-bot.md', 'bots/StarterStan.py', 'bots/SweeperSue.py']) assert.match(read(p), new RegExp(`^RULES_VERSION = ${version}\\b`, 'm'), p);
  const poster = read('docs/infographic.html');
  assert.ok(poster.includes(`Rules version ${version} · ${date}`) && poster.includes(`/tree/rules-v${version}<`), 'run scripts/build-infographic.js');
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
test('checkTeam applies Gen 3 Hidden Power IVs, keeps valid custom IVs and rejects mismatches', () => {
  const fire = team(TEAMS.Kanto);
  fire[3] = { ...fire[3], moves: ['Thunderbolt', 'Hidden Power Fire', 'Thunder Wave', 'Brick Break'] };
  assert.equal(checkTeam(fire), null);
  assert.deepEqual(fire[3].ivs, { hp: 31, atk: 30, def: 31, spa: 30, spd: 31, spe: 30 });

  const customGrass = team(TEAMS.Kanto);
  customGrass[3] = { ...customGrass[3], ivs: { hp: 31, atk: 2, def: 31, spa: 30, spd: 31, spe: 31 }, moves: ['Thunderbolt', 'Hidden Power Grass', 'Thunder Wave', 'Brick Break'] };
  assert.equal(checkTeam(customGrass), null);
  assert.deepEqual(customGrass[3].ivs, { hp: 31, atk: 2, def: 31, spa: 30, spd: 31, spe: 31 });

  const bad = team(TEAMS.Kanto);
  const badIvs = { hp: 31, atk: 30, def: 31, spa: 30, spd: 31, spe: 30 };
  bad[3] = { ...bad[3], ivs: { ...badIvs }, moves: ['Thunderbolt', 'Hidden Power Grass', 'Thunder Wave', 'Brick Break'] };
  assert.ok(checkTeam(bad));
  assert.deepEqual(bad[3].ivs, badIvs);
});
test('scout.json and gamedata.json contain 4 valid unique scout moves and deduplicated learnsets', () => {
  const scout = JSON.parse(readFileSync(new URL('../data/scout.json', import.meta.url), 'utf8'));
  const gamedata = JSON.parse(readFileSync(new URL('../python/gamedata.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(scout).sort(), SPECIES.slice().sort());
  assert.deepEqual(gamedata.scout, scout);
  for (const name of SPECIES) {
    const picks = scout[name];
    assert.equal(picks.length, 4, `${name}: ${picks}`);
    assert.equal(new Set(picks).size, 4, `${name}: duplicate scout move`);
    for (const id of picks) {
      const m = gen3.moves.get(id);
      assert.ok(m.exists, `${name}: unknown move ${id}`);
      assert.notEqual(m.category, 'Status', `${name}: status move ${id}`);
      assert.ok(!m.selfdestruct, `${name}: selfdestruct move ${id}`);
      assert.ok(m.accuracy === true || m.accuracy >= 70, `${name}: inaccurate move ${id}`);
      assert.notEqual(id, 'volttackle', `${name}: volttackle should be excluded`);
    }
    const moves = gamedata.species[name].moves;
    assert.equal(new Set(moves).size, moves.length, `${name}: duplicate move in gamedata learnset`);
  }
  assert.ok(!scout.Electabuzz.includes('doubleedge') && !scout.Electabuzz.includes('return'));
  assert.ok(scout.Raichu.includes('thunderbolt'));
  assert.equal(scout.Electrode.length, 4);
  assert.equal(scout.Rapidash.length, 4);
  assert.ok(scout.Azumarill.includes('brickbreak'));
  assert.ok(scout.Meditite.includes('brickbreak'));
});
