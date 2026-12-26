# Verification

`npm run verify` checks the two parts of the Cup we wrote ourselves: the match loop in `src/engine.js` and the organizer in `src/organizer.js`. It takes about two minutes and needs Java. The first run downloads a pinned TLA+ tool. The approach and runner come from the Camel Up Cup.

| Stage | What it does |
|---|---|
| 1. Model checking | Explores every reachable state of small matches and cups in the TLA+ specs |
| 2. Trace validation | Records real matches and real cup runs, then has TLA+ confirm each step is one the spec allows |
| 3. Seeded bugs | Breaks the specs 11 ways and copies of the real code 13 ways. Every break must be caught |

## What is checked

**Match** (`tla/Match.tla`)
- Nothing happens until every side that must choose has chosen, and choices can't change.
- A bot that crashes, stalls or answers illegally gets the fallback choice and can't stop the match.
- Every match ends, and the right side wins, including ties and the turn limit.

**Cup** (`tla/Cup.tla`)
- Every pairing plays the same number of games, and each entry goes first equally often.
- Each game gets exactly one result, however often workers or the organizer die.
- A result counts only once it's safely on disk. Half-written lines are removed.
- Standings are published only when every game is finished, and the cup always finishes.

In stage 2, bots fail at random and answer in either order, workers die, and the organizer crashes mid-write. The results file is read back from disk after every step.

## What is not checked

- **Battle rules.** Pokémon Showdown decides what happens inside a turn. The spec allows any outcome the format permits.
- **Hidden information.** Ordinary tests in `test/engine.test.js` cover what each side can see.
- **Breaking a turn-limit tie by HP.** The spec allows any result when both sides have the same number left.
- **Python and model calls.** See `test/python.test.js` and `test/models.test.js`.
- **Two organizers at once.** The spec assumes a lock file keeps them apart. `test/organizer.test.js` tests the lock.

Model checking covers small cups (up to 3 entries), not every size. `npm run verify -- --fast` skips stage 3, and `--seed N` repeats a run.
