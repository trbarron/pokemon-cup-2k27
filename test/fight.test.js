import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as here from '../src/fight.js';
import { sha256 } from '../src/browser/crypto.js';
import { PRNG } from '../src/dex.js';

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
test('a person can stop a battle', async () => {
  const [squad, botSquad] = squads(1);
  await assert.rejects(here.fight({ squad, bot: 'heuristic', botSquad, seed: '1,2,3,4', ask: async () => { throw new Error('left'); } }), /left/);
});
test('the SHA-256 for browsers agrees with Node', () => {
  for (let n = 0; n < 200; n++) { const text = 'é{"x'.repeat(n) + n; assert.deepEqual(Buffer.from(sha256(text).buffer), createHash('sha256').update(text).digest()); }
});
