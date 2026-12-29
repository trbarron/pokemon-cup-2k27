// Loads a bot by house name ("heuristic") or by path to a Python file ("bots/StarterStan.py").
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { pythonBot } from './python-bot.js';
import { TEAMS, checkTeam, parseSquad, team } from './sets.js';
export async function loadBot(name, options) {
  if (name.endsWith('.py')) return pythonBot(name, options);
  if (!/^[a-z]+$/.test(name)) throw new Error(`${name} is neither a house bot name nor a .py file`);
  return (await import(`../bots/${name}.js`)).default;
}
/** The rules version that a Python bot says it is for, from its line `RULES_VERSION = 2`, or null. */
export const rulesOf = path => Number(/^RULES_VERSION\s*=\s*(\d+)/m.exec(readFileSync(path, 'utf8'))?.[1] ?? NaN) || null;
export const botLabel = name => basename(name, '.py');
/** Loads a starter squad by name, or a squad file. Throws with the reasons if it is not legal. */
export function loadSquad(name) {
  if (!Object.hasOwn(TEAMS, name) && !existsSync(name)) throw new Error(`No starter squad or file called ${name}. Starter squads: ${Object.keys(TEAMS).join(', ')}`);
  const squad = Object.hasOwn(TEAMS, name) ? team(TEAMS[name]) : parseSquad(readFileSync(name, 'utf8'));
  const problems = checkTeam(squad);
  if (problems) throw new Error(`${name} is not legal:\n${problems.join('\n')}`);
  return squad;
}
