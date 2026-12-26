// Turns a Showdown battle log into the short list of steps the viewer plays.
import { gen3 } from '../dex.js';

const STAT = { atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', accuracy: 'accuracy', evasion: 'evasion' };
const STATUS = { slp: 'fell asleep', par: 'is paralyzed', brn: 'was burned', psn: 'was poisoned', tox: 'was badly poisoned', frz: 'was frozen' };
const CURED = { slp: 'woke up', par: 'is no longer paralyzed', brn: 'is no longer burned', psn: 'is no longer poisoned', tox: 'is no longer poisoned', frz: 'thawed out' };
const CANT = { slp: 'is fast asleep', par: 'is paralyzed and cannot move', frz: 'is frozen solid', flinch: 'flinched', recharge: 'must recharge', Attract: 'is in love and cannot move' };
const HURT = { psn: 'poison', tox: 'poison', brn: 'its burn', confusion: 'its own confusion', Recoil: 'recoil' };
const WEATHER = { RainDance: 'It started to rain.', SunnyDay: 'The sunlight turned harsh.', Sandstorm: 'A sandstorm kicked up.', Hail: 'It started to hail.' };
const START = { Substitute: 'made a substitute', confusion: 'became confused', 'Leech Seed': 'was seeded', Encore: 'got an encore', Taunt: 'fell for the taunt', Attract: 'fell in love' };

/**
 * Steps are plain objects. `k` is the kind; `s` is the side, 0 or 1; `x` is the text to show:
 *   turn {n}   in {p, hp, st}   move {m, t}   hp {hp, st, up}   status {st}   boost {b}   faint   say   weather {w}   end
 */
export function readLog(log) {
  const steps = [], active = [null, null];
  let started = false;
  const say = (k, s, x, extra = {}) => steps.push({ k, ...(s !== null && { s }), ...(x && { x }), ...extra });
  for (let i = 0; i < log.length; i++) {
    if (log[i].startsWith('|split|')) { i++; continue; } // the next line has exact HP; the one after it has the percentage
    const p = log[i].split('|'), kind = p[1], who = /^p([12])a?: (.+)$/.exec(p[2] ?? '');
    const s = who ? Number(who[1]) - 1 : null, name = who?.[2];
    const from = (p.find(x => x?.startsWith('[from]')) ?? '').replace(/^\[from\] ?/, ''), cause = from.replace(/^(item|move|ability): /, '');
    if (kind === 'start') started = true;
    if (!started) continue;
    const health = text => { const [hp, st = ''] = text.split(' '); return { hp: text === '0 fnt' ? 0 : Number(hp.split('/')[0]), st: st === 'fnt' ? '' : st }; };
    switch (kind) {
      case 'turn': say('turn', null, null, { n: Number(p[2]) }); break;
      case 'switch': case 'drag': active[s] = name; say('in', s, `${name}, go!`, { p: name, ...health(p[4]) }); break;
      case 'move': say('move', s, `${name} used ${p[3]}!`, { m: p[3], t: gen3.moves.get(p[3]).type }); break;
      case '-damage': {
        const h = health(p[3]), why = HURT[from] ?? cause;
        say('hp', s, from ? `${name} was hurt by ${why}.` : null, h); break;
      }
      case '-heal': say('hp', s, cause === 'Leftovers' || cause === 'Shell Bell' ? `${name} restored a little HP with ${cause}.` : `${name} restored HP.`, { ...health(p[3]), up: 1 }); break;
      case '-status': say('status', s, `${name} ${STATUS[p[3]]}!`, { st: p[3] }); break;
      case '-curestatus': if (name === active[s]) say('status', s, `${name} ${CURED[p[3]]}.`, { st: '' }); break;
      case 'cant': say('say', s, `${name} ${CANT[p[3]] ?? 'cannot move'}.`); break;
      case '-boost': case '-unboost': { const n = Number(p[4]) * (kind === '-boost' ? 1 : -1);
        if (n) say('boost', s, `${name}'s ${STAT[p[3]]} ${n > 1 ? 'rose sharply' : n > 0 ? 'rose' : n < -1 ? 'fell sharply' : 'fell'}!`, { b: { [p[3]]: n } }); break; }
      case '-setboost': say('boost', s, `${name} cut its HP and maximized its Attack!`, { b: { [p[3]]: 12 } }); break;
      case 'faint': say('faint', s, `${name} fainted!`); break;
      case '-supereffective': say('say', s, "It's super effective!"); break;
      case '-resisted': say('say', s, "It's not very effective."); break;
      case '-crit': say('say', s, 'A critical hit!'); break;
      case '-miss': say('say', s, `${name}'s attack missed!`); break;
      case '-immune': say('say', s, `It does not affect ${name}.`); break;
      case '-fail': say('say', s, 'But it failed.'); break;
      case '-ability': if (p[4] !== '[silent]' && !p.includes('[silent]')) say('say', s, `${name}'s ${p[3]}!`); break;
      case '-enditem': say('say', s, cause === 'Knock Off' ? `${name} lost its ${p[3]}!` : `${name} used its ${p[3]}.`); break;
      case '-activate': if (p[3] === 'Protect' || p[3] === 'move: Protect') say('say', s, `${name} protected itself!`); break;
      case '-singleturn': if (/Protect|Endure/.test(p[3])) say('say', s, `${name} braced itself.`); break;
      case '-prepare': say('say', s, `${name} is charging ${p[3]}.`); break;
      case '-start': { const what = p[3].replace(/^move: /, ''); if (START[what]) say('say', s, `${name} ${START[what]}!`, what === 'Substitute' ? { sub: 1 } : {}); break; }
      case '-end': if (p[3] === 'Substitute') say('say', s, `${name}'s substitute faded.`, { sub: 0 }); break;
      case '-sidestart': say('say', s, 'Spikes were scattered on the ground.'); break;
      case '-sideend': say('say', s, 'The Spikes were cleared away.'); break;
      case '-weather':
        if (p[2] === 'none') say('weather', null, 'The weather cleared.', { w: '' });
        else if (!p.includes('[upkeep]') && WEATHER[p[2]]) say('weather', null, WEATHER[p[2]], { w: p[2] });
        break;
      default: // counters, hints and rules are not shown
    }
  }
  return steps;
}
