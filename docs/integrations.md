# Games and integrations

[← README](../README.md) | [日本語](ja/integrations.md)

Give companions new tools and play games together.

## MCP connections

Give a companion extra tools from MCP servers: **Companions → Edit → MCP
connections → Add connection**. They work with any brain, on calls and in
text chat.

- **A server at a URL**: enter its name and URL. Press **Sign in** if it
  asks you to sign in, or fill in **Bearer token** if it takes a fixed one.
- **A server started by a command**: switch **Server** to its JSON config
  and paste the entry from the server's instructions, for example
  `{ "time": { "command": "uvx", "args": ["mcp-server-time"] } }`. It runs
  on your computer with your user's rights, so only add servers you trust.

**Test** lists a server's tools.

## Minecraft bot

Your companion can join your Minecraft (Java Edition) world as its own
player: you direct them by voice, they play for real, and they react aloud
to what happens. The bot runs as a sidecar process next to the game. It
isn't part of the desktop app download, so run it from a source checkout (Node 22+):

```bash
cd game_integrations/minecraft
npm ci          # first time, and after every update
node index.js --port <lan port> --username <YourCompanionsName>
```

It joins worlds up to Minecraft 26.1.2; the guide linked below has a way to
try newer ones. Besides mining, crafting, building and fighting, they can
farm, breed animals, fish, brew potions, trade with villagers, enchant and
repair gear, put up signs and stand guard over you.

Then enable **Minecraft bot** for a companion (Companions → Edit) and set it
up on the **Games** tab: your in-game name, and where the bot's planner runs
(Grok, OpenAI, Claude or a local server). Full setup, configuration,
architecture and safety notes:
**[game_integrations/minecraft/README.md](../game_integrations/minecraft/README.md)**.

## Games (Neuro API)

Rexclaw speaks the **[Neuro API](https://github.com/VedalAI/neuro-sdk)**,
the open protocol behind Neuro-sama's game integrations. Any game or mod
built on it can be played by a companion, who makes the moves while talking
them through with you on a call. It suits turn-based games (card games,
deck-builders, board games, roguelikes, visual novels). Fast action games
don't work, since each move takes the model a second or more.

Integrations are mods you install into the game. Official ones:
[Slay the Spire 2](https://github.com/VedalAI/neuro-sts2),
[Inscryption](https://github.com/VedalAI/neuro-inscryption),
[Buckshot Roulette](https://github.com/VedalAI/neuro-buckshotroulette-reference),
[Hollow Knight](https://github.com/VedalAI/neuro-hollow-knight),
[Pokémon Platinum](https://github.com/VedalAI/neuro-pokemon-platinum).
Community mods are listed in the
[Neuro SDK README](https://github.com/VedalAI/neuro-sdk#community-maintained).

1. Switch on **Games** for a companion (Companions → Edit → Tools).
2. Point the game at `ws://localhost:8990/game`, usually through the
   `NEURO_SDK_WS_URL` environment variable. For mods that expect Neuro's
   default address, tick **Also listen on ws://localhost:8000** on the
   **Games** tab.
3. Start a call with that companion and play. Off a call, the mod waits for
   you, unless the Games tab lets the companion play on in a chat.

**Built in:** Rexmaw Raids (3D day and night missions: you aim the Rexmaw's
guns, your companion takes your orders and navigates the dark), Broadside! (a 3D cannon
duel), chess, heads-up Hold'em, Connect Four, Liar's Dice, Blackjack, Crazy
Eights, Walk the Plank, Rock Paper Scissors and Tic-Tac-Toe, in the Games tab
library, with the crew chiming in in their own voices.

**Your own games:** a game is a folder with a `game.json`; extensions can
add their own or connect one with `api.connect_game()`. See
[web/public/games/README.md](../web/public/games/README.md). If the server is
reachable from other machines, set `REXCLAW_GAMES_TOKEN` and add
`?token=<it>` to the address.
