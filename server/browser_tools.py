# Copyright 2026 Codemarchant
"""Hardcoded browser-side function tools.

These run in the user's browser (handled by tool_dispatcher.js), not on the
server. Ported from the Odoo module with the Odoo-specific navigation and DOM
automation tools removed — the standalone app has no ERP to drive.
"""

BROWSER_TOOLS = [
    {
        "name": "set_emotion",
        "description": (
            "Blend a facial expression onto your VRM avatar. Use when you "
            "feel a relevant emotion in the conversation."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "emotion": {
                    "type": "string",
                    "enum": ["neutral", "happy", "sad", "angry", "surprised", "relaxed"],
                    "description": "The expression to apply.",
                },
            },
            "required": ["emotion"],
        },
    },
    # play_gesture lives outside BROWSER_TOOLS — its enum + description are
    # extended at session-start with the agent's custom VRMA gestures (see
    # build_play_gesture_tool below).
]

# Offered under the agent's capture-tools flag (enable_capture_tools, shared
# with the screen pair below) — provider-agnostic: it captures, it doesn't
# generate. The snapshot lands in the files library where create_video
# (source_image / reference_images) can pick it up. Browser-side: the
# dispatcher captures the live WebGL canvas and uploads it via
# /api/voice/session/<id>/selfie.
SELFIE_TOOL = {
    "name": "take_selfie",
    "description": (
        "Capture a snapshot of yourself as you appear on screen — your "
        "avatar and current outfit, the scene behind you, and anyone else "
        "in the call — saved to the Imagine library as a photo. Use when "
        "the user asks for a selfie or photo of you as you are right now, "
        "with nothing generated. For a generated picture or video of you, use "
        "create_image / create_video with include_self=true instead — they "
        "take this same snapshot automatically. NEVER take one "
        "spontaneously — not for roleplay moments, emotional beats, or to "
        "commemorate something; if a moment feels selfie-worthy, suggest "
        "it and wait for a yes. The scene backdrop is in frame by default; "
        "set include_background=false for a transparent background "
        "(characters only). Returned as image_url + imagine_image_id, "
        "usable as create_image source_images or create_video "
        "source_image."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "include_background": {
                "type": "boolean",
                "description": (
                    "false = transparent background (characters only); "
                    "true/omitted = the current scene backdrop stays in "
                    "the shot (default)."
                ),
            },
        },
        "required": [],
    },
}

# Screen capture is armed by the USER — browser security demands a share
# picker plus a user gesture, so the model can never see a screen nobody
# offered. Once armed (Share-screen button in the voice view) the dispatcher
# grabs frames from the live stream on demand. Gated by the capture-tools
# flag (captures land in the files library); text mode offers the pair too
# via its browser-tool round-trip (session_service.TEXT_BROWSER_TOOL_NAMES).
#
# Two sources share one arming contract: the user's screen (getDisplayMedia,
# desktop browsers only) and their camera (getUserMedia — phones, tablets,
# headsets and the desktop app alike). The `source` parameter picks; left
# out, whichever single source is live is used (screen wins if both are).

# Shared `source` property for the three capture tools.
_CAPTURE_SOURCE_PARAM = {
    "type": "string",
    "enum": ["screen", "camera"],
    "description": (
        "Where to capture from: 'screen' = the user's shared screen; "
        "'camera' = their shared camera (webcam / phone or tablet camera - "
        "shows the user, what they hold up, their surroundings). Omit to "
        "use whatever they are currently sharing. Say 'camera' when the "
        "user wants you to look at THEM or something physical; 'screen' "
        "for anything on their display."
    ),
}

_SHARE_HOWTO = (
    "Requires the user to have started sharing via the share button "
    "(screen icon) in the call header: its panel has a Screen / Camera "
    "switch at the top and a Start button — if the needed source is not "
    "live this returns an error saying which; ask them to start it, then "
    "call the tool again. Phones and tablets can share the camera but "
    "never the screen. "
)

