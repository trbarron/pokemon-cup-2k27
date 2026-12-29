// Runs a Python bot file in its own process, one process per match, and answers its questions.
import { spawn } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { Dex, PRNG, gen3 } from './dex.js';
import { makeScorer } from '../bots/heuristic.js';
import { containerCommand } from './container.js';

const WORKER = fileURLToPath(new URL('../python/worker.py', import.meta.url));
const GAME = JSON.parse(readFileSync(new URL('../python/gamedata.json', import.meta.url), 'utf8'));
const PYTHON = process.env.CUP_PYTHON ?? 'python3';
export const CLOCK_S = 25; // for a whole game, like a chess clock
const GRACE_MS = 2000; // a bot that ignores its clock is killed this long after it runs out
const MAX_LINE = 1 << 20;

/** The int-list form of a choice, for the side with these Pokemon and moves. Struggle uses [3, 0]; recharge turns use 0. */
const actionOf = (o, team, moves) => {
  const at = name => team.findIndex(p => p.species === name);
  return o.type === 'team' ? [2, ...o.species.map(at)] : o.type === 'switch' ? [1, at(o.species)]
    : o.move === 'struggle' ? [3, 0] : [0, Math.max(0, moves.indexOf(o.move))];
};
/** The int-list form of each legal choice, in the same order as view.legal. */
export function actionsOf(view) {
  const moves = view.mine.find(p => p.active)?.moves.map(m => m.id) ?? [];
  return view.legal.map(o => actionOf(o, view.mine, moves));
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const pickFrom = (actions, action) => {
  if (!Array.isArray(action)) return null;
  if (action[0] === 2) action = [2, action[1], ...action.slice(2).sort((a, b) => a - b)]; // only the lead's place matters
  const i = actions.findIndex(a => same(a, action));
  return i < 0 ? null : i;
};
const policy = view => {
  const score = makeScorer(view);
  let best = 0, high = -Infinity;
  view.legal.forEach((o, i) => { const s = score(o); if (s > high) { high = s; best = i; } });
  return best;
};

const MAX_SAVED = 2000; // about 26 KB each
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
/** Checks a bot's guess about the opposing Pokemon, using public data only. Returns it in the engine's form. */
export function checkGuess(guess, view) {
  const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const no = why => { throw new Error(`guess: ${why}`); };
  if (!plain(guess)) no('use a dictionary, such as {"Lapras": {"item": "leftovers"}}');
  const out = {};
  for (const [name, g] of Object.entries(guess)) {
    if (!view.foe.some(p => p.species === name)) no(`${name} is not in the opposing squad`);
    if (!plain(g)) no(`${name} must have a dictionary`);
    const own = out[name] = {}, data = GAME.species[name];
    const numbers = (key, max, rest) => {
      if (!plain(g[key]) || Object.entries(g[key]).some(([k, n]) => !STATS.includes(k) || !Number.isInteger(n) || n < 0 || n > max)) no(`${key} for ${name} must be whole numbers from 0 to ${max}, for ${STATS.join(', ')}`);
      return Object.fromEntries(STATS.map(k => [k, g[key][k] ?? rest]));
    };
    for (const key of Object.keys(g)) {
      if (g[key] === null) continue; // the same as no guess
      if (key === 'moves') {
        if (!Array.isArray(g.moves) || g.moves.length > 4) no(`moves for ${name} must be a list of not more than 4`);
        const bad = g.moves.find(m => typeof m !== 'string' || !Object.hasOwn(GAME.moves, m) || !data.moves.includes(m.startsWith('hiddenpower') ? 'hiddenpower' : m));
        if (bad !== undefined) no(`${name} cannot have the move ${bad}`);
        own.moves = g.moves;
      } else if (key === 'item') {
        const item = typeof g.item === 'string' && gen3.items.get(g.item);
        if (g.item !== '' && !(item && item.exists && item.gen <= 3)) no(`there is no item ${g.item}`);
        own.item = item ? item.id : '';
      } else if (key === 'ability') {
        own.ability = data.abilities.find(a => Dex.toID(a) === Dex.toID(g.ability)) ?? no(`${name} cannot have the ability ${g.ability}`);
      } else if (key === 'nature') {
        const nature = gen3.natures.get(g.nature);
        if (!nature.exists) no(`there is no nature ${g.nature}`);
        own.nature = nature.name;
      } else if (key === 'evs') {
        own.evs = numbers('evs', 255, 0);
        if (Object.values(own.evs).reduce((a, n) => a + n) > 510) no(`the EVs for ${name} are more than 510`);
      } else if (key === 'ivs') own.ivs = numbers('ivs', 31, 31);
      else if (key === 'brought') own.brought = typeof g.brought === 'boolean' ? g.brought : no(`brought for ${name} must be True or False`);
      else no(`${key} is not one of moves, item, ability, nature, evs, ivs and brought`);
    }
  }
  const picks = view.foe.filter(p => p.brought || (p.brought === null && out[p.species]?.brought)).length;
  if (picks > 4) no(`${picks} opposing Pokemon cannot be picks`);
  return out;
}

/** Answers a bot's look-ahead questions during one decision. */
class Desk {
  constructor(view, actions, sandbox) { this.now = view; this.nowActions = actions; this.boxes = []; this.guesses = 0; this.sandbox = sandbox; this.count = 0; }
  encode(view, actions = actionsOf(view)) {
    const { legal, ...rest } = view;
    return { ...rest, id: ++this.count, actions };
  }
  /** Saves a point in a simulation. Returns its number, and the opposing side's view. */
  save(box, view, actions) {
    const foeActions = actionsOf(box.foeView);
    return { box: this.boxes.push({ box, legal: view.legal, actions, foeActions }) - 1, foe: this.encode(box.foeView, foeActions) };
  }
  answer(q) {
    if (q.op === 'step' || q.op === 'after') {
      const entry = this.boxes[q.box];
      if (!entry) throw new Error('that sandbox is from an earlier decision');
      const { box, legal, actions, foeActions } = entry;
      const choose = (from, all, action) => action === null ? null : from[pickFrom(all, action) ?? -1]?.choice;
      const mine = choose(legal, actions, q.action), foe = choose(box.foeView.legal, foeActions, q.foe);
      if (mine === undefined || foe === undefined) return null;
      const prng = new PRNG(`${q.seed >>> 0 & 0xffff},${q.seed >>> 16 & 0xffff},27,2`), seed = [0, 0, 0, 0].map(() => prng.random(0x10000)).join(',');
      if (q.op === 'after') {
        if (this.boxes.length - this.guesses >= MAX_SAVED) throw new Error(`no more than ${MAX_SAVED} calls of after() per decision`);
        const next = box.after(mine, foe, seed);
        if (!next) return null;
        const nextActions = actionsOf(next.view);
        return { ...this.save(next, next.view, nextActions), state: this.encode(next.view, nextActions) };
      }
      const extra = Math.max(0, Math.min(5, q.extra | 0));
      const after = box.step(mine, foe, seed, extra ? policy : null, extra);
      return after && this.encode(after);
    }
    if (q.op === 'sandbox') {
      if (this.guesses >= 64) throw new Error('no more than 64 sandboxes per decision');
      const box = this.sandbox(undefined, q.guess ? checkGuess(q.guess, this.now) : {});
      this.guesses++;
      return this.save(box, this.now, this.nowActions);
    }
    throw new Error(`unknown request ${q.op}`);
  }
}

/** One running worker process. */
class Worker {
  constructor(path, { limit, output, container, runId = null }) {
    const { command, args, stop } = container ? containerCommand(path, String(limit), { runId })
      : { command: PYTHON, args: ['-s', '-P', '-B', WORKER, resolve(path), String(limit)] };
    this.stop = stop;
    this.child = spawn(command, args, {
      stdio: ['pipe', 'pipe', output], // fixed hashing, so sets iterate the same way every time
      env: { PATH: process.env.PATH, PYTHONHASHSEED: '0', OPENBLAS_NUM_THREADS: '1', ...(!container && process.env.CUP_PACKAGES && { PYTHONPATH: process.env.CUP_PACKAGES }), ...(container && Object.fromEntries(['HOME', 'DOCKER_HOST', 'XDG_RUNTIME_DIR'].filter(k => process.env[k]).map(k => [k, process.env[k]]))) },
    });
    this.waiting = null;
    this.lastLeft = 0;
    let buffer = '';
    this.child.stdout.setEncoding('utf8').on('data', chunk => {
      buffer += chunk;
      if (buffer.length > MAX_LINE) return this.fail(new Error('it sent too much data'));
      for (let at; (at = buffer.indexOf('\n')) >= 0;) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        let message;
        try { message = JSON.parse(line); } catch { return this.fail(new Error('it sent something unreadable')); }
        if ('ask' in message) this.reply(message);
        else this.settle(message);
      }
    });
    this.child.stdin.on('error', () => {});
    this.child.on('error', err => this.fail(new Error(`could not start ${command}: ${err.message}`)));
    this.child.on('exit', () => this.fail(new Error('its process stopped. It possibly used too much memory')));
  }
  send(message) { this.child.stdin.write(JSON.stringify(message) + '\n'); }
  reply(q) {
    let answer;
    try {
      if (!this.desk) throw new Error('that only works inside pick() and move()');
      answer = { re: q.ask, ok: this.desk.answer(q) ?? null };
    } catch (err) {
      answer = { re: q.ask, error: err.message };
    }
    if (!this.dead) this.send(answer);
  }
  /** Waits for the next message that isn't a question. */
  next(ms) {
    if (this.dead) return Promise.reject(this.dead);
    return new Promise((ok, bad) => {
      const timer = setTimeout(() => this.fail(Object.assign(new Error('out of time, and the bot had to be stopped'), { timeout: true })), ms);
      this.waiting = { ok, bad, timer, ends: performance.now() + ms };
    });
  }
  settle(message) { const w = this.waiting; this.waiting = null; if (w) { this.lastLeft = Math.max(0, w.ends - performance.now()); clearTimeout(w.timer); w.ok(message); } }
  fail(err) {
    if (!this.dead) this.stop?.();
    this.dead ??= err;
    this.child.kill('SIGKILL');
    const w = this.waiting; this.waiting = null;
    if (w) { clearTimeout(w.timer); w.bad(err); }
  }
  async ready() {
    const first = await this.next(5000 + GRACE_MS + 13_000); // starting a container can be slow on a busy computer
    if (first.invalid) throw new Error(first.invalid);
    return first.ready;
  }
}

