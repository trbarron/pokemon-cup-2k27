# Pokémon Cup 2k27

Pokémon Cup 2k27 is a tournament for bots. The bots play Gen 3 single battles. Each entry has one bot and one squad of six Pokémon. For each game, a bot picks four of the six.

This repository has the rules, the match engine, the organizer, the house bots and the trial results. The last day for entries is February 14, 2027. The entry form is not ready yet.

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

## Write a bot

You need only Python 3.12 or later:

```sh
python3 cup.py check bots/StarterStan.py
python3 cup.py play bots/StarterStan.py Kanto heuristic Johto 20
```

Refer to [how to write a bot](docs/writing-a-bot.md).

## Work on this repository

You must have Node 22 or later and Python 3.12 or later.

```sh
npm install --ignore-scripts
npm test
```

To run a cup with Python bots, you must also have Docker.

## Commands

| Command | Result |
|---|---|
| `npm run check-bot -- bots/StarterStan.py` | Checks a Python bot |
| `npm run squad -- squads/example.txt` | Checks a squad |
| `npm run play -- heuristic squads/example.txt maxdamage Kanto 20` | Plays two bots against each other |
| `npm run cup -- run cups/example 3` | Plays a small cup with 3 workers |
| `npm run cup -- show cups/example` | Makes a page that plays the full cup |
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
| Setup Sam | Opens with screens, sleep and Explosion, then sweeps with Belly Drum or Swords Dance. Use with `squads/setup.txt` |
| Search Sage | Searches two turns ahead across all legal choices with realistic Gen 3 stat estimates |

## Files

| Path | Contents |
|---|---|
| `src/pool.js`, `src/sets.js` | Species pool, default sets and starter squads |
| `src/engine.js` | Match engine, views, legal choices and simulator |
| `src/organizer.js`, `src/cup-player.js`, `scripts/cup.js` | Schedule, results file, standings and the `cup` command |
| `src/show/` | Makes the page that plays a cup |
| `src/models.js` | Model calls, limits and saved answers |
| `cup.py` | Commands for people who write bots |
| `src/history.js` | The public events of a game |
| `src/python-bot.js` | Runs each Python bot in its own process |
| `src/container.js` | Runs a Python bot in a container |
| `src/calc.js` | Damage estimates |
| `python/` | Modules for Python bots, the validator and the worker |
| `bots/` | House bots, and `StarterStan.py` for you to copy |
| `squads/`, `cups/` | Examples |
| `verify/` | TLA+ specifications and checks |
| `archive/` | The first prototype, for double battles |

[Pokémon Showdown](https://github.com/smogon/pokemon-showdown) simulates the battles. `package.json` sets its version. The Python interface and the verification method come from the Camel Up Cup.

## Licence

The code and the documents have the [MIT licence](LICENSE). The licence does not include these files:

- `assets/sprites/` contains Nintendo art from Pokémon Showdown. The poster, the roster page and the show also use this art.
  - The Gen 1 sprites are from Red and Blue.
  - The Gen 2 and Gen 3 sprites are fan art in the Gen 1 style, from a post in the Pokémon community on Reddit. We do not know the name of the artist. If you know it, open an issue, and we will add the credit.
  - `scripts/build-sprites.py` puts all of them in the same format.
- `assets/fonts/` contains the Inter font. It has its own licence in that folder.
