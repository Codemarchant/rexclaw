# Copyright 2026 Codemarchant
"""Avatar packs: folder-convention avatar loading.

A pack is a folder containing an ``avatar.json`` manifest plus its VRM/VRMA/
GLB/image files. Two roots are scanned on every boot:

  * ``assets/avatars/<Pack>/``  — bundled packs shipped with the app,
                                  served under ``/assets/avatars/<Pack>/``
  * ``data/avatars/<Pack>/``    — user-installed packs ("drop a folder in"),
                                  served under ``/avatars/<Pack>/``

Manifest shape (all file references are pack-relative filenames, OR absolute
web paths starting with ``/`` for shared assets like the bundled grid scene):

    {
      "name": "Kira",
      "description": "optional",
      "sequence": 10,
      "vrm": "kira_default.vrm",
      "physical_description": "what the character looks like — face, hair,
                                build, species… (fed to the LLM)",
      "main_outfit_name": "Lab coat",           // what the main VRM wears;
      "main_outfit_description": "…",           // the wardrobe below has its own
      "vrma_idle": "idle.vrma",
      "motion_idle": "idle.motion3",     // optional; the rigged 2D looks' idle, a
                                         // Live2D motion file (.motion3.json too)
      "emotion_decay": true,             // optional; default true — emotions
                                         // settle back toward neutral after a beat
      "restrict_base_gestures": true,    // optional; default false — with true, only
      "base_gestures": "greeting,goodbye",  // these built-in play_gesture ids are
                                         // offered (empty list = built-ins off)
      "restrict_rig_gestures": true,     // optional; the same two for the motions
      "rig_gestures": "wave,croak",      // a rigged 2D look (.iki) brings
      "rig_gesture_descriptions": {"croak": "when to play it"},  // optional; over
                                         // the descriptions in the rig's file
      "face_tuning": {"smile": 0.4},     // optional; per-look strength of the
                                         // face director's channels and the
                                         // own-emotion expressions (1 = as rigged)
      "face_map": {                      // optional; per-look: the model's own
        "channels": {"wink": {"ウィンク": 1}},  // shapes for a channel ({} = off),
        "feelings": {"happy": {"2": {      // and per feeling and level 1-3:
          "builtin": false,              // drop the level's built-in parts,
          "parts": {"smile": 0.6},       // play these channels and
          "shapes": {"はぁと": 1}}}}      // these shapes at these weights
      },
      "pose_tuning": {"arm_spread": 4},  // optional; per-look degrees added to
                                         // the procedural idle's measured arm
                                         // hang (+ wider, − closer; −10…25);
                                         // "weight_shift" / "hand_on_hip": false
                                         // stops the idle shifting its weight /
                                         // putting a hand on the hip
      "neural_motion": {"model": "neural_model", "style": "Maya"},  // optional;
                                         // neural body motion taken when switching
                                         // to this companion (style by name; either
                                         // skipped where not installed)
      "outfits": [
        {"name": "Winter", "vrm": "kira_winter.vrm", "description": "…",
         "face_tuning": {}, "face_map": {}, "pose_tuning": {}},  // optional; the
                                         // outfit model's own
        {"name": "Sketch", "vrm": "sketch.png",   // a PNG look: an image
         "frames": {"mouth_open": "sketch_mo.png",       // instead of a VRM,
                    "eyes_closed": "sketch_ec.png",      // with optional
                    "mouth_open_eyes_closed": "sketch_moec.png"}}  // PNGtuber
                                         // frames (web png_puppet.js); the
                                         // main look takes "frames" the same way
      ],
      "gestures": [
        {"enum": "wave_hello", "vrma": "wave.vrma", "description": "…",
         "loop": false},
        {"enum": "dance_together", "type": "combo", "vrma": "dance_a.vrma",
         "description": "…", "loop": true,
         "partner_avatar": "Ara",            // existing avatar (pack key or name), OR:
         "partner_vrm": "partner.vrm",       // dedicated model when no partner_avatar
         "partner_vrma": "dance_b.vrma",     // required — the partner's clip
         "base_offset": [0, 0, 0], "base_rotation": [0, 0, 0],
         "partner_offset": [0.6, 0, 0], "partner_rotation": [0, 0, 0],
         "partner_scale": 1.0}
      ],
      "backgrounds": [
        {"name": "Charcoal", "type": "static", "preset": "vignette_charcoal"},
        {"name": "Beach", "type": "scene", "glb": "beach.glb",
         "scale": 1.0, "offset": [0, 0, 0], "rotation_y": 0,
         "is_default": false},
        {"name": "Poster", "type": "image", "image": "poster.jpg"},
        {"name": "Rain loop", "type": "video", "video": "rain.mp4"},  // muted, looping
        {"name": "Tavern", "type": "scene", "glb": "tavern.glb",
         "music": "Tavern jig"}           // optional: track (or "playlist:NAME")
                                         // started when switched to in a call
      ],
      "playlists": [                     // optional: tracks played in turn
        {"name": "Evening", "tracks": ["Tavern jig", "Space pad"], "default": true}
      ],
      "music_library": true,             // optional; default true — the whole
                                         // music library plays as well as "music"
      "music": [                         // background music in calls (call_music.py)
        {"name": "Tavern jig", "file": "jig.ogg", "description": "…", "credit": "…"},
        {"name": "Space pad", "file": "/assets/audio/beds/space-pad.ogg"}
      ],
      "sound_effects_library": true,     // optional; default true — the whole
                                         // sound effect library is offered as
                                         // well as "sound_effects"
      "sound_effects_off": ["air-horn"], // optional: library effects this
                                         // avatar leaves out, by name
      "sound_effects": [               // sound effects in calls (sound_effects.py);
                                         // the description says when to use it
        {"name": "ship-bell", "file": "bell.ogg", "description": "…", "credit": "…"},
        {"name": "rimshot", "file": "/assets/audio/effects/rimshot.mp3"}
      ]
    }

Scanning upserts on ``avatars.pack_key`` (= the folder name) so re-boots pick
up manifest edits without duplicating rows, and agent → avatar links survive.
Child rows (outfits/gestures/backgrounds) are replaced wholesale on each scan
— they carry no cross-references that need stable ids. Rows that predate the
pack system (no pack_key) are adopted by exact name match so existing
databases migrate in place.

A malformed pack is skipped with a logged warning — one bad manifest must
never take the app down.
"""
import json
import logging
import re
from pathlib import Path

from .browser_tools import _BUILTIN_GESTURE_IDS
from .db import ASSETS_DIR, DATA_DIR, FILES_DIR

_logger = logging.getLogger(__name__)

USER_PACKS_DIR = DATA_DIR / "avatars"
# Shared user asset library: files dropped in data/assets/ are served at
# /user-assets/… and can be referenced from ANY pack's manifest by that
# absolute path — one copy of a background GLB / gesture VRMA instead of a
# duplicate upload per avatar. The editor surfaces them via a library picker
# (list_shared_assets → /api/avatars/shared_assets).
USER_ASSETS_DIR = DATA_DIR / "assets"

