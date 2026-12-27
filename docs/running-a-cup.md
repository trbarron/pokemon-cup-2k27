# How to run a cup

A cup is a folder with a `cup.json` file.

## From entries to winner

Do these steps in sequence. The sections below give the details.

1. Pull this repository. Do not change the code again until the cup is complete.
2. In the website repository, get the entries. You must have `REDIS_URL` in the `.env` file there. This makes the cup folder:

   ```sh
   npm run pokemon:queue -- pull ~/cups/2k27
   ```

3. In this repository, check the cup. Model calls stay off unless you add `--live-models`. Tell each author about a problem with their entry:

   ```sh
   npm run cup -- check ~/cups/2k27
   ```

4. Add `models` to `cup.json`, and set `OPENROUTER_API_KEY`.
5. Play the cup with `run`.
6. Check the results with `audit`.
7. If the organizer tells you to, use `playoff`.
8. Make the page for the stream with `show`.

Keep the cup folder out of this repository. It contains the entries.

## Try the example

You must have Docker if an entry has a Python bot. The organizer downloads a Python image the first time.

1. Copy the [`cups/example`](../cups/example/cup.json) folder.
2. Change the settings in `cup.json`.
3. Check the cup:

   ```sh
   npm run cup -- check cups/example
   ```

4. Play the cup. The last number is the number of workers:

   ```sh
   npm run cup -- run cups/example 3
   ```

5. Check a sample of the results. This command replays 5% of the games:

   ```sh
   npm run cup -- audit cups/example 5
   ```

You can stop the organizer at any time. To continue, give the `run` command again. The organizer does not continue if the code, a bot, a squad or a setting is different.

## Containers

The organizer runs each Python bot in its own container. This protects the computer from the bot.

- A container has no network and cannot write files.
- It can read only the bot and the `python/` folder.
- The limits are 512 MB of memory, one CPU core and 32 processes.
- If a bot uses too much memory, it crashes. The organizer plays the game again from the start. The third crash loses the game.
- Containers add about 0.3 seconds to each game.

**WARNING:** The `--trusted` option runs Python bots without containers. Read all the bots before you use it.

Use the same option each time for one cup. The organizer does not mix the two types of result.

`npm run check-bot` and `npm run play` do not use containers. Use them only for bots that you trust.

## Other commands

| Command | Result |
|---|---|
| `npm run cup -- standings cups/example` | Shows the current standings. You can run this while a cup runs |
| `npm run cup -- replay cups/example 0-1-0` | Replays one game and saves the Showdown log |

## Playoff

If entries are equal in first place, the games between them decide the winner. If they are still equal, the organizer tells you to play a playoff:

```sh
npm run cup -- playoff cups/example 3
```

This makes a `playoff` folder in the cup folder and plays 10 games for each pairing of the equal entries. The `playoff` folder is a usual cup folder. Thus you can also audit it and show it. If the playoff is also a tie, give the command for the `playoff` folder.

## Show the cup

This command makes one HTML file that plays the full cup:

```sh
npm run cup -- show cups/example 2
```

1. Open `show.html` in the cup folder with a browser.
2. Select "Full screen".
3. Start your recording or your stream.
4. Select "Start".

The file needs no network. You can also send it to other people.

- The last number in the command is the number of full battles in each round. The other games show only a result.
- The command changes the sequence of the games. This keeps the winner unknown for a long time. It does not change a result.
- Each round has all the pairings one time. Thus the standings are fair after each round.
- The example cup has 60 games. It takes about 25 minutes at normal speed.
- The controls go away when you do not move the pointer.

| Key | Result |
|---|---|
| Space | Starts or stops the show |
| Right arrow | Goes to the next game |
| Left arrow | Goes to the previous game |
| F | Uses the full screen |

## Settings

| Field | Meaning |
|---|---|
| `name` | The name in the standings |
| `seed` | Any text. It sets the random numbers for all the games. Keep it secret until the cup is complete |
| `gamesPerPairing` | An even number. Thus each entry is side 0 in half of its games |
| `entries` | Each entry has a `name`, a `bot` and a `squad`. The `author` is optional |
| `bot` | The name of a house bot, or the path to a `.py` file |
| `squad` | The name of a starter squad, or the path to a text file |
| `models` | Remove this field to stop model calls. Use `{ "maxSpendUsd": 50 }` to permit them |

The organizer calculates the maximum possible cost before it starts. If the cost can be more than `maxSpendUsd`, the organizer does not start.

These are the maximum costs with 10 games for each pairing:

| Entries | Games | Maximum cost |
|---|---|---|
| 8 | 280 | $34 |
| 12 | 660 | $81 |
| 20 | 1,900 | $232 |
| 40 | 7,800 | $952 |

## Model calls

All the model calls go through [OpenRouter](https://openrouter.ai). You need one key for all the companies.

1. Make a key on OpenRouter. Give the key a spending limit.
2. Set `OPENROUTER_API_KEY`.
3. Add `models` to `cup.json`.

Before a cup starts, the organizer makes sure that the key is good. It also makes sure that each model is available at the expected price.

The maximum cost of a game is about $0.12 for the two bots together. The results file keeps the answers and the cost of each call. Thus a replay or an audit does not call the models again.

If a model service fails, the organizer plays the game again. The failure does not count as a crash. If a filter or a model refuses the text from a bot, the bot loses that call.
