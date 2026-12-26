# Pokémon Cup 2k27 rules (draft)

**Status:** draft for testing. Changes should be checked against the [trials](docs/trials.md).

## What you submit

- **A squad:** six different Pokémon from the [species pool](docs/species-pool.md). You choose every move, item, ability, nature and EV spread. Send it as a Showdown text export, like [this example](squads/example.txt).
- **A bot:** code that receives what your side can see and picks one legal choice.

You may use a starter team with your own bot, or a house bot with your own squad. The sets in the species pool are only defaults for house bots and starter teams.

## Battle rules

- Gen 3 single battles at level 100.
- **Bring six, pick four.** Both sides see all six opposing species, then secretly pick four and a lead.
- Your opponent learns a pick only when it enters the battle. Moves, items, abilities and stats stay hidden until the battle reveals them.
- **Item clause:** no two Pokémon in a squad may hold the same item.
- Squads must pass Showdown's Gen 3 OU rules plus our species pool. That includes Sleep Clause, Freeze Clause and Species Clause, and bans on Swagger, Quick Claw, evasion moves and one-hit KO moves. Explosion is allowed.
- Sand Veil and Soundproof are allowed, unlike in Gen 3 OU, because Sandslash and Mr. Mime have no other ability.
- After 100 turns, the side with more Pokémon left wins. Total remaining HP percentage breaks a tie.

## How the Cup is scored

- Every entry plays every other entry many times. The number of games is set before entries open.
- Your bot always plays your own squad, so building and battling both count.
- Entries are ranked by overall win rate. There is one winner.

## Bot rules

- **Legal choices only.** The engine lists them. An invalid answer or crash plays the first legal choice for that decision.
- **Deterministic.** The same view must always give the same choice. Use the random generator the engine passes in, which is seeded from the view.
- **No outside calls.** Bots cannot use the network or call models.
- **Time limit:** proposed at 5 seconds per decision, as in the Camel Up Cup. Not enforced yet.
- You may use the supplied damage estimator and battle sandbox. The sandbox replaces hidden information with public guesses.

## Needed before entries open

- A Python bot interface and isolated containers for submitted code.