# Mirror the validation the Odoo gesture model enforced: lowercase identifier,
# and no shadowing of the built-in pack (the static catalog wins in the JS
# dispatcher, so a shadowed custom clip would be unreachable).
_GESTURE_ENUM_RE = re.compile(r"^[a-z][a-z0-9_]*$")
_RESERVED_GESTURES = set(_BUILTIN_GESTURE_IDS) | {"idle"}

# Preset keys must match BACKGROUND_PRESETS in web/src/services/avatar_renderer.js.
_KNOWN_PRESETS = {
    "gradient_indigo", "gradient_slate", "gradient_studio",
    "vignette_charcoal", "vignette_studio", "vignette_navy",
    "solid_dark", "solid_light", "solid_black",
}


def _resolve(ref, pack_dir, url_base, *, pack, field):
    """Manifest file reference → web path, or None (with a warning).

    Pack-relative filenames must exist inside the pack folder. Absolute web
    paths (leading ``/``) pass through — used for shared bundled assets; the
    ``/assets/…`` form is existence-checked against disk, other mounts are
    trusted.
    """
    if not ref or not isinstance(ref, str):
        return None
    if ref.startswith("/"):
        checked = {"/assets/": ASSETS_DIR, "/user-assets/": USER_ASSETS_DIR,
                   "/files/": FILES_DIR}   # library sounds (music tracks)
        for prefix, root in checked.items():
            if ref.startswith(prefix) and not (root / ref[len(prefix):]).is_file():
                _logger.warning("pack %s: %s points at missing %s — skipped", pack, field, ref)
                return None
        return ref
    if "/" in ref or "\\" in ref or ref.startswith("."):
        _logger.warning("pack %s: %s must be a plain filename in the pack folder, got %r — skipped",
                        pack, field, ref)
        return None
    if not (pack_dir / ref).is_file():
        _logger.warning("pack %s: %s file not found: %s — skipped", pack, field, ref)
        return None
    return f"{url_base}/{ref}"


def _vec3(value, default=(0.0, 0.0, 0.0)):
    """Manifest [x, y, z] triple → floats, falling back to `default` on any
    malformed shape. Used for combo-gesture offsets ([x,y,z] metres) and
    rotations ([yaw,pitch,roll] degrees)."""
    if isinstance(value, list) and len(value) == 3:
        try:
            return (float(value[0]), float(value[1]), float(value[2]))
        except (TypeError, ValueError):
            pass
    return default


def _positive_number(value, default):
    """Manifest number field → float, falling back to `default` for
    anything missing, non-numeric or <= 0."""
    try:
        v = float(value)
    except (TypeError, ValueError):
        return default
    return v if v > 0 else default


def _text_or_none(value):
    """A manifest text field, stripped; None when absent or blank."""
    return (str(value).strip() or None) if isinstance(value, str) else None


def _face_tuning(value):
    """A look's `face_tuning` ({channel: strength}, 0-2, 1 = as rigged) →
    the JSON stored on its row, or None when there is nothing to change."""
    if not isinstance(value, dict):
        return None
    out = {}
    for k, v in value.items():
        try:
            v = float(v)
        except (TypeError, ValueError):
            continue
        if isinstance(k, str) and v >= 0 and v != 1:
            out[k] = round(min(v, 2.0), 3)
    return json.dumps(out, sort_keys=True) if out else None


# pose_tuning: arm_spread (degrees) widens (+) or narrows (−) the
# procedural idle's arm hang on top of the angle measured from the mesh;
# each idle event (web idle_motion.js IDLE_EVENTS) is a bool, default true,
# false to keep the procedural idle from playing it on a model it doesn't
# suit.
POSE_ARM_SPREAD_RANGE = (-10.0, 25.0)
POSE_IDLE_EVENTS = ("weight_shift", "hand_on_hip")
# An iki look's (web iki_puppet.js): how far its head and body follow the
# motion (1 = as they move, 0–2), and which of the rig's own expressions each
# emotion plays (absent = picked by name). `rig_idle` picks how it
# stands: "calm", "lively" or "poised" (web rig_idle.js), or "3d" like a 3D
# avatar; absent is the avatar's `motion_idle`, the rig's own Idle loop, or calm.
# `rig_figure` "waist" shows a full-length drawing from the waist up.
POSE_RIG_IDLES = ("calm", "lively", "poised", "3d")
POSE_RIG_GAINS = ("rig_head", "rig_body")
POSE_RIG_EXPRESSIONS = tuple(f"expression_{e}" for e in ("happy", "relaxed", "sad", "angry", "surprised"))


def _pose_tuning(value):
    """A look's `pose_tuning` → the JSON stored on its row, or None when
    there is nothing to change. arm_spread is clamped to
    POSE_ARM_SPREAD_RANGE and dropped at 0; an idle event is kept only when
    false (true is the default)."""
    if not isinstance(value, dict):
        return None
    out = {}
    try:
        lo, hi = POSE_ARM_SPREAD_RANGE
        spread = round(max(lo, min(hi, float(value.get("arm_spread", 0)))), 1)
        if spread:
            out["arm_spread"] = spread
    except (TypeError, ValueError):
        pass
    for event in POSE_IDLE_EVENTS:
        if value.get(event) is False:
            out[event] = False
    for key in POSE_RIG_GAINS:
        try:
            gain = round(max(0.0, min(2.0, float(value.get(key, 1)))), 2)
        except (TypeError, ValueError):
            continue
        if gain != 1:
            out[key] = gain
    if value.get("rig_idle") in POSE_RIG_IDLES:
        out["rig_idle"] = value["rig_idle"]
    if value.get("rig_figure") == "waist":
        out["rig_figure"] = "waist"
    for key in POSE_RIG_EXPRESSIONS:
        name = value.get(key)
        if isinstance(name, str) and name.strip():
            out[key] = name.strip()[:80]
    return json.dumps(out, sort_keys=True) if out else None


def _neural_motion(value):
    """The pack's `neural_motion` defaults → the JSON stored on its row, or None.
    The model and style named needn't be installed: they apply where they are."""
    from .neural_motion import avatar_defaults

    out = avatar_defaults(value)
    return json.dumps(out, sort_keys=True) if out else None


def _face_shapes(value, cap):
    """{morph: weight} → the weights above 0, capped; None when not a dict."""
    if not isinstance(value, dict):
        return None
    out = {}
    for k, v in value.items():
        try:
            v = float(v)
        except (TypeError, ValueError):
            continue
        if isinstance(k, str) and 0 < len(k) <= 128 and v > 0:
            out[k] = round(min(v, cap), 3)
    return out


