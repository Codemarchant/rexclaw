# Copyright 2026 Codemarchant
"""Settings + memories + agent management routes for the standalone UI."""
import base64
import html
import json
import logging
import os
import re
import shutil
import tarfile
import tempfile
import threading
import uuid
import zipfile
from pathlib import Path
from urllib.parse import urlparse

from fastapi import APIRouter, Body, Depends, File, Form, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse
from starlette.background import BackgroundTask

from .. import avatar_packs, coach, decision_local, face_tracking, heartbeat, homework, idle_events, jev, local_gen, local_mcp, local_models, local_tools, look_tools, lore_tools, memory_tools, memory_vectors, minecraft_tools, openclaw_tools, portraits, reply_filter, seeds, store, text_to_vrma, tool_cooldowns, transfer, venice_gen, xai_client, xai_oauth
from ..db import ASSETS_DIR, FILES_DIR, get_config, shipped_column_defaults, utcnow
from ..pipeline import engines as pipeline_engines, setups as voice_setups, smart_turn
from ..wake_models import WAKE_MODELS
from ..errors import AccessError, UserError
from . import games as games_routes
from .common import db_con

_logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")


def _app_version():
    """The release this server is, for Settings to show. pyproject.toml sits
    beside server/ in every run mode (the repo, the Docker image, the
    desktop app's bundle); None if it cannot be read."""
    try:
        text = (Path(__file__).resolve().parents[2] / "pyproject.toml").read_text(encoding="utf-8")
    except OSError:
        return None
    found = re.search(r'^version\s*=\s*"([^"]+)"', text, re.M)
    return found.group(1) if found else None


# Config columns the settings UI may read/write. The API key is write-only
# from the UI's perspective — reads return a masked placeholder.
_CONFIG_FIELDS = (
    "enabled", "xai_realtime_url", "xai_client_secrets_url", "xai_responses_url",
    "xai_files_url", "xai_images_url", "xai_images_edits_url", "xai_videos_url",
    "xai_tts_url",
    "xai_model", "default_voice_setup", "text_model", "summary_model", "director_model", "imagine_model",
    "imagine_video_model", "imagine_video_edit_model", "imagine_quality",
    "imagine_resolution",
    "multi_agent_model", "multi_agent_effort",
    "delegate_fast_model",
    "imagine_image_backend", "imagine_video_backend", "imagine_background_backend",
    "local_gen_url",
    "local_gen_image_workflow", "local_gen_image_edit_workflow",
    "local_gen_video_workflow", "local_gen_video_i2v_workflow",
    "venice_image_model", "venice_image_edit_model", "venice_video_model",
    "venice_video_i2v_model", "venice_video_ref_model", "venice_video_edit_model",
    "venice_video_extend_model",
    "gesture_gen_enabled", "gesture_gen_url", "gesture_gen_engine", "gesture_gen_planner",
    "gesture_gen_speed", "gesture_gen_model",
    "default_agent_id", "user_display_name", "include_user_name_in_prompt",
    "user_avatar_id", "user_avatar_outfit",
    "onscreen_avatar_id", "onscreen_avatar_outfit", "face_tracking_host",
    "summary_threshold_tokens", "summary_threshold_tokens_text",
    "summary_keep_recent_messages",
    "replay_rollup_enabled", "replay_rollup_keep_recent",
    "call_inactivity_minutes", "group_chain_turns", "hotkeys_json", "hotkeys_global_enabled",
    "wake_word_enabled", "wake_word_language",
    "local_task_workdir",
    "openclaw_url", "openclaw_agent", "openclaw_uses",
    "minecraft_brain_model", "minecraft_brain_model_hard", "minecraft_master", "minecraft_brain_connection",
    "games_neuro_port", "games_default_agent_id", "games_offcall_mode",
    "live_chat_twitch_channel", "live_chat_youtube_video",
    "live_chat_ignored_users", "live_chat_blocked_words",
    "live_chat_filter_enabled", "live_chat_filters",
    "transcript_display_limit", "heartbeat_notifications",
    "transcript_retention_days", "file_default_expiry_seconds",
    "speech_gestures", "idle_fidgets", "fidget_interval",
    "gesture_zoom_out", "tool_animations", "face_director", "jev_model", "live_memory_mode",
    "decision_provider", "decision_api_url", "decision_api_model", "decision_local_device",
    "decision_local_model",
    "live_memory_cooldown_seconds", "text_max_searches", "delegate_max_searches",
    "xai_max_turns",
    "summary_max_words", "summary_consolidate_words",
)

_AGENT_FIELDS = (
    "name", "active", "sequence", "provider", "voice", "voice_speed",
    "voice_setup", "pipeline_voice", "text_brain",
    "system_prompt", "avatar_id",
    "reasoning_effort", "transcription_keyterms",
    "enable_code_execution", "enable_gesture_emotion_tools",
    "enable_lore_tool", "expression_style", "speech_tag_style", "speech_tag_guides",
    "enable_web_search", "enable_x_search", "enable_grok_imagine_tools", "enable_capture_tools",
    "enable_point_tool", "enable_cross_companion_imagine",
    "enable_memory_tools", "core_memory_cap",
    "enable_affection_tool", "affection_animations", "affection_animation_min_delta",
    "affection_score", "affection_rules",
    "affection_max_score", "affection_level_count", "affection_max_delta",
    "affection_max_delta_major",
    "enable_call_agents_tool", "when_to_call_description",
    "enable_companion_texting", "texting_tools_enabled",
    "enable_delegate_tool", "enable_multi_agent_delegation",
    "enable_local_tasks", "enable_openclaw", "enable_minecraft", "enable_games", "enable_gesture_gen", "enable_move_tool",
    "enable_voicemail", "enable_voicemail_downloads", "enable_background_music",
    "enable_background_music_downloads", "enable_sound_effects", "enable_songs", "singing_profile_id", "extension_tools",
    "enable_homework", "homework_style", "homework_off",
    "enable_end_call_tool", "wake_phrase", "wake_action",
    "time_aware_resume", "speaks_first",
    "idle_events_enabled", "idle_events_min_seconds", "idle_events_max_seconds",
    "idle_events_max_unanswered", "idle_events",
    "coach_enabled", "coach_setup", "coach_rules", "coach_moments", "coach_tools",
    "coach_gap",
    "reply_filter_enabled", "reply_filter_message", "reply_filters",
    "tool_cooldowns",
    "enable_create_character", "auto_generated", "character_settings", "enable_create_outfit",
)


@router.post("/config/get")
def config_get(payload: dict = Body(default={}), con=Depends(db_con)):
    row = con.execute("SELECT * FROM config WHERE id = 1").fetchone()
    out = {k: row[k] for k in _CONFIG_FIELDS}
    out["app_version"] = _app_version()
    out["has_api_key"] = bool(row["xai_api_key"])
    out["api_key_hint"] = (
        f"…{row['xai_api_key'][-4:]}" if row["xai_api_key"] and len(row["xai_api_key"]) > 8 else None
    )
    out["xai_oauth"] = xai_oauth.status(row)
    # The ComfyUI auth header is a pod password / API key: write-only from
    # the UI, same as the xAI key.
    out["has_local_gen_auth"] = bool(row["local_gen_auth_header"])
    # So is the Venice AI key.
    out["has_venice_api_key"] = bool(row["venice_api_key"])
    # The Text-To-VRMA access token: write-only too.
    out["has_gesture_gen_token"] = bool(row["gesture_gen_token"])
    # The OpenClaw Gateway token: write-only too.
    out["has_openclaw_token"] = bool(row["openclaw_token"])
    # The TypeSafe (Jev) API key: write-only too.
    out["has_typesafe_api_key"] = bool(row["typesafe_api_key"])
    # So is the key of another decision model server. Whether the chosen
    # decision model can be asked at all, and whether it finds things on a
    # screenshot (Jev only), is what the features that need one show.
    out["has_decision_api_key"] = bool(row["decision_api_key"])
    out["decision_ready"] = jev.ready(row)
    out["decision_can_box"] = jev.can_box(row)
    # The YouTube Data API key (live chat): write-only too.
    out["has_youtube_api_key"] = bool(row["live_chat_youtube_api_key"])
    # Voice connections and setups (API keys masked to "saved" flags) and
    # every engine's field descriptions to draw them.
    voice = voice_setups.public(con)
    out["voice_connections"] = voice["connections"]
    out["voice_setups"] = voice["setups"]
    out["voice_catalog"] = pipeline_engines.catalog()
    out["smart_turn_available"] = smart_turn.available()
    out["spend_today_usd"] = row["spend_today_usd"]
    out["spend_lifetime_usd"] = row["spend_lifetime_usd"]
    out["user_photo_url"] = row["user_photo_path"] or None
    # Live PATH lookup (not persisted): lets the settings UI show whether
    # local_task can actually be offered on this machine.
    out["local_task_cli_path"] = local_tools.grok_binary()
    # Live sidecar probe (not persisted): same role for the Minecraft bot.
    out["minecraft_connected"] = minecraft_tools.connected()
    # Connections its planner can use (OpenAI-compatible or Claude, from
    # Models & providers), for the Game integrations tab's picker.
    out["minecraft_brain_connections"] = [
        {"id": str(r["id"]), "name": r["name"], "kind": r["kind"]}
        for r in con.execute("SELECT id, name, kind FROM voice_connections "
                             "WHERE kind IN ('openai', 'openai_cloud', 'anthropic') ORDER BY sequence, id")]
    return out


