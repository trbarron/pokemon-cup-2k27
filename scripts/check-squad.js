// npm run squad -- squads/example.txt     checks a squad against the rules
import { readFileSync } from 'node:fs';
import { parseSquad, checkTeam } from '../src/sets.js';
const squad = parseSquad(readFileSync(process.argv[2], 'utf8'));
const problems = checkTeam(squad);
if (problems) { console.log(problems.map(p => `- ${p}`).join('\n')); process.exitCode = 1; }
else console.log(`Legal: ${squad.map(s => `${s.species || s.name} @ ${s.item}`).join(', ')}`);
