"""Unit tests for python/pokemoncup.py and python/sandbox.py (mutation-tested)."""

import random
import sys
import pytest

from python import pokemoncup as cup
from python import sandbox


def _mon(
    species="Raichu",
    *,
    types=None,
    active=True,
    fainted=False,
    hp_pct=100,
    hp=262,
    maxhp=262,
    stats=None,
    status=None,
    boosts=None,
    item="",
    ability="static",
    moves=None,
    effects=None,
    fresh=False,
    protected_last=False,
    side="mine",
    brought=True,
):
    d = {
        "species": species,
        "types": types or cup.SPECIES[species]["types"],
        "active": active,
        "fainted": fainted,
        "hpPct": hp_pct,
        "status": status,
        "boosts": boosts or {},
        "item": item,
        "ability": ability,
        "moves": (
            [{"id": m, "pp": 16} for m in (moves or ["thunderbolt"])]
            if side == "mine"
            else list(moves or [])
        ),
        "effects": list(effects or []),
        "fresh": fresh,
        "protectedLast": protected_last,
        "brought": brought,
    }
    if side == "mine":
        d["hp"] = hp
        d["maxhp"] = maxhp
        d["stats"] = stats or {"hp": maxhp, "atk": 216, "def": 146, "spa": 279, "spd": 196, "spe": 328}
    return d


def _state_dict(mine=None, foe=None, weather=None, phase="move", turn=1, actions=None, spikes=None, foe_fallback=None, history=None):
    return {
        "id": 7,
        "phase": phase,
        "turn": turn,
        "weather": weather,
        "spikes": spikes or {"mine": 1, "foe": 2},
        "mine": mine if mine is not None else [_mon()],
        "foe": foe if foe is not None else [_mon("Lapras", side="foe", ability="waterabsorb", moves=["surf"])],
        "actions": [[0, 0]] if actions is None else actions,
        "foe_fallback": foe_fallback,
        "history": history if history is not None else [{"turn": 1, "event": "switch"}],
    }


def _state(**kwargs):
    return cup.BattleState(_state_dict(**kwargs))


# ── pokemoncup.py data classes & wrappers ──


def test_move_info_fields_defaults_and_repr():
    full = cup.MoveInfo(
        "explosion",
        {
            "name": "Explosion",
            "type": "Normal",
            "category": "Physical",
            "power": 250,
            "accuracy": 1.0,
            "priority": 0,
            "pp": 5,
            "description": "User faints.",
            "fixed": True,
            "fixed_damage": 40,
            "self_destruct": True,
            "boosts": {"atk": 2},
            "status": "par",
            "heals": True,
        },
    )
    assert full.id == "explosion"
    assert full.name == "Explosion"
    assert full.type == "Normal"
    assert full.category == "Physical"
    assert full.power == 250
    assert full.accuracy == 1.0
    assert full.priority == 0
    assert full.pp == 5
    assert full.description == "User faints."
    assert full.fixed is True
    assert full.fixed_damage == 40
    assert full.self_destruct is True
    assert full.boosts == {"atk": 2}
    assert full.status == "par"
    assert full.heals is True
    assert repr(full) == "MoveInfo(Explosion)"

    minimal = cup.MoveInfo(
        "tackle",
        {
            "name": "Tackle",
            "type": "Normal",
            "category": "Physical",
            "power": 35,
            "accuracy": 0.95,
            "priority": 0,
            "pp": 35,
            "description": "Basic hit.",
        },
    )
    assert minimal.fixed is False
    assert minimal.fixed_damage == 0
    assert minimal.self_destruct is False
    assert minimal.boosts == {}
    assert minimal.status is None
    assert minimal.heals is False

    fixed_default = cup.MoveInfo(
        "seismictoss",
        {
            "name": "Seismic Toss",
            "type": "Fighting",
            "category": "Physical",
            "power": 0,
            "accuracy": 1.0,
            "priority": 0,
            "pp": 20,
            "description": "Level damage.",
            "fixed": True,
        },
    )
    assert fixed_default.fixed is True
    assert fixed_default.fixed_damage == 100