def _face_map(value):
    """A look's `face_map` → the JSON stored on its row, or None when empty.
    `channels`: {channel: {morph: weight 0-2}}, where {} turns the channel
    off. `feelings`: {feeling: {"1"|"2"|"3": {builtin: false to drop the
    level's built-in parts, parts: {channel: 0-2}, shapes: {morph: 0-2}}}}.
    An older `moments` list ({feeling, from, shapes}) is read as shapes on
    each level from `from` up."""
    if not isinstance(value, dict):
        return None
    channels = {}
    raw_channels = value.get("channels")
    for ch, shapes in (raw_channels.items() if isinstance(raw_channels, dict) else ()):
        clean = _face_shapes(shapes, 2.0)
        if isinstance(ch, str) and 0 < len(ch) <= 64 and clean is not None:
            channels[ch] = clean
    raw_feelings = value.get("feelings")
    raw_feelings = {k: dict(v) for k, v in raw_feelings.items() if isinstance(v, dict)} \
        if isinstance(raw_feelings, dict) else {}
    raw_moments = value.get("moments")
    for m in (raw_moments if isinstance(raw_moments, list) else ()):
        if isinstance(m, dict) and isinstance(m.get("feeling"), str) and m.get("from") in (1, 2, 3):
            for level in range(m["from"], 4):
                setup = raw_feelings.setdefault(m["feeling"], {}).setdefault(str(level), {})
                if isinstance(setup, dict):
                    setup["shapes"] = {**(setup.get("shapes") or {}), **(m.get("shapes") or {})}
    feelings = {}
    for feeling, levels in raw_feelings.items():
        if not isinstance(feeling, str) or not 0 < len(feeling) <= 32:
            continue
        for level, setup in levels.items():
            if str(level) not in ("1", "2", "3") or not isinstance(setup, dict):
                continue
            clean = {"builtin": False} if setup.get("builtin") is False else {}
            parts = _face_shapes(setup.get("parts"), 2.0)
            shapes = _face_shapes(setup.get("shapes"), 2.0)
            if parts:
                clean["parts"] = parts
            if shapes:
                clean["shapes"] = shapes
            if clean:
                feelings.setdefault(feeling, {})[str(level)] = clean
    out = {k: v for k, v in (("channels", channels), ("feelings", feelings)) if v}
    return json.dumps(out, sort_keys=True, ensure_ascii=False) if out else None


PNG_LOOK_EXTS = (".png", ".jpg", ".jpeg", ".webp")
# Looks whose portraits the browser renders and saves beside the model (a PNG
# look is its own).
RENDERED_LOOK_EXTS = (".vrm", ".iki")
PNG_FRAME_KEYS = ("mouth_open", "eyes_closed", "mouth_open_eyes_closed")


def is_png_look(path):
    """True when a look's model file is an image (a PNG look), not a VRM."""
    return isinstance(path, str) and path.lower().endswith(PNG_LOOK_EXTS)


def _frames(look, model_path, pack_dir, url_base, *, pack, field):
    """A PNG look's extra frames → the JSON stored on its row ({key: web
    path}), or None for a VRM look or one without frames."""
    raw = look.get("frames")
    if not is_png_look(model_path) or not isinstance(raw, dict):
        return None
    out = {}
    for key in PNG_FRAME_KEYS:
        path = _resolve(raw.get(key), pack_dir, url_base, pack=pack, field=f"{field}.frames.{key}")
        if path:
            out[key] = path
    return json.dumps(out, sort_keys=True) if out else None


def _id_list(value):
    """Manifest id list (JSON array or comma-separated string) → the
    normalised comma-separated form stored in the DB, or None when empty."""
    if isinstance(value, str):
        parts = value.split(",")
    elif isinstance(value, (list, tuple)):
        parts = [str(p) for p in value]
    else:
        return None
    ids = sorted({p.strip() for p in parts if p and p.strip()})
    return ",".join(ids) or None


def _text_map(value):
    """Manifest {id: text} → the JSON stored in the DB (trimmed, no blanks),
    or None when empty."""
    if not isinstance(value, dict):
        return None
    out = {str(k): v.strip() for k, v in value.items() if isinstance(v, str) and v.strip()}
    return json.dumps(out, sort_keys=True, ensure_ascii=False) if out else None


def _name_list(value):
    """Manifest list of names → the JSON list stored in the DB (trimmed, no
    blanks or repeats), or None when empty."""
    if not isinstance(value, (list, tuple)):
        return None
    names = list(dict.fromkeys(str(n).strip() for n in value if str(n).strip()))
    return json.dumps(names, ensure_ascii=False) if names else None


def _upsert_avatar(con, pack_key, vals):
    """Insert or update the avatars row for this pack. Returns the row id.

    Resolution order: existing row with this pack_key → legacy row with the
    same name and no pack_key (adopted, so pre-pack databases keep their
    agent links) → fresh insert.
    """
    row = con.execute("SELECT id FROM avatars WHERE pack_key = ?", (pack_key,)).fetchone()
    if not row:
        row = con.execute(
            "SELECT id FROM avatars WHERE pack_key IS NULL AND name = ?",
            (vals["name"],),
        ).fetchone()
        if row:
            _logger.info("pack %s: adopted legacy avatar row id=%s", pack_key, row["id"])
    if row:
        con.execute(
            "UPDATE avatars SET pack_key = ?, name = ?, description = ?, sequence = ?,"
            " vrm_path = ?, vrma_idle_path = ?, motion_idle_path = ?, emotion_decay = ?, fidgets = ?,"
            " fidget_interval = ?, restrict_base_gestures = ?, base_gestures = ?,"
            " restrict_rig_gestures = ?, rig_gestures = ?, rig_gesture_descriptions = ?,"
            " physical_description = ?, main_outfit_name = ?, main_outfit_description = ?,"
            " face_tuning = ?, face_map = ?, pose_tuning = ?, music_library = ?, neural_motion = ?,"
            " sound_effects_library = ?, sound_effects_off = ?, frames = ?, active = 1 WHERE id = ?",
            (pack_key, vals["name"], vals["description"], vals["sequence"],
             vals["vrm_path"], vals["vrma_idle_path"], vals["motion_idle_path"], vals["emotion_decay"],
             vals["fidgets"], vals["fidget_interval"], vals["restrict_base_gestures"],
             vals["base_gestures"], vals["restrict_rig_gestures"], vals["rig_gestures"],
             vals["rig_gesture_descriptions"], vals["physical_description"],
             vals["main_outfit_name"], vals["main_outfit_description"], vals["face_tuning"],
             vals["face_map"], vals["pose_tuning"], vals["music_library"], vals["neural_motion"],
             vals["sound_effects_library"], vals["sound_effects_off"], vals["frames"], row["id"]),
        )
        return row["id"]
    cur = con.execute(
        "INSERT INTO avatars (pack_key, name, description, sequence, vrm_path, vrma_idle_path,"
        " motion_idle_path, emotion_decay, fidgets, fidget_interval, restrict_base_gestures, base_gestures,"
        " restrict_rig_gestures, rig_gestures, rig_gesture_descriptions,"
        " physical_description, main_outfit_name, main_outfit_description, face_tuning,"
        " face_map, pose_tuning, music_library, neural_motion, sound_effects_library,"
        " sound_effects_off, frames)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (pack_key, vals["name"], vals["description"], vals["sequence"],
         vals["vrm_path"], vals["vrma_idle_path"], vals["motion_idle_path"], vals["emotion_decay"],
         vals["fidgets"], vals["fidget_interval"], vals["restrict_base_gestures"],
         vals["base_gestures"], vals["restrict_rig_gestures"], vals["rig_gestures"],
         vals["rig_gesture_descriptions"], vals["physical_description"],
         vals["main_outfit_name"], vals["main_outfit_description"], vals["face_tuning"],
         vals["face_map"], vals["pose_tuning"], vals["music_library"], vals["neural_motion"],
         vals["sound_effects_library"], vals["sound_effects_off"], vals["frames"]),
    )
    return cur.lastrowid


