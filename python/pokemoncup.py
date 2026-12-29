"""
pokemoncup.py: the game module bots import, like camelup in the Camel Up Cup.

A bot is one file with one class:

    import pokemoncup as cup

    class MyBot:
        def pick(self, g):
            return [0, 1, 2, 3]

        def move(self, g):
            return g.legal_actions[0]

Actions are lists of ints:
    [0, i]           use move i of g.active.moves
    [1, i]           switch to g.team[i]
    [2, a, b, c, d]  pick four from g.team; the first one leads. pick() returns only the four indexes
"""

import json as _json
import os as _os

__all__ = [
    "RULES_VERSION",
    "USE_MOVE", "SWITCH", "PICK_TEAM", "STRUGGLE", "BattleState", "Pokemon", "MoveInfo", "MOVES", "SPECIES",
    "damage", "accuracy", "effectiveness", "speed", "outspeeds", "best_damage", "likely_moves", "sandbox",
]

RULES_VERSION = 3  # the same as in src/pool.js
USE_MOVE, SWITCH, PICK_TEAM, STRUGGLE = 0, 1, 2, 3


class MoveInfo:
    """name, type, category, power, accuracy (0 to 1), priority, pp and a short description."""

    def __init__(self, id, data):
        self.id = id
        self.name = data["name"]
        self.type = data["type"]
        self.category = data["category"]
        self.power = data["power"]
        self.accuracy = data["accuracy"]
        self.priority = data["priority"]
        self.pp = data["pp"]
        self.description = data["description"]
        self.fixed = data.get("fixed", False)  # fixed damage such as Seismic Toss (100) or Dragon Rage (40)
        self.fixed_damage = data.get("fixed_damage", 100 if self.fixed else 0)
        self.self_destruct = data.get("self_destruct", False)
        self.boosts = data.get("boosts", {})  # what a setup move does to its user, such as {"atk": 2}
        self.status = data.get("status")      # what a status move does to its target, such as "par" or "slp"
        self.heals = data.get("heals", False)

    def __eq__(self, other):
        return isinstance(other, MoveInfo) and self.id == other.id

    def __hash__(self):
        return hash(self.id)

    def __repr__(self):
        return f"MoveInfo({self.name})"


with open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "gamedata.json"), encoding="utf-8") as _f:
    _data = _json.load(_f)
# MOVES["thunderbolt"].power, SPECIES["Raichu"]["base_stats"]["spe"], SPECIES["Raichu"]["moves"]
MOVES = {k: MoveInfo(k, v) for k, v in _data["moves"].items()}
SPECIES = _data["species"]
_CHART = _data["type_chart"]  # [attacking type][defending type] -> multiplier
_SCOUT = _data["scout"]       # likely moves, for guessing what hasn't been revealed
_TYPE_ITEMS = _data["type_items"]
_PHYSICAL = {"Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel"}


class Pokemon:
    """One Pokemon. For the opponent, hp, max_hp, stats and pp are None, moves lists only what
    has been revealed, and item and ability are None until known (item is "" once lost)."""

    __hash__ = None

    def __init__(self, d, side, state):
        self._state = state  # for the weather
        self.species = d["species"]
        self.types = d["types"]
        self.is_active = d["active"]
        self.fainted = d["fainted"]
        self.hp_pct = d["hpPct"]
        self.hp = d.get("hp")
        self.max_hp = d.get("maxhp")
        self.stats = d.get("stats")
        self.status = d["status"]
        self.boosts = d["boosts"]
        self.item = d["item"]
        self.ability = d["ability"]
        self.moves = [m["id"] if isinstance(m, dict) else m for m in d["moves"]]
        self.pp = {m["id"]: m["pp"] for m in d["moves"]} if side == "mine" else None
        self.effects = d["effects"]
        self.just_switched_in = d["fresh"]
        self.protected_last_turn = d["protectedLast"]
        self.brought = d.get("brought", True)

    def __repr__(self):
        return f"Pokemon({self.species}, {self.hp_pct}%)"


