# For agents

Read [TODO.md](TODO.md) first. It lists open work and how to claim it without colliding with anyone else.

- This repository is public. Don't commit submitted bots, keys, private paths or anything about unreleased entries.
- `npm test` must pass. Changes to `src/engine.js` or `src/organizer.js` also need `npm run verify`.
- `python/pokemoncup.py` repeats the formulas in `src/calc.js` so bots can call them quickly. Change both together; a test compares them.
- Generated files: `npm run pool` writes `docs/species-pool.md`, `data/scout.json` and `python/gamedata.json`. `scripts/build-roster.js` and `scripts/build-infographic.js` write the HTML pages.