@router.post("/config/set")
def config_set(payload: dict = Body(default={}), con=Depends(db_con)):
    updates = {k: payload[k] for k in _CONFIG_FIELDS if k in payload}
    if 'live_memory_mode' in updates and updates['live_memory_mode'] not in ('off', 'on'):
        raise UserError('Invalid live memory mode.')
    if 'live_chat_filters' in updates:
        updates['live_chat_filters'] = reply_filter.filters_json(updates['live_chat_filters'])
    if 'live_chat_filter_enabled' in updates:
        updates['live_chat_filter_enabled'] = 1 if updates['live_chat_filter_enabled'] else 0
    # Voice connections + setups: replaced wholesale by the page's lists.
    # New setups arrive with temporary ids, so the default is resolved
    # after they have rows.
    if isinstance(payload.get("voice_setups"), list) and isinstance(payload.get("voice_connections"), list):
        try:
            ids = voice_setups.save(con, {"connections": payload["voice_connections"],
                                          "setups": payload["voice_setups"]})
        except ValueError as e:
            raise UserError(f'Models & providers: a JSON field is not valid JSON ({e}).')
        if "default_voice_setup" in payload:
            updates["default_voice_setup"] = voice_setups.default_choice(con, ids, payload["default_voice_setup"])
    elif "default_voice_setup" in updates:
        updates["default_voice_setup"] = voice_setups.default_choice(con, {}, updates["default_voice_setup"])
    if 'decision_provider' in updates and updates['decision_provider'] not in jev.PROVIDERS:
        raise UserError('Invalid decision model.')
    if 'decision_local_device' in updates and updates['decision_local_device'] not in ('', 'cuda', 'cpu'):
        raise UserError('Invalid device for the local decision model.')
    if 'decision_local_model' in updates and updates['decision_local_model'] not in decision_local.MODELS:
        raise UserError('Unknown local decision model.')
    if 'live_memory_cooldown_seconds' in updates:
        seconds = updates['live_memory_cooldown_seconds']
        if type(seconds) is not int or not 0 <= seconds <= 3600:
            raise UserError('Live memory cooldown must be a whole number from 0 to 3600 seconds.')
    # 0 = off (see the config schema comment).
    for key in ('text_max_searches', 'delegate_max_searches', 'xai_max_turns'):
        if key in updates and (type(updates[key]) is not int or not 0 <= updates[key] <= 100):
            raise UserError('Search limits and xAI max turns must be whole numbers '
                            'from 0 to 100 (0 = off).')
    if 'group_chain_turns' in updates and (type(updates['group_chain_turns']) is not int
                                           or updates['group_chain_turns'] < 1):
        raise UserError('Group call companion turns in a row must be a whole number of at least 1.')
    for key in ('summary_max_words', 'summary_consolidate_words'):
        if key in updates and (type(updates[key]) is not int or not 0 <= updates[key] <= 100000):
            raise UserError('Summary word counts must be whole numbers from 0 to 100000.')
    if 'games_neuro_port' in updates and (type(updates['games_neuro_port']) is not int
                                          or not 0 <= updates['games_neuro_port'] <= 65535):
        raise UserError('The games port must be a whole number from 1 to 65535 (0 = off).')
    if 'games_default_agent_id' in updates and type(updates['games_default_agent_id']) is not int:
        raise UserError('Invalid games companion.')
    if 'games_offcall_mode' in updates and updates['games_offcall_mode'] not in ('wait', 'separate', 'latest'):
        raise UserError('Invalid off-call mode for games.')
    if 'imagine_quality' in updates and updates['imagine_quality'] not in xai_client.IMAGE_QUALITIES:
        raise UserError('Invalid image quality.')
    if 'imagine_resolution' in updates and updates['imagine_resolution'] not in xai_client.IMAGE_RESOLUTIONS:
        raise UserError('Invalid image resolution.')
    # API key arrives separately; empty string is ignored (no accidental
    # clearing from a masked field), the literal null clears it.
    if "xai_api_key" in payload:
        key = payload["xai_api_key"]
        if key is None:
            updates["xai_api_key"] = None
        elif isinstance(key, str) and key.strip():
            updates["xai_api_key"] = key.strip()
    if "local_gen_auth_header" in payload:
        header = payload["local_gen_auth_header"]
        if header is None:
            updates["local_gen_auth_header"] = ""
        elif isinstance(header, str) and header.strip():
            updates["local_gen_auth_header"] = header.strip()
    for key in ('imagine_image_backend', 'imagine_video_backend', 'imagine_background_backend'):
        if key in updates and updates[key] not in ('xai', 'local', 'venice'):
            raise UserError('Invalid image/video engine.')
    if "venice_api_key" in payload:
        venice_key = payload["venice_api_key"]
        if venice_key is None:
            updates["venice_api_key"] = None
        elif isinstance(venice_key, str) and venice_key.strip():
            updates["venice_api_key"] = venice_key.strip()
    if "gesture_gen_token" in payload:
        token = payload["gesture_gen_token"]
        if token is None:
            updates["gesture_gen_token"] = ""
        elif isinstance(token, str) and token.strip():
            updates["gesture_gen_token"] = token.strip()
    if "openclaw_token" in payload:
        oc_token = payload["openclaw_token"]
        if oc_token is None:
            updates["openclaw_token"] = ""
        elif isinstance(oc_token, str) and oc_token.strip():
            updates["openclaw_token"] = oc_token.strip()
    if "typesafe_api_key" in payload:
        ts_key = payload["typesafe_api_key"]
        if ts_key is None:
            updates["typesafe_api_key"] = ""
        elif isinstance(ts_key, str) and ts_key.strip():
            updates["typesafe_api_key"] = ts_key.strip()
    if "decision_api_key" in payload:
        dm_key = payload["decision_api_key"]
        if dm_key is None:
            updates["decision_api_key"] = ""
        elif isinstance(dm_key, str) and dm_key.strip():
            updates["decision_api_key"] = dm_key.strip()
    if "live_chat_youtube_api_key" in payload:
        yt_key = payload["live_chat_youtube_api_key"]
        if yt_key is None:
            updates["live_chat_youtube_api_key"] = ""
        elif isinstance(yt_key, str) and yt_key.strip():
            updates["live_chat_youtube_api_key"] = yt_key.strip()
    if updates:
        cols = ", ".join(f"{k} = ?" for k in updates)
        con.execute(f"UPDATE config SET {cols} WHERE id = 1", tuple(updates.values()))
    # One commit, after every check: a rejected value leaves the voice
    # setups unsaved too, so a save is all or nothing.
    con.commit()
    if "games_neuro_port" in updates:
        games_routes.apply_listener(updates["games_neuro_port"])
    if "face_tracking_host" in updates:
        face_tracking.link.set_host(updates["face_tracking_host"])
    if any(k in updates for k in ("decision_provider", "decision_local_device", "decision_local_model")):
        # The local model is loaded only while it is the chosen one.
        decision_local.apply(get_config(con))
    return {"ok": True, "updated": sorted(updates.keys())}


@router.post("/motion/settings")
def motion_settings_set(payload: dict = Body(default={}), con=Depends(db_con)):
    """Patch just the motion switches.

    The mascot window flips these mid-call and has no business round-
    tripping the whole config to do it (it would clobber anything unsaved
    in the Settings tab). The same motion fields as /config/set, on their own.
    """
    sets, vals = [], []
    for key in ("speech_gestures", "idle_fidgets", "gesture_zoom_out", "tool_animations"):
        if key in payload:
            sets.append(f"{key} = ?")
            vals.append(1 if payload[key] else 0)
    if "fidget_interval" in payload:
        try:
            interval = max(3.0, float(payload["fidget_interval"]))
        except (TypeError, ValueError):
            interval = 60.0
        sets.append("fidget_interval = ?")
        vals.append(interval)
    if sets:
        con.execute(f"UPDATE config SET {', '.join(sets)} WHERE id = 1", vals)
        con.commit()
    row = con.execute("SELECT * FROM config WHERE id = 1").fetchone()
    return {
        "speech_gestures": bool(row["speech_gestures"]),
        "idle_fidgets": bool(row["idle_fidgets"]),
        "fidget_interval": float(row["fidget_interval"] or 60),
        "gesture_zoom_out": bool(row["gesture_zoom_out"]),
        "tool_animations": bool(row["tool_animations"]),
    }


@router.post("/motion/libraries")
def motion_libraries(con=Depends(db_con)):
    """Clip libraries + settings for the client-side motion director.

    A library is a folder of .vrma files plus a manifest.json (see
    tools/motion/dlp3d_npz2vrma.py for the shape: clips with tags —
    `idle_safe` marks the fidget pool — and cutoff/recovery timing). Two
    places are scanned, both already mounted as static routes, so the
    response only has to name the url base per library:

      assets/motion/<name>/       shipped with the app
      data/assets/motion/<name>/  dropped in by the user

    A user folder of the same name wins, so a shipped library can be
    replaced without touching the install.

    `settings` carries the global switches (config, not the avatar or the
    companion), so the director can re-read them whenever it restarts
    without a call being in progress.
    """
    by_key = {}
    for root, url_base in ((ASSETS_DIR / "motion", "/assets/motion"),
                           (avatar_packs.USER_ASSETS_DIR / "motion", "/user-assets/motion")):
        if not root.is_dir():
            continue
        for folder in sorted(root.iterdir()):
            manifest = folder / "manifest.json"
            if not folder.is_dir() or not manifest.is_file():
                continue
            try:
                data = json.loads(manifest.read_text(encoding="utf-8"))
            except (OSError, ValueError) as e:
                _logger.warning("motion library %s: unreadable manifest (%s)", folder.name, e)
                continue
            clips = [c for c in data.get("clips", []) if c.get("file")]
            by_key[folder.name] = {
                "key": folder.name,
                "url_base": f"{url_base}/{folder.name}/",
                "source": data.get("source"),
                "fps": data.get("fps"),
                "clips": clips,
            }
    libraries = [by_key[k] for k in sorted(by_key)]
    row = con.execute("SELECT * FROM config WHERE id = 1").fetchone()
    return {
        "libraries": libraries,
        "settings": {
            "speech_gestures": bool(row["speech_gestures"]),
            "idle_fidgets": bool(row["idle_fidgets"]),
            "fidget_interval": float(row["fidget_interval"] or 60),
            "gesture_zoom_out": bool(row["gesture_zoom_out"]),
            "tool_animations": bool(row["tool_animations"]),
        },
    }


