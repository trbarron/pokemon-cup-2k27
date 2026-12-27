import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Ledger, fingerprint, loadCup, lock, publish, schedule, standings } from '../src/organizer.js';
import { cupPlayer } from '../src/cup-player.js';

const entry = (name, bot = 'random', squad = 'Kanto') => ({ name, bot, squad });
const cupDir = (settings = {}) => { const d = mkdtempSync(join(tmpdir(), 'cup-')); writeFileSync(join(d, 'cup.json'), JSON.stringify({ name: 'Test', seed: 's', gamesPerPairing: 2, entries: [entry('Ann1'), entry('Bob1', 'maxdamage'), entry('Cat1', resolve('bots/StarterStan.py'), 'Power')], ...settings })); return d; };
const cli = (...args) => { const child = spawn('node', ['scripts/cup.js', ...args, '--trusted']); let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d); return { child, done: new Promise(ok => child.on('exit', code => ok({ code, out }))) }; };
const results = d => readFileSync(join(d, 'results.jsonl'), 'utf8').trim().split('\n').slice(1).map(l => { const { clockUsed, ...r } = JSON.parse(l); return JSON.stringify(r); }).sort();

test('the schedule is balanced for any size', () => {
  for (const n of [2, 3, 7]) for (const per of [2, 6]) {
    const games = schedule(n, per), played = Array(n).fill(0), first = Array(n).fill(0);
    assert.equal(new Set(games.map(g => g.id)).size, games.length);
    for (const g of games) { first[g.sides[0]]++; g.sides.forEach(e => played[e]++); }
    assert.ok(played.every(x => x === (n - 1) * per)); assert.ok(first.every(x => x === (n - 1) * per / 2));
  }
});
test('standings count ties as half and share ranks', () => {
  const games = schedule(3, 2), z = { bad: [0, 0], timeouts: [0, 0] };
  const rec = new Map(games.map(g => [g.id, { id: g.id, winner: null, ...z }]));
  rec.set('0-1-0', { id: '0-1-0', winner: 0, ...z }); rec.set('0-1-1', { id: '0-1-1', winner: 1, ...z }); // entry 0 is side 1 here
  const t = standings(['Ann1', 'Bob1', 'Cat1'], games, rec);
  assert.deepEqual(t.rows.map(r => [r.name, r.rank, r.winRate]), [['Ann1', 1, 0.75], ['Cat1', 2, 0.5], ['Bob1', 3, 0.25]]);
  assert.equal(t.rows[0].against.Bob1.points, 2);
  rec.delete('0-1-0');
  assert.throws(() => publish('/dev/null', {}, standings(['Ann1', 'Bob1', 'Cat1'], games, rec)), /Only 5 of 6/);
});
test('games between tied entries decide first place, then a playoff', () => {
  const games = schedule(3, 2), z = { bad: [0, 0], timeouts: [0, 0] }, names = ['Ann1', 'Bob1', 'Cat1'];
  // `win` gives the winning entry for each game.
  const table = win => standings(names, games, new Map(games.map(g => [g.id, { id: g.id, winner: win[g.id] === null ? null : g.sides.indexOf(win[g.id]), ...z }])));
  // Ann and Bob both have 3 of 4, and split the games between them.
  const split = table({ '0-1-0': 0, '0-1-1': 1, '0-2-0': 0, '0-2-1': 0, '1-2-0': 1, '1-2-1': 1 });
  assert.deepEqual([split.playoff, split.rows.map(r => r.rank)], [['Ann1', 'Bob1'], [1, 1, 3]]);
  // Ann and Bob both have 2.5 of 4, and Bob took 1.5 of the 2 games between them.
  const decided = table({ '0-1-0': 1, '0-1-1': null, '0-2-0': 0, '0-2-1': 0, '1-2-0': 1, '1-2-1': 2 });
  assert.deepEqual([decided.playoff, decided.rows.map(r => [r.name, r.winRate, r.rank])], [[], [['Bob1', 0.625, 1], ['Ann1', 0.625, 2], ['Cat1', 0.25, 3]]]);
});
test('a tie for first place goes to a playoff between only the tied entries', async () => {
  // Two copies of one deterministic bot with one squad split every pair of games, so they always tie.
  const d = cupDir({ entries: [entry('Twin1', 'first'), entry('Twin2', 'first')] });
  for (const n of ['Twin1', 'Twin2', 'Weak']) writeFileSync(join(d, `${n}.py`), `class B:\n    def move(self, g):\n        return g.legal_actions[${n === 'Weak' ? -1 : 0}]\n`);
  writeFileSync(join(d, 'cup.json'), JSON.stringify({ name: 'Tie', seed: 's', gamesPerPairing: 2, entries: ['Twin1', 'Twin2', 'Weak'].map(n => entry(n, `${n}.py`)) }));
  const standingsFile = join(d, 'standings.json');
  assert.match((await cli('playoff', d).done).out, /Finish the cup first/);
  writeFileSync(standingsFile, JSON.stringify({ playoff: [] }));
  assert.match((await cli('playoff', d).done).out, /no tie/);
  writeFileSync(standingsFile, JSON.stringify({ playoff: ['Twin1', 'Twin2'] }));
  const r = await cli('playoff', d).done;
  assert.equal(r.code, 0, r.out); assert.match(r.out, /10 of 10 games/);
  const p = loadCup(join(d, 'playoff'));
  assert.deepEqual(p.entries.map(e => e.name), ['Twin1', 'Twin2']); assert.equal(p.gamesPerPairing, 10); assert.ok(p.entries[0].bot.includes('playoff'));
  const more = await cli('playoff', d).done;
  assert.equal(more.code, 0, more.out); // again: nothing left to play
});
test('bad settings are all reported together', () => {
  const d = cupDir({ gamesPerPairing: 3, models: {}, entries: [entry('x'), entry('Same', '../../etc/passwd'), entry('same', 'random', 'Nowhere')] });
  assert.throws(() => loadCup(d), err => ['even number', '3 to 24', 'no bot called', 'used twice', 'no squad called', 'maxSpendUsd'].every(s => err.message.includes(s)));
});
test('a cup killed mid-run and resumed gives the same results as one left alone', async () => {
  const settings = { gamesPerPairing: 30 }, a = cupDir(settings), b = cupDir(settings);
  const whole = cli('run', a, '2');
  let kills = 0;
  for (; kills < 3; kills++) {
    const before = existsSync(join(b, 'results.jsonl')) ? results(b).length : 0, run = cli('run', b, '2');
    while (run.child.exitCode === null && (existsSync(join(b, 'results.jsonl')) ? readFileSync(join(b, 'results.jsonl'), 'utf8').split('\n').length - 2 : 0) < before + 8) await new Promise(ok => setTimeout(ok, 5));
    run.child.kill('SIGKILL'); await run.done;
  }
  const last = await cli('run', b, '2').done;
  assert.equal(last.code, 0, last.out); assert.equal((await whole.done).code, 0);
  assert.deepEqual(results(b), results(a)); assert.equal(results(a).length, 90);
  assert.equal((await cli('audit', b, '10').done).code, 0);
});
test('results from different settings or code are refused', async () => {
  const d = cupDir();
  assert.equal((await cli('run', d).done).code, 0);
  writeFileSync(join(d, 'cup.json'), readFileSync(join(d, 'cup.json'), 'utf8').replace('"s"', '"other"'));
  const r = await cli('run', d).done;
  assert.equal(r.code, 1); assert.match(r.out, /different code, bots, squads or settings/);
});
test('two organizers cannot share a cup, and a stale lock is cleared', () => {
  const p = join(cupDir(), 'cup.lock'), release = lock(p);
  assert.throws(() => lock(p), /already being run/); release();
  writeFileSync(p, '999999999'); lock(p)();
  assert.ok(!existsSync(p));
});
test('a ledger refuses to record a game twice', () => {
  const l = new Ledger(join(cupDir(), 'r.jsonl'), 'x'); l.append({ id: '0-1-0' });
  assert.throws(() => l.append({ id: '0-1-0' }), /already has a result/); l.close();
});
test('a cup with models needs headroom, records calls, and replays them for free', async () => {
  const d = cupDir({ models: { maxSpendUsd: 0.01 } });
  writeFileSync(join(d, 'Asks.py'), 'import pokemoncup as cup\nclass Asks:\n    def move(player, g):\n        a = cup.ask_jev(str(g.turn), [str(x) for x in g.legal_actions])\n        return g.legal_actions[a[0]] if a else g.legal_actions[0]\n');
  const cup = loadCup(d); cup.entries[0].bot = join(d, 'Asks.py');
  let live = 0;
  const provider = async r => { live++; return { answer: { index: r.options.length - 1, confidence: 1 }, tokens: [5, 0], usd: 0.001 }; };
  const game = schedule(3, 2)[0], first = await (await cupPlayer(cup, { provider }))(game);
  assert.equal(first.record.calls[0].length, 5); assert.equal(live, 5);
  const again = await (await cupPlayer(cup, { provider }))(game, { recorded: first.record });
  assert.equal(live, 5); assert.deepEqual(again.record.picked, first.record.picked); assert.equal(again.record.turns, first.record.turns);
});
test('a crash replays the game on the same dice and the same model answers, and the third one loses it', async () => {
  // Sending far too much data at once kills the bot's process.
  const bomb = 'cup.ask_large("x" * 2_000_000)', code = (name, body) => `import pokemoncup as cup\nclass ${name}:\n    def move(self, g):\n        ${body}\n        return g.legal_actions[a[0]] if a else g.legal_actions[0]\n`;
  const d = cupDir({ models: { maxSpendUsd: 9 } }), cup = loadCup(d), game = schedule(3, 2)[0], ask = 'a = cup.ask_jev(str(g.turn), [str(x) for x in g.legal_actions]) if len(g.legal_actions) > 1 else None';
  const use = (i, name, body) => { const p = join(d, `${name}.py`); writeFileSync(p, code(name, body)); cup.entries[i].bot = p; };
  let live = 0;
  const provider = async r => { live++; return { answer: { index: r.options.length - 1, confidence: 1 }, tokens: [5, 0], usd: 0.001 }; };
  use(0, 'Asks', ask); use(1, 'Bombs', `${ask}\n        if g.turn == 3: ${bomb}`);
  const lost = await (await cupPlayer(cup, { provider }))(game);
  assert.deepEqual([lost.record.winner, lost.record.forfeit, lost.record.crashes], [0, 1, [0, 3]]); assert.match(lost.error, /Bombs crashed: it sent too much data/);
  assert.ok(live >= 4 && live <= 8, `${live} calls: the earlier answers are used again`);
  assert.deepEqual((await (await cupPlayer(cup))(game, { recorded: lost.record })).record, lost.record);
  const row = standings(['Ann1', 'Bob1', 'Cat1'], [game], new Map([[game.id, lost.record]])).rows.find(r => r.name === 'Bob1');
  assert.deepEqual([row.losses, row.crashes], [1, 3]);
  // One crash that does not come back, such as a computer problem, changes nothing.
  use(1, 'Calm', ask);
  const calm = await (await cupPlayer(cup, { provider }))(game);
  let calls = 0;
  const shaky = await (await cupPlayer(cup, { provider: async r => { if (++calls === 7) throw Object.assign(new Error('gone'), { fatal: true, crashed: true }); return provider(r); } }))(game);
  assert.equal(shaky.record.crashes[0] + shaky.record.crashes[1], 1); assert.equal(shaky.record.forfeit, null);
  assert.deepEqual([shaky.record.winner, shaky.record.turns, shaky.record.picked], [calm.record.winner, calm.record.turns, calm.record.picked]);
});
test('standings can be read while cup.lock is held', async () => {
  const d = cupDir();
  assert.equal((await cli('run', d).done).code, 0);
  const release = lock(join(d, 'cup.lock'));
  try {
    const r = await cli('standings', d).done;
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /6 of 6 games/);
  } finally { release(); }
});
test('cup check keeps models off by default and validates audit percent', async () => {
  const d = cupDir({ models: { maxSpendUsd: 50 } });
  const check = await cli('check', d).done;
  assert.equal(check.code, 0, check.out);
  assert.match(check.out, /models off for check/);
  const d2 = cupDir();
  assert.equal((await cli('run', d2).done).code, 0);
  for (const bad of ['0', 'abc', '150']) {
    const r = await cli('audit', d2, bad).done;
    assert.equal(r.code, 1, bad);
    assert.match(r.out, /audit percent/);
  }
});
test('adding an unrelated .py file to bots/ does not change fingerprint', () => {
  const d = cupDir({ entries: [entry('Ann1'), entry('Bob1', 'maxdamage')] });
  const cup = loadCup(d);
  const before = fingerprint(cup);
  const stray = resolve('bots/__tmp_unrelated_fingerprint_test__.py');
  writeFileSync(stray, '# unrelated\n');
  try {
    assert.equal(fingerprint(cup), before);
  } finally {
    rmSync(stray, { force: true });
  }
});
