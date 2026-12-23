# Copyright 2026 Codemarchant
"""Iki looks: a rigged 2D character (.iki, github.com/zeikar/iki) as a look's
model, beside VRMs and PNG looks. The browser plays it (web iki_puppet.js);
here is what the server reads off the file, which is plain JSON.

A rig brings motions of its own (Nod, Droop, a cat's EarFlick), each with a
description written for an AI to pick by. They join the companion's
play_gesture list the way the avatar's custom gestures do, as gestures whose
"clip" is the rig's motion (MOTION_URL + its name, or names). The avatar editor can keep
them to a whitelist (avatars.restrict_rig_gestures).
"""

import json
import logging
import re
from functools import lru_cache
from urllib.parse import quote
from zlib import crc32

from . import portraits
from .errors import UserError

_logger = logging.getLogger(__name__)

EXT = ".iki"
MOTION_URL = "iki-motion:"      # web iki_puppet.js IKI_MOTION_URL
# The small head and body moves every iki rig comes with. The face director
# already nods, shakes and tilts on the words, so as gestures of their own
# they are too slight to be worth a call or a button; Tune model plays them.
SLIGHT_MOTIONS = {"nod", "shake", "tilt", "flinch", "bounce", "droop"}


def is_iki_look(path):
    """True when a look's model file is an iki rig."""
    return isinstance(path, str) and path.split("#")[0].lower().endswith(EXT)


def check(content):
    """Raise a UserError unless these bytes are an iki model. The browser's
    loader checks the rest (@ikijs/format); this catches a wrong file at
    upload."""
    try:
        model = json.loads(content)
        ok = bool(isinstance(model, dict) and model["parts"] and model["parameters"] and model["canvas"])
    except (ValueError, KeyError, TypeError):
        ok = False
    if not ok:
        raise UserError("That file is not an iki model (.iki).")


def is_motion_file(path):
    """True for a Live2D motion file, which a rig can play as an idle or a
    gesture (web motion_file.js)."""
    return isinstance(path, str) and path.split("#")[0].lower().endswith((".motion3", ".motion3.json"))


def check_motion(content):
    """Raise a UserError unless these bytes are a Live2D motion file."""
    try:
        curves = json.loads(content.decode("utf-8-sig"))["Curves"]
        ok = any(c.get("Target") == "Parameter" and len(c["Segments"]) >= 2 for c in curves)
    except (ValueError, KeyError, TypeError, AttributeError):
        ok = False
    if not ok:
        raise UserError("That file is not a Live2D motion (.motion3.json).")


def _enum(name, taken=()):
    """A motion's name as a gesture id: EarFlick → ear_flick. One that spells
    none (手を振る), or another motion's, gets an id made from the name."""
    s = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name)
    s = re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")
    if s[:1].isdigit():
        s = f"gesture_{s}"
    return s if s and s not in taken else f"gesture_{crc32(name.encode()):08x}"


@lru_cache(maxsize=64)
def _motions(disk, _mtime):
    try:
        with open(disk, encoding="utf-8") as fh:
            found = json.load(fh).get("motions") or {}
        out = {}
        for name, clips in found.items():
            if clips:
                enum = _enum(name, out)
                description = str(clips[0].get("description") or "").strip()
                # A made-up id says nothing, so the name stands in.
                out[enum] = (name, enum, description or (name if enum.startswith("gesture_") else ""))
        return tuple(out.values())
    except (OSError, ValueError, AttributeError, KeyError, TypeError) as e:
        _logger.warning("iki look %s: motions not read: %s", disk, e)
        return ()


def motions(web_path):
    """The rig's motions: ((name, gesture id, description), …)."""
    disk = portraits.vrm_disk_path(web_path)
    return _motions(str(disk), disk.stat().st_mtime_ns) if disk else ()


def gesture_dicts(looks, taken):
    """The motions of an avatar's iki looks as custom gesture rows, each with
    the ids of the `outfits` that can play it, and `only_in`: those outfits'
    names, where the wardrobe has others.

    :param looks: [(outfit id, outfit name, model web path), …], the whole
        wardrobe; 0 is the main outfit
    :param taken: gesture ids already used, which win
    """
    out = {}
    worn_in = {}
    for outfit_id, outfit, path in looks:
        if not is_iki_look(path):
            continue
        for name, enum, description in motions(path):
            if enum in taken or enum in SLIGHT_MOTIONS:
                continue
            worn_in.setdefault(enum, []).append(outfit)
            g = out.setdefault(enum, {
                "id": f"iki:{enum}", "gesture_enum": enum, "name": name,
                "description": description, "names": [],
                "loop": 0, "gesture_type": "solo", "outfits": [],
            })
            g["outfits"].append(outfit_id)
            g["names"].append(name)
    for enum, g in out.items():
        # Each rig's own spelling of it ("Tip hat", "TipHat"): it plays its own.
        g["vrma_path"] = MOTION_URL + "/".join(quote(n, safe="") for n in dict.fromkeys(g.pop("names")))
        g["only_in"] = tuple(worn_in[enum]) if len(worn_in[enum]) < len(looks) else ()
    return list(out.values())
