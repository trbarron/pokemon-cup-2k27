import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
export const { Dex, Battle, Teams, TeamValidator, PRNG } = require('pokemon-showdown');
export const gen3 = Dex.mod('gen3');
export const { Pokemon } = require('pokemon-showdown/dist/sim/pokemon');
