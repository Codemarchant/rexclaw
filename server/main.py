# Copyright 2026 Codemarchant
"""FastAPI app: API routes + static assets + built-SPA serving.

Dev:   uvicorn server.main:app --reload   (+ `npm run dev` in web/ — the Vite
       dev server proxies /api, /assets and /files here)
Prod:  npm run build in web/, then this app serves web/dist directly.
"""
import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import call_music, decision_local, face_tracking, heartbeat, local_models, memory_vectors, parent_watch, plugins, venice_gen
from .avatar_packs import USER_ASSETS_DIR, USER_PACKS_DIR, scan_packs
from .db import ASSETS_DIR, FILES_DIR, connect, get_config, init_db
from .errors import UserError
from .routes import (audio, avatars, chat_sim, extensions, face_tracking as face_tracking_routes, games,
                     heartbeats, homework, live_chat, manga, minecraft, misc, music, neural_motion, pipeline, songs,
                     sound_effects, text, voice, voicelab)
from .lore_seeds import seed_lore_if_empty
from .seeds import migrate_default_outfit_sections, seed_if_empty

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
_logger = logging.getLogger(__name__)

WEB_DIST = Path(__file__).resolve().parent.parent / "web" / "dist"

app = FastAPI(title="Rexclaw Companions", docs_url=None, redoc_url=None)