def _scan_pack(con, pack_dir, url_root):
    pack_key = pack_dir.name
    manifest_path = pack_dir / "avatar.json"
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as e:
        _logger.warning("pack %s: unreadable avatar.json (%s) — skipped", pack_key, e)
        return None
    if not isinstance(manifest, dict):
        _logger.warning("pack %s: avatar.json must be a JSON object — skipped", pack_key)
        return None

    url_base = f"{url_root}/{pack_key}"
    vrm_path = _resolve(manifest.get("vrm"), pack_dir, url_base, pack=pack_key, field="vrm")
    if not vrm_path:
        _logger.warning("pack %s: no usable main `vrm` — pack skipped", pack_key)
        return None

    avatar_id = _upsert_avatar(con, pack_key, {
        "name": str(manifest.get("name") or pack_key),
        "description": manifest.get("description") or None,
        "sequence": int(manifest.get("sequence") or 10),
        "vrm_path": vrm_path,
        "vrma_idle_path": _resolve(manifest.get("vrma_idle"), pack_dir, url_base,
                                   pack=pack_key, field="vrma_idle"),
        "motion_idle_path": _resolve(manifest.get("motion_idle"), pack_dir, url_base,
                                     pack=pack_key, field="motion_idle"),
        # Only an explicit false opts out — absent (all pre-existing packs)
        # means on.
        "emotion_decay": 0 if manifest.get("emotion_decay") is False else 1,
        "fidgets": 0 if manifest.get("fidgets") is False else 1,
        "fidget_interval": _positive_number(manifest.get("fidget_interval"), 10.0),
        "restrict_base_gestures": 1 if manifest.get("restrict_base_gestures") is True else 0,
        "base_gestures": _id_list(manifest.get("base_gestures")),
        "restrict_rig_gestures": 1 if manifest.get("restrict_rig_gestures") is True else 0,
        "rig_gestures": _id_list(manifest.get("rig_gestures")),
        "rig_gesture_descriptions": _text_map(manifest.get("rig_gesture_descriptions")),
        "physical_description": _text_or_none(manifest.get("physical_description")),
        "main_outfit_name": _text_or_none(manifest.get("main_outfit_name")),
        "main_outfit_description": _text_or_none(manifest.get("main_outfit_description")),
        "face_tuning": _face_tuning(manifest.get("face_tuning")),
        "face_map": _face_map(manifest.get("face_map")),
        "pose_tuning": _pose_tuning(manifest.get("pose_tuning")),
        "music_library": 0 if manifest.get("music_library") is False else 1,
        "neural_motion": _neural_motion(manifest.get("neural_motion")),
        "sound_effects_library": 0 if manifest.get("sound_effects_library") is False else 1,
        "sound_effects_off": _name_list(manifest.get("sound_effects_off")),
        "frames": _frames(manifest, vrm_path, pack_dir, url_base, pack=pack_key, field="vrm"),
    })

    # Children are replaced wholesale — manifest is the source of truth.
    con.execute("DELETE FROM avatar_gestures WHERE avatar_id = ?", (avatar_id,))
    con.execute("DELETE FROM avatar_backgrounds WHERE avatar_id = ?", (avatar_id,))
    con.execute("DELETE FROM avatar_music WHERE avatar_id = ?", (avatar_id,))

    seen_tracks = set()
    for i, m in enumerate(manifest.get("music") or []):
        if not isinstance(m, dict):
            continue
        name = str(m.get("name") or "").strip()
        path = _resolve(m.get("file"), pack_dir, url_base, pack=pack_key, field=f"music[{i}].file")
        if not name or not path or name.lower() in seen_tracks:
            continue
        seen_tracks.add(name.lower())
        con.execute(
            "INSERT INTO avatar_music (avatar_id, name, sequence, file_path, description, credit)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (avatar_id, name, (i + 1) * 10, path, str(m.get("description") or ""),
             str(m.get("credit") or "")),
        )

    con.execute("DELETE FROM avatar_sound_effects WHERE avatar_id = ?", (avatar_id,))
    seen_effects = set()
    for i, e in enumerate(manifest.get("sound_effects") or []):
        if not isinstance(e, dict):
            continue
        name = str(e.get("name") or "").strip()
        path = _resolve(e.get("file"), pack_dir, url_base, pack=pack_key, field=f"sound_effects[{i}].file")
        if not name or not path or name.lower() in seen_effects:
            continue
        seen_effects.add(name.lower())
        con.execute(
            "INSERT INTO avatar_sound_effects (avatar_id, name, sequence, file_path, description, credit)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (avatar_id, name, (i + 1) * 10, path, str(e.get("description") or ""),
             str(e.get("credit") or "")),
        )

    con.execute("DELETE FROM avatar_playlists WHERE avatar_id = ?", (avatar_id,))
    seen_lists, saw_default_list = set(), False
    for i, p in enumerate(manifest.get("playlists") or []):
        if not isinstance(p, dict):
            continue
        name = str(p.get("name") or "").strip()
        names = [str(t).strip() for t in p.get("tracks") or [] if str(t).strip()]
        if not name or not names or name.lower() in seen_lists:
            continue
        seen_lists.add(name.lower())
        is_default = bool(p.get("default")) and not saw_default_list
        saw_default_list = saw_default_list or is_default
        con.execute(
            "INSERT INTO avatar_playlists (avatar_id, name, sequence, tracks, is_default)"
            " VALUES (?, ?, ?, ?, ?)",
            (avatar_id, name, (i + 1) * 10, json.dumps(names), int(is_default)),
        )

    # Outfits keep their row (and id) by name across rescans: a call's
    # change_outfit tool holds the ids it started with, and a save mid-call
    # (create_outfit adding one, the editor) must not reissue them. New
    # names get new rows; names gone from the manifest lose theirs.
    existing = {}
    for r in con.execute("SELECT id, name FROM avatar_outfits WHERE avatar_id = ? ORDER BY id",
                         (avatar_id,)):
        existing.setdefault(r["name"].lower(), r["id"])
    kept = []
    for i, o in enumerate(manifest.get("outfits") or []):
        if not isinstance(o, dict):
            continue
        path = _resolve(o.get("vrm"), pack_dir, url_base, pack=pack_key, field=f"outfits[{i}].vrm")
        if not path:
            continue
        name = str(o.get("name") or f"Outfit {i + 1}")
        vals = ((i + 1) * 10, path, o.get("description") or None, _face_tuning(o.get("face_tuning")),
                _face_map(o.get("face_map")), _pose_tuning(o.get("pose_tuning")),
                _frames(o, path, pack_dir, url_base, pack=pack_key, field=f"outfits[{i}]"))
        row_id = existing.pop(name.lower(), None)
        if row_id:
            con.execute(
                "UPDATE avatar_outfits SET name = ?, sequence = ?, vrm_path = ?, outfit_description = ?,"
                " face_tuning = ?, face_map = ?, pose_tuning = ?, frames = ? WHERE id = ?",
                (name, *vals, row_id))
        else:
            row_id = con.execute(
                "INSERT INTO avatar_outfits (avatar_id, name, sequence, vrm_path, outfit_description,"
                " face_tuning, face_map, pose_tuning, frames) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (avatar_id, name, *vals)).lastrowid
        kept.append(row_id)
    con.execute(f"DELETE FROM avatar_outfits WHERE avatar_id = ? AND id NOT IN ({','.join('?' * len(kept))})",
                (avatar_id, *kept))

    seen_enums = set()
    for i, g in enumerate(manifest.get("gestures") or []):
        if not isinstance(g, dict):
            continue
        enum = str(g.get("enum") or "").strip()
        if not _GESTURE_ENUM_RE.match(enum):
            _logger.warning("pack %s: gestures[%d].enum %r invalid (lowercase letters/digits/"
                            "underscores, starting with a letter) — skipped", pack_key, i, enum)
            continue
        if enum in _RESERVED_GESTURES:
            _logger.warning("pack %s: gestures[%d].enum %r collides with a built-in gesture — skipped",
                            pack_key, i, enum)
            continue
        if enum in seen_enums:
            _logger.warning("pack %s: duplicate gesture enum %r — skipped", pack_key, enum)
            continue
        path = _resolve(g.get("vrma"), pack_dir, url_base, pack=pack_key, field=f"gestures[{i}].vrma")
        if not path:
            continue
        gesture_type = "combo" if g.get("type") == "combo" else "solo"
        partner_avatar = partner_vrm_path = partner_vrma_path = None
        base_off = _vec3(g.get("base_offset"))
        base_rot = _vec3(g.get("base_rotation"))
        partner_off = _vec3(g.get("partner_offset"), default=(0.6, 0.0, 0.0))
        partner_rot = _vec3(g.get("partner_rotation"))
        if gesture_type == "combo":
            partner_vrma_path = _resolve(g.get("partner_vrma"), pack_dir, url_base,
                                         pack=pack_key, field=f"gestures[{i}].partner_vrma")
            partner_avatar = str(g.get("partner_avatar") or "").strip() or None
            if not partner_avatar:
                partner_vrm_path = _resolve(g.get("partner_vrm"), pack_dir, url_base,
                                            pack=pack_key, field=f"gestures[{i}].partner_vrm")
            if not partner_vrma_path or not (partner_avatar or partner_vrm_path):
                _logger.warning("pack %s: combo gesture %r needs partner_vrma plus a "
                                "partner_avatar or partner_vrm — skipped", pack_key, enum)
                continue
        seen_enums.add(enum)
        con.execute(
            "INSERT INTO avatar_gestures (avatar_id, name, sequence, gesture_enum, description,"
            " vrma_path, loop, gesture_type, partner_avatar, partner_vrm_path, partner_vrma_path,"
            " base_offset_x, base_offset_y, base_offset_z, base_yaw, base_pitch, base_roll,"
            " partner_offset_x, partner_offset_y, partner_offset_z, partner_yaw, partner_pitch,"
            " partner_roll, partner_scale)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (avatar_id, str(g.get("name") or enum), (i + 1) * 10, enum,
             str(g.get("description") or ""), path, int(bool(g.get("loop"))),
             gesture_type, partner_avatar, partner_vrm_path, partner_vrma_path,
             base_off[0], base_off[1], base_off[2], base_rot[0], base_rot[1], base_rot[2],
             partner_off[0], partner_off[1], partner_off[2], partner_rot[0], partner_rot[1],
             partner_rot[2], float(g.get("partner_scale") or 1.0)),
        )

    saw_default = False
    for i, b in enumerate(manifest.get("backgrounds") or []):
        if not isinstance(b, dict):
            continue
        btype = b.get("type") or "static"
        name = str(b.get("name") or f"Background {i + 1}")
        preset = image_path = scene_path = None
        if btype == "static":
            preset = b.get("preset") or b.get("preset_style")
            if preset not in _KNOWN_PRESETS:
                _logger.warning("pack %s: backgrounds[%d] unknown preset %r — skipped",
                                pack_key, i, preset)
                continue
        elif btype == "image":
            image_path = _resolve(b.get("image"), pack_dir, url_base,
                                  pack=pack_key, field=f"backgrounds[{i}].image")
            if not image_path:
                continue
        elif btype == "video":
            # Same column as images — the payload maps it to video_url, the
            # way imagine_images does for animated Imagine backgrounds.
            image_path = _resolve(b.get("video"), pack_dir, url_base,
                                  pack=pack_key, field=f"backgrounds[{i}].video")
            if not image_path:
                continue
        elif btype == "scene":
            scene_path = _resolve(b.get("glb") or b.get("scene"), pack_dir, url_base,
                                  pack=pack_key, field=f"backgrounds[{i}].glb")
            if not scene_path:
                continue
        else:
            _logger.warning("pack %s: backgrounds[%d] unknown type %r — skipped", pack_key, i, btype)
            continue
        is_default = bool(b.get("is_default")) and not saw_default
        saw_default = saw_default or is_default
        offset = b.get("offset") or [0, 0, 0]
        if not (isinstance(offset, list) and len(offset) == 3):
            offset = [0, 0, 0]
        con.execute(
            "INSERT INTO avatar_backgrounds (avatar_id, name, sequence, type, preset_style,"
            " image_path, scene_path, scene_scale, scene_offset_x, scene_offset_y, scene_offset_z,"
            " scene_rotation_y, is_default, default_pos_x, default_pos_z, default_yaw,"
            " lighting, effects, ambience, music)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (avatar_id, name, (i + 1) * 10, btype, preset, image_path, scene_path,
             float(b.get("scale") or 1.0), float(offset[0]), float(offset[1]), float(offset[2]),
             float(b.get("rotation_y") or 0.0), int(is_default),
             float(b.get("default_x") or 0.0), float(b.get("default_z") or 0.0),
             float(b.get("default_yaw") or 0.0),
             *((str(b.get(k)).strip() or None) if b.get(k) else None
               for k in ("lighting", "effects", "ambience", "music"))),
        )

    return avatar_id