_PHOTO_MIMETYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}


def _delete_files_web_path(web_path):
    """Best-effort delete of a /files/... path — used to clean up the
    previous user photo on re-upload/clear. Never raises: an orphaned file
    is a minor annoyance, a crashed request over it is not acceptable."""
    if not web_path or not web_path.startswith("/files/"):
        return
    try:
        candidate = (FILES_DIR / web_path[len("/files/"):]).resolve()
        if str(candidate).startswith(str(FILES_DIR.resolve())) and candidate.is_file():
            candidate.unlink()
    except Exception:
        _logger.exception("Could not delete old file %s", web_path)


@router.post("/config/user_photo")
def config_set_user_photo(payload: dict = Body(default={}), con=Depends(db_con)):
    """Upload the user's OWN likeness — a single global photo (this is a
    single-user app), referenced by create_image/create_video's
    include_user wherever Grok Imagine is enabled. Same data:image/... decode
    rules as the selfie/upload_image routes. Replacing an existing photo
    deletes the old file."""
    data = payload.get("image_data_url") or ""
    if not isinstance(data, str) or not data.startswith("data:image/"):
        raise UserError("image_data_url must be a data:image/... URI.")
    header, _, b64 = data.partition(",")
    mimetype = header[len("data:"):].split(";", 1)[0]
    if mimetype not in _PHOTO_MIMETYPES:
        raise UserError(f"Unsupported image mimetype {mimetype!r}.")
    try:
        raw = base64.b64decode(b64 or "", validate=True)
    except Exception:
        raise UserError("image_data_url is not valid base64.")
    if not raw or len(raw) > 10 * 1024 * 1024:
        raise UserError("Image must be between 1 byte and 10 MB.")

    old = con.execute("SELECT user_photo_path FROM config WHERE id = 1").fetchone()["user_photo_path"]
    fname = f"user_photo_{uuid.uuid4().hex}{_PHOTO_MIMETYPES[mimetype]}"
    (FILES_DIR / fname).write_bytes(raw)
    photo_path = f"/files/{fname}"
    con.execute("UPDATE config SET user_photo_path = ? WHERE id = 1", (photo_path,))
    con.commit()
    _delete_files_web_path(old)
    return {"user_photo_url": photo_path}


@router.post("/config/user_photo/clear")
def config_clear_user_photo(con=Depends(db_con)):
    old = con.execute("SELECT user_photo_path FROM config WHERE id = 1").fetchone()["user_photo_path"]
    con.execute("UPDATE config SET user_photo_path = NULL WHERE id = 1")
    con.commit()
    _delete_files_web_path(old)
    return {"ok": True}


# Model fields whose shipped defaults "Restore suggested models" puts back.
# The values are the SCHEMA column defaults of this version (not the user's
# DB, whose stored defaults are frozen at install time), so bumping a default
# in db.py is the single edit that updates the button.
_MODEL_DEFAULT_FIELDS = (
    "xai_model", "text_model", "summary_model", "imagine_model",
    "imagine_video_model", "imagine_video_edit_model", "director_model",
    "multi_agent_model", "delegate_fast_model",
)


@router.post("/local_gen/test")
def local_gen_test(payload: dict = Body(default={}), con=Depends(db_con)):
    """Settings "Test connection": is there a ComfyUI at this URL, and
    what GPU does it see. Takes the unsaved draft URL; the auth header is
    the draft when one is typed, else the stored one (the UI never reads
    it back)."""
    header = payload.get("auth_header")
    if not (isinstance(header, str) and header.strip()):
        header = con.execute("SELECT local_gen_auth_header FROM config WHERE id = 1").fetchone()[0]
    return local_gen.test_connection(payload.get("url"), header)


@router.post("/venice/test")
def venice_test(payload: dict = Body(default={}), con=Depends(db_con)):
    """Settings "Test": does Venice accept the key, and its balance. The
    typed key when there is one, else the stored one."""
    key = payload.get("api_key")
    if not (isinstance(key, str) and key.strip()):
        key = con.execute("SELECT venice_api_key FROM config WHERE id = 1").fetchone()[0]
    return venice_gen.test_connection((key or "").strip())


@router.post("/venice/models")
def venice_models():
    """Venice's image and video models per capability slot, for the
    Settings pickers (its public model list, no key needed)."""
    return {"slots": venice_gen.slot_models()}


@router.post("/gesture_gen/test")
def gesture_gen_test(payload: dict = Body(default={}), con=Depends(db_con)):
    """Settings "Test connection": is the Text-To-VRMA API at this URL, does
    it accept the token, and which engines can it run. Draft URL + token,
    falling back to the stored token like /local_gen/test."""
    token = payload.get("token")
    if not (isinstance(token, str) and token.strip()):
        token = con.execute("SELECT gesture_gen_token FROM config WHERE id = 1").fetchone()[0]
    return text_to_vrma.test_connection(payload.get("url"), token)


@router.post("/openclaw/test")
def openclaw_test(payload: dict = Body(default={}), con=Depends(db_con)):
    """Settings "Test connection": is the OpenClaw Gateway at this URL, does
    it accept the token, is its chat completions endpoint on, and which
    agents does it offer. Draft URL + token, falling back to the stored
    token like /gesture_gen/test."""
    token = payload.get("token")
    if not (isinstance(token, str) and token.strip()):
        token = con.execute("SELECT openclaw_token FROM config WHERE id = 1").fetchone()[0]
    return openclaw_tools.test_connection(payload.get("url"), token)


@router.post("/face_director/test")
def face_director_test(payload: dict = Body(default={}), con=Depends(db_con)):
    """Settings "Test": does the decision model picked in the form answer,
    and how long a round trip takes from this machine. The form's values,
    saved or not; a key field left blank means the stored key, like
    /gesture_gen/test."""
    config = dict(con.execute("SELECT * FROM config WHERE id = 1").fetchone())
    for field in ("decision_provider", "jev_model", "decision_api_url", "decision_api_model",
                  "decision_local_device", "decision_local_model"):
        if isinstance(payload.get(field), str):
            config[field] = payload[field]
    for field in ("typesafe_api_key", "decision_api_key"):
        if isinstance(payload.get(field), str) and payload[field].strip():
            config[field] = payload[field].strip()
    if config["decision_provider"] == "local" and decision_local.installed(config["decision_local_model"]):
        # Test asks the model that is loaded and never loads one: saving is
        # what does that, so a choice tried here and then discarded leaves
        # nothing behind in video memory.
        status = decision_local.status()
        if not status["running"] or status["model"] != decision_local.model_key(config["decision_local_model"]):
            return {"ok": False, "error": "Save Settings to load this model, then test it."}
    return jev.test(config)


@router.post("/decision_local/status")
def decision_local_status(payload: dict = Body(default={})):
    return decision_local.status()


@router.post("/decision_local/install")
def decision_local_install(payload: dict = Body(default={})):
    decision_local.start_install(payload.get("model"))
    return decision_local.status()


@router.post("/decision_local/uninstall")
def decision_local_uninstall(payload: dict = Body(default={})):
    decision_local.uninstall(payload.get("model"))
    return decision_local.status()


@router.post("/local_models/status")
def local_models_status(payload: dict = Body(default={})):
    return local_models.status()


@router.post("/local_models/refresh")
def local_models_refresh(payload: dict = Body(default={})):
    """The status with the setups' pickers, for files added by hand: a
    .gguf in own/, a recording in voices/."""
    return {**local_models.status(), "catalog": pipeline_engines.catalog()}


@router.post("/local_models/add_voice")
def local_models_add_voice(file: UploadFile = File(...), name: str = Form("")):
    with tempfile.NamedTemporaryFile(delete=False) as tmp:
        shutil.copyfileobj(file.file, tmp)
        path = tmp.name
    try:
        local_models.add_voice(path, name, file.filename or "")
    finally:
        os.unlink(path)
    return local_models_refresh()


@router.post("/local_models/remove_voice")
def local_models_remove_voice(payload: dict = Body(default={})):
    local_models.remove_voice(payload.get("name"))
    return local_models_refresh()


@router.post("/local_models/install")
def local_models_install(payload: dict = Body(default={})):
    local_models.start_install(payload.get("models") or [])
    return local_models.status()


@router.post("/local_models/cancel")
def local_models_cancel(payload: dict = Body(default={})):
    local_models.cancel_install()
    return local_models.status()


@router.post("/local_models/uninstall")
def local_models_uninstall(payload: dict = Body(default={})):
    local_models.uninstall(payload.get("model"))
    return local_models.status()


@router.post("/local_gen/inspect")
def local_gen_inspect(payload: dict = Body(default={})):
    """Detection summary per workflow slot — {slot: workflow_json_text}
    in, {slot: summary | {ok: False, error}} out. Validates a freshly
    loaded file before it is saved and re-describes stored ones."""
    out = {}
    for slot, text in (payload.get("workflows") or {}).items():
        if slot not in local_gen.SLOTS or not isinstance(text, str) or not text.strip():
            continue
        try:
            out[slot] = local_gen.inspect_workflow(text, slot)
        except UserError as e:
            out[slot] = {"ok": False, "error": str(e)}
    return {"slots": out}


@router.post("/xai/model_defaults")
def xai_model_defaults():
    return {"defaults": shipped_column_defaults("config", _MODEL_DEFAULT_FIELDS)}