class _NoCrossSiteWrites:
    """Turns down a request that changes something when the browser says
    another website sent it (Sec-Fetch-Site: cross-site, which a page can't
    forge). The app has no login, so without this any page open in the
    user's browser could drive it. The app's own pages are same-origin
    wherever they are served from - the desktop window, a phone or headset
    on the LAN, a reverse proxy - and anything that isn't a browser sends
    no such header, so neither is touched."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if (scope["type"] == "http" and scope["method"] not in ("GET", "HEAD", "OPTIONS")
                and dict(scope["headers"]).get(b"sec-fetch-site") == b"cross-site"):
            refusal = JSONResponse(status_code=403, content={"error": {
                "message": "This request came from another website and was not carried out."}})
            await refusal(scope, receive, send)
            return
        await self.inner(scope, receive, send)


app.add_middleware(_NoCrossSiteWrites)


@app.exception_handler(UserError)
async def user_error_handler(request: Request, exc: UserError):
    # Shape matches what the frontend rpc helper expects: {error: {message}}.
    return JSONResponse(
        status_code=getattr(exc, "status_code", 400),
        content={"error": {"message": str(exc)}},
    )


@app.on_event("startup")
def startup():
    # Desktop shell only: die with the Electron process that spawned us.
    parent_watch.start_if_configured()
    init_db()
    con = connect()
    try:
        # Packs first, agent seeding second — the preset agents link to the
        # bundled packs by pack_key. Re-scanning every boot also picks up
        # manifest edits and freshly dropped packs in data/avatars/.
        scan_packs(con)
        seed_if_empty(con)
        seed_lore_if_empty(con)
        # After the scan: moves legacy "## Default outfit" prompt sections
        # onto the avatar record (no-op once every prompt is clean).
        migrate_default_outfit_sections(con)
        config = get_config(con)
        games_port = config['games_neuro_port']
        # The local decision model, when it is the chosen one: loads in
        # its own process, nothing waits for it.
        decision_local.apply(config)
        # Where the on-screen avatar's face tracking comes from; nothing is
        # sent until a page asks for it.
        face_tracking.link.set_host(config['face_tracking_host'])
    finally:
        con.close()
    # The Neuro API's own port, when switched on in the Games tab.
    games.apply_listener(games_port)
    # Daemon thread; opens its own DB connection per tick. Its first pass
    # flags schedules missed while the server was off as past-due. Only
    # spins up when active heartbeats exist — activating one later starts
    # it lazily from the save route.
    heartbeat.start_scheduler_if_needed()
    # Daemon thread embedding recall memories for meaning search (catches
    # up on any without a current vector; no-op without the bundled model).
    memory_vectors.start()
    # Music downloaded for past calls only (call_music.fetch without keep).
    call_music.clear_call_downloads()
    # With a Venice key set, read its video model list in the background so
    # the first session's create_video already offers the picked models'
    # own lengths and shapes (session building never waits for it).
    with_key = connect()
    try:
        if get_config(with_key)['venice_api_key']:
            venice_gen.models('video', wait=False)
    finally:
        with_key.close()
    plugins.emit('startup')
    _logger.info("Rexclaw Companions server ready.")


@app.on_event("shutdown")
def shutdown():
    plugins.emit('shutdown')
    games.stop_listener()
    decision_local.stop()
    local_models.stop_all()


app.include_router(voice.router)
app.include_router(pipeline.router)
app.include_router(text.router)
app.include_router(misc.router)
app.include_router(heartbeats.router)
app.include_router(avatars.router)
app.include_router(minecraft.router)
app.include_router(games.router)
app.include_router(live_chat.router)
app.include_router(chat_sim.router)
app.include_router(audio.router)
app.include_router(songs.router)
app.include_router(music.router)
app.include_router(sound_effects.router)
app.include_router(voicelab.router)
app.include_router(manga.router)
app.include_router(extensions.router)
app.include_router(neural_motion.router)
app.include_router(face_tracking_routes.router)
app.include_router(homework.router)
# Extensions (data/plugins/ and listed folders) add their routes, pages and
# tools here: after the app's own routes, before the SPA catch-all below.
plugins.load_all(app)

# Bundled VRM/VRMA/GLB assets + generated/uploaded files + user avatar packs.
app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
FILES_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/files", StaticFiles(directory=str(FILES_DIR)), name="files")
USER_PACKS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/avatars", StaticFiles(directory=str(USER_PACKS_DIR)), name="avatars")
# Shared user asset library (data/assets) — drop a GLB/VRMA/image/VRM here
# once and reference it from every avatar pack as /user-assets/<name>.
USER_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/user-assets", StaticFiles(directory=str(USER_ASSETS_DIR)), name="user-assets")

# Built SPA (production). In dev the Vite server owns the page instead.
if WEB_DIST.is_dir():
    # Vite emits hashed bundles under dist/app-assets (renamed from the
    # default `assets/` to avoid colliding with the VRM/VRMA/GLB mount).
    app.mount("/app-assets", StaticFiles(directory=str(WEB_DIST / "app-assets")), name="app-assets")

    @app.get("/{full_path:path}")
    async def spa(full_path: str, request: Request):
        candidate = WEB_DIST / full_path
        if full_path and candidate.is_file():
            # Unhashed, like index.html: the games' modules and the three.js
            # they share. Heuristically cached, an update left Rexmaw Raids
            # running an old water.js against the new three.js. no-cache has
            # the browser ask each load; an unchanged file is answered with an
            # empty 304 (FileResponse alone, unlike StaticFiles, resends it).
            resp = FileResponse(candidate, stat_result=candidate.stat(),
                                headers={"Cache-Control": "no-cache"})
            etag = resp.headers.get("etag")
            if etag and etag in request.headers.get("if-none-match", ""):
                return Response(status_code=304, headers={"ETag": etag, "Cache-Control": "no-cache"})
            return resp
        # index.html must revalidate on every load: it's the unhashed entry
        # that names the hashed bundles. Without this, Chromium's heuristic
        # caching (10% of time-since-Last-Modified, no revalidation) can pin
        # a client — the Electron shell especially, which nobody force-
        # reloads — to a months-old bundle after an update. The hashed
        # /app-assets files themselves stay cacheable: their names change
        # when their content does.
        return FileResponse(WEB_DIST / "index.html",
                            headers={"Cache-Control": "no-cache"})


def run():
    """Console-script entry point: `rexclaw`.

    REXCLAW_HOST widens the bind address (Docker / LAN hub use — the compose
    file sets 0.0.0.0). Default stays loopback-only: the app has no
    authentication, so anyone who can reach the port can talk on your xAI
    key. REXCLAW_PORT mirrors what run.sh/run.bat already honour.
    """
    import os
    import uvicorn
    from .tls import resolve_ssl
    host = os.environ.get("REXCLAW_HOST", "127.0.0.1")
    try:
        port = int(os.environ.get("REXCLAW_PORT", "8990"))
    except ValueError:
        port = 8990
    ssl = resolve_ssl()
    if ssl and host == "127.0.0.1":
        # HTTPS exists to reach the app from another device (headset browser
        # needs a secure origin for WebXR/mic) — loopback-only defeats that.
        # Bind stays explicit because the app has no authentication.
        _logger.info("HTTPS is on but the bind is loopback-only — set "
                     "REXCLAW_HOST=0.0.0.0 to reach it from a headset/LAN")
    uvicorn.run("server.main:app", host=host, port=port, **ssl)


if __name__ == "__main__":
    run()
