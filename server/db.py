# Copyright 2026 Codemarchant
"""SQLite layer. One connection per request (cheap for SQLite), WAL mode so the
UI's read traffic never blocks a write. Schema is created on first boot;
ALTER-style migrations can be appended to MIGRATIONS later.

Datetimes are stored as ISO-8601 UTC strings ("YYYY-MM-DDTHH:MM:SS") — the
same naive-UTC convention the Odoo module used, so the ported service logic
(30-day response chains, retention cutoffs) carries over unchanged.
"""
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from . import languages

# Data dir: ./data next to the project root by default, override with
# REXCLAW_DATA_DIR. Holds the sqlite db + generated/uploaded files.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("REXCLAW_DATA_DIR", PROJECT_ROOT / "data"))
FILES_DIR = DATA_DIR / "files"
DB_PATH = DATA_DIR / "rexclaw.sqlite3"

ASSETS_DIR = PROJECT_ROOT / "assets"


def utcnow():
    """Naive-UTC ISO string, second resolution — the storage format."""
    return datetime.now(timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds")


def parse_dt(value):
    """ISO string → datetime (naive UTC), or None."""
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).rstrip("Z"))
    except ValueError:
        return None


# What a companion is told homework is for, until it is edited. The companion
# form fills the field with the same words (web CompanionsView.jsx).
HOMEWORK_STYLE = (
    'Homework is yours to play with. Use it to give the user something fun to do, encourage good habits, train them, '
    'or make them earn things: a reward, a secret or more of your affection can hang on a piece getting done. Make '
    'each one your own, in your voice, about the two of you or whatever is going on right now. When they finish one, '
    'live up to what you promised.')