@router.post("/xai/models")
def xai_models(payload: dict = Body(default={}), con=Depends(db_con)):
    """Every model the key can reach, grouped by kind — a read-only reference
    for the Settings "See all models" dialog (not every listed model suits
    every field). Uses the stored key, or `api_key` from the payload so it
    works on a key that isn't saved yet."""
    row = get_config(con)
    key = payload.get("api_key")
    key = key.strip() if isinstance(key, str) and key.strip() else row["xai_api_key"]
    if not key:
        raise UserError("Enter your xAI API key first.")
    # API root from the configured responses URL (…/v1/responses → …/v1).
    base_url = (row["xai_responses_url"] or "https://api.x.ai/v1/responses").rsplit("/", 1)[0]
    groups = []
    for kind in xai_client.MODEL_LIST_KINDS:
        try:
            groups.append({"kind": kind, "models": xai_client.list_models(
                xai_api_key=key, base_url=base_url, kind=kind)})
        except UserError as e:
            groups.append({"kind": kind, "models": [], "error": str(e)})
    return {"groups": groups}


# Sign in with Grok (xai_oauth.py): Settings starts the device sign-in,
# shows the code and polls until it is approved.
@router.post("/xai/oauth/start")
def xai_oauth_start():
    return xai_oauth.start()


@router.post("/xai/oauth/poll")
def xai_oauth_poll(con=Depends(db_con)):
    return xai_oauth.poll(con)


@router.post("/xai/oauth/cancel")
def xai_oauth_cancel():
    xai_oauth.cancel()
    return {}


@router.post("/xai/oauth/sign_out")
def xai_oauth_sign_out(con=Depends(db_con)):
    xai_oauth.sign_out(con)
    return {}


@router.post("/xai/oauth/usage")
def xai_oauth_usage(con=Depends(db_con)):
    row = con.execute("SELECT * FROM config WHERE id = 1").fetchone()
    if not row["xai_oauth_refresh_token"]:
        return {"error": "Not signed in."}
    return xai_oauth.usage(row)


@router.post("/xai/oauth/retry")
def xai_oauth_retry():
    xai_oauth.retry()
    return {}


@router.post("/agents/list")
def agents_list(payload: dict = Body(default={}), con=Depends(db_con)):
    rows = con.execute("SELECT * FROM agents ORDER BY sequence, name").fetchall()
    config = con.execute("SELECT * FROM config WHERE id = 1").fetchone()
    return [
        # is_stock: one of the five bundled companions (by name) — unlocks
        # the editor's "Reset to stock". voice_label: the voice its calls use.
        {**{k: r[k] for k in ("id",) + _AGENT_FIELDS}, "is_stock": r["name"] in seeds.SEED_NAMES,
         "voice_label": voice_setups.call_voice_label(con, r, config)}
        for r in rows
    ]


@router.post("/agents/save")
def agents_save(payload: dict = Body(default={}), con=Depends(db_con)):
    """Create or update an agent. Minimal management surface for v0.1 — the
    seeded companions cover most use; this lets the user tune prompts/voices."""
    agent_id = payload.get("id")
    updates = {k: payload[k] for k in _AGENT_FIELDS if k in payload}
    if "transcription_keyterms" in updates:
        updates["transcription_keyterms"] = xai_client.validate_keyterms(updates["transcription_keyterms"])
    if "idle_events" in updates:
        updates["idle_events"] = idle_events.events_json(updates["idle_events"])
    if "coach_rules" in updates:
        updates["coach_rules"] = coach.rules_json(updates["coach_rules"])
    if "coach_moments" in updates:
        updates["coach_moments"] = coach.moments_json(updates["coach_moments"])
    if "coach_tools" in updates:
        updates["coach_tools"] = coach.tools_json(updates["coach_tools"])
    if "coach_setup" in updates:
        updates["coach_setup"] = str(updates["coach_setup"] or "")
    if "reply_filters" in updates:
        updates["reply_filters"] = reply_filter.filters_json(updates["reply_filters"])
    if "reply_filter_message" in updates:
        updates["reply_filter_message"] = str(updates["reply_filter_message"] or "")[:200]
    if "tool_cooldowns" in updates:
        updates["tool_cooldowns"] = tool_cooldowns.cooldowns_json(updates["tool_cooldowns"])
    if "character_settings" in updates:
        updates["character_settings"] = look_tools.settings_json(updates["character_settings"])
    if "text_brain" in updates and updates["text_brain"] not in ("app", "voice_setup"):
        updates["text_brain"] = "app"
    if "voice_setup" in updates:
        updates["voice_setup"] = str(updates["voice_setup"] or "")
    if "pipeline_voice" in updates:
        # {voice connection id: voice} (setups.pipeline_voice); blanks dropped.
        try:
            voices = json.loads(updates["pipeline_voice"] or "{}")
        except (TypeError, ValueError):
            voices = None
        if not isinstance(voices, dict):
            raise UserError("Invalid companion voices.")
        updates["pipeline_voice"] = json.dumps({str(k): str(v).strip() for k, v in voices.items()
                                                if str(v or "").strip()})
    if "speech_tag_guides" in updates:
        # {voice connection id: text} (setups.companion_tag_guide); blanks
        # dropped, so an emptied field is back on the engine's default.
        try:
            guides = json.loads(updates["speech_tag_guides"] or "{}")
        except (TypeError, ValueError):
            guides = None
        if not isinstance(guides, dict):
            raise UserError("Invalid companion speech tags.")
        guides = {str(k): str(v).strip() for k, v in guides.items() if str(v or "").strip()}
        updates["speech_tag_guides"] = json.dumps(guides) if guides else ""
    if agent_id:
        if updates:
            cols = ", ".join(f"{k} = ?" for k in updates)
            con.execute(f"UPDATE agents SET {cols} WHERE id = ?", (*updates.values(), agent_id))
    else:
        if not updates.get("name") or not updates.get("system_prompt"):
            raise UserError("name and system_prompt are required to create an agent.")
        cols = ", ".join(updates.keys())
        marks = ", ".join("?" * len(updates))
        cur = con.execute(f"INSERT INTO agents ({cols}) VALUES ({marks})", tuple(updates.values()))
        agent_id = cur.lastrowid
        # Every companion ships with the example heartbeats (inactive) —
        # duplicates deliberately don't (a copy keeps settings only).
        seeds.seed_example_heartbeats(con, agent_id)
    con.commit()
    return {"ok": True, "id": agent_id}


@router.post("/agents/affection_offer")
def agents_affection_offer(payload: dict = Body(default={}), con=Depends(db_con)):
    """Answer the one-time affection offer (the dialog before a companion's
    first call/chat). Whatever the answer, the question is spent: dismissing
    it counts as "not now", never as "ask again next call"."""
    agent_id = payload.get("id")
    if not con.execute("SELECT 1 FROM agents WHERE id = ?", (agent_id,)).fetchone():
        raise UserError("Companion not found.")
    enable = 1 if payload.get("enable") else 0
    con.execute(
        "UPDATE agents SET affection_offered = 1,"
        " enable_affection_tool = CASE WHEN ? THEN 1 ELSE enable_affection_tool END"
        " WHERE id = ?",
        (enable, agent_id),
    )
    con.commit()
    return {"ok": True, "enabled": bool(enable)}


# What "Reset to stock" leaves alone: the companion's relationship progress
# is state, not configuration. (History, memories, lore and MCP rows are
# separate tables and untouched by construction.)
_STOCK_RESET_KEEP = ("affection_score",)


@router.post("/agents/stock_values")
def agents_stock_values(payload: dict = Body(default={}), con=Depends(db_con)):
    """The form values a bundled companion shipped with: seed values over the
    agents table's shipped column defaults. Nothing is written — the editor
    loads these as an unsaved draft, so Save/Discard is the confirmation."""
    row = con.execute("SELECT * FROM agents WHERE id = ?", (payload.get("id"),)).fetchone()
    if not row:
        raise UserError("Companion not found.")
    seed = seeds.seed_by_name(row["name"])
    if not seed:
        raise UserError(f"{row['name']} is not one of the bundled companions.")
    fields = tuple(f for f in _AGENT_FIELDS if f not in _STOCK_RESET_KEEP)
    values = shipped_column_defaults("agents", fields)
    values.update({k: v for k, v in seeds.seed_columns(con, seed).items() if k in fields})
    return {"values": values}


@router.post("/agents/duplicate")
def agents_duplicate(payload: dict = Body(default={}), con=Depends(db_con)):
    """Copy a companion's configuration into a new agent ('<name> - Copy',
    numbered when taken). Sessions, memories and MCP connections stay with
    the original — MCP rows can carry auth secrets that shouldn't silently
    multiply."""
    agent_id = payload.get("id")
    if not isinstance(agent_id, int):
        raise UserError("id must be an integer.")
    row = con.execute("SELECT * FROM agents WHERE id = ?", (agent_id,)).fetchone()
    if not row:
        raise UserError("Companion not found.")
    base = f"{row['name']} - Copy"
    name, n = base, 2
    while con.execute("SELECT 1 FROM agents WHERE name = ?", (name,)).fetchone():
        name, n = f"{base} {n}", n + 1
    vals = {k: row[k] for k in _AGENT_FIELDS}
    vals["name"] = name
    cols = ", ".join(vals)
    marks = ", ".join("?" * len(vals))
    cur = con.execute(f"INSERT INTO agents ({cols}) VALUES ({marks})", tuple(vals.values()))
    con.commit()
    return {"ok": True, "id": cur.lastrowid, "name": name}


@router.get("/agents/export")
def agents_export(agent_id: int, memories: int = 1, sessions: int = 1,
                  avatar: int = 1, lore: int = 1, heartbeats: int = 0,
                  idle_events: int = 0, con=Depends(db_con)):
    """Download a companion package zip (see server/transfer.py for the
    format). GET so the browser/Electron streams it straight to a file —
    packs with VRMs run to hundreds of MB. The zip is built in a temp file
    and deleted after the response is sent."""
    tmp = tempfile.NamedTemporaryFile(suffix=".zip", delete=False)
    tmp.close()
    try:
        name = transfer.export_companion_zip(
            con, agent_id, tmp.name,
            include_memories=bool(memories),
            include_sessions=bool(sessions),
            include_avatar=bool(avatar),
            include_lore=bool(lore),
            include_heartbeats=bool(heartbeats),
            include_idle_events=bool(idle_events),
        )
    except Exception:
        os.unlink(tmp.name)
        raise
    slug = re.sub(r"[^A-Za-z0-9_-]+", "-", name).strip("-").lower() or "companion"
    return FileResponse(
        tmp.name, media_type="application/zip",
        filename=f"rexclaw-companion-{slug}.zip",
        background=BackgroundTask(os.unlink, tmp.name),
    )


