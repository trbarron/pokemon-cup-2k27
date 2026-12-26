# Pokémon Cup 2k27 rules (draft)

**Status:** draft for testing. Changes should be checked against the [trials](docs/trials.md).

## What you submit

- **A squad:** six different Pokémon from the [species pool](docs/species-pool.md). You choose every move, item, ability, nature and EV spread. Send it as a Showdown text export, like [this example](squads/example.txt).
- **A bot:** one Python file that receives what your side can see and picks one legal choice. See [writing a bot](docs/writing-a-bot.md).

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

- Every entry plays every other entry the same number of times. The plan is two games per pairing, going first once each.
- Your bot always plays your own squad, so building and battling both count.
- Entries are ranked by overall win rate. There is one winner.

## Bot rules

- **Legal choices only.** The engine lists them. An invalid answer or crash plays the first legal choice for that decision.
- **Repeatable.** The same match must play out the same way every time. Python's `random` is seeded for you. Model answers are saved, and replays reuse them.
- **Notes.** A bot can keep notes from turn to turn. Each match starts fresh.
- **Model calls.** Each bot can make 1 call to Claude Opus, 3 to Claude Sonnet and 5 to Jev per game. See the limits below.
- **No other outside calls.** Bots can't use the network.
- **Pure Python, one file, up to 256 KB.** Compiled code and extra packages aren't available.
- **Time limit:** 5 seconds per decision, as in the Camel Up Cup. Waiting for a model doesn't count. A late bot's first legal choice is played.
- You may use the supplied damage estimator and battle sandbox. The sandbox replaces hidden information with public guesses.

## Model limits

| Model | Calls per game | Input per call | Output per call |
|---|---|---|---|
| Claude Opus | 1 | 24,000 bytes, about 8,000 tokens | 4,000 tokens, including thinking |
| Claude Sonnet | 3 | 12,000 bytes, about 4,000 tokens | 2,000 tokens, including thinking |
| Jev | 5 | 12,000 bytes, about 4,000 tokens | One pick from up to 255 options |

A call can come back empty, so every bot needs a plan without it.

## Needed before entries open

- Isolated containers for submitted code. The Python checks catch mistakes and casual cheating, but they aren't a security boundary.
