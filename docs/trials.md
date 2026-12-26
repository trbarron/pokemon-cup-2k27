# Trial results

**Date:** 2026-12-26. **Setup:** Gen 3 single battles, 64 species, item clause, model calls off, Pokémon Showdown 0.11.11.

**Decisions:**

- The cup uses single battles. Each bot brings six Pokémon and picks four.
- Each pairing plays 10 games.
- There are no bans.

## Bots

The two bots play each game two times and exchange squads. The margin is the 95% interval.

| First bot | Second bot | Squads | Games | First bot won |
|---|---|---|---|---|
| Max Damage Max | Random Randy | Starter | 192 | 95% ± 7 |
| Heuristic Hank | Random Randy | Starter | 192 | 98% ± 7 |
| Search Sage | Random Randy | Starter | 32 | 100% |
| Heuristic Hank | Max Damage Max | Starter | 640 | 70% ± 4 |
| Heuristic Hank | Max Damage Max | Random | 2,400 | 72% ± 2 |
| Search Sage | Max Damage Max | Starter | 64 | 86% ± 12 |
| Search Sage | Heuristic Hank | Starter | 128 | 56% ± 9 |
| Search Sage | Heuristic Hank | Random | 600 | 59% ± 4 |

## Picks

Heuristic Hank played 2,400 games against Max Damage Max with each format. The squads were random.

| Format | Better bot won | Usual effect of the squad matchup |
|---|---|---|
| Bring six, pick four | 72% | 21 points |
| Four Pokémon, no picks | 62% | 28 points |

## Species

Two bots each played 4,000 games against a copy of themselves with random squads. The table shows the average.

| Strongest | Win rate | Weakest | Win rate |
|---|---|---|---|
| Kangaskhan | 60% | Camerupt | 42% |
| Lanturn | 59% | Shiftry | 43% |
| Electabuzz | 57% | Sableye | 43% |
| Primeape | 57% | Meditite | 44% |
| Quagsire | 56% | Togetic | 44% |

- 49 of the 64 species have a win rate from 45% to 55%.
- The starters are Charizard at 56%, Blastoise at 56% and Venusaur at 48%.

## Starter squads

Heuristic Hank played against Max Damage Max.

| Squad | Win rate |
|---|---|
| Power | 53% |
| Kanto | 51% |
| Control | 50% |
| Johto | 46% |

## Strong sets

Heuristic Hank played each set in 1,200 games. It also played the default set with the same partners and seeds.

| Set | Win rate | Default set |
|---|---|---|
| Azumarill, Belly Drum with Leftovers | 43% | 55% |
| Azumarill, Belly Drum with Sitrus Berry | 45% | 56% |
| Charizard, Belly Drum | 51% | 57% |
| Charizard, Swords Dance | 47% | 53% |
| Venusaur, Sleep Powder and Swords Dance with Earthquake | 48% | 51% |
| Kangaskhan, Fake Out with Silk Scarf | 58% | 64% |
| Kangaskhan, Rest with Leftovers | 60% | 66% |

None of these sets is better than the default set.

## Strong squads

A script changed one species at a time and kept each change that won more games. Then the squads played 600 games against new random squads.

| Squad | Win rate |
|---|---|
| A: Electrode, Blastoise, Meditite, Charizard, Quagsire, Kangaskhan | 84% |
| B: Lanturn, Electabuzz, Raichu, Venomoth, Blastoise, Primeape | 81% |
| C: Quagsire, Dewgong, Lanturn, Meditite, Omastar, Kangaskhan | 83% |
| D: Hypno, Mr. Mime, Blastoise, Minun, Charizard, Primeape | 75% |

No squad is the best against all the others. B wins 59% against A, A wins 55% against C, and C wins 64% against B. Each of A, B and C also has a counter that wins from 77% to 91% of the games.

## Scripts

| Script | Result |
|---|---|
| `scripts/run-all.sh` | Plays the main trials again |
| `node scripts/set-trial.js squads/strong/sets.txt heuristic 1200` | Plays the strong sets again |
| `node scripts/squad-search.js heuristic 90 11` | Makes a strong squad |
| `node scripts/squad-search.js heuristic 24 31 "<six names>"` | Finds a counter to a squad |