@router.post("/agents/import")
def agents_import(file: UploadFile = File(...), con=Depends(db_con)):
    """Import a companion package zip: creates a new companion (renamed when
    the name is taken) with its avatar pack, memories and sessions. All-or-
    nothing — see transfer.import_companion_zip."""
    with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp:
        shutil.copyfileobj(file.file, tmp)
        path = tmp.name
    try:
        return transfer.import_companion_zip(con, path)
    finally:
        os.unlink(path)


@router.post("/avatars/list")
def avatars_list(payload: dict = Body(default={}), con=Depends(db_con)):
    """Available avatars (from packs + any hand-created rows) for the
    companion editor's dropdown."""
    rows = con.execute(
        "SELECT a.id, a.pack_key, a.name, a.vrm_path,"
        " (SELECT COUNT(*) FROM avatar_outfits o WHERE o.avatar_id = a.id) AS outfit_count"
        " FROM avatars a WHERE a.active = 1 ORDER BY a.sequence, a.name",
    ).fetchall()
    return [{**dict(r), "portrait_url": portraits.portrait_url(r["vrm_path"]),
             # Settings → "Your avatar" picks one of these by name.
             "outfit_names": [o["name"] for o in con.execute(
                 "SELECT name FROM avatar_outfits WHERE avatar_id = ? ORDER BY sequence, id",
                 (r["id"],))]}
            for r in rows]


@router.post("/agents/delete")
def agents_delete(payload: dict = Body(default={}), con=Depends(db_con)):
    """Delete a companion and everything that hangs off it: sessions (and
    their messages/attachments via FK cascade), memories, imagine images,
    MCP connections and heartbeats (all ON DELETE CASCADE). Refuses to
    delete the last agent — the app needs at least one companion to
    function. delete_avatar additionally removes the linked avatar pack
    (row + files), but only when it's safe: a pack still worn by another
    companion or a bundled read-only pack is kept, with the reason in
    avatar_note."""
    agent_id = payload.get("id")
    delete_avatar = bool(payload.get("delete_avatar"))
    if not isinstance(agent_id, int):
        raise UserError("id must be an integer.")
    count = con.execute("SELECT COUNT(*) AS n FROM agents").fetchone()["n"]
    if count <= 1:
        raise UserError("Cannot delete the last companion.")
    row = con.execute("SELECT avatar_id FROM agents WHERE id = ?", (agent_id,)).fetchone()
    avatar_id = row["avatar_id"] if row else None
    # sessions.agent_id has no cascade (a session without its agent is
    # meaningless) — delete them explicitly; messages cascade off sessions.
    con.execute("DELETE FROM sessions WHERE agent_id = ?", (agent_id,))
    con.execute("DELETE FROM agents WHERE id = ?", (agent_id,))
    con.execute(
        "UPDATE config SET default_agent_id ="
        " (SELECT id FROM agents ORDER BY sequence, name LIMIT 1)"
        " WHERE default_agent_id = ?",
        (agent_id,),
    )
    con.commit()

    avatar_deleted = False
    avatar_note = None
    if delete_avatar and avatar_id:
        av = con.execute("SELECT pack_key, name FROM avatars WHERE id = ?",
                         (avatar_id,)).fetchone()
        still_used = con.execute(
            "SELECT COUNT(*) AS n FROM agents WHERE avatar_id = ?",
            (avatar_id,)).fetchone()["n"]
        if not av:
            pass
        elif still_used:
            avatar_note = "other companions still use this avatar."
        elif av["pack_key"]:
            try:
                avatar_packs.delete_pack(con, av["pack_key"])
                avatar_deleted = True
            except UserError as e:
                # Bundled read-only pack (deleting its row would only make
                # scan_packs recreate it next boot anyway).
                avatar_note = str(e)
        else:
            # Hand-created avatar row without a pack folder.
            con.execute("DELETE FROM avatars WHERE id = ?", (avatar_id,))
            con.commit()
            avatar_deleted = True
    return {"ok": True, "avatar_deleted": avatar_deleted, "avatar_note": avatar_note}


@router.post("/lore/list")
def lore_list(payload: dict = Body(default={}), con=Depends(db_con)):
    """All lore stories, or only those tagged with a character name."""
    return lore_tools.list_entries(con, payload.get("character"))


@router.post("/lore/save")
def lore_save(payload: dict = Body(default={}), con=Depends(db_con)):
    try:
        entry_id = lore_tools.save_entry(con, payload)
    except ValueError as exc:
        raise UserError(str(exc))
    con.commit()
    return {"ok": True, "id": entry_id}


@router.post("/lore/export")
def lore_export(payload: dict = Body(default={}), con=Depends(db_con)):
    """Lore stories as a shareable JSON file. Optional 'character' narrows
    the export to stories tagged with that name."""
    entries = lore_tools.list_entries(con, payload.get("character"))
    return {
        "format": transfer.LORE_FILE_FORMAT,
        "version": transfer.LORE_FILE_VERSION,
        "exported_at": utcnow(),
        "stories": [
            {k: e[k] for k in ("title", "description", "characters", "tags",
                               "story", "sequence")}
            for e in entries
        ],
    }


@router.post("/lore/import")
def lore_import(payload: dict = Body(default={}), con=Depends(db_con)):
    """Import a lore JSON file (see lore_export). Stories are deduped by
    title (case-insensitive); character tags stay plain names, so stories
    naming companions that don't exist here import fine."""
    stories = transfer.check_lore_file(payload)
    imported, duplicates = transfer.import_lore_entries(con, stories)
    con.commit()
    return {"ok": True, "imported": imported, "duplicates": duplicates}


@router.post("/lore/delete")
def lore_delete(payload: dict = Body(default={}), con=Depends(db_con)):
    entry_id = payload.get("id")
    if not isinstance(entry_id, int):
        raise UserError("id must be an integer.")
    con.execute("DELETE FROM lore_entries WHERE id = ?", (entry_id,))
    con.commit()
    return {"ok": True}


@router.post("/agents/preview_prompt")
def agents_preview_prompt(payload: dict = Body(default={}), con=Depends(db_con)):
    """Read-only: the full computed instructions a solo voice session for
    this agent would receive right now (environment preamble + rendered
    system prompt + dynamic postamble sections), plus approximate token
    counts for it and the voice/text tool lists. `values` overlays the
    editor's unsaved draft, so the counts follow tool toggles live."""
    agent = _draft_agent(con, payload)
    from ..session_service import preview_token_counts, preview_voice_prompt
    prompt = preview_voice_prompt(con, agent)
    return {"prompt": prompt, "tokens": preview_token_counts(con, agent, prompt)}


def _draft_agent(con, payload):
    """The saved companion `id` with the editor's unsaved draft (`values`)
    laid over it."""
    row = con.execute(
        "SELECT * FROM agents WHERE id = ?", (payload.get("id"),)
    ).fetchone()
    if not row:
        raise UserError("Companion not found.")
    # Neither of the two columns agents_save normalises reaches the prompt.
    draft = payload.get("values") or {}
    return {**dict(row), **{k: draft[k] for k in _AGENT_FIELDS if k in draft
                            and k not in ("transcription_keyterms", "idle_events")}}


@router.post("/agents/cooldown_tools")
def agents_cooldown_tools(payload: dict = Body(default={}), con=Depends(db_con)):
    """Read-only: the tools the "Tool cooldowns" dialog lists for this
    companion (tool_cooldowns.py) - every tool the app runs for it right
    now, following the draft's tool toggles like the preview above."""
    from ..session_service import preview_app_tools
    return {"tools": preview_app_tools(con, _draft_agent(con, payload))}


@router.post("/agents/starter_prompt")
def agents_starter_prompt(payload: dict = Body(default={})):
    """Read-only: the prompt a new companion starts from (seeds.STARTER_PROMPT)."""
    return {"prompt": seeds.STARTER_PROMPT}


@router.post("/agents/character_voice_preset")
def agents_character_voice_preset(payload: dict = Body(default={})):
    """Read-only: Grok's voices with descriptions, what the Characters
    dialog (create_character) fills in and falls back to on Grok's voice."""
    return {"voices": look_tools.GROK_CHARACTER_VOICES}


@router.post("/agents/restore_presets")
def agents_restore_presets(payload: dict = Body(default={}), con=Depends(db_con)):
    """Re-create any deleted preset companions (matched by name) from the
    bundled seeds. Existing agents are never touched — restoring brings back
    the original prompt/voice/avatar only for presets that are missing."""
    from ..seeds import AGENT_SEEDS, insert_seed
    restored = []
    for seed in AGENT_SEEDS:
        exists = con.execute(
            "SELECT 1 FROM agents WHERE name = ?", (seed["name"],)
        ).fetchone()
        if exists:
            continue
        insert_seed(con, seed)
        restored.append(seed["name"])
    con.commit()
    return {"ok": True, "restored": restored}


_SERVER_LABEL_RE = re.compile(r"^[A-Za-z0-9_]+$")

# What the connection editor sends beside the server's config.
_MCP_FIELDS = (
    "name", "sequence", "active", "enable_for_voice", "enable_for_text",
    "server_label", "server_description", "allowed_tools", "authorization", "runs_on",
)


