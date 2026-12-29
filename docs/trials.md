# Trial results

**Date:** 2026-12-28. **Setup:** Gen 3 single battles, 64 species, item clause, Pokémon Showdown 0.11.11.

**Decisions:**

- The cup uses single battles. Each bot brings six Pokémon and picks four.
- There are no bans.
- Bots cannot call AI models. In our tests, the calls did not increase the win rate of a bot.

## Bots

The two bots play each game two times and exchange squads. The margin is the 95% interval.

| First bot | Second bot | Squads | Games | First bot won |
|---|---|---|---|---|
| Max Damage Max | Random Randy | Starter | 192 | 96% ± 7 |
| Heuristic Hank | Random Randy | Starter | 192 | 99% ± 7 |
| Search Sage | Random Randy | Starter | 32 | 97% ± 17 |
| Heuristic Hank | Max Damage Max | Starter | 640 | 72% ± 4 |
| Heuristic Hank | Max Damage Max | Random | 2,400 | 71% ± 2 |
| Search Sage | Max Damage Max | Starter | 64 | 85% ± 12 |
| Search Sage | Heuristic Hank | Starter | 128 | 70% ± 9 |
| Search Sage | Heuristic Hank | Random | 600 | 55% ± 4 |

## Picks

Heuristic Hank played 2,400 games against Max Damage Max with each format. The squads were random.

| Format | Better bot won | Usual effect of the squad matchup |
|---|---|---|
| Bring six, pick four | 71% | 22 points |
| Four Pokémon, no picks | 62% | 29 points |

## Species

Two bots each played 4,000 games against a copy of themselves with random squads. The table shows the average.

| Strongest | Win rate | Weakest | Win rate |
|---|---|---|---|
| Kangaskhan | 60% | Camerupt | 40% |
| Lanturn | 58% | Sableye | 42% |
| Primeape | 57% | Togetic | 43% |
| Charizard | 56% | Venomoth | 44% |
| Electabuzz | 56% | Altaria | 45% |

- 52 of the 64 species have a win rate from 45% to 55%.
- The starters are Charizard at 56%, Blastoise at 56% and Venusaur at 47%.

## Starter squads

Heuristic Hank played against Max Damage Max.

| Squad | Win rate |
|---|---|
| Power | 54% |
| Kanto | 52% |
| Johto | 49% |
| Control | 45% |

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
