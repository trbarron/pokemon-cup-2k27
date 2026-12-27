// npm run watch -- <botA> <squadA> <botB> <squadB> [pairs] [--mock-models]     plays games and makes watch.html, to see what a bot does
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { playMatch } from '../src/engine.js';
import { loadBot, loadSquad } from '../src/bots.js';
import { ModelDesk, mockProvider } from '../src/models.js';
import { schedule, standings } from '../src/organizer.js';
import { buildShow } from '../src/show/build.js';

const rawArgs = process.argv.slice(2);
const useMockModels = rawArgs.includes('--mock-models');
const [a, sa, b, sb, pairsArg = '2'] = rawArgs.filter(x => x !== '--mock-models');
const stop = err => { console.error(err?.message ?? err); process.exit(1); };
if (!a || !sa || !b || !sb) stop(new Error('usage: watch <bot> <squad> <bot> <squad> [pairs] [--mock-models]'));
const pairs = Number(pairsArg);
if (!Number.isInteger(pairs) || pairs < 1) stop(new Error('pairs must be a whole number, 1 or more'));
let squads;
try { squads = [loadSquad(sa), loadSquad(sb)]; } catch (err) { stop(err); }
const bots = await Promise.all([a, b].map(x => loadBot(x, { output: 'inherit' }))).catch(stop);
const provider = useMockModels ? mockProvider() : null;
const names = bots.map((x, i) => i && x.name === bots[0].name ? `${x.name} 2` : x.name);
const cup = { name: `${names[0]} v ${names[1]}`, entries: names.map((name, i) => ({ name, author: basename([sa, sb][i], '.txt'), squad: squads[i] })) };
const games = schedule(2, 2 * pairs), played = new Map();
for (const g of games) {
  const models = provider ? [new ModelDesk({ provider }), new ModelDesk({ provider })] : [];
  const result = await playMatch({ seed: `61,62,${g.id.split('-')[2]},1`, teams: g.sides.map(e => squads[e]), bots: g.sides.map(e => bots[e]), models, keepLog: true }).catch(stop);
  const record = { id: g.id, winner: result.winner < 0 ? null : result.winner, turns: result.turns, capped: result.capped, picked: result.picked, bad: result.stats.map(s => s.errors + s.invalid), timeouts: result.stats.map(s => s.timeouts), ...(provider && { calls: models.map(m => m.log) }) };
  played.set(g.id, { result, record });
  console.log(`Game ${played.size}: ${record.winner === null ? 'tie' : `${names[g.sides[record.winner]]} won`} in ${result.turns} turns`);
  for (const [k, s] of result.stats.entries()) if (s.errors || s.invalid) console.log(`  ${names[g.sides[k]]}: ${(s.lastError ?? s.lastInvalid).split('\n')[0]}`);
}
const records = new Map([...played].map(([id, x]) => [id, x.record]));
writeFileSync('watch.html', await buildShow({ cup, games, records, table: standings(names, games, records), featured: Infinity, order: false, replay: async g => played.get(g.id) }));
console.log(`Open watch.html in a browser${useMockModels ? ' (mock models on)' : ''}`);
