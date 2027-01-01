# Copyright 2026 Codemarchant
"""Portable export/import: avatar-pack zips and companion packages.

Two shareable artifacts, one shared codec:

  * Avatar pack zip — the existing "drop a folder into data/avatars/"
    convention, zipped: ``avatar.json`` + the pack's files, flat. Shared
    library references (``/user-assets/…``, another pack's ``/avatars/…``)
    are inlined into the zip and the manifest copy rewritten to plain
    filenames, so the pack is self-contained on any install. ``/assets/…``
    references are kept as-is — those ship with every copy of the app.

  * Companion package zip — ``manifest.json`` (format marker + what's
    included) + ``companion.json`` (agent settings, avatar referenced by
    pack_key/name) + optional ``memories.json`` (the rexclaw_memories
    format), ``sessions.json`` (transcripts), ``lore.json`` (the lore
    stories tagged with the companion — deduped by title on import, tags
    stay plain names) and ``avatar/…`` (an embedded avatar pack, same
    codec as above).

Everything travels by name — integer ids are database-local. Imports are
all-or-nothing: any invalid entry raises, the per-request connection rolls
back on close, and freshly written pack folders are removed.

Avatar imports go through the pack machinery (folder + avatar.json +
_scan_pack) rather than raw SQL — the boot-time scanner treats manifests as
the source of truth and would wipe or prune rows that have no folder.

Schema evolution: agent settings ride the routes.misc._AGENT_FIELDS whitelist
and avatar manifests are copied verbatim, so new fields there export/import
with no changes here. What DOES need a hand-edit in this file: new memories/
sessions columns (their field lists below), and any new manifest field that
references a FILE (add it to _iter_manifest_refs so shared-asset refs inline
into the zip). Importers read only the keys they know and missing keys take
DB defaults, so additive changes stay compatible in both directions — bump a
FILE_VERSION only for breaking shape changes. New heartbeat config columns
join _HEARTBEAT_PORTABLE_FIELDS by hand (state/FK columns stay out). Idle-
event settings (every idle_events* agent field) travel only when the export
asks for them and always land switched off - gated by prefix, so a new one
needs nothing here either.
"""
import json
import logging
import shutil
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from . import avatar_packs, idle_events, languages, lore_tools, memory_tools, portraits, reply_filter
from .db import ASSETS_DIR, FILES_DIR, utcnow
from .errors import UserError
from .pipeline import engines as pipeline_engines, setups as voice_setups

_logger = logging.getLogger(__name__)

COMPANION_FILE_FORMAT = "rexclaw_companion"
COMPANION_FILE_VERSION = 1
SESSIONS_FILE_FORMAT = "rexclaw_sessions"
SESSIONS_FILE_VERSION = 1
MEMORIES_FILE_FORMAT = "rexclaw_memories"
MEMORIES_FILE_VERSION = 1
LORE_FILE_FORMAT = "rexclaw_lore"
LORE_FILE_VERSION = 1
HEARTBEATS_FILE_FORMAT = "rexclaw_heartbeats"
HEARTBEATS_FILE_VERSION = 1

# Already-compressed formats are STORED (zipping a VRM buys ~nothing and
# costs real time at 100+ MB); everything else (json, text) deflates.
_STORED_EXTS = {".vrm", ".vrma", ".glb", ".gltf", ".png", ".jpg", ".jpeg", ".webp",
                ".mp4", ".webm", ".mp3", ".ogg", ".oga", ".opus", ".m4a", ".aac", ".flac"}
# Extra harmless files allowed inside an imported pack besides the media
# kinds the uploader accepts (community packs often carry a readme/license).
_PACK_EXTRA_EXTS = {".txt", ".md"}
MAX_IMPORT_TOTAL_BYTES = 2 * 1024 * 1024 * 1024

# Marker for "the memories entry names a companion this install doesn't have".
UNKNOWN_AGENT = object()


def _compress_type(name):
    return zipfile.ZIP_STORED if Path(name).suffix.lower() in _STORED_EXTS \
        else zipfile.ZIP_DEFLATED


