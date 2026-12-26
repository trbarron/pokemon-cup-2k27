# Trial results

**Date:** 2026-12-26. **Setup:** Gen 3 single battles, 64 species, item clause, model calls off, Pokémon Showdown 0.11.11.

**Conclusion:** The format is good. A better bot wins more frequently. The matchup between two squads also has a large effect, so a cup needs many games and many different squads.

## Bots

In these trials, the two bots play each game two times and exchange squads. This method measures only the bots. In a cup, the bots do not exchange squads.

The margin is the 95% interval for independent games.

| First bot | Second bot | Squads | Games | First bot won |
|---|---|---|---|---|
| Max Damage Max | Random Randy | Starter | 192 | 97% ± 7 |
| Heuristic Hank | Random Randy | Starter | 192 | 97% ± 7 |
| Search Sage | Random Randy | Starter | 32 | 100% |
| Heuristic Hank | Max Damage Max | Starter | 640 | 75% ± 4 |
| Heuristic Hank | Max Damage Max | Random | 2,400 | 72% ± 2 |
| Search Sage | Max Damage Max | Starter | 64 | 77% ± 12 |
| Search Sage | Heuristic Hank | Starter | 128 | 48% ± 9 |
| Search Sage | Heuristic Hank | Random | 300 | 57% ± 6 |

Search Sage is probably a little better than Heuristic Hank. On random squads, it won 54%, 59%, 54% and 57% in four versions of the rules and the pool.

## Picks

Heuristic Hank and Max Damage Max played 2,400 games with each format. The squads were random.

| Format | Better bot won | Usual effect of the squad matchup |
|---|---|---|
| Bring six, pick four | 72% | 21 points |
| Four Pokémon, no picks | 62% | 28 points |

Thus the format with picks gives a better measurement of the bot. Max Damage Max picks at random, and this causes part of the difference.

A different trial measured only the picks. Heuristic Hank played against a copy that picked at random. The bot with good picks won 62% of 1,600 games. That trial used an earlier pool.

## Species

Two bots each played 4,000 games against a copy of themselves. The squads were random. Each species was in about 750 squads for each bot. The table shows the average for the two bots.

| Strongest | Win rate | Weakest | Win rate |
|---|---|---|---|
| Kangaskhan | 60% | Camerupt | 42% |
| Lanturn | 59% | Shiftry | 43% |
| Electabuzz | 57% | Sableye | 43% |
| Primeape | 57% | Meditite | 44% |
| Quagsire | 56% | Togetic | 44% |

- 49 of the 64 species have a win rate from 45% to 55%.
- The starters are Charizard at 56%, Blastoise at 56% and Venusaur at 48%.
- The two newest species are Metang at 46% and Qwilfish at 45%.

## Starter squads

These win rates are from Heuristic Hank against Max Damage Max. They do not include games between two equal squads.

| Squad | Win rate |
|---|---|
| Kanto | 55% |
| Power | 52% |
| Johto | 50% |
| Control | 43% |

## Strong sets

We tested sets that looked too strong. Heuristic Hank played each set in 1,200 games. It also played the default set with the same partners and seeds.

| Set | Win rate | Default set |
|---|---|---|
| Azumarill, Belly Drum with Leftovers | 43% | 55% |
| Azumarill, Belly Drum with Sitrus Berry | 45% | 56% |
| Charizard, Belly Drum | 51% | 57% |
| Charizard, Swords Dance | 47% | 53% |
| Venusaur, Sleep Powder and Swords Dance with Earthquake | 48% | 51% |
| Kangaskhan, Fake Out with Silk Scarf | 58% | 64% |
| Kangaskhan, Rest with Leftovers | 60% | 66% |

None of these sets is better than the default set. A better bot can possibly use them better than Heuristic Hank.

## Strong squads

A script changed one species at a time and kept each change that won more games. Then the squads played 600 games against new random squads.

| Squad | Win rate |
|---|---|
| A: Electrode, Blastoise, Meditite, Charizard, Quagsire, Kangaskhan | 84% |
| B: Lanturn, Electabuzz, Raichu, Venomoth, Blastoise, Primeape | 81% |
| C: Quagsire, Dewgong, Lanturn, Meditite, Omastar, Kangaskhan | 83% |
| D: Hypno, Mr. Mime, Blastoise, Minun, Charizard, Primeape | 75% |

- A good squad has a large advantage against a random squad.
- No squad is the best against all the others. B wins 59% against A, A wins 55% against C, and C wins 64% against B. Each result is from 150 games.
- The script also looked for a counter to A, B and C. It found one for each. The counters won from 77% to 91% of 600 games.

**Recommendation:** Do not ban a species. Examine Kangaskhan again when real entries arrive. It has the highest win rate, and two of the four strong squads use it.

## Limits of these results

- Each species has only one default set. The results measure the set and the species together.
- The bots use simple methods. A species that needs careful play can be stronger than its result.
- There were no illegal choices and no bot errors.
- A maximum of 1% of the games in each trial stopped at the turn limit.

## First prototype

The first prototype used double battles with six Pokémon on each side. Heuristic Hank won 57% of the games against Max Damage Max with starter squads. With random squads, it won 64%. The code and the results are in `archive/doubles-prototype.tar.gz`.

## Scripts

| Script | Result |
|---|---|
| `scripts/run-all.sh` | Plays the main trials again |
| `node scripts/set-trial.js squads/strong/sets.txt heuristic 1200` | Plays the strong sets again |
| `node scripts/squad-search.js heuristic 90 11` | Makes a strong squad |
| `node scripts/squad-search.js heuristic 24 31 "<six names>"` | Finds a counter to a squad |
