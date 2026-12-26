# Writing a bot

A bot is one Python file with one class. If you entered the Camel Up Cup, it's the same format.

```python
from playerinterface import PlayerInterface
import pokemoncup as cup

class MyBot(PlayerInterface):
    def move(player, g):
        return g.legal_actions[0]
```

`player` is your side, 0 or 1. `g` is everything you can see. Start from [`bots/StarterStan.py`](../bots/StarterStan.py), which already plays sensibly.

You need Node 22 or newer and Python 3.12 or newer.

```sh
npm run check-bot -- bots/MyBot.py                          # the same checks the Cup runs
npm run play -- bots/MyBot.py Kanto heuristic Johto 20      # play a house bot; print() output is shown
npm run play -- bots/MyBot.py squads/mine.txt search Power  # use your own squad
```

## What to return

A list of ints, always one of `g.legal_actions`:

| Action | Meaning |
|---|---|
| `[0, i]` | Use move `i` of `g.active.moves` |
| `[1, i]` | Switch to `g.team[i]` |
| `[2, a, b, c, d]` | Pick four from `g.team` before the battle. The first one leads |

`cup.USE_MOVE`, `cup.SWITCH` and `cup.PICK_TEAM` are names for 0, 1 and 2. The order of `g.team` can change between turns, so look Pokémon up by `species`.

## What you can see

| Field | Meaning |
|---|---|
| `g.phase` | `"teampreview"` (pick four), `"move"`, or `"switch"` (replace a fainted Pokémon) |
| `g.turn`, `g.weather` | Turn number, and weather or `None` |
| `g.my_spikes`, `g.foe_spikes` | Layers of Spikes on each side |
| `g.active`, `g.foe_active` | The Pokémon in play, or `None` |
| `g.team`, `g.foe_team` | Your Pokémon, and all six opposing species |

Each Pokémon has `species`, `types`, `hp_pct`, `status`, `boosts`, `item`, `ability`, `moves`, `fainted`, `is_active`, `effects`, `just_switched_in` and `protected_last_turn`. Yours also have `hp`, `max_hp`, `stats` and `pp`.

For the opponent, `moves` lists only what has been used, and `item` and `ability` are `None` until known. `brought` is `True` once a Pokémon has appeared, `False` if it can't have been picked, and `None` while unknown.

## Tools

| Call | Returns |
|---|---|
| `cup.damage(attacker, target, move, g)` | Average damage as a share of full HP |
| `cup.best_damage(attacker, target, g)` | The best move's damage times its accuracy |
| `cup.accuracy(move, g)` | Chance to hit, 0 to 1 |
| `cup.effectiveness("Water", target, g)` | Type multiplier |
| `cup.likely_moves(mon)` | Moves shown so far, filled up to four with likely ones |
| `cup.speed(mon, g)` | Speed after boosts, paralysis and weather |
| `cup.MOVES["surf"]`, `cup.SPECIES["Lapras"]` | Move and species facts |
| `cup.sandbox(g)` | A simulator for looking ahead |

The sandbox makes one guess at the opponent's hidden picks, moves, items and stats, so it can be wrong. Call it again for another guess.

```python
box = cup.sandbox(g)
foe_action = box.foe_state.legal_actions[0]
after = box.step([0, 1], foe_action, seed=1)  # a new state like g, or None if illegal
```

Reuse a `seed` to compare options on the same dice. `extra_turns` (up to 5) lets Heuristic Hank play on for both sides first.

## Keeping notes

Anything you store on your class, or on `self` if you write `def move(self, player, g)`, lasts for the whole match.

```python
class MyBot(PlayerInterface):
    seen = []

    def move(player, g):
        MyBot.seen.append((g.turn, g.foe_active and g.foe_active.species))
        return g.legal_actions[0]
```

Each match starts fresh. Notes are also lost if your bot ignores the time limit and has to be restarted.

## Asking a model

| Call | Per game | Returns |
|---|---|---|
| `cup.ask_opus(prompt, system="")` | 1 | Text, or `None` |
| `cup.ask_sonnet(prompt, system="")` | 3 | Text, or `None` |
| `cup.ask_jev(prompt, options)` | 5 | `(index, confidence)`, or `None` |
| `cup.calls_left("opus")` | | How many remain |

```python
options = [str(a) for a in g.legal_actions]
answer = cup.ask_jev(f"Turn {g.turn}. Me: {g.active}. Foe: {g.foe_active}.", options)
if answer:
    return g.legal_actions[answer[0]]
```

Write the prompt yourself; the model sees only what you send. Waiting doesn't use your time limit. Always handle `None`: calls run out, answers can be empty, and models are off in local play.

## How fast things are

Measured on a four-core mini PC. You have 5 seconds per decision.

| Call | Time |
|---|---|
| `cup.damage()`, `cup.speed()` and similar | Under 10 µs |
| `cup.sandbox(g)` | 2 ms |
| `box.step()` | 2 ms, so roughly 2,500 per decision |
| `box.step(extra_turns=3)` | 4 ms |

The damage helpers are plain Python, so rewriting them gains little. Bots can't include compiled code.

## Limits

- **Time:** 5 seconds per decision. If a bot is late, crashes or returns something illegal, its first legal choice is played.
- **Imports:** `math`, `random`, `itertools`, `functools`, `collections`, `heapq`, `bisect`, `statistics`, `operator`, `copy`, `hashlib`, `dataclasses`, `enum`, `typing`, `string`, `array`, `decimal` and `fractions`, plus the two game modules.
- **Not allowed:** files, network, `eval`, `exec`, and names like `__class__`. One file, up to 256 KB.
- **Repeatable:** a match must play out the same way every time. `random` is seeded for you, so it's fine to use. `time` isn't available, so limit searches by count.
- Your bot isn't called when it has only one legal choice.

House bots are JavaScript files in `bots/`, with a `decide(view, { rng, sandbox })` function that returns an index into `view.legal`.
