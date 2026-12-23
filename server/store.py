# Copyright 2026 Codemarchant
"""Row helpers + browser payload builders.

The payload shapes here deliberately mirror the Odoo module's `to_payload()`
methods (avatar / background / imagine image) so the ported frontend services
consume them unchanged.
"""
import json
import logging
import sqlite3

from . import languages
from .db import utcnow
from .errors import UserError, ValidationError

_logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Avatars
# ---------------------------------------------------------------------------

def background_payload(row):
    """Mirror rexclaw.voice.avatar.background.to_payload()."""
    payload = {
        'id': row['id'],
        'name': row['name'],
        'type': row['type'],
        'preset_style': row['preset_style'] or False,
        'image_url': row['image_path'] or False,
        'is_default': bool(row['is_default']),
        # Look defaults applied on switching to this background (False = keep
        # the current pick): lighting preset, effects preset, ambience layer.
        'lighting': row['lighting'] or False,
        'effects': row['effects'] or False,
        'ambience': row['ambience'] or False,
        # Background music started on switching to it in a call: a track
        # name among the avatar's tracks (call_music.tracks).
        'music': row['music'] or False,
    }
    if row['type'] == 'video':
        # Uploaded loop: the renderer keys the <video> layer off video_url,
        # same as an animated Imagine background.
        payload['video_url'] = payload.pop('image_url')
    if row['type'] == 'scene':
        payload.update({
            'scene_url': row['scene_path'] or False,
            'scene_scale': row['scene_scale'] or 1.0,
            'scene_offset': [row['scene_offset_x'], row['scene_offset_y'], row['scene_offset_z']],
            'scene_rotation_y': row['scene_rotation_y'] or 0.0,
            # Authored default companion spawn (walk mode) — rexclaw-only,
            # no Odoo-module counterpart yet.
            'default_pos_x': row['default_pos_x'] or 0.0,
            'default_pos_z': row['default_pos_z'] or 0.0,
            'default_yaw': row['default_yaw'] or 0.0,
        })
    return payload


def look_url(row):
    """The URL the renderer loads for a look (an avatars or avatar_outfits
    row): its model's web path, plus — for a PNG look — its extra frames as
    a URL fragment the browser never sends ("…/kira.png#mouth_open=…"),
    read back by web png_puppet.js."""
    from urllib.parse import urlencode
    path = row['vrm_path']
    try:
        frames = json.loads(row['frames'] or '{}')
    except (ValueError, IndexError, KeyError):
        frames = {}
    if not path or not frames:
        return path
    return f"{path}#{urlencode(frames)}"


def resolve_gesture_partner(con, gesture_row):
    """Return the gesture row as a plain dict with the combo partner resolved.

    `partner_avatar` names the partner COMPANION, so resolution follows the
    active agent wearing that name first — whatever avatar that agent is
    currently configured with (a duplicated pack, a custom swap) is the
    partner identity. Without a matching agent it falls back to the
    avatar/pack itself. When it resolves, partner_avatar_id /
    partner_vrm_url come from that avatar (so the renderer can borrow an
    already-loaded peer model and the URL tracks the avatar's own file).
    Otherwise the gesture's dedicated partner_vrm_path is used. Solo
    gestures pass through unchanged.
    """
    g = dict(gesture_row)
    if (g.get('gesture_type') or 'solo') != 'combo':
        return g
    g['partner_avatar_id'] = None
    g['partner_vrm_url'] = g.get('partner_vrm_path') or None
    ref = (g.get('partner_avatar') or '').strip()
    if ref:
        languages.install(con)
        row = con.execute(
            "SELECT a.id, a.vrm_path, a.frames FROM avatars a"
            " JOIN agents ag ON ag.avatar_id = a.id"
            " WHERE ag.active = 1 AND unicode_fold(ag.name) = unicode_fold(?) LIMIT 1",
            (ref,),
        ).fetchone()
        if not row:
            row = con.execute(
                "SELECT id, vrm_path, frames FROM avatars WHERE pack_key = ? OR name = ? "
                "ORDER BY CASE WHEN pack_key = ? THEN 0 ELSE 1 END LIMIT 1",
                (ref, ref, ref),
            ).fetchone()
        if row:
            g['partner_avatar_id'] = row['id']
            # The same URL the avatar payload carries (a PNG look's frames
            # with it), so the renderer recognises a partner already
            # standing in the call as a peer and borrows it.
            g['partner_vrm_url'] = look_url(row)
    return g


