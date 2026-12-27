// npm run cup -- check <folder> [--live-models] validate the settings, squads and bots, with one test game each
// npm run cup -- run <folder> [workers]         play every remaining game; safe to stop and run again
// npm run cup -- playoff <folder> [workers]     play the entries that are tied for first place
// npm run cup -- standings <folder>             show the table so far (safe during a live run)
// npm run cup -- replay <folder> <game> [file]  replay a finished game and save its Showdown log
// npm run cup -- show <folder> [featured]       make show.html, a page that plays the finished cup; featured is full battles per round
// npm run cup -- audit <folder> [percent]       replay a sample of finished games and compare results
// Python bots run in containers. Add --trusted to run them directly, but only if you have read them all.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Ledger, cupPaths, fingerprint, loadCup, lock, makePlayoff, publish, readLedger, runGames, schedule, standings } from '../src/organizer.js';
import { cupPlayer, pool } from '../src/cup-player.js';
import { buildShow } from '../src/show/build.js';
import { IMAGE, prepareContainers } from '../src/container.js';
import { MAX_COST_PER_GAME, checkModels, costOf } from '../src/models.js';

const rawArgs = process.argv.slice(2);
const trusted = rawArgs.includes('--trusted');
const liveModels = rawArgs.includes('--live-models');
let [command, dir, ...rest] = rawArgs.filter(a => a !== '--trusted' && a !== '--live-models');
const usage = 'usage: npm run cup -- check|run|playoff|standings|replay|audit|show <folder>';
const same = (a, b) => ['winner', 'turns', 'capped'].every(k => a[k] === b[k]) && JSON.stringify(a.picked) === JSON.stringify(b.picked);

