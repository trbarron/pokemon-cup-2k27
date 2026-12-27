import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as here from '../src/fight.js';
import { sha256 } from '../src/browser/crypto.js';
import { PRNG, gen3 } from '../src/dex.js';

const squads = i => { const r = new PRNG(`3,1,4,${i}`), a = here.SPECIES.slice(); r.shuffle(a); return [a.slice(0, 6), a.slice(6, 12)]; };
/** Plays one battle with a person who chooses by counting. Returns everything that the person saw. */
const play = async (engine, bot, i, look = () => {}) => {
  const [squad, botSquad] = squads(i), saw = [];
  let n = i;
  const r = await engine.fight({ squad, bot, botSquad, seed: `1,2,3,${i}`, ask: async q => { saw.push(q); look(q); n += 7; return q.phase === 'teampreview' ? squad.slice(1, 5) : q.choices[n % q.choices.length].index; } });
  return { r, saw, squad };
};

test('the browser build plays the same battles as the cup engine', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'cup-browser-')), 'engine.mjs');
  execFileSync('node', ['scripts/build-browser.js', file]);
  const browser = await import(file);
  for (let i = 0; i < 36; i++) {
    const bot = Object.keys(here.BOTS)[i % 3];
    assert.deepEqual(await play(browser, bot, i), await play(here, bot, i), `${bot}, game ${i}`);
  }
  for (const s of here.SPECIES) assert.deepEqual(browser.describe(s), here.describe(s));
});
test('a person leads with the first pick, and gets every step one time', async () => {
  for (let i = 0; i < 6; i++) {
    const { r, saw, squad } = await play(here, 'heuristic', i), steps = [...saw.flatMap(q => q.steps), ...r.steps];
    assert.equal(steps.find(s => s.k === 'in' && s.s === 0).p, squad[1]);
    const turns = steps.filter(s => s.k === 'turn').map(s => s.n);
    assert.deepEqual(turns, turns.map((_, k) => k + 1));
    assert.deepEqual([0, 1].map(s => 4 - steps.filter(x => x.k === 'faint' && x.s === s).length), r.left);
  }
});
test('a person does not see hidden data', async () => {
  await play(here, 'maxdamage', 3, q => {
    for (const p of q.foe) { assert.equal(p.hp, undefined); assert.equal(p.stats, undefined); if (q.phase === 'teampreview') assert.deepEqual([p.moves, p.item, p.brought], [[], null, null]); }
  });
});
test('the damage and speed estimates agree with what then happens', async () => {
  const errors = [];
  let orders = 0, threats = 0;
  for (let i = 0; i < 40; i++) {
    const [squad, botSquad] = squads(i);
    let last = null, n = i;
    await here.fight({ squad, bot: 'maxdamage', botSquad, seed: `4,3,2,${i}`, ask: async q => {
      if (last) {
        const moves = q.steps.filter(s => s.k === 'move'), at = q.steps.findIndex(s => s.k === 'move' && s.s === 0 && s.m === last.move.name);
        const before = q.steps.slice(0, Math.max(0, at)), hit = q.steps[at + 1]?.k === 'say' ? null : q.steps[at + 1];
        // Our move landed first and did not crit, and the foe that we aimed at was still there.
        if (at >= 0 && hit?.k === 'hp' && hit.s === 1 && hit.hp > 0 && !hit.up && !before.some(s => s.s === 1 && s.k !== 'move')) errors.push(Math.abs(last.hp - hit.hp - last.move.damage));
        const plain = m => gen3.moves.get(m.m).priority === 0;
        if (last.faster && moves.length >= 2 && moves[0].s !== moves[1].s && plain(moves[0]) && plain(moves[1]) && !before.some(s => s.k === 'in')) { assert.equal(moves[0].s, last.faster === 'you' ? 0 : 1, JSON.stringify([last, moves])); orders++; }
      }
      last = null;
      if (q.phase === 'teampreview') return squad.slice(0, 4);
      const foe = q.foe.find(p => p.active), attacks = q.choices.filter(c => c.type === 'move' && c.damage !== null);
      for (const c of q.choices) {
        if (c.type === 'switch') { if (c.threat) { threats++; assert.ok(foe.moves.includes(c.threat.move)); } }
        else if (c.effect === 0) assert.equal(c.damage, null);
      }
      if (q.phase !== 'move' || !attacks.length) return q.choices[n++ % q.choices.length].index;
      const move = attacks[n++ % attacks.length];
      last = { move, hp: foe.hpPct, faster: q.faster };
      return move.index;
    } });
  }
  errors.sort((a, b) => a - b);
  assert.ok(errors.length > 80 && orders > 30 && threats > 80, `${errors.length} hits, ${orders} orders, ${threats} threats`);
  assert.ok(errors[errors.length >> 1] <= 6, `half of the estimates are more than ${errors[errors.length >> 1]} points off`);
});
test('a person can stop a battle', async () => {
  const [squad, botSquad] = squads(1);
  await assert.rejects(here.fight({ squad, bot: 'heuristic', botSquad, seed: '1,2,3,4', ask: async () => { throw new Error('left'); } }), /left/);
});
test('the SHA-256 for browsers agrees with Node', () => {
  for (let n = 0; n < 200; n++) { const text = 'é{"x'.repeat(n) + n; assert.deepEqual(Buffer.from(sha256(text).buffer), createHash('sha256').update(text).digest()); }
});