SCHEMA = """
CREATE TABLE IF NOT EXISTS config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 1,
    xai_api_key TEXT,
    xai_realtime_url TEXT NOT NULL DEFAULT 'wss://api.x.ai/v1/realtime',
    xai_client_secrets_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/realtime/client_secrets',
    xai_responses_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/responses',
    xai_files_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/files',
    xai_images_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/images/generations',
    xai_images_edits_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/images/edits',
    xai_videos_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/videos/generations',
    xai_tts_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/tts',
    -- User override of audio_studio's default writing rules for recordings
    -- (History → Recordings → Full guide); NULL/empty = the defaults.
    recording_rules TEXT,
    -- Sounds companions download for a voice message (create_voicemail's
    -- `sounds`) join the user's sound library; 0 = used for that one
    -- recording, then deleted. Links pasted in the ♪ panel follow it too.
    keep_downloaded_sounds INTEGER NOT NULL DEFAULT 1,
    -- Background music starts as a call opens (call_music.py): the
    -- background's track or playlist, else the avatar's default playlist.
    music_on_call_start INTEGER NOT NULL DEFAULT 0,
    -- grok-voice-latest (Voice 3.0 since 2026-10-14): grok-voice-2.0,
    -- pinned here before, is deprecated.
    xai_model TEXT NOT NULL DEFAULT 'grok-voice-latest',
    -- The voice setup companions use unless they pick their own:
    -- 'realtime' (xAI's speech-to-speech API, xai_model above) or a
    -- voice_setups id (server/pipeline/setups.py).
    default_voice_setup TEXT NOT NULL DEFAULT 'realtime',
    text_model TEXT NOT NULL DEFAULT 'grok-4.6',
    summary_model TEXT NOT NULL DEFAULT 'grok-4.6',
    -- Model for the group-call turn director (a one-token "who speaks next"
    -- classification on every group-call turn). Latency matters more than
    -- intelligence — use the fastest non-reasoning model available. Empty =
    -- fall back to the Text Model.
    director_model TEXT NOT NULL DEFAULT 'grok-4.20-non-reasoning',
    -- grok-imagine-image-quality retires on 2026-11-02 (xAI's migration
    -- guide recommends 2.0).
    imagine_model TEXT NOT NULL DEFAULT 'grok-imagine-image-2.0',
    -- Its `quality` ('low', 'medium' or 'auto'), sent only to
    -- grok-imagine-image-2.0, the one model that takes it. Auto is low for
    -- new images and medium for edits (xAI's docs) — what xAI does when
    -- it's left out, so the default changes nothing until a user picks.
    imagine_quality TEXT NOT NULL DEFAULT 'auto',
    -- Default image `resolution` ('1k', '1.5k' or '2k'); create_image can pick
    -- per picture. xAI's API default is 1k; ours is 1.5k, what grok.com
    -- makes — no slower, and JPEGs an eighth the size of 2k's PNGs
    -- (measured 2026-11-22).
    imagine_resolution TEXT NOT NULL DEFAULT '1.5k',
    -- xAI multi-agent model used when delegate_task is called with
    -- multi_agent=true. Several agents collaborate and a leader synthesizes
    -- — every sub-agent bills tokens, so it is markedly more expensive than
    -- a standard call. Effort maps to agent count: low/medium = 4 agents,
    -- high/xhigh = 16.
    multi_agent_model TEXT NOT NULL DEFAULT 'grok-4.20-multi-agent',
    multi_agent_effort TEXT NOT NULL DEFAULT 'low',
    -- Quicker, shallower text model delegate_task can pick (model='fast')
    -- for vision and short reads — looking at images, screenshots, clips.
    -- Empty = same as text_model.
    delegate_fast_model TEXT NOT NULL DEFAULT 'grok-4.20-non-reasoning',
    -- Grok Imagine video generation (animated backgrounds + create_video).
    -- -1.5 is the default: it carries the current feature set (reference-to-
    -- video with reference images and preset voices, native 1080p), and the
    -- plain grok-imagine-video model stopped accepting requests in practice.
    imagine_video_model TEXT NOT NULL DEFAULT 'grok-imagine-video-1.5',
    -- create_video edit_video / extend_video: xAI offers those two only on
    -- the plain model, not the -1.5 line. Empty = same as imagine_video_model.
    imagine_video_edit_model TEXT NOT NULL DEFAULT 'grok-imagine-video',
    -- Engine behind each Imagine tool: 'xai' (Grok Imagine), 'local' (the
    -- user's ComfyUI server, see local_gen.py) or 'venice' (Venice AI, see
    -- venice_gen.py). The companion-level
    -- "Image & video tools" toggle still decides whether the tools are
    -- offered at all; this only picks what renders them.
    imagine_image_backend TEXT NOT NULL DEFAULT 'xai',
    imagine_video_backend TEXT NOT NULL DEFAULT 'xai',
    imagine_background_backend TEXT NOT NULL DEFAULT 'xai',
    local_gen_url TEXT NOT NULL DEFAULT 'http://127.0.0.1:8188',
    -- Optional "Name: value" header sent on every ComfyUI request — a
    -- rented pod behind a proxy password, or a hosted service's API key.
    local_gen_auth_header TEXT NOT NULL DEFAULT '',
    -- ComfyUI API-format workflow JSON per capability, exported by the
    -- user from ComfyUI itself. Empty = that capability is unavailable
    -- on the local backend (its tool parameters are pruned).
    local_gen_image_workflow TEXT NOT NULL DEFAULT '',
    local_gen_image_edit_workflow TEXT NOT NULL DEFAULT '',
    local_gen_video_workflow TEXT NOT NULL DEFAULT '',
    local_gen_video_i2v_workflow TEXT NOT NULL DEFAULT '',
    -- Venice AI engine: its key, and one model per capability (a Venice
    -- video model is one mode of a family, so each mode has its own id).
    -- Empty = that capability is unavailable on Venice (its tool
    -- parameters are pruned). The defaults are the newest models Venice
    -- lists as uncensored (its model list, 2026-11-23), not Grok Imagine,
    -- which the xAI engine already is. Images: Seedream 5.5, with the same
    -- 1K / 1.5K / 2K sizes as Grok Imagine and up to 10 reference images.
    -- Videos: Wan 3.0, whose reference-to-video model also edits and
    -- extends a clip, so it fills those two slots as well.
    venice_api_key TEXT,
    venice_image_model TEXT NOT NULL DEFAULT 'seedream-v5-5',
    venice_image_edit_model TEXT NOT NULL DEFAULT 'seedream-v5-5-edit',
    venice_video_model TEXT NOT NULL DEFAULT 'wan-3-0-text-to-video',
    venice_video_i2v_model TEXT NOT NULL DEFAULT 'wan-3-0-image-to-video',
    venice_video_ref_model TEXT NOT NULL DEFAULT 'wan-3-0-reference-to-video',
    venice_video_edit_model TEXT NOT NULL DEFAULT 'wan-3-0-reference-to-video',
    venice_video_extend_model TEXT NOT NULL DEFAULT 'wan-3-0-reference-to-video',
    -- generate_gesture: the user's Text-To-VRMA app, over its local HTTP
    -- API (see text_to_vrma.py). The token is the access token the app
    -- shows once its API is enabled. Engine / planner / speed / model
    -- mirror the app's own pickers: planner applies to ardy, speed to
    -- openai + codex, model (empty = the app's default) to whichever LLM
    -- is involved. gesture_gen_enabled is the global switch: off (the
    -- default) means no companion is offered the tool and the app is never
    -- probed, whatever the per-companion enable_gesture_gen says.
    gesture_gen_enabled INTEGER NOT NULL DEFAULT 0,
    gesture_gen_url TEXT NOT NULL DEFAULT 'http://127.0.0.1:8787',
    gesture_gen_token TEXT NOT NULL DEFAULT '',
    gesture_gen_engine TEXT NOT NULL DEFAULT 'ardy',
    gesture_gen_planner TEXT NOT NULL DEFAULT 'none',
    gesture_gen_speed TEXT NOT NULL DEFAULT 'fast',
    gesture_gen_model TEXT NOT NULL DEFAULT '',
    default_agent_id INTEGER,
    user_display_name TEXT,
    include_user_name_in_prompt INTEGER NOT NULL DEFAULT 0,
    -- The user's own likeness, uploaded once in Settings. No separate
    -- on/off toggle: create_image/create_video's include_user is only
    -- ever offered when this is actually set (see imagine_tools.py).
    user_photo_path TEXT,
    -- The user as a character: an avatar (and one of its outfits by name,
    -- '' = its main look) that stands in for them in Manga Diary panels —
    -- posed beside the companion in the photoshoot, the reference for
    -- Imagine-drawn two-shots. NULL = the user stays off-panel.
    user_avatar_id INTEGER,
    user_avatar_outfit TEXT NOT NULL DEFAULT '',
    -- The user on screen beside the companion, moved by their own face
    -- (web/src/services/onscreen_avatar.js): NULL = the avatar above. And
    -- the address of the iPad/iPhone that reads it (face_tracking.py).
    onscreen_avatar_id INTEGER,
    onscreen_avatar_outfit TEXT NOT NULL DEFAULT '',
    face_tracking_host TEXT NOT NULL DEFAULT '',
    summary_threshold_tokens INTEGER NOT NULL DEFAULT 64000,
    summary_threshold_tokens_text INTEGER NOT NULL DEFAULT 1000000,
    summary_keep_recent_messages INTEGER NOT NULL DEFAULT 2,
    -- Rolling-summary size (session_service.generate_session_summary).
    -- Compactions append a dated chunk for the new turns without rewriting
    -- the older text; once the summary passes summary_consolidate_words, one
    -- pass rewrites it into sections under summary_max_words. Grow-then-
    -- compress follows BooookScore's incremental method (rated more detailed
    -- than re-merging, 83% vs 11%). 3000/9000 (2026-10-04, after running
    -- them in practice; was 4000/12000, before that 2000/8000): consolidated
    -- summaries land near 3000 words anyway (BooookScore: running summaries
    -- overshoot their target), and the 1:3 ratio keeps the gentle cut per
    -- rewrite (BooookScore: fewer compression steps score higher; ACE arXiv
    -- 2510.04618: one rewrite can collapse a context).
    -- grok-4 holds steady from 8k to 120k tokens on Fiction.LiveBench, so the
    -- ~16k-token peak is well inside what the text model handles.
    -- summary_max_words 0 = off: the original prompt, whose summary carries
    -- everything forward on every pass and only grows.
    summary_max_words INTEGER NOT NULL DEFAULT 3000,
    summary_consolidate_words INTEGER NOT NULL DEFAULT 9000,
    -- After each compaction, run a second pass that distils durable facts +
    -- one conversation episode from the rolled-up block. Off saves one model
    -- call per compaction (only `remember`-tool memories are kept then).
    enable_memory_extraction INTEGER NOT NULL DEFAULT 1,
    -- Cost optimisation. xAI bills history replay per conversation.item.create
    -- ($0.004 each, regardless of item size), so resuming a long conversation
    -- costs real money — a 253-message session measured $1.01 every time it was
    -- resumed. With this on, everything older than replay_rollup_keep_recent
    -- messages is folded into ONE verbatim item instead of one item per
    -- message. Nothing is summarised away, but the folded turns lose their
    -- per-message role tagging, which may cost some conversational nuance —
    -- hence the optional verbatim tail that keeps recent turns intact. On
    -- with everything bundled for new installs; the upgrade migration below
    -- stays off so existing conversations don't change behaviour.
    replay_rollup_enabled INTEGER NOT NULL DEFAULT 1,
    replay_rollup_keep_recent INTEGER NOT NULL DEFAULT 0,
    -- Voice activation ("hey Eve"): with this on, the browser keeps the mic
    -- open while NO call is live and spots the agents' wake phrases with a
    -- local (offline, unbilled) Vosk model — a match starts the call. The
    -- language picks which Vosk model the server downloads and serves.
    wake_word_enabled INTEGER NOT NULL DEFAULT 0,
    wake_word_language TEXT NOT NULL DEFAULT 'en',
    -- Auto-end a voice call after this many minutes with nothing happening
    -- (nobody spoke or typed, no companion turn, no tool run). xAI bills a
    -- realtime call by connection time, so a forgotten call is a bill that
    -- keeps running. 0 disables it. xAI drops a realtime session at 15
    -- minutes regardless, which is why the UI caps the field there.
    call_inactivity_minutes INTEGER NOT NULL DEFAULT 5,
    -- Group calls: how many companion-to-companion turns run in a row
    -- before the next one is nudged to hand the floor back to the user
    -- (web/src/services/voice_service.js, the chain cap).
    group_chain_turns INTEGER NOT NULL DEFAULT 10,
    -- Keyboard shortcuts, as a JSON object of {action_id: "Ctrl+Alt+M"}.
    -- Empty/NULL means "use the built-in defaults" (web/src/lib/hotkeys.js
    -- owns the catalog); stored entries override per action, and "" unbinds
    -- one. hotkeys_global_enabled registers them OS-wide in the desktop app
    -- (the mascot overlay is normally unfocused, so page-level key handling
    -- would never see them).
    hotkeys_json TEXT,
    hotkeys_global_enabled INTEGER NOT NULL DEFAULT 1,
    transcript_display_limit INTEGER NOT NULL DEFAULT 200,
    transcript_retention_days INTEGER NOT NULL DEFAULT 0,
    file_default_expiry_seconds INTEGER NOT NULL DEFAULT 2592000,
    -- Motion library (data/assets/motion). Global rather than per companion
    -- or per avatar: one clip library serves every body, and these are
    -- switches you flip by mood, not part of a character.
    --
    -- Both default OFF: they need a clip library to do anything, and
    -- speech_gestures additionally spends a director-model call per spoken
    -- sentence — not something to opt a user into silently.
    --
    -- speech_gestures picks a clip per spoken sentence, so it costs tokens,
    -- but it is the one that makes the avatar look alive. idle_fidgets
    -- plays occasional small clips while the companion stands doing
    -- nothing, which reads as restlessness on some bodies.
    -- fidget_interval is the AVERAGE gap — the real one varies either side
    -- of it so it never becomes a rhythm.
    speech_gestures INTEGER NOT NULL DEFAULT 0,
    idle_fidgets INTEGER NOT NULL DEFAULT 0,
    fidget_interval REAL NOT NULL DEFAULT 60,
    -- Neural body motion (server/neural_motion/): a model turns the voice
    -- into body motion in place of clip gestures (on by default; without a
    -- model's weights calls keep the clips). Model '' = the main one; style
    -- -1 = the model's default; parts = which of torso, head, arms, hands,
    -- legs, footik, shuffle it drives. neural_motion_avatar: the avatar
    -- whose neural_motion defaults were last applied (a companion switch
    -- applies the new one's; the manual controls change them after).
    neural_motion_on INTEGER NOT NULL DEFAULT 1,
    neural_motion_model TEXT NOT NULL DEFAULT '',
    neural_motion_style INTEGER NOT NULL DEFAULT -1,
    neural_motion_parts TEXT NOT NULL DEFAULT 'torso,head,arms,hands,legs,footik',
    neural_motion_avatar INTEGER NOT NULL DEFAULT 0,
    -- Face view only: pull the camera out while a deliberate gesture plays
    -- (waist-up for hand gestures, full body for the rest) and ease back in
    -- after. On by default — the face view frames the collarbone up, so
    -- without it most of what play_gesture does happens out of shot.
    gesture_zoom_out INTEGER NOT NULL DEFAULT 1,
    -- Voice calls: while one slow tool runs (texting a companion, a new
    -- background, a picture, a video, a delegated or computer task, a
    -- screen recording) the companion acts it out — phone, magic, palette
    -- (web/src/models/tool_motion.js).
    tool_animations INTEGER NOT NULL DEFAULT 1,
    -- Face director (face_director.py): a director-model reading per spoken
    -- sentence drives brows, eyes, mouth and gaze under the companion's own
    -- set_emotion. On by default; it only runs once a decision model is set
    -- up (session_service.face_running), which is where its cost of a call
    -- per sentence starts.
    face_director INTEGER NOT NULL DEFAULT 1,
    -- TypeSafe key (write-only from the UI), for everything Jev answers:
    -- the face director, and the speech gesture selector when it is set
    -- to Jev.
    typesafe_api_key TEXT NOT NULL DEFAULT '',
    -- The Jev model those calls ask. jev-latest is TypeSafe's alias for
    -- their newest release; a pinned version holds the director tuning.
    jev_model TEXT NOT NULL DEFAULT 'jev-latest',
    -- Which decision model answers them (jev.py): 'jev' (TypeSafe, the
    -- two columns above), 'api' (another server speaking the same request
    -- format: its address, optional key and model name) or 'local' (an
    -- optional download, decision_local.py; decision_local_model is which
    -- of its MODELS).
    decision_provider TEXT NOT NULL DEFAULT 'jev',
    decision_api_url TEXT NOT NULL DEFAULT '',
    decision_api_key TEXT NOT NULL DEFAULT '',
    decision_api_model TEXT NOT NULL DEFAULT '',
    -- Where the local model runs: '' (the graphics card when it can hold
    -- the weights, else the processor), 'cuda' or 'cpu'.
    decision_local_device TEXT NOT NULL DEFAULT '',
    decision_local_model TEXT NOT NULL DEFAULT 'valen-2b',
    -- On by default; like the face director it needs a decision model set
    -- up before it does anything (and memory tools on the companion).
    live_memory_mode TEXT NOT NULL DEFAULT 'on', -- off | on
    live_memory_cooldown_seconds INTEGER NOT NULL DEFAULT 60,
    -- Web/X search calls per request (text replies / multi-agent tasks).
    -- xAI runs these searches in its own loop inside ONE request, each call
    -- re-reading the whole context. It documents max_turns as the cap but
    -- does not enforce it (tested 2026-09-26): max_turns=3 still let one
    -- companion-text reply run 644 searches ($83.81). So the stream is
    -- closed past this many calls, which cancels the response at xAI; text
    -- turns then retry once without the search tools. Counted per call,
    -- not per round: some models stream no reasoning between searches.
    -- Code execution and MCP are not counted. Text 6 = 1.5x the most seen
    -- in a normal reply (4); multi-agent 10 counts only the leader's calls
    -- (sub-agents' searches don't stream). 0 = off (no watchdog).
    text_max_searches INTEGER NOT NULL DEFAULT 6,
    delegate_max_searches INTEGER NOT NULL DEFAULT 10,
    -- max_turns sent on every text and multi-agent request: xAI's own cap
    -- on its agent loop across ALL its tools (search, code, MCP). Kept
    -- apart from the search caps above so it never limits code/MCP work
    -- to a search-sized number. Not reliably enforced (web search runs
    -- past it; grok-search reports it holds for X search), so it is a
    -- catch-all for the tools the watchdog doesn't count, not the cap.
    -- 20 is generous on purpose. 0 = not sent (xAI's own default).
    xai_max_turns INTEGER NOT NULL DEFAULT 20,
    -- local_task working directory — the Grok Build CLI's blast-radius
    -- boundary. Empty = <data>/workspace (created on demand).
    local_task_workdir TEXT NOT NULL DEFAULT '',
    -- openclaw_task (openclaw_tools.py): the user's OpenClaw Gateway (empty
    -- = its default address, http://127.0.0.1:18789), the Gateway token,
    -- and the agent id tasks go to (empty = the Gateway's default agent).
    -- openclaw_uses: the user's own words on what their agent is connected
    -- to and when to use it, carried in the tool's description.
    openclaw_url TEXT NOT NULL DEFAULT '',
    openclaw_token TEXT NOT NULL DEFAULT '',
    openclaw_agent TEXT NOT NULL DEFAULT '',
    openclaw_uses TEXT NOT NULL DEFAULT '',
    -- Minecraft bot sidecar: the text model that plans the bot's actions
    -- (empty = grok-4.20-non-reasoning), the stronger model used for hard
    -- directives like building (empty = grok-4.5), and the in-game
    -- username of the user, so the bot knows whose orders outrank
    -- everyone else's. minecraft_brain_connection: where those models run
    -- - 'xai' (the app's key) or a voice_connections id of an
    -- OpenAI-compatible or Claude connection (minecraft_tools.brain_endpoint).
    minecraft_brain_model TEXT NOT NULL DEFAULT '',
    minecraft_brain_model_hard TEXT NOT NULL DEFAULT '',
    minecraft_brain_connection TEXT NOT NULL DEFAULT 'xai',
    minecraft_master TEXT NOT NULL DEFAULT '',
    -- Games over the Neuro API (games.py): also listen on this port, this
    -- computer only (0 = off; 8000 is the address Neuro mods default to).
    -- A game that doesn't name its companion (a Neuro mod; the mini-games
    -- name theirs) plays with games_default_agent_id (0 = the first with
    -- games on), and off a call it: 'wait's for one, plays in a 'separate'
    -- game chat, or in the 'latest' conversation (the one a call resumes).
    games_neuro_port INTEGER NOT NULL DEFAULT 0,
    games_default_agent_id INTEGER NOT NULL DEFAULT 0,
    games_offcall_mode TEXT NOT NULL DEFAULT 'wait',
    -- Sign in with Grok (xai_oauth.py): a SuperGrok / X Premium
    -- subscription's OAuth tokens, used in place of xai_api_key while
    -- signed in. refresh_after is epoch seconds; account is the email
    -- shown in Settings.
    xai_oauth_access_token TEXT,
    xai_oauth_refresh_token TEXT,
    xai_oauth_refresh_after REAL NOT NULL DEFAULT 0,
    xai_oauth_account TEXT NOT NULL DEFAULT '',
    -- 1 once the "Grok TTS pipeline" voice setup has been added
    -- (setups.seed_grok_pipeline), so deleting it is final.
    seeded_grok_pipeline INTEGER NOT NULL DEFAULT 0,
    -- Live-stream chat for companions' idle events (see live_chat.py): the
    -- Twitch channel is read anonymously over IRC; a YouTube live stream
    -- (its link or video id) through the Data API with the user's own key,
    -- write-only from the UI. Both connect only while a live call's
    -- companion has a chat-reading idle event. Messages from the ignored
    -- users or holding a blocked word never reach a companion
    -- (comma-separated, case-insensitive; the default list is the common
    -- chat bots).
    live_chat_twitch_channel TEXT NOT NULL DEFAULT '',
    live_chat_youtube_video TEXT NOT NULL DEFAULT '',
    live_chat_youtube_api_key TEXT NOT NULL DEFAULT '',
    live_chat_ignored_users TEXT NOT NULL DEFAULT 'Nightbot, StreamElements, Streamlabs, Moobot, Fossabot',
    live_chat_blocked_words TEXT NOT NULL DEFAULT '',
    -- Chat filter (live_chat.screen): yes/no questions the decision model
    -- answers about each message an idle event reads, before the companion
    -- sees it - a JSON list of {id, name, question, reference, active}, the
    -- reply filter's shape (reply_filter.clean_filters). A message any of
    -- them answers yes to is dropped, and so is one whose check failed.
    live_chat_filter_enabled INTEGER NOT NULL DEFAULT 0,
    live_chat_filters TEXT NOT NULL DEFAULT '[]',
    -- Lifetime/today spend (USD) accrued from xAI's usage.cost_in_usd_ticks.
    -- Informational only in the standalone (it's the user's own key).
    spend_lifetime_usd REAL NOT NULL DEFAULT 0,
    spend_today_usd REAL NOT NULL DEFAULT 0,
    spend_today_date TEXT
);

-- Mini-game saves (routes/games.py): one JSON blob per game per companion
-- (agent_id 0 = no companion), written by the game page itself. Holds the
-- standard win/loss record the library shows, plus whatever the game keeps
-- (chips, high scores...).
CREATE TABLE IF NOT EXISTS game_saves (
    game TEXT NOT NULL,
    agent_id INTEGER NOT NULL DEFAULT 0,
    data TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT,
    PRIMARY KEY (game, agent_id)
);

CREATE TABLE IF NOT EXISTS avatars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- Folder name of the avatar pack this row was loaded from (NULL for rows
    -- created by hand). The pack scanner upserts on this key every boot.
    pack_key TEXT,
    name TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    sequence INTEGER NOT NULL DEFAULT 10,
    description TEXT,
    vrm_path TEXT NOT NULL,            -- web path, e.g. /assets/vrm/eve.vrm or /files/...
    vrma_idle_path TEXT,
    -- Fade explicit emotions back toward neutral a few seconds after the
    -- model sets them (otherwise the blendshape holds until the next call).
    emotion_decay INTEGER NOT NULL DEFAULT 1,
    -- Idle fidgets (motion director): occasional small clips from the
    -- motion library while the companion stands quietly. fidget_interval is
    -- the AVERAGE seconds between them (jittered ±50% at runtime).
    fidgets INTEGER NOT NULL DEFAULT 1,
    fidget_interval REAL NOT NULL DEFAULT 10,
    -- Speech gestures: a fast-model pick from the motion library for each
    -- sentence the companion says (one small text call per sentence — see
    -- session_service.speech_gesture_select). Off by default.
    speech_gestures INTEGER NOT NULL DEFAULT 0,
    -- Built-in play_gesture whitelist. restrict off = every built-in is
    -- offered (tool enum + manual panel). restrict on = only the ids in
    -- base_gestures (comma-separated, e.g. 'greeting,goodbye,thinking');
    -- an empty list with restrict on disables the built-ins entirely, so a
    -- pack can ship with nothing but its own custom gestures.
    restrict_base_gestures INTEGER NOT NULL DEFAULT 0,
    base_gestures TEXT,
    -- The idle its rigged 2D looks stand on: a Live2D motion file.
    motion_idle_path TEXT,
    -- The same pair for the motions its rigged 2D looks bring (iki_looks.py).
    restrict_rig_gestures INTEGER NOT NULL DEFAULT 0,
    rig_gestures TEXT,
    -- When to play them, in the user's words, over the rig file's own
    -- ({gesture id: description}).
    rig_gesture_descriptions TEXT,
    -- Background music in calls (call_music.py): 1 = the whole music library
    -- (History → Recordings → Your sounds) plays alongside the avatar's own
    -- tracks (avatar_music); 0 = only its own.
    music_library INTEGER NOT NULL DEFAULT 1,
    -- Sound effects in calls (sound_effects.py): 1 = the whole sound effect
    -- library (the bundled effects plus History → Recordings → Your sounds'
    -- call sound effects) is offered alongside the avatar's own effects
    -- (avatar_sound_effects); 0 = only its own. sound_effects_off: JSON list
    -- of library effect names this avatar leaves out (NULL = none).
    sound_effects_library INTEGER NOT NULL DEFAULT 1,
    sound_effects_off TEXT
);

-- An avatar's own sound effects (manifest "sound_effects"): a file in the
-- pack, or a library / bundled effect picked by its web path. The
-- description says what it sounds like and when to use it. Replaced
-- wholesale on each scan, like the other child rows.
CREATE TABLE IF NOT EXISTS avatar_sound_effects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    avatar_id INTEGER NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sequence INTEGER NOT NULL DEFAULT 10,
    file_path TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    credit TEXT NOT NULL DEFAULT ''
);

-- An avatar's own background-music tracks (manifest "music"): a file in the
-- pack, or a library / bundled track picked by its web path. Replaced
-- wholesale on each scan, like the other child rows.
CREATE TABLE IF NOT EXISTS avatar_music (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    avatar_id INTEGER NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sequence INTEGER NOT NULL DEFAULT 10,
    file_path TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    credit TEXT NOT NULL DEFAULT ''
);

-- An avatar's playlists (manifest "playlists"): track names among its
-- tracks (call_music.tracks), played in turn. is_default = what a call opens
-- with when config.music_on_call_start is on. Replaced on each scan.
CREATE TABLE IF NOT EXISTS avatar_playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    avatar_id INTEGER NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sequence INTEGER NOT NULL DEFAULT 10,
    tracks TEXT NOT NULL DEFAULT '[]',     -- JSON list of track names
    is_default INTEGER NOT NULL DEFAULT 0
);

-- Playlists of the music library (History → Recordings → Your sounds),
-- offered to every companion whose avatar uses the library.
CREATE TABLE IF NOT EXISTS music_playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    tracks TEXT NOT NULL DEFAULT '[]',     -- JSON list of library track names
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS avatar_outfits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    avatar_id INTEGER NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sequence INTEGER NOT NULL DEFAULT 10,
    vrm_path TEXT NOT NULL,
    outfit_description TEXT
);

CREATE TABLE IF NOT EXISTS avatar_gestures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    avatar_id INTEGER NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sequence INTEGER NOT NULL DEFAULT 10,
    gesture_enum TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    vrma_path TEXT NOT NULL,
    loop INTEGER NOT NULL DEFAULT 0,
    -- Combo (two-character) gestures: 'solo' plays vrma_path alone; 'combo'
    -- additionally loads a second VRM playing partner_vrma_path in sync.
    -- partner_avatar names an existing avatar (pack_key or display name,
    -- resolved at payload time so the renderer can borrow a live peer's
    -- model); partner_vrm_path is a dedicated model used when no avatar
    -- reference is set. Offsets are metres, rotations degrees applied
    -- yaw → pitch → roll on top of the face-the-camera orientation.
    gesture_type TEXT NOT NULL DEFAULT 'solo',
    partner_avatar TEXT,
    partner_vrm_path TEXT,
    partner_vrma_path TEXT,
    base_offset_x REAL NOT NULL DEFAULT 0,
    base_offset_y REAL NOT NULL DEFAULT 0,
    base_offset_z REAL NOT NULL DEFAULT 0,
    base_yaw REAL NOT NULL DEFAULT 0,
    base_pitch REAL NOT NULL DEFAULT 0,
    base_roll REAL NOT NULL DEFAULT 0,
    partner_offset_x REAL NOT NULL DEFAULT 0.6,
    partner_offset_y REAL NOT NULL DEFAULT 0,
    partner_offset_z REAL NOT NULL DEFAULT 0,
    partner_yaw REAL NOT NULL DEFAULT 0,
    partner_pitch REAL NOT NULL DEFAULT 0,
    partner_roll REAL NOT NULL DEFAULT 0,
    partner_scale REAL NOT NULL DEFAULT 1.0,
    UNIQUE (avatar_id, gesture_enum)
);

CREATE TABLE IF NOT EXISTS avatar_backgrounds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    avatar_id INTEGER NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sequence INTEGER NOT NULL DEFAULT 10,
    type TEXT NOT NULL DEFAULT 'static',   -- image | video | static | scene
    preset_style TEXT,
    image_path TEXT,                        -- image OR video file (by type)
    scene_path TEXT,
    scene_scale REAL NOT NULL DEFAULT 1.0,
    scene_offset_x REAL NOT NULL DEFAULT 0,
    scene_offset_y REAL NOT NULL DEFAULT 0,
    scene_offset_z REAL NOT NULL DEFAULT 0,
    scene_rotation_y REAL NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0,
    -- Where the companion spawns in this scene (walk mode, metres/degrees)
    -- before anyone has hand-placed one and saved it (see scene_placements).
    default_pos_x REAL NOT NULL DEFAULT 0,
    default_pos_z REAL NOT NULL DEFAULT 0,
    default_yaw REAL NOT NULL DEFAULT 0,
    -- Lighting preset id (web LIGHTING_PRESETS) selected when this
    -- background is switched to; NULL leaves the user's pick alone.
    lighting TEXT,
    -- Same idea for the Effects preset and the Ambience layer (ids from
    -- web render_prefs option lists; 'off' is a real pick, NULL = keep).
    effects TEXT,
    ambience TEXT,
    -- Background music started when this background is switched to in a
    -- call: a track name among the avatar's tracks (call_music.tracks), or
    -- "playlist:NAME" for one of its playlists.
    music TEXT
);

-- Where a companion was last hand-placed (walk mode) inside one specific
-- GLB scene background, so re-entering that scene restores it instead of
-- always spawning at the origin. Keyed by (agent, scene url) rather than
-- the avatar_backgrounds row: the same GLB can be reused across agents,
-- and each companion's placement in it is independent.
CREATE TABLE IF NOT EXISTS scene_placements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    scene_url TEXT NOT NULL,
    pos_x REAL NOT NULL DEFAULT 0,
    pos_z REAL NOT NULL DEFAULT 0,
    yaw REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(agent_id, scene_url)
);

CREATE TABLE IF NOT EXISTS agents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    sequence INTEGER NOT NULL DEFAULT 10,
    -- LLM backend for this companion. Only 'grok' exists today; the column
    -- (and the provider-vs-general tool split in the editor) is groundwork
    -- for a future OpenAI provider.
    provider TEXT NOT NULL DEFAULT 'grok',
    voice TEXT NOT NULL DEFAULT 'ara',   -- built-in voice name OR custom xAI voice id
    -- Speaking pace on voice calls: xAI's audio.output.speed (0.7-1.5,
    -- 1.0 = the voice's normal pace).
    voice_speed REAL NOT NULL DEFAULT 1.0,
    -- Comma-separated words to bias the transcription of the user's speech
    -- toward on voice calls (xAI audio.input.transcription.keyterms: up to
    -- 100 terms of 50 characters). Empty = nothing sent. The stock crew
    -- ship with seeds.CREW_KEYTERMS.
    transcription_keyterms TEXT NOT NULL DEFAULT '',
    -- Which voice setup this companion's calls run on: '' = the app
    -- default (config.default_voice_setup), 'realtime', or a voice_setups
    -- id. pipeline_voice is its voice on each non-xAI voice connection, a
    -- JSON map {connection id: voice} (a Kokoro voice name, a Fish Audio
    -- reference id); none for a connection = the setup's default voice. On
    -- xAI's voice the Grok voice above is used. text_brain 'voice_setup' runs its text chat on the setup's
    -- brain too; 'app' keeps the app's Grok text chat (Settings → Text
    -- model).
    voice_setup TEXT NOT NULL DEFAULT '',
    pipeline_voice TEXT NOT NULL DEFAULT '',
    text_brain TEXT NOT NULL DEFAULT 'app',
    system_prompt TEXT NOT NULL,
    avatar_id INTEGER REFERENCES avatars(id) ON DELETE SET NULL,
    chat_thumbnail_path TEXT,
    reasoning_effort TEXT NOT NULL DEFAULT 'low',
    -- Legacy, ignored since the per-mode toggles were retired (every
    -- companion serves both surfaces). Kept so existing DBs stay valid.
    enable_voice_mode INTEGER NOT NULL DEFAULT 1,
    enable_text_mode INTEGER NOT NULL DEFAULT 1,
    enable_code_execution INTEGER NOT NULL DEFAULT 1,
    enable_gesture_emotion_tools INTEGER NOT NULL DEFAULT 1,
    -- Gates the recall_stories tool + its prompt section (which also
    -- self-gate on the companion having tagged lore stories at all).
    enable_lore_tool INTEGER NOT NULL DEFAULT 1,
    -- Optional per-companion style guides appended to the centrally-injected
    -- expression ambles (session_service._expression_section). Empty means
    -- the generic guidance stands alone. expression_style shapes
    -- set_emotion/play_gesture usage (rendered when avatar control tools are
    -- on); speech_tag_style shapes speech-tag usage (rendered for
    -- grok-provider companions — the tags are a Grok voice-API feature).
    expression_style TEXT,
    speech_tag_style TEXT,
    -- For voices that aren't Grok's: what this companion is taught about
    -- that voice's own expression tags (Fish Audio's bracket cues), the
    -- whole section, as a JSON map {voice connection id: text}. No entry =
    -- the engine's built-in text, if any (pipeline TtsEngine.tag_guide,
    -- setups.Setup.tag_guide).
    speech_tag_guides TEXT NOT NULL DEFAULT '',
    enable_web_search INTEGER NOT NULL DEFAULT 1,
    enable_x_search INTEGER NOT NULL DEFAULT 1,
    enable_grok_imagine_tools INTEGER NOT NULL DEFAULT 1,
    -- Lets create_image/create_video feature ANOTHER companion by name (its
    -- own portrait/outfit as a reference image, its voice id for a spoken
    -- clip) — separate from enable_companion_texting on purpose: a
    -- companion can be messageable without being depicted, or vice versa.
    -- On by default.
    enable_cross_companion_imagine INTEGER NOT NULL DEFAULT 1,
    enable_memory_tools INTEGER NOT NULL DEFAULT 1,
    core_memory_cap INTEGER NOT NULL DEFAULT 100,
    -- Affection meter: a persistent score the companion nudges in small
    -- steps via the adjust_affection tool as the friendship warms or cools.
    -- affection_rules describe, per level, how behaviour should change;
    -- injected into the session prompt with the current standing. The scale
    -- is per-companion: max_score split into level_count tiers, at most
    -- max_delta movement per everyday tool call (max_delta_major for rare
    -- severity='major' relationship-defining events). Opt-in per companion.
    -- Score starts mid-Guarded (150) so a fresh relationship has a buffer
    -- above the level-1 Cold zone in both directions.
    enable_affection_tool INTEGER NOT NULL DEFAULT 0,
    affection_animations INTEGER NOT NULL DEFAULT 1,
    -- Only score changes of at least this size play the heart effect, so
    -- routine +1/+2 nudges stay invisible. Default = the normal max delta.
    affection_animation_min_delta INTEGER NOT NULL DEFAULT 5,
    -- The one-time "turn on the affection meter?" offer shown before the
    -- first call or chat with a companion whose rules are filled in but
    -- whose meter is off. Flipped once answered or dismissed, whatever the
    -- answer. State, not configuration: stays out of export and "Reset to
    -- stock".
    affection_offered INTEGER NOT NULL DEFAULT 0,
    affection_score INTEGER NOT NULL DEFAULT 150,
    affection_rules TEXT,
    affection_max_score INTEGER NOT NULL DEFAULT 1000,
    affection_level_count INTEGER NOT NULL DEFAULT 10,
    affection_max_delta INTEGER NOT NULL DEFAULT 5,
    affection_max_delta_major INTEGER NOT NULL DEFAULT 200,
    -- delegate_task: hand file/image analysis, coding and deep research to
    -- a background text-mode task session. The multi-agent flag additionally
    -- allows multi_agent=true calls on the (much pricier) xAI multi-agent
    -- model — off by default.
    enable_delegate_tool INTEGER NOT NULL DEFAULT 1,
    enable_multi_agent_delegation INTEGER NOT NULL DEFAULT 0,
    -- local_task: drive the Grok Build CLI headlessly on the user's machine
    -- (real files + shell in the workspace folder). Powerful → opt-in.
    enable_local_tasks INTEGER NOT NULL DEFAULT 0,
    -- openclaw_task: hand tasks to the user's OpenClaw agent, which acts
    -- through whatever they connected to it (messengers, accounts). Opt-in.
    enable_openclaw INTEGER NOT NULL DEFAULT 0,
    -- Minecraft bot: direct the mineflayer sidecar
    -- (game_integrations/minecraft/ folder).
    -- Runs LLM-generated scripts against the user's world → opt-in.
    enable_minecraft INTEGER NOT NULL DEFAULT 0,
    -- game_action / game_status: play games connected over the Neuro API
    -- (games.py) → opt-in.
    enable_games INTEGER NOT NULL DEFAULT 0,
    -- generate_gesture: new avatar motions from a description, made by the
    -- user's Text-To-VRMA app (text_to_vrma.py). Needs that app → opt-in.
    enable_gesture_gen INTEGER NOT NULL DEFAULT 0,
    -- move_around: the companion walks about the space on its own (come
    -- close, step back, wander, pace, follow the camera). Only reads well
    -- in a 3D scene background, where there is a room to move through →
    -- opt-in.
    enable_move_tool INTEGER NOT NULL DEFAULT 0,
    -- create_voicemail: text chat only — a recorded voice note, meditation
    -- or sleep piece rendered by audio_studio.py (xAI TTS + our timeline).
    enable_voicemail INTEGER NOT NULL DEFAULT 1,
    -- create_voicemail's `sounds`: music and sounds downloaded from links.
    enable_voicemail_downloads INTEGER NOT NULL DEFAULT 1,
    -- play_background_music: voice calls — music under the call from the
    -- avatar's tracks (call_music.py); _downloads lets it take links too.
    enable_background_music INTEGER NOT NULL DEFAULT 1,
    enable_background_music_downloads INTEGER NOT NULL DEFAULT 1,
    -- play_sound_effect: voice calls — soundboard one-shots from the
    -- avatar's effects (sound_effects.py). Off unless switched on.
    enable_sound_effects INTEGER NOT NULL DEFAULT 0,
    -- assign_homework / manage_homework (homework.py). homework_style is the
    -- companion's own prompt text on using it; homework_off lists the types
    -- (homework.TYPES) it is not to set, comma-separated.
    enable_homework INTEGER NOT NULL DEFAULT 1,
    homework_style TEXT NOT NULL DEFAULT '{HOMEWORK_STYLE}',
    homework_off TEXT NOT NULL DEFAULT '',
    -- Extensions' tool switches (plugins.py): JSON {extension id: true}.
    extension_tools TEXT NOT NULL DEFAULT '{}',
    -- perform_song: voice calls — the companion performs a song it has learned
    -- on the karaoke stage (song_tools.py). Off unless switched on.
    enable_songs INTEGER NOT NULL DEFAULT 0,
    -- The Voice Lab profile this companion sings with (voice_profiles.id);
    -- NULL = the built-in speech-to-singing engine.
    singing_profile_id INTEGER,
    -- Group voice calls: enable_call_agents_tool exposes the
    -- add_agent_to_call / remove_agent_from_call browser tools so this agent
    -- can manage the group call; when_to_call_description is shown to OTHER
    -- agents inside their add_agent_to_call tool so they know when to bring
    -- this companion into a live call.
    enable_call_agents_tool INTEGER NOT NULL DEFAULT 1,
    when_to_call_description TEXT,
    -- Companion texting: text_companion lets this agent send an async text
    -- to another companion's own latest conversation and get their reply
    -- back — the cross-session counterpart to enable_call_agents_tool's
    -- live same-call join. On by default.
    enable_companion_texting INTEGER NOT NULL DEFAULT 1,
    -- Whether THIS companion may use its own tools while answering a text
    -- from another companion — real delegation between differently-equipped
    -- companions ("ask Ara, she has the Minecraft bot"). On by default.
    -- Turn it off for a companion whose tools are slow or expensive: the
    -- sender's turn blocks on this reply, so an image or a delegated task
    -- here is dead air in their live call. Note this is the RECIPIENT's
    -- setting — the companion whose tools would run decides.
    texting_tools_enabled INTEGER NOT NULL DEFAULT 1,
    -- Speech gestures: for each sentence this companion speaks, a fast
    -- model picks a gesture from the motion library (see
    -- session_service.speech_gesture_select) and it plays while the line is
    -- said. One small text-model call per sentence, so it is off by
    -- default. Lives on the companion, not the avatar: it is a behaviour
    -- and a cost, like every other tool switch here.
    speech_gestures INTEGER NOT NULL DEFAULT 0,
    -- end_call: lets the companion hang up when the user asks it to
    -- ("end the call", "goodnight") — the browser drains the goodbye
    -- before disconnecting.
    enable_end_call_tool INTEGER NOT NULL DEFAULT 1,
    -- Capture tools: take_selfie (a photo of the companion) and the armed
    -- screen-share pair (take_screenshot / record_screen_clip). Provider-
    -- agnostic — they capture, they don't generate — so separate from the
    -- Grok Imagine flag.
    enable_capture_tools INTEGER NOT NULL DEFAULT 1,
    -- point_at_screen: highlight things on the user's shared screen, found
    -- by Jev. Offered only while a TypeSafe key is set.
    enable_point_tool INTEGER NOT NULL DEFAULT 1,
    -- Voice activation: with standby listening on (config.wake_word_enabled),
    -- hearing this phrase while no call is live starts one with this
    -- companion. wake_action picks what "starts" means: 'resume_last'
    -- continues the latest conversation, 'start_new' begins fresh.
    wake_phrase TEXT,
    wake_action TEXT NOT NULL DEFAULT 'resume_last',
    -- Time-aware resume: when a conversation is resumed, a dated system
    -- note tells the companion how long it has been since the last
    -- exchange (and a speaks-first companion opens with the user's part
    -- of day in mind). On by default; off hides the resume note.
    time_aware_resume INTEGER NOT NULL DEFAULT 1,
    -- Voice calls: the companion opens the conversation as soon as the call
    -- connects instead of waiting for the user to speak. Opt-in.
    speaks_first INTEGER NOT NULL DEFAULT 0,
    -- Idle events (voice calls): once the call has been quiet for a random
    -- idle_events_min_seconds..max_seconds - nobody talking, the companion's
    -- last line played out - one enabled event is drawn by weight from
    -- idle_events and its prompt reaches the companion as a hidden note
    -- (web/src/lib/idle_events.js runs the clock; server/idle_events.py
    -- cleans the list). idle_events is a JSON list of {name, prompt, weight,
    -- type, chat_messages, after_seconds, active}; type 'stream_chat'
    -- attaches the newest chat_messages unread stream-chat messages (config
    -- live_chat_*), and 'silent_chat' slips them in as background after
    -- after_seconds of quiet, outside the weighted draw.
    -- idle_events_max_unanswered
    -- pauses them after that many in a row with nobody answering (0 = never,
    -- for streams). Opt-in.
    idle_events_enabled INTEGER NOT NULL DEFAULT 0,
    idle_events_min_seconds INTEGER NOT NULL DEFAULT 10,
    idle_events_max_seconds INTEGER NOT NULL DEFAULT 10,
    idle_events_max_unanswered INTEGER NOT NULL DEFAULT 6,
    idle_events TEXT NOT NULL DEFAULT '[]',
    -- Conversation coach (voice calls): after each reply a second model may
    -- hand the companion a hidden thought (server/coach.py). coach_rules is
    -- a JSON list of {name, judge, question, when, stat, stat_min, stat_max,
    -- advice, active}: an optional wait on a counter (coach_counters), its
    -- length drawn from stat_min..stat_max each time, who decides whether
    -- the moment has come - the decision model answering a yes/no question
    -- about the last stretch of the call, or the coach itself -, and what
    -- the coach is asked for when the rule fires. One rule fires per reply
    -- at most, and none until coach_gap replies after the last thought.
    -- coach_setup names the voice setup whose text chat brain the coach
    -- thinks on ('' = the brain this companion's text chat uses). Opt-in.
    coach_enabled INTEGER NOT NULL DEFAULT 0,
    coach_setup TEXT NOT NULL DEFAULT '',
    coach_rules TEXT NOT NULL DEFAULT '[]',
    -- coach_moments: this companion's tracked moments, a JSON list of {id,
    -- name, question, active} - yes/no questions asked about each reply
    -- only to keep count (coach_counters). coach_tools: the searches the
    -- coach may run, a JSON list out of coach.COACH_TOOLS.
    coach_moments TEXT NOT NULL DEFAULT '[]',
    coach_tools TEXT NOT NULL DEFAULT '[]',
    coach_gap INTEGER NOT NULL DEFAULT 0,
    -- Reply filter (server/reply_filter.py): yes/no questions the decision
    -- model answers about each line before it goes out; a caught line is
    -- replaced by reply_filter_message ('' = 'Filtered.'). reply_filters is
    -- a JSON list of {id, name, question, reference, active}. Text chat and
    -- pipeline voice setups only. Opt-in.
    reply_filter_enabled INTEGER NOT NULL DEFAULT 0,
    reply_filter_message TEXT NOT NULL DEFAULT '',
    reply_filters TEXT NOT NULL DEFAULT '[]',
    -- Tool cooldowns (tool_cooldowns.py): a JSON object {tool name: seconds
    -- before the companion can call it again}. Empty = none.
    tool_cooldowns TEXT NOT NULL DEFAULT '{}',
    -- look_tools.py — see the MIGRATIONS notes. Declared here too so
    -- shipped_column_defaults (Reset to stock) knows them.
    auto_generated INTEGER NOT NULL DEFAULT 0,
    enable_create_character INTEGER NOT NULL DEFAULT 0,
    character_settings TEXT NOT NULL DEFAULT '',
    enable_create_outfit INTEGER NOT NULL DEFAULT 0
);

-- When each tool with a cooldown was last used (tool_cooldowns.py), in
-- epoch seconds, and the id of the call that used it: a call that fails
-- only takes back its own use. Shared by a companion's calls and text chat.
CREATE TABLE IF NOT EXISTS tool_cooldown_uses (
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    tool_name TEXT NOT NULL,
    used_at REAL NOT NULL,
    call_id TEXT,
    PRIMARY KEY(agent_id, tool_name)
);

CREATE TABLE IF NOT EXISTS mcp_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    name TEXT,
    sequence INTEGER NOT NULL DEFAULT 10,
    active INTEGER NOT NULL DEFAULT 1,
    enable_for_voice INTEGER NOT NULL DEFAULT 1,
    enable_for_text INTEGER NOT NULL DEFAULT 1,
    server_url TEXT NOT NULL,
    server_label TEXT NOT NULL,
    server_description TEXT,
    allowed_tools TEXT,                -- newline-separated
    authorization TEXT,                -- bearer token
    headers TEXT,                      -- JSON object
    -- Who connects to the server: 'provider' (the brain's provider dials
    -- server_url) or 'local' (the app itself, see local_mcp.py: it starts
    -- `command` with `args`, `env` and `cwd`, or opens server_url).
    runs_on TEXT NOT NULL DEFAULT 'provider',
    command TEXT,
    args TEXT,                         -- JSON array
    env TEXT,                          -- JSON object
    cwd TEXT,
    -- What the config says a URL server speaks: 'http' (streamable HTTP),
    -- 'sse' (the old HTTP+SSE), or empty = try the first, then the second.
    transport TEXT NOT NULL DEFAULT '',
    -- JSON: an OAuth client registered by hand ({client_id, client_secret,
    -- scopes}), for a server that doesn't register clients itself.
    oauth TEXT
);

-- OAuth sign-ins for MCP servers the app connects to itself (local_mcp.py),
-- one per server URL: every companion with that server shares it.
CREATE TABLE IF NOT EXISTS mcp_oauth (
    server_url TEXT PRIMARY KEY,
    redirect_uri TEXT NOT NULL DEFAULT '',   -- the callback the client below was registered with
    client_info TEXT,                        -- JSON: the registered OAuth client
    tokens TEXT,                             -- JSON: access + refresh token
    expires_at REAL                          -- when the access token runs out (unix time)
);

CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    agent_id INTEGER NOT NULL REFERENCES agents(id),
    state TEXT NOT NULL DEFAULT 'draft',     -- draft | active | ended | errored
    -- The surface this session is CURRENTLY on: one conversation can move
    -- between voice and text (cross-mode resume flips this), so it tracks
    -- the latest surface, not where the session was born.
    mode TEXT NOT NULL DEFAULT 'voice',      -- voice | text
    -- 'manual' sessions are started interactively by the user; 'delegated'
    -- sessions are background task workspaces spawned by the delegate_task
    -- tool — hidden from the history/resume lists, continued across turns
    -- via the tool, and left active so follow-ups work without ceremony.
    -- 'heartbeat' sessions are created by the heartbeat scheduler (both the
    -- per-tick isolated ones and auto-created persistent workspaces) —
    -- likewise hidden from resume lists; a user-picked heartbeat target
    -- session keeps its 'manual' origin.
    origin TEXT NOT NULL DEFAULT 'manual',   -- manual | delegated | heartbeat
    -- For delegated task sessions: the interactive session whose
    -- delegate_task call spawned this workspace.
    delegate_parent_session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    started_at TEXT,
    ended_at TEXT,
    last_active_at TEXT,
    previous_response_id TEXT,
    last_response_at TEXT,
    -- Sequence high-water mark of the last message row already carried by the
    -- server-side response chain (previous_response_id). Rows above it (e.g.
    -- voice-surface turns after the last text response) are injected as input
    -- on the next chained text turn. 0 = no known baseline: chain without
    -- injection or replay the full local history.
    chain_tail_sequence INTEGER NOT NULL DEFAULT 0,
    pending_native_outputs_json TEXT,
    -- Google Search suggestions of a text leg that searched but said nothing
    -- before the turn went to the browser for a tool: parked like the native
    -- outputs above, for the reply the continuation writes (messages.grounding_json).
    pending_grounding_json TEXT,
    cached_input_tokens INTEGER NOT NULL DEFAULT 0,
    summary TEXT,
    title_generated INTEGER NOT NULL DEFAULT 0,
    total_input_tokens INTEGER NOT NULL DEFAULT 0,
    total_output_tokens INTEGER NOT NULL DEFAULT 0,
    tokens_at_last_summary INTEGER NOT NULL DEFAULT 0,
    -- Token total when the session last changed surface (voice <-> text);
    -- lets a voice resume scale the text stint's spend into voice units.
    tokens_at_mode_switch INTEGER NOT NULL DEFAULT 0,
    -- Size of the last request to a voice setup's brain (prompt +
    -- conversation + reply), for the budget meter against its 'Summarise
    -- at' size; 0 = not measured since the last summary.
    context_tokens INTEGER NOT NULL DEFAULT 0,
    -- The first such request after the last summary: what a summary can't
    -- shrink (prompt, tools, the summary itself) — see setups.context_full.
    -- 0 = no summary yet on a setup brain; -1 = summarised, not measured.
    context_floor INTEGER NOT NULL DEFAULT 0,
    needs_summary INTEGER NOT NULL DEFAULT 0,
    -- Multi-agent voice calls: set on the sessions of agents added to an
    -- existing call, pointing at the primary session the call was started
    -- with (one primary session + N linked peer sessions).
    call_parent_session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_recent ON sessions (mode, last_active_at DESC);

CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL DEFAULT 0,
    role TEXT NOT NULL,                      -- system | user | assistant | tool_call | tool_result
    content TEXT,
    -- Agent name that spoke this line, for multi-agent group calls. Set on
    -- assistant rows: the session's own agent for its lines, another agent's
    -- name for lines mirrored in from other call legs. Empty in solo sessions.
    speaker TEXT,
    tool_name TEXT,
    tool_arguments_json TEXT,
    tool_result_json TEXT,
    xai_item_id TEXT,
    xai_call_id TEXT,
    xai_previous_item_id TEXT,
    is_summarized_into INTEGER REFERENCES messages(id) ON DELETE SET NULL,
    is_summary_rollup INTEGER NOT NULL DEFAULT 0,
    -- Set on every row a silent heartbeat tick wrote (heartbeat.run_heartbeat
    -- stamps them after the turn). Display grouping only — see
    -- heartbeats.collapse_in_transcript. NULL for ordinary rows.
    heartbeat_id INTEGER REFERENCES heartbeats(id) ON DELETE SET NULL,
    -- Set on the rows an incoming companion text produced in THIS session
    -- (the tagged text itself, the reply and any tool rows in between):
    -- the sender's agent id. Same display-grouping role as heartbeat_id;
    -- always folded in the transcript views.
    text_from_agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
    -- On an assistant row a Gemini brain grounded in Google Search: a JSON
    -- list of Google's Search Suggestions HTML, one string per search
    -- (llm._gemini_search_suggestions). Google's terms require them shown
    -- with the reply and allow keeping them only as the user's chat
    -- history, so this is display only: never replayed to a brain, never
    -- exported.
    grounding_json TEXT,
    -- On an assistant row the reply filter cut lines from: a JSON list of
    -- {text, filters} - each line as written and the names of the filters
    -- that caught it (server/reply_filter.py). Display only, for the user's
    -- transcript: never replayed to a brain.
    filtered_json TEXT,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages (session_id, sequence, id);
CREATE INDEX IF NOT EXISTS idx_messages_call ON messages (session_id, xai_call_id);

CREATE TABLE IF NOT EXISTS message_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    xai_file_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    mimetype TEXT,
    expires_at TEXT,
    uploaded_at TEXT,
    -- Library copy created at upload time for image attachments (kind
    -- 'upload'). Lets the model keep editing/animating the image via
    -- create_image/create_video source refs after the turn has passed —
    -- the xAI file id alone expires with the chain and is invisible to
    -- those tools.
    imagine_image_id INTEGER REFERENCES imagine_images(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id INTEGER REFERENCES agents(id) ON DELETE CASCADE,  -- NULL = global
    scope TEXT NOT NULL DEFAULT 'recall',    -- core | recall
    memory_type TEXT NOT NULL DEFAULT 'fact',-- fact | episode
    content TEXT NOT NULL,
    keywords TEXT,                           -- episode-only retrieval index (recall matches this, not the narrative)
    recall_revision INTEGER NOT NULL DEFAULT 0, -- invalidates in-flight speculative reads
    transcript TEXT,                         -- episode-only verbatim turns, stored inline so they survive message pruning
    session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,  -- episode-only provenance backlink
    tags TEXT,                               -- comma-separated, normalised lowercase
    source TEXT NOT NULL DEFAULT 'user_explicit',
    last_used_at TEXT,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_memories_scope ON memories (scope, agent_id);

CREATE TABLE IF NOT EXISTS live_memory_deliveries (
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
    delivered_at TEXT NOT NULL,
    PRIMARY KEY(session_id, memory_id)
);

-- Conversation coach (coach.py): per companion, how many replies ago each
-- thing a rule can wait on last happened. 'tool:<name>' a tool call,
-- 'stat:<id>' a tracked moment (agents.coach_moments), 'rule:<id>' a rule
-- going to the coach, 'note' and 'sent' a thought reaching the companion.
-- A rule that fires resets its own 'rule:<id>'. 'wait:<id>' is not a
-- count: it holds the length a rule's wait was drawn at this time round.
CREATE TABLE IF NOT EXISTS coach_counters (
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    replies INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(agent_id, key)
);

-- Audio studio (audio_studio.py). Scripts are the user's own saved scripts
-- from the History → Recordings playground; the built-in examples ship in
-- audio_examples.py instead, so app updates can improve them. Recordings
-- are every rendered file — playground renders (agent_id NULL unless a
-- companion voice was picked) and companion voicemails (session set).
CREATE TABLE IF NOT EXISTS audio_scripts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    -- Library group: one of the built-in example categories or the user's own.
    category TEXT NOT NULL DEFAULT 'My scripts',
    voice TEXT NOT NULL DEFAULT 'eve',
    language TEXT NOT NULL DEFAULT 'en',
    script TEXT NOT NULL,
    created_at TEXT,
    updated_at TEXT
);
CREATE TABLE IF NOT EXISTS audio_recordings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    source TEXT NOT NULL,                  -- playground | voicemail
    -- Library category of the script it was rendered from (playground only;
    -- voicemails and older rows are grouped by source when listed).
    category TEXT,
    agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
    session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    voice TEXT,
    script TEXT NOT NULL,
    audio_path TEXT NOT NULL,              -- web path under /files
    duration_seconds REAL,
    tts_chars INTEGER,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_audio_recordings_created ON audio_recordings (created_at DESC);
-- The user's uploaded sounds (audio_sounds.py): scripts call them by name.
CREATE TABLE IF NOT EXISTS audio_sounds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,             -- what scripts call it: {bed NAME} etc.
    kind TEXT NOT NULL,                    -- bed | music | sound | effect (calls only)
    description TEXT NOT NULL DEFAULT '',  -- what it sounds like; shown to companions
    level REAL NOT NULL DEFAULT 0,         -- default dB offset
    credit TEXT NOT NULL DEFAULT '',       -- author / licence / source, the user's record
    file_path TEXT NOT NULL,               -- web path under /files/sounds
    source_filename TEXT,
    duration_seconds REAL,
    created_at TEXT
);

-- Karaoke stage (songs.py). A song is a chart (sung notes, seconds, MIDI)
-- plus a backing track in data/files/songs/<folder>/; song_vocals caches
-- each voice's sung stem (singing.py) with its syllable timing.
CREATE TABLE IF NOT EXISTS songs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    artist TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL,                  -- ultrastar | companion | example | cover
    example_key TEXT,                      -- song_examples key for built-in songs
    agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
    language TEXT NOT NULL DEFAULT 'en',
    chart TEXT NOT NULL,                   -- JSON {lines: [{notes: [{t, d, p, s, k}]}]}
    source_text TEXT,                      -- the UltraStar txt / ABC sheet as written
    style TEXT,                            -- song_synth style of a generated backing
    folder TEXT NOT NULL,
    backing_file TEXT,
    backing_mode TEXT NOT NULL DEFAULT 'as-is',   -- as-is | reduced | instrumental | generated
    analysis TEXT,                         -- JSON beat grid (music_analysis)
    duration_seconds REAL,
    credit TEXT NOT NULL DEFAULT '',
    -- Covers (a song from a link or a video): the original singer's dry
    -- lead vocal is the singing guide a voice profile re-sings.
    guide_file TEXT,
    guide_median_hz REAL,
    source_url TEXT,
    lyrics_source TEXT,                    -- lrclib | whisper | chart
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS song_vocals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    voice TEXT NOT NULL,
    transpose INTEGER NOT NULL DEFAULT 0,  -- semitones the chart was moved (whole octaves)
    vocal_file TEXT NOT NULL,
    timing TEXT,                           -- JSON {syllables, env, env_fps}
    tts_chars INTEGER,
    usd REAL,
    created_at TEXT,
    UNIQUE(song_id, voice)
);
-- Singing voice profiles (voicelab.py): an RVC voice model the Voice Lab
-- trained from audio the user uploaded. A companion with one sings through
-- it (agents.singing_profile_id); song_vocals.voice is then 'profile:<id>'.
CREATE TABLE IF NOT EXISTS voice_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    model TEXT NOT NULL UNIQUE,            -- the Voice Lab's voice model name
    status TEXT NOT NULL DEFAULT 'new',    -- new | training | stopped (app quit mid-training) | ready | error
    stage TEXT,                            -- training progress text
    progress REAL NOT NULL DEFAULT 0,
    error TEXT,
    dataset_dir TEXT,                      -- uploaded recordings (data/voicelab/datasets/<model>)
    minutes REAL,
    epochs INTEGER NOT NULL DEFAULT 300,
    chosen_epoch INTEGER,
    scores TEXT,                           -- JSON checkpoint word error rates
    speech_median_hz REAL,                 -- where the voice sits: picks the singing octave
    created_at TEXT,
    trained_at TEXT
);
-- Dances the stage can perform: the user's MMD (.vmd) or VRMA uploads.
CREATE TABLE IF NOT EXISTS dances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,                    -- vmd | vrma
    file_path TEXT NOT NULL,               -- web path under /files/dances
    song_id INTEGER REFERENCES songs(id) ON DELETE SET NULL,  -- choreography made for this song
    offset_ms INTEGER NOT NULL DEFAULT 0,  -- when frame 0 plays, on that song's clock
    arm_angle REAL NOT NULL DEFAULT 30,    -- MMD rest-pose arm angle (VMD only)
    credit TEXT NOT NULL DEFAULT '',
    created_at TEXT
);

-- Lore stories: a shared archive of authored stories about the companions'
-- pasts, recalled on demand via the recall_stories tool. characters is a
-- JSON array of plain character NAMES on purpose (not agent FKs): an
-- imported story may name companions this install doesn't have, and the
-- tag simply stays in the array. A companion's archive = every entry whose
-- characters array contains their name.
CREATE TABLE IF NOT EXISTS lore_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',  -- one line: who, plot, roughly when
    characters TEXT NOT NULL DEFAULT '[]',
    tags TEXT NOT NULL DEFAULT '[]',       -- JSON array, lowercase topic tags
    story TEXT NOT NULL,
    sequence INTEGER NOT NULL DEFAULT 10
);

CREATE TABLE IF NOT EXISTS imagine_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    -- background | image | edit | video | background_video | selfie |
    -- upload | screenshot | screen_clip ('upload' = any user-shared file —
    -- image, video or document — ingested at upload time from either
    -- mode's paperclip or drag-and-drop; 'screenshot'/'screen_clip' come
    -- from the take_screenshot / record_screen_clip tools over the user's
    -- armed share — screen or camera, same kinds, only the name differs;
    -- 'code_output' = a file a setup brain's code sandbox made, attached
    -- to its reply — session_service._save_brain_files)
    kind TEXT NOT NULL,
    prompt TEXT NOT NULL,
    image_path TEXT NOT NULL,                -- web path under /files
    mimetype TEXT,
    xai_model TEXT,
    created_at TEXT,
    -- Last known /v1/files id for this file, cached from upload so tools
    -- can reuse it without re-uploading; may be expired — ensure_xai_file
    -- checks and refreshes from the local bytes.
    xai_file_id TEXT,
    xai_file_expires_at TEXT,
    -- Whose upload it is (xai_oauth.account): files belong to an xAI team,
    -- and the Grok subscription's team is not the API key's. NULL = the key.
    xai_file_account TEXT
);
CREATE INDEX IF NOT EXISTS idx_imagine_agent ON imagine_images (agent_id, kind, created_at DESC);

-- Homework companions set the user (homework.py). `spec` is what the piece
-- asks for, answers included, and never goes to the page as it is; `progress`
-- is how far the user has got; `result` is how it went, once done.
CREATE TABLE IF NOT EXISTS homework (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    -- The conversation it was set in.
    session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    type TEXT NOT NULL,                      -- homework.TYPES
    title TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'normal',
    state TEXT NOT NULL DEFAULT 'open',      -- open | done | skipped | cancelled
    spec TEXT NOT NULL DEFAULT '{}',
    progress TEXT NOT NULL DEFAULT '{}',
    result TEXT,
    -- The companion's note to itself, handed back when the piece is done.
    completion_note TEXT NOT NULL DEFAULT '',
    -- Sealed until the piece is done: a picture made when it was set, a letter.
    reward_image_id INTEGER REFERENCES imagine_images(id) ON DELETE SET NULL,
    reward_letter TEXT NOT NULL DEFAULT '',
    -- The companion's marking of a finished piece.
    grade TEXT NOT NULL DEFAULT '',
    grade_comment TEXT NOT NULL DEFAULT '',
    due_at TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    completed_at TEXT,
    -- Telling the companion it is done: NULL (nothing to tell) | pending |
    -- told. reply_* is their answer when it came as a chat message.
    notice TEXT,
    reply_text TEXT,
    reply_session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    reply_from_id INTEGER,
    reply_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_homework_agent ON homework (agent_id, state, id DESC);

-- Heart Rush with a companion, over all the pieces they set (homework.py
-- _rush): the best score and level.
CREATE TABLE IF NOT EXISTS homework_rush (
    agent_id INTEGER PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,
    score INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 0
);

-- Voice connections and setups (server/pipeline/setups.py). A connection
-- is where engines live — a kind (an engine id: 'openai', 'fish', or an
-- extension's) plus its URL / API key as JSON. A setup names an engine
-- connection per stage (speech to text, brain, voice) with that engine's
-- settings, plus turn taking, as JSON: {"stt": {"connection": 3, "model":
-- ...}, "llm": {...}, "tts": {...}, "turn": {...}}. The built-in xAI
-- connection and the Grok Realtime setup have no rows.
CREATE TABLE IF NOT EXISTS voice_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    settings TEXT NOT NULL DEFAULT '{}',
    sequence INTEGER NOT NULL DEFAULT 10
);
CREATE TABLE IF NOT EXISTS voice_setups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    stages TEXT NOT NULL DEFAULT '{}',
    sequence INTEGER NOT NULL DEFAULT 10
);
-- Library files (imagine_images) uploaded to a setup brain's Files API
-- (OpenAI, Claude), so a chat attachment is uploaded once, not resent
-- inline each request. `account` tells the provider accounts apart (a hash
-- of the engine, server URL and key - session_service.brain_file_id). The
-- provider deletes a file at expires_at; the row is reused until then.
-- No foreign key: a row outliving its library entry just goes unused.
CREATE TABLE IF NOT EXISTS brain_files (
    imagine_image_id INTEGER NOT NULL,
    account TEXT NOT NULL,
    file_id TEXT NOT NULL,
    expires_at TEXT,
    PRIMARY KEY (imagine_image_id, account)
);

-- Heartbeats: per-companion scheduled prompts, run by the in-process
-- scheduler thread (server/heartbeat.py) — the standalone stand-in for the
-- Odoo module's ir.cron heartbeats. A missed schedule (server was off) is
-- NEVER auto-run: it flips past_due and waits for the user to Execute or
-- Defer it from the Companions view.
CREATE TABLE IF NOT EXISTS heartbeats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 0,       -- created inactive, like Odoo's
    prompt TEXT NOT NULL DEFAULT '',
    interval_number INTEGER NOT NULL DEFAULT 30,
    interval_unit TEXT NOT NULL DEFAULT 'minutes',  -- minutes | hours | days
    -- 'silent' runs a headless text turn server-side; 'call' waits for an
    -- open client to claim it and start a voice call where the companion
    -- executes the prompt and speaks first.
    mode TEXT NOT NULL DEFAULT 'silent',     -- silent | call
    -- Where each run lands:
    --   isolated   - fresh throwaway session per tick, ended afterwards
    --   persistent - one ongoing heartbeat workspace, auto-created on the
    --                first run and remembered in session_id
    --   latest     - the companion's most recent real conversation, resolved
    --                fresh EVERY tick with the same query "Resume last" uses,
    --                so heartbeat turns land in the thread the user actually
    --                comes back to
    --   fixed      - the specific session in session_id, chosen by the user
    session_strategy TEXT NOT NULL DEFAULT 'isolated',
    -- Legacy (pre-session_strategy dev builds); superseded, kept unused.
    persist_session INTEGER NOT NULL DEFAULT 0,
    session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    next_run_at TEXT,                        -- naive-UTC ISO, like utcnow()
    last_run_at TEXT,                        -- when the last run STARTED
    last_finished_at TEXT,                   -- when its bookkeeping landed (rows complete)
    past_due INTEGER NOT NULL DEFAULT 0,     -- pending user decision; scheduler skips
    last_error TEXT,                         -- last failed tick, cleared on success
    last_note TEXT,                          -- last silent tick's non-failure note (search cut), else NULL
    -- Companion texting during this heartbeat's own tick (off by default —
    -- e.g. a diary heartbeat leaves this off). When on, the tick may use
    -- text_companion up to companion_texting_max_turns times; see
    -- heartbeat.build_context_block / run_heartbeat.
    allow_companion_texting INTEGER NOT NULL DEFAULT 0,
    companion_texting_max_turns INTEGER NOT NULL DEFAULT 5,
    -- Offer this heartbeat the companion's ordinary tools (memory, imagine,
    -- delegate, Minecraft…). OFF by default: a background tick writes a
    -- diary entry or texts another companion, and an idle tool belt is
    -- where a model with nothing left to do goes looking for something to
    -- do — placeholder remember/forget spam until the turn's call budget
    -- runs out. Companion texting is unaffected (it has its own toggle
    -- above), and a tick that genuinely needs tools can opt back in.
    tools_enabled INTEGER NOT NULL DEFAULT 0,
    -- Display only: fold the rows a silent tick writes (diary entry, a
    -- texting exchange) into one collapsed accordion in the transcript
    -- views, headed by the heartbeat's name. Keeps a "latest" conversation
    -- from bloating and lets the user choose not to read the companion's
    -- diary. Read at view time via messages.heartbeat_id, so toggling it
    -- restyles past ticks too. Call-mode ticks are live conversations and
    -- are never folded.
    collapse_in_transcript INTEGER NOT NULL DEFAULT 1,
    -- What makes the row due. 'schedule': next_run_at, every interval (the
    -- original model). 'quiet': the user has not sent a real message for one
    -- interval, evaluated against the latest conversation, and it fires once
    -- per silence (never again until the user speaks) so a long absence
    -- gets one check-in, not one per interval. Silent mode only; next_run_at
    -- and past-due do not apply. See heartbeat.quiet_due.
    trigger_mode TEXT NOT NULL DEFAULT 'schedule',
    -- Raise a desktop notification when a silent tick of this row writes
    -- something (needs the global config.heartbeat_notifications too).
    -- Off by default: a diary every four hours would just train the user
    -- to switch the whole feature off.
    notify INTEGER NOT NULL DEFAULT 0,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_heartbeats_due ON heartbeats (active, past_due, next_run_at);

-- Manga Diary (History → Manga): a comic page drawn from an episode (or a
-- conversation's latest stretch). The script is the model's panel plan
-- (server/manga.py); the image is the page the browser composed from its
-- photoshoot of the live avatar. Keeping the script lets the page be
-- re-shot later (another outfit, another scene).
CREATE TABLE IF NOT EXISTS manga_pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    episode_id INTEGER REFERENCES memories(id) ON DELETE SET NULL,
    -- Pages storyboarded together (and any continued after them) share a
    -- chapter: the id of its first page. page_no orders them.
    chapter_id INTEGER,
    page_no INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    layout TEXT NOT NULL DEFAULT 'page',     -- page | yonkoma
    script_json TEXT NOT NULL DEFAULT '{}',
    image_path TEXT,                         -- web path under /files
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_manga_pages_agent ON manga_pages (agent_id, id);

-- Simulated stream chats (chat_sim.py; Settings → Live chat): a stream's
-- chat written by companions playing its viewers, for trying a stream out
-- in private. A companion reads one through a 'sim_chat' idle event that
-- names it. `about` tells the viewers what the stream is;
-- messages_per_minute is the chat's average pace; viewers is a JSON list
-- of {agent_id, weight} - who writes, and how much of the chat is theirs
-- (relative, like idle-event weights). brain: '' = each viewer writes on
-- the brain their own text chat uses, else a voice setup's id - every
-- viewer writes on that setup's text chat brain (a quick model keeps the
-- chat in step with the stream).
CREATE TABLE IF NOT EXISTS chat_sims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL DEFAULT '',
    about TEXT NOT NULL DEFAULT '',
    messages_per_minute REAL NOT NULL DEFAULT 6,
    viewers TEXT NOT NULL DEFAULT '[]',
    brain TEXT NOT NULL DEFAULT '',
    created_at TEXT
);
""".replace('{HOMEWORK_STYLE}', HOMEWORK_STYLE)


