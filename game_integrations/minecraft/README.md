# Rexclaw Minecraft bot

Your companion joins your Minecraft world as its own player and plays for
real — mining, crafting, building, following you — while you direct them by
voice through Rexclaw. The prompting treats the game body and the voice as
one person: you're not operating a bot, your companion is *in there*.

## Quick start

Requirements: Node 22+, a Minecraft **Java Edition** world on a version
mineflayer supports (currently up to 26.1.2; see
[Newer Minecraft versions](#newer-minecraft-versions) for 26.2 and later),
and a running Rexclaw server.

```bash
cd game_integrations/minecraft
npm ci
node index.js --port 65000 --username Ara
```

Run `npm ci` again after updating Rexclaw. Not `npm install`: the bot
patches some of its libraries, and changed patches only go onto a fresh copy
of them, which is what `npm ci` puts in place.

The easiest target is a LAN world: open your single-player world to LAN and
pass the port Minecraft prints — **it changes every time the world is
opened**. Set `--username` to your companion's name so the character in the
world is them.

Then, in Rexclaw: enable **Minecraft bot** for the companion (Companions →
Edit), and set your own in-game username under **Games → Minecraft bot**
so the bot treats your orders as its user's. The `minecraft_command` /
`minecraft_status` tools appear only in calls started while the sidecar is
connected.

## Newer Minecraft versions

Support for a new Minecraft release has to arrive in mineflayer first. Today
that ends at 26.1.2: 26.2, 26.3 and 26.4 worlds are refused, with a message
that names the newest version that works. Two ways round it:

- **Play on a supported version.** In the Minecraft launcher, create an
  installation pinned to 26.1.2 and make a new world with it. Don't open a
  world from a newer version in an older one; it can be damaged.
- **Put [ViaProxy](https://github.com/ViaVersion/ViaProxy) in between.** It
  is a separate Java program that translates between versions, and lists
  servers up to 26.4.1. Run its jar, enter your world's address
  (`127.0.0.1:<lan port>`) and version, and press **Start**. Then point the
  bot at the address ViaProxy displays instead of at the world, on a version
  the bot knows:

  ```bash
  node index.js --host 127.0.0.1 --port <ViaProxy's port> --version 26.1 --username Ara
  ```

  We have not tested this route. Things added after 26.1 reach the bot as
  the nearest older equivalent, so it may misjudge them.

## Configuration

CLI flags (matching env vars in parentheses), all optional:

| Flag | Default | |
|---|---|---|
| `--host` | `127.0.0.1` | Minecraft server host (`MC_HOST`) |
| `--port` | `25565` | Minecraft server port (`MC_PORT`) |
| `--username` | `Rex` | In-game name — use your companion's (`MC_USERNAME`) |
| `--auth` | `offline` | `microsoft` for online-mode servers, needs a real account (`MC_AUTH`) |
| `--version` | auto | Pin a Minecraft version (`MC_VERSION`) |
| `--rexclaw` | `ws://127.0.0.1:8990/ws/minecraft` | Rexclaw server link (`REXCLAW_WS`); `wss://` is auto-negotiated when the server runs in headset-HTTPS mode |
| `--token` | none | Shared secret (`REXCLAW_MC_TOKEN`) — required only when the server sets the same env var |

Run the sidecar on the same machine as the game (from WSL, `127.0.0.1` does
not reach a Windows-hosted world — use Windows for both).

When the Rexclaw server is reachable beyond localhost (Docker/LAN), set
`REXCLAW_MC_TOKEN=<secret>` on the server and pass the same value with
`--token` here — the WebSocket carries the bot brain's API key, and the token
stops anyone else on the network from opening it.

## How it works

The sidecar connects to the game via [mineflayer](https://github.com/PrismarineJS/mineflayer)
(a protocol-level Minecraft client — the server sees a real player) and to
Rexclaw over WebSocket. Directives from your companion wake the bot's own
brain — a text model (Games → Minecraft bot: Grok on your xAI key, or an
OpenAI, Claude or local connection from Settings → Models & providers) that answers
each event with a small JavaScript plan, executed in a sandbox against a
skill library (pathfinding, mining, crafting + a recursive recipe planner,
smelting, brewing, chests, farming, breeding, fishing, villager trading,
enchanting, anvil and smithing table, buckets, boats and minecarts, combat,
guarding you, building blocks, signs, torches, armor, sleeping) with
an ASCII map for spatial reasoning. A reflex layer underneath keeps the
bot alive without spending model calls: it eats when hungry, fights back
when a hostile mob lands a hit, and flees at low health.
Highlights travel back and are spoken by your companion; the voice call
never carries game ticks, so long jobs cost cheap text-model calls, not
call minutes. There is no command queue: a new directive always replaces
the current task, cleanly aborting whatever the bot is doing mid-action —
so "stop and follow me" takes effect at once. Sequences belong inside one
directive ("mine 16 iron, then come back to me"), which the bot plays out
as a single goal.

Two brain models are configured (Games → Minecraft bot): the fast
default, and a stronger reasoning model for hard tasks. The companion picks
the strong one per directive (`hard_model` flag — building, long crafting
chains), and any task escalates to it automatically after a failed attempt,
so the fast model's broken plans don't get retried by the fast model.

Long tasks are managed as state, not chat history (lessons from
[mindcraft](https://github.com/mindcraft-bots/mindcraft)): the current
directive is injected into every planning turn as a standing goal, a
given-up task parks in the bot's memory so "keep going" resumes it, and
turns that fail *after* real progress don't burn the give-up budget — the
full failing script is echoed back for repair instead. Construction uses ready-made designs (`designs/`: a dirt shelter, wood and
stone huts, a large house) whose generic materials become whatever the bot
is carrying — a spruce hut when it chopped spruce. The chosen design becomes
a blueprint, and each turn diffs it against the live world and places only
what's missing, so an interrupted build resumes exactly where it stopped.
Custom structures can still be described by hand in the same shape. Memory and the active
goal persist to `brain_state.json`, so even killing the sidecar mid-build
loses nothing — on the next spawn the bot checks the world and carries on.
A stuck watchdog aborts any travel-type action that has gone nowhere for
20 seconds with a diagnosable error, instead of letting a wedged path
silently burn the script budget.

Walking somewhere never breaks your beds, chests, signs or workstations, and
walls of planks, bricks or glass are only dug through when there is no
reasonable way round (a bot shut in still has to get out). Asked to collect
planks or cobblestone, it makes them or takes them from the wild instead of
from a building. It notices the world around it too — someone
joining, a gift thrown to it, rain, nightfall, a whisper — and carries that
into its next decision without spending a model call on each event.

What it cannot do: steer a boat or a horse (it can ride along with you),
fly with an elytra, fight other players, or use the loom, cartography table,
stonecutter and beacon.

## Tests

`npm test` runs every suite in `test/` — each one a plain script with no
framework or extra dependencies, exercising the brain's harness logic
(interrupts, goal/plan state, failure budgets, the abort-check rewriter)
and the skill library's logic (blueprint diffing, position shapes, farming,
chests, handing items over) against mocks. They need no Minecraft server and no API key.

The skills that actually touch mineflayer are covered only by mocks — those
meet reality on a live server.

## Safety

The bot executes model-generated scripts in your world with no confirmation
prompts — griefing-capable by construction. Keep it to your own worlds and
servers where a rogue `dig` is a funny story, not a problem.

## Credits

The architecture — an event-driven brain that writes JavaScript plans
against a skill library, with interrupt/error-burst/no-action guards — is
modeled on the Minecraft integration of [Project AIRI](https://github.com/moeru-ai/airi)
(`integrations/minecraft`), MIT License, Copyright (c) 2024-PRESENT Neko
Ayaka and contributors. Portions of this sidecar are ported or adapted from
that codebase under the same license.

The library fixes in `patches/` (pathfinding, containers, item pickup,
melee, climbing; applied by patch-package during `npm ci`) derive from
[Mindcraft](https://github.com/mindcraft-bots/mindcraft)'s (MIT, Copyright
(c) 2024 Kolby Nottingham), and several skills follow its versions: farming,
digging down, villager trades, step-by-step crafting and the storage room
check. The building designs in `designs/*.json` are Mindcraft's
construction schematics (`src/agent/npc/construction`), used verbatim under
the same license. Built on the
[PrismarineJS](https://github.com/PrismarineJS) family (mineflayer,
mineflayer-pathfinder, and friends).
