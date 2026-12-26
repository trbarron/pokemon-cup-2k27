// Plays scheduled cup games, either here or in a forked worker process.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playMatch } from './engine.js';
import { loadBot } from './bots.js';
import { ModelDesk, liveProvider } from './models.js';
import { gameSeed, loadCup, schedule } from './organizer.js';

/** Returns play(game, options), which resolves to { record, result }. Pass `recorded`, a finished game's record, to replay it with the same model answers and the same clock. */
export async function cupPlayer(cup, { provider, container = false } = {}) {
  const bots = await Promise.all(cup.entries.map(e => loadBot(e.bot, { container })));
  return async (game, { recorded, ...options } = {}) => {
    if (cup.models && !recorded) provider ??= liveProvider();
    const models = [0, 1].map(side => new ModelDesk(cup.models ? { provider, tape: recorded?.calls[side] } : {}));
    const result = await playMatch({ models, replays: recorded?.outAt.map(outAt => ({ outAt })), seed: gameSeed(cup.seed, game.id), teams: game.sides.map(e => cup.entries[e].squad), bots: game.sides.map(e => bots[e]), ...options });
    return { result, record: { id: game.id, winner: result.winner < 0 ? null : result.winner, turns: result.turns, capped: result.capped, picked: result.picked,
      bad: result.stats.map(s => s.errors + s.invalid), timeouts: result.stats.map(s => s.timeouts), clockUsed: result.stats.map(s => Number(s.clockUsed.toFixed(2))), outAt: result.stats.map(s => s.outAt), ...(cup.models && { calls: models.map(m => m.log) }) } };
  };
}

/** A pool of worker processes. play(w, game) rejects if worker w dies; the next call starts a new one. */
export function pool(dir, { container = false } = {}) {
  const kids = [];
  return {
    play(w, game) {
      kids[w] ??= fork(fileURLToPath(import.meta.url), [dir], { env: { ...process.env, CUP_WORKER: container ? 'container' : 'process' } });
      const kid = kids[w];
      return new Promise((ok, bad) => {
        const done = m => { kid.off('exit', died); m.error ? bad(new Error(m.error)) : ok(m); };
        const died = (code, signal) => { kid.off('message', done); kids[w] = null; bad(new Error(`worker stopped (${signal ?? code})`)); };
        kid.once('message', done); kid.once('exit', died);
        kid.send(game.id, err => { if (err) kid.kill('SIGKILL'); });
      });
    },
    close() { for (const k of kids) k?.kill('SIGKILL'); },
  };
}

if (process.env.CUP_WORKER && process.argv[1] === fileURLToPath(import.meta.url)) {
  const cup = loadCup(process.argv[2]);
  const games = new Map(schedule(cup.entries.length, cup.gamesPerPairing).map(g => [g.id, g]));
  const ready = cupPlayer(cup, { container: process.env.CUP_WORKER === 'container' });
  ready.catch(() => {});
  process.on('message', async id => {
    try { process.send((await (await ready)(games.get(id))).record); } catch (err) { process.send({ error: err.message }); }
  });
  process.on('disconnect', () => process.exit()); // the organizer has gone away
}