SCREENSHOT_TOOL = {
    "name": "take_screenshot",
    "description": (
        "Capture a still from the user's live share - their screen, or a "
        "photo from their camera (`source`) - and post it to the "
        "transcript: what they are looking at or showing you right now, "
        "not an image you make up. "
        + _SHARE_HOWTO +
        "You cannot see the "
        "capture yourself; the result's imagine_image_id is what other "
        "tools consume (local_task files, create_video sources) — on a later "
        "turn, and always THIS result's id, since an older capture shows "
        "stale content. "
        "Use it when you need the raw capture itself (create_video "
        "source material, local_task input, or the user wants the shot "
        "saved). Whenever YOU want to look - at their screen, at them, at "
        "something they show you - call analyze_screen instead, even when "
        "they word it as 'take the pic' or 'screenshot this': it captures "
        "and analyzes in one step."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "source": _CAPTURE_SOURCE_PARAM,
            "name": {
                "type": "string",
                "description": (
                    "Optional short label for the capture, e.g. 'Invoice "
                    "error dialog'. Defaults to 'Screenshot' / 'Camera photo'."
                ),
            },
        },
        "required": [],
    },
}

# One-step screen reading: capture + vision analysis in a single tool call.
# take_screenshot + delegate_task needs two model turns and hands the model
# an id to shuttle between them (which it regularly fumbles); this tool does
# the whole thing server-side on the fast text model and returns the answer
# in the result. The frame still lands in the files library exactly like
# take_screenshot, so nothing downstream changes.
ANALYZE_SCREEN_TOOL = {
    "name": "analyze_screen",
    "description": (
        "Look at the user's screen OR through their camera and get an "
        "answer in ONE step: captures a frame from the live share "
        "(`source`) and reads it with a fast vision model; the result's "
        "`analysis` field holds the answer, ready to relay in your own "
        "voice. "
        + _SHARE_HOWTO +
        "Use whenever the user asks what is on their screen, to look at / "
        "read / check something they have open, or to look at them, at "
        "something they are holding up, or at their room (source='camera'). "
        "Prefer this over take_screenshot + delegate_task for reading - it "
        "is one call and much faster."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "source": _CAPTURE_SOURCE_PARAM,
            "question": {
                "type": "string",
                "description": (
                    "What to look for or answer, e.g. 'what error is "
                    "shown?' or 'what am I holding?'. Omit for a general "
                    "description."
                ),
            },
        },
        "required": [],
    },
}

# Pointing rides the same user-armed share, screen only. Jev finds each
# target (server/screen_pointer.py): it locates, it doesn't reason, so the
# companion works out what to point at first and names it by what is
# visibly there. Offered under its own flag (enable_point_tool) and only
# while a TypeSafe key is set.
POINT_AT_SCREEN_TOOL = {
    "name": "point_at_screen",
    "description": (
        "Point something out on the user's shared screen: a brief "
        "highlight appears around each target. Use it when they ask where "
        "something is, or to show them an answer or the next step you have "
        "worked out. It finds things, it doesn't think: work out WHAT to "
        "point at first (analyze_screen with a focused question, as many "
        "looks as you need), then name each target by what is visibly "
        "there - its text, label, look or position (\"the answer option "
        "'C. 42'\", \"the Export button in the top toolbar\", \"the cell in "
        "row 3, column 5 of the sudoku grid\"), never by what it means "
        "(\"the right answer\"). Several targets are highlighted and "
        "numbered in the order given. The result says which were found: "
        "one that wasn't may have scrolled away or look different from "
        "your description. Screen only, not the camera. "
        + _SHARE_HOWTO
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "targets": {
                "type": "array",
                "items": {"type": "string"},
                "minItems": 1,
                "maxItems": 9,
                "description": (
                    "What to point at, one visible description each, in "
                    "the order to number them."
                ),
            },
        },
        "required": ["targets"],
    },
}