def _writestr_json(zf, arcname, data):
    zf.writestr(arcname, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def _read_json(zf, arcname):
    try:
        data = json.loads(zf.read(arcname).decode("utf-8"))
    except KeyError:
        raise UserError(f"The zip is missing {arcname}.")
    except Exception as e:
        raise UserError(f"{arcname} is not valid JSON: {e}")
    if not isinstance(data, dict):
        raise UserError(f"{arcname} must be a JSON object.")
    return data


def _text(v):
    """Loose string coercion for imported values: None stays None, everything
    else becomes a (non-empty) string or None."""
    if v is None:
        return None
    return str(v) or None


# ---------------------------------------------------------------------------
# Memories — entry serialization + import loop, shared by the standalone
# memories file endpoints and the companion package.
# ---------------------------------------------------------------------------

def memory_entry(row, agent_name):
    """One memories-file entry from a DB row. ids and session provenance are
    dropped — they can't survive a transfer; the companion travels by name."""
    return {
        "agent": agent_name,  # None = global (all companions)
        "scope": row["scope"],
        "memory_type": row["memory_type"],
        "content": row["content"],
        "keywords": row["keywords"],
        "transcript": row["transcript"],
        "tags": row["tags"],
        "source": row["source"],
        "created_at": row["created_at"],
        "last_used_at": row["last_used_at"],
    }


def memories_payload_for_agent(con, agent_id, agent_name):
    rows = con.execute(
        "SELECT * FROM memories WHERE agent_id = ? ORDER BY created_at, id",
        (agent_id,),
    ).fetchall()
    return {
        "format": MEMORIES_FILE_FORMAT,
        "version": MEMORIES_FILE_VERSION,
        "exported_at": utcnow(),
        "memories": [memory_entry(r, agent_name) for r in rows],
    }


def check_memories_file(payload):
    """Format/version gate for a memories file (standalone or inside a
    companion package). Returns the entries list."""
    if payload.get("format") != MEMORIES_FILE_FORMAT:
        raise UserError("Not a rexclaw memories file.")
    if payload.get("version") != MEMORIES_FILE_VERSION:
        raise UserError("Unsupported memories file version.")
    entries = payload.get("memories")
    if not isinstance(entries, list):
        raise UserError("Invalid memories file: 'memories' must be a list.")
    return entries


def import_memory_entries(con, entries, resolve_agent_id):
    """Validate + insert memory entries. `resolve_agent_id(name_or_None)`
    returns the target agent id (None = global) or UNKNOWN_AGENT to skip the
    entry. Entries identical to an existing memory (same companion, type and
    content) are skipped as duplicates so re-importing is safe. Any invalid
    entry raises — the caller's connection rollback makes the import atomic.
    Returns (imported, duplicates, unknown_agent_names)."""
    imported = duplicates = 0
    unknown_agents = set()
    for i, entry in enumerate(entries):
        if not isinstance(entry, dict):
            raise UserError(f"Invalid memory entry #{i + 1}.")
        content = str(entry.get("content") or "").strip()
        if not content:
            raise UserError(f"Memory entry #{i + 1} has no content.")
        if len(content) > memory_tools.CONTENT_MAX_LEN:
            raise UserError(f"Memory entry #{i + 1} content is too long.")
        scope = entry.get("scope") or "recall"
        memory_type = entry.get("memory_type") or "fact"
        source = entry.get("source") or "user_explicit"
        if (scope not in ("core", "recall")
                or memory_type not in ("fact", "episode")
                or source not in ("user_explicit", "agent_inferred")):
            raise UserError(f"Memory entry #{i + 1} has an invalid scope, type or source.")

        agent_name = str(entry.get("agent") or "").strip()
        agent_id = resolve_agent_id(agent_name or None)
        if agent_id is UNKNOWN_AGENT:
            unknown_agents.add(agent_name)
            continue

        if con.execute(
            "SELECT 1 FROM memories WHERE agent_id IS ? AND memory_type = ? AND content = ?",
            (agent_id, memory_type, content),
        ).fetchone():
            duplicates += 1
            continue

        is_episode = memory_type == "episode"
        con.execute(
            "INSERT INTO memories (agent_id, scope, memory_type, content, keywords,"
            " transcript, tags, source, created_at, last_used_at)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                agent_id, scope, memory_type, content,
                (str(entry.get("keywords") or "").strip() or None) if is_episode else None,
                (str(entry.get("transcript") or "") or None) if is_episode else None,
                memory_tools._normalize_tags(entry.get("tags")),
                source,
                str(entry.get("created_at") or "") or utcnow(),
                str(entry.get("last_used_at") or "") or None,
            ),
        )
        imported += 1
    return imported, duplicates, unknown_agents


# ---------------------------------------------------------------------------
# Avatar pack ⇄ zip
# ---------------------------------------------------------------------------

def _iter_frame_refs(look):
    """A PNG look's extra frames (avatar_packs.PNG_FRAME_KEYS)."""
    frames = look.get("frames")
    if isinstance(frames, dict):
        for key in avatar_packs.PNG_FRAME_KEYS:
            yield frames, key


def _iter_manifest_refs(manifest):
    """Yield every (container, key) in the manifest whose value is a file
    reference — the fields the scanner resolves."""
    yield manifest, "vrm"
    yield from _iter_frame_refs(manifest)
    yield manifest, "vrma_idle"
    yield manifest, "motion_idle"
    for o in manifest.get("outfits") or []:
        if isinstance(o, dict):
            yield o, "vrm"
            yield from _iter_frame_refs(o)
    for g in manifest.get("gestures") or []:
        if isinstance(g, dict):
            yield g, "vrma"
            yield g, "partner_vrm"
            yield g, "partner_vrma"
    for b in manifest.get("backgrounds") or []:
        if isinstance(b, dict):
            yield b, "image"
            yield b, "video"
            yield b, "glb"
            yield b, "scene"
    for m in manifest.get("music") or []:
        if isinstance(m, dict):
            yield m, "file"
    for e in manifest.get("sound_effects") or []:
        if isinstance(e, dict):
            yield e, "file"


def manifest_local_files(manifest):
    """Filenames inside the pack folder that the manifest uses: its plain
    (pack-relative) file references, plus the portrait sidecars of the
    VRMs among them. Absolute refs (library / bundled) live elsewhere."""
    names = set()
    for container, key in _iter_manifest_refs(manifest):
        ref = container.get(key)
        if isinstance(ref, str) and ref and not ref.startswith("/"):
            names.add(ref)
            if ref.lower().endswith(avatar_packs.RENDERED_LOOK_EXTS):
                names.add(portraits.sidecar_path(Path(ref)).name)
                names.add(portraits.fullbody_sidecar_path(Path(ref)).name)
    return names


def _pack_dir_for(pack_key):
    if not isinstance(pack_key, str) or avatar_packs._KEY_RE.search(pack_key) \
            or pack_key in ("", ".", ".."):
        raise UserError("Invalid pack key.")
    for root in (avatar_packs.USER_PACKS_DIR, ASSETS_DIR / "avatars"):
        d = root / pack_key
        if (d / "avatar.json").is_file():
            return d
    raise UserError(f"Avatar pack {pack_key!r} not found.")


def _shared_ref_disk_path(ref):
    """Absolute-web-path manifest ref → disk Path, or None when it can't be
    resolved to an existing file inside a known root."""
    for prefix, root in (
        ("/user-assets/", avatar_packs.USER_ASSETS_DIR),
        ("/avatars/", avatar_packs.USER_PACKS_DIR),
        ("/assets/", ASSETS_DIR),
        ("/files/", FILES_DIR),            # sound-library music an avatar picked
    ):
        if ref.startswith(prefix):
            p = (root / ref[len(prefix):]).resolve()
            if root.resolve() in p.parents and p.is_file():
                return p
    return None


