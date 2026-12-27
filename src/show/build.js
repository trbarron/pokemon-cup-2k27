// Builds show.html, one file that plays a finished cup in a browser.
import { readFileSync } from 'node:fs';
import { Dex } from '../dex.js';
import { SPECIES } from '../pool.js';
import { labelOf } from '../models.js';
import { readLog } from './events.js';
import { planShow } from './plan.js';

const asset = p => readFileSync(new URL(`../../assets/${p}`, import.meta.url)).toString('base64');
/** JSON that is safe inside a <script> element, whatever an entrant typed. */
export const embed = data => JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** `replay(game)` resolves to the match result with its log. */
export async function buildShow({ cup, games, records, table, replay, featured, order = true, onGame = () => {} }) {
  const played = new Map();
  const queue = games.slice();
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let g; (g = queue.shift());) {
      const { result, record } = await replay(g);
      played.set(g.id, { ...record, left: result.left, steps: readLog(result.log) });
      onGame(played.size);
    }
  }));
  const rounds = order ? planShow(games, cup.entries.length, played, { featured }) : [games.map(g => ({ ...g, full: true }))];
  const data = {
    name: cup.name,
    entries: cup.entries.map(e => ({ name: e.name, author: e.author, squad: e.squad.map(s => s.species || s.name) })),
    rounds: rounds.map(r => r.map(g => {
      const p = played.get(g.id);
      return { sides: g.sides, full: g.full, winner: p.winner, turns: p.turns, capped: p.capped, forfeit: p.forfeit ?? null, picked: p.picked, left: p.left.map(x => Math.floor(x)), steps: g.full ? p.steps : [],
        ...(p.calls && { calls: p.calls.map(c => c.map(x => ({ model: labelOf(x), turn: x.turn }))) }) };
    })),
    final: table.rows.map(r => ({ name: r.name, rank: r.rank, winRate: r.winRate })),
    playoff: table.playoff,
  };
  const sprites = SPECIES.map(n => `.p-${Dex.toID(n)}{background-image:url(data:image/png;base64,${asset(`sprites/${Dex.toID(n)}.png`)})}`).join('\n');
  return readFileSync(new URL('./viewer.html', import.meta.url), 'utf8')
    .replace('/*FONT*/', () => `@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${asset('fonts/inter-latin-wght-normal.woff2')}) format("woff2")}`)
    .replace('/*SPRITES*/', () => sprites)
    .replace('"DATA"', () => embed(data));
}
