// npm run docs     checks the documents against the parts of Simplified Technical English a script can test
import { readFileSync, readdirSync } from 'node:fs';
const files = ['README.md', 'RULES.md', 'TODO.md', 'AGENTS.md', 'verify/README.md', ...readdirSync('docs').filter(f => f.endsWith('.md')).map(f => `docs/${f}`)];
const MAX_WORDS = 25;
const BAD = [
  [/\b\w+(n't|'re|'ll|'ve|'d)\b|\b(it|that|there|what|here|let|he|she|who)'s\b/i, 'contraction'],
  [/\b(may|might|should|would|could)\b/i, 'use "can" or "must"'],
  [/\b(is|are|was|were|be) \w+ing\b/i, 'use a simple tense'],
  [/\b(has|have|had) (been|\w+ed)\b/i, 'use a simple tense'],
  [/\b(via|utili[sz]e|leverage|in order to|e\.g\.|i\.e\.|etc\.)/i, 'use a simpler word'],
];
let problems = 0;
for (const file of files) {
  let code = false;
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (line.startsWith('```')) { code = !code; return; }
    if (code || line.startsWith('#') || /^\|[-| ]+\|$/.test(line)) return;
    const text = line.replace(/`[^`]*`/g, 'code').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/"[^"]*"/g, 'word').replace(/\*\*/g, '');
    const parts = line.startsWith('|') ? text.split('|') : [text.replace(/^\s*([-*]|\d+\.)\s+/, '')];
    for (const s of parts.flatMap(p => p.split(/(?<=[.?!:])\s+/))) {
      const words = s.split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length;
      const found = [...(words > MAX_WORDS && file !== 'docs/species-pool.md' ? [`${words} words`] : []), ...BAD.filter(([re]) => re.test(s)).map(([re, why]) => `${why}: ${s.match(re)[0]}`)];
      for (const f of found) { problems++; console.log(`${file}:${i + 1}  ${f}`); }
    }
  });
}
console.log(problems ? `${problems} problems` : `${files.length} documents, no problems found`);
process.exitCode = problems ? 1 : 0;