def scan_packs(con):
    """Scan both pack roots and upsert every valid pack. Returns
    {pack_key: avatar_id} for the packs found this scan."""
    USER_PACKS_DIR.mkdir(parents=True, exist_ok=True)
    found = {}
    for root, url_root in (
        (ASSETS_DIR / "avatars", "/assets/avatars"),
        (USER_PACKS_DIR, "/avatars"),
    ):
        if not root.is_dir():
            continue
        for pack_dir in sorted(p for p in root.iterdir() if p.is_dir()):
            if not (pack_dir / "avatar.json").is_file():
                continue
            try:
                avatar_id = _scan_pack(con, pack_dir, url_root)
            except Exception:
                _logger.exception("pack %s: scan failed — skipped", pack_dir.name)
                continue
            if avatar_id:
                found[pack_dir.name] = avatar_id
    # Prune rows whose pack folder has vanished from BOTH roots — e.g. a
    # folder duplicated in the file manager ("Ara - Copy") that got scanned
    # in and later deleted or renamed away. Upsert-only scanning would keep
    # such rows forever, and with no folder behind them they render as
    # locked "bundled" avatars in the manager. Folder presence protects a
    # pack even when its manifest is currently broken — a failed scan must
    # never read as deletion.
    stale = [
        r for r in con.execute(
            "SELECT id, pack_key, name FROM avatars WHERE pack_key IS NOT NULL",
        ).fetchall()
        if r["pack_key"] not in found
        and not (USER_PACKS_DIR / r["pack_key"]).is_dir()
        and not (ASSETS_DIR / "avatars" / r["pack_key"]).is_dir()
    ]
    for r in stale:
        con.execute("UPDATE agents SET avatar_id = NULL WHERE avatar_id = ?", (r["id"],))
        con.execute("DELETE FROM avatars WHERE id = ?", (r["id"],))
        _logger.info("pack %r: folder gone — pruned stale avatar row %r (id=%s)",
                     r["pack_key"], r["name"], r["id"])
    con.commit()
    if found:
        _logger.info("avatar packs loaded: %s", ", ".join(sorted(found)))
    return found