def test_pokemon_and_battle_state_fields():
    mine_mon = _mon(
        "Raichu",
        effects=["substitute"],
        fresh=True,
        protected_last=True,
        moves=["thunderbolt", "toxic"],
        boosts={"spa": 1},
        status="par",
        item="magnet",
    )
    foe_mon = _mon("Lapras", side="foe", hp_pct=75, brought=None, moves=["surf"], ability="waterabsorb", item="leftovers")
    g = _state(
        mine=[mine_mon, _mon("Pinsir", active=False, fainted=True, hp=0, hp_pct=0)],
        foe=[foe_mon],
        weather="raindance",
        phase="move",
        turn=4,
        actions=[[0, 0], [0, 1]],
        spikes={"mine": 2, "foe": 3},
        foe_fallback=[0, 0],
        history=[{"turn": 4, "event": "move"}],
    )
    assert g._id == 7
    assert g.phase == "move"
    assert g.turn == 4
    assert g.weather == "raindance"
    assert g.my_spikes == 2
    assert g.foe_spikes == 3
    assert g.active is g.team[0]
    assert g.foe_active is g.foe_team[0]
    assert g.legal_actions == [[0, 0], [0, 1]]
    assert g.fallback == [0, 0]
    assert g.foe_fallback == [0, 0]
    assert g.history == [{"turn": 4, "event": "move"}]
    assert repr(g) == "BattleState(turn 4, Pokemon(Raichu, 100%) v Pokemon(Lapras, 75%))"

    assert g.active.species == "Raichu"
    assert g.active.types == ["Electric"]
    assert g.active.is_active is True
    assert g.active.fainted is False
    assert g.active.hp_pct == 100
    assert g.active.hp == 262
    assert g.active.max_hp == 262
    assert g.active.stats["spe"] == 328
    assert g.active.status == "par"
    assert g.active.boosts == {"spa": 1}
    assert g.active.item == "magnet"
    assert g.active.ability == "static"
    assert g.active.moves == ["thunderbolt", "toxic"]
    assert g.active.pp == {"thunderbolt": 16, "toxic": 16}
    assert g.active.effects == ["substitute"]
    assert g.active.just_switched_in is True
    assert g.active.protected_last_turn is True
    assert g.active.brought is True
    assert repr(g.active) == "Pokemon(Raichu, 100%)"

    assert g.foe_active.hp is None
    assert g.foe_active.max_hp is None
    assert g.foe_active.stats is None
    assert g.foe_active.pp is None
    assert g.foe_active.moves == ["surf"]
    assert g.foe_active.brought is None

    empty = _state(mine=[_mon(active=False)], foe=[_mon("Lapras", side="foe", active=False)], actions=[], history=[])
    assert empty.active is None
    assert empty.foe_active is None
    assert empty.fallback is None
    assert empty.history == []

    # Default brought=True when key omitted
    raw_mon = _mon("Lapras", side="foe")
    del raw_mon["brought"]
    assert cup.Pokemon(raw_mon, "foe", g).brought is True


def test_stats_boost_and_move_helpers():
    cup._guessed_stats.clear()
    foe = _state(foe=[_mon("Lapras", side="foe")]).foe_active
    base = cup.SPECIES["Lapras"]["base_stats"]
    expected = {k: 2 * v + 57 for k, v in base.items()}
    expected["hp"] = 2 * base["hp"] + 162
    assert cup._stats(foe) == expected
    assert cup._stats(foe) is cup._guessed_stats["Lapras"]  # cached

    own = _state().active
    assert cup._stats(own) is own.stats

    assert cup._boost(0) == 1.0
    assert cup._boost(1) == 1.5
    assert cup._boost(2) == 2.0
    assert cup._boost(6) == 4.0
    assert cup._boost(-1) == pytest.approx(2 / 3)
    assert cup._boost(-2) == 0.5
    assert cup._boost(-6) == 0.25

    assert cup._move("Thunderbolt").id == "thunderbolt"
    assert cup._move("Hidden Power Grass").id == "hiddenpowergrass"
    assert cup._move("Double-Edge").id == "doubleedge"
    assert cup._move(cup.MOVES["surf"]).id == "surf"
    with pytest.raises(ValueError):
        cup._move("notamove")


def test_effectiveness_type_chart_and_ability_immunities():
    g = _state()
    foe = g.foe_active
    assert cup.effectiveness("Electric", foe) == 2
    assert cup.effectiveness("Water", foe) == 0
    assert cup.effectiveness("Ice", foe) == 0.25

    haunter = _state(foe=[_mon("Haunter", side="foe", ability="levitate")]).foe_active
    assert cup.effectiveness("Ground", haunter) == 0
    assert cup.effectiveness("Normal", haunter) == 0

    lanturn = _state(foe=[_mon("Lanturn", side="foe", ability="voltabsorb")]).foe_active
    assert cup.effectiveness("Electric", lanturn) == 0

    arcanine = _state(foe=[_mon("Arcanine", side="foe", ability="flashfire")]).foe_active
    assert cup.effectiveness("Fire", arcanine) == 0

    with pytest.raises(ValueError):
        cup.effectiveness("Fairy", foe)


