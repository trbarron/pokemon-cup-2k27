# How we verify the organizer

`npm run verify` checks two parts of the code: the match engine and the organizer. The method comes from the Camel Up Cup.

You must have Java. The first run downloads the TLA+ tool. A full run takes about two minutes.

| Stage | Work |
|---|---|
| 1. Model check | TLA+ finds every possible state of small games and small cups |
| 2. Trace check | The script records real games and real cups. TLA+ makes sure that the specification permits each step |
| 3. Planted bugs | The script puts 11 bugs in the specifications and 13 bugs in copies of the code. The checks must find all of them |

## Match engine

[`tla/Match.tla`](tla/Match.tla) proves these properties for small games:

- The battle does not continue until each necessary side makes a decision.
- A side cannot change its decision.
- If a bot fails, is late or gives an illegal answer, the engine plays the first legal choice.
- Each game stops.
- The correct side wins. This includes ties and the turn limit.

## Organizer

[`tla/Cup.tla`](tla/Cup.tla) proves these properties for small cups:

- Each pairing plays the same number of games.
- Each entry is side 0 in half of its games.
- Each game has one result, even if a worker or the organizer stops suddenly.
- A result counts only after the organizer saves it to disk.
- The organizer removes an incomplete line from the results file.
- The organizer publishes the standings only when all the games are complete.
- Each cup becomes complete.

In stage 2, bots fail at random and workers stop at random. The organizer also stops at random, and sometimes leaves an incomplete line. The script reads the results file from disk after each step.

## Limits

- **Battle rules.** Pokémon Showdown calculates each turn. The specification permits each outcome that the format permits.
- **Hidden data.** `test/engine.test.js` checks the data that each side can see.
- **HP at the turn limit.** If the two sides have the same number of Pokémon, the specification permits any result.
- **Python and models.** `test/python.test.js` and `test/models.test.js` check these parts.
- **Crashes.** The specification does not include the replay after a crash. `test/organizer.test.js` checks it.
- **Two organizers.** The specification has only one organizer. A lock file stops a second one. `test/organizer.test.js` checks the lock.
- **Size.** The model check uses a maximum of three entries.

## Options

| Option | Result |
|---|---|
| `npm run verify -- --fast` | Does not do stage 3 |
| `npm run verify -- --seed 7` | Uses the same random numbers again |
| `npm run verify -- -v` | Shows the TLA+ output for a failure |
