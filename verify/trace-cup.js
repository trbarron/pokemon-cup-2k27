// Runs the real organizer while workers and the organizer itself keep dying, and writes every step as a TLA+ trace.
// Usage: node trace-cup.js <repo root> <cups> <seed> > CupData.tla
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [root, count, seed] = process.argv.slice(2);
const load = p => import(pathToFileURL(`${root}/${p}`));
const { Ledger, runGames, schedule, standings, publish } = await load('src/organizer.js');
const { PRNG } = await load('src/dex.js');
const ENTRIES = 4, PER_PAIRING = 2, WORKERS = 3;
const rng = new PRNG(`${seed},4,5,6`);
const dir = mkdtempSync(join(tmpdir(), 'cup-trace-'));
const games = schedule(ENTRIES, PER_PAIRING), names = ['a', 'b', 'c', 'd'];
const g = id => id === null ? '<<>>' : `<<${id.split('-').join(', ')}>>`;
const bool = b => b ? 'TRUE' : 'FALSE';
const record = game => ({ id: game.id, winner: game.id.length % 2, bad: [0, 0], timeouts: [0, 0] });

const traces = [];
let states = 0, crashes = 0, lost = 0, halts = 0;
for (let c = 0; c < Number(count); c++) {
  const path = join(dir, `${c}.jsonl`), steps = [];
  let budget = rng.random(4), published = false;
  // What is really on disk, read back after every step.
  const disk = () => { const raw = readFileSync(path, 'utf8'); const lines = raw.split('\n'); const tail = lines.pop(); return { file: lines.slice(1).map(l => { try { return JSON.parse(l).id; } catch { return '9-9-9'; } }), torn: tail !== '' }; };
  const note = (act, e = { done: [], jobs: Array(WORKERS).fill(null), tries: {}, halted: false }, up = true) => {
    const d = disk(); states++;
    steps.push(`[act |-> "${act}", up |-> ${bool(up)}, file |-> <<${d.file.map(g).join(', ')}>>, torn |-> ${bool(d.torn)}, done |-> {${e.done.map(g).join(', ')}}, job |-> <<${e.jobs.map(g).join(', ')}>>, tries |-> <<${Object.entries(e.tries).flatMap(([id, n]) => Array(n).fill(g(id))).join(', ')}>>, halted |-> ${bool(e.halted)}, published |-> ${bool(published)}]`);
  };
  while (!published) {
    const ledger = new Ledger(path, 'trace');
    let dead = false, latest = null;
    const crashAt = budget > 0 ? 1 + rng.random(25) : Infinity, deadly = budget > 0 ? (c % 4 ? 20 : 75) : 0;
    let events = 0;
    const outcome = await new Promise(resolve => {
      runGames({ games, ledger, workers: WORKERS,
        play: async (_w, game) => {
          await new Promise(ok => setTimeout(ok, rng.random(3)));
          if (dead) return new Promise(() => {}); // the organizer is gone: nothing ever answers
          if (rng.random(100) < deadly) { lost++; throw new Error('worker died'); }
          return record(game);
        },
        onEvent: e => {
          if (dead) return;
          latest = structuredClone(e); note(e.type, latest);
          // An organizer that isn't finished has nothing to publish.
          if (e.done.length < games.length) { let ok = false; try { publish('/dev/null', { name: 'x', gamesPerPairing: 2, entries: names.map(name => ({ name })) }, standings(names, games, ledger.records)); ok = true; } catch { /* expected */ } if (ok) { published = true; note('publish', latest); published = false; } }
          if (++events >= crashAt) setImmediate(() => {
            if (dead || latest.done.length === games.length) return;
            dead = true; budget--; crashes++; ledger.close();
            if (latest.jobs.some(Boolean) && rng.random(2)) appendFileSync(path, '{"id":"0-1-');
            note('crash', undefined, false);
            resolve('crashed');
          });
        } }).then(() => resolve('finished'), () => resolve('halted'));
    });
    if (outcome === 'crashed') continue;
    if (outcome === 'halted') { halts++; budget = Math.max(0, budget - 1); note('stop', undefined, false); ledger.close(); dead = true; continue; }
    dead = true;
    publish('/dev/null', { name: 'x', gamesPerPairing: 2, entries: names.map(name => ({ name })) }, standings(names, games, ledger.records));
    published = true; note('publish', latest); ledger.close();
  }
  traces.push(steps);
}
rmSync(dir, { recursive: true });
console.log(`---- MODULE CupData ----\nSchedule == {${games.map(x => `<<${g(x.id)}, ${x.sides[0]}>>`).join(', ')}}\nTraces == <<\n${traces.map(t => `<<${t.join(',\n')}>>`).join(',\n')}\n>>\n====`);
console.error(`${traces.length} cups, ${states + traces.length} states, ${crashes} organizer crashes, ${lost} worker deaths, ${halts} halts`);