def test_damage_exact_formula_and_every_modifier():
    stats_a = {"hp": 321, "atk": 300, "def": 180, "spa": 240, "spd": 190, "spe": 289}
    stats_d = {"hp": 400, "atk": 180, "def": 200, "spa": 180, "spd": 250, "spe": 150}
    g = _state(
        mine=[_mon("Arcanine", item="", ability="intimidate", stats=stats_a, maxhp=321, hp=321)],
        foe=[_mon("Hypno", side="mine", item="", ability="insomnia", stats=stats_d, maxhp=400, hp=400)],
    )
    atk, target = g.active, g.foe_active

    def exact(power, attack, defense, eff=1.0, stab=1.0, burn=1.0, weather=1.0, max_hp=400):
        base = 42 * power * attack / defense / 50 * burn * weather
        return (base + 2) * eff * stab * 0.925 / max_hp

    # Status, 0-power, and immune moves
    assert cup.damage(atk, target, "toxic") == 0
    assert cup.damage(atk, target, "hiddenpower") == 0
    haunter = _state(foe=[_mon("Haunter", side="foe", ability="levitate")]).foe_active
    assert cup.damage(atk, haunter, "return") == 0
    assert cup.damage(atk, haunter, "seismictoss") == 0
    assert cup.damage(atk, haunter, "sonicboom") == 0

    # Fixed damage uses target.max_hp when present, _stats(target)["hp"] when None
    assert cup.damage(atk, target, "seismictoss") == pytest.approx(100 / 400)
    assert cup.damage(atk, target, "dragonrage") == pytest.approx(40 / 400)
    assert cup.damage(atk, target, "sonicboom") == pytest.approx(20 / 400)
    foe_hypno = _state(foe=[_mon("Hypno", side="foe", ability="insomnia")]).foe_active
    assert cup.damage(atk, foe_hypno, "seismictoss") == pytest.approx(100 / cup._stats(foe_hypno)["hp"])

    # Exact physical vs special + STAB
    assert cup.damage(atk, target, "return") == pytest.approx(exact(102, 300, 200))
    assert cup.damage(atk, target, "flamethrower") == pytest.approx(exact(95, 240, 250, stab=1.5))

    # Self-destruct halves target defense
    assert cup.damage(atk, target, "explosion") == pytest.approx(exact(250, 300, 100))

    # Huge Power / Pure Power double physical only (not special)
    for ab in ("hugepower", "purepower"):
        atk.ability = ab
        assert cup.damage(atk, target, "return") == pytest.approx(exact(102, 600, 200))
        assert cup.damage(atk, target, "flamethrower") == pytest.approx(exact(95, 240, 250, stab=1.5))
    atk.ability = "intimidate"

    # Choice Band boosts physical only (not special)
    atk.item = "choiceband"
    assert cup.damage(atk, target, "return") == pytest.approx(exact(102, 450, 200))
    assert cup.damage(atk, target, "flamethrower") == pytest.approx(exact(95, 240, 250, stab=1.5))

    # Type item boosts matching type only
    atk.item = "charcoal"
    assert cup.damage(atk, target, "flamethrower") == pytest.approx(exact(95, 240 * 1.1, 250, stab=1.5))
    assert cup.damage(atk, target, "return") == pytest.approx(exact(102, 300, 200))
    atk.item = ""

    # Burn halves physical only (not special)
    atk.status = "brn"
    assert cup.damage(atk, target, "return") == pytest.approx(exact(102, 300, 200, burn=0.5))
    assert cup.damage(atk, target, "flamethrower") == pytest.approx(exact(95, 240, 250, stab=1.5))
    atk.status = None

    # Thick Fat halves Fire and Ice only (not Water)
    target.ability = "thickfat"
    assert cup.damage(atk, target, "flamethrower") == pytest.approx(exact(95, 120, 250, stab=1.5))
    assert cup.damage(atk, target, "icebeam") == pytest.approx(exact(95, 120, 250))
    assert cup.damage(atk, target, "surf") == pytest.approx(exact(95, 240, 250))
    target.ability = "insomnia"

    # Attack and defense boosts (both physical and special)
    atk.boosts = {"atk": 2, "spa": -1}
    target.boosts = {"def": 1, "spd": -2}
    assert cup.damage(atk, target, "return") == pytest.approx(exact(102, 600, 300))
    assert cup.damage(atk, target, "flamethrower") == pytest.approx(exact(95, 240 * (2 / 3), 125, stab=1.5))
    atk.boosts, target.boosts = {}, {}

    # Weather: Rain boosts Water (1.5x), weakens Fire (0.5x), leaves Electric (1x); Sun is opposite
    rain = _state(mine=[_mon("Arcanine", stats=stats_a)], foe=[_mon("Hypno", side="mine", stats=stats_d, maxhp=400)], weather="raindance")
    assert cup.damage(rain.active, rain.foe_active, "surf") == pytest.approx(exact(95, 240, 250, weather=1.5))
    assert cup.damage(rain.active, rain.foe_active, "flamethrower") == pytest.approx(exact(95, 240, 250, stab=1.5, weather=0.5))
    assert cup.damage(rain.active, rain.foe_active, "thunderbolt") == pytest.approx(exact(95, 240, 250, weather=1.0))

    sun = _state(mine=[_mon("Arcanine", stats=stats_a)], foe=[_mon("Hypno", side="mine", stats=stats_d, maxhp=400)], weather="sunnyday")
    assert cup.damage(sun.active, sun.foe_active, "flamethrower") == pytest.approx(exact(95, 240, 250, stab=1.5, weather=1.5))
    assert cup.damage(sun.active, sun.foe_active, "surf") == pytest.approx(exact(95, 240, 250, weather=0.5))
    assert cup.damage(sun.active, sun.foe_active, "thunderbolt") == pytest.approx(exact(95, 240, 250, weather=1.0))

    # Low Kick, Reversal & Flail through damage()
    aggron = _state(foe=[_mon("Aggron", side="mine", stats=stats_d, maxhp=400)]).foe_active
    assert cup.damage(atk, aggron, "lowkick") == pytest.approx(exact(120, 300, 200, eff=4.0))
    atk.hp = 1
    assert cup.damage(atk, aggron, "reversal") == pytest.approx(exact(200, 300, 200, eff=4.0))
    assert cup.damage(atk, target, "flail") == pytest.approx(exact(200, 300, 200))


