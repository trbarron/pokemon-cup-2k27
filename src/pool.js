// The season pool. Gen 1 first, then Gen 2, then Gen 3. Includes some Pokemon that can still evolve.
export const POOL = {
  1: ['Arbok', 'Arcanine', 'Blastoise', 'Clefable', 'Dewgong', 'Electabuzz', 'Electrode',
    'Haunter', 'Hitmonlee', 'Hypno', 'Kabutops', 'Kangaskhan', 'Lapras', 'Magmar', 'Mr. Mime', 'Nidoking',
    'Nidoqueen', 'Ninetales', 'Omastar', 'Persian', 'Pidgeot', 'Pinsir', 'Poliwrath', 'Primeape', 'Raichu',
    'Rapidash', 'Sandslash', 'Scyther', 'Venomoth', 'Victreebel'],
  2: ['Ampharos', 'Azumarill', 'Bayleef', 'Croconaw', 'Elekid', 'Furret', 'Girafarig', 'Gligar', 'Granbull', 'Hitmontop', 'Lanturn', 'Mantine',
    'Misdreavus', 'Piloswine', 'Politoed', 'Quagsire', 'Quilava', 'Sneasel', 'Stantler', 'Togetic', 'Xatu'],
  3: ['Absol', 'Aggron', 'Altaria', 'Banette', 'Camerupt', 'Grovyle', 'Meditite', 'Minun', 'Plusle', 'Sableye', 'Shiftry', 'Vibrava', 'Vigoroth'],
};
export const SPECIES = Object.values(POOL).flat();
export const PICK = 4;
// Gen 3 OU rules on our pool. Sand Veil and Soundproof are allowed because Sandslash and Mr. Mime have no other ability.
export const FORMAT = `gen3ou@@@Team Preview,Picked Team Size = ${PICK},Item Clause = 1,+Sand Veil,+Soundproof,-All Pokemon,${SPECIES.map(s => `+${s}`).join(',')}`;