def _carry_background_music(manifest):
    """Backgrounds and playlists can name tracks (and backgrounds a
    playlist) from this install's music library (call_music.tracks /
    playlists), which the importing install may not have: copy those tracks
    into the exported manifest's own "music" list, and a library playlist
    into its "playlists", so everything travels with the pack (the files
    are inlined below like any shared ref)."""
    if manifest.get("music_library") is False:
        return
    own = {str(m.get("name") or "").strip().lower()
           for m in manifest.get("music") or [] if isinstance(m, dict)}
    lists = {str(p.get("name") or "").strip().lower()
             for p in manifest.get("playlists") or [] if isinstance(p, dict)}
    refs = {str(b.get("music")).strip() for b in manifest.get("backgrounds") or []
            if isinstance(b, dict) and b.get("music")}
    wanted = {r for r in refs if not r.startswith("playlist:")}
    wanted |= {str(t).strip() for p in manifest.get("playlists") or [] if isinstance(p, dict)
               for t in p.get("tracks") or []}
    wanted_lists = {r[len("playlist:"):] for r in refs if r.startswith("playlist:")}
    wanted_lists = {p for p in wanted_lists if p.lower() not in lists}
    wanted = {w for w in wanted if w and w.lower() not in own}
    if not wanted and not wanted_lists:
        return
    from . import call_music
    from .db import connect
    con = connect()
    try:
        library = {t["name"].lower(): t for t in call_music.library_tracks(con)}
        library_lists = {p["name"].lower(): p for p in call_music.library_playlists(con)}
    finally:
        con.close()
    for name in sorted(wanted_lists):
        p = library_lists.get(name.lower())
        if p:
            manifest.setdefault("playlists", []).append({"name": name, "tracks": p["tracks"]})
            wanted |= {t for t in p["tracks"] if t.lower() not in own}
    for name in sorted(wanted):
        t = library.get(name.lower())
        if t:
            manifest.setdefault("music", []).append({
                "name": name, "file": t["url"], "description": t["description"], "credit": t["credit"]})


def add_pack_to_zip(zf, pack_key, prefix=""):
    """Write a self-contained copy of the pack into an open zip under
    `prefix`: every file in the pack folder, plus user-local shared assets
    the manifest references (inlined, manifest rewritten to plain filenames).
    Bundled `/assets/…` references are kept — every install has them."""
    src = _pack_dir_for(pack_key)
    try:
        manifest = json.loads((src / "avatar.json").read_text(encoding="utf-8"))
    except Exception as e:
        raise UserError(f"avatar.json is unreadable: {e}")
    if not isinstance(manifest, dict):
        raise UserError("avatar.json must be a JSON object.")
    _carry_background_music(manifest)

    taken = {f.name for f in src.iterdir() if f.is_file() and f.name != "avatar.json"}
    inlined = {}
    for container, key in _iter_manifest_refs(manifest):
        ref = container.get(key)
        if not (isinstance(ref, str) and ref.startswith("/")) or ref.startswith("/assets/"):
            continue
        if ref in inlined:
            container[key] = inlined[ref]
            continue
        path = _shared_ref_disk_path(ref)
        if not path:
            _logger.warning("export %s: shared ref %s not found — kept as-is", pack_key, ref)
            continue
        name, i = path.name, 2
        while name in taken:
            name = f"{path.stem}-{i}{path.suffix}"
            i += 1
        taken.add(name)
        zf.write(path, f"{prefix}{name}", compress_type=_compress_type(name))
        inlined[ref] = name
        container[key] = name
        # A shared VRM's portrait sidecars live beside it; carry them along
        # under the (possibly renamed) stem so they still pair up after
        # import. Pack-local sidecars ride the folder copy below.
        if path.suffix.lower() in avatar_packs.RENDERED_LOOK_EXTS:
            new_stem = Path(name).stem
            for side in (portraits.sidecar_path(path), portraits.fullbody_sidecar_path(path)):
                if side.is_file():
                    side_name = side.name.replace(path.stem, new_stem, 1)
                    taken.add(side_name)
                    zf.write(side, f"{prefix}{side_name}", compress_type=_compress_type(side_name))

    # Only what the manifest uses travels: referenced files, the portrait
    # sidecars of referenced VRMs, and readme/licence text. Leftover uploads
    # (a replaced file, a removed background) stay behind — they would bloat
    # the zip, and one with an extension the importer rejects would make the
    # export impossible to import back.
    keep = manifest_local_files(manifest)
    for f in sorted(src.iterdir()):
        if f.is_file() and f.name != "avatar.json" and (
                f.name in keep or f.suffix.lower() in _PACK_EXTRA_EXTS):
            zf.write(f, f"{prefix}{f.name}", compress_type=_compress_type(f.name))
    _writestr_json(zf, f"{prefix}avatar.json", manifest)
    return manifest


def pack_prefix_in_zip(zf):
    """Locate avatar.json in a standalone pack zip: at the root, or inside a
    single wrapping folder (how zips of a pack folder naturally come out)."""
    names = set(zf.namelist())
    if "avatar.json" in names:
        return ""
    for p in sorted({n.split("/", 1)[0] for n in names if "/" in n}):
        if f"{p}/avatar.json" in names:
            return f"{p}/"
    raise UserError("Not an avatar pack: no avatar.json found in the zip.")


def import_pack_from_zip(con, zf, prefix="", name_override=None):
    """Extract the pack members under `prefix` into a new user pack, validate
    the manifest, and scan it into the DB. Does NOT commit — the caller does,
    so a companion import stays all-or-nothing. On any failure the freshly
    written folder is removed. Returns {pack_key, avatar_id, name}."""
    members = {}
    total = 0
    for info in zf.infolist():
        if info.is_dir() or "__MACOSX" in info.filename:
            continue
        name = info.filename
        if prefix:
            if not name.startswith(prefix):
                continue
            name = name[len(prefix):]
        elif "/" in name or "\\" in name:
            continue  # standalone pack zips are flat; stray nested files are noise
        # Flat basenames only — this is also the zip-slip guard (no '/', '..'
        # or absolute paths can survive it).
        if not name or name != Path(name).name or name.startswith("."):
            continue
        ext = avatar_packs.media_ext(name)
        allowed = avatar_packs.MEDIA_EXTS | _PACK_EXTRA_EXTS
        if name != "avatar.json" and ext not in allowed:
            raise UserError(f"Unsupported file in pack: {name}")
        if info.file_size > avatar_packs.MAX_UPLOAD_BYTES:
            raise UserError(f"{name} is too large ({info.file_size // (1024 * 1024)} MB). Max is 120 MB.")
        total += info.file_size
        if total > MAX_IMPORT_TOTAL_BYTES:
            raise UserError("The zip unpacks to more than 2 GB.")
        members[name] = info

    if "avatar.json" not in members:
        raise UserError("Not an avatar pack: no avatar.json found in the zip.")
    try:
        manifest = json.loads(zf.read(members.pop("avatar.json")).decode("utf-8"))
    except Exception as e:
        raise UserError(f"avatar.json is not valid JSON: {e}")
    if not isinstance(manifest, dict):
        raise UserError("avatar.json must be a JSON object.")

    name = str(name_override or manifest.get("name") or "avatar").strip() or "avatar"
    key = avatar_packs.allocate_pack_key(name)
    dest = avatar_packs.USER_PACKS_DIR / key
    dest.mkdir(parents=True, exist_ok=True)
    try:
        for fname, info in members.items():
            with zf.open(info) as srcf, open(dest / fname, "wb") as dstf:
                shutil.copyfileobj(srcf, dstf)
        manifest["name"] = name
        avatar_packs._validate_manifest(dest, manifest)
        (dest / "avatar.json").write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        avatar_id = avatar_packs._scan_pack(con, dest, "/avatars")
        if not avatar_id:
            raise UserError("The avatar pack failed to load after import.")
    except Exception:
        shutil.rmtree(dest, ignore_errors=True)
        raise
    return {"pack_key": key, "avatar_id": avatar_id, "name": name}