def gesture_is_playable(g):
    """Whether this gesture (dict, partner-resolved) has everything the
    browser needs to play it. Shared filter for avatar_payload and
    build_play_gesture_tool so an unfinished combo never reaches the
    play_gesture enum."""
    if not (g.get('gesture_enum') and g.get('vrma_path')):
        return False
    if (g.get('gesture_type') or 'solo') == 'combo':
        return bool(g.get('partner_vrm_url') and g.get('partner_vrma_path'))
    return True


def _id_list_from_row(raw):
    return sorted({p.strip() for p in (raw or '').split(',') if p.strip()})


def allowed_base_gestures(avatar_row):
    """Built-in gesture whitelist for an avatar: None when unrestricted
    (every built-in), else the list of allowed ids — possibly empty."""
    if not avatar_row or not avatar_row['restrict_base_gestures']:
        return None
    return _id_list_from_row(avatar_row['base_gestures'])


def agent_allowed_base_gestures(con, agent_row):
    """Whitelist for an agent's avatar (None = unrestricted / no avatar)."""
    if not agent_row['avatar_id']:
        return None
    av = con.execute(
        "SELECT restrict_base_gestures, base_gestures FROM avatars WHERE id = ?",
        (agent_row['avatar_id'],),
    ).fetchone()
    return allowed_base_gestures(av)