def test_low_kick_and_flail_thresholds():
    assert cup._low_kick_power(9.9) == 20
    assert cup._low_kick_power(10) == 40
    assert cup._low_kick_power(24.9) == 40
    assert cup._low_kick_power(25) == 60
    assert cup._low_kick_power(49.9) == 60
    assert cup._low_kick_power(50) == 80
    assert cup._low_kick_power(99.9) == 80
    assert cup._low_kick_power(100) == 100
    assert cup._low_kick_power(199.9) == 100
    assert cup._low_kick_power(200) == 120

    def _hp(hp, max_hp=48):
        return _state(mine=[_mon(hp=hp, maxhp=max_hp)]).active

    assert cup._flail_power(_hp(0)) == 200
    assert cup._flail_power(_hp(1)) == 200
    assert cup._flail_power(_hp(2)) == 150
    assert cup._flail_power(_hp(4)) == 150
    assert cup._flail_power(_hp(5)) == 100
    assert cup._flail_power(_hp(9)) == 100
    assert cup._flail_power(_hp(10)) == 80
    assert cup._flail_power(_hp(16)) == 80
    assert cup._flail_power(_hp(17)) == 40
    assert cup._flail_power(_hp(32)) == 40
    assert cup._flail_power(_hp(33)) == 20
    assert cup._flail_power(_hp(48)) == 20
    # Distinguishes multiplier 48 from 47 and 49
    assert cup._flail_power(_hp(1, 24)) == 150  # 48 // 24 == 2
    assert cup._flail_power(_hp(2, 49)) == 200  # 96 // 49 == 1

    foe_zero = _state(foe=[_mon("Primeape", side="foe", hp_pct=0)]).foe_active
    foe_low = _state(foe=[_mon("Primeape", side="foe", hp_pct=1)]).foe_active
    foe_mid = _state(foe=[_mon("Primeape", side="foe", hp_pct=50)]).foe_active
    foe_full = _state(foe=[_mon("Primeape", side="foe", hp_pct=100)]).foe_active
    assert cup._flail_power(foe_zero) == 200
    assert cup._flail_power(foe_low) == 200
    assert cup._flail_power(foe_mid) == 40
    assert cup._flail_power(foe_full) == 20


