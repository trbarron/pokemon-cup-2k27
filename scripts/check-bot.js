// npm run check-bot -- bots/StarterStan.py [squad] [--mock-models]     checks a bot the way the Cup will
import { existsSync, readFileSync } from 'node:fs';
import { playMatch } from '../src/engine.js';
import { pythonBot, CLOCK_S } from '../src/python-bot.js';
import { loadBot } from '../src/bots.js';
import { ModelDesk, mockProvider } from '../src/models.js';
import { TEAMS, team, parseSquad, checkTeam } from '../src/sets.js';

const rawArgs = process.argv.slice(2);
const useMockModels = rawArgs.includes('--mock-models');
const [path, squadName = 'Kanto'] = rawArgs.filter(a => a !== '--mock-models');
const fail = msg => { console.log(`FAIL  ${msg}`); process.exit(1); };
if (!path) fail('usage: npm run check-bot -- path/to/bot.py [squad] [--mock-models]');
if (!TEAMS[squadName] && !existsSync(squadName)) fail(`no starter team or file called ${squadName}`);
const squad = TEAMS[squadName] ? team(TEAMS[squadName]) : parseSquad(readFileSync(squadName, 'utf8'));
const problems = checkTeam(squad);
if (problems) fail(`squad: ${problems.join('; ')}`);
const bot = await pythonBot(path).catch(err => fail(err.message));
console.log(`ok    ${bot.name} loads`);
if (!/\bdef\s+pick\b/.test(readFileSync(path, 'utf8'))) console.log('note  there is no pick() method, so the first four Pokémon in the squad are always picked');

const foe = await loadBot('heuristic');
const provider = useMockModels ? mockProvider() : null;
const desks = [0, 1, 2, 3].map(() => new ModelDesk(provider ? { provider } : {}));
const run = (i, desk = desks[i], replay = null) => playMatch({
  seed: `31,41,59,${i}`, teams: [squad, team(Object.values(TEAMS)[i % 4])], bots: [bot, foe],
  models: [desk], replays: replay ? [replay] : [], keepLog: true,
}).catch(err => fail(err.message));
const games = await Promise.all([0, 1, 2, 3].map(i => run(i)));
const mine = games.map(g => g.stats[0]);
const bad = mine.find(s => s.errors || s.invalid);
if (bad) fail(`${mine.reduce((n, s) => n + s.errors + s.invalid, 0)} bad decisions in 4 games. Last one: ${bad.lastError ?? bad.lastInvalid}`);
console.log(`ok    4 games, no errors${useMockModels ? ' (mock models on)' : ''}`);
const again = await run(0, new ModelDesk(useMockModels ? { tape: desks[0].log } : {}), { outAt: games[0].stats[0].outAt });
const clean = g => g.log.filter(l => !l.startsWith('|t:|')).join('\n');
if (clean(again) !== clean(games[0])) fail('the same match played out differently the second time. Avoid anything that varies between runs.');
console.log('ok    replays identically');
console.log(`ok    used ${Math.max(...mine.map(s => s.clockUsed)).toFixed(1)} of ${CLOCK_S} seconds in its slowest game`);