def avatar_payload(con, avatar_id):
    """Mirror rexclaw.voice.avatar.to_payload(). Returns None when no avatar."""
    if not avatar_id:
        return None
    av = con.execute("SELECT * FROM avatars WHERE id = ?", (avatar_id,)).fetchone()
    if not av:
        return None
    outfit_rows = con.execute(
        "SELECT * FROM avatar_outfits WHERE avatar_id = ? ORDER BY sequence, id",
        (avatar_id,),
    ).fetchall()
    bg_rows = con.execute(
        "SELECT * FROM avatar_backgrounds WHERE avatar_id = ? ORDER BY sequence, id",
        (avatar_id,),
    ).fetchall()

    from . import portraits
    # Tuning belongs to the model, so it rides each look (the renderer picks
    # the loaded VRM's): face_tuning ({} = the face director's own numbers),
    # face_map (the look's own face shapes; {} = auto-detected) and
    # pose_tuning (arm spread, hand on hip; {} = as measured).
    def look_json(row, col):
        try:
            return json.loads(row[col] or '{}')
        except (ValueError, IndexError):
            return {}

    outfits = [{
        'id': 0,
        'name': (av['main_outfit_name'] or '').strip() or MAIN_OUTFIT_FALLBACK_NAME,
        'vrm_url': look_url(av),
        'is_default': True,
        'portrait_url': portraits.portrait_url(av['vrm_path']),
        'fullbody_url': portraits.fullbody_url(av['vrm_path']),
        'face_tuning': look_json(av, 'face_tuning'),
        'face_map': look_json(av, 'face_map'),
        'pose_tuning': look_json(av, 'pose_tuning'),
    }]
    for o in outfit_rows:
        if not o['vrm_path']:
            continue
        outfits.append({
            'id': o['id'],
            'name': o['name'],
            'vrm_url': look_url(o),
            'is_default': False,
            'portrait_url': portraits.portrait_url(o['vrm_path']),
            'fullbody_url': portraits.fullbody_url(o['vrm_path']),
            'face_tuning': look_json(o, 'face_tuning'),
            'face_map': look_json(o, 'face_map'),
            'pose_tuning': look_json(o, 'pose_tuning'),
        })
    backgrounds = [background_payload(b) for b in bg_rows]
    default_bg = next((b for b in bg_rows if b['is_default']), None)
    # Custom gestures are surfaced to the dispatcher so play_gesture calls
    # for non-built-in ids resolve to the right VRMA URL. Built-in gestures
    # still come from the static avatar_catalog.js map. Combos ride the same
    # list with type='combo' plus the partner URLs and placement numbers the
    # renderer needs to stage both characters.
    custom_gestures = []
    for g in avatar_gesture_dicts(con, avatar_id):
        if not gesture_is_playable(g):
            continue
        entry = {
            'id': g['id'],
            'gesture_enum': g['gesture_enum'],
            'name': g['name'],
            'vrma_url': g['vrma_path'],
            'loop': bool(g['loop']),
            'type': g.get('gesture_type') or 'solo',
            # A rigged 2D look's motion: the outfits that can play it.
            'rig_outfits': g.get('outfits') or False,
        }
        if entry['type'] == 'combo':
            entry.update({
                # Avatar identity of the partner (False for direct file
                # references). The renderer uses it to recognise when the
                # partner character is ALREADY standing in the call as a
                # live peer avatar — it then borrows that model for the
                # combo instead of spawning a duplicate copy.
                'partner_avatar_id': g.get('partner_avatar_id') or False,
                'partner_vrm_url': g.get('partner_vrm_url') or False,
                'partner_vrma_url': g.get('partner_vrma_path') or False,
                'base_offset_x': g.get('base_offset_x') or 0.0,
                'base_offset_y': g.get('base_offset_y') or 0.0,
                'base_offset_z': g.get('base_offset_z') or 0.0,
                'base_yaw': g.get('base_yaw') or 0.0,
                'base_pitch': g.get('base_pitch') or 0.0,
                'base_roll': g.get('base_roll') or 0.0,
                'partner_offset_x': g.get('partner_offset_x') or 0.0,
                'partner_offset_y': g.get('partner_offset_y') or 0.0,
                'partner_offset_z': g.get('partner_offset_z') or 0.0,
                'partner_yaw': g.get('partner_yaw') or 0.0,
                'partner_pitch': g.get('partner_pitch') or 0.0,
                'partner_roll': g.get('partner_roll') or 0.0,
                'partner_scale': g.get('partner_scale') or 1.0,
            })
        custom_gestures.append(entry)
    return {
        'id': av['id'],
        'name': av['name'],
        'vrm_url': look_url(av),
        'vrma_idle_url': av['vrma_idle_path'] or False,
        'motion_idle_url': av['motion_idle_path'] or False,
        'emotion_decay': bool(av['emotion_decay']),
        # NOTE: the avatars.fidgets / fidget_interval columns are legacy. The
        # fidget settings are global now (config, see the motion director), so
        # they are not shipped to the client — the columns and the pack-manifest
        # parsing stay only so a future per-avatar override has somewhere to go.
        # Built-in play_gesture whitelist — the manual gesture panel filters
        # on it; the tool enum is built server-side from the same columns
        # (allowed_base_gestures). base_gestures is only meaningful when
        # restrict_base_gestures is on.
        'restrict_base_gestures': bool(av['restrict_base_gestures']),
        'base_gestures': _id_list_from_row(av['base_gestures']),
        'physical_description': av['physical_description'] or '',
        'main_outfit_name': av['main_outfit_name'] or '',
        'main_outfit_description': av['main_outfit_description'] or '',
        'backgrounds': backgrounds,
        'default_background_id': default_bg['id'] if default_bg else False,
        'outfits': outfits,
        'custom_gestures': custom_gestures,
        # The pack's neural body motion defaults ({model, style}, style by
        # name), applied on a companion switch; {} = none.
        'neural_motion': look_json(av, 'neural_motion'),
    }


# ---------------------------------------------------------------------------
# Agents
# ---------------------------------------------------------------------------

def get_agent(con, agent_id):
    row = con.execute("SELECT * FROM agents WHERE id = ?", (agent_id,)).fetchone()
    if not row:
        raise UserError("Agent not found.")
    return row


def list_agents(con):
    """Every active companion serves both surfaces — the old per-mode enable
    flags are retired."""
    return con.execute(
        "SELECT * FROM agents WHERE active = 1 ORDER BY sequence, name"
    ).fetchall()


def agent_outfit_dicts(con, agent_row):
    """Additional outfits for the agent's avatar, as plain dicts for the
    change_outfit tool builder."""
    if not agent_row['avatar_id']:
        return []
    rows = con.execute(
        "SELECT id, name, outfit_description FROM avatar_outfits "
        "WHERE avatar_id = ? ORDER BY sequence, id",
        (agent_row['avatar_id'],),
    ).fetchall()
    return [dict(r) for r in rows]


