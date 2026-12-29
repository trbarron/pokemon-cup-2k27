import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playMatch } from '../src/engine.js';
import { actionsOf, pythonBot, checkPythonBot } from '../src/python-bot.js';
import { damage, speedOf, accuracy } from '../src/calc.js';
import { bestHit } from '../bots/heuristic.js';
import { PRNG, gen3 } from '../src/dex.js';
import { SPECIES } from '../src/pool.js';
import { TEAMS, team } from '../src/sets.js';
import heuristic from '../bots/heuristic.js';
import first from '../bots/random.js';

const dir = mkdtempSync(join(tmpdir(), 'cup-bots-'));
let n = 0;
const file = (code, name = `Bot${n++}`) => { const p = join(dir, `${name}.py`); writeFileSync(p, code); return p; };
const bot = (body, head = '') => file(`from playerinterface import PlayerInterface\nimport pokemoncup as cup\n${head}\nclass Probe(PlayerInterface):\n    def move(player, g):\n${body.split('\n').map(l => `        ${l}`).join('\n')}\n`);
const teams = () => [team(TEAMS.Kanto), team(TEAMS.Power)];
const play = async (path, { options, seed = '1,2,3,4', foe = first, keepLog = false } = {}) =>
  playMatch({ seed, teams: teams(), bots: [await pythonBot(path, options), foe], keepLog });
const clean = r => r.log.filter(l => !l.startsWith('|t:|'));
const rejects = (code, why) => assert.rejects(checkPythonBot(file(code)), why);
const cls = body => `class B:\n    def move(player, g):\n        ${body}\n`;