# ---------------------------------------------------------------------------
# Sessions ⇄ JSON
# ---------------------------------------------------------------------------

def sessions_payload_for_agent(con, agent_id):
    """All of the agent's sessions with their messages. Cross-references
    travel as list indexes (ids are database-local); xAI-side handles
    (response/item/call ids) are meaningless after transfer and dropped."""
    rows = con.execute(
        "SELECT * FROM sessions WHERE agent_id = ? ORDER BY id", (agent_id,),
    ).fetchall()
    session_idx = {r["id"]: i for i, r in enumerate(rows)}
    sessions = []
    for r in rows:
        msgs = con.execute(
            "SELECT * FROM messages WHERE session_id = ? ORDER BY sequence, id",
            (r["id"],),
        ).fetchall()
        msg_idx = {m["id"]: j for j, m in enumerate(msgs)}
        sessions.append({
            "name": r["name"],
            "mode": r["mode"],
            "origin": r["origin"],
            "started_at": r["started_at"],
            "ended_at": r["ended_at"],
            "last_active_at": r["last_active_at"],
            "summary": r["summary"],
            "title_generated": r["title_generated"],
            "total_input_tokens": r["total_input_tokens"],
            "total_output_tokens": r["total_output_tokens"],
            "call_parent": session_idx.get(r["call_parent_session_id"]),
            "delegate_parent": session_idx.get(r["delegate_parent_session_id"]),
            "messages": [
                {
                    "sequence": m["sequence"],
                    "role": m["role"],
                    "content": m["content"],
                    "speaker": m["speaker"],
                    "tool_name": m["tool_name"],
                    "tool_arguments_json": m["tool_arguments_json"],
                    "tool_result_json": m["tool_result_json"],
                    "is_summary_rollup": m["is_summary_rollup"],
                    "filtered": reply_filter.cut_of(m),
                    "summarized_into": msg_idx.get(m["is_summarized_into"]),
                    "created_at": m["created_at"],
                }
                for m in msgs
            ],
        })
    return {"format": SESSIONS_FILE_FORMAT, "version": SESSIONS_FILE_VERSION,
            "sessions": sessions}


def import_sessions(con, sessions, agent_id):
    """Insert exported sessions + messages under `agent_id`. Everything lands
    as state 'ended' — the xAI response chain can't survive a transfer, so an
    imported conversation is history to read (and text mode can resume it by
    replaying messages). Returns (session_count, message_count)."""
    if not isinstance(sessions, list):
        raise UserError("Invalid sessions file: 'sessions' must be a list.")
    new_ids = []
    message_count = 0
    for i, s in enumerate(sessions):
        if not isinstance(s, dict):
            raise UserError(f"Invalid session entry #{i + 1}.")
        mode = s.get("mode") if s.get("mode") in ("voice", "text") else "text"
        origin = s.get("origin") if s.get("origin") in ("manual", "delegated", "heartbeat") else "manual"
        cur = con.execute(
            "INSERT INTO sessions (name, agent_id, state, mode, origin, started_at,"
            " ended_at, last_active_at, summary, title_generated,"
            " total_input_tokens, total_output_tokens)"
            " VALUES (?, ?, 'ended', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                str(s.get("name") or f"Imported session {i + 1}"), agent_id, mode, origin,
                _text(s.get("started_at")), _text(s.get("ended_at")),
                _text(s.get("last_active_at")), _text(s.get("summary")),
                int(bool(s.get("title_generated", 1))),
                int(s.get("total_input_tokens") or 0), int(s.get("total_output_tokens") or 0),
            ),
        )
        new_ids.append(cur.lastrowid)
        messages = s.get("messages") or []
        if not isinstance(messages, list):
            raise UserError(f"Session #{i + 1}: 'messages' must be a list.")
        msg_ids = []
        for j, m in enumerate(messages):
            if not isinstance(m, dict):
                raise UserError(f"Invalid message in session #{i + 1}.")
            cur2 = con.execute(
                "INSERT INTO messages (session_id, sequence, role, content, speaker,"
                " tool_name, tool_arguments_json, tool_result_json, is_summary_rollup,"
                " filtered_json, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    new_ids[-1], int(m.get("sequence") or j), str(m.get("role") or "user"),
                    _text(m.get("content")), _text(m.get("speaker")), _text(m.get("tool_name")),
                    _text(m.get("tool_arguments_json")), _text(m.get("tool_result_json")),
                    int(bool(m.get("is_summary_rollup"))),
                    json.dumps(cut, ensure_ascii=False) if (cut := reply_filter.clean_cut(m.get("filtered"))) else None,
                    _text(m.get("created_at")),
                ),
            )
            msg_ids.append(cur2.lastrowid)
            message_count += 1
        for j, m in enumerate(messages):
            k = m.get("summarized_into")
            if isinstance(k, int) and 0 <= k < len(msg_ids) and k != j:
                con.execute("UPDATE messages SET is_summarized_into = ? WHERE id = ?",
                            (msg_ids[k], msg_ids[j]))
    for i, s in enumerate(sessions):
        for key, col in (("call_parent", "call_parent_session_id"),
                         ("delegate_parent", "delegate_parent_session_id")):
            k = s.get(key)
            if isinstance(k, int) and 0 <= k < len(new_ids) and k != i:
                con.execute(f"UPDATE sessions SET {col} = ? WHERE id = ?",
                            (new_ids[k], new_ids[i]))
    return len(new_ids), message_count