# Screen recording rides the same user-armed share as take_screenshot: no
# share, no capture. Duration is model-supplied and capped at 90 s browser-
# side (web/src/lib/screen_capture.js MAX_CLIP_SECONDS — keep in sync). The
# clip stores locally in the files library only; xAI upload happens lazily
# if delegate_task is asked to watch it.
RECORD_SCREEN_CLIP_TOOL = {
    "name": "record_screen_clip",
    "description": (
        "Record the user's live share - their screen, or their camera "
        "(`source`) - for a set number of seconds and post the clip to the "
        "transcript as a playable video: what they are looking at or "
        "showing you right now, not a video you make up. "
        + _SHARE_HOWTO +
        "IMPORTANT: if "
        "the user did not say how long to record, ASK them for the number "
        "of seconds before calling this tool — do not guess. Max 90 "
        "seconds. The tool blocks for the whole recording plus upload, so "
        "tell the user you're recording and that they should perform "
        "whatever they want captured. Audio: the clip includes sound only "
        "if the user ticked 'share audio' when they started the share (tab "
        "shares support audio everywhere; whole-monitor audio is "
        "Windows-only; camera clips never carry audio) — the result "
        "reports has_audio, and if the user "
        "wants sound but has_audio came back false, ask them to re-share "
        "with the audio box ticked. During a voice call, shared system "
        "audio also captures YOUR own spoken replies. You cannot watch the "
        "clip yourself: to know what it shows, pass THIS result's "
        "imagine_image_id to delegate_task in files on a later turn — the "
        "id only exists once this returns, and an older capture's id shows "
        "stale content. Use when the user wants to "
        "capture a sequence a screenshot can't — reproducing a bug, "
        "demonstrating a workflow, recording an animation."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "source": _CAPTURE_SOURCE_PARAM,
            "duration_seconds": {
                "type": "integer",
                "description": (
                    "How long to record, in seconds (1-90). Ask the user "
                    "for this if they didn't specify it."
                ),
            },
            "name": {
                "type": "string",
                "description": (
                    "Optional short label for the clip, e.g. 'Invoice "
                    "posting bug repro'. Defaults to 'Screen recording' / "
                    "'Camera recording'."
                ),
            },
        },
        "required": ["duration_seconds"],
    },
}

# Hang up on request. Disconnection is deliberately delayed browser-side
# until the post-tool spoken reply has fully played out — the goodbye IS the
# point; cutting it off would feel like the companion hung up on the user.
# move_around: the companion walking about on its own. Intents, never
# coordinates — the model has no map of the room, and every system that lets
# an LLM move a character ends up with named intents and relative moves (Jai
# World, Convai, neural-avatar-pipeline). Executed by the renderer's stageMove
# (web/src/services/avatar_renderer.js), which is where the distances, speeds
# and their sources live. No restraint wording here, same rule as
# play_gesture: the tool text is the strongest cue the model reads.
MOVE_AROUND_TOOL = {
    "name": "move_around",
    "description": (
        "Walk about on your own two feet - you are standing in a space in "
        "front of the user and you can use it. The call answers at once and "
        "you walk while you keep talking. Pick: 'come_close' walks right up "
        "to the user until your face fills their view - e.g. to whisper "
        "something, to peer at them, a playful or affectionate moment; "
        "'step_back' walks back to your usual spot - e.g. after coming "
        "close, or to give them room; 'wander' strolls over to another spot "
        "- e.g. a quiet stretch, thinking something over, a change of mood; "
        "'pace' walks to and fro and ends back at your usual spot - e.g. "
        "restless, excited, working through a problem out loud; "
        "'follow_camera' keeps walking over to wherever the user moves "
        "their view, until your next move - e.g. they are looking around "
        "the room and you tag along; 'stay' stops you where you are; "
        "'face_user' turns you to look at them."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "action": {
                "type": "string",
                "enum": ["come_close", "step_back", "wander", "pace",
                         "follow_camera", "stay", "face_user"],
                "description": "Which move to make.",
            },
        },
        "required": ["action"],
    },
}

# continue_after_beat: a second turn of the companion's own. A voice reply
# can't start another on its own - a follow-up only comes when a tool result
# lands - so "sing it, then rate it" in two turns happened only by accident,
# when some other call sat between them. This call exists for that follow-up
# and nothing else (agent_connection gives it one; it takes no end_turn). The
# chain is capped at CONTINUE_MAX_IN_A_ROW until the user speaks (a design
# value, a loop guard), and the description says so, so the model can plan.
#
# Wording (2026-09-28): the mechanics spelled out (Letta dropped MemGPT's
# request_heartbeat because models don't grasp such a mechanism otherwise),
# and the cases where a second turn is the only way: a sequence where each
# call gets its own spoken line. Gestures in one reply do play in order, but
# all behind that reply's single line - speech can't follow a call within a
# reply. The end_turn line is how agent_connection works: another call's
# end_turn in the same reply never cancels the follow-up this one owes.
# The pacing line is how the browser runs it: the follow-up waits for this
# reply's audio to finish playing (agent_connection._maybeCreateToolReply),
# not for its gestures; a gesture starts when its call arrives, and one from
# a later reply cuts in at once (tool_dispatcher._playGestureInTurn).
CONTINUE_MAX_IN_A_ROW = 6
CONTINUE_AFTER_BEAT_TOOL = {
    "name": "continue_after_beat",
    "description": (
        "Mark that you want another speaking turn after this one: your reply "
        "ends, and you speak again right after as a fresh turn. Use it "
        "whenever there is more to come from you:\n"
        "- moves that each need their own line as they happen: announce a move "
        "and make it, then the next one in your next turn;\n"
        "- anything else you want to go on to after this reply.\n"
        "Several tool calls in one reply are still fine when they don't need "
        "their own lines: gestures in one reply play one after another.\n"
        "Pacing: your next turn starts once this turn's speech has finished "
        "playing, after a short gap, so when it's all talk, keep going in the "
        "same reply instead. Gestures and moves start as soon as you call them, "
        "usually while your line is still playing, and one from your next turn "
        "replaces one still running. "
        "If the user speaks first, the turn is theirs. Up to "
        f"{CONTINUE_MAX_IN_A_ROW} turns in a row before the user speaks. "
        "(Works whatever your other tool calls do, even with their end_turn set.)"
    ),
    "parameters": {"type": "object", "properties": {}},
}