def _mcp_servers(payload):
    """The connections a save, test or sign-in payload describes, as
    mcp_connections columns. Its `config` is the JSON entry MCP servers
    publish (local_mcp.parse_config), which may hold several servers."""
    try:
        servers = local_mcp.parse_config(payload.get("config"))
    except ValueError as e:
        raise UserError(str(e))
    typed = (payload.get("server_label") or "").strip()
    runs_on = "provider" if payload.get("runs_on") == "provider" else "local"
    out = []
    for name, entry in servers:
        # One server takes the name typed in the form; several each take
        # their own from the config ("brave-search" becomes brave_search).
        label = typed if typed and len(servers) == 1 else re.sub(r"[^A-Za-z0-9_]", "_", name or "")
        if not label:
            raise UserError("Give the connection a name.")
        if not _SERVER_LABEL_RE.match(label):
            raise UserError("The name must contain only letters, digits, and underscores.")
        if runs_on == "provider" and not (entry.get("url") or "").startswith("https://"):
            # The provider dials the URL from its own servers: a command, a
            # localhost or a plain http URL can never work there.
            raise UserError(f"{label}: the brain's provider connects from its own servers, so it needs "
                            "a public https:// URL. Anything else is run by this app.")
        columns = {**local_mcp.columns_of(entry), "server_label": label, "runs_on": runs_on}
        if "active" in entry:
            columns["_active"] = entry["active"]   # "disabled" in a pasted config; new connections only
        out.append(columns)
    return out


_LOOPBACK = ("localhost", "127.0.0.1", "::1", "::ffff:127.0.0.1")


def _at_this_computer(request):
    """Whether a request was made on the computer the app runs on, by the
    app's own page or a local program: it arrives over loopback, is
    addressed to a loopback name (a web page that had its own name
    re-pointed here - DNS rebinding - is not), and names no other machine
    it was passed on for."""
    def hostname(value):
        return (urlparse(value if "//" in value else f"//{value}").hostname or "").lower()

    headers = request.headers
    return bool(
        request.client and request.client.host in _LOOPBACK
        and hostname(headers.get("host", "")) in _LOOPBACK
        and ("origin" not in headers or hostname(headers["origin"]) in _LOOPBACK)
        and not any(h in headers for h in ("x-forwarded-for", "forwarded", "x-real-ip", "cf-connecting-ip"))
    )


def _check_mcp_command(con, request, columns, conn_id):
    """A connection that starts a command runs a program with the user's
    rights, and the app has no login: so a command is only taken from the
    computer the app runs on. From anywhere else (a phone or headset on
    the LAN, another machine) a connection can be used, switched and
    edited, as long as what it starts stays what was set up here."""
    if not columns.get("command") or _at_this_computer(request):
        return
    if os.environ.get("REXCLAW_MCP_REMOTE_COMMANDS") == "1":
        return
    if conn_id:
        kept = con.execute("SELECT command, args, env, cwd FROM mcp_connections WHERE id = ?",
                           (conn_id,)).fetchone()
        if kept and kept["command"] and local_mcp.entry_of(kept) == local_mcp.entry_of(columns):
            return
    raise AccessError(
        "A server started by a command runs a program on the computer Rexclaw runs on, so it can only be "
        "added or changed there: in the desktop app, or a browser on that computer opened at localhost. "
        "(To allow it from other devices, start Rexclaw with REXCLAW_MCP_REMOTE_COMMANDS=1.)")


def _mcp_draft(con, request, payload):
    """The one connection an editor draft describes, as a row local_mcp can
    connect to. A saved connection's bearer is write-only, so a blank one
    here means the stored one."""
    servers = _mcp_servers(payload)
    if len(servers) != 1:
        raise UserError("This config holds several servers: save it first, each becomes a connection of its own.")
    servers[0].pop("_active", None)
    _check_mcp_command(con, request, servers[0], payload.get("id"))
    draft = {**servers[0], "authorization": payload.get("authorization") or None,
             "allowed_tools": payload.get("allowed_tools")}
    if not draft["authorization"] and payload.get("id"):
        row = con.execute("SELECT authorization FROM mcp_connections WHERE id = ?",
                          (payload["id"],)).fetchone()
        draft["authorization"] = row["authorization"] if row else None
    return draft


@router.post("/mcp/list")
def mcp_list(payload: dict = Body(default={}), con=Depends(db_con)):
    agent_id = payload.get("agent_id")
    if not isinstance(agent_id, int):
        raise UserError("agent_id must be an integer.")
    rows = con.execute(
        "SELECT * FROM mcp_connections WHERE agent_id = ? ORDER BY sequence, id",
        (agent_id,),
    ).fetchall()
    out = []
    for r in rows:
        d = {k: r[k] for k in ("id", "agent_id") + _MCP_FIELDS}
        # Never echo the bearer back to the browser — write-only, like the API key.
        d["has_authorization"] = bool(d.pop("authorization"))
        entry = local_mcp.entry_of(r)
        d["config"] = json.dumps(entry, indent=2)
        d["is_url"] = not entry.get("command")
        # The editor's plain fields for a URL server.
        d["server_url"] = entry.get("url") or ""
        d["headers"] = json.dumps(entry["headers"]) if entry.get("headers") else ""
        d["oauth_client_id"] = (entry.get("oauth") or {}).get("clientId") or ""
        d["oauth_client_secret"] = (entry.get("oauth") or {}).get("clientSecret") or ""
        d["summary"] = entry["url"] if d["is_url"] else " ".join([entry["command"], *entry["args"]])
        d["signed_in"] = r["runs_on"] == "local" and local_mcp.signed_in(r)
        out.append(d)
    return out


@router.post("/mcp/save")
def mcp_save(request: Request, payload: dict = Body(default={}), con=Depends(db_con)):
    servers = _mcp_servers(payload)
    conn_id = payload.get("id")
    for columns in servers:
        _check_mcp_command(con, request, columns, conn_id)
    if conn_id and len(servers) > 1:
        raise UserError("This config holds several servers. Add it as a new connection: "
                        "each server becomes a connection of its own.")
    common = {k: payload[k] for k in _MCP_FIELDS if k in payload and k not in ("server_label", "runs_on")}
    # Blank bearer on update = keep the stored one (the field is write-only in
    # the UI); the literal null clears it.
    if common.get("authorization") == "":
        del common["authorization"]
    ids = []
    for columns in servers:
        active = columns.pop("_active", None)
        updates = {**common, **columns}
        if columns["command"]:
            updates["authorization"] = None   # a bearer belongs to a URL
        if not updates.get("name") or len(servers) > 1:
            updates["name"] = columns["server_label"]
        if conn_id:
            cols = ", ".join(f"{k} = ?" for k in updates)
            con.execute(f"UPDATE mcp_connections SET {cols} WHERE id = ?",
                        (*updates.values(), conn_id))
            ids.append(conn_id)
        else:
            if not isinstance(payload.get("agent_id"), int):
                raise UserError("agent_id is required.")
            updates["agent_id"] = payload["agent_id"]
            if active is not None:
                updates["active"] = active
            cols = ", ".join(updates)
            marks = ", ".join("?" * len(updates))
            cur = con.execute(f"INSERT INTO mcp_connections ({cols}) VALUES ({marks})",
                              tuple(updates.values()))
            ids.append(cur.lastrowid)
    con.commit()
    local_mcp.reset()
    return {"ok": True, "id": ids[0], "ids": ids}


@router.post("/mcp/delete")
def mcp_delete(payload: dict = Body(default={}), con=Depends(db_con)):
    conn_id = payload.get("id")
    if not isinstance(conn_id, int):
        raise UserError("id must be an integer.")
    con.execute("DELETE FROM mcp_connections WHERE id = ?", (conn_id,))
    con.commit()
    local_mcp.reset()
    return {"ok": True}


@router.post("/mcp/test")
def mcp_test(request: Request, payload: dict = Body(default={}), con=Depends(db_con)):
    """Connect to a server as the editor's draft describes it and list its
    tools."""
    draft = _mcp_draft(con, request, payload)
    try:
        return {"ok": True, "tools": local_mcp.probe(draft)}
    except (RuntimeError, ValueError) as e:
        return {"ok": False, "error": str(e)}


# Signing in to a URL server with OAuth (local_mcp.sign_in). The editor
# starts it, opens the page the server sends the user to, and polls the
# state until the browser has come back to the callback below.
@router.post("/mcp/oauth/start")
def mcp_oauth_start(request: Request, payload: dict = Body(default={}), con=Depends(db_con)):
    draft = _mcp_draft(con, request, payload)
    origin = str(payload.get("origin") or "")
    if not origin.startswith(("http://", "https://")):
        raise UserError("origin must be this app's address.")
    try:
        return local_mcp.sign_in(draft, origin)
    except (RuntimeError, ValueError) as e:
        return {"error": str(e)}


@router.post("/mcp/oauth/state")
def mcp_oauth_state(request: Request, payload: dict = Body(default={}), con=Depends(db_con)):
    draft = _mcp_draft(con, request, payload)
    try:
        return {**local_mcp.sign_in_state(draft), "signed_in": local_mcp.signed_in(draft)}
    except (RuntimeError, ValueError) as e:
        return {"state": "error", "error": str(e), "signed_in": False}


@router.post("/mcp/oauth/sign_out")
def mcp_oauth_sign_out(request: Request, payload: dict = Body(default={}), con=Depends(db_con)):
    local_mcp.sign_out(_mcp_draft(con, request, payload))
    return {}


@router.get("/mcp/oauth/callback")
def mcp_oauth_callback(state: str = "", code: str = "", iss: str = "",
                       error: str = "", error_description: str = ""):
    """Where the server's sign-in page sends the browser back to."""
    failure = (error_description or error) if (error or not code) else ""
    if not code and not error:
        failure = "the sign-in page sent no code back"
    known = local_mcp.sign_in_answer(state, code, iss or None, failure)
    if not known:
        message = "This sign-in is no longer waiting for an answer. Start it again from the connection's editor."
    elif failure:
        message = f"The sign-in did not go through: {failure}"
    else:
        message = "Signed in. You can close this tab and go back to Rexclaw."
    return HTMLResponse(
        "<!doctype html><meta charset=utf-8><title>Rexclaw</title>"
        "<body style='font-family:system-ui,sans-serif;margin:3rem;max-width:40rem'>"
        f"<p>{html.escape(message)}</p></body>")


