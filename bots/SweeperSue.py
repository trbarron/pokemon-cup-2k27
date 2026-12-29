"""Example: a setup sweeper.

The plan: keep the sweeper safe, bring it in when the opponent cannot hurt it much, raise its
Attack once or twice, then knock out everything. The other three Pokemon play like StarterStan.
"""

import pokemoncup as cup

RULES_VERSION = 2


def setup_move(mon):
    """The index of the move that raises Attack or Special Attack, or None."""
    for i, move in enumerate(mon.moves):
        if cup.MOVES[move].boosts.keys() & {"atk", "spa"}:
            return i
    return None


def power(mon):
    """How many times this Pokemon has set up."""
    return max(mon.boosts.get("atk", 0), mon.boosts.get("spa", 0))


def hit(attacker, target):
    """The best hit, as a share of the HP that the target has left."""
    return cup.best_damage(attacker, target) / max(0.01, target.hp_pct / 100)


class SweeperSue:
    def __init__(self):
        self.sweeper = None  # the species, chosen at team preview

    def pick(self, g):
        def matchup(mon):
            return sum(min(1, cup.best_damage(mon, foe)) - min(1, cup.best_damage(foe, mon)) for foe in g.foe_team)

        order = sorted(range(len(g.team)), key=lambda i: -matchup(g.team[i]))
        sweepers = [i for i in order if setup_move(g.team[i]) is not None]
        if not sweepers:
            return order[:4]
        self.sweeper = g.team[sweepers[0]].species
        others = [i for i in order if i != sweepers[0]]
        return [*others[:3], sweepers[0]]  # the sweeper does not lead

    def move(self, g):
        def value(action):
            kind, i = action
            if kind == cup.SWITCH:
                return self.switch_value(g, g.team[i])
            if kind == cup.STRUGGLE:
                return 0 if g.foe_active is None else cup.damage(g.active, g.foe_active, "struggle") / max(0.01, g.foe_active.hp_pct / 100)
            return self.move_value(g, i)

        return max(g.legal_actions, key=value)

    def move_value(self, g, i):
        me, foe, move = g.active, g.foe_active, g.active.moves[i]
        if foe is None:
            return 0
        if i == setup_move(me):
            safe = hit(foe, me) < 0.45 and me.hp_pct > 50
            wins_now = hit(me, foe) >= 1 and cup.outspeeds(me, foe)
            return 2 if safe and not wins_now and power(me) < 2 else -1
        return cup.damage(me, foe, move) * cup.accuracy(move) / max(0.01, foe.hp_pct / 100)

    def switch_value(self, g, mon):
        foe = g.foe_active
        if foe is None:
            return 0
        score = min(1, hit(mon, foe)) - min(1, hit(foe, mon))
        if mon.species == self.sweeper and hit(foe, mon) < 0.5:
            score += 1.2  # a good moment for the sweeper
        if g.phase == "switch":
            return score
        if power(g.active) > 0:
            return -5  # never waste the boosts
        return score - 0.6
