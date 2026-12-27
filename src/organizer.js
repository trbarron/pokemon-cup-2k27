// Runs a Cup: a fair schedule, a crash-safe results file, and standings.
// verify/tla/Cup.tla models this file. Run verify/run.py after changing it.
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, fsyncSync, ftruncateSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEAMS, team, parseSquad, checkTeam } from './sets.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sha = text => createHash('sha256').update(text).digest('hex');
const NAME = /^[A-Za-z][A-Za-z0-9_-]{2,23}$/; // same rule as the Camel Up Cup
export const MAX_TRIES = 3;

/** Reads and checks cup.json. Throws one error listing every problem. */
export function loadCup(dir) {
  const cup = JSON.parse(readFileSync(join(dir, 'cup.json'), 'utf8'));
  const problems = [], names = new Set();
  if (typeof cup.name !== 'string' || !cup.name) problems.push('the cup needs a name');
  if (typeof cup.seed !== 'string' || !cup.seed) problems.push('the cup needs a seed (any text)');
  if (!Number.isInteger(cup.gamesPerPairing) || cup.gamesPerPairing < 2 || cup.gamesPerPairing % 2) problems.push('gamesPerPairing must be an even number, so each side goes first equally often');
  if (!Array.isArray(cup.entries) || cup.entries.length < 2) problems.push('a cup needs at least two entries');
  const entries = (cup.entries ?? []).map((e, i) => {
    const where = e.name ?? `entry ${i + 1}`;
    if (!NAME.test(e.name ?? '')) problems.push(`${where}: names are 3 to 24 letters, digits, _ or -, starting with a letter`);
    if (names.has(String(e.name).toLowerCase())) problems.push(`${where}: that name is used twice`);
    names.add(String(e.name).toLowerCase());
    const isFile = String(e.bot).endsWith('.py');
    const bot = isFile ? resolve(dir, e.bot) : e.bot;
    if (isFile ? !existsSync(bot) : !/^[a-z]+$/.test(e.bot ?? '') || !existsSync(join(ROOT, 'bots', `${e.bot}.js`))) problems.push(`${where}: no bot called ${e.bot}`);
    let squad = null;
    const file = resolve(dir, String(e.squad));
    if (Object.hasOwn(TEAMS, e.squad)) squad = team(TEAMS[e.squad]);
    else if (existsSync(file)) squad = parseSquad(readFileSync(file, 'utf8'));
    else problems.push(`${where}: no squad called ${e.squad}`);
    for (const p of (squad && checkTeam(squad)) || []) problems.push(`${where}: ${p}`);
    return { name: e.name, author: e.author ?? null, bot, squad };
  });
  if (cup.models !== undefined && !(cup.models?.maxSpendUsd > 0)) problems.push('models needs a maxSpendUsd, such as { "maxSpendUsd": 50 }');
  if (problems.length) throw new Error(problems.join('\n'));
  return { name: cup.name, seed: cup.seed, gamesPerPairing: cup.gamesPerPairing, models: cup.models ?? null, entries };
}

/** Changes whenever anything that could affect a result changes, so a run can't resume on different code. */
export function fingerprint(cup, runner = 'process') {
  const code = ['src', 'bots', 'python', 'data'].flatMap(d => readdirSync(join(ROOT, d)).filter(f => (d === 'bots' ? /\.js$/ : /\.(js|py|json)$/).test(f)).sort().map(f => [`${d}/${f}`, sha(readFileSync(join(ROOT, d, f)))]));
  const entries = cup.entries.map(e => ({ ...e, bot: e.bot.endsWith('.py') ? sha(readFileSync(e.bot)) : e.bot }));
  return sha(JSON.stringify({ cup: { ...cup, models: !!cup.models, entries }, runner, code, lock: sha(readFileSync(join(ROOT, 'package-lock.json'))) }));
}

/** Every pairing, gamesPerPairing times, alternating who is side 0. Played in rounds, so partial standings stay fair. */
export function schedule(entries, gamesPerPairing) {
  const games = [];
  for (let k = 0; k < gamesPerPairing; k++) for (let a = 0; a < entries; a++) for (let b = a + 1; b < entries; b++) {
    games.push({ id: `${a}-${b}-${k}`, sides: k % 2 ? [b, a] : [a, b] });
  }
  return games;
}
export const gameSeed = (cupSeed, id) => { const h = createHash('sha256').update(`${cupSeed}|${id}`).digest(); return [0, 2, 4, 6].map(i => h.readUInt16LE(i)).join(','); };