@router.post("/sessions/list")
def sessions_list(payload: dict = Body(default={}), con=Depends(db_con)):
    """Unified session archive (voice + text) for the Sessions tab. Returns
    everything — filtering/search happens client-side, mirroring the
    Memories tab. call_parent_session_id lets the UI nest group-call peer
    legs under their primary session. Unlike the chat history/resume lists
    this archive INCLUDES origin='delegated' task workspaces (it's the
    audit surface), labelled via `origin`."""
    rows = con.execute(
        "SELECT s.id, s.name, s.agent_id, s.mode, s.state, s.origin, s.started_at,"
        " s.ended_at,"
        " s.last_active_at, s.summary, s.call_parent_session_id,"
        " s.delegate_parent_session_id, a.name AS agent_name,"
        " (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id AND m.is_summary_rollup = 0)"
        "   AS message_count"
        " FROM sessions s LEFT JOIN agents a ON a.id = s.agent_id"
        " ORDER BY s.last_active_at DESC, s.id DESC LIMIT ?",
        (int(payload.get("limit") or 500),),
    ).fetchall()
    return [dict(r) for r in rows]


@router.post("/sessions/messages")
def sessions_messages(payload: dict = Body(default={}), con=Depends(db_con)):
    """Read-only transcript of one session, in the shape the Transcript
    component renders (state.messages rows). Unlike resume, this never
    reactivates the session or touches xAI.

    `recent: true` returns what a resume would display instead of the full
    audit view: the same model-only prompt rows hidden, capped at the
    configured transcript display limit. The chat view uses it to preview
    a companion's last conversation before the user resumes it."""
    from .common import resolve_session
    session = resolve_session(con, payload.get("id"))
    if payload.get("recent"):
        from ..db import get_config
        from ..session_service import _transcript_rows
        rows, _truncated = _transcript_rows(
            con, session, limit=get_config(con)["transcript_display_limit"] or 0,
        )
    else:
        rows = con.execute(
            "SELECT * FROM messages WHERE session_id = ? AND is_summary_rollup = 0"
            " ORDER BY sequence ASC, id ASC",
            (session["id"],),
        ).fetchall()
    out = []
    hb_cache = {}
    for m in rows:
        entry = {
            "sequence": m["sequence"],
            "role": m["role"],
            # tool_result rows store their payload in tool_result_json; the
            # transcript renderer reads row content.
            "content": (m["tool_result_json"] or m["content"] or "")
                       if m["role"] == "tool_result" else (m["content"] or ""),
            "speaker": m["speaker"],
            "tool_name": m["tool_name"],
            "tool_arguments_json": m["tool_arguments_json"],
            # The Transcript component pairs tool_call/tool_result rows by
            # call id; without it, adjacency guessing mispairs multi-tool
            # turns.
            "xai_call_id": m["xai_call_id"],
            # Display grouping for rows a silent heartbeat or an incoming
            # companion text wrote.
            "fold": heartbeat.transcript_tag(con, m, hb_cache),
            # Google Search suggestions shown with a reply.
            "grounding": store.grounding_of(m),
            # Lines the reply filter cut from it.
            "filtered": reply_filter.cut_of(m),
        }
        atts = con.execute(
            "SELECT xai_file_id, filename, size_bytes FROM message_attachments"
            " WHERE message_id = ? ORDER BY id", (m["id"],),
        ).fetchall()
        if atts:
            entry["attachments"] = [dict(a) for a in atts]
        out.append(entry)
    agent = con.execute("SELECT name FROM agents WHERE id = ?", (session["agent_id"],)).fetchone()
    return {"mode": session["mode"], "agent_name": agent["name"] if agent else None, "messages": out}


@router.post("/sessions/rename")
def sessions_rename(payload: dict = Body(default={}), con=Depends(db_con)):
    from .common import resolve_session
    session = resolve_session(con, payload.get("id"))
    name = str(payload.get("name") or "").strip()
    if not name:
        raise UserError("Session name cannot be empty.")
    # title_generated=1 so the auto-titler never clobbers a user-chosen name.
    con.execute("UPDATE sessions SET name = ?, title_generated = 1 WHERE id = ?",
                (name[:120], session["id"]))
    con.commit()
    return {"ok": True}


@router.post("/sessions/summary")
def sessions_summary(payload: dict = Body(default={}), con=Depends(db_con)):
    """User-edited conversation summary. sessions.summary is the display
    copy; what a resume actually replays to the model is the live rollup
    message (is_summary_rollup=1, not yet absorbed by a newer rollup), so
    both are updated — otherwise the edit would never reach the companion.
    The next compaction folds the edited text in as its [Prior summary]."""
    from .common import resolve_session
    session = resolve_session(con, payload.get("id"))
    summary = str(payload.get("summary") or "").strip()
    if not summary:
        raise UserError("Summary cannot be empty.")
    con.execute("UPDATE sessions SET summary = ? WHERE id = ?", (summary, session["id"]))
    con.execute(
        "UPDATE messages SET content = ? WHERE id = ("
        "  SELECT id FROM messages WHERE session_id = ? AND is_summary_rollup = 1"
        "  AND is_summarized_into IS NULL ORDER BY sequence DESC, id DESC LIMIT 1)",
        (summary, session["id"]),
    )
    con.commit()
    return {"ok": True}


@router.post("/sessions/compact")
def sessions_compact(payload: dict = Body(default={}), con=Depends(db_con)):
    """Manual compaction from the Sessions tab (see manual_compact)."""
    from .common import resolve_session
    from .. import session_service
    return session_service.manual_compact(con, resolve_session(con, payload.get("id")))


@router.post("/sessions/delete")
def sessions_delete(payload: dict = Body(default={}), con=Depends(db_con)):
    """Delete a session and its messages (FK cascade). Linked rows survive
    sanely: memory episodes and imagine images keep their content
    (session_id → NULL), and group-call peer sessions become top-level
    (call_parent_session_id → NULL). Active sessions need `force` — the
    Sessions tab sends it after warning that a call or chat still open on
    the session saves nothing more: sessions can linger as active after a
    window closed mid-call, and those had no way out."""
    from .common import resolve_session
    session = resolve_session(con, payload.get("id"))
    if session["state"] == "active" and not payload.get("force"):
        raise UserError("This session is active — end it before deleting.")
    con.execute("DELETE FROM sessions WHERE id = ?", (session["id"],))
    con.commit()
    return {"ok": True}


@router.post("/memories/list")
def memories_list(payload: dict = Body(default={}), con=Depends(db_con)):
    rows = con.execute(
        "SELECT m.*, a.name AS agent_name FROM memories m"
        " LEFT JOIN agents a ON a.id = m.agent_id"
        " ORDER BY m.created_at DESC, m.id DESC",
    ).fetchall()
    return [
        {
            "id": r["id"],
            "agent_id": r["agent_id"],
            "agent_name": r["agent_name"],
            "scope": r["scope"],
            "memory_type": r["memory_type"],
            "content": r["content"],
            "keywords": r["keywords"],
            "transcript": r["transcript"],
            "tags": r["tags"],
            "source": r["source"],
            "created_at": r["created_at"],
            "last_used_at": r["last_used_at"],
        }
        for r in rows
    ]


@router.post("/memories/neighbours")
def memories_neighbours(payload: dict = Body(default={}), con=Depends(db_con)):
    """The Memory Galaxy's similarity graph by meaning, among the memories it
    shows. `neighbours` is null until all of them are embedded — the map then
    keeps its word-based graph."""
    ids = [i for i in (payload.get("ids") or []) if isinstance(i, int)]
    k = max(1, min(int(payload.get("k") or 8), 50))
    return {"neighbours": memory_vectors.neighbours(con, ids, k)}


@router.post("/memories/topic-terms")
def memories_topic_terms(payload: dict = Body(default={}), con=Depends(db_con)):
    """The Memory Galaxy's names re-ranked by meaning (BERTopic's
    KeyBERTInspired): one word list per topic, or null without vectors."""
    topics = []
    for t in payload.get("topics") or []:
        t = t if isinstance(t, dict) else {}
        topics.append(([i for i in (t.get("docs") or []) if isinstance(i, int)],
                       list(dict.fromkeys(w for w in (t.get("words") or []) if isinstance(w, str) and w))))
    return {"terms": memory_vectors.topic_terms(con, topics)}


@router.post("/memories/save")
def memories_save(payload: dict = Body(default={}), con=Depends(db_con)):
    """Create or update a memory from the UI. Manual creations are 'fact'
    rows (episodes only come from session rollups); editing an episode keeps
    its type and additionally allows retouching the keyword index that recall
    scores against."""
    memory_id = payload.get("id")
    content = (payload.get("content") or "").strip()
    if not content:
        raise UserError("Memory content is required.")
    if len(content) > memory_tools.CONTENT_MAX_LEN:
        raise UserError("Memory content is too long.")
    scope = payload.get("scope") or "recall"
    if scope not in ("core", "recall"):
        raise UserError("scope must be 'core' or 'recall'.")
    agent_id = payload.get("agent_id")
    if agent_id is not None:
        if not isinstance(agent_id, int) or not con.execute(
            "SELECT 1 FROM agents WHERE id = ?", (agent_id,)
        ).fetchone():
            raise UserError("Companion not found.")
    tags = memory_tools._normalize_tags(payload.get("tags"))

    if memory_id:
        row = con.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
        if not row:
            raise UserError("Memory not found.")
        vals = {"content": content, "scope": scope, "agent_id": agent_id, "tags": tags}
        if row["memory_type"] == "episode" and "keywords" in payload:
            vals["keywords"] = (payload.get("keywords") or "").strip() or None
        cols = ", ".join(f"{k} = ?" for k in vals)
        con.execute(f"UPDATE memories SET {cols} WHERE id = ?", (*vals.values(), memory_id))
    else:
        cur = con.execute(
            "INSERT INTO memories (agent_id, scope, memory_type, content, tags, source, created_at)"
            " VALUES (?, ?, 'fact', ?, ?, 'user_explicit', ?)",
            (agent_id, scope, content, tags, utcnow()),
        )
        memory_id = cur.lastrowid
    con.commit()
    return {"ok": True, "id": memory_id}