async function main() {
  if (command === 'playoff' && dir) { dir = await playoffFolder(dir); command = 'run'; }
  if (!dir || !['check', 'run', 'playoff', 'standings', 'replay', 'audit', 'show'].includes(command)) throw new Error(usage);
  const cup = loadCup(dir), paths = cupPaths(dir), names = cup.entries.map(e => e.name);
  const games = schedule(names.length, cup.gamesPerPairing);
  const container = !trusted && cup.entries.some(e => e.bot.endsWith('.py'));
  if (container && command !== 'standings') prepareContainers();
  const show = table => {
    console.log(`${cup.name}: ${table.played} of ${table.total} games${table.complete ? '' : ' (provisional)'}`);
    console.table(table.rows.map(r => ({ rank: r.rank, name: r.name, 'win %': (100 * r.winRate).toFixed(1), wins: r.wins, losses: r.losses, ties: r.ties, 'bad choices': r.badChoices, timeouts: r.timeouts, crashes: r.crashes })));
    if (table.complete && table.playoff.length) console.log(`Tied for first after the head-to-head games: ${table.playoff.join(', ')}. Next: npm run cup -- playoff ${dir}`);
  };
  if (command === 'check') {
    const checkCup = liveModels ? cup : { ...cup, models: null };
    if (checkCup.models) await checkModels({ spend: 0 });
    const play = await cupPlayer(checkCup, { container });
    for (const [e, name] of names.entries()) {
      const game = games.find(g => g.sides[0] === e);
      const first = await play(game);
      let why = first.record.forfeit === 0 ? first.error : first.record.bad[0] ? (first.result.stats[0].lastError ?? first.result.stats[0].lastInvalid).split('\n')[0] : null;
      if (!why && first.record.forfeit === null) {
        const again = await play(game, { recorded: first.record });
        if (!same(first.record, again.record)) why = 'replayed differently on the same seed';
      }
      console.log(why ? `FAIL ${name}: ${why}` : `ok   ${name}`);
      if (why) process.exitCode = 1;
    }
    if (cup.models && !liveModels) console.log('(models off for check; pass --live-models to test real API calls)');
    return console.log(`${names.length} entries, ${games.length} games`);
  }
  if (command !== 'run' && !existsSync(paths.results)) throw new Error('No games have been played yet');
  const print = fingerprint(cup, container ? IMAGE : 'process');
  if (command !== 'run') {
    const ledger = readLedger(paths.results, print);
    if (command === 'standings') return show(standings(names, games, ledger.records));
    const play = await cupPlayer(cup, { container });
    if (command === 'show') {
      const table = standings(names, games, ledger.records), featured = Number(rest[0] ?? 2);
      if (!table.complete) throw new Error(`Only ${table.played} of ${table.total} games are finished`);
      if (!Number.isInteger(featured) || featured < 0) throw new Error('featured must be a whole number, 0 or more');
      const html = await buildShow({ cup, games, records: ledger.records, table, featured, replay: async g => {
        const recorded = ledger.records.get(g.id), again = await play(g, { keepLog: true, recorded });
        if (!same(recorded, again.record)) throw new Error(`The replay of game ${g.id} ended differently from the recorded game`);
        return again;
      }, onGame: n => { if (n % 50 === 0) console.log(`${n} of ${games.length} games`); } });
      writeFileSync(paths.show, html);
      return console.log(`Open ${paths.show} in a browser (${(html.length / 1e6).toFixed(1)} MB)`);
    }
    if (command === 'replay') {
      const game = games.find(g => g.id === rest[0]), record = ledger.records.get(rest[0]);
      if (!record) throw new Error(`No finished game called ${rest[0]}. Games look like ${games[0].id}.`);
      if (record.forfeit !== null) throw new Error(`${names[game.sides[record.forfeit]]} lost this game by crashing, so there is no battle to replay`);
      const again = await play(game, { keepLog: true, recorded: record });
      if (!same(record, again.record)) throw new Error('The replay ended differently from the recorded game');
      const file = rest[1] ?? `${game.id}.log`;
      writeFileSync(file, again.result.log.join('\n') + '\n');
      return console.log(`${game.sides.map(e => names[e]).join(' v ')}: ${record.winner === null ? 'tie' : `${names[game.sides[record.winner]]} won`} in ${record.turns} turns. Log saved to ${file}`);
    }
    const pct = Number(rest[0] ?? 5);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) throw new Error('audit percent must be a number from 1 to 100');
    const finished = games.filter(g => ledger.records.get(g.id)?.forfeit === null), step = Math.max(1, Math.round(100 / pct));
    const sample = finished.filter((_, i) => i % step === 0);
    const wrong = [];
    for (const g of sample) if (!same(ledger.records.get(g.id), (await play(g, { recorded: ledger.records.get(g.id) })).record)) wrong.push(g.id);
    if (wrong.length) throw new Error(`${wrong.length} of ${sample.length} replays differ: ${wrong.join(', ')}`);
    return console.log(`${sample.length} games replayed, all match`);
  }
  const release = lock(paths.lock);
  try {
    const ledger = new Ledger(paths.results, print);
    const workers = Number(rest[0] ?? 2);
    if (!Number.isInteger(workers) || workers < 1) throw new Error('workers must be a whole number, 1 or more');
    if (cup.models) {
      const spent = [...ledger.records.values()].reduce((s, r) => s + costOf(r.calls.flat()), 0), left = games.length - ledger.records.size;
      const most = spent + left * MAX_COST_PER_GAME;
      console.log(`Model calls: $${spent.toFixed(2)} spent, at most about $${most.toFixed(2)} by the end (limit $${cup.models.maxSpendUsd})`);
      if (most > cup.models.maxSpendUsd) throw new Error('That could go over maxSpendUsd. Raise it, or play fewer games.');
      await checkModels({ spend: left * MAX_COST_PER_GAME }); // fail now, not in the middle of the cup
    }
    const crew = pool(dir, { container });
    const stop = () => { crew.close(); release(); process.exit(130); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    let last = 0;
    try {
      await runGames({ games, ledger, workers, play: crew.play, onEvent: e => {
        if (e.type === 'lost') console.log('A worker stopped. Its game will be played again.');
        if (Date.now() - last > 5000) { last = Date.now(); console.log(`${e.done.length} of ${games.length} games`); }
      } });
    } finally { crew.close(); }
    const table = standings(names, games, ledger.records);
    publish(paths.standings, cup, table);
    show(table);
    ledger.close();
  } finally { release(); }
}
/** Finds who is tied in a finished cup, and makes the folder where they play it out. */
async function playoffFolder(from) {
  loadCup(from);
  const paths = cupPaths(from);
  if (!existsSync(paths.standings)) throw new Error('Finish the cup first');
  const { playoff } = JSON.parse(readFileSync(paths.standings, 'utf8'));
  if (!playoff.length) throw new Error('There is no tie for first place');
  console.log(`Playoff: ${playoff.join(', ')}`);
  return makePlayoff(from, playoff);
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