/** Read-only view of results.jsonl. Ignores any trailing incomplete line without modifying the file. */
export function readLedger(path, print) {
  const records = new Map();
  const raw = readFileSync(path);
  const end = raw.lastIndexOf(10) + 1;
  const lines = raw.subarray(0, end).toString('utf8').split('\n').slice(0, -1);
  if (!lines.length) return { records };
  const found = JSON.parse(lines[0]).fingerprint;
  if (found !== print) throw new Error('These results came from different code, bots, squads or settings. Start a new cup folder, or restore what changed.');
  for (const line of lines.slice(1)) {
    const r = JSON.parse(line);
    if (records.has(r.id)) throw new Error(`${path} lists game ${r.id} twice`);
    records.set(r.id, r);
  }
  return { records };
}

/** The results file: a header line, then one line per finished game, flushed before it counts. */
export class Ledger {
  constructor(path, print) {
    this.path = path; this.records = new Map();
    if (existsSync(path)) {
      const raw = readFileSync(path);
      const end = raw.lastIndexOf(10) + 1; // a crash can leave half a line at the end
      const lines = raw.subarray(0, end).toString('utf8').split('\n').slice(0, -1);
      this.fd = openSync(path, 'r+');
      if (end < raw.length) { ftruncateSync(this.fd, end); fsyncSync(this.fd); }
      closeSync(this.fd);
      this.fd = openSync(path, 'a');
      if (lines.length) {
        const found = JSON.parse(lines[0]).fingerprint;
        if (found !== print) { closeSync(this.fd); throw new Error('These results came from different code, bots, squads or settings. Start a new cup folder, or restore what changed.'); }
        for (const line of lines.slice(1)) {
          const r = JSON.parse(line);
          if (this.records.has(r.id)) throw new Error(`${path} lists game ${r.id} twice`);
          this.records.set(r.id, r);
        }
        return;
      }
    } else this.fd = openSync(path, 'a');
    this.write({ fingerprint: print });
  }
  write(value) {
    const line = Buffer.from(JSON.stringify(value) + '\n');
    for (let at = 0; at < line.length;) at += writeSync(this.fd, line, at);
    fsyncSync(this.fd);
  }
  append(record) {
    if (this.records.has(record.id)) throw new Error(`game ${record.id} already has a result`);
    this.write(record);
    this.records.set(record.id, record);
  }
  close() { closeSync(this.fd); }
}

/** Stops two organizers from writing to one cup. Returns a release function. */
export function lock(path) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { const fd = openSync(path, 'wx'); writeSync(fd, String(process.pid)); closeSync(fd); return () => rmSync(path, { force: true }); } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const pid = Number(readFileSync(path, 'utf8'));
      let alive = true;
      try { process.kill(pid, 0); } catch (e) { alive = e.code === 'EPERM'; }
      if (!pid || alive) throw new Error(`This cup is already being run (process ${pid || 'unknown'}). If it isn't, delete ${path}.`);
      rmSync(path, { force: true }); // left behind by a crash
    }
  }
  throw new Error(`Could not lock ${path}`);
}

/**
 * Plays every game without a result. `play(worker, game)` resolves to a record, or rejects if the worker
 * died; the game is then tried again, and after MAX_TRIES the run halts rather than skipping it.
 */
export async function runGames({ games, ledger, play, workers = 1, onEvent = () => {} }) {
  const done = new Set(ledger.records.keys());
  const jobs = Array(workers).fill(null), tries = new Map();
  let halted = null;
  const tell = (type, extra) => onEvent({ type, done: [...done], jobs: jobs.map(j => j?.id ?? null), tries: Object.fromEntries(tries), halted: !!halted, ...extra });
  tell('start');
  await Promise.all(jobs.map(async (_, w) => {
    while (!halted) {
      const game = games.find(g => !done.has(g.id) && !jobs.some(j => j?.id === g.id));
      if (!game) break; // a game that fails goes back to the lane that lost it
      jobs[w] = game;
      tell('assign', { worker: w });
      let record;
      try {
        record = await play(w, game);
        if (record?.id !== game.id) throw new Error(`worker answered for game ${record?.id}`);
      } catch (err) {
        jobs[w] = null;
        tries.set(game.id, (tries.get(game.id) ?? 0) + 1);
        if (tries.get(game.id) >= MAX_TRIES) halted ??= new Error(`Game ${game.id} failed ${MAX_TRIES} times: ${err.message}. Nothing was lost; fix the cause and run again.`);
        tell('lost', { worker: w });
        continue;
      }
      ledger.append(record);
      done.add(game.id);
      jobs[w] = null;
      tell('finish', { worker: w });
    }
  }));
  if (halted) throw halted;
}