class BattleState:
    """What one side can see. A fresh copy is built for every decision, so changing it is harmless."""

    __hash__ = None

    def __init__(self, d):
        self._id = d["id"]
        self.phase = d["phase"]
        self.turn = d["turn"]
        self.weather = d["weather"]
        self.my_spikes = d["spikes"]["mine"]
        self.foe_spikes = d["spikes"]["foe"]
        self.team = [Pokemon(p, "mine", self) for p in d["mine"]]
        self.foe_team = [Pokemon(p, "foe", self) for p in d["foe"]]
        self.active = next((p for p in self.team if p.is_active), None)
        self.foe_active = next((p for p in self.foe_team if p.is_active), None)
        self.legal_actions = d["actions"]
        self.fallback = self.legal_actions[0] if self.legal_actions else None  # what the engine plays if you fail
        self.foe_fallback = d.get("foe_fallback")  # the same for the opponent, or None if it is hidden
        self.history = d.get("history", [])  # empty in simulated states
        self.winner = d.get("winner")  # "me", "foe" or "tie" when a simulated battle is over, or None

    def __repr__(self):
        return f"BattleState(turn {self.turn}, {self.active} v {self.foe_active})"


class _Sandbox:
    """One guess at the hidden information, for look-ahead. See sandbox(). state is your view, and
    foe_state is the view of the other side. Both have legal_actions."""

    def __init__(self, box_id, state, foe_state):
        self._box = box_id
        self.state = state
        self.foe_state = foe_state

    def step(self, action, foe_action, seed=0, extra_turns=0):
        """Plays one choice per side and returns the BattleState that follows, or None if either
        choice was illegal. Use None for a side that has no legal_actions. Reuse a seed to compare
        options on the same dice. With extra_turns (up to 5), Heuristic Hank then plays on for both sides."""
        d = _call("step", box=self._box, action=_ints(action), foe=_ints(foe_action), seed=int(seed), extra=int(extra_turns))
        return BattleState(d) if d else None

    def after(self, action, foe_action, seed=0):
        """The same as step(), but returns a new simulator to continue from, or None. You can call
        after() on the result, to look many turns ahead. The limit is 2000 calls per decision."""
        d = _call("after", box=self._box, action=_ints(action), foe=_ints(foe_action), seed=int(seed))
        return _Sandbox(d["box"], BattleState(d["state"]), BattleState(d["foe"])) if d else None


def _ints(action):
    return None if action is None else [int(x) for x in action]  # numpy's integers are not JSON


_call = None     # set by worker.py: sends one request to the engine and returns its answer
_current = None  # set by worker.py: the state passed to pick() or move()


# The estimates below mirror src/calc.js and run here in Python, so they are fast to call in bulk.
# test/python.test.js checks that both give the same numbers.

def _move(move):
    if isinstance(move, MoveInfo):
        return move
    found = MOVES.get(move) or MOVES.get("".join(c for c in str(move).lower() if c.isalnum()))
    if found is None:
        raise ValueError(f"unknown move {move!r}")
    return found


def _stats(mon):
    if mon.stats:
        return mon.stats
    cached = _guessed_stats.get(mon.species)
    if cached is None:
        base = SPECIES[mon.species]["base_stats"]
        cached = {k: 2 * v + 57 for k, v in base.items()}
        cached["hp"] = 2 * base["hp"] + 162
        _guessed_stats[mon.species] = cached
    return cached


_guessed_stats = {}


def _boost(n):
    return (2 + n) / 2 if n >= 0 else 2 / (2 - n)


_IMMUNE = {"levitate": "Ground", "waterabsorb": "Water", "voltabsorb": "Electric", "flashfire": "Fire"}


def effectiveness(move_type, target):
    """Type multiplier against the target, allowing for a known ability."""
    if move_type not in _CHART:
        raise ValueError(f"unknown type {move_type!r}")
    if _IMMUNE.get(target.ability) == move_type:
        return 0
    row, result = _CHART[move_type], 1
    for t in target.types:
        result *= row[t]
    return result


def _low_kick_power(weight_kg):
    if weight_kg >= 200:
        return 120
    if weight_kg >= 100:
        return 100
    if weight_kg >= 50:
        return 80
    if weight_kg >= 25:
        return 60
    if weight_kg >= 10:
        return 40
    return 20


