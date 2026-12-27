// node scripts/build-browser.js <file>     builds the engine and the house bots for the website
// The battles are the same as in a cup. Only the data that Gen 3 and our pool need goes in.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Dex, gen3 } from '../src/dex.js';
import { FORMAT, SPECIES } from '../src/pool.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIST = resolve(ROOT, 'node_modules/pokemon-showdown/dist');
const MODS = ['gen8', 'gen7', 'gen6', 'gen5', 'gen4', 'gen3'];
const ids = (...tables) => new Set(tables.flat().map(Dex.toID));
const old = table => table.all().filter(x => x.gen <= 3 && x.gen > 0).map(x => x.id);
// The rules in our format, and every rule that those rules use.
const rules = new Set();
const addRule = name => {
  const id = Dex.toID(name.split('=')[0]), rule = Dex.data.Rulesets[id];
  if (!rule || rules.has(id) || /^[-+*!]/.test(name)) return;
  rules.add(id);
  for (const r of rule.ruleset ?? []) addRule(r);
};
for (const mod of ['base', 'gen3']) for (const r of Dex.mod(mod).formats.get(FORMAT, true).ruleset) addRule(r);
for (const r of gen3.formats.getRuleTable(gen3.formats.get(FORMAT, true)).keys()) addRule(r);

const KEEP = { moves: ids(old(gen3.moves), 'struggle'), items: ids(old(gen3.items)), abilities: ids(old(gen3.abilities), 'noability'),
  pokedex: ids(SPECIES), 'formats-data': ids(SPECIES), rulesets: rules };
const EMPTY = { learnsets: 'Learnsets', pokemongo: 'PokemonGoData' };

/** Drops the entries that are not in `keep` from one of Showdown's data files. */
function trim(source, keep, file) {
  let used = 0, on = true, depth = false;
  const out = source.split('\n').filter(line => {
    const key = /^  (?:"([^"]+)"|(\w+)): \{(.*)$/.exec(line);
    if (!depth && key) { on = keep.has(key[1] ?? key[2]); depth = !/\},?$/.test(key[3]); if (on) used++; const keepLine = on; if (!depth) on = true; return keepLine; }
    if (depth && /^  \},?$/.test(line)) { const keepLine = on; depth = false; on = true; return keepLine; }
    return on;
  });
  if (!used && keep.size && !file.includes('/mods/')) throw new Error(`nothing kept from ${file}`);
  return out.join('\n');
}
// A species loses the abilities that came after Gen 3, so those must be known by name and number.
const later = `Object.assign(Abilities, ${JSON.stringify(Object.fromEntries(Dex.abilities.all().filter(a => !KEEP.abilities.has(a.id)).map(a => [a.id, { name: a.name, num: a.num }])))});`;
const texts = (table, list) => Object.fromEntries([...list].map(id => [id, { shortDesc: gen3[table].get(id).shortDesc }]));
const exists = path => { try { readFileSync(`${DIST}/${path}.js`); return true; } catch { return false; } };
const FILES = ['abilities', 'rulesets', 'formats-data', 'items', 'learnsets', 'moves', 'natures', 'pokedex', 'scripts', 'conditions', 'typechart', 'pokemongo'];
const paths = ['data', ...MODS.map(m => `data/mods/${m}`)].flatMap(d => FILES.map(f => `${d}/${f}`)).filter(exists);
const ou = Dex.formats.get('gen3ou');
const format = { section: 'Cup', name: ou.name, mod: ou.mod, ruleset: ou.baseRuleset, banlist: ou.banlist, unbanlist: ou.unbanlist };

const DATA = `const files = {\n${paths.map(p => `${JSON.stringify(p)}: () => require(${JSON.stringify(`${DIST}/${p}.js`)}),`).join('\n')}
"data/text/moves": () => ({ MovesText: ${JSON.stringify(texts('moves', KEEP.moves))} }), "data/text/pokedex": () => ({ PokedexText: {} }), "data/text/abilities": () => ({ AbilitiesText: {} }),
"data/text/items": () => ({ ItemsText: {} }), "data/text/default": () => ({ DefaultText: {} }), "data/aliases": () => ({ Aliases: {}, CompoundWordNames: [] }),
"config/formats": () => ({ Formats: [${JSON.stringify(format)}] }) };
exports.load = path => { if (!files[path]) throw Object.assign(new Error('no ' + path), { code: 'MODULE_NOT_FOUND' }); return files[path](); };`;