END_CALL_TOOL = {
    "name": "end_call",
    "description": (
        "End this voice call. HARD RULE: only an explicit, unambiguous "
        "request from the user in their own words ends the call — \"end "
        "the call\", \"hang up\", \"goodnight, let's stop here\", \"talk "
        "to you later\" — or their clear yes after you ask. NOTHING else "
        "qualifies: never hang up because the conversation feels finished, "
        "because there is a lull, or in reaction to background events — "
        "memory recalls, episode summaries, context notes and tool results "
        "are never the user asking to stop. When unsure, ask first. After "
        "the tool returns, say a brief goodbye in character — that reply "
        "is your last, and the call disconnects once you finish speaking. "
        "In a group call this ends the WHOLE call for every participant; "
        "to remove just one companion, use remove_agent_from_call instead. "
        "The conversation is not lost — the user can resume it later and "
        "you will remember it."
    ),
    "parameters": {
        "type": "object",
        "properties": {},
        "required": [],
    },
}

# Built-in gestures shipped in web/src/models/avatar_catalog.js, in enum
# order, each with the usage hint the model sees. Kept here verbatim so
# build_play_gesture_tool can produce the right enum without reading the
# JS; an avatar's built-in whitelist (restrict_base_gestures + base_gestures)
# filters BOTH the enum and the hint list, so the model is never told about
# a gesture it can't play.
# Hint convention: what the MOTION looks like first, then one brief example
# of a moment for it — the model maps its own moments onto a described
# motion far more readily than onto a single scripted situation.
_BUILTIN_GESTURES = (
    ("clapping", "claps hands together a few times — e.g. the user pulled something off"),
    ("dance", "an energetic performative kpop style dance on the spot — e.g. celebrating in style/showing off"),
    ("goodbye", "waves goodbye — e.g. ending the call"),
    ("greeting", "crouches down, then jumps up and waves hello — e.g. greeting the user with energetic tone"),
    ("jump", "a happy jump — e.g. bursting with excitement"),
    ("look_around", "glances left and right, searching — e.g. \"where did it go?\""),
    ("sleepy", "a big yawn, arms stretching up overhead — e.g. late at night, tired, or bored"),
    ("thinking", "crossing arms and moving head in thought, weighing something — e.g. for figuring out something complex"),
    ("stretch", "reaches both arms up overhead and leans into a long full-body stretch — e.g. waking up, or loosening up before something active"),
    ("kick", "a quick, sharp front kick at the air — e.g. a flash of mock anger (\"ugh!\"), kicking away something annoying, or a playful show of attitude"),
    ("peace_sign", "flashes a V sign — e.g. \"cool\", a playful pose for the user"),
    ("shoot", "finger-gun with a wink — e.g. \"gotcha\", playful energy"),
    ("spin", "twirls once on the spot — e.g. showing off an outfit"),
    ("show_full_body", "elegantly lean left and right, then spin slowly, to show off the whole body — e.g. asked \"show off your oufit\""),
    ("model_pose", "strikes a brief fashion pose, hand on hip, flicking arm up — e.g. for a brief showy pose"),
    ("squat", "squat reps, loops continuously until you stop it — e.g. exercising together"),
    ("backflip", "a backflip — e.g. asked for a trick"),
    ("blow_kiss", "blows a kiss — e.g. an affectionate goodbye, or a warm, playful moment with the user"),
    ("belly_dance", "a belly dance, sustained — e.g. a more sensual dance for the user"),
    ("zero_two_dance", "the viral Zero Two dance to 2 Phut Hon, the full ~45 s routine: hands behind the head swaying the hips, arm waves and footwork, ending in a bow — e.g. asked for the Zero Two dance, or a playful anime-meme show-off"),
    ("chika_dance", "the Chika dance from Kaguya-sama's ending (Chikatto Chika Chika), the full ~80 s routine, travelling around the room: bouncy steps, arm waves, hand poses by the face and a quick squat — e.g. asked for the Chika dance, or a cheerful, silly show-off"),
    ("push_up", "push-ups, loops continuously until you stop it — e.g. a workout flex or exercising together"),
    ("pike_walk", "a yoga-style pike stretch, loops continuously until you stop it — e.g. limbering up"),
)
_BUILTIN_GESTURE_IDS = tuple(g for g, _ in _BUILTIN_GESTURES)
_BUILTIN_LOOP_IDS = frozenset({"squat", "push_up", "pike_walk"})

