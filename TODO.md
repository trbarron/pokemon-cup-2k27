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
8. Move the item to "Complete" in the same commit as the work. Write one line about the result.

If you stop before the end, change the status to `open`. Write the things that you learned.

**CAUTION:** Do not change the code during a cup or a trial. The results become incorrect.

If you change the pool, the default sets, a house bot or the engine, the trial results are out of date. Run `scripts/run-all.sh` and update `docs/trials.md` in the same commit. The script takes about 8 minutes.

**Tyler decides** means that the item needs an answer from Tyler. Do not guess the answer.

## Before we accept entries

### 2. Test the model calls with the real services
- **Status:** open. This item needs an OpenRouter key from Tyler.
- **Reason:** The tests use replacements for the services. We did not make a real call.
- **Work:** Write a bot that uses all nine calls and all three companies. Play about 10 games. Measure the cost, the time for each answer and the number of empty answers. An answer is empty when the thinking uses all the output tokens.
- **Files:** `src/models.js`, `RULES.md`
- **Complete when:** The limits and the `effort` setting are correct for each model, and `RULES.md` gives the measured cost.

### 4. Make the entry form
- **Status:** in progress: Claude (with Tyler), 2026-12-26. The form is live, but the page is not linked from the homepage.
- **Work that remains:** Tyler runs `scripts/setup-pokemon-cup-mail.sh` in the website repository, and then we deploy the website again. Then send a test entry and make sure that the alert arrives.

## Improvements

### 12. Rehearse a full cup, and add a playoff command
- **Status:** in progress: Claude (with Tyler), 2026-12-26
- **Files:** `scripts/cup.js`, `src/organizer.js`, `docs/running-a-cup.md`, `python/pokemoncup.py`, new files in `bots/` and `squads/`

### 7. Make a stronger house bot
- **Status:** in progress: Gemini (with Tyler), 2026-12-26
- **Reason:** Search Sage is only a little better than Heuristic Hank.
- **Files:** `bots/search.js`, `docs/trials.md`, `results/`
- **Complete when:** The bot wins a trial on random squads by more than the margin of error. Do not use the seeds from its development.

### 8. Write an example bot with notes and model calls
- **Status:** open. Complete item 2 first.
- **Files:** `docs/writing-a-bot.md`, new file in `bots/`
- **Complete when:** `check-bot` accepts the bot with model calls on and off.

### 9. Balance the starter squads
- **Status:** in progress: Gemini (with Tyler), 2026-12-26
- **Reason:** The Control squad wins only 43% of its games. Refer to the [trial results](docs/trials.md).
- **Files:** `TEAMS` in `src/sets.js`, `docs/roster.html`, `docs/trials.md`, `results/`

## Complete

- 2026-12-26: Match engine, species pool, house bots and trials
- 2026-12-26: Python interface, bot checker and starter bot
- 2026-12-26: Organizer with TLA+ checks
- 2026-12-26: Model calls with saved answers. Refer to item 2 for the test with real services
- 2026-12-26: Pool of 64 species in Pokédex sequence, and a file limit of 512 KB
- 2026-12-26: All documents in Simplified Technical English
- 2026-12-26: Item 1, containers for bots. They add about 0.3 seconds to each game. Tests make sure that a bot cannot escape
- 2026-12-26: Item 10, checks on GitHub for each push
- 2026-12-26: Item 11, MIT licence. The last day for entries is February 14, 2027
- 2026-12-26: Item 6, strong sets and squads. We recommend no bans. Each strong squad that we tested has a counter
- 2026-12-26: Item 3, final rules. The standings show who needs a playoff
- 2026-12-26: Item 5, `npm run cup -- show`. One HTML file plays the full cup, with battles, standings and the winner
- 2026-12-26: One large and three small model calls. Each call can use Anthropic, OpenAI or Google. One OpenRouter key is sufficient
- 2026-12-26: `cup.py`, so that a person needs only Python to write a bot. `g.history` gives all the public events