const swap = (source, pairs) => pairs.reduce((s, [from, to]) => { if (!s.includes(from)) throw new Error(`Showdown changed: ${from}`); return s.replaceAll(from, to); }, source);
const EDITS = {
  'sim/dex.js': s => swap(s, [['var fs = __toESM(require("fs"));', ''], ['var path = __toESM(require("path"));', 'var { load } = require("cup:data");'],
    ['path.resolve(__dirname, "../data")', '"data"'], ['path.resolve(DATA_DIR, "./mods")', '"data/mods"'], ['fs.readdirSync(MODS_DIR)', JSON.stringify(['gen9', ...MODS].slice(1))],
    ['require(filePath)', 'load(filePath)'], ['require(`${DATA_DIR}/text/${name}`)', 'load(`data/text/${name}`)'], ['require(path.resolve(DATA_DIR, "aliases"))', 'load("data/aliases")']]),
  'sim/dex-formats.js': s => swap(s, [['require(`${__dirname}/../config/custom-formats`)', 'require("cup:data").load("config/custom-formats")'], ['require(`${__dirname}/../config/formats`)', 'require("cup:data").load("config/formats")'],
    // Bans only matter to the squad validator, which is not in this build. They name Pokemon that are not here.
    ['const ruleSpecs = ruleset.map(', 'const ruleSpecs = ruleset.filter((rule) => !/^[-+*]/.test(rule)).map(']]),
  'sim/dex-species.js': s => swap(s, [['require("node:util")', '{ isDeepStrictEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b) }']]),
  'sim/teams.js': s => s.replace(/require\(["`]\.\.\/data\/[^)]*\)/g, '{}'),
};
const plugin = { name: 'cup', setup(b) {
  b.onResolve({ filter: /^cup:data$/ }, () => ({ path: 'data', namespace: 'cup' }));
  b.onLoad({ filter: /.*/, namespace: 'cup' }, () => ({ contents: DATA, resolveDir: ROOT }));
  b.onResolve({ filter: /^node:crypto$/ }, () => ({ path: resolve(ROOT, 'src/browser/crypto.js') }));
  b.onResolve({ filter: /\/dex\.js$/ }, a => a.importer.startsWith(DIST) ? null : { path: resolve(ROOT, 'src/browser/dex.js') });
  b.onLoad({ filter: /pokemon-showdown\/dist\/.*\.js$/ }, ({ path }) => {
    const file = path.slice(path.indexOf('/dist/') + 6), name = file.split('/').at(-1).replace('.js', '');
    let contents = readFileSync(path, 'utf8').replace(/^\/\/# sourceMappingURL.*$/m, '');
    if (EDITS[file]) contents = EDITS[file](contents);
    if (file.startsWith('data/')) contents = EMPTY[name] ? `exports.${EMPTY[name]} = {};` : KEEP[name] ? trim(contents, KEEP[name], file) + (file === 'data/abilities.js' ? later : '') : contents;
    return { contents, resolveDir: dirname(path) };
  });
} };

const out = resolve(process.argv[2] ?? 'cup-engine.js');
mkdirSync(dirname(out), { recursive: true });
const result = await build({ entryPoints: [resolve(ROOT, 'src/fight.js')], bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: !process.argv.includes("--readable"), legalComments: 'none', write: false, plugins: [plugin], metafile: true, logLevel: 'warning' });
const [{ text }] = result.outputFiles;
writeFileSync(out, `// Generated by scripts/build-browser.js in github.com/trbarron/pokemon-cup-2k27. Do not edit.\n${text}`);
const { gzipSync, brotliCompressSync } = await import('node:zlib');
console.log(`${out}: ${(text.length / 1e3).toFixed(0)} KB, ${(gzipSync(text).length / 1e3).toFixed(0)} KB with gzip, ${(brotliCompressSync(text).length / 1e3).toFixed(0)} KB with brotli`);
if (process.argv.includes('--sizes')) console.log(Object.entries(Object.values(result.metafile.outputs)[0].inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput).slice(0, 14).map(([f, x]) => `${(x.bytesInOutput / 1e3).toFixed(0)} KB ${f}`).join('\n'));