# ---------------------------------------------------------------------------
# Heartbeats ⇄ JSON
# ---------------------------------------------------------------------------

# The portable subset of a heartbeat row: configuration only. session_id is
# a database-local FK, run timestamps/past_due/last_error are state — none of
# it means anything on another install.
_HEARTBEAT_PORTABLE_FIELDS = (
    "name", "active", "prompt", "interval_number", "interval_unit",
    "mode", "session_strategy", "tools_enabled", "collapse_in_transcript",
    "trigger_mode", "notify",
)


def heartbeats_payload_for_agent(con, agent_id):
    rows = con.execute(
        "SELECT * FROM heartbeats WHERE agent_id = ? ORDER BY id", (agent_id,),
    ).fetchall()
    return {"format": HEARTBEATS_FILE_FORMAT, "version": HEARTBEATS_FILE_VERSION,
            "heartbeats": [{k: r[k] for k in _HEARTBEAT_PORTABLE_FIELDS}
                           for r in rows]}


def import_heartbeats(con, rows, agent_id):
    """Insert exported heartbeats under `agent_id`. Everything lands
    inactive regardless of the exported flag — an import must never start
    firing (or calling) on its own; the user reviews and activates each,
    which also recomputes next_run_at. Returns the count."""
    from . import heartbeat
    if not isinstance(rows, list):
        raise UserError("Invalid heartbeats file: 'heartbeats' must be a list.")
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    imported = 0
    for i, h in enumerate(rows):
        if not isinstance(h, dict):
            raise UserError(f"Invalid heartbeat entry #{i + 1}.")
        try:
            interval_number = max(1, int(h.get("interval_number") or 30))
        except (TypeError, ValueError):
            interval_number = 30
        unit = h.get("interval_unit")
        unit = unit if unit in heartbeat._INTERVAL_UNITS else "minutes"
        mode = h.get("mode") if h.get("mode") in heartbeat._MODES else "silent"
        strategy = h.get("session_strategy")
        if strategy not in heartbeat._SESSION_STRATEGIES:
            # Dev-era exports carried a persist_session flag instead.
            strategy = "persistent" if h.get("persist_session") else "isolated"
        if strategy == "fixed":
            # The chosen session doesn't travel — the closest portable
            # equivalent of "append to one specific thread" is a persistent
            # workspace of its own.
            strategy = "persistent"
        vals = {
            "agent_id": agent_id,
            "name": str(h.get("name") or ""),
            "active": 0,
            "prompt": str(h.get("prompt") or ""),
            "interval_number": interval_number,
            "interval_unit": unit,
            "mode": mode,
            "session_strategy": strategy,
            "collapse_in_transcript": 1 if h.get("collapse_in_transcript", 1) else 0,
            "trigger_mode": (h.get("trigger_mode")
                             if h.get("trigger_mode") in heartbeat._TRIGGERS and mode == "silent"
                             else "schedule"),
            "notify": 1 if h.get("notify") else 0,
            "next_run_at": heartbeat.compute_next_run(
                {"interval_number": interval_number, "interval_unit": unit}, now),
            "created_at": utcnow(),
        }
        cols = ", ".join(vals)
        marks = ", ".join("?" * len(vals))
        con.execute(f"INSERT INTO heartbeats ({cols}) VALUES ({marks})",
                    tuple(vals.values()))
        imported += 1
    return imported


# ---------------------------------------------------------------------------
# Companion package ⇄ zip
# ---------------------------------------------------------------------------

def _agent_portable_fields():
    """The agent save/duplicate whitelist minus avatar_id — the avatar link
    travels by pack_key/name instead — and singing_profile_id, voice_setup,
    coach_setup, pipeline_voice and speech_tag_guides: a Voice Lab model, and
    voice setups, voices and speech tags keyed by ids that only exist on this
    install. The setup, voices and tags travel by their settings and names
    instead (voice_setup_ref). tool_cooldowns stays behind too: the waits are
    this user's own limits, not part of the companion. Imported lazily:
    routes.misc imports this module at load time."""
    from .routes.misc import _AGENT_FIELDS
    return tuple(k for k in _AGENT_FIELDS
                 if k not in ("avatar_id", "singing_profile_id", "voice_setup", "coach_setup",
                              "pipeline_voice", "speech_tag_guides", "tool_cooldowns"))


def _json_map(text):
    try:
        value = json.loads(text or "{}")
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def _connection_fields(kind):
    """A connection kind's portable fields — all but its secrets (API keys)
    — or None when the kind isn't loaded here."""
    entry = pipeline_engines.kinds().get(kind)
    if not entry or kind == voice_setups.XAI:
        return None
    return [f for f in entry["fields"] if f.kind != "secret"]


def _connection_values(fields, settings):
    settings = settings if isinstance(settings, dict) else {}
    return {f.key: pipeline_engines.coerce(f, settings.get(f.key, f.default)) for f in fields}


def voice_setup_ref(con, agent):
    """A companion's voice setup, and its voice and speech tags on each
    voice connection: {'kind': 'default' | 'realtime' | 'setup', 'name':
    the setup's, 'stages': its stages as stored (kind 'setup'),
    'connections': {ref: {'name', 'kind', 'settings'}} for every connection
    the setup and voices use, 'voices': [{'ref', 'connection': its name,
    'engine': its kind, 'voice', 'tags'}]}. A connection's settings leave
    out its API key (every secret field), so the importer can match or
    rebuild the setup but never gets the key."""
    choice = (agent["voice_setup"] or "").strip()
    ref = {"kind": "default", "name": None}
    stage_refs = []
    if choice == voice_setups.REALTIME:
        ref["kind"] = "realtime"
    elif choice:
        row = con.execute("SELECT name, stages FROM voice_setups WHERE id = ?", (choice,)).fetchone()
        if row:
            stages = voice_setups._json(row["stages"])
            ref = {"kind": "setup", "name": row["name"], "stages": stages}
            stage_refs = [s["connection"] for s in stages.values()
                          if isinstance(s, dict) and "connection" in s]
    voices, tags = _json_map(agent["pipeline_voice"]), _json_map(agent["speech_tag_guides"])
    connections = voice_setups._connections(con)
    ref["voices"] = []
    for conn_id in dict.fromkeys([*voices, *tags]):
        conn = connections.get(voice_setups._conn_id(conn_id))
        voice, text = str(voices.get(conn_id) or "").strip(), str(tags.get(conn_id) or "").strip()
        if conn and (voice or text):
            ref["voices"].append({"ref": str(conn["id"]), "connection": conn["name"],
                                  "engine": conn["kind"], "voice": voice, "tags": text})
    ref["connections"] = {}
    for conn_id in [*stage_refs, *(v["ref"] for v in ref["voices"])]:
        conn = connections.get(voice_setups._conn_id(conn_id))
        fields = _connection_fields(conn["kind"]) if conn else None
        if fields is not None:
            ref["connections"][str(conn["id"])] = {
                "name": conn["name"], "kind": conn["kind"],
                "settings": _connection_values(fields, conn["settings"])}
    return ref