def test_speed_outspeeds_accuracy_likely_and_best_damage(monkeypatch):
    g = _state(
        mine=[_mon("Raichu", stats={"hp": 262, "atk": 194, "def": 146, "spa": 279, "spd": 196, "spe": 328}, moves=["thunderbolt", "fireblast"])],
        foe=[_mon("Lapras", side="foe", ability="waterabsorb", moves=["surf"])],
        weather="raindance",
    )
    monkeypatch.setattr(cup, "_current", g)
    assert cup.accuracy("thunder") == 1
    assert cup.accuracy("thunder", g) == 1
    assert cup.accuracy("fireblast", g) == 0.85
    dry = _state(weather=None)
    assert cup.accuracy("thunder", dry) == 0.7

    assert cup.speed(g.active) == 328
    base_spe = cup.SPECIES["Lapras"]["base_stats"]["spe"]
    expected_low = int((2 * base_spe + 5) * 0.9)
    expected_high = int((2 * base_spe + 99) * 1.1)
    assert cup.speed(g.foe_active) == (expected_low, expected_high)
    # Opposing speed with non-unit factor (paralysis -> 0.25x, not / 0.25)
    g.foe_active.status = "par"
    assert cup.speed(g.foe_active) == (expected_low * 0.25, expected_high * 0.25)
    g.foe_active.status = None
    assert cup.outspeeds(g.active, g.foe_active) is True

    # Exact boundaries for outspeeds()
    at_high = _state(mine=[_mon("Hypno", stats={"hp": 300, "atk": 180, "def": 180, "spa": 180, "spd": 250, "spe": expected_high})], foe=[_mon("Lapras", side="foe")])
    assert cup.outspeeds(at_high.active, at_high.foe_active) is None
    at_low = _state(mine=[_mon("Hypno", stats={"hp": 300, "atk": 180, "def": 180, "spa": 180, "spd": 250, "spe": expected_low})], foe=[_mon("Lapras", side="foe")])
    assert cup.outspeeds(at_low.active, at_low.foe_active) is None
    below_low = _state(mine=[_mon("Hypno", stats={"hp": 300, "atk": 180, "def": 180, "spa": 180, "spd": 250, "spe": expected_low - 1})], foe=[_mon("Lapras", side="foe")])
    assert cup.outspeeds(below_low.active, below_low.foe_active) is False

    # Boosts, paralysis, Swift Swim (only in rain), Chlorophyll (only in sun)
    g.active.boosts = {"spe": 2}
    assert cup.speed(g.active) == 656
    g.active.boosts = {}
    g.active.status = "par"
    assert cup.speed(g.active) == 328 * 0.25
    assert cup.outspeeds(g.active, g.foe_active) is False
    g.active.status = None
    g.active.ability = "swiftswim"
    assert cup.speed(g.active) == 656
    dry_ss = _state(mine=[_mon("Raichu", ability="swiftswim", stats={"hp": 262, "atk": 194, "def": 146, "spa": 279, "spd": 196, "spe": 200})], weather=None)
    assert cup.speed(dry_ss.active) == 200
    sun = _state(mine=[_mon("Victreebel", ability="chlorophyll", stats={"hp": 300, "atk": 200, "def": 160, "spa": 200, "spd": 160, "spe": 200})], weather="sunnyday")
    assert cup.speed(sun.active) == 400
    dry_ch = _state(mine=[_mon("Victreebel", ability="chlorophyll", stats={"hp": 300, "atk": 200, "def": 160, "spa": 200, "spd": 160, "spe": 200})], weather="raindance")
    assert cup.speed(dry_ch.active) == 200

    # likely_moves caps at 4 even when known move is outside scout, and best_damage multiplies by state accuracy
    assert cup.likely_moves(g.active) == ["thunderbolt", "fireblast"]
    foe_non_scout = _state(foe=[_mon("Lapras", side="foe", moves=["protect"])]).foe_active
    foe_moves = cup.likely_moves(foe_non_scout)
    assert foe_moves[0] == "protect" and len(foe_moves) == 4 and len(set(foe_moves)) == 4
    fb_only = _state(
        mine=[_mon("Arcanine", moves=["fireblast"])],
        foe=[_mon("Hypno", side="foe")],
        weather=None,
    )
    assert cup.best_damage(fb_only.active, fb_only.foe_active) == pytest.approx(
        cup.damage(fb_only.active, fb_only.foe_active, "fireblast") * 0.85
    )
    # best_damage uses attacker._state weather, not _current
    monkeypatch.setattr(cup, "_current", dry)
    rain_thunder = _state(mine=[_mon("Raichu", moves=["thunder"])], foe=[_mon("Hypno", side="foe")], weather="raindance")
    assert cup.best_damage(rain_thunder.active, rain_thunder.foe_active) == pytest.approx(
        cup.damage(rain_thunder.active, rain_thunder.foe_active, "thunder")
    )
    no_moves = _state(mine=[_mon(moves=[])])
    no_moves.active.moves = []
    assert cup.best_damage(no_moves.active, no_moves.foe_active) == 0


def test_model_and_sandbox_rpc_wrappers(monkeypatch):
    calls = []

    def fake_ask(size, **kwargs):
        calls.append(("model", size, kwargs))
        if size == "jev":
            return {"index": 2, "confidence": 0.85} if kwargs["options"] else None
        return f"{size}:{kwargs['company']}:{kwargs['prompt']}"

    def fake_call(op, **kwargs):
        calls.append(("call", op, kwargs))
        if op == "calls_left":
            return 1 if kwargs["kind"] == "large" else {"large": 1, "small": 3, "jev": 5}
        if op == "sandbox":
            return {"box": 3, "foe": _state_dict()}
        if op == "step":
            return _state_dict(turn=2) if kwargs["seed"] >= 0 else None
        raise AssertionError(op)

    monkeypatch.setattr(cup, "_ask_model", fake_ask)
    monkeypatch.setattr(cup, "_call", fake_call)

    assert cup.ask_large("hi") == "large:anthropic:hi"
    assert cup.ask_large("hi", system="sys", company="google") == "large:google:hi"
    assert calls[-1] == ("model", "large", {"prompt": "hi", "system": "sys", "company": "google"})

    assert cup.ask_small("sm") == "small:anthropic:sm"
    assert cup.ask_small("sm", system="s2", company="openai") == "small:openai:sm"
    assert calls[-1] == ("model", "small", {"prompt": "sm", "system": "s2", "company": "openai"})

    assert cup.ask_jev("pick", ("a", "b", "c")) == (2, 0.85)
    assert calls[-1] == ("model", "jev", {"prompt": "pick", "options": ["a", "b", "c"]})
    assert cup.ask_jev("pick", []) is None

    assert cup.calls_left() == {"large": 1, "small": 3, "jev": 5}
    assert cup.calls_left("large") == 1

    box = cup.sandbox()
    assert box._box == 3
    assert isinstance(box.foe_state, cup.BattleState)
    nxt = box.step((0, 0), (0, 1), seed=9, extra_turns=2)
    assert isinstance(nxt, cup.BattleState) and nxt.turn == 2
    assert calls[-1] == ("call", "step", {"box": 3, "action": [0, 0], "foe": [0, 1], "seed": 9, "extra": 2})
    assert box.step([0, 0], [0, 0], seed=-1) is None


