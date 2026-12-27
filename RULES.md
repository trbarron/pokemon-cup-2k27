# Pokémon Cup 2k27 rules

## Your entry

An entry has two parts:

- **A squad.** Select six different Pokémon from the [species pool](docs/species-pool.md). Select all the moves, items, abilities, natures and EVs. Send the squad as a Showdown text export. Refer to [the example](squads/example.txt).
- **A bot.** Send one Python file. Refer to [how to write a bot](docs/writing-a-bot.md).

Each person can have one entry. You can replace it until the last day for entries.

You can use a starter squad with your bot. The sets in the species pool are defaults for the house bots. You do not have to use them.

## Battle rules

- The battles are Gen 3 single battles at level 100. Only Gen 3 moves, items and abilities are available.
- **Bring six, pick four.** Each bot sees the six opposing species. Then each bot secretly picks four Pokémon and a lead.
- A bot sees an opposing pick only when that Pokémon enters the battle.
- Moves, items, abilities and stats stay hidden until the battle shows them.
- **Item clause.** Two Pokémon in a squad must not hold the same item.
- A squad must obey the Gen 3 OU rules of Showdown and our species pool.
- Those rules include Sleep Clause, Freeze Clause and Species Clause.
- These things are banned: Swagger, Quick Claw, evasion moves and one-hit KO moves.
- Explosion is legal.
- Sand Veil and Soundproof are legal.
- Hidden Power obeys Gen 3 IV rules. If you omit IVs for a Hidden Power type, the engine sets the matching Gen 3 IVs.
- A game stops after 100 turns. The side with more Pokémon wins. If the numbers are equal, the side with more total HP percentage wins.

## Cup score

- We select the format and the number of games after the last day for entries. They depend on the number of entries.
- In each pairing, each entry is side 0 in half of the games.
- Your bot always uses your squad.
- A win is one point. A tie is half a point.
- If all the entries play each other, the entry with the highest win rate wins the cup.
- If entries are equal in first place, the games between them decide the winner.
- If they are still equal, they play 10 more games.

## Bot rules

- **Legal choices only.** The engine gives a list of legal choices. If a bot has an error or gives an illegal answer, the engine plays the first legal choice for that decision.
- **Crashes.** A crash is when the process of a bot stops, for example because it uses too much memory. The organizer then plays the game again from the start, with the same random numbers. A bot that crashes three times in one game loses that game.
- **Clock.** A bot has 25 seconds for each game. The time for a model answer does not count. When the clock is empty, the engine plays the first legal choice for the rest of the game.
- **File size.** The maximum size is 512 KB, in one file.
- **Python only.** Compiled code and other packages are not available.
- **Network.** A bot cannot use the network. It can use only the model calls below.
- **Notes.** A bot can keep notes from turn to turn. The notes do not stay for the next game.
- **Same result each time.** A game must have the same result when we replay it. The engine sets the seed for `random`. A replay uses the saved model answers.
- **Tools.** A bot can use the damage estimates and the simulator. The simulator guesses the hidden data.

## Model calls

Each bot has these calls in each game:

| Size | Calls | Maximum input for each call | Maximum output for each call |
|---|---|---|---|
| Large | 1 | 24,000 bytes, about 8,000 tokens | 4,000 tokens. This includes the thinking |
| Small | 3 | 12,000 bytes, about 4,000 tokens | 2,000 tokens. This includes the thinking |
| Jev | 5 | 12,000 bytes, about 4,000 tokens | One selection from a maximum of 255 options |

For each large or small call, your bot selects the company:

| Company | Large | Small |
|---|---|---|
| Anthropic | Claude Sonnet 5.6 | Claude Haiku 5.5 |
| OpenAI | GPT-6.2 Sol | GPT-6 Luna |
| Google | Gemini Helium | Gemini 2.5 Flash-Lite |

If a model is not available on the day of the cup, we use a different model from the same company at the same price.

A call can give no answer. This occurs if the model refuses, if a filter stops the text, or if the thinking uses all the output. The call is still used. Your bot must be able to continue without an answer.

## Dates

The last day for entries is Sunday, February 14, 2027, at 23:59 Mountain Time.

The organizer of the cup can also enter. The last day for the entry of the organizer is two weeks earlier: Sunday, January 31, 2027, at 23:59 Mountain Time. After that, the organizer cannot change it.

- Before that date, the organizer publishes the SHA-256 hashes of the bot file and the squad file in this section.
- After the cup, the organizer publishes the two files. Then each person can make sure that the hashes agree.