def _match_connection(con, desc):
    """The id of a connection here with the same kind and settings as an
    exported one (API key aside), preferring the same name; None if none."""
    fields = _connection_fields(desc.get("kind")) if isinstance(desc, dict) else None
    if fields is None:
        return None
    want = _connection_values(fields, desc.get("settings"))
    same = [c for c in voice_setups._connections(con).values()
            if not c.get("builtin") and c["kind"] == desc["kind"]
            and _connection_values(fields, c["settings"]) == want]
    match = next((c for c in same if c["name"] == desc.get("name")), same[0] if same else None)
    return match["id"] if match else None


def _setup_shape(stages, connections):
    """A setup's stages with every default filled in, for comparing two
    setups field by field."""
    shape = {"turn": pipeline_engines.with_defaults(pipeline_engines.TURN_FIELDS, stages.get("turn"))}
    for stage in (*pipeline_engines.STAGES, pipeline_engines.REALTIME, pipeline_engines.TEXT_LLM):
        saved = stages.get(stage)
        conn = connections.get(voice_setups._conn_id(saved.get("connection"))) \
            if isinstance(saved, dict) else None
        cls = pipeline_engines.engine_for(stage, conn["kind"]) if conn else None
        shape[stage] = (conn["id"], pipeline_engines.with_defaults(pipeline_engines.setup_fields(cls), saved)) \
            if cls else None
    return shape


def _link_setup(con, ref, linked, added):
    """The id (as stored on agents.voice_setup) of the setup here that
    matches an exported one field by field — its connections matched by
    kind and settings, API keys aside — else a new copy of it, adding the
    connections it needs without their keys (their names go to `added`).
    Packages from before setups travelled with their stages match by name
    only. '' when nothing matches or can be built."""
    name = str(ref.get("name") or "").strip()
    stages = ref.get("stages")
    described = ref.get("connections") if isinstance(ref.get("connections"), dict) else {}
    if isinstance(stages, dict):
        stages = {k: s for k, s in stages.items()
                  if k in (*pipeline_engines.STAGES, pipeline_engines.REALTIME, pipeline_engines.TEXT_LLM, "turn")
                  and isinstance(s, dict)}
        needed = {str(s["connection"]) for k, s in stages.items() if k != "turn" and "connection" in s}
        missing = needed - linked.keys()
        if all(_connection_fields((described.get(r) or {}).get("kind")) is not None for r in missing):
            for r in missing:
                desc = described[r]
                fields = _connection_fields(desc["kind"])
                values = _connection_values(fields, desc.get("settings"))
                stored = {f.key: values[f.key] for f in fields if values[f.key] != f.default}
                linked[r] = con.execute(
                    "INSERT INTO voice_connections (name, kind, settings) VALUES (?, ?, ?)",
                    (str(desc.get("name") or desc["kind"]), desc["kind"], json.dumps(stored))).lastrowid
                if any(f.kind == "secret" for f in pipeline_engines.kinds()[desc["kind"]]["fields"]):
                    added.append(str(desc.get("name") or desc["kind"]))
            here = {k: ({**s, "connection": linked[str(s["connection"])]} if "connection" in s else s)
                    for k, s in stages.items()}
            connections = voice_setups._connections(con)
            want = _setup_shape(here, connections)
            rows = con.execute("SELECT id, name, stages FROM voice_setups "
                               "ORDER BY name != ?, sequence, id", (name,)).fetchall()
            for row in rows:
                if _setup_shape(voice_setups._json(row["stages"]), connections) == want:
                    return str(row["id"])
            taken = {row["name"] for row in rows}
            name = name or "Voice setup"
            candidate, n = name, 1
            while candidate in taken:
                candidate, n = f"{name} - Imported{f' {n}' if n > 1 else ''}", n + 1
            return str(con.execute("INSERT INTO voice_setups (name, stages) VALUES (?, ?)",
                                   (candidate, json.dumps(here))).lastrowid)
    if name:
        row = con.execute("SELECT id FROM voice_setups WHERE name = ? ORDER BY sequence, id",
                          (name,)).fetchone()
        return str(row["id"]) if row else ""
    return ""


def link_voice_setup(con, ref):
    """(voice_setup, pipeline_voice, speech_tag_guides, added) for an
    imported companion from its voice_setup_ref: the matching setup here,
    or a copy of it (_link_setup), and each voice and tag text on the
    matching connection here — same kind and settings, else the same engine
    and name, or the only one of that engine. `added` names the connections
    created that still need an API key. Whatever has no match is left out —
    the companion then uses the app's default setup and that setup's
    default voice."""
    added = []
    if not isinstance(ref, dict):
        return "", "", "", added
    described = ref.get("connections") if isinstance(ref.get("connections"), dict) else {}
    linked = {key: key for key in voice_setups.BUILTIN}
    for key, desc in described.items():
        found = _match_connection(con, desc)
        if found is not None:
            linked[str(key)] = found
    setup = ""
    if ref.get("kind") == "realtime":
        setup = voice_setups.REALTIME
    elif ref.get("kind") == "setup":
        setup = _link_setup(con, ref, linked, added)
    connections = [c for c in voice_setups._connections(con).values() if not c.get("builtin")]
    voices, tags = {}, {}
    for v in ref.get("voices") or []:
        if not isinstance(v, dict):
            continue
        match_id = linked.get(str(v.get("ref")))
        if match_id is None:
            same_engine = [c for c in connections if c["kind"] == v.get("engine")]
            match = next((c for c in same_engine if c["name"] == v.get("connection")),
                         same_engine[0] if len(same_engine) == 1 else None)
            match_id = match["id"] if match else None
        if match_id is None:
            continue
        for found, key in ((voices, "voice"), (tags, "tags")):
            text = str(v.get(key) or "").strip()
            if text:
                found.setdefault(str(match_id), text)
    return setup, json.dumps(voices) if voices else "", json.dumps(tags) if tags else "", added