# ---------------------------------------------------------------------------
# Management — UI-driven pack authoring (data/avatars only).
#
# The avatar editor in Settings round-trips through these: uploads land in the
# pack folder, the manifest is written back, and the pack is re-scanned so the
# DB reflects it. Bundled packs (assets/avatars, in git) are read-only here.
# ---------------------------------------------------------------------------

from .errors import UserError  # noqa: E402  (kept local to the management half)

_KEY_RE = re.compile(r"[^a-zA-Z0-9_-]+")
_ALLOWED_UPLOAD_EXT = {
    "vrm": {".vrm"},
    "iki": {".iki"},    # a rigged 2D character (iki_looks.py)
    "vrma": {".vrma"},
    # A Live2D motion for a rigged 2D character. Its files are .motion3.json,
    # and stored without the .json, which here would be the manifest's.
    "motion": {".motion3"},
    "scene": {".glb", ".gltf"},
    "image": {".png", ".jpg", ".jpeg", ".webp"},
    "video": {".mp4", ".webm"},
    # Background music (call_music.py) and sound effects (sound_effects.py):
    # what Chromium plays.
    "audio": {".mp3", ".ogg", ".oga", ".opus", ".m4a", ".aac", ".flac", ".wav"},
}
# Every media extension a pack may hold — THE list: the uploader, the zip
# importer (transfer.py) and the unused-file cleanup all read it, so a new
# kind added above is accepted, importable and cleaned up in one edit.
MEDIA_EXTS = frozenset(e for exts in _ALLOWED_UPLOAD_EXT.values() for e in exts)


def media_ext(name):
    """A file's extension as MEDIA_EXTS lists them: .motion3.json is .motion3."""
    name = str(name).lower()
    return Path(name.removesuffix(".json") if name.endswith(".motion3.json") else name).suffix


MAX_UPLOAD_BYTES = 120 * 1024 * 1024  # generous — VRMs run 10-30 MB


def list_shared_assets(kind=None):
    """Files usable from any pack by absolute web path, grouped by upload
    kind: the user's shared library (data/assets, recursive) plus the bundled
    shared GLB/VRMA dirs. Drives the editor's library picker."""
    ext_kind = {e: k for k, exts in _ALLOWED_UPLOAD_EXT.items() for e in exts}
    # (root, url base, source, the one kind it lists or None for all)
    roots = [
        (USER_ASSETS_DIR, "/user-assets", "user", None),
        (ASSETS_DIR / "glb", "/assets/glb", "bundled", None),
        # Clips only: the tool motions' props (vrma/tool_motions/props) are
        # not scenes.
        (ASSETS_DIR / "vrma", "/assets/vrma", "bundled", "vrma"),
    ]
    out = []
    for root, base, source, only in roots:
        if not root.is_dir():
            continue
        for f in sorted(root.rglob("*")):
            if not f.is_file():
                continue
            k = ext_kind.get(media_ext(f.name))
            if not k or (kind and k != kind) or (only and k != only):
                continue
            rel = f.relative_to(root).as_posix()
            out.append({"kind": k, "name": rel, "url": f"{base}/{rel}", "source": source})
    return out


def pack_is_editable(pack_key):
    """True if this pack lives under data/avatars (so the UI may write it).
    Bundled packs in assets/avatars are read-only."""
    return (USER_PACKS_DIR / pack_key / "avatar.json").is_file() or \
           (USER_PACKS_DIR / pack_key).is_dir()


def _sanitize_key(name):
    key = _KEY_RE.sub("-", (name or "").strip()).strip("-_")
    return key or "avatar"


def allocate_pack_key(name):
    """Derive a unique, filesystem-safe pack folder name from a display name."""
    base = _sanitize_key(name)
    USER_PACKS_DIR.mkdir(parents=True, exist_ok=True)
    # Uniqueness is across BOTH roots — a user pack must not shadow a bundled
    # one (the scanner upserts on pack_key, so a clash would hijack the bundled
    # avatar's row).
    taken = {p.name for p in USER_PACKS_DIR.iterdir() if p.is_dir()} if USER_PACKS_DIR.is_dir() else set()
    bundled = ASSETS_DIR / "avatars"
    if bundled.is_dir():
        taken |= {p.name for p in bundled.iterdir() if p.is_dir()}
    key = base
    n = 2
    while key in taken:
        key = f"{base}-{n}"
        n += 1
    return key


def create_pack(name):
    """Make an empty user-pack folder and return its key. No manifest yet —
    the avatar only becomes real once a main VRM is uploaded and save() runs."""
    key = allocate_pack_key(name)
    (USER_PACKS_DIR / key).mkdir(parents=True, exist_ok=True)
    return key


def _require_editable(pack_key):
    if not isinstance(pack_key, str) or _KEY_RE.search(pack_key) or pack_key in ("", ".", ".."):
        raise UserError("Invalid pack key.")
    if (ASSETS_DIR / "avatars" / pack_key / "avatar.json").is_file() and \
       not (USER_PACKS_DIR / pack_key).is_dir():
        raise UserError("Bundled avatars are read-only. Create a new avatar instead.")
    pack_dir = USER_PACKS_DIR / pack_key
    if not pack_dir.is_dir():
        raise UserError(f"Avatar pack {pack_key!r} not found.")
    return pack_dir


def pack_file_path(pack_key, filename):
    """Resolve a bare filename inside an editable pack folder. Raises for
    bundled/unknown packs, path components, or a file that isn't there —
    the guard for routes that write beside a pack file (portrait sidecars)."""
    pack_dir = _require_editable(pack_key)
    name = Path(filename or "").name
    if not name or name != filename:
        raise UserError("Invalid filename.")
    path = pack_dir / name
    if not path.is_file():
        raise UserError(f"{name!r} is not in this pack.")
    return path


