// The public record of a match, for bots: what a player watching the battle would have seen.
import { Dex } from './dex.js';

const SIMPLE = { '-supereffective': 'super_effective', '-resisted': 'resisted', '-crit': 'critical_hit', '-immune': 'immune', '-fail': 'failed' };

export class History {
  constructor() { this.at = 0; this.turn = 0; this.events = []; this.hp = {}; }
  update(battle) {
    const log = battle.log;
    for (; this.at < log.length; this.at++) {
      if (log[this.at].startsWith('|split|')) { this.at++; continue; } // skip the secret copy, which has exact HP
      const p = log[this.at].split('|'), who = /^p([12])a?: (.+)$/.exec(p[2] ?? '');
      if (p[1] === 'turn') { this.turn = Number(p[2]); continue; }
      if (p[1] === '-weather') { if (!p.includes('[upkeep]')) this.events.push({ turn: this.turn, side: null, event: 'weather', weather: p[2] === 'none' ? null : Dex.toID(p[2]) }); continue; }
      const side = who ? Number(who[1]) - 1 : /^p[12]/.test(p[2] ?? '') ? Number(p[2][1]) - 1 : null;
      if (side === null) continue;
      const pokemon = who?.[2], cause = Dex.toID((p.find(x => x?.startsWith('[from]')) ?? '').replace(/^\[from\] ?(item|move|ability)?:? ?/, '')) || null;
      const add = (event, extra) => this.events.push({ turn: this.turn, side, event, ...(pokemon && { pokemon }), ...extra });
      const health = text => text === '0 fnt' ? 0 : Number(text.split('/')[0]);
      switch (p[1]) {
        case 'switch': case 'drag': this.hp[`${side}${pokemon}`] = health(p[4]); add('switch', { hp_pct: health(p[4]) }); break;
        case 'move': add('move', { move: Dex.toID(p[3]) }); break;
        case '-damage': case '-heal': {
          const hp = health(p[3]), key = `${side}${pokemon}`, change = hp - (this.hp[key] ?? 100);
          this.hp[key] = hp; add(p[1] === '-heal' ? 'heal' : 'damage', { hp_pct: hp, change, cause }); break;
        }
        case '-status': add('status', { status: p[3], cause }); break;
        case '-curestatus': add('cured', { status: p[3] }); break;
        case '-boost': case '-unboost': if (Number(p[4])) add('boost', { stat: p[3], amount: Number(p[4]) * (p[1] === '-boost' ? 1 : -1) }); break;
        case '-setboost': add('boost', { stat: p[3], amount: 12 }); break;
        case 'cant': add('could_not_move', { cause: Dex.toID(p[3]) }); break;
        case '-miss': add('missed'); break;
        case '-ability': add('ability', { ability: Dex.toID(p[3]) }); break;
        case '-item': add('item', { item: Dex.toID(p[3]) }); break;
        case '-enditem': add('item_lost', { item: Dex.toID(p[3]) }); break;
        case '-sidestart': case '-sideend': add(p[1] === '-sidestart' ? 'hazard' : 'hazard_cleared', { hazard: Dex.toID(p[3].replace(/^move: /, '')) }); break;
        case 'faint': add('faint'); break;
        default: if (SIMPLE[p[1]]) add(SIMPLE[p[1]]);
      }
    }
  }
  /** Events with "me" and "foe" in place of side numbers. */
  for(me) { return this.events.map(e => ({ ...e, side: e.side === null ? null : e.side === me ? 'me' : 'foe' })); }
}