@router.post("/memories/delete")
def memories_delete(payload: dict = Body(default={}), con=Depends(db_con)):
    memory_id = payload.get("id")
    if not isinstance(memory_id, int):
        raise UserError("id must be an integer.")
    con.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
    con.commit()
    return {"ok": True}


# Portable memories file: versioned JSON shared with the Odoo module, whose
# memory model mirrors this schema field-for-field. Companions travel by name
# (integer ids are database-local), and derived/provenance columns (id,
# session_id) are dropped — they can't survive a transfer anyway. The format
# itself (and the entry-import loop, shared with companion packages) lives in
# server/transfer.py.


@router.post("/memories/export")
def memories_export(payload: dict = Body(default={}), con=Depends(db_con)):
    """Optional filter: an 'agent_id' key in the payload narrows the export —
    an int exports that companion's memories only, an explicit null exports
    only the shared (global) ones. Omit the key to export everything."""
    where, params = "", ()
    if "agent_id" in payload:
        agent_id = payload["agent_id"]
        if agent_id is None:
            where = " WHERE m.agent_id IS NULL"
        else:
            if not isinstance(agent_id, int) or not con.execute(
                "SELECT 1 FROM agents WHERE id = ?", (agent_id,)
            ).fetchone():
                raise UserError("Companion not found.")
            where = " WHERE m.agent_id = ?"
            params = (agent_id,)
    rows = con.execute(
        "SELECT m.*, a.name AS agent_name FROM memories m"
        " LEFT JOIN agents a ON a.id = m.agent_id"
        + where +
        " ORDER BY m.created_at, m.id",
        params,
    ).fetchall()
    return {
        "format": transfer.MEMORIES_FILE_FORMAT,
        "version": transfer.MEMORIES_FILE_VERSION,
        "exported_at": utcnow(),
        "memories": [transfer.memory_entry(r, r["agent_name"]) for r in rows],
    }


@router.post("/memories/import")
def memories_import(payload: dict = Body(default={}), con=Depends(db_con)):
    """Import a memories JSON file (see memories_export). Companions are
    matched by name (case-insensitive); entries for companions that don't
    exist here are skipped and reported, not silently made global — create or
    rename the companion and re-import, which is safe because entries that
    already exist (same companion, type and content) are skipped as
    duplicates. Any invalid entry aborts the whole import (the per-request
    connection rolls back on error), so a file never half-imports."""
    entries = transfer.check_memories_file(payload)
    agents_by_name = {
        r["name"].strip().lower(): r["id"]
        for r in con.execute("SELECT id, name FROM agents").fetchall()
    }

    def resolve(agent_name):
        if not agent_name:
            return None
        return agents_by_name.get(agent_name.lower(), transfer.UNKNOWN_AGENT)

    imported, duplicates, unknown_agents = transfer.import_memory_entries(
        con, entries, resolve)
    con.commit()
    return {
        "ok": True,
        "imported": imported,
        "duplicates": duplicates,
        "unknown_agents": sorted(unknown_agents),
    }


@router.post("/imagine/list")
def imagine_list(payload: dict = Body(default={}), con=Depends(db_con)):
    """Generated and shared files (images, videos, uploads, screenshots).
    Optional `session_ids` narrows to what came out of those sessions —
    the Sessions tab passes a call plus its group-call peer legs."""
    # Homework rewards stay out until they are earned.
    where, params = f" WHERE i.id NOT IN ({homework.SEALED_IMAGES})", []
    session_ids = payload.get("session_ids")
    if isinstance(session_ids, list):
        ids = [int(x) for x in session_ids if str(x).strip().lstrip("-").isdigit()]
        if not ids:
            return []
        where += f" AND i.session_id IN ({','.join('?' * len(ids))})"
        params.extend(ids)
    params.append(int(payload.get("limit") or 100))
    rows = con.execute(
        "SELECT i.*, a.name AS agent_name FROM imagine_images i"
        " JOIN agents a ON a.id = i.agent_id"
        + where +
        " ORDER BY i.created_at DESC, i.id DESC LIMIT ?",
        params,
    ).fetchall()
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "agent_id": r["agent_id"],
            "agent_name": r["agent_name"],
            "kind": r["kind"],
            "prompt": r["prompt"],
            "image_url": r["image_path"],
            "mimetype": r["mimetype"],
            "created_at": r["created_at"],
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Wake-word model management (voice activation)
# ---------------------------------------------------------------------------
# The browser spots wake phrases locally with a Vosk model (vosk-browser
# WASM) — keeping standby listening offline and unbilled. Models are ~40-50MB
# per language, so they are fetched once server-side from alphacephei.com and
# converted zip → tar.gz (the format vosk-browser loads), then served
# same-origin under /files/wake_models/. Download runs in a background thread;
# the UI polls /wake/model/status.

_WAKE_MODELS_DIR = FILES_DIR / "wake_models"
# lang → {"state": "downloading"|"error", "progress": float, "error": str}
_wake_jobs = {}
_wake_lock = threading.Lock()


def _wake_model_path(lang):
    return _WAKE_MODELS_DIR / f"{lang}.tar.gz"


def _wake_model_file(lang):
    """(path, url) of the ready model, or (None, None).

    Two sources: the runtime-downloaded copy in the user's data dir, and the
    copy release packages bundle under assets/wake_models (fetched at build
    time by scripts/fetch_wake_model.py into the desktop zip and Docker
    image, so those installs work offline out of the box). Source checkouts
    ship no bundled models - they use the download path as before. The user
    copy wins so a re-download can supersede a stale bundled model."""
    user = _wake_model_path(lang)
    if user.is_file():
        return user, f"/files/wake_models/{lang}.tar.gz"
    bundled = ASSETS_DIR / "wake_models" / f"{lang}.tar.gz"
    if bundled.is_file():
        return bundled, f"/assets/wake_models/{lang}.tar.gz"
    return None, None


def _wake_download(lang, model_name):
    """Background worker: fetch the model zip and repack it as tar.gz."""
    import requests

    url = f"https://alphacephei.com/vosk/models/{model_name}.zip"
    try:
        _WAKE_MODELS_DIR.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=str(_WAKE_MODELS_DIR)) as tmp:
            tmp = Path(tmp)
            zip_path = tmp / "model.zip"
            with requests.get(url, stream=True, timeout=60) as resp:
                resp.raise_for_status()
                total = int(resp.headers.get("content-length") or 0)
                done = 0
                with open(zip_path, "wb") as fh:
                    for chunk in resp.iter_content(chunk_size=1 << 18):
                        fh.write(chunk)
                        done += len(chunk)
                        if total:
                            with _wake_lock:
                                job = _wake_jobs.get(lang)
                                if job:
                                    # Cap at 0.9 — the repack below is the rest.
                                    job["progress"] = 0.9 * done / total
            with zipfile.ZipFile(zip_path) as zf:
                zf.extractall(tmp / "unpacked")
            # The zip contains one top-level model directory — keep that
            # directory name in the tar so vosk-browser finds the model root.
            roots = [p for p in (tmp / "unpacked").iterdir() if p.is_dir()]
            if not roots:
                raise RuntimeError("model archive had no directory inside")
            out_tmp = tmp / "model.tar.gz"
            with tarfile.open(out_tmp, "w:gz") as tf:
                tf.add(roots[0], arcname=roots[0].name)
            # Atomic-ish move into place; replace() so a re-download updates.
            shutil.move(str(out_tmp), str(_wake_model_path(lang)))
        with _wake_lock:
            _wake_jobs.pop(lang, None)
        _logger.info("wake model %s ready (%s)", lang, model_name)
    except Exception as exc:  # noqa: BLE001 — surfaced to the UI verbatim
        _logger.exception("wake model download failed (%s)", lang)
        with _wake_lock:
            _wake_jobs[lang] = {"state": "error", "progress": 0, "error": str(exc)}


def _wake_status(lang):
    path, url = _wake_model_file(lang)
    with _wake_lock:
        job = dict(_wake_jobs.get(lang) or {})
    if job.get("state") == "downloading":
        return {"lang": lang, "ready": False, "downloading": True,
                "progress": round(job.get("progress") or 0, 3), "error": None}
    out = {"lang": lang, "ready": path is not None, "downloading": False,
           "progress": 1.0 if path else 0, "error": job.get("error") or None}
    if path:
        out["url"] = url
        out["size_bytes"] = path.stat().st_size
    return out


@router.post("/wake/model/status")
def wake_model_status(payload: dict = Body(default={})):
    lang = str(payload.get("lang") or "en")
    if lang not in WAKE_MODELS:
        raise UserError(f"Unknown wake-word language '{lang}'.")
    return _wake_status(lang)


@router.post("/wake/model/prepare")
def wake_model_prepare(payload: dict = Body(default={})):
    """Kick off (or report) the model download for a language. Idempotent —
    an already-present model or in-flight download just returns status."""
    lang = str(payload.get("lang") or "en")
    model_name = WAKE_MODELS.get(lang)
    if not model_name:
        raise UserError(f"Unknown wake-word language '{lang}'.")
    if _wake_model_file(lang)[0] is not None:
        return _wake_status(lang)
    with _wake_lock:
        job = _wake_jobs.get(lang)
        if not job or job.get("state") == "error":
            _wake_jobs[lang] = {"state": "downloading", "progress": 0, "error": None}
            threading.Thread(
                target=_wake_download, args=(lang, model_name), daemon=True,
            ).start()
    return _wake_status(lang)
