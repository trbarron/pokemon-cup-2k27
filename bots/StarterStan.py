"""Starter bot. Copy this file, rename the class and make it better."""

import pokemoncup as cup

RULES_VERSION = 3


class StarterStan:
    def pick(self, g):
        # Pick the four with the best average matchup, best one first.
        def matchup(mon):
            return sum(
                min(1, cup.best_damage(mon, foe)) - min(1, cup.best_damage(foe, mon))
                for foe in g.foe_team
            )
        order = sorted(range(len(g.team)), key=lambda i: -matchup(g.team[i]))
        return order[:4]

    def move(self, g):
        def value(action):
            kind, i = action
            if kind == cup.SWITCH:
                mon = g.team[i]
                if g.foe_active is None:
                    return 0
                score = cup.best_damage(mon, g.foe_active) - cup.best_damage(g.foe_active, mon)
                return score if g.phase == "switch" else score - 0.6  # switching costs a turn
            move = "struggle" if kind == cup.STRUGGLE else g.active.moves[i]
            return cup.damage(g.active, g.foe_active, move) * cup.accuracy(move)

        return max(g.legal_actions, key=value)