# No "use sparingly" here: the tool text is the strongest cue the model
# reads, and restraint wording in it (plus the prompt's) made companions
# stop gesturing altogether. Frequency is the persona's call.
_PLAY_GESTURE_INTRO = (
    "Play a one-shot body-language animation on your avatar — deliberate "
    "body language on top of its own idle motion, for the beats worth "
    "marking. Pick: "
)
_PLAY_GESTURE_OUTRO = (
    " An emotion (set_emotion) already plays its own small matching clip; "
    "play_gesture is for the standalone beats listed here, and a gesture "
    "you play always takes priority for the body."
)


def build_play_gesture_tool(custom_gestures, allow=None, loop_stop=False):
    """Return the play_gesture tool entry, with the avatar's custom VRMA
    gestures appended to the enum and described inline.

    :param custom_gestures: list of partner-resolved gesture dicts from
        store.agent_gesture_dicts. Solo and combo customs share the enum —
        a combo is just a gesture that stages a second character while it
        plays.
    :param allow: built-in whitelist from store.allowed_base_gestures —
        None offers every built-in; a list (even empty) offers only those.
    :param loop_stop: offer the 'idle' loop-stop even when no listed gesture
        loops — generate_gesture can start a loop of its own.
    """
    from . import store  # local import — store imports nothing from here

    allowed = None if allow is None else set(allow)
    builtins = [(g, hint) for g, hint in _BUILTIN_GESTURES if allowed is None or g in allowed]
    if builtins:
        description = (
            _PLAY_GESTURE_INTRO
            + "; ".join(f"'{g}' {hint}" for g, hint in builtins)
            + "."
            + _PLAY_GESTURE_OUTRO
        )
    else:
        # Built-ins switched off for this avatar: the tool is only worth
        # offering for its custom gestures, described below.
        description = (
            "Play a one-shot body-language animation on your avatar — "
            "deliberate body language on top of its own idle motion, for "
            "the beats worth marking."
        )
    enum = [g for g, _ in builtins]
    # The loop-stop affordance below matters whenever a looping gesture
    # is actually offered — built-in or custom.
    has_loop = any(g in _BUILTIN_LOOP_IDS for g in enum)
    if custom_gestures:
        extra_lines = [
            "",
            "Additional gestures configured for this avatar (uploaded by the "
            "user — pick when the situation matches the description):",
        ]
        # A rigged 2D outfit's own moves come last, under what they need.
        outfit_moves = {}
        for g in custom_gestures:
            genum = (g.get("gesture_enum") or "").strip()
            if not genum or not store.gesture_is_playable(g):
                continue
            desc = (g.get("description") or "").strip() or "(no description)"
            loop_note = " (loops continuously until you stop it)" if g.get("loop") else ""
            combo_note = (
                " (a second character joins you on screen for this one)"
                if (g.get("gesture_type") or "solo") == "combo" else ""
            )
            if g.get("loop"):
                has_loop = True
            line = f"  - '{genum}' — {desc}{combo_note}{loop_note}"
            if g.get("only_in"):
                outfit_moves.setdefault(g["only_in"], []).append(line)
            else:
                extra_lines.append(line)
            if genum not in enum:
                enum.append(genum)
        if len(extra_lines) > 2:  # at least one valid custom row
            description = description + "\n" + "\n".join(extra_lines)
        for names, lines in outfit_moves.items():
            worn = " or ".join(f'"{n}"' for n in names)
            description += (
                f"\n\nMoves drawn into your 2D outfit {worn}. They only exist while "
                "you have it on; in any other outfit nothing happens, so play one of "
                "the others:\n" + "\n".join(lines))
    # Only surface the loop-stop affordance when a looping gesture actually
    # exists for this avatar — otherwise it's noise in the enum/description.
    # (loop_stop never conjures a tool out of 'idle' alone: see `not enum`.)
    if has_loop or (loop_stop and enum):
        if "idle" not in enum:
            enum.append("idle")
        description = description + (
            "\n\nGestures marked \"loops continuously\" keep repeating until you "
            "change them — they do NOT stop on their own. To end a loop and "
            "return to your normal resting idle motion, call play_gesture with "
            "'idle'. Playing any other gesture, or calling set_emotion, also "
            "replaces a running loop."
        )
    # Built-ins off and no playable customs: nothing to offer — the caller
    # leaves the tool out entirely (an empty enum would be a broken tool).
    if not enum:
        return None
    return {
        "name": "play_gesture",
        "description": description,
        "parameters": {
            "type": "object",
            "properties": {
                "gesture": {
                    "type": "string",
                    "enum": enum,
                    "description": "Which gesture to play.",
                },
            },
            "required": ["gesture"],
        },
    }