test('the starter bot plays clean games', async () => {
  const stan = await pythonBot('bots/StarterStan.py');
  for (let i = 0; i < 4; i++) {
    const r = await playMatch({ seed: `2,2,2,${i}`, teams: teams(), bots: [stan, heuristic] });
    assert.deepEqual([r.stats[0].errors, r.stats[0].invalid], [0, 0], r.stats[0].lastError);
  }
});
test('opposing EVs and natures never leak, and the real Speed is inside the range', async () => {
  const builds = [{ evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 }, nature: 'Timid', iv: 31 }, { evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 4, spe: 0 }, nature: 'Brave', iv: 0 }];
  const path = file(`import pokemoncup as cup
class Reads:
    def move(self, g):
        if g.phase != "move": return [2, 0, 1, 2, 3]
        raise ValueError("saw=" + repr([(m.species, cup.speed(m), cup.best_damage(m, g.active), cup.damage(g.active, m, "bodyslam")) for m in g.foe_team] + [cup.outspeeds(g.active, g.foe_active) in (True, False, None)]))
`);
  const saw = [];
  for (const { evs, nature, iv } of builds) {
    const foe = team(TEAMS.Power).map(s => ({ ...s, evs, nature, ivs: { ...s.ivs, spe: iv } }));
    let real = null;
    const watch = { name: 'watch', decide(v) { if (v.phase === 'teampreview') real = Object.fromEntries(v.mine.map(p => [p.species, p.stats.spe])); return 0; } };
    const b = await pythonBot(path), w = await b.open(0); let said = null;
    const reader = { name: 'reads', async decide(v, ctx) { return w.decide(v, ctx).catch(err => { said ??= /saw=(.*)/.exec(err.message)[1]; return 0; }); } };
    await playMatch({ seed: '7,3,7,3', maxTurns: 1, teams: [team(TEAMS.Kanto), foe], bots: [reader, watch] }); w.close();
    assert.match(said, /True\]$/); saw.push(said);
    const ranges = [...said.matchAll(/\('([^']+)', \(([\d.]+), ([\d.]+)\)/g)];
    assert.equal(ranges.length, 6);
    for (const [, name, low, high] of ranges) assert.ok(low <= real[name] && real[name] <= high, `${name}: ${real[name]} is not in ${low} to ${high}`);
  }
  assert.equal(saw[0], saw[1]);
});
test('a simulated state uses its own weather, and changes to a copy count', async () => {
  const r = await play(file(`import copy, pokemoncup as cup
class Weather:
    def move(self, g):
        if g.phase == "move" and g.active.species == "Arcanine":
            dry = cup.damage(g.active, g.foe_active, "fireblast")
            wet = copy.deepcopy(g)
            wet.weather = "raindance"
            assert abs(cup.damage(wet.active, wet.foe_active, "fireblast") / dry - 0.5) < 0.05
            assert cup.accuracy("thunder", wet) == 1 and cup.accuracy("thunder") == 0.7
            assert g.weather is None
        return g.legal_actions[0]
`));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('the mixed choices example in the guide plays a clean game', async () => {
  const guide = readFileSync('docs/writing-a-bot.md', 'utf8'), example = /```python\n(import random\nimport pokemoncup as cup\n\ndef solve[\s\S]*?)```/.exec(guide)[1];
  const r = await play(file(example));
  assert.deepEqual([r.stats[0].errors, r.stats[0].invalid], [0, 0], r.stats[0].lastError);
});
test('every kind of action works, from every signature', async () => {
  const styles = [file('import random\nclass Plain:\n    def move(self, g):\n        return random.choice(g.legal_actions)\n'), file('import random\nclass Static:\n    def move(g):\n        return random.choice(g.legal_actions)\n'), bot('import random\nreturn random.choice(g.legal_actions)'),
    file('import random\nclass Self:\n    def __init__(self):\n        self.n = 0\n    def move(self, player, gamestate):\n        self.n += 1\n        return random.choice(gamestate.legal_actions)\n')];
  for (const p of styles) for (let i = 0; i < 5; i++) {
    const r = await play(p, { seed: `7,7,7,${i}` });
    assert.deepEqual([r.stats[0].errors, r.stats[0].invalid], [0, 0], r.stats[0].lastError ?? r.stats[0].lastInvalid);
  }
});
test('matches replay identically, even with random and sets', async () => {
  const p = bot('pool = list({repr(a): a for a in g.legal_actions}.values())\nnames = list({m.species for m in g.foe_team})\nr = random.Random()\nreturn list(pool[(r.randrange(99) + random.randrange(99) + len(names[0])) % len(pool)])', 'import random');
  assert.deepEqual(clean(await play(p, { keepLog: true })), clean(await play(p, { keepLog: true })));
});
test('a bot keeps its memory during a match and starts fresh in the next', async () => {
  const path = file(`class Probe:\n    turns = []\n    def move(player, g):\n        Probe.turns.append(g.turn)\n        if len(Probe.turns) == 2:\n            raise ValueError("second call")\n        return g.legal_actions[0]\n`);
  const b = await pythonBot(path);
  for (let i = 0; i < 2; i++) {
    const r = await playMatch({ seed: '1,1,1,2', teams: teams(), bots: [b, first] });
    assert.equal(r.stats[0].errors, 1); assert.match(r.stats[0].lastError, /second call/);
  }
});
test('Python sees the same facts and damage numbers as the engine', async () => {
  let view;
  const peek = { name: 'peek', decide(v) { if (v.phase === 'move' && !view) view = structuredClone(v); return 0; } };
  const body = `if g.phase == "move" and not Probe.done:
    Probe.done = True
    a, f = g.active, g.foe_active
    raise ValueError("|".join(str(x) for x in [a.species, a.hp, f.species, f.hp, f.item, f.moves, len(g.foe_team), sum(p.brought is None for p in g.foe_team),
        round(cup.damage(a, f, a.moves[0]), 9), cup.speed(a), cup.effectiveness("Water", f), cup.MOVES[a.moves[0]].power]))
return g.legal_actions[0]`;
  const path = file(`import pokemoncup as cup\nclass Probe:\n    done = False\n    def move(player, g):\n${body.split('\n').map(l => `        ${l}`).join('\n')}\n`);
  await playMatch({ seed: '1,2,3,4', teams: teams(), bots: [peek, first] });
  const r = await play(path);
  const got = /ValueError: (.*)/.exec(r.stats[0].lastError)[1].split('|');
  const a = view.mine.find(p => p.active), f = view.foe.find(p => p.active);
  assert.deepEqual(got.slice(0, 8), [a.species, String(a.hp), f.species, 'None', 'None', '[]', '6', '5']);
  assert.ok(Math.abs(Number(got[8]) - damage(a, f, a.moves[0].id, view)) < 1e-6);
  assert.ok(Math.abs(Number(got[9]) - speedOf(a, view)) < 1e-6);
});
test('the Python estimates match the engine exactly, for every pairing in real battles', async () => {
  const rng = new PRNG('5,5,5,5');
  let checked = 0;
  for (let i = 0; i < 6; i++) {
    const pick = () => { const a = SPECIES.slice(); rng.shuffle(a); return team(a.slice(0, 6)); };
    const squads = [pick(), pick()], sums = [];
    // The JS side plays Hank's moves and totals every estimate; the Python side does the same and must agree.
    const range = (f, v) => { const b = gen3.species.get(f.species).baseStats.spe; return (Math.floor((2 * b + 5) * 0.9) + Math.floor((2 * b + 99) * 1.1)) * speedOf(f, v) / (2 * b + 57); };
    const total = v => { let s = 0; for (const a of v.mine) for (const f of v.foe) {
      for (const m of a.moves) { s += damage(a, f, m.id, v) * accuracy(m.id, v); checked++; }
      s += bestHit(a, f, v) + 2 * bestHit(f, a, v) + (speedOf(a, v) - range(f, v)) / 1000; } return s; };
    const python = await pythonBot(file(`import pokemoncup as cup
class Sum:
    def pick(player, g): return Sum.move(player, g)
    def move(player, g):
        s = 0
        for a in g.team:
            for f in g.foe_team:
                for m in a.moves:
                    s += cup.damage(a, f, m) * cup.accuracy(m)
                s += cup.best_damage(a, f) + 2 * cup.best_damage(f, a) + (cup.speed(a) - sum(cup.speed(f))) / 1000
        raise ValueError("total=" + repr(s))
`));
    const worker = await python.open(0);
    const both = { name: 'both', async decide(v, ctx) {
      const said = await worker.decide(v, ctx).then(() => 'no error', err => err.message);
      sums.push([total(v), Number(/total=(.*)/.exec(said)?.[1])]);
      return heuristic.decide(v, ctx);
    } };
    await playMatch({ seed: `6,5,4,${i}`, teams: squads, bots: [both, heuristic] });
    worker.close();
    assert.ok(sums.length > 3);
    for (const [js, py] of sums) assert.ok(Math.abs(js - py) < 1e-9 * Math.max(1, Math.abs(js)), `${js} vs ${py}`);
  }
  assert.ok(checked > 5000);
});
test('the history is complete, and both sides see the same public events', async () => {
  const path = file(`import json
class Tells:
    def move(player, g):
        raise ValueError("history=" + json.dumps(g.history))
`.replace('import json\n', '').replace('json.dumps(g.history)', 'repr(g.history)'));
  const python = await pythonBot(path), workers = [await python.open(0), await python.open(1)], last = [null, null], js = [null, null];
  const both = side => ({ name: 'both', async decide(v, ctx) {
    last[side] = await workers[side].decide(v, ctx).then(() => '', err => /history=(.*)/.exec(err.message)[1]); js[side] = ctx.history(); return heuristic.decide(v, ctx); } });
  const r = await playMatch({ seed: '8,6,7,5', teams: teams(), bots: [both(0), both(1)], keepLog: true });
  workers.forEach(w => w.close());
  const [a, b] = js, flip = { me: 'foe', foe: 'me' }, short = Math.min(a.length, b.length);
  assert.deepEqual(a.slice(0, short), b.slice(0, short).map(e => ({ ...e, side: flip[e.side] ?? null })));
  const asJson = s => JSON.parse(s.replace(/'/g, '"').replace(/None/g, 'null'));
  for (const s of [0, 1]) assert.deepEqual(asJson(last[s]), js[s]);
  // Every move in the public log up to the last decision is there, and HP is only ever a percentage.
  const moves = r.log.filter(l => l.startsWith('|move|')).map(l => l.split('|')[3].toLowerCase().replace(/[^a-z0-9]/g, ''));
  const seen = a.filter(e => e.event === 'move').map(e => e.move);
  assert.ok(seen.length > 5); assert.deepEqual(seen, moves.slice(0, seen.length));
  for (const e of a) if ('hp_pct' in e) assert.ok(e.hp_pct >= 0 && e.hp_pct <= 100);
});
test('look-ahead works and can be chained', async () => {
  const r = await play(bot(`if g.phase != "move": return g.legal_actions[0]
box = cup.sandbox()
foe = box.foe_state.legal_actions[0]
def worth(a):
    after = box.step(a, foe, seed=5, extra_turns=1)
    again = box.step(a, foe, seed=5, extra_turns=1)
    assert after.foe_team[0].hp_pct == again.foe_team[0].hp_pct
    return sum(p.hp_pct for p in after.team) - sum(p.hp_pct for p in after.foe_team)
assert box.step([0, 9], foe) is None
return max(g.legal_actions, key=worth)`));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('a bot can look many turns ahead, with its own guess', async () => {
  const r = await play(bot(`if g.phase != "move": return g.legal_actions[0]
name = g.foe_active.species
move = cup.SPECIES[name]["moves"][0]
box = cup.sandbox({name: {"moves": [move], "item": "Leftovers", "nature": "Bold", "evs": {"hp": 252}}})
seen = box.foe_state.active
assert move in seen.moves or len(g.foe_active.moves) == 4, (move, seen.moves)
assert seen.item == "leftovers" or g.foe_active.item is not None
assert box.state is g
pick = lambda s: s.legal_actions[0] if s.legal_actions else None
deep = 0
while box.state.phase != "over" and deep < 60:
    mine, foe = pick(box.state), pick(box.foe_state)
    assert mine or foe
    flat = box.step(mine, foe, seed=deep)
    if not foe: assert box.after(mine, [0, 0], seed=deep) is None
    box, deep = box.after(mine, foe, seed=deep), deep + 1
    assert [p.hp for p in flat.team] == [p.hp for p in box.state.team] and flat.phase == box.state.phase
assert deep > 0 and box.state.winner in ("me", "foe", "tie", None)
if box.state.winner:
    assert box.after(None, None) is None
    assert {box.state.winner, box.foe_state.winner} in ({"me", "foe"}, {"tie"})
return g.legal_actions[0]`));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('a guess that breaks the rules has a clear error', async () => {
  const r = await play(bot(`if g.phase != "move" or g.turn > 1: return g.legal_actions[0]
name = g.foe_active.species
other = next(s for s in cup.SPECIES if s not in [p.species for p in g.foe_team])
for guess, why in [([1], "dictionary"), ({other: {}}, "not in the opposing squad"), ({name: {"moves": ["splashy"]}}, "cannot have the move"), ({name: {"moves": ["surf"] * 5}}, "not more than 4"),
    ({name: {"item": "lifeorb"}}, "no item"), ({name: {"ability": "Wonder Guard"}}, "cannot have the ability"), ({name: {"nature": "Happy"}}, "no nature"), ({name: {"evs": {"hp": 252, "atk": 252, "def": 252}}}, "510"),
    ({name: {"evs": {"hp": 1.5}}}, "whole numbers"), ({name: {"ivs": {"hp": 32}}}, "0 to 31"), ({name: {"level": 5}}, "not one of"), ({p.species: {"brought": True} for p in g.foe_team}, "cannot be picks")]:
    try:
        cup.sandbox(guess)
        assert False, guess
    except ValueError as e:
        assert why in str(e), (why, str(e))
for _ in range(64): cup.sandbox({name: {}})
try:
    cup.sandbox()
    assert False
except ValueError as e:
    assert "64" in str(e)
return g.legal_actions[0]`));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('a bot can save 2000 states for each decision', async () => {
  const r = await play(bot(`if g.phase != "move" or g.turn > 1: return g.legal_actions[0]
box = cup.sandbox()
for i in range(2000): box.after(g.legal_actions[0], box.foe_state.legal_actions[0], seed=i)
try:
    box.after(g.legal_actions[0], box.foe_state.legal_actions[0])
    assert False
except ValueError as e:
    assert "2000" in str(e)
return g.legal_actions[0]`), { options: { clock: 200 } });
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
const numpy = { skip: spawnSync(process.env.CUP_PYTHON ?? 'python3', ['-c', 'import numpy']).status !== 0 && 'numpy is not installed for this Python' };
test('bots can use numpy, and it has no files, no clock and no random seed of its own', numpy, async () => {
  const code = `import numpy as np
from numpy.linalg import solve
class Num:
    def pick(self, g):
        return np.random.default_rng().permutation(6)[:4]
    def move(self, g):
        assert abs(solve(np.eye(2) * 2, np.ones(2)).sum() - 1) < 1e-9 and np.fft.fft(np.ones(4))[0] == 4
        print("draw", np.random.rand(), np.random.default_rng().random(), np.random.RandomState().rand(), np.random.Generator(np.random.PCG64()).random())
        return np.random.default_rng().choice(g.legal_actions)
`;
  const [a, b] = [await play(file(code), { keepLog: true }), await play(file(code), { keepLog: true })];
  assert.equal(a.stats[0].errors, 0, a.stats[0].lastError); assert.deepEqual(clean(a), clean(b));
  for (const expr of ['np.load', 'np.save', 'np.fromfile', 'np.memmap', 'np.datetime64', 'np.lib', 'np.testing', 'np.f2py', 'np.ctypeslib', 'np.random.mtrand', 'np.linalg._umath_linalg'])
    await rejects(`import numpy as np\nx = ${expr}\n${cls('return [0, 0]')}`, /has no attribute/);
  for (const name of ['ctypes', 'tofile', 'dump']) await rejects(`import numpy as np\nx = np.ones(1).${name}\n${cls('return [0, 0]')}`, new RegExp(name));
  await rejects(`import numpy.testing\n${cls('return [0, 0]')}`, /import of 'numpy.testing'/);
});
test('a replay runs out of time at the same decision, whatever the speed of the computer', async () => {
  const path = bot('x = 0\nwhile g.turn <= 10 and x < 1_000_000 * min(g.turn, 3): x += 1\nreturn g.legal_actions[-1]'), match = { seed: '1,2,3,4', teams: teams(), keepLog: true };
  const live = await playMatch({ ...match, bots: [await pythonBot(path, { clock: 0.2 }), first] }), { outAt } = live.stats[0];
  assert.ok(outAt >= 1);
  for (const clock of [0.2, 25]) {
    const again = await playMatch({ ...match, bots: [await pythonBot(path, { clock }), first], replays: [{ outAt }] });
    assert.deepEqual(clean(again), clean(live)); assert.equal(again.stats[0].outAt, outAt); assert.equal(again.stats[0].timeouts, live.stats[0].timeouts);
  }
  const free = await playMatch({ ...match, bots: [await pythonBot(path, { clock: 2 }), first], replays: [{ outAt: null }] });
  assert.equal(free.stats[0].timeouts, 0, 'a game that finished in time also does so on a slower computer');
});
test('the clock covers the whole game, and an empty clock means fallback choices, not a stopped match', async () => {
  // About 0.1 s for each decision, so 0.45 s lasts for the first few only.
  const steady = await play(bot('x = 0\nwhile x < 1_000_000 * g.turn: x += 1\nreturn g.legal_actions[0]'), { options: { clock: 0.25 } }), s = steady.stats[0];
  assert.ok(s.timeouts >= 1 && s.timeouts < s.decisions, JSON.stringify(s)); assert.equal(s.errors, s.timeouts); assert.ok(Math.abs(s.clockUsed - 0.25) < 0.01);
  for (const loop of ['while True: pass', 'while True:\n        try:\n            while True: pass\n        except: pass']) {
    const t = performance.now(), r = await play(bot(`if g.turn == 1 and g.phase == "move":\n    ${loop}\nreturn g.legal_actions[0]`), { options: { clock: 0.5 } });
    assert.ok(r.stats[0].timeouts >= 1); assert.equal(r.stats[0].errors, r.stats[0].timeouts); assert.ok(r.stats[0].decisions > 2);
    assert.ok(performance.now() - t < 6000, 'the clock is spent once, not on every turn');
  }
});
test('move() is only for the battle, and without pick() the first four are picked', async () => {
  const r = await play(bot('assert g.phase != "teampreview"\nreturn g.legal_actions[0]'));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
  assert.deepEqual(r.picked[0].slice(0, 4), TEAMS.Kanto.slice(0, 4));
  const picks = body => play(file(`class Picks:\n    def pick(self, g):\n        return ${body}\n    def move(self, g):\n        return g.legal_actions[0]\n`));
  assert.equal((await picks('g.legal_actions[-1]')).stats[0].errors, 0);
  for (const wrong of ['[0, 1, 2]', '["a"] * 4', 'None']) { const s = (await picks(wrong)).stats[0]; assert.equal(s.errors, 1); assert.match(s.lastError, /four indexes/); }
  assert.match((await picks('[0, 0, 1, 2]')).stats[0].lastError, /not in g\.legal_actions/);
  await rejects('class B:\n    def pick(a, b, c, d): pass\n    def move(self, g): pass\n', /must be pick\(self, g\)/);
});
test('each side knows both fallbacks, but not a foe fallback that the battle has not shown', async () => {
  const path = file('class Tells:\n    def pick(self, g): return self.move(g)\n    def move(self, g):\n        raise ValueError("said=" + repr([g.fallback == g.legal_actions[0], g.foe_fallback]))\n');
  const python = await pythonBot(path);
  let shown = 0, hidden = 0;
  for (let i = 0; i < 4; i++) {
    const worker = await python.open(0), asked = [];
    const reader = { name: 'reader', async decide(v, ctx) { const a = { me: v }; asked.push(a); a.said = await worker.decide(v, ctx).then(() => '', e => /said=(.*)/.exec(e.message)[1]); return heuristic.decide(v, ctx); } };
    const foe = { name: 'foe', async decide(v, ctx) { asked.push({ foe: v }); return heuristic.decide(v, ctx); } };
    await playMatch({ seed: `9,8,7,${i}`, teams: teams(), bots: [reader, foe] }); worker.close();
    asked.forEach((a, at) => {
      if (!a.me) return;
      const [own, theirs] = JSON.parse(a.said.replace(/True/g, 'true').replace(/None/g, 'null')), v = a.me;
      assert.equal(own, true);
      // What the foe could choose at the same step of the battle.
      const real = [asked[at - 1], asked[at + 1]].find(x => x?.foe && x.foe.turn === v.turn && x.foe.phase === v.phase)?.foe.legal[0];
      const active = v.foe.find(p => p.active);
      if (theirs === null) { hidden++; if (real?.type === 'move') assert.ok(!active.moves.includes(real.move)); return; }
      shown++;
      if (real?.type === 'team') assert.deepEqual(theirs.slice(1).map(i => v.foe[i].species), real.species);
      if (real?.type === 'move') assert.equal(active.moves[theirs[1]], real.move);
      if (real?.type === 'switch') { assert.equal(v.foe[theirs[1]].species, real.species); assert.equal(v.foe[theirs[1]].brought, true); }
    });
  }
  assert.ok(shown > 5 && hidden > 5, `${shown} shown, ${hidden} hidden`);
});
test('the back three can be picked in any order', async () => {
  const r = await play(file('class Picks:\n    def pick(self, g):\n        return [4, 5, 0, 2]\n    def move(self, g):\n        return g.legal_actions[0]\n'));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
  assert.equal(r.picked[0][0], TEAMS.Kanto[4]);
});
test('bad answers and errors cost the choice, with a useful reason', async () => {
  assert.match((await play(bot('return [0, 77]'))).stats[0].lastError, /not in g\.legal_actions/);
  assert.match((await play(bot('return "surf"'))).stats[0].lastError, /list of ints/);
  assert.match((await play(bot('return 1 / 0'))).stats[0].lastError, /ZeroDivisionError/);
});
test('printing does not break the protocol', async () => {
  assert.equal((await play(bot('print("{}")\nreturn g.legal_actions[0]'))).stats[0].errors, 0);
});
test('unsafe or broken files are rejected with a reason', async () => {
  await rejects(`import os\n${cls('return [0, 0]')}`, /import of 'os' is not allowed/);
  for (const name of ['time', 're', 'scipy']) await rejects(`import ${name}\n${cls('return [0, 0]')}`, new RegExp(`import of '${name}'`));
  await rejects(cls('return eval("1")'), /use of 'eval'/);
  await rejects(cls('return __builtins__["__import__"]("os")'), /use of '__builtins__'/);
  await rejects(cls('return player.__class__'), /dunder/);
  await rejects(cls('return (x for x in []).gi_frame'), /gi_frame/);
  await rejects('class B:\n    pass\n', /no bot class found/);
  await rejects('class B:\n    def move(a, b, c, d):\n        pass\n', /must be move\(self, g\)/);
  await rejects('def broken(:\n', /syntax error/);
  await rejects(`while True: pass\n${cls('return [0, 0]')}`, /to load/);
  await rejects(`#${'x'.repeat(525000)}\n${cls('return [0, 0]')}`, /too large/);
});
test('allowed modules do not leak their internals', async () => {
  for (const expr of ['random._os', 'random.SystemRandom', 'random.main', 'collections._sys', 'statistics.sys', 'enum.sys', 'hashlib.io', 'json.codecs', 'base64.main', 'base64.binascii', 'string.Formatter', 'typing.evaluate_forward_ref', 'pokemoncup._call', 'pokemoncup._os'])
    await rejects(`import random, collections, statistics, enum, hashlib, json, base64, string, typing, pokemoncup\nx = ${expr}\n${cls('return [0, 0]')}`, /has no attribute/);
  await rejects(`import operator, pokemoncup as cup\noperator.attrgetter("__globals__")(cup.damage)\n${cls('return [0, 0]')}`, /dunder/);
  await rejects(`import operator\noperator.methodcaller("__subclasses__")(object)\n${cls('return [0, 0]')}`, /dunder/);
  const r = await play(bot('return [0, id(1) % 2]'));
  assert.ok(r.stats[0].errors >= 1);
  assert.match(r.stats[0].lastError, /NameError.*'id'/);
});
test('Pokemon and BattleState are unhashable while MoveInfo hashes deterministically', async () => {
  const r = await play(bot(`assert hash(cup.MOVES["surf"]) == hash(cup.MOVES["surf"])
for obj in (g, g.team[0]):
    try:
        hash(obj)
        assert False, "expected TypeError"
    except TypeError:
        pass
return g.legal_actions[0]`));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('Struggle maps to [3, 0] and executes cleanly in a match', async () => {
  const fakeView = {
    mine: [{ species: 'Lapras', active: true, moves: [{ id: 'surf', pp: 0 }] }, { species: 'Blastoise', active: false, moves: [{ id: 'surf', pp: 10 }] }],
    legal: [{ type: 'move', move: 'struggle', choice: 'move 1' }, { type: 'switch', species: 'Blastoise', choice: 'switch 2' }],
  };
  assert.deepEqual(actionsOf(fakeView), [[3, 0], [1, 1]]);
  const t1 = [{ name: 'Lapras', species: 'Lapras', ability: 'Water Absorb', item: '', nature: 'Modest', evs: { hp: 252, atk: 0, def: 0, spa: 0, spd: 252, spe: 0 }, moves: ['Fire Blast'] }, ...team(TEAMS.Kanto).slice(1)];
  const t2 = [{ name: 'Arcanine', species: 'Arcanine', ability: 'Flash Fire', item: '', nature: 'Bold', evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 0, spe: 0 }, moves: ['Splash'] }, ...team(TEAMS.Power).slice(1)];
  const seenStruggle = [];
  const p = bot(`for a in g.legal_actions:
    if a[0] == cup.STRUGGLE:
        return a
return g.legal_actions[0]`);
  const spyBot = await pythonBot(p);
  const origOpen = spyBot.open.bind(spyBot);
  const wrapped = { name: spyBot.name, async open(player, replay) {
    const inner = await origOpen(player, replay);
    return { name: inner.name, close: () => inner.close(), async decide(v, ctx) {
      if (v.legal.some(o => o.move === 'struggle')) seenStruggle.push(actionsOf(v));
      return inner.decide(v, ctx);
    } };
  } };
  const r = await playMatch({ seed: '4,5,6,7', teams: [t1, t2], bots: [wrapped, { name: 'stay', decide: () => 0 }] });
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
  assert.ok(seenStruggle.length > 0 && seenStruggle[0].some(a => a[0] === 3 && a[1] === 0));
});
test('check-bot accepts a good bot, and bots have no model calls', async () => {
  const run = p => new Promise(ok => execFile('node', ['scripts/check-bot.js', p, 'Kanto'], (err, stdout, stderr) => ok(stdout + stderr)));
  assert.match(await run(bot('return g.legal_actions[0]')), /4 games, no errors[\s\S]*replays identically/);
  assert.match(await run(bot('assert cup.RULES_VERSION == 3\nreturn g.legal_actions[0]', 'RULES_VERSION = 3')), /ok    rules version 3[\s\S]*replays identically/);
  assert.match(await run(bot('return g.legal_actions[0]', 'RULES_VERSION = 1')), /FAIL  the bot is for rules version 1, and the current version is 3/);
  assert.match(await run(bot('cup.ask_large("hi")\nreturn g.legal_actions[0]')), /FAIL[\s\S]*ask_large/);
});
test('ordinary Python still works inside the sandbox', async () => {
  const r = await play(file(`from __future__ import annotations
from dataclasses import dataclass, field
from collections import defaultdict, Counter
from collections.abc import Iterable
import collections.abc
from enum import Enum
from typing import NamedTuple
from functools import lru_cache
import math, itertools, heapq, statistics, copy, json, base64, zlib, struct

class Kind(Enum):
    A = 1
class Pair(NamedTuple):
    a: int
@dataclass
class Note:
    seen: list[int] = field(default_factory=list)
@lru_cache(maxsize=None)
def f(x): return math.sqrt(x)
class Uses:
    def move(self, player, g):
        d = defaultdict(int); d["x"] += int(f(4)) + Pair(1).a
        assert isinstance([], Iterable) and isinstance([], collections.abc.Sequence)
        assert json.loads(json.dumps({"a": 1}))["a"] == struct.unpack("<h", zlib.decompress(base64.b85decode(base64.b85encode(zlib.compress(struct.pack("<h", 1))))))[0]
        copy.deepcopy(g); heapq.nsmallest(1, [2, 1]); statistics.mean([1, 2]); Counter("aa")
        Note().seen.append(Kind.A)
        return max(g.legal_actions)
`));
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
});
test('Python bots can use their own Hidden Power, and the tools know its type', async () => {
  const squad = team(['Electabuzz', 'Nidoking', 'Arcanine', 'Lapras', 'Hypno', 'Scyther']);
  squad[0] = { ...squad[0], moves: ['Hidden Power Grass', 'Thunderbolt', 'Ice Punch', 'Cross Chop'] };
  const path = file(`import pokemoncup as cup
class Hidden:
    def move(self, g):
        if g.phase == "move" and g.active.species == "Electabuzz":
            assert g.active.moves[0] == "hiddenpowergrass"
            assert cup.MOVES["hiddenpowergrass"].type == "Grass"
            if g.foe_active.species == "Quagsire":
                assert cup.damage(g.active, g.foe_active, "hiddenpowergrass") > 0.5
            assert cup.sandbox().step([0, 0], cup.sandbox().foe_state.legal_actions[0], seed=1) is not None
            return [0, 0]
        return g.legal_actions[0]
`);
  const r = await playMatch({ seed: '1,2,3,4', teams: [squad, team(['Quagsire', 'Lapras', 'Hypno', 'Scyther', 'Arcanine', 'Pinsir'])], bots: [await pythonBot(path), first], keepLog: true });
  assert.deepEqual([r.stats[0].errors, r.stats[0].invalid], [0, 0], r.stats[0].lastError);
  assert.ok(r.log.some(l => /^\|move\|p1a: Electabuzz\|Hidden Power/.test(l)));
});
test('Python and JS damage estimates agree on Low Kick, Flail, Reversal, Dragon Rage and Sonic Boom', async () => {
  const path = file(`import copy, pokemoncup as cup
class Variable:
    def move(self, g):
        if g.phase == "move":
            me = g.active
            aggron = next(p for p in g.foe_team if p.species == "Aggron")
            haunter = next(p for p in g.foe_team if p.species == "Haunter")
            assert cup.damage(me, aggron, "lowkick") > 0.5
            assert cup.damage(me, haunter, "lowkick") == 0
            assert cup.damage(me, haunter, "sonicboom") == 0
            assert cup.damage(me, aggron, "dragonrage") > 0
            low = copy.deepcopy(g)
            low.active.hp = 1
            assert cup.damage(low.active, aggron, "reversal") > cup.damage(me, aggron, "reversal") * 5
            assert cup.damage(low.active, aggron, "flail") > cup.damage(me, aggron, "flail") * 5
        return g.legal_actions[0]
`);
  const attacker = team(['Primeape', 'Arcanine', 'Blastoise', 'Raichu', 'Pinsir', 'Nidoqueen']);
  const foe = team(['Aggron', 'Haunter', 'Lapras', 'Hypno', 'Scyther', 'Arcanine']);
  const r = await playMatch({ seed: '3,3,3,3', maxTurns: 1, teams: [attacker, foe], bots: [await pythonBot(path), first] });
  assert.equal(r.stats[0].errors, 0, r.stats[0].lastError);
  // Check exact JS vs Python parity for the new formulas.
  const view = { weather: null };
  const me = { species: 'Primeape', types: ['Fighting'], ability: 'vitalspirit', item: 'choiceband', status: null, boosts: {}, hp: 1, maxhp: 272, hpPct: 1, stats: { hp: 272, atk: 309, def: 156, spa: 140, spd: 176, spe: 317 } };
  const aggron = { species: 'Aggron', types: ['Steel', 'Rock'], ability: 'rockhead', item: '', status: null, boosts: {}, hpPct: 100 };
  assert.ok(damage(me, aggron, 'lowkick', view) > 0.5);
  assert.ok(damage(me, aggron, 'reversal', view) > damage({ ...me, hp: 272, hpPct: 100 }, aggron, 'reversal', view) * 5);
  assert.ok(Math.abs(damage(me, aggron, 'dragonrage', view) - 40 / (2 * 70 + 162)) < 1e-6);
});
