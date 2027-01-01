# Copyright 2026 Codemarchant
"""Voice-mode (realtime WebSocket) session routes. Mirrors the Odoo module's
controllers/voice_session.py minus the Odoo-native tool surface."""
import base64
import io
import logging
import random
import uuid

import requests
from fastapi import APIRouter, Body, Depends, File, Form, UploadFile
from PIL import Image

from .. import affection_tools, companion_texting, delegate_tools, games, homework, imagine_tools, local_mcp, local_tools, look_tools, lore_tools, memory_tools, minecraft_tools, openclaw_tools, plugins, screen_pointer, search_tools, session_service, store, text_to_vrma, tool_cooldowns, xai_client
from ..db import FILES_DIR, get_config, utcnow
from ..errors import AccessError, UserError, ValidationError
from .common import db_con, resolve_agent, resolve_session
from .. import coach, jev, live_memory
from ..pipeline import setups as voice_setups

_logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/voice")


@router.post('/session/{session_id}/live-memory')
def live_memory_candidate(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    session = resolve_session(con, session_id)
    context = payload.get('context')
    return live_memory.evaluate(con, session, payload.get('text'), context if isinstance(context, list) else [])


@router.post('/session/{session_id}/live-memory/delivered')
def live_memory_delivered(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    live_memory.delivered(con, resolve_session(con, session_id), payload.get('memory_id'))
    return {'ok': True}


@router.post('/session/{session_id}/coach')
def coach_review(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """The conversation coach reads the call as saved: {'note': text | None}."""
    return coach.review(con, resolve_session(con, session_id),
                        replies=payload.get('replies'), tools=payload.get('tools'),
                        calls=payload.get('calls'))


@router.post('/coach/counts')
def coach_counts(payload: dict = Body(default={}), con=Depends(db_con)):
    """One companion's coach counters, for the companion editor."""
    if not payload.get('agent_id'):
        raise ValidationError('agent_id is required')
    return coach.counts(con, resolve_agent(con, payload['agent_id']))


@router.post('/session/{session_id}/coach/fits')
def coach_fits(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """Whether a note written a few turns back still belongs in the call."""
    return coach.still_fits(con, resolve_session(con, session_id), payload.get('note'))


@router.post('/session/{session_id}/coach/delivered')
def coach_delivered(session_id: int, con=Depends(db_con)):
    """A thought reached the companion."""
    coach.delivered(con, resolve_session(con, session_id))
    return {'ok': True}

# xAI's PCM validator only accepts this exact set. Snap any other value to the
# nearest valid one (defense in depth — the client snaps too).
XAI_PCM_RATES = (8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000)


@router.post("/session/start")
def session_start(payload: dict = Body(default={}), con=Depends(db_con)):
    agent = resolve_agent(con, payload.get("agent_id"))
    resume_session = None
    if payload.get("resume_session_id"):
        resume_session = resolve_session(con, payload["resume_session_id"])

    # Multi-agent calls: a "peer" leg links back to the primary leg's
    # session and runs with manual turn detection. All optional and ignored
    # for ordinary solo sessions.
    call_parent_session = None
    if payload.get("call_parent_session_id"):
        call_parent_session = resolve_session(con, payload["call_parent_session_id"])
    group_peers = payload.get("group_peers")
    if group_peers is not None and not isinstance(group_peers, list):
        raise ValidationError("group_peers must be a list of names.")
    group_peers = [str(n)[:80] for n in (group_peers or []) if n]

    # resume_last: continue the agent's most recent voice session instead
    # of starting a blank one. Used by peer legs (agents invited into a
    # group call) so a called companion arrives with its memory of past
    # conversations intact — the same "Resume last" semantics the UI
    # offers for solo calls. An explicit resume_session_id always wins
    # (the compaction-restart path passes one). 'active' is included so
    # a stranded session (tab closed before End) is still picked up.
    # Mode-agnostic on purpose: a conversation last held in text continues
    # seamlessly as voice (start_session flips its mode).
    if payload.get("resume_last") and not resume_session:
        # origin filter: delegated task workspaces and heartbeat sessions
        # are background artifacts — never silently resumed as an
        # interactive conversation.
        q = ("SELECT * FROM sessions WHERE agent_id = ?"
             " AND state IN ('ended', 'active') AND origin NOT IN ('delegated', 'heartbeat')")
        params = [agent["id"]]
        if call_parent_session:
            q += " AND id != ?"
            params.append(call_parent_session["id"])
        q += " ORDER BY last_active_at DESC, id DESC LIMIT 1"
        resume_session = con.execute(q, params).fetchone()

    try:
        rate = int(payload.get("audio_sample_rate") or 24000)
    except (TypeError, ValueError):
        rate = 24000
    if rate not in XAI_PCM_RATES:
        rate = min(XAI_PCM_RATES, key=lambda r: (abs(r - rate), r))
    return session_service.start_session(
        con, agent=agent, resume_session=resume_session, audio_sample_rate=rate,
        manual_turn=bool(payload.get("manual_turn")),
        call_parent_session=call_parent_session,
        group_peers=group_peers,
        context_swap=bool(payload.get("context_swap")),
    )


@router.post("/session/{session_id}/append")
def session_append(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    session = resolve_session(con, session_id)
    return session_service.append_messages(
        con, session, payload.get("messages") or [],
        total_input_tokens=payload.get("total_input_tokens"),
        total_output_tokens=payload.get("total_output_tokens"),
        # A speech-to-speech reply's size (OpenAI Realtime), for its own budget.
        context_tokens=payload.get("context_tokens"),
    )


@router.post("/session/{session_id}/append-meta")
def session_append_meta(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    session = resolve_session(con, session_id)
    return session_service.append_meta(con, session, payload.get("patches") or [])


@router.post("/session/{session_id}/compact")
def session_compact(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    session = resolve_session(con, session_id)
    return session_service.compact_session(con, session)


@router.post("/session/{session_id}/tool_call")
def session_tool_call(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """Execute a native tool (imagine / memory) on behalf of the active voice
    session. Errors are returned as {'error': str} so the realtime model gets
    a structured failure."""
    session = resolve_session(con, session_id)
    if session["state"] != "active":
        raise ValidationError("Session is not active.")
    agent = store.get_agent(con, session["agent_id"])
    tool_name = payload.get("tool_name")
    arguments = payload.get("arguments") or {}
    if tool_name in imagine_tools.IMAGINE_TOOL_NAMES:
        if not agent["enable_grok_imagine_tools"]:
            raise AccessError("Grok Imagine tools are disabled on this agent.")
        # Defence in depth: surface gating mirrors the tool lists.
        if tool_name in imagine_tools.VOICE_ONLY_TOOL_NAMES and session["mode"] == "text":
            raise AccessError(f"{tool_name} is not available in text mode.")
        result = imagine_tools.execute_imagine_tool(con, session, tool_name, arguments)
        con.commit()
        return result
    if tool_name in memory_tools.MEMORY_TOOL_NAMES:
        if not agent["enable_memory_tools"]:
            raise AccessError("Memory tools are disabled on this agent.")
        result = memory_tools.execute_memory_tool(con, session, tool_name, arguments)
        con.commit()
        return result
    if tool_name in lore_tools.LORE_TOOL_NAMES:
        if not agent["enable_lore_tool"]:
            raise AccessError("Lore stories are disabled on this companion.")
        return lore_tools.execute_lore_tool(con, session, tool_name, arguments)
    if tool_name in affection_tools.AFFECTION_TOOL_NAMES:
        if not agent["enable_affection_tool"]:
            raise AccessError("The affection meter is disabled on this companion.")
        result = affection_tools.execute_affection_tool(con, session, tool_name, arguments)
        con.commit()
        return result
    if tool_name == delegate_tools.DELEGATE_TOOL_NAME:
        # Flag + recursion checks live in the executor; it returns
        # {'error': ...} so the realtime model gets a structured failure.
        result = delegate_tools.execute_delegate_tool(con, session, arguments)
        con.commit()
        return result
    if tool_name == local_tools.LOCAL_TASK_TOOL_NAME:
        # Flag check lives in the executor (same {'error': ...} contract).
        result = local_tools.execute_local_task(con, session, arguments)
        con.commit()
        return result
    if tool_name == openclaw_tools.OPENCLAW_TOOL_NAME:
        # Flag check lives in the executor (same {'error': ...} contract).
        return openclaw_tools.execute_openclaw_task(con, session, arguments)
    if tool_name in search_tools.SEARCH_TOOL_NAMES:
        # Flag check lives in the executor (same {'error': ...} contract).
        return search_tools.execute_search_tool(con, session, tool_name, arguments)
    if tool_name in minecraft_tools.MINECRAFT_TOOL_NAMES:
        # Flag check lives in the executors (same {'error': ...} contract).
        if tool_name == minecraft_tools.MINECRAFT_COMMAND_TOOL_NAME:
            return minecraft_tools.execute_minecraft_command(con, session, agent, arguments)
        return minecraft_tools.execute_minecraft_status(con, session, agent, arguments)
    if tool_name in games.GAME_TOOL_NAMES:
        # Flag check lives in the executor (same {'error': ...} contract).
        return games.execute_tool(con, session, agent, tool_name, arguments, 'voice')
    if tool_name in homework.HOMEWORK_TOOL_NAMES:
        # Flag check lives in the executor (same {'error': ...} contract).
        result = homework.execute_tool(con, session, agent, tool_name, arguments)
        con.commit()
        return result
    if tool_name == companion_texting.TEXT_COMPANION_TOOL_NAME:
        # Flag check lives in the executor (same {'error': ...} contract).
        result = companion_texting.execute_text_companion_tool(con, session, arguments)
        con.commit()
        return result
    if tool_name in look_tools.LOOK_TOOL_NAMES:
        # Flag + mode checks live in the executor (same {'error': ...} contract).
        return look_tools.execute(con, session, tool_name, arguments)
    if tool_name == text_to_vrma.GENERATE_GESTURE_TOOL_NAME:
        # Flag + mode checks live in the executor (same {'error': ...} contract).
        return text_to_vrma.execute_generate_gesture(con, session, agent, arguments)
    result = plugins.execute_tool(con, session, agent, tool_name, arguments, 'voice')
    if result is not None:
        con.commit()
        return result
    result = local_mcp.execute_tool(con, agent["id"], 'voice', tool_name, arguments)
    if result is not None:
        return result
    raise ValidationError(f"Unknown native tool: {tool_name}")


@router.post("/session/{session_id}/tool_cooldown")
def session_tool_cooldown(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """Tool cooldowns (tool_cooldowns.py), asked by the browser's tool
    dispatcher around a call to a tool that has one. Before the call:
    {'blocked': None} when it may run, else the result the companion gets
    instead. With `release`, after a call that failed: the tool is given
    back."""
    session = resolve_session(con, session_id)
    agent = store.get_agent(con, session["agent_id"])
    tool_name = payload.get("tool_name") or ""
    call_id = payload.get("call_id")
    blocked = None
    if payload.get("release"):
        tool_cooldowns.release(con, agent, tool_name, call_id)
    else:
        blocked = tool_cooldowns.claim(con, agent, tool_name, call_id)
    con.commit()
    return {"blocked": blocked}


def _store_session_image(con, session_id, image_data_url, *, kind, name,
                         flag="enable_grok_imagine_tools"):
    """Shared body of the selfie/screenshot/upload routes: validate the
    session + the agent flag that offers the tool, decode a data:image/...
    URI, persist it as an imagine_images row of `kind`, and return the
    small library payload."""
    session = resolve_session(con, session_id)
    if session["state"] != "active":
        raise ValidationError("Session is not active.")
    agent = store.get_agent(con, session["agent_id"])
    if not agent[flag]:
        raise AccessError(f"{flag[len('enable_'):].replace('_', ' ').capitalize()} are disabled on this agent.")

    data = image_data_url or ""
    if not isinstance(data, str) or not data.startswith("data:image/"):
        raise ValidationError("image_data_url must be a data:image/... URI.")
    header, _, b64 = data.partition(",")
    mimetype = header[len("data:"):].split(";", 1)[0]
    if mimetype not in ("image/png", "image/jpeg", "image/webp"):
        raise ValidationError(f"Unsupported image mimetype {mimetype!r}.")
    try:
        raw = base64.b64decode(b64 or "", validate=True)
    except Exception:
        raise ValidationError("image_data_url is not valid base64.")
    if not raw or len(raw) > 10 * 1024 * 1024:
        raise ValidationError("Image must be between 1 byte and 10 MB.")

    ext = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}[mimetype]
    fname = f"imagine_{uuid.uuid4().hex}{ext}"
    (FILES_DIR / fname).write_bytes(raw)
    image_path = f"/files/{fname}"
    name = name or "Image"
    cur = con.execute(
        """INSERT INTO imagine_images
               (name, agent_id, session_id, kind, prompt, image_path, mimetype, xai_model, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (name, agent["id"], session["id"], kind, name, image_path,
         mimetype, None, utcnow()),
    )
    con.commit()
    return {
        "imagine_image_id": cur.lastrowid,
        "kind": kind,
        "image_url": image_path,
        "name": name,
    }


@router.post("/session/{session_id}/selfie")
def session_selfie(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """Persist a canvas snapshot the browser captured for the take_selfie
    tool. The image lands in the Imagine library (kind 'selfie') so the
    model can immediately reuse it via create_video's source_image /
    reference_images."""
    session = resolve_session(con, session_id)
    agent = store.get_agent(con, session["agent_id"])
    return _store_session_image(
        con, session_id, payload.get("image_data_url"),
        kind="selfie", name=f"Selfie — {agent['name']}",
        flag="enable_capture_tools",
    )


@router.post("/session/{session_id}/upload_image")
def session_upload_image(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """Voice-mode image upload: the browser downscales the user's picture to
    a data URI and it lands in the Imagine library (kind 'upload'). The
    client then injects a context note telling the model the image_url, so
    it can look at nothing (voice models are audio-only) but can USE the
    image — create_video's source_image / reference_images resolve it like
    any other library entry."""
    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        name = "Uploaded image"
    # Filenames are user-controlled — keep them short and single-line so the
    # library list and the context note stay tidy.
    name = name.strip().replace("\n", " ")[:80]
    return _store_session_image(
        con, session_id, payload.get("image_data_url"),
        kind="upload", name=name,
    )


@router.post("/session/{session_id}/screenshot")
def session_screenshot(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """Persist a frame the take_screenshot tool grabbed from the user's
    armed share — screen or camera (`source`; the camera frame keeps kind
    'screenshot', only the default name differs). Lands in the files
    library (kind 'screenshot') so
    the transcript can thumbnail it and delegate_task can analyze it."""
    camera = payload.get("source") == "camera"
    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        name = "Camera photo" if camera else "Screenshot"
    name = name.strip().replace("\n", " ")[:80]
    return _store_session_image(
        con, session_id, payload.get("image_data_url"),
        kind="screenshot", name=name,
        flag="enable_capture_tools",
    )


@router.post("/session/{session_id}/analyze_screen")
def session_analyze_screen(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """One-step screen read for the analyze_screen tool: persist the captured
    frame exactly like take_screenshot (kind 'screenshot' — the transcript
    thumbnails it and create_video / local_task can reuse it), then read it
    with the fast text model in a single tool-free, chainless, capped call.
    One round trip instead of capture → voice turn → delegate_task.
    `source` = 'screen' (default) or 'camera' — same storage, the vision
    prompt just describes the right kind of picture."""
    camera = payload.get("source") == "camera"
    stored = _store_session_image(
        con, session_id, payload.get("image_data_url"),
        kind="screenshot", name="Camera look" if camera else "Screen analysis",
        flag="enable_capture_tools",
    )
    config = get_config(con)
    model = (config["delegate_fast_model"] or "").strip() or config["text_model"]
    question = (payload.get("question") or "").strip() or (
        "Describe what the camera shows." if camera else "Describe what is on the screen.")
    if camera:
        instructions = (
            "You are looking at a photo just taken by the user's camera "
            "(webcam, phone or tablet camera) on behalf of a voice "
            "assistant - it may show the user, something they are holding "
            "up, or their surroundings. Answer the question directly and "
            "concisely in plain conversational prose - no headings, bullets "
            "or markdown. Describe people neutrally and briefly (no guesses "
            "about identity, age or health). Read any text exactly where it "
            "matters. A few sentences is ideal."
        )
    else:
        instructions = (
            "You are reading a screenshot of the user's screen on behalf "
            "of a voice assistant. Answer the question directly and "
            "concisely in plain conversational prose - no headings, "
            "bullets or markdown. Quote short on-screen text exactly "
            "where it matters. A few sentences is ideal."
        )
    input_items = [{
        "type": "message",
        "role": "user",
        "content": [
            {"type": "input_image", "image_url": payload.get("image_data_url")},
            {"type": "input_text", "text": question},
        ],
    }]
    session = store.get_session(con, session_id)
    agent = store.get_agent(con, session["agent_id"]) if session else None
    # A brain that sees reads it on its quick model (Claude Haiku 4.5 by
    # default), as Grok reads it on the fast text model above.
    brain = agent and session_service.quick_brain(session_service.vision_brain(con, agent, config, session["mode"]))
    try:
        if brain:
            # A local brain that sees reads it here: nothing leaves this computer.
            text, _calls, _usage = session_service._run_brain(
                brain, config, instructions=instructions, items=input_items,
                conversation_key=f"rexclaw-vision:{agent['id']}")
            body = {"output": [{"type": "message", "content": [{"type": "output_text", "text": text}]}]}
        else:
            body = xai_client.create_response(
                xai_api_key=config["xai_api_key"],
                responses_url=config["xai_responses_url"],
                model=model,
                input_items=input_items,
                instructions=instructions,
                reasoning_effort=None,
                max_output_tokens=400,
                store=False,
            )
    except Exception as e:
        return {**stored, "ok": False, "error": f"{'Camera' if camera else 'Screen'} analysis failed: {e}"}
    # Billed LLM usage — accrue like the director and every background call.
    try:
        store.accrue_usd_ticks(con, store.extract_cost_ticks(body.get("usage") or {}))
        con.commit()
    except Exception:
        pass
    analysis = (xai_client._extract_response_text(body) or "").strip()
    if not analysis:
        return {**stored, "ok": False, "error": "The vision model returned no text."}
    return {
        **stored,
        "ok": True,
        "analysis": analysis,
        "note": f"The user sees the {'photo' if camera else 'screenshot'} in the "
                "transcript. Answer them from `analysis` in your own voice — "
                "don't recite it verbatim.",
    }


@router.post("/session/{session_id}/point_at_screen")
def session_point_at_screen(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """point_at_screen: find the companion's named targets on a frame of the
    shared screen with Jev (screen_pointer), and store the frame with the
    rings drawn on it, so the transcript shows where it pointed whether or
    not the desktop app could draw them over the screen itself."""
    session = resolve_session(con, session_id)
    if not store.get_agent(con, session["agent_id"])["enable_point_tool"]:
        raise AccessError("Pointing is disabled on this agent.")
    targets = payload.get("targets")
    targets = [t.strip().replace("\n", " ")[:300] for t in (targets if isinstance(targets, list) else [targets])
               if isinstance(t, str) and t.strip()][:9]
    if not targets:
        return {"ok": False, "error": "Name at least one thing to point at in `targets`."}
    config = get_config(con)
    if not jev.can_box(config):
        return {"ok": False, "error": "Pointing needs a decision model that finds things on a screenshot: "
                                      "Jev, or a local Valen model (Settings → Decision model)."}
    data = payload.get("image_data_url") or ""
    try:
        frame = Image.open(io.BytesIO(base64.b64decode(data.partition(",")[2], validate=True)))
        frame.load()
    except Exception:
        raise ValidationError("image_data_url must be a data:image/... URI.")
    try:
        results, ticks = screen_pointer.locate(config, frame, targets)
    except requests.HTTPError as e:
        detail = e.response.text[:200] if e.response is not None else ""
        hint = (" Box questions need Jev 1.14: set the Jev model to jev-preview in Settings."
                if e.response is not None and e.response.status_code == 400 and jev.provider(config) == "jev" else "")
        return {"ok": False, "error": f"Pointing failed: the decision model said {detail}.{hint}"}
    except Exception as e:
        return {"ok": False, "error": f"Pointing failed: {e}"}
    store.accrue_usd_ticks(con, ticks)
    con.commit()
    stored = _store_session_image(
        con, session_id, screen_pointer.annotate(frame, results),
        kind="screenshot", name=f"Pointed at: {targets[0][:60]}",
        flag="enable_point_tool",
    )
    return {**stored, "ok": True, "targets": results}


# Roam mode's screen-aware tricks: what a desktop companion looks for on
# the screen between calls, each named by what is visibly there (Jev
# locates, it doesn't reason; see screen_pointer). The keys are what the
# client's tricks ask for (web/src/models/roam_director.js).
ROAM_LOOKS = {
    "link": "blue or underlined text link in a web page",
    "close": "window close (X) button",
    "video": "video player",
    "picture": "photo or picture inside a web page or document",
    "scrollbar": "vertical scrollbar thumb",
    "search": "search box or text input field",
    "text": "paragraph of text",
    "face": "face of a person in a photo or video",
    "icon": "desktop shortcut icon with its name under it",
    "taskbar": "pinned app icon in the taskbar",
    "tab": "tab in a web browser's tab strip",
    "button": "button",
    "address": "address bar of a web browser",
    "progress": "progress bar or loading bar",
    "ad": "advertisement or ad banner",
    "error": "error message or red error text",
    "emoji": "emoji",
    "cat": "cat in a photo or video",
    "animal": "dog, rabbit, bird or other animal (not a cat) in a photo or video",
    "food": "photo of food or a meal",
}
# A screen holds many of most of these and a Box finds one, so each is
# asked for so that only one fits (TypeSafe's Box docs). Most get one of
# these, a fresh pick per look, for a different one each time…
ROAM_WHICH = ("the topmost {}", "the bottommost {}", "the leftmost {}", "the rightmost {}", "the largest {}")
# …and these the ones that suit their tricks, or that tell apart things in
# a row (a browser's tabs are all as high and as big).
ROAM_WHICH_FOR = {
    "close": ("the {} nearest the top-right corner",),
    "video": ("the largest {}",), "scrollbar": ("the largest {}",), "progress": ("the largest {}",),
    "error": ("the largest {}",), "search": ("the topmost {}",), "address": ("the topmost {}",),
    "cat": ("the largest {}",), "animal": ("the largest {}",), "food": ("the largest {}",),
    "tab": ("the leftmost {}", "the rightmost {}"),
    # A taskbar's icons are all alike; counted from either end, a different
    # one each look (the leftmost alone was always the Start button).
    "taskbar": tuple(f"{w}, not counting the Start button or search" for w in (
        "the leftmost {}", "the rightmost {}", "the second {} from the left", "the third {} from the left",
        "the fourth {} from the left", "the second {} from the right", "the third {} from the right")),
}
# Small things get Jev's second look (screen_pointer.locate; one image
# request each): their cut-outs need the edges. Big ones only need roughly
# where they are, unless the first box came back unsure: under the Box
# docs' example threshold for looking again (they give no recommended one
# yet).
ROAM_REFINE = {"close", "icon", "taskbar", "tab", "button", "link", "face", "emoji", "error"}
ROAM_BOX_CONFIDENT = 0.6


def _roam_plain(noun):
    """Any one of them: what the yes/no and the second look ask for."""
    return ("an " if noun[0] in "aeiou" else "a ") + noun
# What the user is up to, asked alongside: the client leans its tricks on
# it, and leaves faces alone on a video call (that's a real person there).
ROAM_SCENES = {
    "video": "watching a video",
    "reading": "reading an article or document",
    "coding": "writing code",
    "game": "playing a game",
    "call": "in a video call or meeting",
    "chat": "chatting or messaging",
    "pictures": "looking at photos or pictures",
    "desktop": "looking at an empty desktop or file manager",
    "other": "something else",
}
# Faces are left alone when "call" gets more than an even share of the
# scene's probability, not only when it's the pick: a joke on a real
# person's face in your meeting costs far more than a skipped one, and
# TypeSafe's advice is a lower threshold when the miss is the costly side.
ROAM_CALL_P = 1 / len(ROAM_SCENES)


def _shuffled(criteria):
    """Options in a fresh order: Jev 1.13 leans toward a Choice's first
    option (its jaggedness notes)."""
    return dict(random.sample(list(criteria.items()), len(criteria)))


@router.post("/roam/look")
def roam_look(payload: dict = Body(default={}), con=Depends(db_con)):
    """One look at the screen for a roaming companion: which of ROAM_LOOKS
    are on the frame and where (box edges as fractions of it). Not tied to
    a session (roaming happens between calls) and nothing is stored."""
    config = get_config(con)
    # Looking at the screen needs a model that takes images (jev.can_box).
    if not jev.can_box(config):
        return {"ok": False, "reason": "no_key"}
    data = payload.get("image_data_url") or ""
    try:
        frame = Image.open(io.BytesIO(base64.b64decode(data.partition(",")[2], validate=True)))
        frame.load()
    except Exception:
        raise ValidationError("image_data_url must be a data:image/... URI.")
    keys = [k for k in (payload.get("looks") or ROAM_LOOKS) if k in ROAM_LOOKS]
    if not keys:
        return {"ok": True, "found": []}
    scene_q = {"s": {"type": "choice", "instructions": "What is the user doing in `screen`?",
                     "criteria": _shuffled(ROAM_SCENES)}}
    scene_job = screen_pointer._pool.submit(
        screen_pointer._ask, config,
        screen_pointer._scaled(frame, min(screen_pointer.MAX_SIDE, max(frame.size))), scene_q)
    targets = [random.choice(ROAM_WHICH_FOR.get(k, ROAM_WHICH)).format(ROAM_LOOKS[k]) for k in keys]
    try:
        results, ticks = screen_pointer.locate(config, frame, targets,
                                               refine={i for i, k in enumerate(keys) if k in ROAM_REFINE},
                                               plain=[_roam_plain(ROAM_LOOKS[k]) for k in keys],
                                               refine_below=ROAM_BOX_CONFIDENT)
    except requests.HTTPError as e:
        if e.response is not None and e.response.status_code == 503:
            # The local model was still answering something else: this
            # look is skipped, the next one asks again.
            return {"ok": False, "reason": "busy"}
        # Box needs Jev 1.14 (jev-preview while jev-latest is 1.13). The
        # client stops looking for the session on this one.
        return {"ok": False, "reason": "jev_error",
                "status": e.response.status_code if e.response is not None else None}
    except Exception as e:
        _logger.warning("roam look failed: %s", e)
        return {"ok": False, "reason": "failed"}
    # Not knowing counts as maybe on a call.
    scene, on_call = None, True
    try:
        body = scene_job.result()
        ticks += jev.input_ticks(body)
        s = jev.answers(body, scene_q).get("s") or {}
        scene = s.get("pick")
        on_call = s.get("probs", {}).get("call", 1) > ROAM_CALL_P
    except Exception as e:
        _logger.info("roam scene question failed: %s", e)
    store.accrue_usd_ticks(con, ticks)
    con.commit()
    return {"ok": True, "scene": scene if scene in ROAM_SCENES else None, "call": on_call,
            "found": [{"key": k, "box": r["box"]} for k, r in zip(keys, results) if r["visible"]]}


# Roam doodles a memory can turn into (the client's DOODLE_KINDS, roam_fx.js):
# Jev picks the one that suits a random fact the companion remembers, or
# none. Only the drawing reaches the screen, never the memory's words.
ROAM_DOODLES = {
    "heart": "a heart", "star": "a star", "smiley": "a smiley face", "flower": "a flower",
    "cat": "a cat", "sun": "the sun", "note": "a music note", "cake": "a birthday cake",
    "dog": "a dog", "coffee": "a cup of coffee", "book": "a book", "gamepad": "a game controller",
    "pizza": "a slice of pizza", "none": "none of these fits",
}


@router.post("/roam/memory_doodle")
def roam_memory_doodle(payload: dict = Body(default={}), con=Depends(db_con)):
    """A doodle for a roaming companion to draw from something they remember
    about the user: {kind} or {kind: None}."""
    config = get_config(con)
    if not jev.ready(config):
        return {"kind": None}
    agent = resolve_agent(con, payload.get("agent_id"))
    row = con.execute(
        "SELECT content FROM memories WHERE (agent_id = ? OR agent_id IS NULL) AND memory_type = 'fact' "
        "ORDER BY RANDOM() LIMIT 1", (agent["id"],)).fetchone()
    if not row:
        return {"kind": None}
    qs = {"d": {"type": "choice", "instructions": "Which little drawing goes best with `memory`?",
                "criteria": _shuffled(ROAM_DOODLES)}}
    try:
        body = jev.ask(config, {"memory": row["content"][:600]}, qs)
    except Exception as e:
        _logger.info("roam memory doodle failed: %s", e)
        return {"kind": None}
    store.accrue_usd_ticks(con, jev.input_ticks(body))
    con.commit()
    got = jev.answers(body, qs).get("d") or {}
    kind = got.get("pick")
    return {"kind": kind if kind in ROAM_DOODLES and kind != "none" else None}


@router.post("/session/{session_id}/screen_clip")
async def session_screen_clip(
    session_id: int,
    file: UploadFile = File(...),
    name: str = Form(default=""),
    source: str = Form(default="screen"),
    con=Depends(db_con),
):
    """Persist a clip the record_screen_clip tool captured from the user's
    armed share (screen or camera). Multipart (clips run to tens of MB — no base64
    JSON round-trip), stored as a files-library row only: no eager xAI
    upload, imagine_tools.ensure_xai_file re-uploads lazily if
    delegate_task ever needs to watch it."""
    session = resolve_session(con, session_id)
    if session["state"] != "active":
        raise ValidationError("Session is not active.")
    agent = store.get_agent(con, session["agent_id"])
    if not agent["enable_capture_tools"]:
        raise AccessError("Capture tools are disabled on this agent.")
    content = await file.read()
    mimetype = file.content_type or "video/webm"
    if not content:
        raise ValidationError("No clip provided.")
    if not mimetype.startswith("video/"):
        raise ValidationError(f"Unsupported clip mimetype {mimetype!r}.")
    if len(content) > 48 * 1024 * 1024:
        raise ValidationError("Clip too large (max 48 MB).")
    if not isinstance(name, str) or not name.strip():
        name = "Camera recording" if source == "camera" else "Screen recording"
    name = name.strip().replace("\n", " ")[:80]
    ext = ".mp4" if "mp4" in mimetype else ".webm"
    fname = f"imagine_{uuid.uuid4().hex}{ext}"
    (FILES_DIR / fname).write_bytes(content)
    image_path = f"/files/{fname}"
    cur = con.execute(
        """INSERT INTO imagine_images
               (name, agent_id, session_id, kind, prompt, image_path, mimetype, xai_model, created_at)
           VALUES (?, ?, ?, 'screen_clip', ?, ?, ?, NULL, ?)""",
        (name, agent["id"], session["id"], name, image_path, mimetype, utcnow()),
    )
    con.commit()
    return {
        "imagine_image_id": cur.lastrowid,
        "kind": "screen_clip",
        "video_url": image_path,
        "name": name,
    }


@router.post("/session/{session_id}/upload_file")
async def session_upload_file(session_id: int, file: UploadFile = File(...), con=Depends(db_con)):
    """Voice-mode document upload (PDF, CSV, anything non-image): multipart
    proxy to xAI /v1/files, same shape as /api/text/session/<id>/upload. The
    realtime model can't read the file — the client injects a context note
    with the returned xai_file_id so the model can pass it to delegate_task
    for analysis. Images take the /upload_image data-URI route instead
    (they land in the Imagine library)."""
    session = resolve_session(con, session_id)
    content = await file.read()
    result = session_service.upload_text_attachment(
        con, session=session,
        filename=file.filename,
        content_bytes=content,
        mimetype=file.content_type,
    )
    con.commit()
    # Drop the raw upstream body so the response stays small and we don't
    # leak xAI internals to the browser.
    return {k: v for k, v in result.items() if k != "raw"}


@router.post("/session/{session_id}/end")
def session_end(session_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    session = resolve_session(con, session_id)
    return session_service.end_session(
        con, session,
        reason=payload.get("reason") or "client",
        total_input_tokens=payload.get("total_input_tokens") or 0,
        total_output_tokens=payload.get("total_output_tokens") or 0,
    )


@router.post("/placement/get")
def placement_get(payload: dict = Body(default={}), con=Depends(db_con)):
    """This companion's last hand-placed spot (walk mode) in one GLB scene
    background, or {placement: null} when it's never been positioned there."""
    agent = resolve_agent(con, payload.get("agent_id"))
    scene_url = (payload.get("scene_url") or "").strip()
    if not scene_url:
        raise ValidationError("scene_url is required.")
    return {"placement": store.get_scene_placement(con, agent["id"], scene_url)}


@router.post("/placement/save")
def placement_save(payload: dict = Body(default={}), con=Depends(db_con)):
    agent = resolve_agent(con, payload.get("agent_id"))
    scene_url = (payload.get("scene_url") or "").strip()
    if not scene_url:
        raise ValidationError("scene_url is required.")
    store.save_scene_placement(
        con, agent["id"], scene_url,
        float(payload.get("x") or 0), float(payload.get("z") or 0), float(payload.get("yaw") or 0),
    )
    con.commit()
    return {"ok": True}


@router.post("/background/set_default_placement")
def background_set_default_placement(payload: dict = Body(default={}), con=Depends(db_con)):
    """Live-view "set as default" action: overwrite one scene background's
    authored default spawn with the given position, in one lightweight
    UPDATE — distinct from the heavier full-manifest avatar save
    (avatar_packs.write_manifest), which would delete and recreate every
    background/outfit/gesture row just to change three numbers."""
    background_id = payload.get("background_id")
    if not isinstance(background_id, int):
        raise ValidationError("background_id is required.")
    ok = store.set_background_default_placement(
        con, background_id,
        float(payload.get("x") or 0), float(payload.get("z") or 0), float(payload.get("yaw") or 0),
    )
    if not ok:
        raise ValidationError(f"No 3D scene background with id {background_id}.")
    con.commit()
    return {"ok": True}


@router.post("/speech_gesture")
def speech_gesture(payload: dict = Body(default={}), con=Depends(db_con)):
    """Speech gesture selector: pick a motion-library gesture (or none) for
    one line the companion is saying. `words` are the line's words as the
    browser split them, which the Jev engine picks the stroke's word from.
    Gated through the session; failures degrade to {'gesture': None}."""
    session = resolve_session(con, payload.get("session_id"))
    recent = payload.get("recent")
    words = payload.get("words")
    return session_service.speech_gesture_select(
        con,
        session=session,
        line=payload.get("line"),
        recent_ids=recent if isinstance(recent, list) else [],
        words=words if isinstance(words, list) else None,
    )


@router.post("/face_director")
def face_director(payload: dict = Body(default={}), con=Depends(db_con)):
    """Face director: what the companion's face does while saying one line,
    or (`listening`) as they hear the user's — `partial` while the user is
    still speaking — or, with `speaker`, another companion's on a group
    call. `context` is the reply's earlier lines, `words` the line's words
    as the browser split them (the head moves land on them).
    Failures degrade to {'face': None} (leave the face as it is)."""
    session = resolve_session(con, payload.get("session_id"))
    context = payload.get("context")
    words = payload.get("words")
    speaker = payload.get("speaker")
    return session_service.face_director_select(
        con,
        session=session,
        line=payload.get("line"),
        context=context if isinstance(context, list) else [],
        listening=bool(payload.get("listening")),
        words=words if isinstance(words, list) else None,
        partial=bool(payload.get("partial")),
        speaker=str(speaker)[:80] if speaker else None,
    )


@router.post("/director/decide")
def director_decide(payload: dict = Body(default={}), con=Depends(db_con)):
    """Group-call turn director: given the recent speaker-labelled transcript
    and the candidate agents, decide who speaks next ('user' or a
    participant key). Gated through the primary leg's session; failures
    degrade to {'next': None} and the client applies its local rules."""
    session = resolve_session(con, payload.get("session_id"))
    transcript = payload.get("transcript")
    participants = payload.get("participants")
    return session_service.director_decide(
        con,
        session=session,
        transcript_lines=transcript if isinstance(transcript, list) else [],
        participants=participants if isinstance(participants, list) else [],
        user_name=payload.get("user_name"),
        floor_key=payload.get("floor_key"),
    )


@router.post("/sessions")
def session_list(payload: dict = Body(default={}), con=Depends(db_con)):
    limit = int(payload.get("limit") or 20)
    # No mode filter: text conversations are resumable as voice (and
    # vice-versa), so the history list shows every conversation. Delegated
    # task workspaces are hidden — they're delegate_task's background
    # artifacts, not conversations the user held.
    rows = con.execute(
        "SELECT s.*, a.name AS agent_name,"
        " (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count"
        " FROM sessions s JOIN agents a ON a.id = s.agent_id"
        " WHERE s.origin NOT IN ('delegated', 'heartbeat')"
        " ORDER BY s.last_active_at DESC, s.id DESC LIMIT ?",
        (limit,),
    ).fetchall()
    return [
        {
            "id": s["id"],
            "name": s["name"],
            "mode": s["mode"],
            "agent_id": s["agent_id"],
            "agent_name": s["agent_name"],
            "started_at": s["started_at"],
            "ended_at": s["ended_at"],
            "state": s["state"],
            "message_count": s["message_count"],
            "summary": s["summary"],
        }
        for s in rows
    ]


@router.post("/agents/{agent_id}/outfit")
def agents_set_outfit(agent_id: int, payload: dict = Body(default={}), con=Depends(db_con)):
    """Record what the companion is wearing (avatar_outfits id, 0 = main
    outfit). Called by the outfit dropdown, the mascot's picker and the
    change_outfit tool — server-side so the pick survives reloads, app
    restarts and companion switches, and so text-mode pictures use it."""
    agent = store.get_agent(con, agent_id)
    outfit_id = store.set_current_outfit(con, agent, payload.get("outfit_id"))
    con.commit()
    return {"ok": True, "current_outfit_id": outfit_id}


@router.post("/agents")
def list_agents(payload: dict = Body(default={}), con=Depends(db_con)):
    agents = store.list_agents(con)
    config = get_config(con)
    accessible_ids = {a["id"] for a in agents}
    default_id = (
        config["default_agent_id"]
        if config["default_agent_id"] in accessible_ids
        else False
    )

    out = []
    for a in agents:
        # Mode-agnostic: the latest conversation with this agent is
        # resumable as voice even if it was last held in text. Delegated
        # task workspaces are excluded — not user conversations.
        sess = con.execute(
            "SELECT * FROM sessions WHERE agent_id = ?"
            " AND state IN ('ended', 'active') AND origin NOT IN ('delegated', 'heartbeat')"
            " ORDER BY last_active_at DESC, id DESC LIMIT 1",
            (a["id"],),
        ).fetchone()
        imagine = store.latest_imagine_background(con, a["id"])
        imagine_video = store.latest_imagine_video_background(con, a["id"])
        out.append({
            "id": a["id"],
            "name": a["name"],
            "voice": a["voice"],
            "voice_label": voice_setups.call_voice_label(con, a, config),
            # Voice activation: the browser's standby listener builds its
            # grammar from these (lib/wake_word.js).
            "wake_phrase": a["wake_phrase"] or "",
            "wake_action": a["wake_action"] or "resume_last",
            "avatar": store.avatar_payload(con, a["avatar_id"]),
            # What they have on right now (this boot's avatar_outfits id,
            # 0 = main) — the pickers hydrate from this; see agents_set_outfit.
            "current_outfit_id": store.current_outfit_id(con, a),
            # The view puts the one-time affection offer up before the
            # first call when this is set (answered via /agents/affection_offer).
            # Only for a companion with no conversation yet: the ask is a
            # first-impression thing, not a retrofit for existing history.
            "affection_offer": sess is None and affection_tools.offer_pending(a),
            "last_resumable_session": (
                {
                    "id": sess["id"],
                    "name": sess["name"],
                    "state": sess["state"],
                    "last_active_at": sess["last_active_at"],
                }
                if sess else None
            ),
            "latest_imagine_background": store.imagine_payload(imagine) if imagine else None,
            "latest_imagine_video_background": (
                store.imagine_payload(imagine_video) if imagine_video else None
            ),
        })
    # Settings → "Your avatar", for walking a scene as yourself (first
    # person / VR "Walk as me"); None when unset.
    from .. import manga
    return {"default_agent_id": default_id, "agents": out, "user_avatar": manga.user_avatar(con, config),
            # The user beside their companion (web services/onscreen_avatar.js).
            "onscreen_avatar": manga.onscreen_avatar(con, config)}