MAIN_OUTFIT_FALLBACK_NAME = 'Main outfit'


def agent_appearance(con, agent_row):
    """The avatar's appearance fields for this agent, as a dict
    {physical, main_name, main_description} (strings, '' when unset;
    main_name falls back to MAIN_OUTFIT_FALLBACK_NAME so the outfit pickers
    always have a label for the main look). All empty without an avatar."""
    out = {'physical': '', 'main_name': MAIN_OUTFIT_FALLBACK_NAME, 'main_description': ''}
    if not agent_row['avatar_id']:
        return out
    av = con.execute(
        "SELECT physical_description, main_outfit_name, main_outfit_description"
        " FROM avatars WHERE id = ?", (agent_row['avatar_id'],),
    ).fetchone()
    if not av:
        return out
    out['physical'] = (av['physical_description'] or '').strip()
    out['main_name'] = (av['main_outfit_name'] or '').strip() or MAIN_OUTFIT_FALLBACK_NAME
    out['main_description'] = (av['main_outfit_description'] or '').strip()
    return out


def current_outfit(con, agent_row):
    """The avatar_outfits row the companion currently has on, or None for
    the main outfit (agents.current_outfit_name unset, or naming an outfit
    the avatar no longer has — the wardrobe was edited, or the agent moved
    to another avatar — which silently means "main"). Stored by name
    because outfit ids don't survive the pack itself being replaced (a
    re-import, a rename; rescans keep them, see avatar_packs._scan_pack);
    resolved to the current row here."""
    name = (agent_row['current_outfit_name'] or '').strip()
    if not name or not agent_row['avatar_id']:
        return None
    return con.execute(
        "SELECT * FROM avatar_outfits WHERE avatar_id = ? AND lower(name) = lower(?)"
        " ORDER BY sequence, id LIMIT 1",
        (agent_row['avatar_id'], name),
    ).fetchone()


def current_outfit_id(con, agent_row):
    """This boot's id for what the companion has on — 0 for main. What the
    browser hydrates its pickers from."""
    row = current_outfit(con, agent_row)
    return row['id'] if row else 0


def set_current_outfit(con, agent_row, outfit_id):
    """Record what the companion is wearing, given this boot's outfit id
    (0/None = main outfit; anything else must belong to the agent's
    avatar). Persists the NAME. Returns the id back (0 for main)."""
    try:
        oid = int(outfit_id or 0)
    except (TypeError, ValueError):
        raise UserError("outfit_id must be a number (0 for the main outfit).")
    name = None
    if oid:
        row = con.execute(
            "SELECT name FROM avatar_outfits WHERE id = ? AND avatar_id = ?",
            (oid, agent_row['avatar_id']),
        ).fetchone()
        if not row:
            raise UserError("That outfit does not belong to this companion's avatar.")
        name = row['name']
    con.execute("UPDATE agents SET current_outfit_name = ? WHERE id = ?",
                (name, agent_row['id']))
    return oid


def agent_gesture_dicts(con, agent_row):
    """The gestures of the companion's avatar, for its play_gesture tool."""
    return avatar_gesture_dicts(con, agent_row['avatar_id']) if agent_row['avatar_id'] else []


def avatar_gesture_dicts(con, avatar_id):
    """Solo AND combo customs, partner-resolved — a combo is just a gesture
    that stages a second character while it plays, so both kinds share the
    play_gesture enum. Unplayable rows (unfinished combos) are filtered by
    the tool builder via gesture_is_playable. The motions of its rigged 2D
    looks come after (rig_gesture_dicts)."""
    from . import iki_looks
    av = con.execute("SELECT * FROM avatars WHERE id = ?", (avatar_id,)).fetchone()
    if not av:
        return []
    looks = [(0, (av['main_outfit_name'] or '').strip() or MAIN_OUTFIT_FALLBACK_NAME, av['vrm_path'])]
    looks += [(r['id'], r['name'], r['vrm_path']) for r in con.execute(
        "SELECT id, name, vrm_path FROM avatar_outfits WHERE avatar_id = ? AND vrm_path IS NOT NULL"
        " ORDER BY sequence, id", (avatar_id,))]
    rigs = [(oid, name) for oid, name, path in looks if iki_looks.is_iki_look(path)]
    out = []
    for r in con.execute("SELECT * FROM avatar_gestures WHERE avatar_id = ? ORDER BY sequence, id", (avatar_id,)):
        g = resolve_gesture_partner(con, r)
        if iki_looks.is_motion_file(g['vrma_path']):
            if not rigs:
                continue
            # Any rig plays a motion file; nothing else does.
            g['outfits'] = [oid for oid, _name in rigs]
            g['only_in'] = tuple(name for _oid, name in rigs) if len(rigs) < len(looks) else ()
        out.append(g)
    return out + (rig_gesture_dicts(av, looks, {g['gesture_enum'] for g in out}) if rigs else [])