# ── sandbox.py ──


def test_validate_bot_source_allows_clean_bot_and_rejects_escapes():
    good = (
        "from __future__ import annotations\n"
        "import math\n"
        "import collections.abc\n"
        "from collections.abc import Iterable\n"
        "class First:\n"
        "    def move(self, g):\n"
        "        return [0, 0]\n"
        "class MyBot:\n"
        "    def __init__(self):\n"
        "        self.__cache = {}\n"
        "    def move(self, g):\n"
        "        return [0, 0]\n"
    )
    assert sandbox.validate_bot_source(good) == "MyBot"
    assert sandbox.validate_bot_source(good, expected_class="First") == "First"
    assert sandbox.validate_bot_source(good, expected_class="Missing") == "MyBot"

    # Exact MAX_BOT_FILE_BYTES boundary passes; +1 byte fails
    base = "class B:\n    def move(self, g): return [0, 0]\n#"
    exact_limit = base + "a" * (sandbox.MAX_BOT_FILE_BYTES - len(base))
    assert len(exact_limit.encode("utf-8")) == sandbox.MAX_BOT_FILE_BYTES
    assert sandbox.validate_bot_source(exact_limit) == "B"
    with pytest.raises(sandbox.BotValidationError):
        sandbox.validate_bot_source(exact_limit + "a")

    bad_cases = [
        "class Bad(:\n    pass",
        "import os\nclass B:\n    def move(self, g): return [0, 0]",
        "import math.sub\nclass B:\n    def move(self, g): return [0, 0]",
        "from os import path\nclass B:\n    def move(self, g): return [0, 0]",
        "from . import foo\nclass B:\n    def move(self, g): return [0, 0]",
        "from .math import sqrt\nclass B:\n    def move(self, g): return [0, 0]",
        "from math.sub import x\nclass B:\n    def move(self, g): return [0, 0]",
        "class B:\n    def move(self, g): return eval('1')",
        "class B:\n    def move(self, g): return g.__class__",
        "class B:\n    def move(self, g): return g.f_globals",
        "class NotABot:\n    def helper(self): pass",
    ]
    for code in bad_cases:
        with pytest.raises(sandbox.BotValidationError):
            sandbox.validate_bot_source(code)


def test_guarded_helpers_readonly_module_and_proxies(monkeypatch):
    monkeypatch.setitem(sys.modules, "pokemoncup", cup)

    class Box:
        x = 1

    b = Box()
    assert sandbox._is_dunder_name("__class__") is True
    assert sandbox._is_dunder_name("__private") is False
    assert sandbox._is_dunder_name("f_globals") is True
    assert sandbox._is_dunder_name(99) is True
    assert sandbox._is_dunder_name("normal") is False

    assert sandbox._guarded_getattr(b, "x") == 1
    assert sandbox._guarded_getattr(b, "missing", 9) == 9
    assert sandbox._guarded_hasattr(b, "x") is True
    assert sandbox._guarded_hasattr(b, "missing") is False
    assert sandbox._guarded_hasattr(b, "__class__") is False
    assert sandbox._guarded_hasattr(b, "f_globals") is False
    sandbox._guarded_setattr(b, "x", 2)
    assert b.x == 2
    for bad in ("__class__", "f_globals", 123):
        with pytest.raises(AttributeError):
            sandbox._guarded_getattr(b, bad)
        with pytest.raises(AttributeError):
            sandbox._guarded_setattr(b, bad, 1)

    ro = sandbox._ReadOnlyModule("fake", {"a": 1})
    assert ro.a == 1
    with pytest.raises(AttributeError, match="fake"):
        _ = ro.missing
    with pytest.raises(AttributeError, match="read-only"):
        ro.a = 2
    with pytest.raises(AttributeError, match="read-only"):
        del ro.a

    # Public proxies drop private names, nested modules, and SystemRandom; wrap Random & seed
    rand_proxy = sandbox._public_proxy("random")
    assert not hasattr(rand_proxy, "SystemRandom")
    assert not hasattr(rand_proxy, "_os")
    assert rand_proxy.Random is sandbox._SeededRandom
    assert "randint" in rand_proxy.__all__ and "SystemRandom" not in rand_proxy.__all__

    random.seed(12345)
    r1 = sandbox._SeededRandom()
    v1 = r1.random()
    random.seed(12345)
    r2 = sandbox._SeededRandom()
    v2 = r2.random()
    assert v1 == v2
    assert sandbox._SeededRandom(99).random() == random.Random(99).random()

    random.seed(555)
    rand_proxy.seed()
    s1 = random.random()
    random.seed(555)
    rand_proxy.seed()
    s2 = random.random()
    assert s1 == s2
    rand_proxy.seed(77)
    s3 = random.random()
    random.seed(77)
    assert s3 == random.random()

    coll_proxy = sandbox._public_proxy("collections")
    assert isinstance(coll_proxy.abc, sandbox._ReadOnlyModule)
    assert hasattr(coll_proxy.abc, "Sequence")

    game_proxy = sandbox._safe_game_proxy()
    assert game_proxy.USE_MOVE == cup.USE_MOVE
    assert not hasattr(game_proxy, "_call")

    pi_proxy = sandbox._safe_playerinterface_proxy()
    with pytest.raises(NotImplementedError):
        pi_proxy.PlayerInterface().move()


