# Instructions for agents

Read [TODO.md](TODO.md) first. It has the open work and the steps to claim an item.

- This repository is public. Do not commit entries, keys or private paths. Do not write about entries before the cup.
- Run `npm test` before you push. All tests must pass.
- If you change `src/engine.js` or `src/organizer.js`, also run `npm run verify`.
- `python/pokemoncup.py` has the same formulas as `src/calc.js`. Change the two files together. A test compares them.
- Write documents in Simplified Technical English. Read [the style rules](docs/style.md), then run `npm run docs`.
- Do not edit generated files. Run the script that makes them:

| Script | Files |
|---|---|
| `npm run pool` | `docs/species-pool.md`, `data/scout.json`, `python/gamedata.json` |
| `node scripts/build-roster.js` | `docs/roster.html` |
| `node scripts/build-infographic.js` | `docs/infographic.html` |
