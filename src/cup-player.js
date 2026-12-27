// Plays scheduled cup games, either here or in a forked worker process.
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { playMatch } from './engine.js';
import { loadBot } from './bots.js';
import { ModelDesk, liveProvider } from './models.js';
import { killRunContainers } from './container.js';
import { gameSeed, loadCup, schedule } from './organizer.js';

export const MAX_CRASHES = 3;

/**
 * Returns play(game, options), which resolves to { record, result }. Pass `recorded`, a finished game's record, to
 * replay it with the same model answers and the same clock.
 *
 * If a bot's process dies, the game starts again with the same seed and the same model answers, so a crash
 * can't be used to get better luck. A bot that crashes MAX_CRASHES times in one game loses it.
 */
export async function cupPlayer(cup, { provider, container = false, runId = null } = {}) {
  const bots = await Promise.all(cup.entries.map(e => loadBot(e.bot, { container, runId })));
  return async (game, { recorded, ...options } = {}) => {
    if (recorded && recorded.forfeit !== null) return forfeit(recorded);
    if (cup.models && !recorded) provider ??= liveProvider();
    const crashes = [0, 0];
    let tapes = recorded?.calls ?? [null, null];
    for (;;) {
      const models = tapes.map(tape => new ModelDesk(cup.models ? { provider: recorded ? null : provider, tape } : {}));
      const calls = cup.models && { calls: models.map(m => m.log) };
      try {
        const result = await playMatch({ models, replays: recorded?.outAt.map(outAt => ({ outAt })), seed: gameSeed(cup.seed, game.id), teams: game.sides.map(e => cup.entries[e].squad), bots: game.sides.map(e => bots[e]), ...options });
        return { result, record: { id: game.id, winner: result.winner < 0 ? null : result.winner, turns: result.turns, capped: result.capped, picked: result.picked, forfeit: null, crashes,
          bad: result.stats.map(s => s.errors + s.invalid), timeouts: result.stats.map(s => s.timeouts), clockUsed: result.stats.map(s => Number(s.clockUsed.toFixed(2))), outAt: result.stats.map(s => s.outAt), ...calls } };
      } catch (err) {
        if (!err.crashed) throw err;
        tapes = models.map(m => m.saved);
        if (++crashes[err.side] === MAX_CRASHES) return { ...forfeit({ id: game.id, winner: 1 - err.side, turns: 0, capped: false, picked: [[], []], forfeit: err.side, crashes,
          bad: [0, 0], timeouts: [0, 0], clockUsed: [0, 0], outAt: [null, null], ...(calls && { calls: tapes }) }), error: err.message };
      }
    }
  };
}
/** The outcome of a game that was lost by crashing. There is no battle to show. */
const forfeit = record => ({ record, result: { left: [0, 0], log: [] } });

/** A pool of worker processes. play(w, game) rejects if worker w dies; the next call starts a new one. */
export function pool(dir, { container = false } = {}) {
  const kids = [], runId = randomUUID();
  const killWorker = k => {
    if (!container && process.platform !== 'win32' && k.pid) {
      try { process.kill(-k.pid, 'SIGKILL'); return; } catch (err) { if (err.code === 'ESRCH') return; }
    }
    try { k.kill('SIGKILL'); } catch {}
  };
  return {
    runId,
    play(w, game) {
      kids[w] ??= fork(fileURLToPath(import.meta.url), [dir], {
        env: { ...process.env, CUP_WORKER: container ? 'container' : 'process', CUP_RUN_ID: runId },
        detached: !container && process.platform !== 'win32',
      });
      const kid = kids[w];
      return new Promise((ok, bad) => {
        const done = m => { kid.off('exit', died); m.error ? bad(new Error(m.error)) : ok(m); };
        const died = (code, signal) => { kid.off('message', done); kids[w] = null; bad(new Error(`worker stopped (${signal ?? code})`)); };
        kid.once('message', done); kid.once('exit', died);
        kid.send(game.id, err => { if (err) killWorker(kid); });
      });
    },
    close() {
      for (const k of kids) if (k) killWorker(k);
      if (container) killRunContainers(runId);
    },
  };
}

if (process.env.CUP_WORKER && process.argv[1] === fileURLToPath(import.meta.url)) {
  const cup = loadCup(process.argv[2]);
  const games = new Map(schedule(cup.entries.length, cup.gamesPerPairing).map(g => [g.id, g]));
  const ready = cupPlayer(cup, { container: process.env.CUP_WORKER === 'container', runId: process.env.CUP_RUN_ID || null });
  ready.catch(() => {});
  process.on('message', async id => {
    try { process.send((await (await ready)(games.get(id))).record); } catch (err) { process.send({ error: err.message }); }
  });
  process.on('disconnect', () => process.exit()); // the organizer has gone away
}
