// Plays matches on the real engine with badly behaved bots and writes every step as a TLA+ trace.
// Usage: node trace-match.js <repo root> <matches> <seed> > MatchData.tla
import { pathToFileURL } from 'node:url';
const [root, count, seed] = process.argv.slice(2);
const load = p => import(pathToFileURL(`${root}/${p}`));
const { playMatch } = await load('src/engine.js');
const { PRNG } = await load('src/dex.js');
const { SPECIES, team } = await load('src/sets.js');
const heuristic = (await load('bots/heuristic.js')).default;
const TRACE_TURNS = 12;
const rng = new PRNG(`${seed},1,2,3`);
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const tla = v => Array.isArray(v) ? `<<${v.map(tla).join(', ')}>>` : v instanceof Set ? `{${[...v].map(tla).join(', ')}}` : typeof v === 'boolean' ? String(v).toUpperCase() : typeof v === 'string' ? JSON.stringify(v) : v;
const WINNER = w => w < 0 ? 2 : w;

const traces = [];
let states = 0, failures = 0, capped = 0;
for (let i = 0; i < Number(count); i++) {
  const style = ['mixed', 'broken', 'good'][i % 3], did = ['legal', 'legal'], steps = [];
  let got = ['none', 'none'], last = null;
  const chaos = side => ({ name: 'chaos', async decide(view, ctx) {
    const roll = rng.random(100);
    if (roll < 40) await wait(rng.random(2)); // sides answer in either order
    const fail = style === 'broken' ? 90 : style === 'mixed' ? 25 : 0;
    if (rng.random(100) >= fail) { did[side] = 'legal'; return rng.random(3) ? heuristic.decide(view, ctx) : ctx.rng.random(view.legal.length); }
    did[side] = 'junk';
    const kind = rng.random(4);
    if (kind === 0) throw new Error('chaos');
    return [view.legal.length, -1, 'move 1', undefined][kind];
  } });
  const push = (act, extra = {}) => { steps.push({ act, side: 0, did: 'legal', phase: last.phase, turn: last.turn, alive: last.alive, needs: new Set(last.needs), got, winner: 3, capped: false, ...extra }); states++; };
  await playMatch({ seed: `${seed},7,7,${i}`, maxTurns: TRACE_TURNS, bots: [chaos(0), chaos(1)],
    teams: [0, 1].map(() => { const a = SPECIES.slice(); rng.shuffle(a); return team(a.slice(0, 6)); }),
    onEvent(e) {
      if (e.type === 'result') { if (e.capped) capped++; return push('result', { winner: WINNER(e.winner), capped: e.capped }); }
      last = e;
      if (e.type === 'answer') { got = got.with(e.side, e.how); if (e.how !== 'bot') failures++; push('answer', { side: e.side, did: did[e.side] }); did[e.side] = 'legal'; }
      else { got = ['none', 'none']; push(e.type); }
    } });
  traces.push(steps);
}
const row = s => `[${Object.entries(s).map(([k, v]) => `${k} |-> ${tla(v)}`).join(', ')}]`;
console.log(`---- MODULE MatchData ----\nTraces == <<\n${traces.map(t => `<<${t.map(row).join(',\n')}>>`).join(',\n')}\n>>\n====`);
console.error(`${traces.length} matches, ${states} states, ${failures} failed choices, ${capped} at the turn limit`);