def rig_gesture_dicts(av, looks, custom):
    """The motions of the avatar's iki looks (iki_looks.py) as gestures of
    its own; one the built-ins or its `custom` gestures already name is left
    to them."""
    from . import iki_looks
    from .avatar_packs import _RESERVED_GESTURES
    taken = _RESERVED_GESTURES | custom
    found = iki_looks.gesture_dicts(looks, taken)
    if av['restrict_rig_gestures']:
        allowed = _id_list_from_row(av['rig_gestures'])
        found = [g for g in found if g['gesture_enum'] in allowed]
    own = json.loads(av['rig_gesture_descriptions'] or '{}')
    for g in found:
        g['description'] = own.get(g['gesture_enum']) or g['description']
    return found


def mcp_entries_for(con, agent_id, *, surface):
    """Build the `type:'mcp'` tool entries for this agent's active remote MCP
    connections. Mirrors rexclaw.voice.connection.to_xai_mcp_entry().
    Connections the app runs itself are local_mcp's."""
    flag = 'enable_for_voice' if surface == 'voice' else 'enable_for_text'
    rows = con.execute(
        f"SELECT * FROM mcp_connections WHERE agent_id = ? AND active = 1 AND {flag} = 1 "
        "AND runs_on = 'provider' ORDER BY sequence, id",
        (agent_id,),
    ).fetchall()
    entries = []
    for c in rows:
        entry = {
            'type': 'mcp',
            'server_url': c['server_url'],
            'server_label': c['server_label'],
        }
        if c['server_description']:
            entry['server_description'] = c['server_description']
        if c['authorization']:
            entry['authorization'] = f"Bearer {c['authorization']}"
        allowed = [t.strip() for t in (c['allowed_tools'] or '').splitlines() if t.strip()]
        if allowed:
            entry['allowed_tools'] = allowed
        if c['headers']:
            try:
                extra = json.loads(c['headers'])
                if isinstance(extra, dict) and extra:
                    entry['headers'] = extra
            except (TypeError, ValueError):
                pass
        entries.append(entry)
    return entries


# ---------------------------------------------------------------------------
# Sessions + messages
# ---------------------------------------------------------------------------

def get_session(con, session_id):
    row = con.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    if not row:
        raise UserError("Session not found.")
    return row


def create_session(con, *, agent_id, mode='voice', origin='manual'):
    from datetime import datetime
    name = datetime.now().strftime('Session %Y-%m-%d %H:%M')  # local wall clock
    cur = con.execute(
        "INSERT INTO sessions (name, agent_id, mode, state, origin) VALUES (?, ?, ?, 'draft', ?)",
        (name, agent_id, mode, origin),
    )
    return get_session(con, cur.lastrowid)


def update_session(con, session_id, **vals):
    if not vals:
        return
    cols = ", ".join(f"{k} = ?" for k in vals)
    con.execute(f"UPDATE sessions SET {cols} WHERE id = ?", (*vals.values(), session_id))


def next_sequence(con, session_id):
    row = con.execute(
        "SELECT sequence FROM messages WHERE session_id = ? ORDER BY sequence DESC, id DESC LIMIT 1",
        (session_id,),
    ).fetchone()
    return (row['sequence'] if row else 0) + 1


def newest_rollup_id(con, session_id):
    """The id of the session's newest summary, None before its first. A
    live call compares it to tell a summary written since the call got its
    conversation (routes/pipeline._record_request,
    session_service.compact_session)."""
    row = con.execute(
        "SELECT id FROM messages WHERE session_id = ? AND is_summary_rollup = 1 "
        "ORDER BY sequence DESC, id DESC LIMIT 1",
        (session_id,),
    ).fetchone()
    return row['id'] if row else None


