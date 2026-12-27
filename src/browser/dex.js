// Takes the place of src/dex.js in the browser build. It has no squad validator, which needs 4 MB of data.

import { Dex } from 'pokemon-showdown/dist/sim/dex';
export { Dex };
export { Battle } from 'pokemon-showdown/dist/sim/battle';
export { Teams } from 'pokemon-showdown/dist/sim/teams';
export { PRNG } from 'pokemon-showdown/dist/sim/prng';
export { Pokemon } from 'pokemon-showdown/dist/sim/pokemon';

export const TeamValidator = { get: () => ({ validateTeam() { throw new Error('squads cannot be checked in the browser'); } }) };
export const gen3 = Dex.mod('gen3');
