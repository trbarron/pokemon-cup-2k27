# Work list

This list has the open work for Pokémon Cup 2k27. Each person or agent can claim an item.

## How to work together

1. Pull `main`. Read this file, the [README](README.md) and the [rules](RULES.md).
2. Select an item with the status `open`.
3. Change its status to `in progress: <name>, <date>`. Commit and push only this change. This claims the item.
4. If Git rejects the push, pull again. Make sure that the item is still open.
5. Work in your own clone or Git worktree. Do not use the same checkout as a different agent.
6. Change only the files that the item lists. If you must change other files, add them to the item first.
7. Run `npm test` and `npm run docs`. Docker must be on, or the tests skip the containers. If you changed `src/engine.js` or `src/organizer.js`, also run `npm run verify`.
8. Remove the item in the same commit as the work. The Git history keeps the record.

If you stop before the end, change the status to `open`. Write the things that you learned.

**CAUTION:** Do not change the code during a cup or a trial. The results become incorrect.

If you change the pool, the default sets, a house bot or the engine, the trial results are out of date. Run `scripts/run-all.sh` and update `docs/trials.md` in the same commit. The script takes about 8 minutes.

**Tyler decides** means that the item needs an answer from Tyler. Do not guess the answer.

## Before we announce the cup

### 4. Turn on the alerts for the entry form
- **Status:** in progress: Claude (with Tyler), 2026-12-26. The form is live. The alerts are not.
- **Work that remains:** Tyler runs `scripts/setup-pokemon-cup-mail.sh` in the website repository, and then we deploy the website again. Then send a test entry and make sure that the alert arrives. Remove the test entry.

### 14. Freeze the rules and announce the cup
- **Status:** open. Complete item 4 first. **Tyler decides** the date.
- **Work:** Link the page from the homepage of the website. After this, change the rules only to correct an error.

## Before the cup starts

### 16. Send the entry of the organizer
- **Status:** open. **Tyler** does this before the end of January 31, 2027.
- **Work:** Send the entry through the form. Run `sha256sum` on the bot file and the squad file. Put the two hashes in the "Dates" section of `RULES.md`. Keep the two files, and publish them after the cup.
- **Files:** `RULES.md`

### 15. Rehearse the cup again
- **Status:** open.
- **Reason:** The last rehearsal was before the clock for each game, `pick` and the new crash rule.
- **Work:** Send 8 test entries through the form. Do all the steps in `docs/running-a-cup.md`. Include a crash, an empty clock and a playoff. Measure the time for `run` and `show`.
- **Files:** `docs/running-a-cup.md`

### 13. Select the format
- **Status:** open. **Tyler decides** after the last day for entries.
- **Work:** Select the format and the number of games for the number of entries. The table in `docs/running-a-cup.md` gives the number of games.
- **Files:** `RULES.md`, `cup.json`
