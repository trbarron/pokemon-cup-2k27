"""Starter bot. Copy this file, rename the class and make it better."""

import pokemoncup as cup


class StarterStan:
    def move(self, g):
        if g.phase == "teampreview":
            # Pick the four with the best average matchup, best one first.
            def matchup(mon):
                return sum(
                    min(1, cup.best_damage(mon, foe)) - min(1, cup.best_damage(foe, mon))
                    for foe in g.foe_team
                )
            order = sorted(range(len(g.team)), key=lambda i: -matchup(g.team[i]))
            return [cup.PICK_TEAM, *order[:4]]

        def value(action):
            kind, i = action
            if kind == cup.SWITCH:
                mon = g.team[i]
                if g.foe_active is None:
                    return 0
                score = cup.best_damage(mon, g.foe_active) - cup.best_damage(g.foe_active, mon)
                return score if g.phase == "switch" else score - 0.6  # switching costs a turn
            move = g.active.moves[i]
            return cup.damage(g.active, g.foe_active, move) * cup.accuracy(move)

        return max(g.legal_actions, key=value)
