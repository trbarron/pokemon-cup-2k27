/** The rules that entrants build for. RULES.md says when to change this. Each version has a Git tag, such as rules-v2. */
export const RULES = { version: 3, date: 'December 29, 2026' };

// The pool, in Pokedex order. Some of these can still evolve.
export const POOL = {
  1: [
    'Venusaur', 'Charizard', 'Blastoise', 'Pidgeot', 'Arbok', 'Raichu', 'Sandslash', 'Nidoqueen', 'Nidoking',
    'Clefable', 'Ninetales', 'Venomoth', 'Persian', 'Primeape', 'Arcanine', 'Poliwrath', 'Victreebel', 'Rapidash',
    'Dewgong', 'Haunter', 'Hypno', 'Electrode', 'Hitmonlee', 'Weezing', 'Kangaskhan', 'Mr. Mime', 'Scyther', 'Electabuzz',
    'Magmar', 'Pinsir', 'Lapras', 'Omastar', 'Kabutops',
  ],
  2: [
    'Furret', 'Lanturn', 'Togetic', 'Xatu', 'Ampharos', 'Azumarill', 'Politoed', 'Quagsire', 'Misdreavus',
    'Girafarig', 'Gligar', 'Granbull', 'Qwilfish', 'Sneasel', 'Piloswine', 'Mantine', 'Stantler', 'Hitmontop',
    'Elekid',
  ],
  3: [
    'Shiftry', 'Vigoroth', 'Sableye', 'Aggron', 'Meditite', 'Plusle', 'Minun', 'Camerupt',
    'Altaria', 'Banette', 'Absol', 'Metang',
  ],
};
export const SPECIES = Object.values(POOL).flat();
export const PICK = 4;
// Gen 3 OU rules on our pool. Sand Veil and Soundproof are allowed because Sandslash and Mr. Mime have no other ability.
export const FORMAT = `gen3ou@@@Team Preview,Picked Team Size = ${PICK},Item Clause = 1,+Sand Veil,+Soundproof,-All Pokemon,${SPECIES.map(s => `+${s}`).join(',')}`;
