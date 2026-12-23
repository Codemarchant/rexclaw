# Development

[← README](../README.md) | [日本語](ja/development.md)

Run from source, find your way around the code, and write extensions.

```
server/   FastAPI + SQLite backend       → edit, restart (or uvicorn --reload)
web/src/  React + Vite frontend          → edit, then npm run build
desktop/  Electron shell (desktop app)   → npm start; packaging in desktop/README.md
data/     your DB, images, avatar packs  → just data, nothing to build
```

- Hot-reload frontend dev: `cd web && npm run dev` → http://localhost:5990
  (the uvicorn backend **must be running too**: Vite proxies `/api`,
  `/assets` and `/files` to port 8990).
- IDE debug configurations (PyCharm): run `debug_server.py` instead of the
  uvicorn CLI.
- The database is plain SQLite at `data/rexclaw.sqlite3`. Open it with any
  client (PyCharm's Database panel, DB Browser for SQLite, `sqlite3`).

## Architecture

```
browser ── WebSocket ──► xAI / OpenAI Realtime   (speech-to-speech calls: direct, short-lived token)
browser ── WebSocket ──► FastAPI :8990           (voice setups: speech to text → brain → voice)
browser ── fetch ──────► FastAPI :8990           (sessions, memory, imagine, config)
FastAPI ── HTTP(S) ────► your providers, or model servers on this machine
FastAPI ── SQLite + local files                  (data/rexclaw.sqlite3, data/files/)
```

## Extensions

Add your own companion tools without touching the app's code: an extension is
a folder with a `plugin.json` and an `__init__.py`, placed in `data/plugins/`
or in a folder listed under Settings → Extensions. Extensions load when the
app starts and run with its full access, so only use ones you trust.

```python
# data/plugins/dice/plugin.json: {"id": "dice", "name": "Dice", "rexclaw_api": 1}
import random

def setup(api):
    api.add_companion_toggle('Dice roller')           # a switch in each companion's Tools
    api.add_tools(
        lambda con, agent, surface, origin: [{         # surface: 'voice' or 'text'
            'type': 'function', 'name': 'roll_dice', 'description': 'Roll an N-sided die.',
            'parameters': {'type': 'object', 'properties': {'sides': {'type': 'integer'}}}}],
        lambda name, args, ctx: {'result': random.randint(1, int(args.get('sides') or 6))})
```

To keep an extension working across updates, use only the `api` calls; the
app's own modules can change. The full list (routes, a page, events,
recording-script directives, voice engines, games) is in `server/plugins.py`.
