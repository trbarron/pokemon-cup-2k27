# Pokémon Cup 2k27

Pokémon Cup 2k27 is a tournament for bots. The bots play Gen 3 single battles. Each entry has one bot and one squad of six Pokémon. For each game, a bot picks four of the six.

This repository has the rules, the match engine, the organizer, the house bots and the trial results. You cannot send an entry yet.

- [Poster](docs/infographic.png) ([web version](docs/infographic.html))
- [Rules](RULES.md)
- [Species pool and default sets](docs/species-pool.md)
- [Roster page](docs/roster.html), for a phone
- [How to write a bot](docs/writing-a-bot.md)
- [How to run a cup](docs/running-a-cup.md)
- [Trial results](docs/trials.md)
- [How we verify the organizer](verify/README.md)
- [Work list](TODO.md)
- [Writing style](docs/style.md)

## Install

You must have Node 22 or later. To run Python bots, you must also have Python 3.12 or later.

```sh
npm install --ignore-scripts
npm test
```

## Commands

| Command | Result |
|---|---|
| `npm run check-bot -- bots/StarterStan.py` | Checks a Python bot |
| `npm run squad -- squads/example.txt` | Checks a squad |
| `npm run play -- heuristic squads/example.txt maxdamage Kanto 20` | Plays two bots against each other |
| `npm run cup -- run cups/example 3` | Plays a small cup with 3 workers |
| `npm run trials -- ladder heuristic maxdamage 5 3` | Plays a trial with 3 workers |
| `npm run verify` | Checks the engine and the organizer with TLA+ |
| `npm run docs` | Checks the documents |
| `scripts/run-all.sh` | Plays all the trials again |

## House bots

The house bots do not use models. The same view always gives the same decision.

| Bot | Method |
|---|---|
| Random Randy | Selects a legal choice at random |
| Max Damage Max | Selects the move with the most damage. It picks four Pokémon at random |
| Heuristic Hank | Uses written rules for picks, attacks, status, setup moves, healing and switches |
| Search Sage | Simulates the three best choices from Heuristic Hank for two turns |

## Files

| Path | Contents |
|---|---|
| `src/pool.js`, `src/sets.js` | Species pool, default sets and starter squads |
| `src/engine.js` | Match engine, views, legal choices and simulator |
| `src/organizer.js`, `src/cup-player.js`, `scripts/cup.js` | Schedule, results file, standings and the `cup` command |
| `src/models.js` | Model calls, limits and saved answers |
| `src/python-bot.js` | Runs each Python bot in its own process |
| `src/calc.js` | Damage estimates |
| `python/` | Modules for Python bots, the validator and the worker |
| `bots/` | House bots, and `StarterStan.py` for you to copy |
| `squads/`, `cups/` | Examples |
| `verify/` | TLA+ specifications and checks |
| `archive/` | The first prototype, for double battles |

[Pokémon Showdown](https://github.com/smogon/pokemon-showdown) simulates the battles. `package.json` sets its version. The Python interface and the verification method come from the Camel Up Cup.
