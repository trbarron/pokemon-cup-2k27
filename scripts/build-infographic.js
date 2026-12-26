// Builds docs/infographic.html: one page explaining the game and the competition.
import { readFileSync, writeFileSync } from 'node:fs';
import { Dex } from '../src/dex.js';
import { POOL, SPECIES } from '../src/pool.js';
import { TEAMS, team } from '../src/sets.js';


const b64 = p => readFileSync(new URL(`../assets/${p}`, import.meta.url)).toString('base64');
const mine = TEAMS.Kanto, out = ['Pidgeot', 'Nidoqueen'], lead = 'Raichu';
const star = team(mine).find(p => p.species === lead);
const mon = (n, cls = '') => `<i class="s ${Dex.toID(n)} ${cls}" role="img" aria-label="${n}"></i>`;
const six = (names, cls = () => '') => `<div class="six">${names.map(n => mon(n, cls(n))).join('')}</div>`;
const step = (n, title, body) => `<section><h2><b>${n}</b>${title}</h2>${body}</section>`;
const bench = mine.filter(n => n !== lead && !out.includes(n));

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pokémon Cup 2k27: how it works</title><style>
@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${b64('fonts/inter-latin-wght-normal.woff2')}) format("woff2")}
*{box-sizing:border-box;margin:0;padding:0}
main{max-width:800px;margin:0 auto;font:500 14.5px/1.35 Inter,system-ui,sans-serif;color:#000;background:#fff;border:4px solid #000}
header{background:#000;color:#fff;padding:18px 16px 16px}
h1{font-size:clamp(24px,8vw,72px);line-height:.95;font-weight:800;text-transform:uppercase;letter-spacing:-.045em}
.facts{display:grid;grid-template-columns:repeat(2,1fr)}
.facts div{padding:9px 12px;border-right:2px solid #000;border-bottom:2px solid #000;font-size:13px;line-height:1.2;font-weight:600}
.facts div:nth-child(2n){border-right:0}.facts div:last-child{grid-column:1/-1;border:0}
.facts b{display:block;font-size:28px;font-weight:800;letter-spacing:-.04em;line-height:1.05}
section{padding:14px 16px 16px;border-top:4px solid #000}
h2{display:flex;align-items:center;gap:8px;font-size:19px;font-weight:800;line-height:1.1;text-transform:uppercase;letter-spacing:-.02em;margin-bottom:7px}
h2 b{flex:none;width:28px;height:28px;background:#000;color:#fff;display:grid;place-items:center;font-size:17px}
h3{font-size:13.5px;font-weight:800;text-transform:uppercase;margin-bottom:3px}
li{list-style:none;margin-top:3px}
li:first-child{margin-top:0}
strong{font-weight:800}
.s{display:block;aspect-ratio:1;background:center/contain no-repeat;image-rendering:pixelated}
.six,.pool{display:grid;border:2px solid #000;margin-top:10px}
.six{grid-template-columns:repeat(6,1fr)}
.six .s+.s{border-left:2px solid #000}
.six .out{background-color:#e5e5e5;filter:grayscale(1);opacity:.45}
.pool{grid-template-columns:repeat(8,1fr)}
.key{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:8px;font-size:13px;font-weight:700}
.cap{font-size:13px;font-weight:700;margin-top:6px}
.card{display:grid;grid-template-columns:72px 1fr;border:2px solid #000;margin-top:10px;align-items:center}
.card .s{border-right:2px solid #000;align-self:stretch;aspect-ratio:auto;min-height:72px;background-size:64px}
.card div{padding:6px 10px;font-size:13px;line-height:1.35}
.opts{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:10px}
.opts span{border:2px solid #000;padding:4px 8px;font-size:13px;font-weight:700}
.opts .on{background:#000;color:#fff}
.opts .wide{grid-column:1/-1}
.two{display:grid;grid-template-columns:1fr 1fr;border:2px solid #000;margin-top:10px;font-size:13.5px}
.two>div{padding:8px 10px}
.two>div+div{border-left:2px solid #000}
.dark{background:#000;color:#fff}
.three{display:grid;grid-template-columns:repeat(3,1fr);border:2px solid #000;margin-top:10px;font-size:13px;line-height:1.3}
.three>div{padding:8px 10px}
.three>div+div{border-left:2px solid #000}
.three b{display:block;font-size:28px;font-weight:800;letter-spacing:-.04em;line-height:1}
@media(min-width:640px){.know{display:grid;grid-template-columns:1fr 1fr;gap:6px 40px}.know li{margin:0}.know .full{grid-column:1/-1}.facts{grid-template-columns:1.25fr 1fr 1fr 1fr 1.15fr}.facts div{border-bottom:0}.facts div:nth-child(2n){border-right:2px solid #000}.facts div:last-child{grid-column:auto;background:#000;color:#fff}.g{display:grid;grid-template-columns:1fr 1fr}.g>section:nth-child(even){border-left:4px solid #000}.pool{grid-template-columns:repeat(16,1fr)}header{padding:22px 20px 18px}section{padding:14px 20px 16px}}
${SPECIES.map(n => `.${Dex.toID(n)}{background-image:url(data:image/png;base64,${b64(`sprites/${Dex.toID(n)}.png`)})}`).join('\n')}
</style></head><body><main>
<header><h1>Pokémon Cup 2k27</h1></header>
<div class="facts"><div><b>${SPECIES.length}</b>Pokémon in the pool</div><div><b>6</b>in your squad</div><div><b>4</b>picked per battle</div><div><b>100</b>turn limit</div><div><b>Feb 14</b>last day to enter</div></div>
<div class="g">
${step(1, 'Build a squad', `<p>Choose six different Pokémon. You set every move, item, ability and stat spread.</p><div class="card">${mon(lead)}<div><h3>${lead} @ ${star.item}</h3>${star.ability} · ${star.nature} · fast special attacker<br>${star.moves.join(', ')}</div></div>${six(mine)}`)}
${step(2, 'Write a bot', `<p>Each turn, your bot reads the battle and makes one choice: use a move or switch.</p><div class="opts">${star.moves.map((m, i) => `<span class="${i ? '' : 'on'}">${m}</span>`).join('')}<span class="wide">Switch to ${bench.slice(0, -1).join(', ')} or ${bench.at(-1)}</span></div><p class="cap">Included: a damage estimator and a battle simulator. Your bot can keep notes from turn to turn.</p>`)}
${step(3, 'Pick four in secret', `<p>Both bots see all six opponents. Each then picks four and a lead, so choosing the right counters matters.</p>${six(mine, n => out.includes(n) ? 'out' : '')}<p class="cap">Two sit out. Your rival does not know which.</p>`)}
${step(4, 'Win the battle', `<p>Gen 3 singles at level 100. Knock out all four. At the turn limit, most Pokémon left wins, then most HP.</p><div class="two"><div><h3>Your bot sees</h3><ul><li>Your whole team</li><li>Their six species</li><li>HP, status, boosts</li></ul></div><div class="dark"><h3>Hidden until shown</h3><ul><li>Their four picks</li><li>Their moves</li><li>Their items</li></ul></div></div>`)}
</div>
<section><h2>The pool</h2><div class="pool">${SPECIES.map(n => mon(n)).join('')}</div>
<div class="key">${Object.entries(POOL).map(([g, l]) => `<span>Gen ${g}: ${l.length}</span>`).join('')}</div></section>
<section><h2>AI model calls per game</h2><p>Pick Anthropic, OpenAI or Google for each large or small call.</p><div class="three"><div><b>1</b><h3>Large</h3>Claude Sonnet, GPT Sol or Gemini Helium</div><div><b>3</b><h3>Small</h3>Claude Haiku, GPT Luna or Gemini Flash-Lite</div><div><b>5</b><h3>Jev</h3></div></div></section>
<section><h2>Good to know</h2><ul class="know"><li class="full"><strong>Gen 3 rules and moves:</strong> no Fairy type, no Trick Room. Moves are physical or special by type.</li><li class="full"><strong>Clock:</strong> 25 seconds of thinking per game. Model calls do not count.</li><li><strong>Item clause:</strong> no two Pokémon in a squad can hold the same item.</li><li><strong>Allowed:</strong> Explosion, sleep moves (one foe asleep at a time).</li><li><strong>Banned:</strong> Swagger, evasion moves, one-hit KOs.</li><li><strong>If your bot crashes:</strong> its first legal choice is played.</li></ul></section>
</main></body></html>`;
writeFileSync(new URL('../docs/infographic.html', import.meta.url), html);
