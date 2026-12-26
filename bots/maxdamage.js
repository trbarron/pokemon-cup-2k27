import { damage } from '../src/calc.js';
import { argmax } from './heuristic.js';
/** Clicks the biggest estimated hit. Ignores accuracy, status moves and voluntary switches. Picks its four at random. */
export default {
  name: 'Max Damage Max',
  decide(view, { rng }) {
    if (view.phase !== 'move') return rng.random(view.legal.length);
    const me = view.mine.find(p => p.active), foe = view.foe.find(p => p.active);
    return argmax(view.legal.map(o => o.type === 'move' ? (foe ? damage(me, foe, o.move, view) : 0) : -1), rng);
  },
};
