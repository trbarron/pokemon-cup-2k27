// Loads a bot by house name ("heuristic") or by path to a Python file ("bots/StarterStan.py").
import { basename } from 'node:path';
import { pythonBot } from './python-bot.js';
export async function loadBot(name, options) {
  if (name.endsWith('.py')) return pythonBot(name, options);
  if (!/^[a-z]+$/.test(name)) throw new Error(`${name} is neither a house bot name nor a .py file`);
  return (await import(`../bots/${name}.js`)).default;
}
export const botLabel = name => basename(name, '.py');
