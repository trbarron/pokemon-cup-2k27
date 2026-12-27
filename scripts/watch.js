// npm run watch -- <botA> <squadA> <botB> <squadB> [pairs]     plays games and makes watch.html, to see what a bot does
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { playMatch } from '../src/engine.js';
import { loadBot, loadSquad } from '../src/bots.js';
import { schedule, standings } from '../src/organizer.js';
import { buildShow } from '../src/show/build.js';

const [a, sa, b, sb, pairs = '2'] = process.argv.slice(2);
if (!sb) { console.error('usage: watch <bot> <squad> <bot> <squad> [games]'); process.exit(1); }
const bots = await Promise.all([a, b].map(x => loadBot(x, { output: 'inherit' })));
const stop = err => { console.error(err.message); process.exit(1); };
const names = bots.map((x, i) => i && x.name === bots[0].name ? `${x.name} 2` : x.name), squads = [loadSquad(sa), loadSquad(sb)];
const cup = { name: `${names[0]} v ${names[1]}`, entries: names.map((name, i) => ({ name, author: basename([sa, sb][i], '.txt'), squad: squads[i] })) };
const games = schedule(2, 2 * Number(pairs)), played = new Map();
for (const g of games) {
  const result = await playMatch({ seed: `61,62,${g.id.split('-')[2]},1`, teams: g.sides.map(e => squads[e]), bots: g.sides.map(e => bots[e]), keepLog: true }).catch(stop);
  const record = { id: g.id, winner: result.winner < 0 ? null : result.winner, turns: result.turns, capped: result.capped, picked: result.picked, bad: result.stats.map(s => s.errors + s.invalid), timeouts: result.stats.map(s => s.timeouts) };
  played.set(g.id, { result, record });
  console.log(`Game ${played.size}: ${record.winner === null ? 'tie' : `${names[g.sides[record.winner]]} won`} in ${result.turns} turns`);
  for (const [k, s] of result.stats.entries()) if (s.errors || s.invalid) console.log(`  ${names[g.sides[k]]}: ${(s.lastError ?? s.lastInvalid).split('\n')[0]}`);
}
const records = new Map([...played].map(([id, x]) => [id, x.record]));
writeFileSync('watch.html', await buildShow({ cup, games, records, table: standings(names, games, records), featured: Infinity, order: false, replay: async g => played.get(g.id) }));
console.log('Open watch.html in a browser');
