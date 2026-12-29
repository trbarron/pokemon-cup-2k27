# How to write a bot

A bot is one Python file with one class.

```python
import pokemoncup as cup

RULES_VERSION = 3

class MyBot:
    def pick(self, g):
        return [0, 1, 2, 3]

    def move(self, g):
        return g.legal_actions[0]
```

`RULES_VERSION` is the version of [the rules](../RULES.md#versions) that your bot is for. If the rules change, the check tells you. The current version is in `cup.RULES_VERSION`.

`pick` selects your four Pokémon before the battle. `move` makes each decision in the battle.

`g` is the view. It has all the data that your bot can see. The view is always from your side: `g.team` is your squad, and `g.foe_team` is the opposing squad.

## Start

You need only Python 3.12 or later. On Windows, use WSL.

1. Get the files:

   ```sh
   git clone https://github.com/trbarron/pokemon-cup-2k27
   cd pokemon-cup-2k27
   ```

2. Copy [`bots/StarterStan.py`](../bots/StarterStan.py) to a new file.
3. Change the name of the class.
4. Check the bot. The cup uses the same limits:

   ```sh
   python3 cup.py check bots/MyBot.py
   ```

5. Play against a house bot. This command shows the text that your bot prints:

   ```sh
   python3 cup.py play bots/MyBot.py Kanto heuristic Johto 20
   ```

6. Check your squad, then play with it:

   ```sh
   python3 cup.py squad squads/example.txt
   python3 cup.py play bots/MyBot.py squads/example.txt search Power
   ```

7. Watch some games, to see what your bot does:

   ```sh
   python3 cup.py watch bots/MyBot.py Kanto heuristic Johto
   ```

   Then open `watch.html` in a browser.

The first command downloads the battle simulator into this folder. This takes about one minute.

## Decisions

### pick

The engine calls `pick` one time, before turn 1. `g.foe_team` shows the six opposing species. Return four indexes of `g.team`. The first one is the lead. The other bot does not see your picks.

If your bot has no `pick`, the engine picks the first four Pokémon in your squad.

### move

The engine calls `move` for each decision in the battle. `g.phase` gives the type of decision:

| `g.phase` | When | Your bot returns |
|---|---|---|
| `"move"` | Each turn | A move or a switch |
| `"switch"` | After your Pokémon faints | The Pokémon that replaces it |

Return one item from `g.legal_actions`. Each item is a list of integers.

| Action | Meaning |
|---|---|
| `[0, i]` | Use move `i` from `g.active.moves` |
| `[1, i]` | Switch to `g.team[i]` |
| `[3, 0]` | Use Struggle (when all moves have 0 PP) |

You can write `cup.USE_MOVE`, `cup.SWITCH` and `cup.STRUGGLE` for 0, 1 and 3.

The sequence of `g.team` can change between turns. Use `species` to find a Pokémon.

If there is only one legal choice, the engine does not call your bot.

### Fallback

If a bot has an error, gives an illegal answer or has an empty clock, the engine plays its first legal choice. This is the first move that it can use. If it must replace a Pokémon, this is the first Pokémon that can battle. Thus the sequence of the moves and the Pokémon in your squad is important.

- `g.fallback` is the action that the engine plays if your bot fails now.
- `g.foe_fallback` is the action that the engine plays if the other bot fails now. `[0, i]` is move `i` from `g.foe_active.moves`. `[1, i]` is `g.foe_team[i]`.
- In `pick`, the two fallbacks are a 2 and then four indexes, such as `[2, 0, 1, 2, 3]`.
- `g.foe_fallback` is `None` if the battle did not show that move or Pokémon, or if the other bot has no decision.

## View

| Field | Meaning |
|---|---|
| `g.phase` | The type of decision. Refer to the table above |
| `g.legal_actions` | The actions that you can return |
| `g.fallback`, `g.foe_fallback` | The actions that the engine plays if a bot fails |
| `g.turn` | The turn number |
| `g.weather` | The weather, or `None` |
| `g.my_spikes`, `g.foe_spikes` | The layers of Spikes on each side |
| `g.active`, `g.foe_active` | The two Pokémon in the battle, or `None` |
| `g.team` | Your Pokémon |
| `g.foe_team` | The six opposing species |
| `g.history` | All the public events of the game, from the first to the last |

Each Pokémon has these fields:

| Field | Meaning |
|---|---|
| `species`, `types`, `status`, `boosts` | The usual battle data |
| `hp_pct` | HP as a percentage |
| `item`, `ability` | For an opposing Pokémon, `None` until the battle shows it |
| `moves` | For an opposing Pokémon, only the moves that it used |
| `fainted`, `is_active` | `True` or `False` |
| `effects` | Substitute, Leech Seed, confusion, Taunt and Encore |
| `just_switched_in`, `protected_last_turn` | `True` or `False` |
| `hp`, `max_hp`, `stats`, `pp` | Only for your Pokémon |
| `brought` | `True`: the Pokémon is a pick. `False`: it is not a pick. `None`: not known |

### Hidden Power

For your Pokémon, `moves` gives the type of Hidden Power, such as `hiddenpowergrass`. All the tools can use it. `cup.MOVES` gives a power of 70. Unusual IVs can make the real power lower.

Hidden Power obeys Gen 3 IV rules. If a squad omits IVs for a Hidden Power type, the engine sets the matching Gen 3 IVs.

For an opposing Pokémon, the type stays hidden. `moves` gives only `hiddenpower`, which has a power of 0 in `cup.MOVES`. To find the type, look at the `super_effective`, `resisted` and `immune` events. The simulator guesses the type at random.

`g.history` gives `hiddenpower` for the two sides.

### History

`g.history` is a list of dictionaries. A bot that uses it does not have to keep notes.

```python
foe_moves = [e["move"] for e in g.history if e["side"] == "foe" and e["event"] == "move"]
```

Each event has `turn`, `side` and `event`. `side` is `"me"`, `"foe"` or `None`. Most events also have `pokemon`.

| `event` | Other fields |
|---|---|
| `switch` | `hp_pct` |
| `move` | `move` |
| `damage`, `heal` | `hp_pct` after the event, `change`, `cause` |
| `status`, `cured` | `status` |
| `boost` | `stat`, `amount` |
| `could_not_move` | `cause` |
| `ability` | `ability` |
| `item`, `item_lost` | `item` |
| `hazard`, `hazard_cleared` | `hazard` |
| `weather` | `weather` |
| `faint`, `missed`, `critical_hit`, `super_effective`, `resisted`, `immune`, `failed` | None |

The events that follow a `move` are the results of that move. HP is always a percentage. The history of a simulated state is empty.

## Tools

| Call | Result |
|---|---|
| `cup.damage(attacker, target, move)` | The average damage, as a fraction of maximum HP |
| `cup.best_damage(attacker, target)` | The damage of the best move, multiplied by its accuracy |
| `cup.accuracy(move)` | The chance to hit, from 0 to 1 |
| `cup.effectiveness("Water", target)` | The type multiplier |
| `cup.speed(mon)` | For your Pokémon, its Speed. For an opposing Pokémon, `(lowest, highest)` |
| `cup.outspeeds(mine, foe)` | `True`: your Pokémon is faster. `False`: it is slower. `None`: not known |
| `cup.likely_moves(mon)` | The known moves and the probable moves, to a total of four |
| `cup.MOVES["surf"]`, `cup.SPECIES["Lapras"]` | Data about a move or a species. Refer to the table below |
| `cup.sandbox()` | A simulator |

You can use the tools on each Pokémon from the two sides. The stats of your Pokémon are exact. The stats of an opposing Pokémon are guesses from an average build of the species. Your bot never gets the real EVs, IVs or nature.

`cup.speed()` includes boosts, paralysis and weather. The real Speed of an opposing Pokémon is always in its range. To find it more accurately, look at the sequence of the moves in `g.history`. Ignore moves with priority.

The tools use the weather of the state that the Pokémon comes from. Thus they also operate on simulated states.

`cup.damage()` also estimates `Low Kick`, `Flail`, `Reversal`, `Dragon Rage` and `Sonic Boom`. It returns `0` for `Counter`, `Mirror Coat`, `Endeavor`, `Magnitude` and `Psywave`.

A move has these fields:

| Field | Meaning |
|---|---|
| `name`, `type`, `category`, `description` | The usual data |
| `power`, `accuracy`, `priority`, `pp` | Numbers. `accuracy` is from 0 to 1 |
| `boosts` | The effect of a setup move, such as `{"atk": 2}` |
| `status` | The effect of a status move, such as `"par"` or `"slp"` |
| `heals` | `True` for a move that restores HP |

To examine a possible future, change a copy of the state. For example, this gives your damage after Swords Dance:

```python
import copy
later = copy.deepcopy(g)
later.active.boosts["atk"] = 2
cup.best_damage(later.active, later.foe_active)
```

### Simulator

The simulator makes one guess about the hidden data. The guess can be incorrect. Call `cup.sandbox()` again to get a different guess. The limit is 64 for each decision.

```python
box = cup.sandbox()
foe_action = box.foe_state.legal_actions[0]
after = box.step(g.legal_actions[0], foe_action, seed=1)
```

`after` is a view of the next state. It is `None` if one of the actions is not legal.

To compare two actions, use the same `seed` for the two. Set `extra_turns` to a maximum of 5 to continue the simulation. Heuristic Hank then plays the two sides.

If only one side has a decision, use `None` as the action of the other side. For example, this occurs after a Pokémon faints.

### Look many turns ahead

`box.after()` plays one decision, as `box.step()` does. But it returns a new simulator, and you can continue from there. Thus your bot can search a tree of possible games.

```python
def first(state):
    return state.legal_actions[0] if state.legal_actions else None

box = cup.sandbox()
for turn in range(3):
    if box.state.phase == "over":
        break
    box = box.after(first(box.state), first(box.foe_state), seed=turn)
```

| Field | Meaning |
|---|---|
| `box.state` | Your view, with your `legal_actions` |
| `box.foe_state` | The view of the opposing side, with its `legal_actions` |

- When the battle is over, `phase` is `"over"`. Then `winner` is `"me"`, `"foe"` or `"tie"`, for the side of that view.
- `after` returns `None` if one of the actions is not legal.
- You can use one simulator many times. `after` does not change it.
- The limit is 2000 calls of `after` for each decision.

### Your own guess

Your bot can replace the guess of the simulator. Give a dictionary with one or more opposing species:

```python
box = cup.sandbox({
    "Lapras": {"brought": True, "item": "Leftovers", "moves": ["surf", "icebeam"],
               "nature": "Modest", "evs": {"hp": 252, "spa": 252}},
    "Raichu": {"brought": False},
})
```

| Key | Value |
|---|---|
| `moves` | A maximum of four moves, such as `"surf"` or `"hiddenpowergrass"` |
| `item`, `ability`, `nature` | A name. `""` is no item |
| `evs` | EVs. A stat that you do not give has 0 |
| `ivs` | IVs. A stat that you do not give has 31 |
| `brought` | `True`: the Pokémon is a pick. `False`: it is not a pick |

The simulator guesses each key that you do not give. The data that the battle shows is always more important than your guess. The simulator does not tell you if your guess is correct.

If the guess is not possible, `cup.sandbox()` raises a `ValueError` with the cause.

### Mixed choices

The two bots choose at the same time. If your bot always makes the same choice, the other bot can expect it. Thus the best answer is frequently a mix, such as "attack 70%, switch 30%".

This example finds a mix. It makes a table with one row for each of your actions, and one column for each opposing action. The simulator gives a score for each cell. Then `solve` finds how frequently to play each row.

```python
import random
import pokemoncup as cup

def solve(table, rounds=1000):
    """Returns the chance to play each row. A high score is good for your bot."""
    row_totals = [0.0] * len(table)
    column_totals = [0.0] * len(table[0])
    counts = [0] * len(table)
    row = 0
    for _ in range(rounds):
        counts[row] += 1
        column_totals = [t + score for t, score in zip(column_totals, table[row])]
        column = column_totals.index(min(column_totals))
        row_totals = [t + line[column] for t, line in zip(row_totals, table)]
        row = row_totals.index(max(row_totals))
    return [count / rounds for count in counts]

def score(state):
    """The HP that the other side lost, minus the HP that your side lost."""
    lost = lambda team: sum(100 - mon.hp_pct for mon in team)
    return lost(state.foe_team) - lost(state.team) if state else -1000

class MixBot:
    def move(self, g):
        box = cup.sandbox()
        foe_actions = box.foe_state.legal_actions or [None]

        def cell(mine, foe):
            return sum(score(box.step(mine, foe, seed=seed, extra_turns=1)) for seed in (1, 2)) / 2

        table = [[cell(mine, foe) for foe in foe_actions] for mine in g.legal_actions]
        # The other bot is not perfect: half of the time, it plays at random.
        table = [[(value + sum(line) / len(line)) / 2 for value in line] for line in table]
        return random.choices(g.legal_actions, solve(table))[0]
```

`solve` makes the two sides play against each other many times. In each round, each side uses its best answer to all the earlier rounds of the other side. The result is near the best mix, but it is not exact.

One simulation is not reliable, because luck changes the result. `solve` plans for the worst column, so one incorrect cell can hide a good action. Thus the example uses two seeds for each cell, and an opposing bot that is not perfect.

This bot shows the method, but it is not a strong bot. It has no `pick`, thus it always brings the first four Pokémon. Copy `pick` from [`bots/StarterStan.py`](../bots/StarterStan.py), then change `score`. You can also use more seeds, or more than one `cup.sandbox()`. The actions of the opposing bot are different in each guess. Thus make a different table for each guess, and calculate the average of the mixes. Make sure that your bot does not use all of its clock.

## Trained models

Your bot can use `numpy`. You can train a model on your computer with other packages, such as PyTorch. Then put only the weights in the bot file:

```python
import base64
import zlib
import numpy as np

# On your computer, this makes the text for the bot file:
weights = np.arange(6, dtype=np.float16)
text = base64.b85encode(zlib.compress(weights.tobytes())).decode()

# In the bot file:
loaded = np.frombuffer(zlib.decompress(base64.b85decode(text)), dtype=np.float16).reshape(2, 3)
```

A file of 512 KB has space for approximately 200,000 weights of this type.

`cup.py` downloads `numpy` if your bot uses it. If you use the npm commands without a container, install `numpy` for your Python.

## Notes

Your bot can keep notes from turn to turn. Put the data on `self`:

```python
class MyBot:
    def __init__(self):
        self.plan = None

    def pick(self, g):
        self.plan = "attack"
        return [0, 1, 2, 3]

    def move(self, g):
        return g.legal_actions[0]
```

If you need only the events of the game, use `g.history`. The notes do not stay for the next game.

## Example strategy

[`bots/SweeperSue.py`](../bots/SweeperSue.py) is a setup sweeper with about 55 lines of code. Its squad is [`squads/sweeper.txt`](../squads/sweeper.txt). It has four parts, and you can change each of them:

1. `pick` selects a sweeper and three other Pokémon. The sweeper does not lead.
2. `switch_value` brings the sweeper in when the opposing Pokémon cannot hurt it much.
3. `move_value` uses the setup move when it is safe, and attacks after that.
4. `switch_value` also keeps the sweeper in the battle after it uses a setup move.

## Speed

| Call | Time |
|---|---|
| `cup.damage()`, `cup.speed()` and equivalent calls | Less than 10 µs |
| `cup.sandbox()` | 2 ms |
| `box.step()`, `box.after()` | 2 ms |
| `box.step(extra_turns=3)` | 4 ms |

## Limits

- **Size.** One file, with a maximum size of 512 KB.
- **Clock.** 25 seconds for each game. When the clock is empty, the engine plays the first legal choice for the rest of the game.
- **Load limit.** A bot file has 5 seconds to load.
- **Errors.** If your bot has an error or gives an illegal answer, the engine plays the first legal choice for that decision.
- **Crashes.** The memory limit is 512 MB. If your bot uses more, its process stops, and the game starts again. The third crash loses the game.
- **Python modules.** You can import `math`, `random`, `itertools`, `functools`, `collections`, `heapq`, `bisect`, `statistics`, `operator`, `copy`, `hashlib`, `json`, `dataclasses`, `enum`, `typing`, `string`, `array`, `decimal` and `fractions`. You can also import `base64`, `zlib` and `struct`.
- **numpy.** You can also import `numpy`, `numpy.linalg`, `numpy.random` and `numpy.fft`. The functions that use files are not available. The other parts of `numpy`, such as `numpy.ma`, are not available.
- **Not available.** Files, the network, `time`, `id`, `eval`, `exec` and names such as `__class__`.
- **Same result each time.** The engine sets the seed for `random` and `numpy.random`. Your bot cannot read the clock. `g` does not show the clock time of either side. `Pokemon` and `BattleState` do not work in sets. Use `species` as the key. To limit a search, count the steps. 25 seconds is about 10,000 steps.

## House bots

The house bots are JavaScript files in `bots/`. Each one has a `decide(view, { rng, sandbox })` function. The function returns an index into `view.legal`.