def save_upload(pack_key, kind, filename, content_bytes):
    """Save an uploaded file into the pack folder, return the stored filename.
    `kind` (vrm/vrma/scene/image/video) gates the allowed extension."""
    pack_dir = _require_editable(pack_key)
    if len(content_bytes) > MAX_UPLOAD_BYTES:
        raise UserError(f"File too large ({len(content_bytes) // (1024*1024)} MB). Max is 120 MB.")
    ext = media_ext(filename or "")
    safe = _KEY_RE.sub("_", Path((filename or "").removesuffix(".json") if ext == ".motion3" else filename or "").stem)
    allowed = _ALLOWED_UPLOAD_EXT.get(kind)
    if not allowed or ext not in allowed:
        raise UserError(f"{kind} upload must be one of {sorted(allowed or [])}, got {ext!r}.")
    if ext == ".iki":
        from . import iki_looks
        iki_looks.check(content_bytes)
    if ext == ".motion3":
        from . import iki_looks
        iki_looks.check_motion(content_bytes)
    if not safe:
        safe = kind
    dest = f"{safe}{ext}"

    def is_taken(dest):
        path = pack_dir / dest
        # A 3D model and a 2D rig of one name would share their portrait files.
        if ext in RENDERED_LOOK_EXTS and any(
                path.with_suffix(e).exists() for e in RENDERED_LOOK_EXTS if e != ext):
            return True
        return path.exists() and path.stat().st_size != len(content_bytes)

    # Avoid clobbering a different file with the same name.
    i = 2
    while is_taken(dest):
        dest = f"{safe}-{i}{ext}"
        i += 1
    (pack_dir / dest).write_bytes(content_bytes)
    return dest


