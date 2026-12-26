# How to write a bot

A bot is one Python file with one class.

```python
import pokemoncup as cup

class MyBot:
    def move(self, g):
        return g.legal_actions[0]
```

`g` is the view. It has all the data that your bot can see. The view is always from your side: `g.team` is your squad, and `g.foe_team` is the opposing squad.

The two formats from the Camel Up Cup also operate: `move(player, g)` and `move(self, player, g)`.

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

The first command downloads the battle simulator into this folder. This takes about one minute.

## Decisions

For each decision, return one item from `g.legal_actions`. Each item is a list of integers.

| Action | Meaning |
|---|---|
| `[0, i]` | Use move `i` from `g.active.moves` |
| `[1, i]` | Switch to `g.team[i]` |
| `[2, a, b, c, d]` | Pick four Pokémon from `g.team`. The first one is the lead |

You can write `cup.USE_MOVE`, `cup.SWITCH` and `cup.PICK_TEAM` for 0, 1 and 2.

The sequence of `g.team` can change between turns. Use `species` to find a Pokémon.

If there is only one legal choice, the engine does not call your bot.

## View

| Field | Meaning |
|---|---|
| `g.phase` | `"teampreview"`: pick four. `"move"`: a usual turn. `"switch"`: replace a Pokémon that fainted |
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
| `cup.speed(mon)` | The Speed after boosts, paralysis and weather |
| `cup.speed_range(mon)` | The lowest and the highest possible Speed |
| `cup.likely_moves(mon)` | The known moves and the probable moves, to a total of four |
| `cup.MOVES["surf"]`, `cup.SPECIES["Lapras"]` | Data about a move or a species |
| `cup.sandbox()` | A simulator |

You can use the tools on each Pokémon from the two sides. The stats of your Pokémon are exact. The stats of an opposing Pokémon are guesses from an average build of the species. Your bot never gets the real EVs, IVs or nature.

To find the real Speed of an opposing Pokémon, look at the sequence of the moves in `g.history`. Ignore moves with priority. The real Speed is always in `cup.speed_range(mon)`.

The tools use the weather of the state that the Pokémon comes from. Thus they also operate on simulated states.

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

    def move(self, g):
        if g.phase == "teampreview":
            self.plan = "attack"
        return g.legal_actions[0]
```

If you need only the events of the game, use `g.history`. The notes do not stay for the next game. If your bot ignores the time limit, the engine starts it again and the notes are lost.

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

The model sees only the text that you send. The time for an answer does not count against your time limit.

Your bot must accept `None`. A call gives `None` when no calls remain, when the answer is empty, and when model calls are off. Model calls are off when you use `cup.py`.

[The rules](../RULES.md) give the size limits.

## Speed

We measured these times on a small computer with four cores. The time limit is 5 seconds for each decision.

| Call | Time |
|---|---|
| `cup.damage()`, `cup.speed()` and equivalent calls | Less than 10 µs |
| `cup.sandbox()` | 2 ms |
| `box.step()` | 2 ms. This gives about 2,500 steps for each decision |
| `box.step(extra_turns=3)` | 4 ms |

## Limits

- **Size.** One file, with a maximum size of 512 KB.
- **Time.** 5 seconds for each decision.
- **Errors.** If your bot fails, is late or gives an illegal answer, the engine plays the first legal choice.
- **Python modules.** You can import `math`, `random`, `itertools`, `functools`, `collections`, `heapq`, `bisect`, `statistics`, `operator`, `copy`, `hashlib`, `dataclasses`, `enum`, `typing`, `string`, `array`, `decimal` and `fractions`.
- **Not available.** Files, the network, `time`, `eval`, `exec` and names such as `__class__`.
- **Same result each time.** The engine sets the seed for `random`. To limit a search, count the steps.

## House bots

The house bots are JavaScript files in `bots/`. Each one has a `decide(view, { rng, sandbox })` function. The function returns an index into `view.legal`.