def test_load_bot_class_proxies_dataclasses_and_errors(monkeypatch):
    monkeypatch.setitem(sys.modules, "pokemoncup", cup)
    code = """
import dataclasses
import random
import collections.abc
from collections.abc import Sequence
import pokemoncup as cup
from playerinterface import PlayerInterface

@dataclasses.dataclass
class Note:
    turn: int

class CleanBot(PlayerInterface):
    def pick(self, g):
        return (0, 1, 2, 3)

    def move(self, g):
        n = Note(g.turn)
        r = random.Random()
        assert isinstance([], collections.abc.Sequence)
        assert isinstance([], Sequence)
        return [cup.USE_MOVE, r.randrange(1) + n.turn - g.turn]
"""
    cls = sandbox.load_bot_class(code, "CleanBot")
    random.seed(42)
    tb = sandbox.TimedBot(cls, clock_s=5.0)
    assert tb.move(0, _state(phase="teampreview")) == [2, 0, 1, 2, 3]
    assert tb.move(0, _state(phase="move")) == [0, 0]

    # Runtime guarded_import rejects disallowed or relative imports
    with pytest.raises(sandbox.BotValidationError):
        sandbox.load_bot_class("import os\nclass B:\n    def move(self, g): return [0, 0]", "B")
    with pytest.raises(sandbox.BotValidationError):
        sandbox.load_bot_class("from . import math\nclass B:\n    def move(self, g): return [0, 0]", "B")
    with pytest.raises(sandbox.BotValidationError):
        sandbox.load_bot_class("import math.sub\nclass B:\n    def move(self, g): return [0, 0]", "B")
    with pytest.raises(sandbox.BotValidationError):
        sandbox.load_bot_class(code, "Missing")
    with pytest.raises(sandbox.BotValidationError):
        sandbox.load_bot_class("NotAClass = 42", "NotAClass")
    with pytest.raises(sandbox.BotValidationError):
        sandbox.load_bot_class("raise RuntimeError('boom')\nclass B:\n    def move(self, g): return [0, 0]", "B")