def _idle_event_fields():
    """The companion's idle-event settings - every idle_events* field, so a
    new one is covered without touching this file."""
    return tuple(k for k in _agent_portable_fields() if k.startswith("idle_events"))


def export_companion_zip(con, agent_id, out_path, *,
                         include_memories, include_sessions, include_avatar,
                         include_lore=True, include_heartbeats=False,
                         include_idle_events=False):
    """Build the companion package at out_path. Returns the agent's name."""
    agent = con.execute("SELECT * FROM agents WHERE id = ?", (agent_id,)).fetchone()
    if not agent:
        raise UserError("Companion not found.")
    avatar = None
    if agent["avatar_id"]:
        avatar = con.execute(
            "SELECT pack_key, name, vrm_path FROM avatars WHERE id = ?", (agent["avatar_id"],),
        ).fetchone()
    include_avatar = bool(include_avatar and avatar and avatar["pack_key"])

    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        _writestr_json(zf, "manifest.json", {
            "format": COMPANION_FILE_FORMAT,
            "version": COMPANION_FILE_VERSION,
            "exported_at": utcnow(),
            "name": agent["name"],
            "includes": {
                "memories": bool(include_memories),
                "sessions": bool(include_sessions),
                "avatar": include_avatar,
                "lore": bool(include_lore),
                "heartbeats": bool(include_heartbeats),
                "idle_events": bool(include_idle_events),
            },
        })
        # Idle events are off by default too, like heartbeats: silence and
        # stream-chat prompts are usually the user's own routines (and the
        # importer lands them switched off regardless).
        skip = () if include_idle_events else _idle_event_fields()
        agent_out = {k: agent[k] for k in _agent_portable_fields() if k not in skip}
        if agent_out.get("character_settings"):
            # The characters' voice setup is an id on this install (like the
            # companion's own voice_setup): left out, so they follow the
            # companion's setup there. Their brain pick and voices travel.
            from .look_tools import character_settings, settings_json
            portable = character_settings(agent_out)
            portable.pop("voice_setup", None)
            agent_out["character_settings"] = settings_json(portable)
        _writestr_json(zf, "companion.json", {
            "agent": agent_out,
            "avatar": {"pack_key": avatar["pack_key"], "name": avatar["name"]} if avatar else None,
            "voice_setup": voice_setup_ref(con, agent),
        })
        if include_memories:
            _writestr_json(zf, "memories.json",
                           memories_payload_for_agent(con, agent_id, agent["name"]))
        if include_sessions:
            _writestr_json(zf, "sessions.json", sessions_payload_for_agent(con, agent_id))
        # Off by default: heartbeat prompts are often personal routines, and
        # a package that starts firing scheduled prompts on import would be
        # a surprise (the importer lands them inactive regardless).
        if include_heartbeats:
            _writestr_json(zf, "heartbeats.json", heartbeats_payload_for_agent(con, agent_id))
        # Lore stories tagged with this companion - companion-defining
        # content, like the prompt, so on by default; the toggle exists
        # because a story tagged with several companions would otherwise
        # travel with each of them. Character tags stay plain names; a
        # destination without those companions just keeps them in the array.
        lore = lore_tools.list_entries(con, agent["name"]) if include_lore else []
        if lore:
            _writestr_json(zf, "lore.json", {
                "format": LORE_FILE_FORMAT,
                "version": LORE_FILE_VERSION,
                "stories": [{"title": e["title"], "description": e["description"],
                             "characters": e["characters"], "tags": e["tags"],
                             "story": e["story"], "sequence": e["sequence"]}
                            for e in lore],
            })
        if include_avatar:
            add_pack_to_zip(zf, avatar["pack_key"], prefix="avatar/")
        # A face for the package before it's even imported (shared zips get
        # looked at). Derived from the VRM, so the importer ignores it.
        portrait = portraits.portrait_file(avatar["vrm_path"]) if avatar else None
        if portrait:
            zf.write(portrait, "portrait.jpg")
    return agent["name"]


def check_lore_file(payload):
    """Format/version gate for a lore file (standalone or inside a
    companion package)."""
    if payload.get("format") != LORE_FILE_FORMAT:
        raise UserError("Not a rexclaw lore file.")
    if payload.get("version") != LORE_FILE_VERSION:
        raise UserError("Unsupported lore file version.")
    stories = payload.get("stories")
    if not isinstance(stories, list):
        raise UserError("Invalid lore file: 'stories' must be a list.")
    return stories


def import_lore_entries(con, stories, renamed_to=None):
    """Insert lore stories from a companion package. Dedupe by title
    (case-insensitive): an install importing two companions that share a
    story gets one copy. `renamed_to` = the imported companion's name when
    its own was taken here: its stories then come in as the copy's own -
    new rows tagged with that name only, titles already here included - so
    the companion it collided with, and anyone sharing its stories, is left
    exactly as it was. Returns (imported, duplicates)."""
    imported = duplicates = 0
    languages.install(con)
    for entry in stories or []:
        if not isinstance(entry, dict):
            continue
        title = str(entry.get("title") or "").strip()
        story = str(entry.get("story") or "").strip()
        if not title or not story:
            continue
        characters = entry.get("characters")
        if renamed_to:
            characters = [renamed_to]
        elif con.execute(
                "SELECT 1 FROM lore_entries WHERE unicode_fold(title) = unicode_fold(?)",
                (title,)).fetchone():
            duplicates += 1
            continue
        lore_tools.save_entry(con, {
            "title": title,
            "description": entry.get("description"),
            "characters": characters,
            "tags": entry.get("tags"),
            "story": story,
            "sequence": entry.get("sequence"),
        })
        imported += 1
    return imported, duplicates


