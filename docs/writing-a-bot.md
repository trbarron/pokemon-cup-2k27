# Writing a bot

A bot is a file in `bots/` with a name and a `decide` function. It returns the index of one entry in `view.legal`.

```js
export default {
  name: 'First Choice Fred',
  decide(view, { rng, sandbox }) {
    return 0;
  },
};
```

Try it with `npm run trials -- ladder yourbot heuristic 5 3`, or with your own squad: `npm run play -- yourbot squads/yours.txt heuristic Kanto 20`.

## The view

| Field | Meaning |
|---|---|
| `phase` | `teampreview` (pick four), `move`, or `switch` (replace a fainted Pokémon) |
| `turn`, `weather`, `spikes` | Current turn, weather, and Spikes layers on each side |
| `mine` | Your Pokémon, with exact HP, stats, moves, item and ability |
| `foe` | All six opposing species, with HP percentage and only what has been revealed |
| `legal` | Every legal choice. `choice` is the Showdown command; the other fields describe it |

In `foe`, `brought` is `true` once a Pokémon has appeared, `false` once all four picks are known and it isn't one of them, and `null` until then.

A battle turn has at most seven choices: four moves and three switches. Picking four from six has 60.

## Tools

- `damage(attacker, target, moveId, view)` in `src/calc.js` estimates average damage as a share of full HP.
- `rng` is seeded from the view. Use it instead of `Math.random()`.
- `sandbox()` returns a simulator holding one guess at the hidden picks, moves, items and stats. Call it again for a different guess. Move guesses come from `data/scout.json` and can be wrong.
  - `step(myChoice, foeChoice, seed)` plays one turn and returns the new view. It returns `null` if either choice was illegal.
  - `newSeed()` gives a seed. Reuse one seed to compare several options on the same dice.
  - `foeView` is the opponent's side of the guessed battle, including their legal choices.
