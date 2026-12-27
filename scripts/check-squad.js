// npm run squad -- squads/example.txt     checks a squad against the rules
import { existsSync, readFileSync } from 'node:fs';
import { parseSquad, checkTeam } from '../src/sets.js';

const file = process.argv[2];
if (!file) { console.error('usage: npm run squad -- path/to/squad.txt'); process.exit(1); }
if (!existsSync(file)) { console.error(`No squad file called ${file}`); process.exit(1); }
let text;
try { text = readFileSync(file, 'utf8'); } catch (err) { console.error(`Could not read ${file}: ${err.message}`); process.exit(1); }
const squad = parseSquad(text);
const problems = checkTeam(squad);
if (problems) { console.log(problems.map(p => `- ${p}`).join('\n')); process.exitCode = 1; }
else console.log(`Legal: ${squad.map(s => `${s.species || s.name}${s.item ? ` @ ${s.item}` : ' @ (no item)'}`).join(', ')}`);