def test_sanitize_action_and_timed_bot_signatures_and_timeouts():
    assert sandbox._sanitize_action([0, 1]) == [0, 1]
    assert sandbox._sanitize_action((1, 2)) == [1, 2]
    assert sandbox._sanitize_action([2, 0, 1, 2, 3]) == [2, 0, 1, 2, 3]
    assert sandbox._sanitize_action((0, 1, 2, 3), picking=True) == [2, 0, 1, 2, 3]
    assert sandbox._sanitize_action([2, 0, 1, 2, 3], picking=True) == [2, 0, 1, 2, 3]
    for bad, picking in [
        ([0], False),
        ([0, 1, 2, 3, 4, 5], False),
        ([True, 0], False),
        ([0, "1"], False),
        ([0, 1, 2], True),
        ([0, 1, 2, 3, 4, 5], True),
        ("01", False),
    ]:
        with pytest.raises(ValueError):
            sandbox._sanitize_action(bad, picking=picking)

    # All 4 valid move signatures: move(g), move(player, g), move(self, g), move(self, player, g)
    class Static1:
        def move(g):
            return [0, g.turn - 1]

    class Static2:
        def move(player, g):
            return [player, 0]

    class Bound2:
        def move(self, player, g):
            return [player, g.turn - 1]

    assert sandbox.TimedBot(Static1, clock_s=2.0).move(0, _state(turn=1)) == [0, 0]
    assert sandbox.TimedBot(Static2, clock_s=2.0).move(1, _state(turn=1)) == [1, 0]
    assert sandbox.TimedBot(Bound2, clock_s=2.0).move(1, _state(turn=1)) == [1, 0]

    # Without pick(), falls back to g.fallback; instance state persists across calls on bound bots
    class MoveOnly:
        def __init__(self):
            self.calls = 0

        def move(self, g):
            self.calls += 1
            return [0, self.calls]

    tb = sandbox.TimedBot(MoveOnly, clock_s=2.0)
    assert tb.move(0, _state(phase="teampreview", actions=[[2, 0, 1, 2, 3]])) == [2, 0, 1, 2, 3]
    assert tb.move(0, _state(phase="move")) == [0, 1]
    assert tb.move(0, _state(phase="move")) == [0, 2]
    assert 0 < tb.clock <= 2.0

    class RaisesErr:
        def move(self, g):
            raise KeyError("bad")

    with pytest.raises(RuntimeError, match="bot raised KeyError"):
        sandbox.TimedBot(RaisesErr, clock_s=2.0).move(0, _state())

    class Exits:
        def move(self, g):
            raise SystemExit(3)

    with pytest.raises(SystemExit):
        sandbox.TimedBot(Exits, clock_s=2.0).move(0, _state())

    # Empty clock raises out of time immediately and increments timeouts each time
    empty = sandbox.TimedBot(MoveOnly, clock_s=0.0)
    with pytest.raises(RuntimeError, match="out of time"):
        empty.move(0, _state(phase="move"))
    with pytest.raises(RuntimeError, match="out of time"):
        empty.move(0, _state(phase="move"))
    assert empty.timeouts == 2

    # Real SIGALRM timeout, even when bot tries to swallow BaseException
    class HogsClock:
        def move(self, g):
            while True:
                try:
                    pass
                except BaseException:
                    pass

    slow = sandbox.TimedBot(HogsClock, clock_s=0.03)
    with pytest.raises(RuntimeError, match="out of time"):
        slow.move(0, _state())
    assert slow.timeouts == 1
    assert slow.clock == 0

    # Bad signature rejected
    class BadSig0:
        def move():
            return [0, 0]

    class BadSig3:
        def move(self, a, b, c):
            return [0, 0]

    with pytest.raises(ValueError):
        sandbox.TimedBot(BadSig0)
    with pytest.raises(ValueError):
        sandbox.TimedBot(BadSig3)


def test_sandbox_hardening_hashing_struggle_and_mixed_signatures(monkeypatch):
    monkeypatch.setitem(sys.modules, "pokemoncup", cup)
    assert cup.STRUGGLE == 3
    assert sandbox._safe_game_proxy().STRUGGLE == 3
    assert "id" not in sandbox.SAFE_BUILTIN_NAMES

    op_proxy = sandbox._public_proxy("operator")
    assert op_proxy.attrgetter("x")(type("O", (), {"x": 7})()) == 7
    with pytest.raises(AttributeError, match="dunder"):
        op_proxy.attrgetter("__globals__")
    with pytest.raises(AttributeError, match="dunder"):
        op_proxy.attrgetter("a.f_globals")
    with pytest.raises(AttributeError, match="dunder"):
        op_proxy.methodcaller("__subclasses__")

    for mod_name, banned in [
        ("string", "Formatter"),
        ("random", "main"),
        ("typing", "evaluate_forward_ref"),
        ("typing", "get_type_hints"),
        ("hashlib", "io"),
    ]:
        proxy = sandbox._public_proxy(mod_name)
        assert not hasattr(proxy, banned), f"{mod_name}.{banned} leaked"

    st = _state()
    assert hash(cup.MOVES["surf"]) == hash(cup.MoveInfo("surf", {"name": "Surf", "type": "Water", "category": "Special", "power": 95, "accuracy": 1, "priority": 0, "pp": 15, "description": ""}))
    assert cup.MOVES["surf"] == cup.MoveInfo("surf", {"name": "Surf", "type": "Water", "category": "Special", "power": 95, "accuracy": 1, "priority": 0, "pp": 15, "description": ""})
    with pytest.raises(TypeError):
        hash(st)
    with pytest.raises(TypeError):
        hash(st.team[0])

    # Default keyword args + mixed staticmethod pick() and bound self move()
    class Mixed:
        def __init__(self):
            self.seen = 0

        @staticmethod
        def pick(g):
            return [0, 1, 2, 3]

        def move(self, g, depth=2):
            self.seen += depth
            return [0, self.seen - 2]

    tb = sandbox.TimedBot(Mixed, clock_s=2.0)
    assert tb.move(0, _state(phase="teampreview")) == [2, 0, 1, 2, 3]
    assert tb.move(0, _state(phase="move")) == [0, 0]
    assert tb.move(0, _state(phase="move")) == [0, 2]

    class ClassMethodMove:
        @classmethod
        def move(cls, g):
            return g.legal_actions[0]

    assert sandbox.TimedBot(ClassMethodMove, clock_s=2.0).move(0, _state(phase="move")) == [0, 0]