def connect():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    FILES_DIR.mkdir(parents=True, exist_ok=True)
    # check_same_thread=False: FastAPI runs a sync dependency's setup, the
    # endpoint body, and the dependency's cleanup on (potentially) different
    # threadpool threads. Access is still strictly sequential within one
    # request — never concurrent — so disabling the guard is safe here.
    # timeout=30: how long a writer waits on a locked database before raising
    # "database is locked". The default 5s has been hit in the wild when one
    # request held the write lock across a slow operation while another wrote.
    con = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA foreign_keys=ON")
    languages.install(con)
    return con


# Idempotent ALTERs for databases created before a column existed. SQLite has
# no IF NOT EXISTS for columns, so each is try/except'd on the duplicate error.
MIGRATIONS = (
    "ALTER TABLE avatars ADD COLUMN pack_key TEXT",
    # Memory extraction (facts + episode rollups). Added columns default to the
    # pre-feature behaviour: existing rows become plain 'fact' memories.
    "ALTER TABLE memories ADD COLUMN memory_type TEXT NOT NULL DEFAULT 'fact'",
    "ALTER TABLE memories ADD COLUMN keywords TEXT",
    "ALTER TABLE memories ADD COLUMN transcript TEXT",
    "ALTER TABLE memories ADD COLUMN session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL",
    "ALTER TABLE config ADD COLUMN enable_memory_extraction INTEGER NOT NULL DEFAULT 1",
    # Multi-agent group calls + turn director.
    "ALTER TABLE config ADD COLUMN director_model TEXT NOT NULL DEFAULT 'grok-4.20-non-reasoning'",
    "ALTER TABLE agents ADD COLUMN enable_call_agents_tool INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE agents ADD COLUMN when_to_call_description TEXT",
    "ALTER TABLE sessions ADD COLUMN call_parent_session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL",
    "ALTER TABLE messages ADD COLUMN speaker TEXT",
    # Combo (two-character) gestures.
    "ALTER TABLE avatar_gestures ADD COLUMN gesture_type TEXT NOT NULL DEFAULT 'solo'",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_avatar TEXT",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_vrm_path TEXT",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_vrma_path TEXT",
    "ALTER TABLE avatar_gestures ADD COLUMN base_offset_x REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN base_offset_y REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN base_offset_z REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN base_yaw REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN base_pitch REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN base_roll REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_offset_x REAL NOT NULL DEFAULT 0.6",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_offset_y REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_offset_z REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_yaw REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_pitch REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_roll REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_gestures ADD COLUMN partner_scale REAL NOT NULL DEFAULT 1.0",
    # Unified voice/text conversations — cross-mode resume + chain-preserving
    # catch-up injection on the text Responses chain.
    "ALTER TABLE sessions ADD COLUMN chain_tail_sequence INTEGER NOT NULL DEFAULT 0",
    # Grok Imagine video (animated backgrounds + create_video).
    "ALTER TABLE config ADD COLUMN xai_videos_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/videos/generations'",
    "ALTER TABLE config ADD COLUMN imagine_video_model TEXT NOT NULL DEFAULT 'grok-imagine-video-1.5'",
    # Text-mode image uploads ingested into the Imagine library at upload
    # time — the attachment row keeps a link to its library copy so the
    # refs resurface on replay/resume.
    "ALTER TABLE message_attachments ADD COLUMN imagine_image_id INTEGER REFERENCES imagine_images(id) ON DELETE SET NULL",
    # delegate_task background analyst: hidden 'delegated' task sessions
    # linked to the conversation that spawned them, per-agent enable flags,
    # and the configurable multi-agent model/effort.
    "ALTER TABLE sessions ADD COLUMN origin TEXT NOT NULL DEFAULT 'manual'",
    "ALTER TABLE sessions ADD COLUMN delegate_parent_session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL",
    "ALTER TABLE agents ADD COLUMN enable_delegate_tool INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE agents ADD COLUMN enable_multi_agent_delegation INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN multi_agent_model TEXT NOT NULL DEFAULT 'grok-4.20-multi-agent'",
    "ALTER TABLE config ADD COLUMN multi_agent_effort TEXT NOT NULL DEFAULT 'low'",
    # Files library: every upload is ingested with a durable ref; the
    # upload's xAI file id + expiry are cached on the row so tools reuse a
    # still-valid id and re-upload from the local copy only when it lapsed.
    "ALTER TABLE imagine_images ADD COLUMN xai_file_id TEXT",
    "ALTER TABLE imagine_images ADD COLUMN xai_file_expires_at TEXT",
    # Resume rollup: fold old history into one replayed item to dodge xAI's
    # per-item replay charge. Off by default — it trades context fidelity for
    # cost, and existing conversations should not change behaviour on upgrade.
    "ALTER TABLE config ADD COLUMN replay_rollup_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN replay_rollup_keep_recent INTEGER NOT NULL DEFAULT 20",
    # Idle-call auto-hangup + configurable keyboard shortcuts.
    "ALTER TABLE config ADD COLUMN call_inactivity_minutes INTEGER NOT NULL DEFAULT 5",
    "ALTER TABLE config ADD COLUMN hotkeys_json TEXT",
    "ALTER TABLE config ADD COLUMN hotkeys_global_enabled INTEGER NOT NULL DEFAULT 1",
    # Agent-initiated hangup + voice-activated call start (wake phrases).
    "ALTER TABLE agents ADD COLUMN enable_end_call_tool INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE agents ADD COLUMN wake_phrase TEXT",
    "ALTER TABLE agents ADD COLUMN wake_action TEXT NOT NULL DEFAULT 'resume_last'",
    "ALTER TABLE config ADD COLUMN wake_word_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN wake_word_language TEXT NOT NULL DEFAULT 'en'",
    # Backfill default wake phrases on the preset companions of existing
    # installs. Effectively one-shot despite running every boot: the UI
    # stores a cleared phrase as '' (not NULL), so IS NULL only matches
    # rows the user has never touched.
    "UPDATE agents SET wake_phrase = 'hey ' || lower(name) "
    "WHERE wake_phrase IS NULL AND name IN ('Eve', 'Ara', 'Rex', 'Sal', 'Leo')",
    # local_task: headless Grok Build CLI runs on the user's machine.
    # Opt-in per agent; configurable working directory (empty = default).
    "ALTER TABLE agents ADD COLUMN enable_local_tasks INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN local_task_workdir TEXT NOT NULL DEFAULT ''",
    # Idle fidgets (motion library clips while the companion stands quietly)
    # + the built-in gesture whitelist — per avatar, pack manifest keys of
    # the same names. A no-op until a library exists under
    # data/assets/motion.
    "ALTER TABLE avatars ADD COLUMN fidgets INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE avatars ADD COLUMN fidget_interval REAL NOT NULL DEFAULT 10",
    "ALTER TABLE avatars ADD COLUMN restrict_base_gestures INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE avatars ADD COLUMN base_gestures TEXT",
    "ALTER TABLE avatars ADD COLUMN speech_gestures INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN speech_gestures INTEGER NOT NULL DEFAULT 0",
    # ...and then to global config, along with the fidget settings. One clip
    # library serves every body, and both are switches you flip by mood
    # rather than traits of a character — so they live in Settings and in
    # the mascot window, not buried per companion and per avatar. The
    # agents/avatars columns above are unused legacy: SQLite cannot drop a
    # column, and nothing reads them any more.
    "ALTER TABLE config ADD COLUMN speech_gestures INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN idle_fidgets INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN fidget_interval REAL NOT NULL DEFAULT 60",
    # Per-avatar emotion decay (settle back toward neutral after the beat).
    # On by default — replaces the old hardcoded Eve/Leo/Ara-only softening.
    "ALTER TABLE avatars ADD COLUMN emotion_decay INTEGER NOT NULL DEFAULT 1",
    # Minecraft bot sidecar: per-agent opt-in + brain model + master player.
    "ALTER TABLE agents ADD COLUMN enable_minecraft INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN minecraft_brain_model TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN minecraft_master TEXT NOT NULL DEFAULT ''",
    # Minecraft bot: stronger planning model for hard directives (building,
    # long crafting chains) — the brain also escalates to it on retries.
    "ALTER TABLE config ADD COLUMN minecraft_brain_model_hard TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN minecraft_brain_connection TEXT NOT NULL DEFAULT 'xai'",
    # Affection meter (opt-in per companion): persistent score + per-level
    # behaviour rules injected into the session prompt, with a per-companion
    # scale (max score / level count / max delta per tool call).
    "ALTER TABLE agents ADD COLUMN enable_affection_tool INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN affection_score INTEGER NOT NULL DEFAULT 150",
    "ALTER TABLE agents ADD COLUMN affection_rules TEXT",
    "ALTER TABLE agents ADD COLUMN affection_max_score INTEGER NOT NULL DEFAULT 1000",
    "ALTER TABLE agents ADD COLUMN affection_level_count INTEGER NOT NULL DEFAULT 10",
    "ALTER TABLE agents ADD COLUMN affection_max_delta INTEGER NOT NULL DEFAULT 5",
    # Capture tools split out of the Grok Imagine flag (they capture, they
    # don't generate). Default on: every companion had them whenever Imagine
    # was on, which was the shipped default.
    "ALTER TABLE agents ADD COLUMN enable_capture_tools INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE config ADD COLUMN delegate_fast_model TEXT NOT NULL DEFAULT 'grok-4.20-non-reasoning'",
    # Severity tier: much wider clamp for rare relationship-defining events.
    "ALTER TABLE agents ADD COLUMN affection_max_delta_major INTEGER NOT NULL DEFAULT 200",
    # Sub-setting: play the heart effect on score changes (meter works
    # invisibly with this off).
    "ALTER TABLE agents ADD COLUMN affection_animations INTEGER NOT NULL DEFAULT 1",
    # Sub-setting: minimum |delta| that plays the heart effect.
    "ALTER TABLE agents ADD COLUMN affection_animation_min_delta INTEGER NOT NULL DEFAULT 5",
    # One-time affection offer before the first call/chat (see the column
    # comment). Companions that already have a conversation are skipped,
    # so existing installs only see it for new or imported companions.
    "ALTER TABLE agents ADD COLUMN affection_offered INTEGER NOT NULL DEFAULT 0",
    # Start bump 100 -> 150 (mid-Guarded). One-shot in practice: only rows
    # whose meter was never enabled still sit at the old untouched default.
    "UPDATE agents SET affection_score = 150 "
    "WHERE affection_score = 100 AND enable_affection_tool = 0",
    # Per-companion LLM backend — groundwork for a future OpenAI provider.
    "ALTER TABLE agents ADD COLUMN provider TEXT NOT NULL DEFAULT 'grok'",
    # Per-companion style guides for the centrally-injected expression ambles.
    "ALTER TABLE agents ADD COLUMN expression_style TEXT",
    "ALTER TABLE agents ADD COLUMN speech_tag_style TEXT",
    # Lore stories tool toggle + the description/tags columns (for DBs that
    # created the table before those columns existed).
    "ALTER TABLE agents ADD COLUMN enable_lore_tool INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE lore_entries ADD COLUMN description TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE lore_entries ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'",
    # Heartbeat session strategy replaces the persist_session flag (dev-era
    # builds only). Backfill: a USER-PICKED session (origin manual) was
    # 'fixed'; the persist flag or an auto-created workspace (origin
    # heartbeat) was 'persistent'. Runs as a no-op on fresh DBs (no rows).
    "ALTER TABLE heartbeats ADD COLUMN session_strategy TEXT NOT NULL DEFAULT 'isolated'",
    "UPDATE heartbeats SET session_strategy = CASE"
    " WHEN session_id IN (SELECT id FROM sessions WHERE origin = 'manual')"
    " THEN 'fixed' ELSE 'persistent' END"
    " WHERE session_strategy = 'isolated'"
    " AND (session_id IS NOT NULL OR persist_session != 0)",
    # Time-aware resume note. Default flipped to on (2026-09-09) for new
    # databases and companions only: SQLite freezes a column's default at
    # creation, and existing companions deliberately keep their setting.
    "ALTER TABLE agents ADD COLUMN time_aware_resume INTEGER NOT NULL DEFAULT 1",
    # Cross-mode token accounting (see session_service._cross_mode_token_vals).
    "ALTER TABLE sessions ADD COLUMN tokens_at_mode_switch INTEGER NOT NULL DEFAULT 0",
    # Companion speaks first on voice calls (opt-in per companion).
    "ALTER TABLE agents ADD COLUMN speaks_first INTEGER NOT NULL DEFAULT 0",
    # Hash of the system prompt the live text Responses chain was opened
    # with — lets the chat show "prompt changed, refresh?" (see
    # session_service.text_prompt_stale).
    "ALTER TABLE sessions ADD COLUMN chain_instructions_hash TEXT",
    # Companion texting (text_companion): async cross-session messaging
    # between companions, landing in the target's own latest conversation.
    "ALTER TABLE agents ADD COLUMN enable_companion_texting INTEGER NOT NULL DEFAULT 1",
    # Recipient-side tool belt when another companion texts you (see the
    # agents schema comment).
    "ALTER TABLE agents ADD COLUMN texting_tools_enabled INTEGER NOT NULL DEFAULT 1",
    # Per-heartbeat companion texting (off by default per row, unlike the
    # agent-level master switch above): lets one heartbeat's own tick use
    # text_companion, bounded to a configurable number of exchanges.
    "ALTER TABLE heartbeats ADD COLUMN allow_companion_texting INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE heartbeats ADD COLUMN companion_texting_max_turns INTEGER NOT NULL DEFAULT 5",
    # Existing heartbeats lose their tool belt too (default 0) — none of the
    # shipped ones need it, and an idle belt is what the placeholder
    # remember/forget loop fed on. Opt back in per heartbeat.
    "ALTER TABLE heartbeats ADD COLUMN tools_enabled INTEGER NOT NULL DEFAULT 0",
    # Authored default spawn placement for a GLB scene background (walk
    # mode's "reset to default position" and the fallback before any
    # scene_placements row exists for an agent).
    "ALTER TABLE avatar_backgrounds ADD COLUMN default_pos_x REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_backgrounds ADD COLUMN default_pos_z REAL NOT NULL DEFAULT 0",
    "ALTER TABLE avatar_backgrounds ADD COLUMN default_yaw REAL NOT NULL DEFAULT 0",
    # Per-background default lighting preset (see the schema comment).
    "ALTER TABLE avatar_backgrounds ADD COLUMN lighting TEXT",
    "ALTER TABLE avatar_backgrounds ADD COLUMN effects TEXT",
    "ALTER TABLE avatar_backgrounds ADD COLUMN ambience TEXT",
    # create_image/create_video featuring ANOTHER companion by name — a
    # separate opt-in from enable_companion_texting (see the agents schema
    # comment above).
    "ALTER TABLE agents ADD COLUMN enable_cross_companion_imagine INTEGER NOT NULL DEFAULT 1",
    # The user's own uploaded likeness (Settings tab) — create_image/
    # create_video's include_user.
    "ALTER TABLE config ADD COLUMN user_photo_path TEXT",
    # Appearance lives on the avatar, not in the companion's system prompt:
    # what the character looks like (physical_description) and what the
    # main VRM wears (main_outfit_name / main_outfit_description — the
    # wardrobe's outfits carry their own). Rendered into the prompt as an
    # Appearance section and read by change_outfit / the imagine outfit
    # pickers. Mirrors the avatar.json manifest keys of the same name.
    "ALTER TABLE avatars ADD COLUMN physical_description TEXT",
    "ALTER TABLE avatars ADD COLUMN main_outfit_name TEXT",
    "ALTER TABLE avatars ADD COLUMN main_outfit_description TEXT",
    # What the companion is wearing right now — an avatar_outfits NAME, or
    # NULL for the main outfit. By name, not id: the pack scanner replaces
    # every outfit row on boot, so ids don't survive a restart and names
    # are the stable handle (the API still speaks ids, resolved per boot —
    # store.current_outfit). Server-side so it survives reloads, app
    # restarts and companion switches, and so text-mode pictures of the
    # companion use the outfit they actually have on. Runtime state, not a
    # setting: deliberately NOT in routes/misc._AGENT_FIELDS (never
    # exported with a companion package).
    "ALTER TABLE agents ADD COLUMN current_outfit_name TEXT",
    # Fold a silent tick's rows into one collapsed accordion in the
    # transcript (see the heartbeats schema comment). On by default for
    # existing heartbeats too; rows written before this column existed have
    # no heartbeat_id and keep rendering as plain messages.
    "ALTER TABLE heartbeats ADD COLUMN collapse_in_transcript INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE messages ADD COLUMN heartbeat_id INTEGER REFERENCES heartbeats(id) ON DELETE SET NULL",
    # Quiet-period trigger + per-row desktop notification (see the heartbeats
    # schema comment) and the global notification switch (desktop app only).
    "ALTER TABLE heartbeats ADD COLUMN trigger_mode TEXT NOT NULL DEFAULT 'schedule'",
    "ALTER TABLE heartbeats ADD COLUMN notify INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN heartbeat_notifications INTEGER NOT NULL DEFAULT 0",
    # Incoming companion texts fold in the transcript (see the
    # messages.text_from_agent_id comment).
    "ALTER TABLE messages ADD COLUMN text_from_agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL",
    # Completion stamp for the recent-runs poll: last_run_at is the START
    # of a run, and a poll during a slow (picture-making) run would move
    # its cursor past that start and never see the finished rows.
    "ALTER TABLE heartbeats ADD COLUMN last_finished_at TEXT",
    # Local generation: per-tool engine switch + the user's ComfyUI server
    # and exported workflows (see local_gen.py).
    "ALTER TABLE config ADD COLUMN imagine_image_backend TEXT NOT NULL DEFAULT 'xai'",
    "ALTER TABLE config ADD COLUMN imagine_video_backend TEXT NOT NULL DEFAULT 'xai'",
    "ALTER TABLE config ADD COLUMN imagine_background_backend TEXT NOT NULL DEFAULT 'xai'",
    "ALTER TABLE config ADD COLUMN local_gen_url TEXT NOT NULL DEFAULT 'http://127.0.0.1:8188'",
    "ALTER TABLE config ADD COLUMN local_gen_auth_header TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN local_gen_image_workflow TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN local_gen_image_edit_workflow TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN local_gen_video_workflow TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN local_gen_video_i2v_workflow TEXT NOT NULL DEFAULT ''",
    # Per-companion speaking pace (xAI audio.output.speed) — see the agents
    # schema comment.
    "ALTER TABLE agents ADD COLUMN voice_speed REAL NOT NULL DEFAULT 1.0",
    # Per-companion transcription key terms — see the agents schema comment.
    "ALTER TABLE agents ADD COLUMN transcription_keyterms TEXT NOT NULL DEFAULT ''",
    # Idle events on voice calls — see the agents schema comment.
    "ALTER TABLE agents ADD COLUMN idle_events_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN idle_events_min_seconds INTEGER NOT NULL DEFAULT 10",
    "ALTER TABLE agents ADD COLUMN idle_events_max_seconds INTEGER NOT NULL DEFAULT 10",
    "ALTER TABLE agents ADD COLUMN idle_events_max_unanswered INTEGER NOT NULL DEFAULT 6",
    "ALTER TABLE agents ADD COLUMN idle_events TEXT NOT NULL DEFAULT '[]'",
    # Conversation coach on voice calls — see the agents schema comment.
    "ALTER TABLE agents ADD COLUMN coach_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN coach_setup TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE agents ADD COLUMN coach_rules TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE agents ADD COLUMN coach_moments TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE agents ADD COLUMN coach_tools TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE agents ADD COLUMN coach_gap INTEGER NOT NULL DEFAULT 0",
    # Live-stream chat for idle events — see the config schema comment.
    "ALTER TABLE config ADD COLUMN live_chat_twitch_channel TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN live_chat_youtube_video TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN live_chat_youtube_api_key TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN live_chat_ignored_users TEXT NOT NULL DEFAULT 'Nightbot, StreamElements, Streamlabs, Moobot, Fossabot'",
    "ALTER TABLE config ADD COLUMN live_chat_blocked_words TEXT NOT NULL DEFAULT ''",
    # generate_gesture via the user's Text-To-VRMA app (see text_to_vrma.py).
    "ALTER TABLE agents ADD COLUMN enable_gesture_gen INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN gesture_gen_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN gesture_gen_url TEXT NOT NULL DEFAULT 'http://127.0.0.1:8787'",
    "ALTER TABLE config ADD COLUMN gesture_gen_token TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN gesture_gen_engine TEXT NOT NULL DEFAULT 'ardy'",
    "ALTER TABLE config ADD COLUMN gesture_gen_planner TEXT NOT NULL DEFAULT 'none'",
    "ALTER TABLE config ADD COLUMN gesture_gen_speed TEXT NOT NULL DEFAULT 'fast'",
    "ALTER TABLE config ADD COLUMN gesture_gen_model TEXT NOT NULL DEFAULT ''",
    # Face view pulls out for gestures (see the config schema comment).
    "ALTER TABLE config ADD COLUMN gesture_zoom_out INTEGER NOT NULL DEFAULT 1",
    # move_around: the companion walking about on its own (browser_tools.py).
    "ALTER TABLE agents ADD COLUMN enable_move_tool INTEGER NOT NULL DEFAULT 0",
    # Audio studio: create_voicemail + the History → Recordings playground.
    "ALTER TABLE agents ADD COLUMN enable_voicemail INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE config ADD COLUMN xai_tts_url TEXT NOT NULL DEFAULT 'https://api.x.ai/v1/tts'",
    "ALTER TABLE audio_scripts ADD COLUMN category TEXT NOT NULL DEFAULT 'My scripts'",
    "ALTER TABLE config ADD COLUMN recording_rules TEXT",
    "ALTER TABLE audio_recordings ADD COLUMN category TEXT",
    # Face director (see the config schema comment).
    "ALTER TABLE config ADD COLUMN face_director INTEGER NOT NULL DEFAULT 0",
    # Neural body motion (see the config schema comment).
    "ALTER TABLE config ADD COLUMN neural_motion_on INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE config ADD COLUMN neural_motion_model TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN neural_motion_style INTEGER NOT NULL DEFAULT -1",
    "ALTER TABLE config ADD COLUMN neural_motion_parts TEXT NOT NULL DEFAULT 'torso,head,arms,hands,legs,footik'",
    "ALTER TABLE config ADD COLUMN neural_motion_avatar INTEGER NOT NULL DEFAULT 0",
    # The avatar pack's `neural_motion` defaults, JSON {"model", "style"}
    # (style by name); NULL = none.
    "ALTER TABLE avatars ADD COLUMN neural_motion TEXT",
    "ALTER TABLE config ADD COLUMN typesafe_api_key TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN jev_model TEXT NOT NULL DEFAULT 'jev-latest'",
    "ALTER TABLE config ADD COLUMN decision_provider TEXT NOT NULL DEFAULT 'jev'",
    "ALTER TABLE config ADD COLUMN decision_api_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN decision_api_key TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN decision_api_model TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN decision_local_device TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN decision_local_model TEXT NOT NULL DEFAULT 'valen-2b'",
    "ALTER TABLE config ADD COLUMN live_memory_mode TEXT NOT NULL DEFAULT 'off'",
    # Retire diagnostic-only mode without enabling injection for its users.
    "UPDATE config SET live_memory_mode='off' WHERE live_memory_mode='shadow'",
    # grok-voice-2.0 is deprecated: installs still on it move to the alias.
    "UPDATE config SET xai_model='grok-voice-latest' WHERE xai_model='grok-voice-2.0'",
    "ALTER TABLE config ADD COLUMN live_memory_cooldown_seconds INTEGER NOT NULL DEFAULT 60",
    "ALTER TABLE memories ADD COLUMN recall_revision INTEGER NOT NULL DEFAULT 0",
    # Which model picks a speech gesture (see the config schema comment).
    "ALTER TABLE config ADD COLUMN summary_max_words INTEGER NOT NULL DEFAULT 3000",
    "ALTER TABLE config ADD COLUMN summary_consolidate_words INTEGER NOT NULL DEFAULT 9000",
    # Per-look face tuning (JSON {channel: strength}) from the pack
    # manifest's `face_tuning` — the main look's on avatars, each outfit's
    # on its row. NULL = the face director's own numbers.
    "ALTER TABLE avatars ADD COLUMN face_tuning TEXT",
    "ALTER TABLE avatar_outfits ADD COLUMN face_tuning TEXT",
    # Enforced search caps replacing max_turns (see the config schema comment).
    "ALTER TABLE config ADD COLUMN text_max_searches INTEGER NOT NULL DEFAULT 6",
    "ALTER TABLE config ADD COLUMN delegate_max_searches INTEGER NOT NULL DEFAULT 10",
    # xAI's own agent-loop cap, apart from the search caps (see the config
    # schema comment). A new name: text_max_turns is dropped below.
    "ALTER TABLE config ADD COLUMN xai_max_turns INTEGER NOT NULL DEFAULT 20",
    # A heartbeat run whose search loop was cut says so in the panel.
    "ALTER TABLE heartbeats ADD COLUMN last_note TEXT",
    # The unenforced max_turns settings they replace, and a short-lived
    # output-token ceiling the search cap made redundant (no-op once gone).
    "ALTER TABLE config DROP COLUMN text_max_turns",
    "ALTER TABLE config DROP COLUMN delegate_max_turns",
    "ALTER TABLE config DROP COLUMN text_max_output_tokens",
    # Karaoke stage: perform_song in voice calls (song_tools.py).
    "ALTER TABLE agents ADD COLUMN enable_songs INTEGER NOT NULL DEFAULT 0",
    # Voice Lab singing profiles + covers (voicelab.py, songs.py).
    "ALTER TABLE agents ADD COLUMN singing_profile_id INTEGER",
    "ALTER TABLE songs ADD COLUMN guide_file TEXT",
    "ALTER TABLE songs ADD COLUMN guide_median_hz REAL",
    "ALTER TABLE songs ADD COLUMN source_url TEXT",
    "ALTER TABLE songs ADD COLUMN lyrics_source TEXT",
    "ALTER TABLE agents ADD COLUMN extension_tools TEXT NOT NULL DEFAULT '{}'",
    "ALTER TABLE manga_pages ADD COLUMN episode_id INTEGER REFERENCES memories(id) ON DELETE SET NULL",
    "ALTER TABLE config ADD COLUMN user_avatar_id INTEGER",
    "ALTER TABLE config ADD COLUMN user_avatar_outfit TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE manga_pages ADD COLUMN chapter_id INTEGER",
    "ALTER TABLE manga_pages ADD COLUMN page_no INTEGER NOT NULL DEFAULT 1",
    # Voice setups (see the voice_setups table and the agents / config
    # schema comments).
    "ALTER TABLE config ADD COLUMN default_voice_setup TEXT NOT NULL DEFAULT 'realtime'",
    "ALTER TABLE agents ADD COLUMN voice_setup TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE agents ADD COLUMN pipeline_voice TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE agents ADD COLUMN text_brain TEXT NOT NULL DEFAULT 'app'",
    "ALTER TABLE sessions ADD COLUMN context_tokens INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE sessions ADD COLUMN context_floor INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN speech_tag_guides TEXT NOT NULL DEFAULT ''",
    # Games over the Neuro API (games.py).
    "ALTER TABLE agents ADD COLUMN enable_games INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN games_neuro_port INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN games_default_agent_id INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN games_offcall_mode TEXT NOT NULL DEFAULT 'wait'",
    # Sign in with Grok (xai_oauth.py).
    "ALTER TABLE config ADD COLUMN xai_oauth_access_token TEXT",
    "ALTER TABLE config ADD COLUMN xai_oauth_refresh_token TEXT",
    "ALTER TABLE config ADD COLUMN xai_oauth_refresh_after REAL NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN xai_oauth_account TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN seeded_grok_pipeline INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE imagine_images ADD COLUMN xai_file_account TEXT",
    "ALTER TABLE config ADD COLUMN keep_downloaded_sounds INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE agents ADD COLUMN enable_voicemail_downloads INTEGER NOT NULL DEFAULT 1",
    # Background music in calls (call_music.py).
    "ALTER TABLE avatars ADD COLUMN music_library INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE avatar_backgrounds ADD COLUMN music TEXT",
    "ALTER TABLE agents ADD COLUMN enable_background_music INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE agents ADD COLUMN enable_background_music_downloads INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE config ADD COLUMN music_on_call_start INTEGER NOT NULL DEFAULT 0",
    # Per-look face mapping (JSON) from the pack manifest's `face_map`: the
    # model's own shapes for the face director's channels, and moments
    # (shapes a feeling shows from a level up). NULL = auto-detected.
    "ALTER TABLE avatars ADD COLUMN face_map TEXT",
    "ALTER TABLE avatar_outfits ADD COLUMN face_map TEXT",
    "ALTER TABLE config ADD COLUMN imagine_quality TEXT NOT NULL DEFAULT 'auto'",
    "ALTER TABLE config ADD COLUMN imagine_resolution TEXT NOT NULL DEFAULT '1.5k'",
    "ALTER TABLE config ADD COLUMN tool_animations INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE agents ADD COLUMN enable_point_tool INTEGER NOT NULL DEFAULT 1",
    # Per-look body tuning (JSON {"arm_spread": degrees}) from the pack
    # manifest's `pose_tuning` — the main look's on avatars, each outfit's
    # on its row. NULL = the procedural idle's own measured hang.
    "ALTER TABLE avatars ADD COLUMN pose_tuning TEXT",
    "ALTER TABLE avatar_outfits ADD COLUMN pose_tuning TEXT",
    # Group-call chain cap, was hardcoded at 10 (see the config schema comment).
    "ALTER TABLE config ADD COLUMN group_chain_turns INTEGER NOT NULL DEFAULT 10",
    # create_video edit/extend run on their own model (see the config schema
    # comment): xAI offers neither on the -1.5 line.
    "ALTER TABLE config ADD COLUMN imagine_video_edit_model TEXT NOT NULL DEFAULT 'grok-imagine-video'",
    # Sound effects in calls (sound_effects.py).
    "ALTER TABLE avatars ADD COLUMN sound_effects_library INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE avatars ADD COLUMN sound_effects_off TEXT",
    "ALTER TABLE agents ADD COLUMN enable_sound_effects INTEGER NOT NULL DEFAULT 0",
    # MCP connections the app runs itself (local_mcp.py).
    "ALTER TABLE mcp_connections ADD COLUMN runs_on TEXT NOT NULL DEFAULT 'provider'",
    "ALTER TABLE mcp_connections ADD COLUMN command TEXT",
    "ALTER TABLE mcp_connections ADD COLUMN env TEXT",
    "ALTER TABLE mcp_connections ADD COLUMN args TEXT",
    "ALTER TABLE mcp_connections ADD COLUMN cwd TEXT",
    "ALTER TABLE mcp_connections ADD COLUMN transport TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE mcp_connections ADD COLUMN oauth TEXT",
    # Tool cooldowns — see the agents schema comment.
    "ALTER TABLE agents ADD COLUMN tool_cooldowns TEXT NOT NULL DEFAULT '{}'",
    "ALTER TABLE tool_cooldown_uses ADD COLUMN call_id TEXT",
    # PNG looks: a look whose `vrm` is an image carries its extra PNGtuber
    # frames here, JSON {mouth_open, eyes_closed, mouth_open_eyes_closed}
    # → web path (avatar_packs.py) — the main look's on avatars, each
    # outfit's on avatar_outfits.
    "ALTER TABLE avatars ADD COLUMN frames TEXT",
    "ALTER TABLE avatar_outfits ADD COLUMN frames TEXT",
    # Characters companions create mid-roleplay (look_tools.py): the
    # companion row is marked auto_generated (the Companions list filters
    # on it); enable_create_character offers the tool; character_settings
    # is the creating companion's Characters dialog, JSON {voice_setup,
    # text_brain, voices: [{voice, description}]}, '' = all defaults
    # (look_tools.character_settings).
    "ALTER TABLE agents ADD COLUMN auto_generated INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN enable_create_character INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN character_settings TEXT NOT NULL DEFAULT ''",
    # Offers create_outfit (look_tools.py) — a new 2D outfit drawn on Imagine.
    "ALTER TABLE agents ADD COLUMN enable_create_outfit INTEGER NOT NULL DEFAULT 0",
    # Venice AI as an image/video engine (venice_gen.py) — see the config
    # schema comment.
    "ALTER TABLE config ADD COLUMN venice_api_key TEXT",
    "ALTER TABLE config ADD COLUMN venice_image_model TEXT NOT NULL DEFAULT 'seedream-v5-5'",
    "ALTER TABLE config ADD COLUMN venice_image_edit_model TEXT NOT NULL DEFAULT 'seedream-v5-5-edit'",
    "ALTER TABLE config ADD COLUMN venice_video_model TEXT NOT NULL DEFAULT 'wan-3-0-text-to-video'",
    "ALTER TABLE config ADD COLUMN venice_video_i2v_model TEXT NOT NULL DEFAULT 'wan-3-0-image-to-video'",
    "ALTER TABLE config ADD COLUMN venice_video_ref_model TEXT NOT NULL DEFAULT 'wan-3-0-reference-to-video'",
    "ALTER TABLE config ADD COLUMN venice_video_edit_model TEXT NOT NULL DEFAULT 'wan-3-0-reference-to-video'",
    "ALTER TABLE config ADD COLUMN venice_video_extend_model TEXT NOT NULL DEFAULT 'wan-3-0-reference-to-video'",
    # openclaw_task: tasks handed to the user's OpenClaw Gateway
    # (openclaw_tools.py). Opt-in per companion.
    "ALTER TABLE agents ADD COLUMN enable_openclaw INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN openclaw_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN openclaw_token TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN openclaw_agent TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN openclaw_uses TEXT NOT NULL DEFAULT ''",
    # Google Search results shown with a Gemini reply — see the messages
    # schema comment.
    "ALTER TABLE messages ADD COLUMN grounding_json TEXT",
    "ALTER TABLE sessions ADD COLUMN pending_grounding_json TEXT",
    # A simulated chat's own brain for its viewers (see the chat_sims schema
    # comment).
    "ALTER TABLE chat_sims ADD COLUMN brain TEXT NOT NULL DEFAULT ''",
    # Reply filter — see the agents and messages schema comments.
    "ALTER TABLE agents ADD COLUMN reply_filter_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE agents ADD COLUMN reply_filter_message TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE agents ADD COLUMN reply_filters TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE messages ADD COLUMN filtered_json TEXT",
    # Chat filter — see the config schema comment.
    "ALTER TABLE config ADD COLUMN live_chat_filter_enabled INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE config ADD COLUMN live_chat_filters TEXT NOT NULL DEFAULT '[]'",
    # The whitelist for a rigged 2D look's own motions (pack manifest keys).
    "ALTER TABLE avatars ADD COLUMN restrict_rig_gestures INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE avatars ADD COLUMN rig_gestures TEXT",
    "ALTER TABLE avatars ADD COLUMN rig_gesture_descriptions TEXT",
    "ALTER TABLE avatars ADD COLUMN motion_idle_path TEXT",
    # The on-screen avatar and its face tracking (face_tracking.py).
    "ALTER TABLE config ADD COLUMN onscreen_avatar_id INTEGER",
    "ALTER TABLE config ADD COLUMN onscreen_avatar_outfit TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE config ADD COLUMN face_tracking_host TEXT NOT NULL DEFAULT ''",
    # Homework (homework.py).
    "ALTER TABLE agents ADD COLUMN enable_homework INTEGER NOT NULL DEFAULT 1",
    f"ALTER TABLE agents ADD COLUMN homework_style TEXT NOT NULL DEFAULT '{HOMEWORK_STYLE}'",
    "ALTER TABLE agents ADD COLUMN homework_off TEXT NOT NULL DEFAULT ''",
)