def _flail_power(attacker):
    if attacker.hp is not None and attacker.max_hp:
        ratio = max(attacker.hp * 48 // attacker.max_hp, 1)
    else:
        ratio = max(attacker.hp_pct * 48 // 100, 1)
    if ratio < 2:
        return 200
    if ratio < 5:
        return 150
    if ratio < 10:
        return 100
    if ratio < 17:
        return 80
    if ratio < 33:
        return 40
    return 20


def damage(attacker, target, move):
    """Average damage as a share of the target's full HP, ignoring accuracy and critical hits.
    The opponent's stats are estimates. You can change boosts, status or items first to ask "what if"."""
    m = _move(move)
    max_hp = target.max_hp or _stats(target)["hp"]
    if m.fixed_damage:
        return m.fixed_damage / max_hp if effectiveness(m.type, target) else 0
    power = m.power
    if m.id == "lowkick":
        power = _low_kick_power(SPECIES[target.species]["weight_kg"])
    elif m.id in ("flail", "reversal"):
        power = _flail_power(attacker)
    if not power:
        return 0
    eff = effectiveness(m.type, target)
    if not eff:
        return 0
    physical = m.type in _PHYSICAL
    a, d = ("atk", "def") if physical else ("spa", "spd")
    attack = _stats(attacker)[a] * _boost(attacker.boosts.get(a, 0))
    defense = _stats(target)[d] * _boost(target.boosts.get(d, 0))
    if m.self_destruct:
        defense /= 2
    if physical and attacker.ability in ("hugepower", "purepower"):
        attack *= 2
    if physical and attacker.item == "choiceband":
        attack *= 1.5
    if _TYPE_ITEMS.get(attacker.item) == m.type:
        attack *= 1.1
    if target.ability == "thickfat" and m.type in ("Fire", "Ice"):
        attack /= 2
    result = 42 * power * attack / defense / 50
    if physical and attacker.status == "brn":
        result /= 2
    weather = attacker._state.weather
    if weather == "raindance":
        result *= 1.5 if m.type == "Water" else 0.5 if m.type == "Fire" else 1
    elif weather == "sunnyday":
        result *= 1.5 if m.type == "Fire" else 0.5 if m.type == "Water" else 1
    return (result + 2) * eff * (1.5 if m.type in attacker.types else 1) * 0.925 / max_hp


def accuracy(move, g=None):
    """Chance to hit, from 0 to 1. Only Thunder depends on the weather; pass a simulated state to use its weather."""
    m = _move(move)
    return 1 if m.id == "thunder" and (g or _current).weather == "raindance" else m.accuracy


def _speed_factor(mon):
    weather = mon._state.weather
    fast = (mon.ability == "swiftswim" and weather == "raindance") or (mon.ability == "chlorophyll" and weather == "sunnyday")
    return _boost(mon.boosts.get("spe", 0)) * (0.25 if mon.status == "par" else 1) * (2 if fast else 1)


def speed(mon):
    """Speed after boosts, paralysis and weather. For your Pokemon, one exact number.
    For an opposing Pokemon, (lowest, highest): what is possible for any EVs, IVs and nature."""
    factor = _speed_factor(mon)
    if mon.stats:
        return mon.stats["spe"] * factor
    base = SPECIES[mon.species]["base_stats"]["spe"]
    return int((2 * base + 5) * 0.9) * factor, int((2 * base + 99) * 1.1) * factor


def outspeeds(mine, foe):
    """True if your Pokemon is certainly faster, False if it is certainly slower, None if you can't know.
    Moves with priority, such as Quick Attack, ignore Speed."""
    own, (low, high) = speed(mine), speed(foe)
    return True if own > high else False if own < low else None


def likely_moves(mon):
    """The moves a Pokemon has shown, filled up to four with likely ones."""
    if mon.pp is not None:
        return list(mon.moves)
    return (mon.moves + [m for m in _SCOUT[mon.species] if m not in mon.moves])[:4]


def best_damage(attacker, target):
    """The attacker's best damage() times accuracy(). Unseen opposing moves are guessed."""
    return max([damage(attacker, target, m) * accuracy(m, attacker._state) for m in likely_moves(attacker)], default=0)


def sandbox(guess=None):
    """Returns a simulator holding one guess at the opponent's hidden picks, moves, items and stats.
    It starts from the state passed to move(). Call it again for a different guess (up to 64).

    guess replaces parts of it: {"Lapras": {"moves": ["surf"], "item": "leftovers", "ability": "Water Absorb",
    "nature": "Modest", "evs": {"hp": 252, "spa": 252}, "ivs": {"atk": 0}, "brought": True}}. The simulator
    guesses what you leave out. What the battle has shown always wins."""
    d = _call("sandbox", guess=guess) if guess else _call("sandbox")
    return _Sandbox(d["box"], _current, BattleState(d["foe"]))