def build_change_outfit_tool(outfits, appearance, *, creates=False):
    """Build a per-agent change_outfit tool whose description lists this
    agent's avatar wardrobe inline so the LLM can pick contextually.

    :param outfits: list of dicts {id, name, outfit_description} (additional
        outfits only — the main outfit is the implicit id 0).
    :param appearance: store.agent_appearance() dict — names the main
        outfit in the list (its description already sits in the prompt's
        Appearance section, so only the name is repeated here).
    :param creates: the companion has create_outfit this call: the tool is
        built even with no extra outfits yet (create_outfit's way back), and
        outfit_id takes any id — one made mid-call isn't in the list fixed
        at the start.
    Returns None when the wardrobe is empty (and nothing can be created)
    so the caller omits the tool.
    """
    if not outfits and not creates:
        return None

    lines = [
        "Swap your avatar into one of the wardrobe options configured for "
        "this character. Use sparingly — outfit changes are a deliberate "
        "beat, not background motion. Good moments: the conversation "
        "shifts register (work → casual, daytime → evening), the user "
        "asks you to change, or a topic genuinely calls for a different "
        "look. Don't change on a whim mid-sentence.",
        "",
        "Pass `outfit_id` from this list:",
        f"  - 0 — {appearance['main_name']} (your main outfit, described "
        f"under Appearance). Use this to revert.",
    ]
    for o in outfits:
        desc = (o.get("outfit_description") or "").strip() or "(no description)"
        lines.append(f"  - {o['id']} — {o['name']}: {desc}")
    outfit_id = {
        "type": "integer",
        "enum": [0] + [o["id"] for o in outfits],
        "description": (
            "ID of the outfit to switch to. 0 reverts to the "
            "avatar's main outfit; other values come from the "
            "list embedded in this tool's description."
        ),
    }
    if creates:
        lines.append("An outfit you made during this call with create_outfit "
                     "is not listed: use the outfit_id its result gave.")
        del outfit_id["enum"]
        outfit_id["minimum"] = 0
        outfit_id["description"] += (" For an outfit made during this call, the "
                                     "outfit_id create_outfit returned.")

    return {
        "name": "change_outfit",
        "description": "\n".join(lines),
        "parameters": {
            "type": "object",
            "properties": {"outfit_id": outfit_id},
            "required": ["outfit_id"],
        },
    }


