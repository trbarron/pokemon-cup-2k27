# Instructions for agents

Read [TODO.md](TODO.md) first. It has the open work and the steps to claim an item.

- This repository is public. Do not commit entries, keys or private paths. Do not write about entries before the cup.
- Run `npm test` before you push. All tests must pass.
- If you change `src/engine.js` or `src/organizer.js`, also run `npm run verify`.
- The rules and the dates are frozen. Change them only to correct an error, and only after Tyler agrees.
- If a change can affect a bot or a squad, make a new rules version. Change `RULES` in `src/pool.js` and `RULES_VERSION` in `python/pokemoncup.py`, `bots/` and `docs/writing-a-bot.md`. Add a row to "Versions" in `RULES.md`. After the merge, push the tag `rules-v<number>` and update the website.
- `docker/` is the image that bots run in. It sets the versions of Python and `numpy`. A change to it is a new rules version.
- `python/pokemoncup.py` has the same formulas as `src/calc.js`. Change the two files together. A test compares them.
- Write documents in Simplified Technical English. Read [the style rules](docs/style.md), then run `npm run docs`.
- Do not edit generated files. Run the script that makes them:

| Script | Files |
|---|---|
| `npm run pool` | `docs/species-pool.md`, `data/scout.json`, `python/gamedata.json` |
| `node scripts/build-roster.js` | `docs/roster.html` |
| `node scripts/build-infographic.js` | `docs/infographic.html` |
