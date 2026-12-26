# To do

The shared work list for Pokémon Cup 2k27. Anyone, person or agent, can take an item.

## How to work on this together

1. **Pull `main` first**, then read this file, the [README](README.md) and [RULES.md](RULES.md).
2. **Claim one item** by setting its status to `in progress: <name>, <date>`. Commit and push that change alone before you start. If the push is rejected, pull and check nobody else took it.
3. **Work in your own clone or git worktree.** Don't share a checkout with another agent.
4. **Stay inside the files the item lists.** If you need others, say so in the item so nobody else edits them.
5. **Before pushing**, run `npm test`. If you touched `src/engine.js` or `src/organizer.js`, also run `npm run verify`.
6. **When done**, move the item to Done with one line on the outcome, in the same commit as the work.
7. **If you stop early**, set the status back to `open` and add what you learned.

Items marked **Tyler decides** need an answer before work starts. Don't guess.

Changing the pool, default sets, house bots or engine makes `results/` and `docs/trials.md` out of date. Rerun `scripts/run-all.sh` (about 8 minutes) and update both together. Never change code while a cup or trial is running.

## Must be done before entries open

### 1. Run submitted bots in containers
- **Status:** open
- **Why:** `python/sandbox.py` catches mistakes and casual cheating. It isn't a security boundary.
- **Do:** start `python/worker.py` in a container with no network, a read-only filesystem, an unprivileged user, dropped capabilities, and memory and CPU limits. Only the bot file and `python/` should be visible. Model calls already go through the engine, so bots need no network.
- **Files:** `src/python-bot.js` (how the worker is started), new `docker/`, `scripts/cup.js`
- **Done when:** `cup run` uses containers by default, a test bot can't read other files or open a socket, a bot that eats memory only loses its own choices, and the time added per match is recorded here.

### 2. Try the model calls for real
- **Status:** open. Needs an Anthropic credential and a TypeSafe key.
- **Why:** `src/models.js` is tested only against stand-ins. No real call has been made.
- **Do:** play about 10 games with a bot that uses all nine calls. Measure cost, wait time, and how often an answer is empty because thinking used up the output cap.
- **Files:** `src/models.js`
- **Done when:** the caps and `effort` are confirmed or changed, and the measured cost per game is in RULES.md.

### 3. Set the final rules
- **Status:** open. **Tyler decides.**
- The submission deadline, and whether people can replace an entry before it.
- Games per pairing. Two is the current plan. Results will be noisy: with 10 entrants, each plays only 18 games.
- How a tie for first is broken.
- Entries per person.
- Whether to keep 5 seconds per decision.

### 4. Submission form
- **Status:** open, after item 3
- **Do:** adapt the Camel Up form on tylerbarron.com to take a bot file and a squad, and queue them. The site must never run submitted code.
- **Files:** the website repo, not this one
- **Watch out:** bots can be 256 KB here, against 64 KB for Camel Up. Camel Up emails the full source, and Amazon SNS messages max out at 256 KB, so send a notice instead of the code.
- **Done when:** a test entry goes from the form into a cup folder that passes `npm run cup -- check`.

## Making it good

### 5. Something to watch
- **Status:** open
- **Why:** the plan is to record or livestream the tournament if there's interest.
- **Do:** turn a finished game's log into a replay people can watch, with names and picks shown. `npm run cup -- replay` already saves the Showdown log, and `playMatch({ onEvent })` reports each step. Decide an order for showing games that keeps the winner unclear until late.
- **Files:** new `src/show/` or similar, `scripts/cup.js`
- **Done when:** a whole example cup can be watched start to finish without touching the terminal.

### 6. Look for squads that break the game
- **Status:** open
- **Why:** trials use one default moveset per species. A strong player will find better ones.
- **Do:** try Belly Drum Azumarill, Belly Drum and Swords Dance Charizard, Sleep Powder with Swords Dance Venusaur, and Kangaskhan's best sets, against varied squads.
- **Files:** scratch squads, then `docs/trials.md`
- **Done when:** there's a ban recommendation for each, backed by at least 1,000 games.

### 7. A stronger house bot
- **Status:** open
- **Why:** Search Sage isn't proven better than Heuristic Hank (54% ± 6 on random squads).
- **Files:** `bots/search.js` or a new file in `bots/`
- **Done when:** it beats Hank in a swapped trial on random squads by a margin clearly outside the error bars, on seeds it wasn't tuned on.

### 8. Example bot that uses notes and models
- **Status:** open, best after item 2
- **Files:** new file in `bots/`, `docs/writing-a-bot.md`
- **Done when:** it passes `check-bot` with models on and off.

### 9. Even out the starter teams
- **Status:** open
- **Why:** Control is the weakest at 43%. See [the trials](docs/trials.md).
- **Files:** `TEAMS` in `src/sets.js`

### 10. Automatic checks on GitHub
- **Status:** open
- **Do:** run `npm test` and `npm run verify` on every push.
- **Files:** new `.github/workflows/`

### 11. Licence and artwork
- **Status:** open. **Tyler decides.**
- The repo has no licence. The sprites are Nintendo's artwork, taken from Pokémon Showdown.

## Done

- 2026-12-26: match engine, species pool, four house bots and balance trials
- 2026-12-26: Python bot interface, checker and starter bot
- 2026-12-26: organizer that plays, resumes, audits and ranks a cup, checked with TLA+
- 2026-12-26: model calls through the engine, with saved answers for replays (not yet tried live)