def insert_message(con, session_id, *, sequence=None, role, content='',
                   speaker=None,
                   tool_name=None, tool_arguments_json=None, tool_result_json=None,
                   xai_item_id=None, xai_call_id=None, xai_previous_item_id=None,
                   is_summary_rollup=0, grounding=None, filtered=None):
    if sequence is None:
        sequence = next_sequence(con, session_id)
    cur = con.execute(
        """INSERT INTO messages (session_id, sequence, role, content, speaker, tool_name,
               tool_arguments_json, tool_result_json, xai_item_id, xai_call_id,
               xai_previous_item_id, is_summary_rollup, grounding_json, filtered_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (session_id, sequence, role, content or '', speaker or None, tool_name,
         tool_arguments_json, tool_result_json, xai_item_id, xai_call_id,
         xai_previous_item_id, int(bool(is_summary_rollup)),
         json.dumps(grounding, ensure_ascii=False) if grounding else None,
         json.dumps(filtered, ensure_ascii=False) if filtered else None, utcnow()),
    )
    return cur.lastrowid


def grounding_of(row):
    """A message row's grounding list (grounding_json), or None."""
    try:
        value = json.loads(row['grounding_json'] or 'null')
    except (ValueError, IndexError, KeyError):
        return None
    return value if isinstance(value, list) and value else None


def clean_grounding(value):
    """A grounding list from the browser (a call's reply) - Google's Search
    Suggestions HTML, one string per search - or None."""
    out = [g[:100000] for g in (value if isinstance(value, list) else []) if isinstance(g, str) and g]
    return out[:10] or None


def session_messages(con, session_id, *, where='', params=()):
    q = f"SELECT * FROM messages WHERE session_id = ? {where} ORDER BY sequence ASC, id ASC"
    return con.execute(q, (session_id, *params)).fetchall()


def attachments_for_message(con, message_id):
    return con.execute(
        "SELECT * FROM message_attachments WHERE message_id = ? ORDER BY id",
        (message_id,),
    ).fetchall()


def library_url(con, imagine_image_id):
    """The /files URL of an attachment's library copy, or None."""
    if not imagine_image_id:
        return None
    row = con.execute("SELECT image_path FROM imagine_images WHERE id = ?", (imagine_image_id,)).fetchone()
    return row['image_path'] if row else None


def insert_attachment(con, message_id, a):
    # imagine_image_id is browser-supplied (round-tripped from the upload
    # response) — only link a library row that actually exists, keeping the
    # link honest against stale or forged refs.
    imagine_id = a.get('imagine_image_id')
    try:
        imagine_id = int(imagine_id) if imagine_id else None
    except (TypeError, ValueError):
        imagine_id = None
    if imagine_id and not con.execute(
        "SELECT 1 FROM imagine_images WHERE id = ?", (imagine_id,)
    ).fetchone():
        imagine_id = None
    con.execute(
        """INSERT INTO message_attachments
               (message_id, xai_file_id, filename, size_bytes, mimetype, expires_at,
                uploaded_at, imagine_image_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            message_id,
            str(a['xai_file_id']),
            str(a.get('filename') or a['xai_file_id']),
            int(a.get('size_bytes') or 0),
            str(a.get('mimetype') or ''),
            a.get('expires_at') or None,
            utcnow(),
            imagine_id,
        ),
    )


# ---------------------------------------------------------------------------
# Imagine images
# ---------------------------------------------------------------------------

def imagine_payload(row):
    """Mirror rexclaw.voice.imagine.image.to_payload() — same shape as an
    'image'-type background so the renderer paints either without branching.
    Animated backgrounds (kind 'background_video') come out as
    type 'imagine_video' with a video_url — the renderer mounts those as a
    looping <video> layer instead of a CSS backdrop."""
    if row['kind'] == 'background_video':
        return {
            'id': row['id'],
            'name': row['name'],
            'type': 'imagine_video',
            'preset_style': False,
            'video_url': row['image_path'] or False,
            'is_default': False,
            'prompt': row['prompt'],
            'created_at': row['created_at'],
        }
    return {
        'id': row['id'],
        'name': row['name'],
        'type': 'imagine',
        'preset_style': False,
        'image_url': row['image_path'] or False,
        'is_default': False,
        'prompt': row['prompt'],
        'created_at': row['created_at'],
    }


def latest_imagine_background(con, agent_id):
    row = con.execute(
        "SELECT * FROM imagine_images WHERE agent_id = ? AND kind = 'background' "
        "ORDER BY created_at DESC, id DESC LIMIT 1",
        (agent_id,),
    ).fetchone()
    return row


def latest_imagine_video_background(con, agent_id):
    row = con.execute(
        "SELECT * FROM imagine_images WHERE agent_id = ? AND kind = 'background_video' "
        "ORDER BY created_at DESC, id DESC LIMIT 1",
        (agent_id,),
    ).fetchone()
    return row


def get_scene_placement(con, agent_id, scene_url):
    """This companion's last hand-placed spot in one GLB scene, or None."""
    if not agent_id or not scene_url:
        return None
    row = con.execute(
        "SELECT pos_x, pos_z, yaw FROM scene_placements WHERE agent_id = ? AND scene_url = ?",
        (agent_id, scene_url),
    ).fetchone()
    return {'x': row['pos_x'], 'z': row['pos_z'], 'yaw': row['yaw']} if row else None


def save_scene_placement(con, agent_id, scene_url, x, z, yaw):
    con.execute(
        "INSERT INTO scene_placements (agent_id, scene_url, pos_x, pos_z, yaw, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?) "
        "ON CONFLICT(agent_id, scene_url) DO UPDATE SET "
        "pos_x = excluded.pos_x, pos_z = excluded.pos_z, yaw = excluded.yaw, "
        "updated_at = excluded.updated_at",
        (agent_id, scene_url, x, z, yaw, utcnow()),
    )


def set_background_default_placement(con, background_id, x, z, yaw):
    """Overwrite a scene background's AUTHORED default spawn (degrees for
    yaw, matching the Avatars-tab fields) — the live view's "set as
    default" action. Distinct from save_scene_placement, which is the
    per-agent override that tracks live as someone walks their companion
    around; this is the static fallback everyone else starts from.
    Returns False when there's no scene background with that id."""
    cur = con.execute(
        "UPDATE avatar_backgrounds SET default_pos_x = ?, default_pos_z = ?, default_yaw = ? "
        "WHERE id = ? AND type = 'scene'",
        (x, z, yaw, background_id),
    )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# Spend tracking (informational — it's the user's own key)
# ---------------------------------------------------------------------------

USD_TICKS_PER_USD = 10_000_000_000


def accrue_usd_ticks(con, ticks):
    """Add the dollar-equivalent of `ticks` to the config row's spend counters.
    Resets the daily bucket when the date rolls over.

    Best-effort: the spend meter is a convenience readout, so a busy database
    ("database is locked" after the connection's wait) logs and skips rather
    than failing the caller's real work (a compaction rollup, a turn). The
    xAI console remains the accurate meter."""
    try:
        ticks = max(0, int(ticks or 0))
    except (TypeError, ValueError):
        ticks = 0
    if not ticks:
        return
    usd = float(ticks) / float(USD_TICKS_PER_USD)
    today = utcnow()[:10]
    try:
        row = con.execute("SELECT spend_today_date FROM config WHERE id = 1").fetchone()
        if row and row['spend_today_date'] != today:
            con.execute(
                "UPDATE config SET spend_today_usd = 0, spend_today_date = ? WHERE id = 1",
                (today,),
            )
        con.execute(
            "UPDATE config SET spend_lifetime_usd = spend_lifetime_usd + ?, "
            "spend_today_usd = spend_today_usd + ?, spend_today_date = ? WHERE id = 1",
            (usd, usd, today),
        )
    except sqlite3.OperationalError as e:
        _logger.warning('Skipped spend accrual of %d ticks (%s)', ticks, e)


def extract_cost_ticks(usage):
    """Pull `cost_in_usd_ticks` out of an xAI usage block, tolerantly."""
    if not isinstance(usage, dict):
        return 0
    raw = usage.get('cost_in_usd_ticks')
    if raw is None:
        return 0
    try:
        return max(0, int(raw))
    except (TypeError, ValueError):
        return 0
