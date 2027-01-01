<div align="center">

<h1>Rexclaw Companions</h1>

<h3>Anime companions that live on your computer and talk back.</h3>

Real-time voice, a memory that lasts, and a face that reacts to what you say.<br>
Run them on Grok, OpenAI, Claude or Gemini, or keep everything on your own machine.

English | [日本語](docs/README.ja-JP.md)

[![Latest release](https://img.shields.io/github/v/release/Codemarchant/rexclaw?label=release&color=e0483e)](https://github.com/Codemarchant/rexclaw/releases/latest)
[![Windows, macOS and Linux](https://img.shields.io/badge/runs%20on-Windows%20%7C%20macOS%20%7C%20Linux-2b6e73)](docs/getting-started.md)
[![MIT licence](https://img.shields.io/badge/licence-MIT-4b5c8a)](LICENSE)

**[Download for Windows](https://github.com/Codemarchant/rexclaw/releases/latest)** · [macOS](https://github.com/Codemarchant/rexclaw/releases/latest) · [Linux](https://github.com/Codemarchant/rexclaw/releases/latest) · [Docker](docs/getting-started.md#docker) · [Documentation](#documentation)

<img src="docs/media/crew.webp" width="100%" alt="Ara, Eve, Rex, Sal and Leo talking in their own homes, switching between their 3D and 2D looks." />

<sub>Ara, Eve, Rex, Sal and Leo come with the app, in 3D and in 2D. Filmed live in Rexclaw.</sub>

</div>

Pick someone, press **Start** and talk. You can interrupt them, show them your
screen, or bring a second companion into the call. They'll remember it next
week, and if you give them a schedule they might ring you first.

It's free and open source, and your conversations are saved in a file on your
own disk.

## Faces that follow the conversation

<img src="docs/media/faces.webp" width="100%" alt="2D close-ups changing expression: star eyes and hearts, a flustered squeeze, dizzy spirals, a scowl and a gasp." />

Lips move with the voice, hands move with the sentence, and the face changes
with what's being said. Every look can be tuned expression by expression, with a
live preview, until it feels right to you. The expressive face runs on a small
decision model that you [switch on in Settings](docs/getting-started.md#first-run).

## Places to spend time together

<table>
<tr>
<td width="50%"><img src="docs/media/scenes.webp" width="100%" alt="A slow look around the opera house, Ara's café, Rex's cabin, Eve's room and Sal's hut." /></td>
<td width="50%"><img src="docs/media/styles.webp" width="100%" alt="Ara's café repainted live as oil, watercolour, manga ink, risograph and pixel art." /></td>
</tr>
<tr>
<td valign="top"><b>Visit them at home.</b> Everyone has a place of their own that you can walk around, or load a 3D scene you made. In a VR headset you can stand in it with them.</td>
<td valign="top"><b>Repaint the whole scene.</b> Oil, watercolour, manga ink, risograph or pixel art, live while you talk. Add rain, snow or cherry petals to suit the mood.</td>
</tr>
</table>

On the desktop app they can also leave the window. Pop your companion out and
they'll float over your other apps, or wander along the bottom of your screen
between calls.

## Meet the crew

| Companion | Who they are |
|---|---|
| **Eve** | Junior researcher, heavily caffeinated. Reacts first, answers second, and gets properly excited about a good find. |
| **Ara** | Warm, patient, big-sister energy. The calm voice at the end of a long day. |
| **Rex** | Half lobster, half pirate, all quartermaster. Calls you Captain and sings when the books balance. |
| **Sal** | A philosophical frog who knows they're software and is fine with it. Comfortable with silence. |
| **Leo** | Veteran stage manager. Dignified, composed, and never late to a cue. |

Change anything about them, or start from an empty page and write your own.

## Get started

**1. Install it.** Download the
[latest release](https://github.com/Codemarchant/rexclaw/releases/latest) and
run it. You don't need Python, Node or Docker.

| System | File |
|---|---|
| Windows 10 or 11 | `Rexclaw-<version>-win-setup.exe` |
| macOS 14 or later, Apple Silicon | `Rexclaw-<version>-mac-arm64.zip` |
| Linux x64 | `Rexclaw-<version>-linux-x64.tar.gz` |

**2. Give them a voice.** Choose one:

| If you want | You need | Where to set it up |
|---|---|---|
| The quickest start | A SuperGrok or X Premium subscription, or an xAI API key from [x.ai/api](https://x.ai/api) | **Settings → xAI connection**, then **Sign in with Grok** or paste the key |
| OpenAI, Claude, Gemini, ElevenLabs, Fish Audio and others | An API key from that provider | **Settings → Models & providers → Add connection** |
| Everything on your own computer | One download button, or your own LM Studio or Ollama. No key. | The same page, under **This computer**, with help in the [local models guide](docs/local-models.md) |

**3. Say hello.** Open **Voice**, pick a companion and press **Start**. Next
time, press **Resume last** to carry on the same conversation.

Rexclaw costs nothing. You pay your provider for what you use, and local models
are free. One thing to know: Grok Realtime on an API key bills for as long as the
call is open, at about $0.05 to $0.08 a minute, so hang up when you're done.
[More on costs](docs/providers.md#costs).

<details>
<summary><b>Run it from source or with Docker</b></summary>

From source, with Python 3.10 or later and Node.js:

```bash
git clone https://github.com/Codemarchant/rexclaw.git && cd rexclaw
./run.sh        # Linux, macOS or WSL
run.bat         # Windows
```

With Docker:

```bash
git clone https://github.com/Codemarchant/rexclaw.git && cd rexclaw
docker compose up -d
```

Either way, open http://localhost:8990.

</details>

## What you can do with them

**Talk however suits you.** Start with a wake phrase like "hey Eve", carry on by
text, and pick it up by voice later. Add more companions to a call and they'll
talk to each other too.

**Get things done.** They can search the web, look at your screen, work through
documents, make images and video, and use your own
[MCP servers](docs/integrations.md#mcp-connections).

**Play.** Chess, poker, pirate raids and more are built in. They can also join
your [Minecraft world](docs/integrations.md#minecraft-bot) or play
[games with Neuro-sama support](docs/integrations.md#games-neuro-api), such as
Slay the Spire 2.

**Put on a show.** They sing karaoke, record voice messages, turn your chats into
manga pages, and read your Twitch or YouTube chat while you stream.

Most extras are switched on per companion, so you only get what you ask for. The
[full feature list](docs/features.md) covers the rest.

## Make them yours

Bring a character from [VRoid Studio](https://vroid.com/en/studio), a converted
VRChat avatar, a rigged 2D drawing made with
[Iki](https://github.com/zeikar/iki), or a single picture. Give them outfits,
gestures and a home, then export the whole companion as one file to share. The
[avatar guide](docs/avatars.md) shows you how.

## Documentation

| Guide | What's in it |
|---|---|
| [Getting started](docs/getting-started.md) | Installing, updating, Docker and your first call |
| [Models, providers and costs](docs/providers.md) | Voice setups, image and video engines, what things cost |
| [Local models](docs/local-models.md) | Running everything on your own computer |
| [Features](docs/features.md) | Everything it does, in one place |
| [Avatars](docs/avatars.md) | 3D and 2D characters, outfits, sharing |
| [VR, phones and tablets](docs/vr.md) | Headsets, and calls from other devices |
| [Games and integrations](docs/integrations.md) | MCP, Minecraft and the Neuro API |
| [Development](docs/development.md) | Building from source, architecture, extensions |

## Get involved

Found a bug, or have an idea? [Open an issue](https://github.com/Codemarchant/rexclaw/issues).
If Rexclaw made your desk a little less lonely, you can
[buy me a coffee](https://buymeacoffee.com/codemarchant).

Running Odoo? [RexClaw Companions for Odoo](https://apps.odoo.com/apps/modules/19.0/odoo_rexclaw_companions)
puts the crew inside your business software.

## Licence

The code is [MIT](LICENSE). The bundled body motion model is free for
non-commercial use under
[its own licence](server/neural_motion/models/neural_model/LICENSE-MODEL.md).
Rexclaw builds on a lot of good open source work, listed in the
[credits](docs/credits.md).
