// node scripts/trials.js ladder <botA> <botB> <reps> [workers]   every starter-team pairing, bots swap teams on the same seed
// node scripts/trials.js species <bot> <games> [workers]         random six-species teams, same bot on both sides
// A bot is a house bot name or a Python file such as bots/StarterStan.py.
// Set SQUAD=4 to use random teams of four with nothing left to pick.
// node scripts/trials.js swap <botA> <botB> <matchups> [workers]  random teams; 4 games per matchup: 2 seeds, bots swap teams
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { playMatch } from '../src/engine.js';
import { loadBot, botLabel } from '../src/bots.js';
import { PRNG } from '../src/dex.js';
import { SPECIES } from '../src/pool.js';
import { TEAMS, team } from '../src/sets.js';

const [mode, ...rest] = process.argv.slice(2);
const names = Object.keys(TEAMS);
const args = mode === 'swap' ? { a: rest[0], b: rest[1], n: 4 * Number(rest[2]) } : mode === 'ladder' ? { a: rest[0], b: rest[1], n: 32 * Number(rest[2]) } : { a: rest[0], b: rest[0], n: Number(rest[1]) };
const SQUAD = Number(process.env.SQUAD ?? 6);
const workers = Number(rest[mode === 'species' ? 2 : 3] ?? 1);

async function play(i, bots) {
  if (mode === 'ladder') {
    const g = i >> 1, flip = i & 1, ta = names[g % 4], tb = names[(g >> 2) % 4]; // side 0 holds ta
    const r = await playMatch({ seed: `11,22,33,${g}`, teams: [team(TEAMS[ta]), team(TEAMS[tb])], bots: flip ? [bots[1], bots[0]] : bots });
    const s = flip ? [r.stats[1], r.stats[0]] : r.stats;
    return { i, teamA: flip ? tb : ta, teamB: flip ? ta : tb, a: r.winner < 0 ? 0.5 : +(r.winner === flip), side0: +(r.winner === 0), turns: r.turns, capped: r.capped, stats: s };
  }
  const match = mode === 'swap' ? i >> 2 : i, flip = mode === 'swap' ? i & 1 : 0;
  const rng = new PRNG(`44,55,66,${match}`), teams = [0, 1].map(() => shuffled(rng).slice(0, SQUAD));
  const r = await playMatch({ seed: `77,88,99,${mode === 'swap' ? i >> 1 : i}`, teams: teams.map(team), bots: flip ? [bots[1], bots[0]] : bots });
  return { i, teams, picked: r.picked, a: r.winner < 0 ? 0.5 : +(r.winner === flip), side0: +(r.winner === 0), turns: r.turns, capped: r.capped, stats: flip ? [r.stats[1], r.stats[0]] : r.stats };
}
function shuffled(rng) { const a = SPECIES.slice(); rng.shuffle(a); return a; }

if (process.env.SHARD) {
  const shard = Number(process.env.SHARD);
  const bots = await Promise.all([args.a, args.b].map(b => loadBot(b)));
  for (let i = shard - 1; i < args.n; i += workers) process.send(await play(i, bots));
  process.disconnect();
} else {
  const start = Date.now(), games = [];
  await Promise.all(Array.from({ length: workers }, (_, k) => new Promise((ok, bad) => {
    const c = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { env: { ...process.env, SHARD: k + 1 } });
    c.on('message', m => games.push(m)); c.on('exit', code => code ? bad(new Error(`worker exited ${code}`)) : ok());
  })));
  games.sort((x, y) => x.i - y.i);
  const n = games.length, avg = f => games.reduce((s, g) => s + f(g), 0) / n;
  const out = { mode, ...args, n, seconds: (Date.now() - start) / 1000, winA: avg(g => g.a), ci95: 1.96 * Math.sqrt(0.25 / n), side0: avg(g => g.side0), turns: avg(g => g.turns),
    capped: games.filter(g => g.capped).length, maxLegal: Math.max(...games.flatMap(g => g.stats.map(s => s.maxLegal))),
    invalid: [0, 1].map(k => games.reduce((s, g) => s + g.stats[k].invalid, 0)), errors: [0, 1].map(k => games.reduce((s, g) => s + g.stats[k].errors, 0)),
    problem: games.flatMap(g => g.stats.map(s => s.lastError ?? s.lastInvalid)).find(Boolean), msPerDecision: [0, 1].map(k => avg(g => g.stats[k].ms / g.stats[k].decisions)) };
  const rate = (gs, f) => gs.length ? { n: gs.length, win: gs.reduce((s, g) => s + f(g), 0) / gs.length } : null;
  if (mode === 'ladder') {
    out.byTeamA = Object.fromEntries(names.map(t => [t, rate(games.filter(g => g.teamA === t), g => g.a)]));
    out.cells = Object.fromEntries(names.flatMap(x => names.map(y => [`${x} v ${y}`, rate(games.filter(g => g.teamA === x && g.teamB === y), g => g.a)])));
    out.teamWin = Object.fromEntries(names.map(t => { // non-mirror games only
      const gs = games.filter(g => g.teamA !== g.teamB && (g.teamA === t || g.teamB === t)); return [t, rate(gs, g => g.teamA === t ? g.a : 1 - g.a)]; }));
  } else if (mode === 'swap') {
    // Average out the pilots within each seed, then see how far two independent seeds agree on which team wins.
    const m = Array.from({ length: n / 4 }, (_, k) => games.slice(4 * k, 4 * k + 4).map(g => g.side0 - 0.5));
    const cov = m.reduce((s, g) => s + (g[0] + g[1]) / 2 * (g[2] + g[3]) / 2, 0) / m.length;
    out.botEdge = out.winA - 0.5;
    out.teamEdgeSd = Math.sqrt(Math.max(0, cov)); // typical swing in win chance from the team matchup
    out.sameBotWonBoth = m.reduce((s, g, k) => s + [0, 2].filter(j => games[4 * k + j].a === games[4 * k + j + 1].a).length, 0) / (2 * m.length);
    out.sweeps = [1, 0].map(v => m.reduce((s, _, k) => s + [0, 2].filter(j => games[4 * k + j].a === v && games[4 * k + j + 1].a === v).length, 0));
  } else {
    const s = Object.fromEntries(SPECIES.map(x => [x, { n: 0, w: 0, pn: 0, pw: 0 }]));
    for (const g of games) g.teams.forEach((t, k) => t.forEach(x => { s[x].n++; s[x].w += k ? 1 - g.a : g.a; if (g.picked[k].includes(x)) { s[x].pn++; s[x].pw += k ? 1 - g.a : g.a; } }));
    out.species = Object.entries(s).map(([name, v]) => ({ name, n: v.n, win: v.w / v.n, pick: v.pn / v.n, winPicked: v.pw / v.pn, z: (v.w / v.n - 0.5) / Math.sqrt(0.25 / v.n) })).sort((x, y) => y.win - x.win);
  }
  const file = `results/${mode}-${botLabel(args.a)}${mode === 'species' ? '' : `-v-${botLabel(args.b)}`}${SQUAD === 6 ? '' : `-squad${SQUAD}`}.json`;
  writeFileSync(new URL(`../${file}`, import.meta.url), JSON.stringify(out, null, 1) + '\n');
  const { species, ...brief } = out;
  console.log(JSON.stringify(brief));
}