def import_companion_zip(con, zip_path):
    """Import a companion package: create the agent (renamed if the name is
    taken), import the embedded avatar pack (or re-link an existing avatar by
    pack_key/name), then memories and sessions — all forced onto the new
    agent. All-or-nothing; returns a summary dict."""
    created_pack_dir = None
    try:
        with zipfile.ZipFile(zip_path) as zf:
            names = set(zf.namelist())
            manifest = _read_json(zf, "manifest.json")
            if manifest.get("format") != COMPANION_FILE_FORMAT:
                raise UserError("Not a rexclaw companion file.")
            if manifest.get("version") != COMPANION_FILE_VERSION:
                raise UserError("Unsupported companion file version.")
            companion = _read_json(zf, "companion.json")
            agent_data = companion.get("agent")
            if not isinstance(agent_data, dict):
                raise UserError("Invalid companion file: missing agent settings.")
            vals = {k: agent_data[k] for k in _agent_portable_fields() if k in agent_data}
            # Idle events land switched off, like heartbeats land inactive:
            # an imported companion must never start nudging (or reading
            # stream chat) in calls on its own - the list is there to review.
            if "idle_events_enabled" in vals:
                vals["idle_events_enabled"] = 0
            # A simulated-chat event names a chat by its id on the install
            # it came from; here that id is nothing, or some other chat. A
            # silent injection without one reads live stream chat instead,
            # so one that read a simulated chat lands switched off.
            if "idle_events" in vals:
                vals["idle_events"] = idle_events.events_json(
                    [{**e, "chat_sim": None,
                      "active": e["active"] and not (e["type"] == "silent_chat" and e["chat_sim"])}
                     for e in idle_events.clean_events(vals["idle_events"])])
            # The conversation coach too: its rules send the call to a
            # second model and put thoughts in the companion's head, which
            # the person importing has to switch on themselves.
            if "coach_enabled" in vals:
                vals["coach_enabled"] = 0
            # And the tools that act outside the app, for someone else's
            # prompt: a shell on this computer, the user's OpenClaw agent.
            for flag in ("enable_local_tasks", "enable_openclaw"):
                if flag in vals:
                    vals[flag] = 0
            name = str(vals.get("name") or "").strip()
            if not name or not str(vals.get("system_prompt") or "").strip():
                raise UserError("Companion file has no name or system prompt.")

            def taken(candidate):
                return con.execute(
                    "SELECT 1 FROM agents WHERE name = ?", (candidate,),
                ).fetchone()

            packaged_name = name
            if taken(name):
                candidate, n = f"{name} - Imported", 2
                while taken(candidate):
                    candidate, n = f"{name} - Imported {n}", n + 1
                name = candidate
            vals["name"] = name

            avatar_ref = companion.get("avatar") or {}
            avatar_result = None
            avatar_id = None
            if any(n.startswith("avatar/") for n in names):
                avatar_result = import_pack_from_zip(
                    con, zf, prefix="avatar/",
                    name_override=avatar_ref.get("name"))
                created_pack_dir = avatar_packs.USER_PACKS_DIR / avatar_result["pack_key"]
                avatar_id = avatar_result["avatar_id"]
            elif avatar_ref:
                # Package built without the avatar — re-link one already here.
                row = None
                if avatar_ref.get("pack_key"):
                    row = con.execute("SELECT id FROM avatars WHERE pack_key = ?",
                                      (avatar_ref["pack_key"],)).fetchone()
                if not row and avatar_ref.get("name"):
                    row = con.execute("SELECT id FROM avatars WHERE name = ?",
                                      (avatar_ref["name"],)).fetchone()
                avatar_id = row["id"] if row else None
            vals["avatar_id"] = avatar_id
            vals["voice_setup"], vals["pipeline_voice"], vals["speech_tag_guides"], keys_needed = \
                link_voice_setup(con, companion.get("voice_setup"))

            cols = ", ".join(vals)
            marks = ", ".join("?" * len(vals))
            cur = con.execute(f"INSERT INTO agents ({cols}) VALUES ({marks})",
                              tuple(vals.values()))
            new_agent_id = cur.lastrowid

            memories_imported = memory_duplicates = 0
            if "memories.json" in names:
                entries = check_memories_file(_read_json(zf, "memories.json"))
                memories_imported, memory_duplicates, _ = import_memory_entries(
                    con, entries, lambda _name: new_agent_id)

            sessions_imported = messages_imported = 0
            if "sessions.json" in names:
                data = _read_json(zf, "sessions.json")
                if data.get("format") != SESSIONS_FILE_FORMAT \
                        or data.get("version") != SESSIONS_FILE_VERSION:
                    raise UserError("Unsupported sessions file in the companion package.")
                sessions_imported, messages_imported = import_sessions(
                    con, data.get("sessions"), new_agent_id)

            lore_imported = lore_duplicates = 0
            if "lore.json" in names:
                data = _read_json(zf, "lore.json")
                if data.get("format") != LORE_FILE_FORMAT \
                        or data.get("version") != LORE_FILE_VERSION:
                    raise UserError("Unsupported lore file in the companion package.")
                lore_imported, lore_duplicates = import_lore_entries(
                    con, data.get("stories"),
                    renamed_to=name if name != packaged_name else None)

            heartbeats_imported = 0
            if "heartbeats.json" in names:
                data = _read_json(zf, "heartbeats.json")
                if data.get("format") != HEARTBEATS_FILE_FORMAT \
                        or data.get("version") != HEARTBEATS_FILE_VERSION:
                    raise UserError("Unsupported heartbeats file in the companion package.")
                heartbeats_imported = import_heartbeats(
                    con, data.get("heartbeats"), new_agent_id)

        con.commit()
        return {
            "ok": True,
            "id": new_agent_id,
            "name": name,
            "lore_imported": lore_imported,
            "lore_duplicates": lore_duplicates,
            "avatar": ({"pack_key": avatar_result["pack_key"], "name": avatar_result["name"]}
                       if avatar_result else None),
            "memories_imported": memories_imported,
            "memory_duplicates": memory_duplicates,
            "sessions_imported": sessions_imported,
            "messages_imported": messages_imported,
            "heartbeats_imported": heartbeats_imported,
            "voice_keys_needed": keys_needed,
        }
    except zipfile.BadZipFile:
        raise UserError("Not a zip file.")
    except Exception:
        if created_pack_dir:
            shutil.rmtree(created_pack_dir, ignore_errors=True)
        raise
