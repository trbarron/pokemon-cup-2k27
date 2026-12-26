# Work list

This list has the open work for Pokémon Cup 2k27. Each person or agent can claim an item.

## How to work together

1. Pull `main`. Read this file, the [README](README.md) and the [rules](RULES.md).
2. Select an item with the status `open`.
3. Change its status to `in progress: <name>, <date>`. Commit and push only this change. This claims the item.
4. If Git rejects the push, pull again. Make sure that the item is still open.
5. Work in your own clone or Git worktree. Do not use the same checkout as a different agent.
6. Change only the files that the item lists. If you must change other files, add them to the item first.
7. Run `npm test` and `npm run docs`. If you changed `src/engine.js` or `src/organizer.js`, also run `npm run verify`.
8. Move the item to "Complete" in the same commit as the work. Write one line about the result.

If you stop before the end, change the status to `open`. Write the things that you learned.

**CAUTION:** Do not change the code during a cup or a trial. The results become incorrect.

If you change the pool, the default sets, a house bot or the engine, the trial results are out of date. Run `scripts/run-all.sh` and update `docs/trials.md` in the same commit. The script takes about 8 minutes.

**Tyler decides** means that the item needs an answer from Tyler. Do not guess the answer.

## Before we accept entries

### 1. Run bots in containers
- **Status:** in progress: Claude (with Tyler), 2026-12-26
- **Reason:** `python/sandbox.py` finds errors and simple cheats. It does not protect the computer.
- **Work:** Start `python/worker.py` in a container. The container must have no network, a read-only file system and a user without privileges. Set limits for memory and CPU. The container must contain only the bot file and `python/`.
- **Files:** `src/python-bot.js`, `scripts/cup.js`, new `docker/`
- **Complete when:**
  - `cup run` uses containers by default.
  - A test bot cannot read other files or open a network connection.
  - A bot that uses too much memory loses only its own decisions.
  - This file gives the extra time for each game.

### 2. Test the model calls with the real services
- **Status:** open. This item needs a Claude credential and a TypeSafe key.
- **Reason:** The tests use replacements for the services. We did not make a real call.
- **Work:** Write a bot that uses all nine calls. Play about 10 games. Measure the cost, the time for each answer and the number of empty answers. An answer is empty when the thinking uses all the output tokens.
- **Files:** `src/models.js`, `RULES.md`
- **Complete when:** The limits and the `effort` setting are correct, and `RULES.md` gives the measured cost.

### 3. Complete the rules
- **Status:** open. **Tyler decides.**
- The last day for entries. The proposal is February 14, 2027.
- Permission to replace an entry before the last day.
- The number of games for each pairing. The plan is two. With 10 entries, each entry then plays only 18 games. Luck has a large effect on 18 games.
- The method to separate two entries with the same win rate.
- The maximum number of entries for each person.

### 4. Make the entry form
- **Status:** open. Complete item 3 first.
- **Work:** Change a copy of the Camel Up form on tylerbarron.com. The form must accept a bot file and a squad. The website must not run the code.
- **Files:** The website repository
- **CAUTION:** A bot can be 512 KB. The Camel Up form sends all the code in an Amazon SNS message, and the limit for a message is 256 KB. Send only a notice. Make sure that the storage accepts 512 KB.
- **Complete when:** A test entry goes from the form to a cup folder, and `npm run cup -- check` accepts it.

## Improvements

### 5. Make the cup easy to watch
- **Status:** open
- **Reason:** We want to record or stream the cup if people are interested.
- **Work:** Make a replay from the log of a game. Show the names and the picks. Find a sequence of games that keeps the winner unknown for a long time.
- **Help:** `npm run cup -- replay` saves the Showdown log. `playMatch({ onEvent })` reports each step.
- **Files:** `scripts/cup.js`, new `src/show/`
- **Complete when:** A person can watch the full example cup without the terminal.

### 6. Find squads that are too strong
- **Status:** open
- **Reason:** The trials use one default set for each species. A good player can find better sets.
- **Work:** Test these sets against many different squads:
  - Azumarill with Belly Drum
  - Charizard with Belly Drum, and with Swords Dance
  - Venusaur with Sleep Powder and Swords Dance
  - The best sets for Kangaskhan
- **Files:** `docs/trials.md`
- **Complete when:** Each set has a recommendation from a minimum of 1,000 games.

### 7. Make a stronger house bot
- **Status:** open
- **Reason:** Search Sage is only a little better than Heuristic Hank.
- **Files:** `bots/search.js`, or a new file in `bots/`
- **Complete when:** The bot wins a trial on random squads by more than the margin of error. Do not use the seeds from its development.

### 8. Write an example bot with notes and model calls
- **Status:** open. Complete item 2 first.
- **Files:** `docs/writing-a-bot.md`, new file in `bots/`
- **Complete when:** `check-bot` accepts the bot with model calls on and off.

### 9. Balance the starter squads
- **Status:** open
- **Reason:** The Control squad wins only 43% of its games. Refer to the [trial results](docs/trials.md).
- **Files:** `TEAMS` in `src/sets.js`

### 10. Check each push on GitHub
- **Status:** in progress: Claude (with Tyler), 2026-12-26
- **Work:** Run `npm test`, `npm run docs` and `npm run verify` for each push.
- **Files:** new `.github/workflows/`

### 11. Select a licence and approve the art
- **Status:** open. **Tyler decides.**
- The repository has no licence. The sprites are Nintendo art from Pokémon Showdown.

## Complete

- 2026-12-26: Match engine, species pool, house bots and trials
- 2026-12-26: Python interface, bot checker and starter bot
- 2026-12-26: Organizer with TLA+ checks
- 2026-12-26: Model calls with saved answers. Refer to item 2 for the test with real services
- 2026-12-26: Pool of 64 species in Pokédex sequence, and a file limit of 512 KB
- 2026-12-26: All documents in Simplified Technical English