/** Validates a bot file. Returns its class name, or throws with a reason its author can act on. */
export async function checkPythonBot(path, { container = false, runId = null } = {}) {
  const w = new Worker(path, { limit: '--check', output: 'ignore', container, runId });
  try { return await w.ready(); } finally { w.fail(new Error('done')); }
}

/** Wraps a bot file for playMatch. `output: 'inherit'` shows the bot's print() output. Use `container` for code you don't trust. */
export async function pythonBot(path, { clock = CLOCK_S, output = 'ignore', container = false, runId = null } = {}) {
  const name = await checkPythonBot(path, { container, runId });
  return {
    name, path: basename(path),
    /**
     * Starts a fresh process, so nothing carries over from one match to the next. In a replay, pass { outAt } from the
     * recorded game: the clock then runs out at the same decision, however fast this computer is.
     * If the process dies, decide() throws an error with `crashed`, and the match must be abandoned.
     */
    async open(player, replay = null) {
      const total = replay ? clock * 10 : clock;
      const worker = new Worker(path, { limit: total, output, container, runId });
      let turn = 0, left = total, outAt = null;
      const late = () => { outAt ??= turn; return Object.assign(new Error('out of time'), { timeout: true }); };
      try { await worker.ready(); } catch (err) { worker.fail(err); throw err; }
      return {
        name,
        async decide(view, { rng, sandbox, history, foeFallback }) {
          const id = ++turn;
          if (left <= 0 || (replay?.outAt && turn >= replay.outAt)) throw late();
          const actions = actionsOf(view);
          worker.desk = new Desk(view, actions, sandbox);
          const { legal, ...rest } = view, theirs = foeFallback?.();
          worker.send({ move: id, player, seed: rng.random(0x7fffffff), state: { ...rest, id: 0, actions, history: history?.() ?? [],
            foe_fallback: theirs ? actionOf(theirs, view.foe, view.foe.find(p => p.active)?.moves ?? []) : null } });
          const result = await worker.next(left * 1000 + GRACE_MS).catch(err => {
            if (err.timeout) { left = 0; throw late(); }
            throw Object.assign(new Error(`${name} crashed: ${err.message}`), { fatal: true, crashed: true });
          });
          const hostLeft = Math.max(0, (worker.lastLeft - GRACE_MS) / 1000);
          const reported = typeof result.clock === 'number' && Number.isFinite(result.clock) ? result.clock : 0;
          left = Math.max(0, Math.min(left, reported, hostLeft));
          if (result.timeout) throw late();
          if (result.error) throw new Error(result.error);
          const index = pickFrom(actions, result.action);
          if (index === null) throw new Error(`${JSON.stringify(result.action)} is not in g.legal_actions`);
          return index;
        },
        clockUsed: () => total - left,
        /** The decision where the clock ran out, counting from 1, or null. */
        outAt: () => outAt,
        close() { worker.fail(new Error('match over')); },
      };
    },
  };
}
