# Getting started

[← README](../README.md) | [日本語](ja/getting-started.md)

Install Rexclaw, connect a model and make your first call.

## Desktop app

Grab `Rexclaw-<version>-win-setup.exe` from the
[latest release](https://github.com/Codemarchant/rexclaw/releases/latest)
and run it. Self-contained: no Python, Node or Docker needed
(Windows 10/11, 64-bit). It also has what the browser version can't offer:
the pop-out desktop mascot (ghost mode, tray controls, transcript window),
system-wide hotkeys and one-click VR / HTTPS device access.

- **Updates:** the installed app checks for a new version when it starts,
  and asks before it downloads and before it installs. The switch for that
  check is at the top of Settings, next to **Check for updates**.
- **No installer:** `-win.zip` is the same app as a folder: unzip, run
  `Rexclaw.exe`. To update it, download the new zip and replace the folder.
- Your data lives in `%APPDATA%\Rexclaw\data\`, apart from the app, so
  updating or uninstalling never touches it.
- **macOS 14+ (Apple Silicon):** `-mac-arm64.zip`, open `Rexclaw.app`, then
  **System Settings → Privacy & Security → Open Anyway** once.
- **Linux (x64):** `-linux-x64.tar.gz`, run `./Rexclaw`.

## From source

```bash
./run.sh        # Linux / macOS / WSL
run.bat         # Windows
```

First run sets everything up (Python venv, backend deps, frontend build) and
opens http://localhost:8990. After that it skips straight to launch.
Requirements: Python ≥ 3.10 and Node.js.

On Windows, the packaged app above is the easier path. `run.bat` is mainly
for development, or for running the browser version without the desktop
shell.

## Docker

```bash
git clone https://github.com/Codemarchant/rexclaw.git && cd rexclaw
docker compose up -d                          # → http://localhost:8990
docker compose pull && docker compose up -d   # update to the latest release
```

All state (settings, history, images) lives in the `/data` volume, so
updates never lose your data. To reach the app from phones, tablets or a
VR headset on your network, enable HTTPS mode in `docker-compose.yml`
(port mapping `"8990:8990"` + `REXCLAW_SSL=1` under `environment:`).
Details in [Using VR](vr.md).

An MCP server started by a command can only be added in Docker with
`REXCLAW_MCP_REMOTE_COMMANDS=1` under `environment:`. It lets anyone who
can reach the app run programs in the container, so set it only on a
network you trust.

## First run

Companions need somewhere to think and speak. Pick one:

- **Grok Realtime (the default, quickest):** **Settings → xAI connection**,
  **Sign in with Grok** to use a SuperGrok or X Premium subscription, or
  paste an xAI API key (grab one at [x.ai/api](https://x.ai/api)), then
  **Voice** → pick a companion → **Start**.
- **Another provider, or local models:** **Settings → Models & providers →
  Add connection**, build a voice setup from it and make it the default.
  Details in [Models & providers](providers.md).

> **Optional:** a decision model switches on the expressive face and head, and takes over
> the background gestures and group-call turn-taking with a read of every sentence. Pick one
> in **Settings → Decision model**: TypeSafe's hosted [Jev](https://typesafe.ai) on an API
> key (~250 ms a line, for a fraction of a penny an hour), another model over an API, or
> [Valen-Decision](https://huggingface.co/Valen-Team) as an optional download that runs on
> your own graphics card (the smallest size fits 8 GB beside the app; the larger, sharper
> sizes want 12 GB and up). Without one, gestures and turn-taking fall
> back to the xAI turn director (or, with no xAI key, to the quick model of the companion's
> voice setup brain) and the expressive face stays off.

**Tip:** when you come back, prefer **Resume last** over **Start**. Start opens a
brand-new session; Resume last continues the same conversation, on the Voice or the
Chat tab. Older turns are summarised and distilled into memories, so the thread
never outgrows the model's context.

**Tip:** the **Companions** tab edits any of the crew: prompt, voice, avatar, voice
setup and per-tool access. **New companion** starts you from a structured persona
template, and **Restore presets** brings back any of the originals you deleted.
