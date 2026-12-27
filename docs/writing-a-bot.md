# How to write a bot

A bot is one Python file with one class.

```python
import pokemoncup as cup

class MyBot:
    def pick(self, g):
        return [0, 1, 2, 3]

    def move(self, g):
        return g.legal_actions[0]
```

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

## Model calls

| Call | Calls in each game | Result |
|---|---|---|
| `cup.ask_large(prompt, system="", company="anthropic")` | 1 | Text, or `None` |
| `cup.ask_small(prompt, system="", company="anthropic")` | 3 | Text, or `None` |
| `cup.ask_jev(prompt, options)` | 5 | `(index, confidence)`, or `None` |
| `cup.calls_left()` | No limit | All the calls that remain: `{"large": 1, "small": 3, "jev": 5}` |
| `cup.calls_left("large")` | No limit | The number of large calls that remain |

```python
options = [str(a) for a in g.legal_actions]
answer = cup.ask_jev(f"Turn {g.turn}. Me: {g.active}. Foe: {g.foe_active}.", options)
if answer:
    return g.legal_actions[answer[0]]
```

You can select a different company for each call:

| `company` | Large | Small |
|---|---|---|
| `"anthropic"` | Claude Sonnet | Claude Haiku |
| `"openai"` | GPT Sol | GPT Luna |
| `"google"` | Gemini Helium | Gemini Flash-Lite |

```python
plan = cup.ask_large("My team is ... What is the best plan?", company="google")
```

The model sees only the text that you send. The time for an answer does not use your clock.

Your bot must accept `None`. A call gives `None` when no calls remain, when the answer is empty, and when model calls are off. Model calls are off when you use `cup.py`.

To test prompts and size limits without a key, add `--mock-models` to `python3 cup.py check`, `play` or `watch` (or `npm run`).

[The rules](../RULES.md) give the size limits.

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
| `box.step()` | 2 ms |
| `box.step(extra_turns=3)` | 4 ms |

## Limits

- **Size.** One file, with a maximum size of 512 KB.
- **Clock.** 25 seconds for each game. The time for a model answer does not count. When the clock is empty, the engine plays the first legal choice for the rest of the game.
- **Load limit.** A bot file has 5 seconds to load.
- **Errors.** If your bot has an error or gives an illegal answer, the engine plays the first legal choice for that decision.
- **Crashes.** The memory limit is 512 MB. If your bot uses more, its process stops, and the game starts again. The third crash loses the game.
- **Python modules.** You can import `math`, `random`, `itertools`, `functools`, `collections`, `heapq`, `bisect`, `statistics`, `operator`, `copy`, `hashlib`, `dataclasses`, `enum`, `typing`, `string`, `array`, `decimal` and `fractions`.
- **Not available.** Files, the network, `time`, `id`, `eval`, `exec` and names such as `__class__`.
- **Same result each time.** The engine sets the seed for `random`. Your bot cannot read the clock. `g` does not show the clock time of either side. `Pokemon` and `BattleState` do not work in sets. Use `species` as the key. To limit a search, count the steps. 25 seconds is about 10,000 steps.

## House bots

The house bots are JavaScript files in `bots/`. Each one has a `decide(view, { rng, sandbox })` function. The function returns an index into `view.legal`.
