# Running a cup

A cup is a folder with a `cup.json`. Copy [`cups/example`](../cups/example/cup.json) to start.

```sh
npm run cup -- check cups/example          # validate everything and play a test game per entry
npm run cup -- run cups/example 3          # play it with 3 workers
npm run cup -- standings cups/example      # the table so far
npm run cup -- replay cups/example 0-1-0   # save one game's Showdown log
npm run cup -- audit cups/example 5        # replay 5% of games and compare
```

You can stop a run at any time, even by pulling the plug. Run it again and it carries on. It refuses to continue if the code, bots, squads or settings have changed, so results always come from one version.

**Submitted bots don't run in containers yet.** Until they do ([TODO.md](../TODO.md), item 1), only run bots you've read.

## Settings

| Field | Meaning |
|---|---|
| `name` | Shown in the standings |
| `seed` | Any text. It decides every game's dice, so keep it private until the cup is over |
| `gamesPerPairing` | An even number, so each side goes first equally often |
| `entries` | Each has a `name`, an optional `author`, a `bot` (house bot or path to a `.py` file) and a `squad` (starter team or path to a text file) |
| `models` | Leave out to turn model calls off. `{ "maxSpendUsd": 50 }` turns them on, and the cup won't start if it could cost more |

## Model calls

These need two credentials:

- **Claude:** `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`
- **Jev:** set `TYPESAFE_API_KEY`

A game costs at most about $0.40 for both bots together. Answers are saved in `results.jsonl`, so replays and audits don't call the models again. If a service is down, the game is played again instead of counting against a bot.
