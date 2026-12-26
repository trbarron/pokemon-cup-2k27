# Pokémon Cup 2k27

A bot tournament for Gen 3 single battles: bring six Pokémon, pick four. The 62-species pool favors Gen 1. Entrants submit a squad and a bot. This repository has the rules, the match engine, a tournament organizer, house bots and balance trials. Entries aren't open yet.

- [One-page infographic](docs/infographic.png) ([web version](docs/infographic.html))
- [Rules](RULES.md)
- [What's left to do](TODO.md), and how to help
- [Running a cup](docs/running-a-cup.md)
- [How the organizer is verified](verify/README.md)
- [Species pool and starter sets](docs/species-pool.md)
- [Roster page](docs/roster.html) with sprites, starter teams and moves, sized for a phone (`node scripts/build-roster.js` rebuilds it)
- [Trial results](docs/trials.md)
- [Writing a bot](docs/writing-a-bot.md)

## Run it

Needs Node 22 or newer, and Python 3.12 or newer for Python bots.

```sh
npm install --ignore-scripts
npm test
npm run squad -- squads/example.txt                # check a squad is legal
npm run check-bot -- bots/StarterStan.py           # check a Python bot
npm run play -- heuristic squads/example.txt maxdamage Kanto 20
npm run cup -- run cups/example 3                  # run a small tournament
npm run verify                                     # check the engine and organizer with TLA+
npm run trials -- ladder heuristic maxdamage 5 3   # 160 games, 3 workers
npm run trials -- species heuristic 1000 3         # win rate by species
scripts/run-all.sh                                 # everything in docs/trials.md
```

## House bots

All four are deterministic and make no outside calls.

| Bot | How it plays |
|---|---|
| Random Randy | Picks any legal choice, using dice seeded from the view |
| Max Damage Max | Takes the biggest estimated hit and picks its four at random |
| Heuristic Hank | Picks four to cover the opposing six, then weighs knockouts, status, setup, healing and switching |
| Search Sage | Tests Hank's three best options two turns deep in several guessed worlds |

## Layout

| Path | Contents |
|---|---|
| `src/pool.js`, `src/sets.js` | Species pool, starter sets and starter teams |
| `src/engine.js` | Match loop, hidden-information view, legal choices and sandbox |
| `src/organizer.js`, `src/cup-player.js`, `scripts/cup.js` | Schedule, crash-safe results, standings and the `cup` command |
| `src/models.js` | Model calls, budgets and saved answers |
| `verify/` | TLA+ specs and the checks that tie them to the code |
| `src/calc.js` | Damage estimator |
| `bots/` | House bots, and `StarterStan.py` to copy |
| `python/` | What Python bots import, plus the validator and worker, adapted from the Camel Up Cup |
| `src/python-bot.js` | Runs each Python bot in its own process |
| `squads/` | Example squad in Showdown's export format |
| `archive/` | The earlier doubles prototype |
| `scripts/trials.js` | Trial runner; summaries go to `results/` |

Battles run on [Pokémon Showdown](https://github.com/smogon/pokemon-showdown)'s simulator, pinned in `package.json`.
