# Trial results

**Run:** 2026-12-26 · Gen 3 singles, 62-species pool, item clause, models off · Showdown simulator 0.11.11 · deterministic house bots

**Verdict:** go ahead with singles, bringing six and picking four. Better bots win clearly more often than they did in doubles. Squad matchups still matter a lot, so each Cup pairing needs many games and a varied field.

## Do better bots win?

These trials swap squads between the bots on the same seed, to measure the bots alone. The Cup itself doesn't swap. Margins are 95% intervals for independent games.

| Matchup | Squads | Games | First bot won |
|---|---|---|---|
| Max Damage v Random | Starter | 192 | 97% |
| Heuristic v Random | Starter | 192 | 97% |
| Search v Random | Starter | 32 | 100% |
| Heuristic v Max Damage | Starter | 640 | 75% ± 4 |
| Heuristic v Max Damage | Random | 2,400 | 70% ± 2 |
| Search v Max Damage | Starter | 64 | 77% ± 12 |
| Search v Heuristic | Starter | 128 | 48% ± 9 |
| Search v Heuristic | Random | 300 | 54% ± 6 |

Search is not proven better than the heuristic. On random squads it scored 54%, 59% and 54% across three versions of the pool and rules, so any edge is small.

## Pick four from six, or a fixed four?

Heuristic v Max Damage on random squads, 2,400 games each:

| Format | Better bot won | Typical swing from the squad matchup |
|---|---|---|
| Bring 6, pick 4 | 70% | 24 points |
| Fixed squad of 4 | 63% | 26 points |

Part of the gain is that Max Damage picks its four at random. To isolate picking, the heuristic played a copy of itself that picked at random. The smart picker won 62% of 1,600 games. That check was run on an earlier pool.

## Species balance

Each pilot played both sides of 4,000 games with random squads, about 790 appearances per species. Figures average the two pilots and count every squad the species was in, picked or not. 48 of 62 species land between 45% and 55%.

| Strongest | Win rate | Weakest | Win rate |
|---|---|---|---|
| Lanturn | 61% | Camerupt | 41% |
| Kangaskhan | 60% | Togetic | 42% |
| Primeape | 60% | Absol | 44% |
| Lapras | 58% | Sableye | 44% |
| Quagsire | 56% | Aggron | 44% |

The three starters are close together: Blastoise 54%, Charizard 53%, Venusaur 47%. Before they went in, all nine fully evolved starters were screened. Swampert was the strongest at 61%.

## Starter teams

In Heuristic v Max Damage non-mirror games, Kanto won 55%, Power 52%, Johto 50% and Control 43%.

Squads made only of Gen 3 species won 16% to 25% against the other test squads (on an earlier pool), so none is used as a starter.

## Limits

- Each species was tested with one default moveset, so this measures the set as much as the species.
- The heuristic is a simple pilot. Slower support and stalling sets may be underrated.
- No illegal choices or bot errors occurred. Fewer than 1% of games in every trial reached the 100-turn cap.

## Earlier doubles version

The first prototype was six-on-six doubles. There, the heuristic beat Max Damage 57% of the time on starter teams and 64% on random teams. The code and results are in `archive/doubles-prototype.tar.gz`.

`scripts/run-all.sh` repeats the main trials.