def read_manifest(pack_key):
    """Return the pack's manifest dict for editing, or a blank skeleton when
    it has no manifest yet (freshly created). Raises if the pack isn't
    editable."""
    pack_dir = _require_editable(pack_key)
    mpath = pack_dir / "avatar.json"
    if mpath.is_file():
        try:
            data = json.loads(mpath.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception as e:
            raise UserError(f"avatar.json is not valid JSON: {e}")
    return {"name": pack_key, "outfits": [], "gestures": [], "backgrounds": []}


def manifest_version(pack_key):
    """A user pack's avatar.json version (its mtime, ns) as a string, or
    None before its first save. The editor sends back the one it opened,
    so a manifest written since (create_outfit adding an outfit mid-call)
    is never overwritten by a stale draft."""
    path = USER_PACKS_DIR / pack_key / "avatar.json"
    return str(path.stat().st_mtime_ns) if path.is_file() else None


def list_pack_files(pack_key):
    """Filenames present in the pack folder, by inferred kind — lets the editor
    offer existing uploads in dropdowns without re-uploading."""
    pack_dir = USER_PACKS_DIR / pack_key
    out = {kind: [] for kind in _ALLOWED_UPLOAD_EXT}
    if not pack_dir.is_dir():
        return out
    ext_kind = {e: k for k, exts in _ALLOWED_UPLOAD_EXT.items() for e in exts}
    for f in sorted(pack_dir.iterdir()):
        if f.is_file() and f.name != "avatar.json":
            kind = ext_kind.get(media_ext(f.name))
            if kind:
                out[kind].append(f.name)
    return out


def _suggest_gesture_enum(raw):
    """Turn whatever the user typed into a valid gesture enum to show in the
    validation error — 'test 1' → 'test_1', 'Wave Hello!' → 'wave_hello'."""
    key = re.sub(r"[^a-z0-9_]+", "_", (raw or "").lower()).strip("_")
    key = re.sub(r"_+", "_", key)
    if not key:
        return "my_gesture"
    if not key[0].isalpha():
        return f"gesture_{key}"
    return key


def _validate_manifest(pack_dir, m):
    """Editor-side validation: reject with a clear message rather than the
    scanner's skip-with-warning. Mirrors the scanner's rules."""
    if not isinstance(m, dict):
        raise UserError("Manifest must be an object.")
    if not (m.get("name") or "").strip():
        raise UserError("Avatar needs a name.")

    def _check_file(ref, field):
        if not ref or not isinstance(ref, str):
            raise UserError(f"{field}: a file is required.")
        if ref.startswith("/"):
            return  # shared web path (e.g. the bundled grid scene) — trusted
        if "/" in ref or "\\" in ref or ref.startswith("."):
            raise UserError(f"{field}: must be a plain filename in the pack.")
        if not (pack_dir / ref).is_file():
            raise UserError(f"{field}: file {ref!r} is not in the pack — upload it first.")

    def _check_frames(look, label):
        frames = look.get("frames")
        if frames is None:
            return
        if not isinstance(frames, dict):
            raise UserError(f"{label} frames must be an object.")
        for key in PNG_FRAME_KEYS:
            if frames.get(key):
                _check_file(frames[key], f"{label} {key.replace('_', ' ')} frame")

    _check_file(m.get("vrm"), "Main model")
    _check_frames(m, "Main look")
    if m.get("vrma_idle"):
        _check_file(m["vrma_idle"], "Idle animation")
    if m.get("motion_idle"):
        _check_file(m["motion_idle"], "2D idle animation")

    for i, o in enumerate(m.get("outfits") or []):
        if not (o.get("name") or "").strip():
            raise UserError(f"Outfit #{i + 1} needs a name.")
        _check_file(o.get("vrm"), f"Outfit '{o.get('name')}' model")
        _check_frames(o, f"Outfit '{o.get('name')}'")

    seen = set()
    for i, g in enumerate(m.get("gestures") or []):
        enum = (g.get("enum") or "").strip()
        if not _GESTURE_ENUM_RE.match(enum):
            raise UserError(f"Gesture #{i + 1}: {enum!r} isn't a valid gesture name. "
                            f"Use only lowercase letters, digits and underscores, "
                            f"starting with a letter — for example "
                            f"{_suggest_gesture_enum(enum)!r} instead.")
        if enum in _RESERVED_GESTURES:
            raise UserError(f"Gesture enum {enum!r} collides with a built-in gesture.")
        if enum in seen:
            raise UserError(f"Duplicate gesture enum {enum!r}.")
        seen.add(enum)
        _check_file(g.get("vrma"), f"Gesture '{enum}' animation")
        if g.get("type") == "combo":
            _check_file(g.get("partner_vrma"), f"Combo gesture '{enum}' partner animation")
            if not (g.get("partner_avatar") or "").strip():
                _check_file(g.get("partner_vrm"), f"Combo gesture '{enum}' partner VRM")

    tracks = set()
    for i, t in enumerate(m.get("music") or []):
        name = (t.get("name") or "").strip()
        if not name:
            raise UserError(f"Music track #{i + 1} needs a name.")
        if name.lower() in tracks:
            raise UserError(f"Two music tracks are called '{name}'.")
        tracks.add(name.lower())
        _check_file(t.get("file"), f"Music track '{name}'")

    effects = set()
    for i, e in enumerate(m.get("sound_effects") or []):
        name = (e.get("name") or "").strip()
        if not name:
            raise UserError(f"Sound effect #{i + 1} needs a name.")
        if name.lower() in effects:
            raise UserError(f"Two sound effects are called '{name}'.")
        effects.add(name.lower())
        _check_file(e.get("file"), f"Sound effect '{name}'")

    lists = set()
    for i, p in enumerate(m.get("playlists") or []):
        name = (p.get("name") or "").strip()
        if not name:
            raise UserError(f"Playlist #{i + 1} needs a name.")
        if name.lower() in lists:
            raise UserError(f"Two playlists are called '{name}'.")
        lists.add(name.lower())
        if not [t for t in p.get("tracks") or [] if str(t).strip()]:
            raise UserError(f"Playlist '{name}' has no tracks.")

    for i, b in enumerate(m.get("backgrounds") or []):
        btype = b.get("type") or "static"
        if not (b.get("name") or "").strip():
            raise UserError(f"Background #{i + 1} needs a name.")
        if btype == "static":
            if b.get("preset") not in _KNOWN_PRESETS:
                raise UserError(f"Background '{b.get('name')}': pick a valid preset.")
        elif btype == "image":
            _check_file(b.get("image"), f"Background '{b.get('name')}' image")
        elif btype == "video":
            _check_file(b.get("video"), f"Background '{b.get('name')}' video")
        elif btype == "scene":
            _check_file(b.get("glb") or b.get("scene"), f"Background '{b.get('name')}' GLB")
        else:
            raise UserError(f"Background '{b.get('name')}': unknown type {btype!r}.")


def validate_manifest(pack_key, manifest):
    """Validation-only pass against the pack's current folder. The save route
    runs this on new packs BEFORE rename_pack: rename drops the old key, so a
    validation failure after renaming would strand the editor — its pack_key
    would no longer exist and every retry would fail with 'pack not found'."""
    _validate_manifest(_require_editable(pack_key), manifest)


def rename_pack(con, old_key, new_name):
    """Rename a freshly-created pack's folder to match its display name, so the
    on-disk folder (and any future shared zip) reads `data/avatars/Kira/`
    rather than the generic `avatar-3` allocated before the name was known.

    Only safe for brand-new packs — they carry no agent links yet, so dropping
    the stale DB row (the rescan re-adds it under the new key) can't orphan a
    companion. Returns the resulting key (unchanged if no rename was needed).
    """
    old_dir = _require_editable(old_key)
    base = _sanitize_key(new_name)
    if base == old_key:
        return old_key
    # Allocate a unique key for the new name, ignoring our own old folder.
    taken = {p.name for p in USER_PACKS_DIR.iterdir() if p.is_dir() and p.name != old_key}
    bundled = ASSETS_DIR / "avatars"
    if bundled.is_dir():
        taken |= {p.name for p in bundled.iterdir() if p.is_dir()}
    key, n = base, 2
    while key in taken:
        key, n = f"{base}-{n}", n + 1
    old_dir.rename(USER_PACKS_DIR / key)
    con.execute("DELETE FROM avatars WHERE pack_key = ?", (old_key,))
    return key


def write_manifest(con, pack_key, manifest):
    """Validate + write the manifest, then re-scan just this pack so the DB
    matches. Returns the resulting avatar id."""
    pack_dir = _require_editable(pack_key)
    _validate_manifest(pack_dir, manifest)
    (pack_dir / "avatar.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    avatar_id = _scan_pack(con, pack_dir, "/avatars")
    con.commit()
    return avatar_id


def prune_unreferenced_files(pack_key):
    """Delete the pack folder's media files the saved manifest no longer
    uses — a replaced VRM, a removed outfit or background, an upload that
    was swapped out before saving — along with the portrait sidecars of
    VRMs that went with them. Library picks (absolute refs) live outside
    the pack and are never touched; neither is anything that is not an
    uploadable media kind (a readme, a licence). Called by the editor's
    save only. Returns the deleted filenames."""
    from .transfer import manifest_local_files   # late: transfer imports this module
    pack_dir = _require_editable(pack_key)
    keep = manifest_local_files(read_manifest(pack_key))
    removed = []
    for f in sorted(pack_dir.iterdir()):
        if f.is_file() and f.name not in keep and media_ext(f.name) in MEDIA_EXTS:
            try:
                f.unlink()
                removed.append(f.name)
            except OSError as e:
                _logger.warning("pack %s: could not remove unused %s: %s", pack_key, f.name, e)
    if removed:
        _logger.info("pack %s: removed unused files: %s", pack_key, ", ".join(removed))
    return removed


def duplicate_pack(con, pack_key, new_name):
    """Copy any pack — bundled or user — into a new editable user pack named
    `new_name`. The name is chosen by the user at duplicate time and also
    derives the folder key (duplicating Eve as 'Kira' lands in
    data/avatars/Kira/) — the folder only follows the display name on
    creation, so baking in a '<name> - Copy' folder would stick forever."""
    import shutil
    if not isinstance(pack_key, str) or _KEY_RE.search(pack_key) or pack_key in ("", ".", ".."):
        raise UserError("Invalid pack key.")
    new_name = (new_name or "").strip()
    if not new_name:
        raise UserError("The copy needs a name.")
    src = USER_PACKS_DIR / pack_key
    if not (src / "avatar.json").is_file():
        src = ASSETS_DIR / "avatars" / pack_key
    if not (src / "avatar.json").is_file():
        raise UserError(f"Avatar pack {pack_key!r} not found.")
    try:
        manifest = json.loads((src / "avatar.json").read_text(encoding="utf-8"))
    except Exception as e:
        raise UserError(f"Source avatar.json is unreadable: {e}")
    if not isinstance(manifest, dict):
        raise UserError("Source avatar.json must be a JSON object.")
    key = allocate_pack_key(new_name)
    dest = USER_PACKS_DIR / key
    shutil.copytree(src, dest)
    manifest["name"] = new_name
    (dest / "avatar.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    avatar_id = _scan_pack(con, dest, "/avatars")
    con.commit()
    return {"pack_key": key, "avatar_id": avatar_id, "name": new_name}


def delete_pack(con, pack_key):
    """Remove a user pack's folder and its DB row (+ children via cascade).
    Bundled packs cannot be deleted."""
    import shutil
    pack_dir = _require_editable(pack_key)
    row = con.execute("SELECT id FROM avatars WHERE pack_key = ?", (pack_key,)).fetchone()
    if row:
        # Null out agents pointing at it so they fall back to no-avatar rather
        # than dangling; then delete the avatar (children cascade).
        con.execute("UPDATE agents SET avatar_id = NULL WHERE avatar_id = ?", (row["id"],))
        con.execute("DELETE FROM avatars WHERE id = ?", (row["id"],))
        con.commit()
    shutil.rmtree(pack_dir, ignore_errors=True)
    return True