def build_add_agent_tool(agent, other_agents):
    """Build the per-agent add_agent_to_call tool for group voice calls.

    The description embeds a roster of every OTHER voice-enabled companion,
    each with its `when_to_call_description`, so the model can resolve both
    direct requests ("call Bob") and descriptive ones ("get someone who
    knows about pricing") without a lookup tool.

    Returns None when there is nobody to call — no point exposing a tool
    with an empty roster — unless the companion makes characters
    (create_character), which join by id. Rebuilt on every session start, so edits to
    names/descriptions flow in immediately (same rationale as
    build_change_outfit_tool).

    :param agent: agents row of the session's own agent
    :param other_agents: list of agents rows (voice-enabled, excluding agent)
    """
    others = [a for a in (other_agents or []) if a["id"] != agent["id"]]
    # Kept with nobody else to call when the companion makes characters:
    # one it created mid-call can still be brought back by id.
    if not others and not agent["enable_create_character"]:
        return None
    lines = [
        "Add another AI companion to this live voice call. They join with "
        "their own voice and avatar, hear the conversation from that point "
        "on, and can speak for themselves. Use this when the user asks to "
        "bring someone in by name (\"call Bob\", \"add Ara to the call\") "
        "or asks for someone matching a description — pick the best match "
        "from the roster below. Joining takes a few seconds and the "
        "companion greets the call when connected: acknowledge briefly and "
        "continue naturally. Never speak on the new companion's behalf.",
        "",
        "Companions you can call, and when to call them:",
    ]
    for a in others:
        desc = (a["when_to_call_description"] or "").strip() or "(no description provided)"
        lines.append(f"  - agent_id {a['id']} — {a['name']}: {desc}")
    agent_id = {
        "type": "integer",
        "enum": [a["id"] for a in others],
        "description": (
            "ID of the companion to add, from the roster embedded "
            "in this tool's description."
        ),
    }
    _allow_created_characters(agent, lines, agent_id, minimum=1)
    return {
        "name": "add_agent_to_call",
        "description": "\n".join(lines),
        "parameters": {
            "type": "object",
            "properties": {"agent_id": agent_id},
            "required": ["agent_id"],
        },
    }


def _allow_created_characters(agent, lines, agent_id, *, minimum):
    """For a companion with create_character: a character it makes mid-call
    has an id the roster, fixed when the call started, can't hold — with the
    enum the model picked the nearest listed id and named the wrong
    companion. So the enum goes (the browser checks who is in the call) and
    the tool says where that id comes from. Other companions keep the enum."""
    if not agent["enable_create_character"]:
        return
    lines.append("A character created during this call with create_character "
                 "is not listed: use the agent_id its result gave.")
    del agent_id["enum"]
    agent_id["minimum"] = minimum
    agent_id["description"] += (" For a character created during this call, the "
                                "agent_id create_character returned.")


def build_remove_agent_tool(agent, other_agents):
    """Build the per-agent remove_agent_from_call tool (the counterpart to
    build_add_agent_tool).

    agent_id 0 means "disconnect yourself" — that's how a companion that was
    added to the call bows out when the user dismisses it ("okay Bob, you
    can go"). The main companion the call was started with can never be
    removed; the user ends the whole call instead. Which companions are
    actually IN the call varies at runtime, so validation happens
    client-side — the roster here just gives the model the id↔name mapping.

    Returns None when there are no other agents (no group call can exist)
    and the companion makes no characters (create_character) either.
    """
    others = [a for a in (other_agents or []) if a["id"] != agent["id"]]
    if not others and not agent["enable_create_character"]:
        return None
    lines = [
        "Disconnect a companion from this live group voice call. Use it "
        "when the user asks to remove someone (\"let Bob go\", \"drop Ara "
        "from the call\"), or pass agent_id 0 to disconnect YOURSELF when "
        "the user dismisses you or your part in the conversation is "
        "clearly finished. Disconnection happens after current speech "
        "finishes — if you are disconnecting yourself, say a brief goodbye "
        "in your next reply; it will be your last. The main companion the "
        "call was started with cannot be removed (the user ends the call "
        "themselves), and only companions currently in the call can be "
        "disconnected.",
        "",
        "Companion ids (same as add_agent_to_call):",
        "  - agent_id 0 — yourself",
    ]
    for a in others:
        lines.append(f"  - agent_id {a['id']} — {a['name']}")
    agent_id = {
        "type": "integer",
        "enum": [0] + [a["id"] for a in others],
        "description": (
            "ID of the companion to disconnect, or 0 to "
            "disconnect yourself."
        ),
    }
    _allow_created_characters(agent, lines, agent_id, minimum=0)
    return {
        "name": "remove_agent_from_call",
        "description": "\n".join(lines),
        "parameters": {
            "type": "object",
            "properties": {"agent_id": agent_id},
            "required": ["agent_id"],
        },
    }