def init_db():
    con = connect()
    try:
        con.executescript(SCHEMA)
        for stmt in MIGRATIONS:
            try:
                con.execute(stmt)
            except sqlite3.OperationalError:
                pass  # column already exists
        # Created here (not in SCHEMA) so it runs AFTER the pack_key migration
        # on pre-existing databases.
        con.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_avatars_pack ON avatars (pack_key)")
        con.execute("INSERT OR IGNORE INTO config (id) VALUES (1)")
        # The single pipeline of the first voice-engine build → a setup.
        from .pipeline.setups import migrate_single_pipeline, seed_grok_pipeline
        migrate_single_pipeline(con)
        seed_grok_pipeline(con)
        from .memory_index import initialize
        initialize(con)
        from . import memory_vectors
        memory_vectors.initialize(con)
        con.commit()
    finally:
        con.close()


def shipped_column_defaults(table, fields):
    """Column defaults for `fields` of `table` as THIS version of the SCHEMA
    declares them, typed (INTEGER → int, quoted TEXT → str, no default →
    None). Read from a throwaway in-memory database, not the user's file:
    SQLite freezes a column's default at the moment the column was created,
    so an existing install's PRAGMA still reports whatever db.py said back
    then."""
    mem = sqlite3.connect(":memory:")
    try:
        mem.executescript(SCHEMA)
        out = {}
        for _cid, name, ctype, _notnull, dflt, _pk in mem.execute(f"PRAGMA table_info({table})"):
            if name not in fields:
                continue
            if dflt is None or dflt.upper() == "NULL":
                out[name] = None
            elif dflt.startswith("'"):
                out[name] = dflt.strip("'")
            elif ctype.upper().startswith("INT"):
                out[name] = int(dflt)
            else:
                out[name] = dflt
        return out
    finally:
        mem.close()


def get_config(con):
    """The config row. Signed in with Grok, its xai_api_key reads as the
    subscription's access token instead (xai_oauth.with_credentials)."""
    row = con.execute("SELECT * FROM config WHERE id = 1").fetchone()
    if row["xai_oauth_refresh_token"]:
        from . import xai_oauth
        return xai_oauth.with_credentials(row)
    return row
