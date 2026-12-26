// Builds docs/roster.html: starter teams and the full pool, with sprites, sized for a phone.
import { readFileSync, writeFileSync } from 'node:fs';
import { Dex, gen3 } from '../src/dex.js';
import { POOL, SPECIES } from '../src/pool.js';
import { SETS, TEAMS, team } from '../src/sets.js';

const b64 = p => readFileSync(new URL(`../assets/${p}`, import.meta.url)).toString('base64');
const row = (n, detail, held) => {
  const s = SETS[n], id = Dex.toID(n);
  return `<li><i class="s ${id}" role="img" aria-label="${n}"></i><div><b>${detail ? `<small class="no">${gen3.species.get(n).num}</small> ` : ""}${n}${gen3.species.get(n).evos.some(e => gen3.species.get(e).gen <= 3) ? ' <u>can evolve</u>' : ''}</b>${detail ? `<span>${gen3.species.get(n).types.join(' / ')} · ${s.ability} · ${s.item}</span>` : `<span>${held}</span>`}<p>${s.moves.map(m => `<em>${m}</em>`).join('')}</p></div></li>`;
};
const panel = (title, aside, names, detail) => `<section><h2>${title}<small>${aside}</small></h2><ul>${names.map((n, i) => row(n, detail, detail ? '' : team(names)[i].item)).join('')}</ul></section>`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pokémon Cup 2k27 roster</title><style>
@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${b64('fonts/inter-latin-wght-normal.woff2')}) format("woff2")}
*{box-sizing:border-box;margin:0;padding:0}
main{max-width:49rem;margin:0 auto;font:500 15px/1.35 Inter,system-ui,sans-serif;color:#000}
section{background:#fff;border:4px solid #000;margin-bottom:20px}
h2{background:#000;color:#fff;font-size:18px;font-weight:800;text-transform:uppercase;letter-spacing:-.02em;padding:10px 12px;display:flex;justify-content:space-between;align-items:baseline;gap:12px}
small{font-size:13px;font-weight:700;letter-spacing:0;text-transform:none}
ul{list-style:none}
li{display:flex;align-items:center;gap:10px;padding:6px 12px 6px 6px;border-top:2px solid #000}
li:first-child{border-top:0}
b{display:block;font-size:17px;font-weight:800;text-transform:uppercase;letter-spacing:-.02em}
span{display:block;font-size:13px;color:#404040}
li div{flex:1;min-width:0}
p{display:grid;grid-template-columns:1fr 1fr;column-gap:10px;margin-top:2px}
em{font-style:normal}
.no{font-weight:500;color:#404040}
u{font-size:11px;font-weight:700;letter-spacing:0;text-transform:none;text-decoration:none;border:2px solid #000;padding:0 5px;margin-left:4px;vertical-align:2px;white-space:nowrap}
.s{flex:none;width:64px;height:64px;background:center/contain no-repeat;image-rendering:pixelated}
${SPECIES.map(n => `.${Dex.toID(n)}{background-image:url(data:image/png;base64,${b64(`sprites/${Dex.toID(n)}.png`)})}`).join('\n')}
</style></head><body><main>
${Object.entries(TEAMS).map(([t, names]) => panel(`${t} team`, 'Bring 6, pick 4', names, false)).join('\n')}
${Object.entries(POOL).map(([g, names]) => panel(`Gen ${g}`, `${names.length} Pokémon`, names, true)).join('\n')}
</main></body></html>`;
writeFileSync(new URL('../docs/roster.html', import.meta.url), html);