/**
 * Ranks entries by win rate. A tie is half a win each. Equal win rates share a rank, except for first
 * place: there, the games between the tied entries decide. `playoff` lists any that are still tied.
 */
export function standings(names, games, records) {
  const rows = names.map(name => ({ name, games: 0, wins: 0, losses: 0, ties: 0, winRate: 0, badChoices: 0, timeouts: 0, crashes: 0, against: {} }));
  let played = 0;
  for (const g of games) {
    const r = records.get(g.id);
    if (!r) continue;
    played++;
    g.sides.forEach((e, side) => {
      const row = rows[e], foe = names[g.sides[1 - side]];
      const points = r.winner === null ? 0.5 : +(r.winner === side);
      row.games++;
      row[points === 1 ? 'wins' : points ? 'ties' : 'losses']++;
      row.badChoices += r.bad[side]; row.timeouts += r.timeouts[side]; row.crashes += r.crashes?.[side] ?? 0;
      const h = row.against[foe] ??= { games: 0, points: 0 };
      h.games++; h.points += points;
    });
  }
  for (const r of rows) r.winRate = r.games ? (r.wins + r.ties / 2) / r.games : 0;
  rows.sort((a, b) => b.winRate - a.winRate || (a.name < b.name ? -1 : 1));
  const top = rows.filter(r => r.games && r.winRate === rows[0].winRate);
  const among = r => top.reduce((s, foe) => s + (r.against[foe.name]?.points ?? 0), 0);
  if (top.length > 1) {
    const points = new Map(top.map(r => [r, among(r)]));
    top.sort((a, b) => points.get(b) - points.get(a) || (a.name < b.name ? -1 : 1));
    rows.splice(0, top.length, ...top);
  }
  const playoff = top.length > 1 ? top.filter(r => among(r) === among(top[0])).map(r => r.name) : [];
  rows.forEach((r, i) => {
    const level = i && rows[i - 1].winRate === r.winRate && (i >= top.length || among(rows[i - 1]) === among(r));
    r.rank = level ? rows[i - 1].rank : i + 1;
  });
  return { complete: played === games.length, played, total: games.length, rows, playoff: playoff.length > 1 ? playoff : [] };
}
/** Writes standings.json, and only for a finished cup. */
export function publish(path, cup, table) {
  if (!table.complete) throw new Error(`Only ${table.played} of ${table.total} games are finished`);
  writeFileSync(path, JSON.stringify({ cup: cup.name, gamesPerPairing: cup.gamesPerPairing, playoff: table.playoff, entries: table.rows.map(r => ({ ...r, author: cup.entries.find(e => e.name === r.name).author })) }, null, 1) + '\n');
}
/**
 * Writes a cup folder, inside the first one, for entries that are still tied for first place. The bots and
 * squads are copied, so later changes can't touch it. Returns its path. Safe to call again.
 */
export function makePlayoff(dir, tied) {
  const cup = JSON.parse(readFileSync(join(dir, 'cup.json'), 'utf8')), target = join(dir, 'playoff');
  mkdirSync(target, { recursive: true });
  const copy = (e, key, ext) => { const from = resolve(dir, String(e[key])); if (!existsSync(from) || !String(e[key]).endsWith(ext)) return e[key]; const to = `${e.name}${ext}`; copyFileSync(from, join(target, to)); return to; };
  const playoff = { ...cup, name: `${cup.name} playoff`, seed: `${cup.seed} playoff`, gamesPerPairing: 10,
    entries: tied.map(name => { const e = cup.entries.find(x => x.name === name); return { ...e, bot: copy(e, 'bot', '.py'), squad: copy(e, 'squad', '.txt') }; }) };
  const file = join(target, 'cup.json'), text = JSON.stringify(playoff, null, 2) + '\n';
  if (existsSync(join(target, 'results.jsonl')) && existsSync(file) && readFileSync(file, 'utf8') !== text) throw new Error(`${target} already has results from different settings`);
  writeFileSync(file, text);
  return target;
}
export const cupPaths = dir => ({ results: join(dir, 'results.jsonl'), lock: join(dir, 'cup.lock'), standings: join(dir, 'standings.json'), show: join(dir, 'show.html') });
