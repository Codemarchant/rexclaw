import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";
import { ToolDispatcher } from "./tool_dispatcher";
import { LiveMemory } from "../lib/live_memory";
import { captionFeed } from "../services/caption_feed";
import { neuralMotion, peerNeuralMotion } from "../services/neural_motion/neural_motion_service";

// Tools xAI runs server-side. They appear as function_call events to the
// client but must NOT receive a function_call_output reply — see
// _handleFunctionCall for the rationale. The two search toggles fan out
// into agentic sub-tools (observed live: x_semantic_search — dispatching
// one locally throws "Unknown tool"); list the whole documented family.
const XAI_SERVER_SIDE_TOOLS = new Set([
    "web_search", "web_search_with_snippets", "browse_page",
    "x_search", "x_semantic_search", "x_keyword_search",
    "x_user_search", "x_thread_fetch",
    "view_image", "view_x_video",
]);

// Tools whose calls/results are visually noisy in the transcript but carry
// no information the user cares about (the avatar visibly performs the
// action). Still dispatched normally — we just skip the transcript entries.
const SILENT_BROWSER_TOOLS = new Set(["play_gesture", "set_emotion", "change_outfit", "move_around",
    "continue_after_beat"]);

// continue_after_beat: turns in a row the companion may take before the user
// speaks or types again (server/browser_tools.py CONTINUE_MAX_IN_A_ROW, which
// the tool description quotes: keep the two in step). A loop guard.
const CONTINUE_MAX_IN_A_ROW = 6;

// Tools the model may call with `end_turn: true` (voice sessions only — the
// server adds the flag to their schemas, session_service._with_end_turn). The
// call still runs and its result still goes back; only the follow-up reply is
// skipped — and only when the reply already spoke (see response.done).
// Without it every gesture, emotion, saved memory or Minecraft directive earns
// a second reply ("there you go!"), and a follow-up that gestures again owes
// another — a chain that can't end on its own.
//
// adjust_affection used to end the turn outright, with no flag. That made the
// behaviour invisible to the model — nothing in the schema said the call would
// end its turn — and since a model cannot speak again after a call inside one
// reply, the suppressed follow-up was its only way to say more. An
// affectionate exchange is where it most wants to, so the score went up and
// the reply stopped on a single line. It takes the flag like the rest now.
const END_TURN_TOOLS = new Set(["set_emotion", "play_gesture", "generate_gesture", "move_around", "perform_song",
    "play_background_music", "play_sound_effect", "remember", "forget", "minecraft_command", "game_action",
    "adjust_affection"]);

/** Whether a call's arguments ask to end the turn on it. Malformed arguments
 *  read as "no" — the default, a follow-up reply. */
function endsTurn(argumentsJson) {
    try {
        return JSON.parse(argumentsJson || "{}")?.end_turn === true;
    } catch (e) {
        return false;
    }
}

// Pre-roll cushion (seconds) applied when (re)starting assistant playback —
// each turn's first chunk, and after any underrun. Absorbs network jitter so a
// late-arriving chunk still lands before its scheduled play time. Same spirit
// as LiveKit's WebRTC AudioSource queue_size_ms=200, kept lighter here since it
// adds to perceived response latency; continuous playback adds NO extra delay
// (chunks chain off the previous chunk's end time).
const PLAYBACK_JITTER_BUFFER_S = 0.12;

// Compaction swap timing (see _maybeRunCompaction). While a finished summary
// waits for a free moment it re-checks on its own timer at the idle-event
// scheduler's cadence (lib/idle_events.js TICK_MS), so no free moment slips
// past between the instant triggers.
const COMPACTION_RECHECK_MS = 500;
// Ceiling on the floor holds (_floorHold). They release on xAI events or
// the audio clock, so a missing response.done or a suspended playback
// context would hold the swap forever. Counted from the last free moment,
// and no single reply comes near it.
const COMPACTION_FLOOR_WAIT_MS = 5 * 60 * 1000;
// A running tool holds the swap — its result would be lost across the
// reconnect — but never longer than the longest limit any tool has: local
// video generation's 60 min (server/local_gen.py _TIMEOUTS). local_task has
// no limit by design, so this ceiling is what keeps a hung one from holding
// the swap forever.
const COMPACTION_TOOL_WAIT_MS = 60 * 60 * 1000;
// How long an assistant line is held back for the user's transcript (see
// _deferOrAppendAssistantFinal). The swap waits out the same hold.
const AWAIT_USER_TRANSCRIPT_MS = 5000;
// After a response.cancel, the longest a new response.create waits for the
// cancelled reply's response.done (see _settleCancel).
const CANCEL_SETTLE_MS = 3000;
// Games, rapid play: the user answering the companion's moves this quickly,
// twice running, is rapid play; while it lasts, the companion's line on its
// own move waits this long and a quicker next move drops it. A design
// choice, not a sourced figure: tune by feel.
export const GAME_RAPID_MS = 5000;
// Ceiling on how long a user row waits for the rest of its sentence (see
// _openUserRow), however long the user keeps talking after the pause.
const USER_ROW_MAX_OPEN_MS = 60000;
// ---- Re-transcribed speech (see _extractNewUserSpeech, restatesFragment) ----

const normWord = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

/** Edit distance between two words is at most `max`. */
function editDistanceAtMost(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    const dp = Array.from({ length: a.length + 1 }, (_, i) => i);
    for (let j = 1; j <= b.length; j++) {
        let prevDiag = dp[0];
        dp[0] = j;
        for (let i = 1; i <= a.length; i++) {
            const tmp = dp[i];
            dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1,
                             prevDiag + (a[i - 1] === b[j - 1] ? 0 : 1));
            prevDiag = tmp;
        }
    }
    return dp[a.length] <= max;
}

/** Word equality that tolerates the re-transcription's spelling drift
 *  ("favourite" ↔ "favorite", "colour" ↔ "color"): edit distance ≤1 (≤2 for
 *  8+ letter words) counts as the same word. */
function wordsMatch(a, b) {
    return a === b ||
        (a.length >= 4 && b.length >= 4 &&
         editDistanceAtMost(a, b, (a.length >= 8 || b.length >= 8) ? 2 : 1));
}

/** Whether a final transcript opens by restating an earlier fragment of the
 *  same sentence. After a pause the transcriber often repeats what it had,
 *  re-heard: "Okay, sure." → "Okay sure, let's go…", "pick her one." →
 *  "pick our one.", "I cannot the weather." → "I checked the weather. It
 *  looks…". Same first word, and more than half the fragment's words in
 *  order within its length plus two. Measured on real consecutive user
 *  rows: every restatement scored 0.67 or more, every new line 0.5 or less
 *  ("I know." → "I forgot about it."). */
function restatesFragment(fragment, full) {
    const frag = fragment.split(/\s+/).map(normWord).filter(Boolean);
    const head = full.split(/\s+/).map(normWord).filter(Boolean).slice(0, frag.length + 2);
    if (!frag.length || !head.length || !wordsMatch(frag[0], head[0])) return false;
    // Longest common subsequence, one row at a time.
    let row = new Array(head.length + 1).fill(0);
    for (const word of frag) {
        const next = [0];
        for (let j = 0; j < head.length; j++) {
            next.push(wordsMatch(word, head[j]) ? row[j] + 1 : Math.max(row[j + 1], next[j]));
        }
        row = next;
    }
    return row[head.length] * 2 > frag.length;
}

/** Where the new speech starts in `full` (a raw word index) when it opens by
 *  re-transcribing `prev`, else 0. xAI transcribes all the speech since the
 *  leg last replied, so with no reply in between every final restates the
 *  previous one — re-heard: a filler dropped or added ("Hm. How was it…" →
 *  "How was it…"), punctuation moved ("now." → "now, mistress."), spelling
 *  drift. Same measure as restatesFragment: more than half of `prev`'s
 *  words in order within its length plus two; the restatement ends at the
 *  first word that completes that match. */
function restatedPrefixEnd(prev, full) {
    const old = prev.split(/\s+/).map(normWord).filter(Boolean);
    const rawWords = full.split(/\s+/).filter(Boolean);
    const words = [];
    const rawIdx = [];
    rawWords.forEach((w, idx) => {
        const n = normWord(w);
        if (n) {
            words.push(n);
            rawIdx.push(idx);
        }
    });
    const head = words.slice(0, old.length + 2);
    if (!old.length || !head.length) return 0;
    // Longest common subsequence of `old` against each prefix of `head`.
    let row = new Array(head.length + 1).fill(0);
    for (const word of old) {
        const next = [0];
        for (let j = 0; j < head.length; j++) {
            next.push(wordsMatch(word, head[j]) ? row[j] + 1 : Math.max(row[j + 1], next[j]));
        }
        row = next;
    }
    const best = row[head.length];
    if (best * 2 <= old.length) return 0;
    const end = row.indexOf(best);
    return end < words.length ? rawIdx[end] : rawWords.length;
}

// ---- PCM helpers (shared with the call manager for mic capture) ----

export function floatToPcm16(float32) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
        const s = Math.max(-1, Math.min(1, float32[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    return out;
}

export function pcm16ToFloat32(int16) {
    const out = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
        out[i] = int16[i] / (int16[i] < 0 ? 0x8000 : 0x7FFF);
    }
    return out;
}

export function arrayBufferToBase64(buffer) {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

export function base64ToArrayBuffer(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
}

/**
 * One live agent leg of a voice call: a single xAI Realtime WebSocket plus
 * everything scoped to it — assistant audio playback, lipsync channel, tool
 * dispatcher, transcript persistence queues, token accounting, compaction.
 *
 * Extracted from the old singleton VoiceService so a call can hold several
 * of these at once (multi-agent calls). The registry service is now the
 * call MANAGER (voice_service.js): it owns the shared microphone pipeline
 * and fans captured frames out to each connection via handleMicFrame(); it
 * also owns turn arbitration between connections. This class deliberately
 * knows nothing about other connections — cross-agent behaviour goes
 * through the small manager hook surface:
 *
 *   manager.prepareAudioForConnection(conn)   — audio graph prep before start
 *   manager.startMic()                        — kick shared mic acquisition
 *   manager.buildAvatarApi(conn)              — renderer routing (base/peer)
 *   manager.getGroupCallParams(conn)          — extra /start params
 *   manager.onAgentResponseStarted(conn)
 *   manager.onAgentFinalTranscript(conn, text)
 *   manager.onUserTranscript(conn, text)
 *   manager.onUserPartial(conn, text)         — streaming hypothesis mid-utterance
 *   manager.onUserSpeechStarted(conn)
 *   manager.onUserSpeechStopped(conn)
 *   manager.onConnectionEnded(conn)
 *
 * Roles:
 *   'primary' — the original call leg. Hears the mic (server VAD turns),
 *      drives the shared reactive state the UI binds to, owns the visible
 *      transcript and the base avatar.
 *   'peer' — an agent added to the call. Never hears the mic; runs with
 *      manual turn detection (turn_detection: null) so it only speaks when
 *      the manager sends response.create. Conversation context arrives as
 *      speaker-labelled text items relayed by the manager.
 *
 * Audio strategy: xAI Realtime sends PCM16. Each connection owns its own
 * playback AudioContext (created at the shared capture rate) so one leg's
 * compaction restart can rebuild its audio graph without disturbing the
 * other legs. Chunks are decoded to Float32 and scheduled gaplessly on the
 * context clock (the xAI cookbook's nextPlayTime model).
 */
export class AgentConnection {
    constructor(env, manager, { connId, role = "primary", state }) {
        this.env = env;
        this.manager = manager;
        this.connId = connId;
        this.role = role;
        this.state = state;
        this.agentName = null;
        // Whether shared mic frames are forwarded into this leg's
        // input_audio_buffer. Peers run "deaf" — they get the conversation
        // as relayed text — which is what prevents double-transcription and
        // double-response of every user utterance.
        this.hearsMic = role === "primary";

        this.ws = null;
        this.playbackContext = null;   // per-connection playback AudioContext
        this.assistantPlaybackNode = null;
        this.lipsyncChannel = null;
        this.avatarApi = null;
        // Assistant playback. Each xAI response.audio.delta is decoded to a
        // Float32Array and scheduled on the AudioContext clock at an explicit
        // start time (the xAI cookbook's nextPlayTime model). Once scheduled,
        // the audio thread plays chunks back-to-back regardless of main-thread
        // jank (3D avatar render, lip-sync, RPC) — eliminating the mid-speech
        // cutouts the older onended-chaining model suffered. _scheduledSources
        // holds every not-yet-finished BufferSource (pruned on `ended`) so
        // barge-in can stop them all; _nextPlayTime is the context time the
        // next chunk should start at.
        this._scheduledSources = [];
        this._nextPlayTime = 0;
        this._speechHoldUntil = 0;   // context time speech may next start at (holdSpeechFor)
        this._turnAudioSec = 0;   // voice scheduled for the current response
        this.toolDispatcher = null;
        this.pendingFunctionCalls = new Map();   // call_id → { name, argsBuffer }
        this.lipsyncUnsub = null;
        this.replayInProgress = false;
        this._sampleRate = 24000;     // synced to the manager's capture rate at start
        this._assistantTranscriptInProgress = "";
        this._pendingAppendQueue = [];
        this._appendFlushTimer = null;
        // Patches deferred from conversation.item.added back-fill — flushed
        // separately from the main append queue. Keyed by call_id so repeat
        // events for the same call collapse into one row.
        this._pendingMetaPatches = new Map();
        this._metaFlushTimer = null;
        // Running session token totals, accumulated from each response.done's
        // usage block. Sent to the server on every /append and /end so the
        // token-based summary threshold can fire mid-session, and so the
        // session record reflects actual usage instead of staying at zero.
        this._runningTokens = { input: 0, output: 0 };
        // Mid-session compaction state — two phases so the user never hears
        // a long stall: (1) background /compact while the WS stays live,
        // (2) a fast WS restart once the rollup is ready and a natural pause
        // window opens. state.compacting only flips true for phase 2.
        this._compactionPending = false;
        this._compactionRollupReady = false;
        this._compactionPromise = null;
        this._compacting = false;
        // Phase-2 wait bookkeeping (_maybeRunCompaction): the queued
        // re-check, the last logged hold reason, and the floor / tool hold
        // clocks (COMPACTION_FLOOR_WAIT_MS, COMPACTION_TOOL_WAIT_MS).
        this._compactionRecheckTimer = null;
        this._compactionHeldBy = null;
        this._compactionFloorHoldSince = null;
        this._compactionFloorOverridden = false;
        this._compactionToolHoldSince = null;
        this.lastAgentId = null;
        this._sessionEnded = false;
        // Parallel-init audio buffer: mic frames produced before _onWsOpen
        // has sent session.update are pushed here and flushed in order once
        // the session is configured, so the user's first words aren't lost
        // if they speak before "Live". Capped at ~5s of audio.
        this._earlyAudioBuffer = [];
        this._wsReady = false;
    }

    /** Lazily build this connection's playback AudioContext at the shared
     *  capture rate (so xAI's output PCM plays back without resampling).
     *  Per-connection contexts are what make per-leg compaction restarts
     *  safe: rebuilding one leg's audio graph can't disturb the others. */
    _ensurePlaybackContext() {
        if (!this.playbackContext || this.playbackContext.state === "closed") {
            const Ctor = window.AudioContext || window.webkitAudioContext;
            const rate = this.manager?.sampleRate || this._sampleRate || 24000;
            try {
                this.playbackContext = new Ctor({ sampleRate: rate });
            } catch (e) {
                // Rate rejected by the device — let the browser pick;
                // createBuffer's explicit rate still resamples correctly.
                this.playbackContext = new Ctor();
            }
        }
        if (this.playbackContext.state === "suspended") {
            this.playbackContext.resume().catch(() => {});
        }
        return this.playbackContext;
    }

    /** Tear this connection's playback graph down to bare metal — stop all
     *  scheduled audio, disconnect the gain node, detach the lipsync channel,
     *  close the playback AudioContext. The full rebuild-per-session policy
     *  is inherited from the singleton era: stale audio state surviving
     *  across sessions was the root of the "speak does nothing after
     *  Connect" class of bug that only a page reload fixed. */
    async _teardownPlayback() {
        this._stopAssistantAudio();
        if (this.assistantPlaybackNode) {
            try { this.assistantPlaybackNode.disconnect(); } catch (e) { /* swallow */ }
            this.assistantPlaybackNode = null;
        }
        if (this.lipsyncUnsub) {
            try { this.lipsyncUnsub(); } catch (e) { /* swallow */ }
            this.lipsyncUnsub = null;
        }
        if (this.lipsyncChannel) {
            try { this.lipsyncChannel.detach(); } catch (e) { /* swallow */ }
        }
        this._panner = null;
        if (this.playbackContext && this.playbackContext.state !== "closed") {
            try { await this.playbackContext.close(); } catch (e) { /* swallow */ }
        }
        this.playbackContext = null;
        this._speechHoldUntil = 0;   // a time on the context just closed
        // Drop any audio queued for the next session — stale frames from a
        // dead WS shouldn't leak into the new one.
        this._earlyAudioBuffer = [];
        this._wsReady = false;
    }

    async start(agentId = null, resumeSessionId = null, isCompactionRestart = false, { speaksFirst = true, contextSwap = false } = {}) {
        if (this.state.status !== "idle" && this.state.status !== "ended" && this.state.status !== "error") {
            // Already running. Surface a notification so the user understands
            // why nothing happened.
            this.env.services.notification?.add?.(
                _t("End the current voice session before starting a new one."),
                { type: "warning" }
            );
            return false;
        }
        // Reset the parallel-init audio buffer + readiness flag on every
        // start so the new WS's _onWsOpen owns a clean buffer-flush cycle.
        this._earlyAudioBuffer = [];
        this._wsReady = false;
        // Always rebuild this leg's playback graph from scratch (see
        // _teardownPlayback for why), and let the manager rebuild the shared
        // mic pipeline when this is the mic-bearing leg. Compaction restarts
        // go through the same full teardown — reusing the capture worklet
        // after a restart put server VAD in a subtly bad state (committed
        // buffers transcribing only the first syllable repeatedly).
        await this._teardownPlayback();
        await this.manager.prepareAudioForConnection(this);
        this._sampleRate = this.manager.sampleRate || 24000;

        this.state.status = "connecting";
        this.state.errorMessage = null;
        // Never clear messages on compaction restart: the local transcript
        // already holds the full conversation history. The post-compaction
        // view is purely an xAI-context concern.
        if (!isCompactionRestart) {
            this.state.messages = [];
            // A call gets one reconnect after a dropped socket (_onWsClose).
            this._dropReconnected = false;
        }
        this._sessionEnded = false;
        this._dispatchedCallIds = new Set();
        this._waitNotedCallIds = new Set();   // running calls a reply was told about
        this._recordedMcpCallIds = new Set();
        this._mcpCallArgs = new Map();
        this._bargedIn = false;
        // Fresh socket, no utterance in progress. A call that ended
        // mid-utterance never got its speech_stopped, and the stale flag
        // would hold idle events and the compaction swap until the user
        // next spoke.
        this._userSpeaking = false;
        this._currentResponseId = null;
        // Belt-and-braces: end()/_fail() may have exited with a response still
        // in flight. Clear it so the fresh session never thinks a turn from
        // the dead session is pending.
        this._responseInFlight = false;
        // Latched true while a turn owes a post-tool-call follow-up
        // response.create — see _maybeCreateToolReply.
        this._pendingToolReply = false;
        this._toolReplyStarting = false;
        // Latched true when a context note that WANTED a spoken reaction
        // arrived while a response was already streaming — see
        // injectContextItem. Flushed when that response finishes.
        this._owedContextResponse = false;
        this.pendingFunctionCalls.clear();
        // Fresh socket = fresh input item state on xAI's side — the
        // cumulative-transcript guard must not strip against stale text.
        this._lastUserTranscriptText = "";
        this._finalItemId = null;
        // Deferred relays from before a restart are already recovered via
        // the session-record replay — flushing them again would duplicate.
        this._deferredContextItems = [];
        this._runningTokens = { input: 0, output: 0 };
        this._lastRequestTokens = 0;   // a fresh socket's replies are measured anew
        this._sessionExpired = false;
        if (!isCompactionRestart) this._rateLimitNoticeShown = false;
        // Re-arm the daily-cap soft-warning latch so the toast can fire
        // once per session (not once per browser session).
        this.state.tokenCapWarningShown = false;
        // Don't touch _compacting here — it's a per-restart lock owned by
        // _maybeRunCompaction's finally block. Pending flag is fine to clear,
        // except on a restart: the swap has cleared it already, and a
        // reconnect after a drop keeps the wait for a summary still being
        // written (_reconnectAfterDrop).
        if (!isCompactionRestart) this._compactionPending = false;

        // Eagerly create the playback context so the first audio chunk has
        // a resumed context to schedule on (Connect click = user gesture).
        this._ensurePlaybackContext();

        let payload;
        try {
            payload = await rpc("/api/voice/session/start", {
                agent_id: agentId,
                resume_session_id: resumeSessionId,
                // A compaction swap mid-call, not the user coming back: the
                // server dates it with its own resume note.
                context_swap: contextSwap,
                audio_sample_rate: this._sampleRate,
                ...this.manager.getGroupCallParams(this),
            });
        } catch (e) {
            // Pull the most informative message we can find. Odoo wraps UserError
            // in `data.message` for json-rpc; a network failure has plain `message`.
            const rawMsg = e?.data?.message
                || e?.data?.arguments?.[0]
                || e?.message
                || _t("Failed to start session");
            this._fail(rawMsg);
            return;
        }
        this.lastAgentId = agentId;

        this.state.sessionId = payload.session_id;
        this.state.agentId = payload.agent_id || agentId;
        this.state.agentName = payload.agent_name || null;
        this.agentName = payload.agent_name || null;
        this.state.avatar = payload.avatar;
        this.state.voice = payload.voice;
        // Affection readout seed — null when the companion's meter is off.
        this.state.affection = payload.affection || null;
        this.state.affectionPulse = null;
        // Companion opens the call instead of waiting for the user (opt-in).
        // Not on a compaction restart — the user is mid-call, not arriving —
        // and not when the caller supplies the opening itself (a heartbeat
        // call injects its own prompt; a second kickoff would speak twice
        // and greet a user the heartbeat says is absent).
        this._opensCall = !isCompactionRestart && speaksFirst;
        this._speaksFirst = !!payload.speaks_first && this._opensCall;
        // Time-aware companions get the user's part of day folded into the
        // opening nudge (see _onWsOpen) — a good-morning rather than a
        // generic hello.
        this._timeAwareOpening = !!payload.time_aware_resume;
        // Last group-call roster (resume only) — the manager silently
        // re-adds these agents once the call is live (_restoreCallRoster).
        this._callPeerAgents = payload.call_peer_agents || [];
        this._sessionUpdate = payload.session_update;
        // The socket's dialect: xAI's, or OpenAI Realtime on a speech-to-
        // speech setup (server/pipeline/realtime.py), which differ in auth,
        // response.create and MCP follow-ups. OpenAI also takes 24 kHz audio
        // only: the mic-bearing leg reopens the shared capture at that rate
        // (its mic hasn't started yet); any leg plays its audio at it.
        this._protocol = payload.protocol || "xai";
        // Each user final covers only its own turn — OpenAI transcribes every
        // committed turn on its own, the voice pipeline every utterance —
        // unlike xAI's, which restate all speech since the last reply.
        this._perTurnTranscripts = this._protocol === "openai" || payload.xai_model === "pipeline";
        if (payload.audio_sample_rate && payload.audio_sample_rate !== this._sampleRate) {
            if (this.hearsMic) this.manager.useSampleRate(payload.audio_sample_rate);
            this._sampleRate = payload.audio_sample_rate;
        }
        this._configureLiveMemory(payload);
        // Two parallel feeds from start_session:
        //   * replay_items     — compacted (filtered + rollup-hoisted),
        //     forwarded to xAI in _onWsOpen via conversation.item.create.
        //   * transcript_history — full chronological list, used only to
        //     paint the UI transcript on resume.
        this._replayItems = payload.replay_items || [];
        this._transcriptHistory = payload.transcript_history || [];
        if (!isCompactionRestart) {
            this.state.transcriptTruncated = !!payload.transcript_truncated;
        }
        // Seed the running token counter from any existing session totals
        // (non-zero only on resume) — the server's "max wins" persistence
        // rule expects full session totals.
        this._runningTokens = {
            input: payload.total_input_tokens || 0,
            output: payload.total_output_tokens || 0,
        };
        // Idle auto-hangup: the call-level watchdog belongs to the manager,
        // and only the mic-bearing leg's start carries the user's config.
        if (this.role === "primary") {
            this.manager.setInactivityLimit?.(payload.call_inactivity_minutes);
            // Idle events ride along the same way (lib/idle_events.js).
            this.manager.setIdleEvents?.(payload.idle_events);
            this.manager.setChainTurnLimit?.(payload.group_chain_turns);
        }
        // Conversation coach: this leg's own companion's (lib/coach.js).
        this.coachOn = !!payload.coach;
        // Compact-budget display (see the original singleton for details).
        this._tokensAtLastSummary = payload.tokens_at_last_summary || 0;
        this.state.tokenLimit = payload.summary_threshold_tokens || 0;
        // 'request' (a voice setup's brain): the meter shows the last
        // request's size against its 'Summarise at', sent by the pipeline
        // after every reply (rexclaw.context_tokens). 'total': tokens spent
        // since the last summary, counted from response.done.
        this._requestBudget = payload.budget === "request";
        this.state.tokenUsage = this._requestBudget ? (payload.context_tokens || 0) : Math.max(
            0,
            (this._runningTokens.input + this._runningTokens.output) - this._tokensAtLastSummary,
        );
        // An owed compaction (flagged before this resume, then failed or
        // interrupted) used to surface only through the next /append — a
        // silent resume sat over budget until someone spoke. Kick off the
        // background rollup now; the restart still waits for a quiet window.
        if (!isCompactionRestart && payload.needs_compaction) {
            console.debug(`[voice:${this.connId}] session resumed with a pending compaction — starting it`);
            this._compactionPending = true;
            if (!this._compactionPromise && !this._compactionRollupReady) {
                this._compactionPromise = this._beginBackgroundCompaction();
            }
        }

        // When resuming, populate the local transcript from
        // transcript_history (the unfiltered chronological feed). xAI
        // separately gets the compacted replay_items in _onWsOpen.
        if (!isCompactionRestart) {
            for (const item of this._transcriptHistory) {
                if (item.type === "message") {
                    const text = (item.content || []).map((c) => c.text || "").join("").trim();
                    if (!text) continue;
                    this.state.messages.push({
                        role: item.role,
                        content: text,
                        // Group-call attribution persisted with the row — lets
                        // resumed transcripts keep labelling who said what.
                        speaker: item.speaker || null,
                        sequence: this.state.messages.length + 1,
                        replayed: true,
                        xai_item_id: item.id || null,
                        xai_previous_item_id: item.previous_item_id || null,
                        fold: item.fold || null,
                        grounding: item.grounding || null,
                        filtered: item.filtered || null,
                    });
                } else if (item.type === "function_call") {
                    const args = item.arguments || "";
                    this.state.messages.push({
                        role: "tool_call",
                        content: `${item.name || "tool"}(${args})`,
                        tool_name: item.name,
                        tool_arguments_json: args,
                        sequence: this.state.messages.length + 1,
                        replayed: true,
                        xai_item_id: item.id || null,
                        xai_call_id: item.call_id || null,
                        xai_previous_item_id: item.previous_item_id || null,
                        fold: item.fold || null,
                    });
                } else if (item.type === "function_call_output") {
                    this.state.messages.push({
                        role: "tool_result",
                        content: item.output || "",
                        tool_name: item.name || null,
                        tool_result_json: item.output || null,
                        sequence: this.state.messages.length + 1,
                        replayed: true,
                        xai_item_id: item.id || null,
                        xai_call_id: item.call_id || null,
                        xai_previous_item_id: item.previous_item_id || null,
                        fold: item.fold || null,
                    });
                }
            }
        }

        // Avatar wiring is role-dependent: the primary leg configures the
        // base avatar + background exactly like the singleton did; peers
        // load a second VRM into the shared scene at an offset.
        this.avatarApi = this.manager.buildAvatarApi(this);
        this.manager.configureAvatarForConnection(this, payload);

        // Open WebSocket. xAI's docs say the ephemeral token goes in the WS
        // sub-protocol with the `xai-client-secret.` prefix. Be defensive
        // about whether the minted token already carries it. The pipeline
        // voice engine answers on this app's own server (a path, not a URL),
        // speaking the same protocol (server/pipeline/session.py).
        let base = payload.xai_realtime_url;
        if (base.startsWith("/")) {
            base = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}${base}`;
        }
        const url = `${base}?model=${encodeURIComponent(payload.xai_model)}`;
        const rawToken = payload.xai_ephemeral_token || "";
        // OpenAI: a browser socket carries its ephemeral key (ek_…) as an
        // `openai-insecure-api-key.` sub-protocol (OpenAI voice-websockets guide).
        const tokenForWs = this._protocol === "openai" ? `openai-insecure-api-key.${rawToken}`
            : rawToken.startsWith("xai-client-secret.") ? rawToken
            : `xai-client-secret.${rawToken}`;
        try {
            this.ws = new WebSocket(url, ["realtime", tokenForWs]);
        } catch (e) {
            this._fail(_t("Could not open WebSocket: ") + (e?.message || e));
            return;
        }
        this.ws.binaryType = "arraybuffer";
        this.ws.onopen = () => this._onWsOpen(payload);
        this.ws.onmessage = (ev) => this._onWsMessage(ev);
        this.ws.onerror = (ev) => {
            console.error(`[voice:${this.connId}] WS error`, ev);
        };
        this.ws.onclose = (ev) => this._onWsClose(ev);

        // Tool dispatcher — avatar tools route through avatarApi so each
        // agent's set_emotion/play_gesture/change_outfit lands on ITS model.
        this.toolDispatcher = new ToolDispatcher({
            actionService: this.env.services.action,
            avatarApi: this.avatarApi,
            sendWs: (msg) => this._sendWs(msg),
            conversationState: this.state,
            sessionId: this.state.sessionId,
            // Powers add_agent_to_call — peer legs get it too, so one
            // companion can pull a third into the conversation.
            callManager: this.manager,
            // Fixed for the call, like the prompt it goes with: with the
            // face director on, set_emotion is the big beat, not per line.
            faceDirector: !!payload.face_director,
            nativeTools: payload.native_tools || [],
            cooldownTools: payload.tool_cooldowns || [],
        });

        // Kick mic acquisition off in parallel with the WS connecting (the
        // manager owns the shared pipeline; peers skip this — they're deaf).
        if (this.hearsMic) {
            this._micStartPromise = this.manager.startMic().catch((e) => {
                throw e;
            });
        } else {
            this._micStartPromise = null;
        }
        // Kick-off succeeded — async transition to "live" continues in _onWsOpen.
        return true;
    }

    async _onWsOpen() {
        // Safety net: end() may have run during the connect. Refuse to bring
        // the session up — without this, status gets clobbered back to
        // "live" after end() already settled on "ended".
        if (this._sessionEnded) {
            console.warn(`[voice:${this.connId}] _onWsOpen fired after session ended — ignoring`);
            return;
        }
        try {
            // xAI's /v1/realtime/client_secrets endpoint accepts only
            // `expires_after`, so the full session config is sent here from
            // the browser. The server pre-built it for us.
            if (this._sessionUpdate) {
                console.debug(`[voice:${this.connId}] sending session.update`, this._sessionUpdate);
                this._sendWs(this._sessionUpdate);
            }

            // Replay history if resuming.
            if (this._replayItems && this._replayItems.length) {
                this.replayInProgress = true;
                this.state.replayMode = true;
                const lipsync = this.env.services.voice_lipsync;
                lipsync?.setReplayMode(true);
                for (const item of this._replayItems) {
                    // Strip private hint fields (leading underscore) before
                    // forwarding to xAI — they're for the JS display layer
                    // only and the realtime spec doesn't recognise them.
                    const { _summary_rollup, ...wireItem } = item;
                    void _summary_rollup;
                    this._sendWs({ type: "conversation.item.create", item: wireItem });
                }
                this.replayInProgress = false;
                this.state.replayMode = false;
                lipsync?.setReplayMode(false);
            }

            // Flush any audio captured during the parallel connect window.
            // Must come AFTER session.update + replay so xAI receives the
            // config first (xAI best-practices doc).
            this._flushEarlyAudioBuffer();

            // Block until the shared mic pipeline resolves (primary only —
            // mic denial resolves false and the session starts muted).
            if (this._micStartPromise) {
                await this._micStartPromise;
                this._micStartPromise = null;
            }

            this.state.status = "live";
            // Latched (never reset): lets the manager distinguish "a live
            // participant left" (worth announcing to the room) from "a join
            // attempt failed before anyone met them".
            this._everLive = true;
            console.debug(`[voice:${this.connId}] session live`, this.state.muted ? "(muted)" : "");
            // A "When the call starts" idle event is the companion's own
            // opening (lib/idle_events.js): it goes in place of the
            // speaks-first nudge, and whether or not speaks-first is on.
            const opened = this._opensCall && this.role === "primary"
                && !!this.manager.idleEvents?.openCall();
            // Speaks-first: primary leg only (peers get the join ceremony).
            // The hidden note stays out of the transcript.
            if (!opened && this._speaksFirst && this.role === "primary") {
                let text = _t("[System]: The call has just connected and the user is listening. Open the conversation in character - briefly.");
                if (this._timeAwareOpening) {
                    // Local clock, so the nudge matches the user's day, not
                    // the server's. A nudge, not a script: "if it fits".
                    const h = new Date().getHours();
                    const part = h < 5 ? "the middle of the night" : h < 12 ? "morning"
                        : h < 17 ? "afternoon" : h < 21 ? "evening" : "late night";
                    text += " " + _t("It is %s for the user - let that colour the opening if it fits naturally.", part);
                }
                this.injectContextItem(text, { promptResponse: true });
            }
        } catch (e) {
            console.error(`[voice:${this.connId}] _onWsOpen failed`, e);
            if (this.state.status === "connecting") {
                this._fail(e?.message || "Failed to enter live state");
            }
        }
    }

    /** One shared-mic frame (already PCM16+base64). Called by the manager's
     *  capture pipeline for every connection; each leg applies its own
     *  gating. Three states for the WS:
     *    1. _wsReady=false → buffer for later flush (capped ~5s).
     *    2. _wsReady=true, ws OPEN → send directly.
     *    3. _wsReady=true, ws not OPEN → drop.
     */
    handleMicFrame(base64) {
        if (!this.hearsMic) return;
        // state.compacting covers both the audio-drain wait and the brief
        // WS-restart window; without it the user talks into a void.
        if (this.state.muted || this.state.compacting) return;
        if (!this._wsReady) {
            if (this._earlyAudioBuffer.length < 60) {
                this._earlyAudioBuffer.push(base64);
            }
            return;
        }
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        this._sendWs({ type: "input_audio_buffer.append", audio: base64 });
    }

    _setupAssistantPlayback() {
        if (this.assistantPlaybackNode) return;
        const ctx = this._ensurePlaybackContext();
        this.assistantPlaybackNode = ctx.createGain();
        this.assistantPlaybackNode.gain.value = 1;
        this.assistantPlaybackNode.connect(ctx.destination);
        this._attachLipsyncToGain(this.assistantPlaybackNode);
    }

    _attachLipsyncToGain(gainNode) {
        const lipsync = this.env.services.voice_lipsync;
        if (!lipsync) return;
        if (!this.lipsyncChannel) {
            this.lipsyncChannel = lipsync.createChannel();
        }
        this.lipsyncChannel.attach(gainNode);

        // Wire vowel updates → state + this connection's avatar.
        if (this.lipsyncUnsub) this.lipsyncUnsub();
        this.lipsyncUnsub = this.lipsyncChannel.addListener((vowels, intensity) => {
            this.state.vowels = vowels;
            this.state.speakingIntensity = intensity;
            this.avatarApi?.setVowels?.(vowels);
            // Drive body/head gestures from speech intensity. Renderer smooths
            // (fast attack, slow release) so brief silences between words don't
            // collapse the gesture.
            this.avatarApi?.setSpeakingIntensity?.(intensity);
        });
    }

    /** Decode and schedule one assistant audio chunk for gapless playback.
     *  Each chunk is started at an explicit time on the AudioContext clock —
     *  the later of "now + jitter cushion" and the end of the previously
     *  scheduled chunk — so the audio thread plays them back-to-back even when
     *  the main thread is busy. */
    _enqueueAssistantAudio(int16ArrayBuffer) {
        const float32 = pcm16ToFloat32(new Int16Array(int16ArrayBuffer));
        const ctx = this._ensurePlaybackContext();
        this._setupAssistantPlayback();
        const audioBuffer = ctx.createBuffer(1, float32.length, this._sampleRate);
        audioBuffer.copyToChannel(float32, 0);
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(this.assistantPlaybackNode);

        // Re-anchor to now (+ cushion) whenever the schedule has fallen behind
        // real time: a fresh turn, or an underrun where chunks stopped arriving
        // and playback caught up to _nextPlayTime.
        // Not before a sound effect this leg is playing has finished
        // (holdSpeechFor).
        const now = ctx.currentTime;
        if (this._nextPlayTime < now) {
            this._nextPlayTime = Math.max(now + PLAYBACK_JITTER_BUFFER_S, this._speechHoldUntil);
        }
        const startAt = this._nextPlayTime;
        source.start(startAt);
        this._nextPlayTime = startAt + audioBuffer.duration;
        this._neuralMotion()?.ingest(float32, this._sampleRate, startAt, ctx);
        // Total voice this turn, accumulated as it is scheduled. The text
        // stream finishes long before the audio does, so this is the only
        // honest measure of how long the reply actually takes to say —
        // the motion director maps sentences onto it (see setConversationState).
        this._turnAudioSec += audioBuffer.duration;

        const entry = { source };
        this._scheduledSources.push(entry);
        source.onended = () => {
            const i = this._scheduledSources.indexOf(entry);
            if (i !== -1) this._scheduledSources.splice(i, 1);
            // Audio-tail retry for compaction: _maybeRunCompaction bails while
            // any audio is still scheduled so the last spoken line isn't cut
            // off mid-word. Once everything has drained, re-poke it.
            if (this._scheduledSources.length === 0 && this._compactionPending && !this._compacting) {
                this._maybeRunCompaction();
            }
        };
    }

    /** This leg's neural body motion: the base avatar's for the primary,
     *  the peer's own stream otherwise (null when it's off). */
    _neuralMotion() {
        return this.role === "primary" ? neuralMotion : peerNeuralMotion(this.connId);
    }

    /** Keep this leg's next speech from starting for `seconds`. A sound
     *  effect it just played is sounding that long (models/sound_effects.js):
     *  the reply that follows is asked for at once and generated meanwhile,
     *  and its first words start as the sound ends, instead of the reply
     *  only being asked for then. */
    holdSpeechFor(seconds) {
        const ctx = this._ensurePlaybackContext();
        this._speechHoldUntil = ctx.currentTime + Math.max(0, seconds || 0);
    }

    /** Seconds of assistant audio scheduled but not yet played — i.e. how
     *  far the transcript stream is running ahead of the voice. 0 when
     *  nothing is queued (the next words will be heard right away). */
    _audioLookaheadSec() {
        const ctx = this.playbackContext;
        if (!ctx) return 0;
        return Math.max(0, this._nextPlayTime - ctx.currentTime);
    }

    /** True while assistant audio is still scheduled or playing out. */
    _assistantAudioActive() {
        if (this._scheduledSources.length > 0) return true;
        const ctx = this.playbackContext;
        return !!ctx && this._nextPlayTime > ctx.currentTime;
    }

    /** Stop all scheduled/playing assistant audio and reset the schedule. Used
     *  for barge-in when the user starts talking while the assistant replies. */
    _stopAssistantAudio() {
        for (const { source } of this._scheduledSources) {
            try { source.stop(); } catch (e) { /* already stopped */ }
            try { source.disconnect(); } catch (e) { /* swallow */ }
        }
        this._scheduledSources = [];
        // Next chunk re-anchors to now (it's < currentTime after this).
        this._nextPlayTime = 0;
        this._neuralMotion()?.cancel();
        captionFeed.cut(this);
    }

    _onWsMessage(ev) {
        let msg;
        try {
            msg = JSON.parse(ev.data);
        } catch (e) {
            return;
        }
        const responseId = msg.response_id || msg.response?.id;
        if (responseId && this._memoryReplacedResponses?.has(responseId)) return;
        // Protocol diagnostics belong at Debug/Verbose level. Keep audio
        // chunks and transcription hypotheses out even there.
        if (!msg.type?.endsWith(".delta") && msg.type !== "conversation.item.input_audio_transcription.updated" &&
            !(msg.type === "conversation.item.input_audio_transcription.completed" && msg.status === "in_progress")) {
            console.debug(`[voice:${this.connId}] ←`, msg.type, msg);
        }
        // Keepalive: xAI sends `ping` events; we echo back `pong` with every
        // correlation field we recognise (the payload schema has shifted
        // between revisions).
        if (msg.type === "ping") {
            const reply = { type: "pong" };
            if (msg.ping_timestamp != null) reply.ping_timestamp = msg.ping_timestamp;
            if (msg.timestamp != null) reply.timestamp = msg.timestamp;
            if (msg.event_id != null) reply.event_id = msg.event_id;
            this._sendWs(reply);
            return;
        }

        // Audio out — xAI uses `response.output_audio.delta`; older API
        // revisions used `audio`.
        if (msg.type === "response.output_audio.delta" || msg.type === "response.audio.delta") {
            // After barge-in / cancel, xAI may still stream chunks that were
            // in flight — drop them so the interrupt doesn't look broken.
            if (this._bargedIn) return;
            // Drop deltas from a stale response (cancelled or superseded).
            if (msg.response_id && this._currentResponseId &&
                msg.response_id !== this._currentResponseId) return;
            this._closeLiveMemoryAtOutput();
            this.state.thinking = false;  // first audio chunk = model is talking
            const audioB64 = msg.delta || msg.audio;
            if (audioB64) {
                this._recordVoiceFirstAudio(msg.response_id);
                const buffer = base64ToArrayBuffer(audioB64);
                this._enqueueAssistantAudio(buffer);
            }
            return;
        }
        // Assistant transcript deltas.
        if (msg.type === "response.output_audio_transcript.delta" || msg.type === "response.text.delta") {
            // Same staleness guard as audio: a cancelled response can still
            // emit transcript deltas.
            if (msg.response_id && this._currentResponseId &&
                msg.response_id !== this._currentResponseId) return;
            this._closeLiveMemoryAtOutput();
            this.state.thinking = false;
            if (msg.delta) this._assistantTranscriptInProgress += msg.delta;
            // A simulated chat's viewers follow the line as it arrives
            // (lib/idle_events.js noteSpeaking).
            if (msg.delta) this.manager.idleEvents?.noteSpeaking(this.agentName, this._assistantTranscriptInProgress);
            // Motion director: the reply is under way; its sentences feed the
            // speech gesture selector.
            this.avatarApi?.setConversationState?.({ thinking: false });
            // The audio for text arriving now has been scheduled out to
            // _nextPlayTime, so this says how far ahead of the voice the
            // transcript currently is — the director uses it to hold each
            // sentence's gesture until it is actually heard.
            if (msg.delta) {
                this.avatarApi?.onAssistantTranscript?.(msg.delta, this._audioLookaheadSec());
                captionFeed.text(this, msg.delta);
            }
            return;
        }
        // Assistant transcript final — `done` events carry the full transcript
        // in a `transcript` field, preferred over accumulated deltas.
        if (msg.type === "response.output_audio_transcript.done" || msg.type === "response.text.done") {
            if (msg.response_id && this._currentResponseId &&
                msg.response_id !== this._currentResponseId) {
                // A skipped final means this line is never relayed to other
                // call legs — if an agent seems unaware of something that was
                // audibly said, this warning is the smoking gun.
                console.warn(`[voice:${this.connId}] transcript.done SKIPPED (stale response_id `
                    + `${msg.response_id} != ${this._currentResponseId}): `
                    + `"${(msg.transcript || "").slice(0, 80)}"`);
                return;
            }
            // Already recovered from response.done (late-arriving final). One
            // reply can speak in several message items (OpenAI: words, a
            // tool call, more words), each with its own final - so where the
            // event names its item, "already" means that item, not the reply.
            const itemId = this._protocol === "openai" ? msg.item_id || null : null;
            if (itemId ? this._finalItemIds?.has(itemId) : this._assistantFinalAppended) {
                console.debug(`[voice:${this.connId}] transcript.done after recovery — ignored`);
                this._assistantTranscriptInProgress = "";
                return;
            }
            const finalText = msg.transcript || this._assistantTranscriptInProgress;
            if (finalText) {
                this._deferOrAppendAssistantFinal(finalText, msg.response_id);
                if (itemId) (this._finalItemIds ??= new Set()).add(itemId);
            }
            this._assistantTranscriptInProgress = "";
            return;
        }
        if (msg.type === "response.output_audio.done" || msg.type === "response.audio.done") {
            // All of this turn's voice is now scheduled, so its true length
            // is finally known — the motion director re-times its queued
            // sentences against it (until now it only had the fraction of
            // audio that had arrived, which is a large under-estimate for
            // anything past the opening lines).
            this.avatarApi?.setConversationState?.({
                audioTotalSec: this._turnAudioSec,
                audioEndsInSec: this._audioLookaheadSec(),
            });
            this._neuralMotion()?.finish();
            captionFeed.audioDone(this);
            return;
        }
        if (msg.type === "response.done" || msg.type === "response.completed") {
            const status = msg.response?.status;
            const respId = msg.response?.id;
            if (!this._userSpeaking && (!respId || !this._currentResponseId || respId === this._currentResponseId)) {
                if (status === "completed") this._closeLiveMemoryAtOutput();
                else this._liveMemory?.cancel();
            }
            // A reply ran: xAI's next user final starts afresh, so a repeated
            // phrase is new speech (see _extractNewUserSpeech). Only a reply
            // that SPOKE: measured live (2026-10-13), a completed response
            // holding nothing but tool calls leaves xAI restating the speech
            // before it ("Please mark this one down for later. Did you get
            // it?", 3/3), so the reference has to survive it.
            if (status === "completed" && (msg.response?.output || []).some((o) => o?.type === "message")) {
                this._lastUserTranscriptText = "";
            }
            // Motion director: nothing more is being composed (audio may
            // still be playing out — the director watches playback itself);
            // any trailing transcript fragment is the last sentence.
            this.avatarApi?.setConversationState?.({ thinking: false, responseDone: true });
            // xAI ships the populated usage object at the OUTER event level;
            // response.usage arrives empty. Read inner first for
            // OpenAI-compatibility, fall back to outer.
            const innerUsage = msg.response?.usage;
            const usage = innerUsage && Object.keys(innerUsage).length
                ? innerUsage
                : msg.usage;
            // A reply that didn't complete is the usual reason a turn goes
            // unanswered: say why at a level the console shows by default
            // (OpenAI: status_details {type, reason, error}).
            if (status && status !== "completed") {
                console.info(`[voice:${this.connId}] reply ${status}:`,
                    JSON.stringify(msg.response?.status_details || {}));
            }
            console.debug(
                `[voice:${this.connId}] response`, respId, "done:", status,
                usage
                    ? `(in: ${usage.input_tokens ?? "?"}, out: ${usage.output_tokens ?? "?"}, total: ${usage.total_tokens ?? "?"})`
                    : ""
            );
            // Accumulate token usage into the session-running counter.
            // Cancelled responses still report partial usage — count it.
            if (usage) {
                this._runningTokens.input += usage.input_tokens || 0;
                this._runningTokens.output += usage.output_tokens || 0;
                if (this._protocol === "openai") {
                    // OpenAI resends the whole conversation each reply, so a
                    // reply's size is the conversation's: the meter's figure,
                    // and sent with the next /append for the setup's own
                    // 'Summarise at' (session_service.append_messages). A reply
                    // cancelled before it started reports 0 - not a size.
                    if (usage.input_tokens > 0) {
                        this._lastRequestTokens = usage.input_tokens + (usage.output_tokens || 0);
                        if (this._requestBudget) this.state.tokenUsage = this._lastRequestTokens;
                    }
                } else if (!this._requestBudget) {
                    this.state.tokenUsage = Math.max(
                        0,
                        (this._runningTokens.input + this._runningTokens.output) - (this._tokensAtLastSummary || 0),
                    );
                }
            }
            // Cancelled responses (e.g. our barge-in cancel) shouldn't reset
            // _responseInFlight here — the speech_started handler already
            // cleared it and the user may be mid-way through a new turn.
            if (status !== "cancelled") {
                // Safety net: persist the assistant line even when no
                // transcript.done event was seen for this response (xAI
                // protocol drift renames/drops events silently — unhandled
                // types fall through this handler without a trace). Prefer
                // the accumulated deltas; fall back to the transcript
                // embedded in response.done's own output items.
                if (this._protocol === "openai") {
                    // Per message item (see transcript.done): any item whose
                    // final never arrived is recovered from its own output.
                    for (const item of msg.response?.output || []) {
                        if (item?.type !== "message" || this._finalItemIds?.has(item.id)) continue;
                        const text = (item.content || []).map((p) => p?.transcript || p?.text || "").join("");
                        if (!text) continue;
                        console.warn(`[voice:${this.connId}] no transcript.done for ${item.id} — `
                            + `recovered assistant line from response.done`);
                        this._deferOrAppendAssistantFinal(text);
                        (this._finalItemIds ??= new Set()).add(item.id);
                    }
                    this._assistantTranscriptInProgress = "";
                } else if (!this._assistantFinalAppended) {
                    let text = this._assistantTranscriptInProgress || "";
                    if (!text) {
                        for (const item of msg.response?.output || []) {
                            for (const part of item?.content || []) {
                                if (typeof part?.transcript === "string" && part.transcript) {
                                    text += part.transcript;
                                } else if (part?.type === "text" && typeof part?.text === "string") {
                                    text += part.text;
                                }
                            }
                        }
                    }
                    if (text) {
                        console.warn(`[voice:${this.connId}] no transcript.done for ${respId} — `
                            + `recovered assistant line from response.done`);
                        this._deferOrAppendAssistantFinal(text, respId);
                    }
                    this._assistantTranscriptInProgress = "";
                }
                this._responseInFlight = false;
                this.state.thinking = false;
                // end_turn only ever skips a SECOND line. A reply that went
                // straight to the call without saying anything still gets its
                // follow-up — the model doesn't speak after a call within the
                // same reply, so without it the gesture is all the user gets.
                // Once only: a follow-up that is itself silent ends there, so a
                // model stuck calling first can't loop.
                if (this._endTurnInResponse && !(this._turnAudioSec > 0)
                    && !this._responseIsToolReply) {
                    this._pendingToolReply = true;
                }
                // Same for a reply that only ran xAI's own searches: xAI
                // normally speaks the answer in the same response, but has
                // been seen to end it right after the searches with nothing
                // said (a call with Rex, 2026-10-13: two web_search calls,
                // out: 0), which left the turn unanswered. The results are
                // in the conversation, so the follow-up can use them. Once
                // only, like above.
                if (this._searchedInResponse && !(this._turnAudioSec > 0) && !this._pendingToolReply
                    && !this._endTurnInResponse && !this._responseIsToolReply) {
                    console.info(`[voice:${this.connId}] reply ended after its searches without a word - asking for the answer`);
                    this._pendingToolReply = true;
                }
                // The user cut off a move note's reply before it moved (they
                // spoke): their turn is answered now, so ask for the move
                // again rather than leave the game waiting on a reminder.
                if (this._gameNoteInterrupted && !this._pendingToolReply) {
                    this._gameNoteInterrupted = false;
                    this._nextResponseIsGameNote = true;
                    this._owedContextResponse = true;
                }
                // Gate for the post-tool follow-up reply — see
                // _maybeCreateToolReply.
                this._maybeCreateToolReply();
                this._flushOwedContextResponse();
            } else {
                // Cancelled (barge-in / abort): abandon any owed tool reply.
                this._pendingToolReply = false;
                this._owedContextResponse = false;
                // A move note's reply cut off before its move (see above).
                if (this._responseFromGame && !this._responseIsGameReply && !this._gameMovedInResponse) {
                    this._gameNoteInterrupted = true;
                }
            }
            if (status === "failed" && msg.response?.status_details?.error?.code === "rate_limit_exceeded") {
                this._retryAfterRateLimit(msg.response.status_details.error.message || "");
            }
            if (this._cancelPendingSince) this._settleCancel();
            // If a /append earlier flagged needs_compaction during this
            // response, restart now that the model is idle.
            this._maybeRunCompaction();
            return;
        }
        // session.updated acks our session.update — sanity-check that the
        // voice and tool TYPES round-tripped.
        if (msg.type === "session.updated") {
            const sess = msg.session || {};
            const expected = this._sessionUpdate?.session || {};
            if (sess.audio?.input?.transcription) {
                const wasStreaming = this._liveMemoryStreaming;
                // The pipeline voice engine says so outright: its transcriber
                // can be any model.
                this._streamingTranscription = sess.audio.input.transcription.model === "grok-transcribe"
                    || sess.audio.input.transcription.streaming === true;
                this._liveMemoryStreaming = this._liveMemory?.mode !== "off" && this._streamingTranscription;
                if (wasStreaming !== this._liveMemoryStreaming) {
                    console.debug(`[voice:${this.connId}] live memory`, {
                        reason: 'streaming_transcription', enabled: this._liveMemoryStreaming,
                        model: sess.audio.input.transcription.model,
                    });
                }
            }
            const mismatches = [];
            if (sess.voice && expected.voice
                && String(sess.voice).toLowerCase() !== String(expected.voice).toLowerCase()) {
                mismatches.push(`voice: sent ${expected.voice}, got ${sess.voice}`);
            }
            const sentToolTypes = (expected.tools || []).map((t) => t.type).sort();
            const gotToolTypes = (sess.tools || []).map((t) => t.type).sort();
            // Instruction-only updates can acknowledge just the changed
            // fields. An omitted tool list is not an empty tool list.
            if (Array.isArray(sess.tools) && JSON.stringify(sentToolTypes) !== JSON.stringify(gotToolTypes)) {
                mismatches.push(
                    `tools: sent [${sentToolTypes.join(",")}], got [${gotToolTypes.join(",")}]`
                );
            }
            if (mismatches.length) {
                console.warn(`[voice:${this.connId}] session.updated mismatch:`, mismatches.join("; "));
            } else {
                console.debug(`[voice:${this.connId}] session.updated — accepted as sent`);
            }
            return;
        }
        // conversation.item.added — back-fill xai ids on tool rows recorded
        // at the source event; also the cleanest signal that a server-side
        // MCP call completed end-to-end.
        if (msg.type === "conversation.item.added") {
            const item = msg.item || {};
            const turn = this._voiceLatencyTurn;
            if (item.id && item.id === turn?.contextItemId && !turn.itemAcknowledged) {
                turn.itemAcknowledged = true;
                console.debug(`[voice:${this.connId}] live memory`, {
                    reason: 'note_item_acknowledged', memory_id: turn.memoryId,
                    context_item_id: item.id, input_item_id: turn.itemId,
                });
                void rpc(`/api/voice/session/${this.state.sessionId}/live-memory/delivered`,
                    { memory_id: turn.memoryId }).catch(() => {});
            }

            if (item.type === "function_call_output") {
                console.debug(
                    `[voice:${this.connId}] xAI delivered function_call_output for call_id`,
                    item.call_id,
                    "(server-side tool call resolved)"
                );
            }
            const callId = item.call_id;
            if (callId && (item.id || msg.previous_item_id)) {
                this._enqueueMetaPatch({
                    call_id: callId,
                    xai_item_id: item.id || null,
                    xai_previous_item_id: msg.previous_item_id || null,
                });
                for (const m of this.state.messages) {
                    if (m.xai_call_id === callId) {
                        if (item.id && !m.xai_item_id) m.xai_item_id = item.id;
                        if (msg.previous_item_id && !m.xai_previous_item_id) {
                            m.xai_previous_item_id = msg.previous_item_id;
                        }
                    }
                }
            }
            return;
        }
        // For audio turns, xAI auto-creates the response when server_vad
        // detects end-of-speech, so this is where _responseInFlight first
        // flips true. (Typed/text turns and post-tool flow set the flag in
        // _maybeCreateResponse before sending response.create ourselves.)
        if (msg.type === "response.created") {
            // Response starts can be speculative while speech continues.
            // A memory is inserted only once both audio commit and an automatic
            // response start have arrived; their provider order can vary.
            if (this._voiceLatencyTurn) this._voiceLatencyTurn.responseStarted = true;
            this._responseInFlight = true;
            this._currentResponseId = msg.response?.id || null;
            this._turnAudioSec = 0;
            captionFeed.turnStart(this);
            // end_turn bookkeeping, read at response.done: whether this reply
            // ends its turn on a call, and whether it is itself a post-tool
            // follow-up.
            this._endTurnInResponse = false;
            this._searchedInResponse = false;
            this._responseIsToolReply = !!this._nextResponseIsToolReply;
            this._nextResponseIsToolReply = false;
            // Any new reply settles a game move's owed commentary: this one
            // is it, or (the user spoke first) it no longer applies. A reply
            // is the game's own when a game note asked for it, or it follows
            // up a move made in one: only those may be cut or held for a
            // game (cutGameReply, rapid play). A turn the user started,
            // follow-ups included, is theirs.
            this._responseIsGameReply = this._responseIsToolReply && !!this._gameReplyOwed;
            this._responseFromGame = !!this._nextResponseIsGameNote || this._responseIsGameReply;
            this._nextResponseIsGameNote = false;
            this._gameReplyOwed = false;
            this._gameHoldUntil = 0;
            this._gameMovedInResponse = false;
            // Motion director: a reply is being composed — not idle; a fresh
            // transcript starts for the speech gesture selector.
            this.avatarApi?.setConversationState?.({ listening: false, thinking: true, responseStarted: true });
            // Tracks whether this response's assistant line reached the
            // transcript — drives the response.done recovery fallback (per
            // message item where the provider names them, _finalItemIds).
            this._assistantFinalAppended = false;
            this._finalItemIds = new Set();
            // Search suggestions of a reply whose line never came (cut off):
            // its final would be skipped as stale from here on anyway.
            this._groundingByResponse?.clear();
            this._filteredByResponse?.clear();
            console.debug(`[voice:${this.connId}] response started:`, this._currentResponseId);
            // call_id is RESPONSE-scoped per the spec — clear the dedupe sets
            // so turn 2's call_id "0" isn't suppressed by turn 1's.
            this._recordedMcpCallIds?.clear();
            this._mcpCallArgs?.clear();
            this._dispatchedCallIds?.clear();
            this._callKeysInResponse?.clear();
            this.pendingFunctionCalls?.clear();
            // Fresh turn — clear any tool-reply debt. (If this response
            // itself emits tool calls, _handleFunctionCall re-arms the flag.)
            this._pendingToolReply = false;
            // A new response is starting — end any post-barge-in suppression.
            this._bargedIn = false;
            // xAI's own server-VAD reply (the user spoke over a running call)
            // was built without the note the replies we create get in
            // _maybeCreateResponse: queue it, and the manager re-creates this
            // reply to include it (queueSilentContext).
            if (this.manager?.primary === this) {
                const note = this._runningCallsNote();
                if (note) this.manager.queueSilentContext?.(note);
            }
            if (this._refreshReplyWithLiveMemory()) return;
            if (this._voiceLatencyTurn?.memoryId && !this._voiceLatencyTurn.memoryResponseId) {
                this._voiceLatencyTurn.memoryResponseId = this._currentResponseId;
                console.debug(`[voice:${this.connId}] live memory`, {
                    reason: 'note_before_reply', memory_id: this._voiceLatencyTurn.memoryId,
                    context_item_id: this._voiceLatencyTurn.contextItemId,
                    response_id: this._currentResponseId,
                });
            }
            // Manager hook: single-speaker arbitration across call legs.
            try { this.manager.onAgentResponseStarted(this); } catch (e) { /* non-fatal */ }
            return;
        }
        // grok-transcribe also emits `completed` events with in_progress
        // status for cumulative hypotheses. Only an actual final belongs in
        // history; treating those hypotheses as final splits one spoken turn
        // into many rows and prematurely closes live memory's input window.
        // Only the streaming transcriber reports a hypothesis as `completed`
        // with an in_progress status, and it stays a hypothesis even when it
        // lands after the speech stopped: xAI's own final for the same item
        // follows (0.2-0.7 s later, measured live) and can carry words the
        // hypothesis missed. Taken as the final, the turn was routed twice and
        // a group companion answered it twice. LiveKit's xAI plugin likewise
        // never takes an in_progress event as final.
        if (msg.type === "conversation.item.input_audio_transcription.updated" ||
            (msg.type === "conversation.item.input_audio_transcription.completed" &&
             msg.status === "in_progress" && this._streamingTranscription)) {
            if (this._streamingTranscription && this._userSpeaking && !this._staleSpeechItem(msg.item_id)) {
                let partial = msg.transcript || msg.text || "";
                // Hypotheses restate the speech since the last reply too
                // (measured live): only what follows the previous final is
                // this utterance.
                const prev = this._perTurnTranscripts ? "" : this._lastUserTranscriptText;
                const start = prev ? restatedPrefixEnd(prev, partial) : 0;
                if (start) partial = partial.split(/\s+/).filter(Boolean).slice(start).join(" ");
                if (!partial) return;
                if (this._liveMemoryStreaming && !this.manager.hasPeers()) {
                    this._liveMemoryItemId = msg.item_id || null;
                    this._liveMemory?.update(partial);
                }
                // The base avatar's listening face, as the words come in.
                try { this.manager.onUserPartial?.(this, partial); } catch (e) {
                    console.error(`[voice:${this.connId}] onUserPartial failed`, e);
                }
            }
            return; // Partial hypotheses never enter durable conversation history.
        }
        // User transcript — record into the local transcript only. With
        // server_vad active, xAI auto-creates the response itself. OpenAI
        // reports a turn it couldn't transcribe (noise, a cough) as `failed`:
        // an empty final, so the assistant lines held for it are released.
        if (msg.type === "conversation.item.input_audio_transcription.failed") {
            console.info(`[voice:${this.connId}] user turn not transcribed:`, JSON.stringify(msg.error || {}));
        }
        if (msg.type === "conversation.item.input_audio_transcription.completed"
            || msg.type === "conversation.item.input_audio_transcription.failed") {
            // Belt and braces for the idle-events flag: the utterance is over
            // unless this final belongs to one that already ended.
            if (!this._staleSpeechItem(msg.item_id)) {
                this._userSpeaking = false;
                this._liveMemory?.stopInput();
            }
            // Another final for an item that already had one restates it (LiveKit's
            // xAI plugin lets it replace the first): not a sound with no words.
            const repeatFinal = !!msg.item_id && msg.item_id === this._finalItemId;
            this._finalItemId = msg.item_id || null;
            const full = msg.transcript || "";
            // A pause mid-sentence can end the turn early: what was said so
            // far lands as this final, and the rest arrives as the next one —
            // sometimes restating the fragment first ("Okay, sure." → "Okay
            // sure, let's go…"), sometimes carrying straight on ("after lunch.").
            // Nothing said in between: finish the open row. In a group call a
            // peer's line closes it through the manager (closeUserRows).
            const open = this._openUserRow;
            const joinable = open?.fragment != null && this._pendingAppendQueue.includes(open.msg);
            // The repeat-stripping is for xAI, whose finals restate all the
            // speech since the leg last replied — earlier rows included, so
            // it runs before the fragment check. Elsewhere each final is its
            // own turn, so a repeated "Yes." is new speech.
            const fresh = !full ? "" : this._perTurnTranscripts ? full : this._extractNewUserSpeech(full);
            let text;
            let joinedRow = null;
            if (joinable && fresh === full && full && restatesFragment(open.fragment, full)) {
                // The re-heard version replaces the fragment.
                text = full;
                open.msg.content = open.view.content = open.base ? `${open.base} ${full}` : full;
                open.fragment = full;
                open.until = Date.now() + AWAIT_USER_TRANSCRIPT_MS;
                joinedRow = open.msg.content;
            } else {
                text = fresh;
                if (text && joinable) {
                    // "…go for a walk." + "after lunch." — the pause's full stop
                    // goes when the sentence carries on in lowercase.
                    open.base = /^\p{Ll}/u.test(text) ? open.msg.content.replace(/\.$/, "") : open.msg.content;
                    open.msg.content = open.view.content = `${open.base} ${text}`;
                    open.fragment = text;
                    open.until = Date.now() + AWAIT_USER_TRANSCRIPT_MS;
                    joinedRow = open.msg.content;
                } else if (text) {
                    this._appendMessage({ role: "user", content: text });
                    // Only a spoken row can be finished by a later transcript.
                    this._openUserRow.fragment = text;
                }
            }
            if (text) {
                // Manager hook: turn routing + relay to peer legs.
                try { this.manager.onUserTranscript(this, text, joinedRow); } catch (e) {
                    console.error(`[voice:${this.connId}] onUserTranscript failed`, e);
                }
            } else if (!this._staleSpeechItem(msg.item_id) && !repeatFinal) {
                // Speech with no new words (noise, an echo): a turn it cut
                // off may still be owed a reply.
                try { this.manager.onUserTurnWithoutWords?.(this); } catch (e) {
                    console.error(`[voice:${this.connId}] onUserTurnWithoutWords failed`, e);
                }
            }
            // The user's row is in — release any assistant final(s) held
            // back so rows keep conversational order.
            this._awaitingUserTranscript = null;
            this._flushDeferredAssistantFinals();
            return;
        }
        // Barge-in: user started speaking while the assistant was talking.
        // In server-VAD mode xAI handles the cancel itself; we stop local
        // playback and mark _bargedIn so straggling chunks are discarded.
        if (msg.type === "input_audio_buffer.speech_started") {
            this._speechTurnRevision = (this._speechTurnRevision || 0) + 1;
            this._beginSpeechItem(msg.item_id);
            this._liveMemoryItemId = msg.item_id || null;
            this._liveMemory?.begin();
            this._voiceLatencyTurn = { itemId: msg.item_id || null, mode: this._liveMemory?.mode || 'off',
                speechStoppedAt: null, firstAudioAt: null, memoryId: null,
                committed: false, responseStarted: false, outputStarted: false, refreshed: false };
            // User interrupted: abandon any owed tool reply. The context
            // note stays in context, so their turn will cover it.
            this._pendingToolReply = false;
            this._nextResponseIsToolReply = false;
            this._owedContextResponse = false;
            // The next reply is the user's, not a game note's (cutGameReply).
            this._nextResponseIsGameNote = false;
            this._gameReplyOwed = false;
            this._continueStreak = 0;   // the user took a turn (see continue_after_beat)
            // Idle events hold off while the user has the floor — a long
            // utterance must not outlast the quiet timer (lib/idle_events.js).
            this._userSpeaking = true;
            // Motion director: the user has the floor — not idle. `interrupted`
            // also drops a speech gesture still acting out the cut-off line.
            this.avatarApi?.setConversationState?.({
                listening: true, thinking: false, interrupted: true,
            });
            const audioStillPlaying = this._assistantAudioActive();
            if (this._responseInFlight || audioStillPlaying) {
                console.debug(
                    `[voice:${this.connId}] → barge-in`,
                    this._responseInFlight
                        ? `(response ${this._currentResponseId} in flight, server-VAD will cancel)`
                        : "(audio tail)"
                );
                this._stopAssistantAudio();
                this.avatarApi?.setSpeakingIntensity?.(0);
                this._responseInFlight = false;
                this._currentResponseId = null;
                this._assistantTranscriptInProgress = "";
                // Suppress any audio chunks still arriving for the cancelled
                // response. Cleared when a new response starts.
                this._bargedIn = true;
            }
            // Manager hook: the user has the floor — silence every other
            // call leg too (their audio isn't covered by this leg's stop).
            try { this.manager.onUserSpeechStarted(this); } catch (e) { /* non-fatal */ }
            return;
        }
        // With server_vad, xAI auto-creates the response on speech_stopped.
        // A ready memory can refresh that reply after the audio is committed.
        if (msg.type === "input_audio_buffer.speech_stopped" ||
            msg.type === "input_audio_buffer.committed") {
            if (this._staleSpeechItem(msg.item_id)) return;
            if (msg.type === "input_audio_buffer.speech_stopped" && this._voiceLatencyTurn &&
                this._voiceLatencyTurn.speechStoppedAt === null) {
                this._voiceLatencyTurn.speechStoppedAt = performance.now();
                this._logVoiceLatency();
            }
            this._liveMemory?.stopInput();
            // Motion director: the user finished — server VAD will start a
            // reply, so the companion is busy until it does.
            this.avatarApi?.setConversationState?.({ listening: false, thinking: true });
            try { this.manager.onUserSpeechStopped?.(this); } catch (e) { /* non-fatal */ }
            this._userSpeaking = false;
            if (msg.type === "input_audio_buffer.committed") {
                // A user utterance is committed; its transcription arrives
                // asynchronously — on slow endpoints AFTER the reply is
                // done. Mark it so assistant finals hold until the user row
                // lands and stored order stays conversational.
                this._awaitingUserTranscript = Date.now();
                if (this._voiceLatencyTurn) this._voiceLatencyTurn.committed = true;
                this._refreshReplyWithLiveMemory();
            }
            return;
        }
        // Function call discovery: the function `name` rides on
        // response.output_item.{added,done} (inside `item`), NOT on the
        // function_call_arguments.* events.
        if (msg.type === "response.output_item.added" && msg.item?.type === "function_call") {
            if (this._voiceLatencyTurn && this._voiceLatencyTurn.firstAudioAt === null) {
                this._voiceLatencyTurn.toolCallBeforeAudio = true;
            }
            this._closeLiveMemoryAtOutput();
            this.pendingFunctionCalls.set(msg.item.call_id, {
                name: msg.item.name,
                argsBuffer: msg.item.arguments || "",
                itemId: msg.item.id,
                previousItemId: msg.previous_item_id || null,
            });
            return;
        }
        // Args streaming — append by call_id, the buffer was seeded above.
        if (msg.type === "response.function_call_arguments.delta") {
            const buf = this.pendingFunctionCalls.get(msg.call_id);
            if (buf) buf.argsBuffer += msg.delta || "";
            return;
        }
        // Final args event — dispatch via the name captured at output_item.added.
        if (msg.type === "response.function_call_arguments.done") {
            const buf = this.pendingFunctionCalls.get(msg.call_id) || {};
            const name = buf.name;
            const args = msg.arguments || buf.argsBuffer || "";
            const itemId = buf.itemId || msg.item_id || null;
            const previousItemId = buf.previousItemId || null;
            this.pendingFunctionCalls.delete(msg.call_id);
            if (this._dispatchedCallIds?.has(msg.call_id)) return;  // already done via output_item.done
            this._handleFunctionCall(msg.call_id, name, args, { itemId, previousItemId });
            return;
        }
        // Fallback: response.output_item.done with type=function_call carries
        // the complete payload in one shot.
        if (msg.type === "response.output_item.done" && msg.item?.type === "function_call") {
            const item = msg.item;
            if (this._dispatchedCallIds?.has(item.call_id)) return;
            this._handleFunctionCall(item.call_id, item.name, item.arguments || "", {
                itemId: item.id || null,
                previousItemId: msg.previous_item_id || null,
            });
            return;
        }
        // MCP tool calls (server-side, fulfilled by xAI itself) — recorded
        // in the transcript, never dispatched.
        if (msg.type === "response.mcp_call_arguments.delta") {
            if (!this._mcpCallArgs) this._mcpCallArgs = new Map();
            const prev = this._mcpCallArgs.get(msg.call_id) || "";
            this._mcpCallArgs.set(msg.call_id, prev + (msg.delta || ""));
            return;
        }
        if (msg.type === "response.mcp_call_arguments.done") {
            if (!this._mcpCallArgs) this._mcpCallArgs = new Map();
            // .done carries the FULL args; prefer it over accumulated deltas.
            this._mcpCallArgs.set(msg.call_id, msg.arguments || this._mcpCallArgs.get(msg.call_id) || "");
            return;
        }
        if (msg.type === "response.mcp_call.in_progress") {
            if (!this._recordedMcpCallIds) this._recordedMcpCallIds = new Set();
            if (this._recordedMcpCallIds.has(msg.call_id)) return;
            this._recordedMcpCallIds.add(msg.call_id);
            this.state.thinking = true;  // xAI is fetching server-side; keep the dots up
            const argsJson = this._mcpCallArgs?.get(msg.call_id) || "";
            this._appendMessage({
                role: "tool_call",
                content: argsJson ? `${msg.name || "mcp"}(${argsJson})` : `${msg.name || "mcp"}(…)`,
                tool_name: msg.name,
                tool_arguments_json: argsJson,
                xai_item_id: msg.item_id || null,
                xai_call_id: msg.call_id,
                xai_previous_item_id: null,
            });
            return;
        }
        if (msg.type === "response.mcp_call.completed" || msg.type === "response.mcp_call.failed") {
            const failed = msg.type === "response.mcp_call.failed";
            let content;
            if (failed) {
                const errType = msg.error?.type || "failed";
                const errMsg = msg.error?.message || "";
                content = errMsg ? `${errType}: ${errMsg}` : errType;
            } else {
                const out = msg.output;
                if (out == null || out === "") {
                    content = "ok";
                } else {
                    content = typeof out === "string" ? out : JSON.stringify(out);
                }
            }
            this._appendMessage({
                role: "tool_result",
                content,
                tool_name: msg.name,
                tool_result_json: content,
                xai_item_id: msg.item_id || null,
                xai_call_id: msg.call_id,
                xai_previous_item_id: null,
            });
            this._mcpCallArgs?.delete(msg.call_id);
            // OpenAI's response.done can come before its MCP calls finish, and
            // it doesn't answer with the result unprompted (realtime-mcp guide).
            if (this._protocol === "openai" && !this._responseInFlight) this._maybeCreateResponse();
            return;
        }
        // MCP tool discovery failure — the model runs without ANY of our
        // Odoo tools; surface it loudly.
        if (msg.type === "mcp_list_tools.failed") {
            console.error(`[voice:${this.connId}] MCP tool discovery failed:`, msg);
            const label = msg.server_label || _t("the MCP server");
            const errMsg = msg.error?.message || msg.error || msg.message || _t("unknown error");
            this.env.services.notification?.add?.(
                _t("Couldn't load tools from %s — %s. The agent won't be able to query your data this session.", label, errMsg),
                { type: "danger", sticky: true }
            );
            return;
        }
        // Errors — surface to the UI in addition to the console.
        if (msg.type === "error") {
            const err = msg.error || {};
            const errType = err.type || "";
            const errCode = err.code || errType;
            const errMsg = err.message || msg.message || "xAI error";
            const causedByClientEventId = err.event_id;
            // Failed response.cancel races are benign: by the time our
            // cancel reached xAI the response had already completed or been
            // replaced by a newer one. Local playback/flags were already
            // reset when the cancel was sent — nothing to recover, nothing
            // the user needs to see.
            if (/cancell?ation failed/i.test(errMsg)
                || /no active response/i.test(errMsg)
                || /does not match current response/i.test(errMsg)) {
                console.debug(`[voice:${this.connId}] benign cancel race:`, errMsg);
                return;
            }
            // Our response.create landed while a reply was already running
            // (the provider started one for the user's speech, or two parts of
            // the app asked at once - a group-call join greeting and a
            // director grant). That reply is real and still in flight: keep
            // the flags and drop the request, as before. Owing it a second
            // reply made a joining companion greet twice (2026-10-02).
            if (errCode === "conversation_already_has_active_response"
                || /already has an active response/i.test(errMsg)) {
                console.debug(`[voice:${this.connId}] response.create refused — a reply is already running`);
                return;
            }
            // OpenAI Realtime ends a session at 60 minutes (and closes the
            // socket): the call carries on over a fresh one (_onWsClose).
            if (errCode === "session_expired" || /maximum duration/i.test(errMsg)) {
                console.info(`[voice:${this.connId}] session reached its time limit — reconnecting`);
                this._sessionExpired = true;
                return;
            }
            // Inactivity / stream-idle timeout — recoverable: reset in-flight
            // flags so the user can speak again.
            if (errType === "timeout"
                || /idle.?timeout/i.test(errMsg) || /idle.?timeout/i.test(errCode)) {
                console.warn(`[voice:${this.connId}] xAI idle timeout — recovering`);
                this._responseInFlight = false;
                this.state.thinking = false;
                this._assistantTranscriptInProgress = "";
                this.env.services.notification?.add?.(
                    _t("The agent stalled mid-reply. Try rephrasing your request."),
                    { type: "warning" }
                );
                return;
            }
            console.error(`[voice:${this.connId}] xAI error`, {
                type: errType,
                code: errCode,
                message: errMsg,
                param: err.param,
                causedByClientEventId,
                // What we sent just before, newest last (ms before the error).
                lastSent: (this._sentLog || []).map(({ at, ...e }) => ({ msAgo: Date.now() - at, ...e })),
                full: msg,
            });
            // max_duration is the one terminal error type — the server is
            // closing the socket; let _onWsClose settle teardown.
            if (errType === "max_duration") {
                this.state.thinking = false;
                this.env.services.notification?.add?.(
                    _t("This conversation reached its maximum length and is ending."),
                    { type: "info" }
                );
                return;
            }
            // A realtime `error` event is per-event, not session-ending —
            // recover in place when we're live with an open socket.
            const wsOpen = this.ws && this.ws.readyState === WebSocket.OPEN;
            if (this.state.status === "live" && wsOpen) {
                console.warn(`[voice:${this.connId}] non-fatal xAI error during live session — staying live`);
                this._responseInFlight = false;
                this.state.thinking = false;
                this._assistantTranscriptInProgress = "";
                const detail = err.param ? ` (${err.param})` : "";
                this.env.services.notification?.add?.(
                    _t("The agent hit a problem: %s%s", errMsg, detail),
                    { type: "warning" }
                );
                return;
            }
            const detailParts = [];
            if (err.param) detailParts.push(`param: ${err.param}`);
            if (causedByClientEventId) detailParts.push(`event: ${causedByClientEventId}`);
            this.state.errorMessage = detailParts.length
                ? `${errMsg} (${detailParts.join(", ")})`
                : errMsg;
            this.state.status = "error";
            this.state.thinking = false;
            return;
        }
        // Pipeline voice engine only: where each reply's time went
        // (transcription, the brain's first words, the first audio).
        if (msg.type === "rexclaw.context_tokens") {
            if (this._requestBudget) this.state.tokenUsage = msg.tokens || 0;
            return;
        }
        // A Gemini brain searched Google for a reply: its search suggestions
        // go on that reply's row (Google's terms ask for them to be shown
        // with it). Sent just ahead of the reply's final line and kept by
        // response id, so another reply's line never picks them up.
        if (msg.type === "rexclaw.grounding") {
            if (msg.response_id && Array.isArray(msg.grounding)) {
                (this._groundingByResponse ??= new Map()).set(msg.response_id, msg.grounding);
            }
            return;
        }
        // The reply filter cut sentences from a reply (server/reply_filter.py):
        // what was cut goes on that reply's row, the same way, for the
        // transcript's "filtered" marker. The server saves the note that
        // tells the companion along with it.
        if (msg.type === "rexclaw.filtered") {
            if (msg.response_id && Array.isArray(msg.filtered)) {
                (this._filteredByResponse ??= new Map()).set(msg.response_id, msg.filtered);
            }
            return;
        }
        if (msg.type === "rexclaw.pipeline_metrics") {
            console.debug(`[voice:${this.connId}] pipeline timing`, msg);
            return;
        }
        // Unhandled event type. Deliberately logged: xAI renames/adds events
        // between revisions, and a silently-ignored one already cost us the
        // assistant transcript persistence once. debug level keeps the
        // console clean unless verbose logging is enabled.
        console.debug(`[voice:${this.connId}] unhandled xAI event:`, msg.type);
    }

    /** Drain any audio captured during the parallel connect window into
     *  the now-configured WS. Called from _onWsOpen AFTER session.update
     *  and replay items have been sent. */
    _flushEarlyAudioBuffer() {
        const buffered = this._earlyAudioBuffer;
        this._earlyAudioBuffer = [];
        this._wsReady = true;
        if (buffered.length > 0) {
            console.debug(`[voice:${this.connId}] flushing`, buffered.length, "buffered audio frames");
            for (const base64 of buffered) {
                this._sendWs({ type: "input_audio_buffer.append", audio: base64 });
            }
        }
    }

    _onWsClose(ev) {
        this._liveMemory?.cancel();
        if (this._sessionEnded) return;  // we initiated the close
        // 1006: the connection died rather than being closed (xAI's side or
        // the network dropped it mid-call). Reopen it once per call, resuming
        // the conversation; a second drop ends the call, so a connection
        // that keeps dying can't reconnect (and bill) forever. Not while
        // connecting — a refused handshake reports 1006 too — and not in
        // the middle of a swap.
        // A provider's session time limit (OpenAI: 60 minutes) is not a
        // failing connection, so it doesn't use up that one reconnect.
        const expired = !!this._sessionExpired;
        this._sessionExpired = false;
        if ((expired || (ev?.code === 1006 && !this._dropReconnected)) && this.state.status === "live"
            && !this._compacting && this.state.sessionId) {
            this._reconnectAfterDrop({ expired });
            return;
        }
        // Don't recursively call end() — its async teardown races concurrent
        // state transitions. Full cleanup happens on the user's End click or
        // implicitly on the next start().
        this._sessionEnded = true;
        this.state.thinking = false;
        this.state.compacting = false;
        this.state.summarizing = false;
        this._compactionPending = false;
        this._compactionRollupReady = false;
        this._compactionPromise = null;
        const code = ev?.code;
        const reason = ev?.reason;
        const wasClean = ev?.wasClean;
        console.warn(`[voice:${this.connId}] WS closed unexpectedly`, { code, reason, wasClean });
        if (wasClean) {
            this.state.status = "ended";
        } else {
            this.state.status = "error";
            this.state.errorMessage = reason
                ? _t("Voice connection closed (%s): %s", code ?? "?", reason)
                : _t("Voice connection closed (%s)", code ?? _t("unknown"));
        }
        this.state.tokenUsage = 0;
        // Best-effort flush of pending transcript appends. Fire-and-forget.
        this._flushAppendQueue?.().catch(() => {});
        this._flushMetaQueue?.().catch(() => {});
        try { this.manager.onConnectionEnded(this); } catch (e) { /* non-fatal */ }
    }

    _sendWs(msg) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        // The last few events sent (not mic audio), printed with an xAI
        // error: its "caused by" id is xAI's own, so this is the only way
        // to tell which of ours it was answering. replyOpen: whether a reply
        // was still in progress when it went out.
        if (msg.type !== "input_audio_buffer.append") {
            const c = msg.item?.content?.[0];
            this._sentLog = this._sentLog || [];
            this._sentLog.push({ at: Date.now(), type: msg.type, event_id: msg.event_id, item: msg.item?.type,
                                 replyOpen: !!this._responseInFlight,
                                 text: (c?.text || msg.item?.output || "").slice(0, 160) || undefined });
            if (this._sentLog.length > 10) this._sentLog.shift();
        }
        this.ws.send(JSON.stringify(msg));
    }

    /** Trigger model response generation, idempotent per user turn. */
    /** Queue a context line to be delivered right before this leg's next
     *  response instead of immediately. Needed for legs with live audio
     *  input: xAI's realtime API loses text items injected BEFORE an audio
     *  turn — responses generated after the audio item can't see them (the
     *  model literally answers "I must have missed it"). Items created
     *  AFTER the audio item are seen fine, so peer-speech relays for the
     *  primary are parked here and flushed at grant time. */
    queueDeferredContext(text) {
        text = (text || "").trim();
        if (!text) return;
        this._deferredContextItems = this._deferredContextItems || [];
        this._deferredContextItems.push(text);
        if (this._deferredContextItems.length > 30) this._deferredContextItems.shift();
    }

    /** A context line naming this leg's calls that are still running, for a
     *  reply about to start without their results — or null. Each call is
     *  named once: to the model an unanswered call reads as never made, and
     *  it makes the call again. */
    _runningCallsNote() {
        const unnoted = (this.toolDispatcher?.pendingCalls?.() || [])
            .filter(([id]) => !this._waitNotedCallIds?.has(id));
        if (!unnoted.length) return null;
        for (const [id] of unnoted) this._waitNotedCallIds?.add(id);
        const names = [...new Set(unnoted.map(([, n]) => n))];
        const text = names.length === 1
            ? `Your ${names[0]} call is still running; its result arrives by itself when it is done, so there is no need to call it again.`
            : `Your ${names.join(", ")} calls are still running; their results arrive by themselves when they are done, so there is no need to call them again.`;
        return `[System] (call context) ${text}`;
    }

    _configureLiveMemory(payload) {
        this._liveMemory?.cancel();
        this._voiceLatencyTurn = null;
        this._streamingTranscription = false;
        this._liveMemoryStreaming = false;
        this._liveMemory = new LiveMemory({
            mode: payload.live_memory_mode || "off",
            cooldownSeconds: payload.live_memory_cooldown_seconds ?? 60,
            request: (body, signal) => rpc(`/api/voice/session/${payload.session_id}/live-memory`, body, { signal }),
            context: () => (this.state.messages || []).filter((m) => m.role === "user" || m.role === "assistant")
                .slice(-4).map((m) => `${m.role}: ${String(m.content || "").slice(0, 400)}`),
            diagnostic: (info) => console.debug(`[voice:${this.connId}] live memory`, info),
        });
        console.debug(`[voice:${this.connId}] live memory`, {
            reason: 'configured', mode: this._liveMemory.mode,
            cooldown_seconds: this._liveMemory.cooldownMs / 1000,
            transcription_model: this._sessionUpdate?.session?.audio?.input?.transcription?.model || null,
        });
    }

    /** Does this stop/transcript belong to an utterance already finished?
     *
     *  Only an id seen in an EARLIER turn says yes. An id we do not recognise
     *  is this turn's: the alternative — assuming any unfamiliar id is stale —
     *  skips the end of the turn, and a leg stuck in "user speaking" answers
     *  nothing afterwards. No provider promises how it numbers these. */
    _staleSpeechItem(itemId) {
        return !!itemId && itemId !== this._speechItemId && !!this._pastSpeechItemIds?.has(itemId);
    }

    _beginSpeechItem(itemId) {
        if (this._speechItemId && this._speechItemId !== itemId) {
            this._pastSpeechItemIds ??= new Set();
            this._pastSpeechItemIds.add(this._speechItemId);
            if (this._pastSpeechItemIds.size > 64) {
                this._pastSpeechItemIds.delete(this._pastSpeechItemIds.values().next().value);
            }
        }
        this._speechItemId = itemId || null;
    }

    _recordVoiceFirstAudio(responseId) {
        const turn = this._voiceLatencyTurn;
        if (!turn || turn.firstAudioAt !== null) return;
        turn.firstAudioAt = performance.now();
        turn.responseId = responseId || this._currentResponseId;
        this._logVoiceLatency();
    }

    _logVoiceLatency() {
        const turn = this._voiceLatencyTurn;
        if (!turn || turn.logged || turn.speechStoppedAt === null || turn.firstAudioAt === null) return;
        turn.logged = true;
        console.debug(`[voice:${this.connId}] live memory`, {
            reason: 'reply_latency', mode: turn.mode, input_item_id: turn.itemId, response_id: turn.responseId,
            speech_stopped_to_first_audio_ms: Math.round(turn.firstAudioAt - turn.speechStoppedAt),
            audio_before_speech_stopped: turn.firstAudioAt < turn.speechStoppedAt,
            memory_note_inserted: turn.memoryId !== null, memory_id: turn.memoryId,
            memory_context_item_id: turn.contextItemId || null,
            memory_response_refreshed: turn.refreshed,
            memory_item_acknowledged: !!turn.itemAcknowledged,
            tool_call_before_audio: !!turn.toolCallBeforeAudio,
        });
    }

    _closeLiveMemoryAtOutput() {
        if (this._bargedIn) return;
        if (this._voiceLatencyTurn) this._voiceLatencyTurn.outputStarted = true;
        // An audible/text/tool response already started: do not interrupt it
        // for memory, wait for retrieval, or carry a candidate to another turn.
        this._liveMemory?.cancel('output_started');
    }

    _refreshReplyWithLiveMemory() {
        const turn = this._voiceLatencyTurn;
        if (!turn || turn.refreshed || turn.outputStarted || !turn.committed ||
            !turn.responseStarted || this._userSpeaking || !this._responseInFlight) return false;
        const memory = this._liveMemory?.ready;
        if (!memory || this.manager.hasPeers() || this.state.compacting ||
            !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;

        // Same transport/order as silent context: cancel the automatic reply,
        // append a hidden item AFTER committed audio, then request its reply.
        // Nothing is sent during partial speech and no lookup is awaited here.
        turn.refreshed = true;
        const previousResponseId = this._currentResponseId;
        if (previousResponseId) {
            this._memoryReplacedResponses ??= new Set();
            this._memoryReplacedResponses.add(previousResponseId);
            if (this._memoryReplacedResponses.size > 128) {
                this._memoryReplacedResponses.delete(this._memoryReplacedResponses.values().next().value);
            }
        }
        this.cancelActiveResponse('live-memory-context');
        // 32 characters at most: OpenAI Realtime caps client-chosen item ids.
        const itemId = `lm_${crypto.randomUUID().replace(/-/g, "").slice(0, 29)}`;
        const note = `[System] (Automatic memory recall ${memory.memory_id})\n${memory.note}`;
        if (this.injectContextItem(note, { itemId, promptResponse: false })) {
            this._liveMemory.take();
            turn.memoryId = memory.memory_id;
            turn.contextItemId = itemId;
            // A real hidden system row, visible in History and replayed just
            // like the existing recorded context notes. Never a user utterance.
            this.recordMessage({ role: 'system', content: note, xai_item_id: itemId });
            console.info(`[voice:${this.connId}] live memory`, {
                reason: 'note_inserted', memory_id: memory.memory_id,
                input_item_id: turn.itemId, context_item_id: itemId,
                replaced_response_id: previousResponseId, note,
            });
        }
        this._maybeCreateResponse({ preserveVoiceLatency: true });
        return true;
    }

    _maybeCreateResponse({ preserveVoiceLatency = false } = {}) {
        if (this._responseInFlight || this.state.compacting ||
            !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
        // A reply just cancelled is still winding down: ask once it has
        // (cancelActiveResponse / _settleCancel).
        if (this._cancelPendingSince) {
            this._replyAfterCancel = true;
            return false;
        }
        // While a lookup is running on the user's partial speech, leave the
        // reply to server VAD rather than racing it and cancelling that lookup.
        // With no lookup to protect, a reply owed mid-speech still goes out.
        if (this._liveMemoryStreaming && this._userSpeaking) return false;
        // Manual/tool/idle replies are not the automatic spoken-turn sample.
        if (!preserveVoiceLatency) this._voiceLatencyTurn = null;
        // Manually requested replies (tools, idle nudges, typed turns) must
        // not inherit evidence prepared for an automatic spoken reply.
        this._liveMemory?.cancel();
        const note = this._runningCallsNote();
        if (note) this.queueDeferredContext(note);
        // Deliver deferred context now — after any audio item from the turn
        // that triggered this grant, where the model can actually see it.
        if (this._deferredContextItems?.length
            && this.ws && this.ws.readyState === WebSocket.OPEN) {
            console.debug(`[voice:${this.connId}] flushing ${this._deferredContextItems.length} deferred context item(s) pre-response`);
            for (const text of this._deferredContextItems) {
                this._sendWs({
                    type: "conversation.item.create",
                    item: { type: "message", role: "user",
                            content: [{ type: "input_text", text }] },
                });
            }
            this._deferredContextItems = [];
        }
        this._responseInFlight = true;
        this.state.thinking = true;  // gap until the next audio/transcript chunk arrives
        console.debug(`[voice:${this.connId}] → response.create`);
        // OpenAI renamed `modalities` (output_modalities, one of text/audio)
        // and rejects the old name; the session already says audio.
        this._sendWs(this._protocol === "openai" ? { type: "response.create" }
            : { type: "response.create", response: { modalities: ["text", "audio"] } });
        return true;
    }

    /** Public wrapper for the turn director: ask this agent to take the
     *  floor and generate a spoken reply from its current context. */
    requestResponse() {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
        if (this.state.compacting) return false;
        return this._maybeCreateResponse();
    }

    /** Cancel the response currently being generated/played (if any) and
     *  suppress its remaining audio/transcript deltas. Used by the manager
     *  when routing a turn to a different agent, and by sendText. */
    cancelActiveResponse(reason = "cancel") {
        const hadResponse = this._responseInFlight;
        const audioActive = this._assistantAudioActive();
        if (!hadResponse && !audioActive) return;
        // Deliberately NO response_id: passing one raced xAI's own
        // response lifecycle — by the time the cancel landed the id was
        // often stale ("Response ID … does not match current response").
        // A bare cancel kills whatever is currently in progress, which
        // is exactly the intent here: this leg stops talking now. Sent for
        // a finished reply's playing tail too: xAI answers "no active
        // response" (benign), and the voice pipeline trims the reply to
        // what was heard.
        console.debug(`[voice:${this.connId}] → response.cancel (${reason})`, this._currentResponseId);
        this._sendWs({ type: "response.cancel" });
        this._stopAssistantAudio();
        this.avatarApi?.setSpeakingIntensity?.(0);
        this._responseInFlight = false;
        this._currentResponseId = null;
        this._assistantTranscriptInProgress = "";
        this._pendingToolReply = false;
        this._nextResponseIsToolReply = false;
        this._owedContextResponse = false;
        this.state.thinking = false;
        this.avatarApi?.setConversationState?.({ thinking: false });
        // Suppress stragglers until the next response.created.
        this._bargedIn = true;
        // The provider still has that reply until its response.done: a new
        // response.create before then is refused ("already has an active
        // response") and the note it was for goes unanswered. Hold it.
        if (hadResponse) {
            const since = this._cancelPendingSince = Date.now();
            setTimeout(() => { if (this._cancelPendingSince === since) this._settleCancel(); }, CANCEL_SETTLE_MS);
        }
    }

    /** The cancelled reply is over: send the reply held back meanwhile. */
    _settleCancel() {
        this._cancelPendingSince = 0;
        if (!this._replyAfterCancel) return;
        this._replyAfterCancel = false;
        this._maybeCreateResponse();
    }

    /** A game wants the next move now (Neuro "high" priority): the line this
     *  leg owes or is saying about its LAST game move is stale, so drop it
     *  before it starts, or cut it (its playing tail included). midSpeech
     *  false ("medium") only drops it. Anything else - an answer to the user
     *  above all - is left alone. Returns whether it dropped or cut something. */
    cutGameReply(reason = "game: next move", { midSpeech = true } = {}) {
        if (this._pendingToolReply && this._gameReplyOwed) {
            this._pendingToolReply = false;
            this._gameReplyOwed = false;
            this._gameHoldUntil = 0;
            console.debug(`[voice:${this.connId}] game commentary dropped before it started (${reason})`);
            return true;
        }
        if (midSpeech && this._responseIsGameReply && (this._responseInFlight || this._assistantAudioActive())) {
            this.cancelActiveResponse(reason);
            return true;
        }
        return false;
    }

    /** The next reply is asked for by a game's move note (voice_service):
     *  game commentary, unless the user takes the turn first. */
    markNextReplyFromGame() {
        this._nextResponseIsGameNote = true;
        this._gameNoteInterrupted = false;   // this note asks for the move itself
    }

    /** React to a context note that landed mid-reply. Deferred rather than
     *  dropped: an event worth speaking about (the game-side self finished
     *  its task, died, or hit a wall) must not be silently swallowed just
     *  because the companion happened to be talking when it arrived. */
    _flushOwedContextResponse() {
        if (!this._owedContextResponse) return;
        // A tool reply already owes speech, and the note is in context —
        // that reply will cover it. Don't stack two responses.
        if (this._pendingToolReply || this._toolReplyStarting) {
            this._owedContextResponse = false;
            return;
        }
        // Let any tail audio drain, then speak — unless the user took the
        // floor in the meantime.
        setTimeout(() => {
            if (!this._owedContextResponse) return;
            this._owedContextResponse = false;
            // Not into a socket a compaction swap is closing.
            if (this._userSpeaking || this._bargedIn || this._sessionEnded || this._responseInFlight
                || this.state.compacting) return;
            if (this.state.status !== "live") return;
            if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
            console.debug(`[voice:${this.connId}] → response.create (deferred context note)`);
            this._maybeCreateResponse();
        }, 250);
    }

    /** Send the post-tool-call follow-up response — but only once BOTH
     *  preconditions hold: (1) the originating response fully completed,
     *  and (2) every tool's function_call_output has been submitted.
     *  See the original singleton for the full rationale (mirrors LiveKit's
     *  and Pipecat's one-reply-per-tool-round gating). */
    /** OpenAI's per-minute token limit refused a reply (its account tier:
     *  40,000 tokens a minute on tier 1, and every reply resends the whole
     *  conversation). The turn would otherwise go unanswered: wait the time
     *  OpenAI names ("try again in 10.689s"), then reply — unless the user
     *  has spoken since, whose turn then gets the reply instead. */
    _retryAfterRateLimit(message) {
        const wait = parseFloat(/try again in ([\d.]+)\s*s/i.exec(message)?.[1]) || 10;
        const speechTurn = this._speechTurnRevision;
        clearTimeout(this._rateLimitTimer);
        this._rateLimitTimer = setTimeout(() => {
            if (this._sessionEnded || this._userSpeaking || this._responseInFlight
                || speechTurn !== this._speechTurnRevision) return;
            console.info(`[voice:${this.connId}] → response.create (after rate limit)`);
            this._maybeCreateResponse();
        }, Math.ceil(wait * 1000) + 500);
        if (!this._rateLimitNoticeShown) {
            // Once per call: the reason is the account, not this turn.
            this._rateLimitNoticeShown = true;
            this.env.services.notification?.add?.(
                _t("OpenAI's per-minute token limit for your account was reached, so this reply waits %s s. "
                    + "Each reply resends the whole conversation; OpenAI raises the limit as your account's usage tier goes up.",
                    Math.ceil(wait)),
                { type: "warning" },
            );
        }
    }

    async _maybeCreateToolReply() {
        if (!this._pendingToolReply) return;
        // Wait for the floor, but stay owed: a slow tool the user talked over
        // still has a result to deliver, and response.done retries this.
        if (this._userSpeaking) return;
        if (this._responseInFlight) return;             // originating response still streaming
        if (this.toolDispatcher?.hasPending()) return;  // tool outputs still in flight
        // Rapid play (voice_service): the line on the companion's own move
        // waits a moment; a quick next move drops it (cutGameReply), a pause
        // lets it out.
        if (this._gameReplyOwed && this.manager?.gamesRapid) {
            if (!this._gameHoldUntil) {
                this._gameHoldUntil = Date.now() + GAME_RAPID_MS;
                setTimeout(() => this._maybeCreateToolReply(), GAME_RAPID_MS);
            }
            if (Date.now() < this._gameHoldUntil) return;
        }
        this._pendingToolReply = false;                 // claim it (idempotent vs. the racing caller)
        // Bridge flag: from the claim until response.create fires (or we
        // bail), this leg still "owes speech". Without it there's a silent
        // window — pendingToolReply already false, responseInFlight not yet
        // true, audio drained — where the manager's _waitForPlayoutEnd sees
        // an idle leg and grants another agent the floor (e.g. a freshly
        // joined companion's greeting), only for this post-tool reply to
        // land right on top of it.
        this._toolReplyStarting = true;
        const speechTurn = this._speechTurnRevision;
        try {
            // Let the announcement audio ("one sec, let me check…") finish
            // before the answer so the two audio streams don't overlap.
            await this._waitForAudioPlayback();
            // Barge-in and a closed session abandon the reply, as they always
            // have. Speech that merely started while the audio drained does
            // not: re-arm so the result lands once the floor is free again.
            if (this._bargedIn || this._sessionEnded) return;
            if (this._userSpeaking || speechTurn !== this._speechTurnRevision) {
                this._pendingToolReply = true;
                return;
            }
            console.debug(`[voice:${this.connId}] → response.create (post-tool)`);
            // Marks the reply this creates as a follow-up (see response.done's
            // end_turn check). Only when it will actually send — a reply
            // already in flight means someone else's turn, not ours.
            if (!this._responseInFlight) this._nextResponseIsToolReply = true;
            // Sets _responseInFlight synchronously, so the owes-speech state
            // stays continuous when the finally clears the bridge flag.
            this._maybeCreateResponse();
        } finally {
            this._toolReplyStarting = false;
        }
    }

    /** A repeat of a call this reply already made: answered without running
     *  (an unanswered call reads as never made). Not stopped: xAI sends a
     *  reply's calls together once it has written them all (measured live
     *  2026-10-13: five in the same instant, a cancel sent after the second
     *  still ended "completed"), so there is nothing left to stop. */
    _answerRepeatedCall(callId, name) {
        const result = {
            ok: false,
            status: "repeat_not_run",
            note: "You already made this exact call in this reply, so this copy was not run. The first call's result comes back by itself.",
        };
        this._sendWs({
            type: "conversation.item.create",
            item: { type: "function_call_output", call_id: callId, output: JSON.stringify(result) },
        });
        if (!SILENT_BROWSER_TOOLS.has(name)) {
            this._appendMessage({
                role: "tool_result",
                content: JSON.stringify(result),
                tool_name: name,
                tool_result_json: JSON.stringify(result),
                xai_call_id: callId,
            });
        }
        console.warn(`[voice:${this.connId}] reply repeated its ${name} call - not run`, this._currentResponseId);
    }

    /** Dispatch a single function call to the browser tool dispatcher and
     *  echo tool_call / tool_result messages into the transcript.
     *
     *  Server-side xAI tools (web_search, x_search) are surfaced as
     *  function_call events even though xAI fulfils them itself — we must
     *  NOT send a function_call_output for those. */
    _handleFunctionCall(callId, name, argumentsJson, ids = {}) {
        if (!callId || !name) {
            console.warn(`[voice:${this.connId}] dropping malformed function call`, { callId, name, argumentsJson });
            return;
        }
        if (!this._dispatchedCallIds) this._dispatchedCallIds = new Set();
        this._dispatchedCallIds.add(callId);
        this.manager.coach?.noteTool(this, name, argumentsJson);
        this.state.thinking = true;  // hide the freeze gap during execute + audio drain
        if (!SILENT_BROWSER_TOOLS.has(name)) {
            this._appendMessage({
                role: "tool_call",
                content: `${name}(${argumentsJson})`,
                tool_name: name,
                tool_arguments_json: argumentsJson,
                xai_item_id: ids.itemId || null,
                xai_call_id: callId,
                xai_previous_item_id: ids.previousItemId || null,
            });
        }
        if (XAI_SERVER_SIDE_TOOLS.has(name)) {
            // xAI runs the search itself and feeds the result back into its
            // own response stream - usually; see _searchedInResponse at
            // response.done.
            this._searchedInResponse = true;
            return;
        }
        // A reply that makes the same call twice, arguments and all, is
        // stuck repeating itself: one reply (2026-10-13) sent the same
        // create_video 96 times, and no result can reach the model mid-reply
        // to stop it. Only the first runs.
        const callKey = `${name}:${argumentsJson}`;
        if (!this._callKeysInResponse) this._callKeysInResponse = new Set();
        if (this._callKeysInResponse.has(callKey)) {
            this._answerRepeatedCall(callId, name);
            return;
        }
        this._callKeysInResponse.add(callKey);
        // This turn now owes a follow-up response.create once the tool
        // round-trip completes — unless this call ends the turn (end_turn,
        // see END_TURN_TOOLS).
        let endTurn = END_TURN_TOOLS.has(name) && endsTurn(argumentsJson);
        // continue_after_beat exists for the follow-up this earns. Past
        // CONTINUE_MAX_IN_A_ROW since the user last spoke or typed, it ends
        // the turn instead (the tool description says so).
        if (name === "continue_after_beat") {
            this._continueStreak = (this._continueStreak || 0) + 1;
            if (this._continueStreak > CONTINUE_MAX_IN_A_ROW) endTurn = true;
        }
        // A repeat end_call while the call is already hanging up owes no
        // reply: the first one's goodbye is the last line.
        const repeatEndCall = name === "end_call" && !!this.manager?.endingCall;
        if (endTurn) this._endTurnInResponse = true;   // checked at response.done
        else if (!repeatEndCall) this._pendingToolReply = true;
        // The follow-up a move earns in a game-asked reply is commentary on
        // that move: a game asking for the next one with "high" priority may
        // cut it (cutGameReply). In a turn the user started it may be their
        // answer, so it stays theirs.
        if (name === "game_action" && !endTurn && this._responseFromGame) this._gameReplyOwed = true;
        if (name === "game_action") { this._gameMovedInResponse = true; this._gameNoteInterrupted = false; }
        const responseAtCall = this._currentResponseId;
        const speechAtCall = this._speechTurnRevision;
        const dispatcherAtCall = this.toolDispatcher;   // a new call gets a new one
        this.toolDispatcher
            ?.dispatch({ callId, name, argumentsJson, responseId: responseAtCall })
            .then((result) => {
                try {
                    console.debug(`[voice:${this.connId}] tool result`, name, "→", result);
                    // When the companion's move landed: rapid play is timed
                    // from here to the user's answer (voice_service). A
                    // refused move's follow-up is the retry, not commentary:
                    // never held or cut.
                    if (name === "game_action" && result?.ok) this._lastGameMoveAt = Date.now();
                    else if (name === "game_action") this._gameReplyOwed = false;
                    if (!SILENT_BROWSER_TOOLS.has(name)) {
                        this._appendMessage({
                            role: "tool_result",
                            content: JSON.stringify(result),
                            tool_name: name,
                            tool_result_json: JSON.stringify(result),
                            xai_call_id: callId,
                        });
                    }
                } catch (e) {
                    console.error(`[voice:${this.connId}] post-dispatch handling failed for`, name, e);
                }
                // end_turn assumed the call would land. When it didn't (a
                // memory refused, an unknown gesture) the follow-up is owed
                // after all, so the model can deal with it — but only while
                // it is still the same turn: once the user has spoken or a
                // new reply has started, that turn covers it.
                if (endTurn && (result?.ok === false || result?.error)
                    && !this._bargedIn && this._currentResponseId === responseAtCall) {
                    this._pendingToolReply = true;
                }
                // The user spoke while this ran: speech_started dropped the
                // owed follow-up, and whatever reply their turn got couldn't
                // see the result, so the result gets a reply of its own the
                // moment it lands — a new background still gets its reaction.
                // That holds when their turn got no reply at all, too.
                // Same call only (a result from a call since hung up is not
                // this one's to answer), and the primary only: peer replies
                // are the turn director's to grant.
                this._waitNotedCallIds?.delete(callId);
                if (!endTurn && !repeatEndCall && this.toolDispatcher === dispatcherAtCall
                    && this.manager?.primary === this
                    && ((this._currentResponseId && this._currentResponseId !== responseAtCall)
                        || this._speechTurnRevision !== speechAtCall)) {
                    this._pendingToolReply = true;
                }
                this._maybeCreateToolReply();
            })
            .catch((e) => {
                console.error(`[voice:${this.connId}] dispatch promise rejected for`, name, e);
                this._waitNotedCallIds?.delete(callId);
                this._maybeCreateToolReply();
            });
    }

    /** Resolve once the assistant's queued audio has finished playing (or
     *  after at most 10s as a safety net against a stalled chunk). */
    _waitForAudioPlayback() {
        return new Promise((resolve) => {
            const deadline = Date.now() + 10000;
            const check = () => {
                if (!this._assistantAudioActive()) {
                    resolve();
                    return;
                }
                if (Date.now() >= deadline) {
                    resolve();
                    return;
                }
                setTimeout(check, 100);
            };
            check();
        });
    }

    /** Cumulative-transcript guard. After a response.cancel (turn routed to
     *  another agent, typed-input interrupt), xAI has been observed to keep
     *  the user's input item open and re-emit `completed` on a later
     *  utterance with ALL prior speech prefixed — sometimes spanning several
     *  earlier turns. Without stripping, the visible transcript snowballs,
     *  duplicate rows persist (and replay on resume), and turn routing keeps
     *  matching the FIRST name ever addressed instead of the new speech.
     *
     *  The re-transcription is NOT stable across emissions — wording,
     *  spelling and punctuation drift ("favorite" → "favourite",
     *  "Rex's." → "Rex's coat") — so an exact prefix compare alone misses.
     *  Two layers:
     *    1. Restated: the previous raw emission, re-heard, opening this one
     *       (restatedPrefixEnd). Measured live: xAI transcribes all speech
     *       since the leg's last completed reply, so the previous emission is
     *       exactly what gets restated; the reference resets when a reply
     *       completes (response.done), where xAI resets.
     *    2. Fuzzy, also only while no reply has completed since the previous
     *       emission: word-align the new transcript against the concatenation
     *       of recent user rows from THIS socket (replayed history can't
     *       re-emit) and strip every fully-matched row — every word of the
     *       row must match, within the spelling drift below. A different
     *       word means different speech: "Can you point at the camera" is
     *       not a replay of "Can you shoot at the camera". Only engaged when at least
     *       MIN_STRIP_WORDS words match, so a user genuinely repeating a
     *       short phrase ("yes", "do it") is never swallowed.
     *
     *  Returns the genuinely-new speech, or "" if the whole emission is a
     *  replay of known speech. */
    _extractNewUserSpeech(transcript) {
        const prev = this._lastUserTranscriptText;
        this._lastUserTranscriptText = transcript;
        // No earlier emission since the last reply (or the socket opened):
        // xAI starts afresh, so a repeat of an earlier row is new speech.
        if (!prev) return transcript;
        if (transcript === prev) return "";  // pure duplicate re-emission
        const start = restatedPrefixEnd(prev, transcript);
        if (start) {
            const rest = transcript.split(/\s+/).filter(Boolean).slice(start).join(" ");
            if (!rest) console.warn(`[voice:${this.connId}] dropped re-transcribed user speech`);
            return rest;
        }
        const MIN_STRIP_WORDS = 4;
        const rawWords = transcript.split(/\s+/).filter(Boolean);
        // Normalized words plus a map back to their raw index, so the strip
        // point survives punctuation-only tokens being dropped.
        const newNorm = [];
        const newRawIdx = [];
        rawWords.forEach((w, idx) => {
            const n = normWord(w);
            if (n) {
                newNorm.push(n);
                newRawIdx.push(idx);
            }
        });
        if (newNorm.length < MIN_STRIP_WORDS) return transcript;
        const rows = this.state.messages
            .filter((m) => m.role === "user" && !m.replayed && m.content)
            .slice(-8)
            .map((m) => m.content.split(/\s+/).map(normWord).filter(Boolean))
            .filter((r) => r.length);
        // A row only matches when every word does (wordsMatch allows the
        // re-transcription's spelling drift).
        // The re-emission starts at some earlier utterance boundary — try
        // each starting row, greedily consume consecutive matching rows,
        // and keep the alignment that explains the most leading words.
        let best = 0;
        for (let i = 0; i < rows.length; i++) {
            let pos = 0;
            for (let j = i; j < rows.length; j++) {
                const row = rows[j];
                if (pos + row.length > newNorm.length) break;
                let hits = 0;
                for (let k = 0; k < row.length; k++) {
                    if (wordsMatch(newNorm[pos + k], row[k])) hits++;
                }
                if (hits < row.length) break;
                pos += row.length;
            }
            if (pos > best) best = pos;
        }
        if (best < MIN_STRIP_WORDS) return transcript;
        if (best >= newNorm.length) {
            console.warn(`[voice:${this.connId}] dropped fully re-emitted user transcript (${best} words)`);
            return "";
        }
        console.warn(`[voice:${this.connId}] stripped ${best} re-emitted words from user transcript`);
        return rawWords.slice(newRawIdx[best]).join(" ").trim();
    }

    /** Append an assistant line + run the relay hook. Shared by the normal
     *  transcript.done path, the response.done recovery net, and the
     *  deferred-order flush below. */
    _appendAssistantFinal(text, grounding = null, filtered = null) {
        this._assistantFinalAppended = true;
        this._appendMessage({ role: "assistant", content: text, ...(grounding ? { grounding } : {}),
                              ...(filtered ? { filtered } : {}) });
        // Manager hook: relay to other call legs + run the turn director
        // (agent-to-agent flow). No-op in a solo call.
        try { this.manager.onAgentFinalTranscript(this, text); } catch (e) {
            console.error(`[voice:${this.connId}] onAgentFinalTranscript failed`, e);
        }
    }

    /** Hold an assistant final while a user utterance's transcription is
     *  still pending, so rows persist in conversational order (the user's
     *  words, then the reply) even when transcription finishes after the
     *  reply. A timeout releases the hold — worst case the order is off,
     *  but nothing is ever lost. `responseId`: the reply the line belongs
     *  to, whose search suggestions (rexclaw.grounding) go on its row —
     *  taken now, so a held line keeps its own. The reply filter's cut
     *  lines (rexclaw.filtered) travel the same way. */
    _deferOrAppendAssistantFinal(text, responseId = null) {
        const grounding = (responseId && this._groundingByResponse?.get(responseId)) || null;
        if (grounding) this._groundingByResponse.delete(responseId);
        const filtered = (responseId && this._filteredByResponse?.get(responseId)) || null;
        if (filtered) this._filteredByResponse.delete(responseId);
        const since = this._awaitingUserTranscript;
        if (since && (Date.now() - since) < AWAIT_USER_TRANSCRIPT_MS) {
            (this._deferredAssistantFinals ??= []).push({ text, grounding, filtered });
            this._assistantFinalAppended = true; // claimed — the recovery net must not double-append
            if (!this._deferredFinalsTimer) {
                this._deferredFinalsTimer = setTimeout(() => {
                    console.warn(`[voice:${this.connId}] user transcript never arrived — `
                        + `flushing held assistant line(s)`);
                    this._awaitingUserTranscript = null;
                    this._flushDeferredAssistantFinals();
                }, AWAIT_USER_TRANSCRIPT_MS);
            }
            return;
        }
        this._appendAssistantFinal(text, grounding, filtered);
    }

    _flushDeferredAssistantFinals() {
        if (this._deferredFinalsTimer) {
            clearTimeout(this._deferredFinalsTimer);
            this._deferredFinalsTimer = null;
        }
        const held = this._deferredAssistantFinals;
        if (!held?.length) return;
        this._deferredAssistantFinals = [];
        for (const { text, grounding, filtered } of held) this._appendAssistantFinal(text, grounding, filtered);
    }

    _appendMessage(msg) {
        // In a group call, stamp assistant rows with this agent's name so the
        // transcript can label who said what (solo calls skip the label).
        if (msg.role === "assistant" && this.agentName && this.manager?.hasPeers?.()) {
            msg = { ...msg, speaker: this.agentName };
        }
        // Peer tool activity is otherwise invisible in the call transcript:
        // peer rows persist to the PEER's own session, and the manager only
        // mirrors speech. Display-mirror tool_call/tool_result rows into the
        // shared transcript too, so a peer's remember/recall/imagine shows
        // up exactly like the primary's.
        if (this.role === "peer" && this.manager?.state
            && (msg.role === "tool_call" || msg.role === "tool_result")) {
            this.manager.closeUserRows?.();
            this.manager.state.messages.push({
                ...msg,
                speaker: this.agentName || undefined,
                sequence: this.manager.state.messages.length + 1,
                mirrored: true,
            });
        }
        this.state.messages.push({
            ...msg,
            sequence: this.state.messages.length + 1,
        });
        // A user row stays open until anything else is said after it, so
        // the rest of a sentence a pause cut short can still join it (see
        // the final transcript handler). The debounced flush holds it back
        // while it is open.
        this._openUserRow = msg.role === "user" ? {
            msg, view: this.state.messages.at(-1),
            openedAt: Date.now(), until: Date.now() + AWAIT_USER_TRANSCRIPT_MS,
        } : null;
        // Spoken and typed turns both land here (set_emotion's repeat note).
        if (msg.role === "user") this.toolDispatcher?.noteUserTurn?.();
        this._pendingAppendQueue.push(msg);
        if (!this._appendFlushTimer) {
            this._appendFlushTimer = setTimeout(() => this._flushAppendQueue({ holdOpenUserRow: true }), 1500);
        }
    }

    /** Persist a conversation row to this leg's session record WITHOUT
     *  touching the visible transcript or the live xAI context. The manager
     *  uses this to mirror the OTHER participants' turns (and call-management
     *  notes) into every leg's session, so each agent's stored history holds
     *  the FULL group conversation, not just its own lines. Rows ride the
     *  same debounced /append queue as _appendMessage, so ordering against
     *  the leg's own rows is preserved and compaction replay picks them up
     *  from the DB naturally. `holdOpen` keeps a relayed user row open like
     *  the primary's own, so the rest of a sentence a pause cut short can
     *  still join it (reviseHeldUserRow). */
    recordMessage(msg, { holdOpen = false } = {}) {
        if (!this.state.sessionId || this._sessionEnded) return;
        this._pendingAppendQueue.push(msg);
        if (holdOpen) {
            this._openUserRow = { msg, view: null, openedAt: Date.now(), until: Date.now() + AWAIT_USER_TRANSCRIPT_MS };
        }
        if (!this._appendFlushTimer) {
            this._appendFlushTimer = setTimeout(() => this._flushAppendQueue({ holdOpenUserRow: true }), 1500);
        }
    }

    /** Group call: the primary joined the user's pause-split sentence into
     *  one row — give this leg's held copy the same words. False when the
     *  copy is gone (already saved, or someone spoke since). */
    reviseHeldUserRow(content) {
        const open = this._openUserRow;
        if (!open || open.view || !this._pendingAppendQueue.includes(open.msg)) return false;
        open.msg.content = content;
        open.until = Date.now() + AWAIT_USER_TRANSCRIPT_MS;
        return true;
    }

    /** Someone else spoke in a group call: the open user row is finished. */
    closeUserRow() {
        this._openUserRow = null;
    }

    async _flushAppendQueue(opts) {
        this._appendFlushTimer = null;
        // Serialize flushes: the debounce timer can fire while a previous
        // /append RPC is still awaiting, and parallel appends race the
        // server's per-session sequence assignment (stored order gets
        // scrambled). Chain onto the in-flight flush instead; it drains
        // whatever accumulated once it's our turn.
        const prev = this._appendFlushInFlight;
        const run = (prev || Promise.resolve())
            .catch(() => { /* prior flush already logged its failure */ })
            .then(() => this._doFlushAppendQueue(opts));
        this._appendFlushInFlight = run;
        try {
            await run;
        } finally {
            if (this._appendFlushInFlight === run) this._appendFlushInFlight = null;
        }
    }

    async _doFlushAppendQueue({ holdOpenUserRow = false } = {}) {
        if (!this.state.sessionId || !this._pendingAppendQueue.length) return;
        // The open user row waits while the user is still talking or its
        // hold runs, never past USER_ROW_MAX_OPEN_MS. Rows queued after it
        // go now; they are hidden notes, not something said after it.
        const open = this._openUserRow;
        const now = Date.now();
        const held = holdOpenUserRow && open && this._pendingAppendQueue.includes(open.msg)
            && (now < open.until || this._userSpeaking) && now - open.openedAt < USER_ROW_MAX_OPEN_MS
            ? open.msg : null;
        const messages = this._pendingAppendQueue.filter((m) => m !== held);
        this._pendingAppendQueue = held ? [held] : [];
        if (held && !this._appendFlushTimer) {
            this._appendFlushTimer = setTimeout(() => this._flushAppendQueue({ holdOpenUserRow: true }), 1500);
        }
        if (!messages.length) return;
        try {
            const resp = await rpc(`/api/voice/session/${this.state.sessionId}/append`, {
                messages,
                // Running session totals (cumulative, not deltas). Server
                // takes the max so retries are idempotent.
                total_input_tokens: this._runningTokens.input,
                total_output_tokens: this._runningTokens.output,
                // Not once a summary is owed: until the swap this socket
                // still sends the whole old conversation, and the server
                // takes the first size reported after a summary as what
                // summarising can't shrink (setups.context_full).
                ...(this._lastRequestTokens && !this._compactionPending && !this._compacting
                    ? { context_tokens: this._lastRequestTokens } : {}),
            });
            // Server flagged the session for mid-session compaction.
            if (resp && resp.needs_compaction) {
                this._compactionPending = true;
                // Front-load the summary generation in the background while
                // the conversation keeps flowing.
                if (!this._compactionPromise && !this._compactionRollupReady) {
                    this._compactionPromise = this._beginBackgroundCompaction();
                }
                this._maybeRunCompaction();
            }
            // Daily token cap signals from the server-side accrual.
            if (resp?.cap_exceeded) {
                this.env.services.notification?.add?.(
                    _t("Daily voice token allowance reached. Ending session."),
                    { type: "warning", sticky: true }
                );
                this.end("cap_exceeded");
                return;
            }
            if (resp?.cap_warning && !this.state.tokenCapWarningShown) {
                this.state.tokenCapWarningShown = true;
                this.env.services.notification?.add?.(
                    _t("You're approaching your daily voice token allowance."),
                    { type: "info" }
                );
            }
        } catch (e) {
            console.warn(`[voice:${this.connId}] append failed, will retry on next flush`, e);
            // Re-queue messages so we don't lose them.
            this._pendingAppendQueue.unshift(...messages);
        }
    }

    /** Phase 1 of compaction: fire /compact in the background while the
     *  user keeps talking, so the eventual WS restart is fast (no LLM call
     *  inside the user-visible window). */
    async _beginBackgroundCompaction() {
        const sessionId = this.state.sessionId;
        if (!sessionId) return null;
        // Visible from the moment the summary starts until the restart
        // applies it — a big rollup can take minutes to stream, and the
        // budget pill sitting over the limit with no sign of life read as
        // "not compacting".
        this.state.summarizing = true;
        try {
            const result = await rpc(`/api/voice/session/${sessionId}/compact`, {});
            if (!result || !result.compacted) {
                console.debug(`[voice:${this.connId}] background compaction skipped:`, result?.reason || "unknown");
                if (result?.reason === "nothing_absorbed" ||
                    result?.reason === "no_pending_summary" ||
                    result?.reason === "session_not_active") {
                    this._compactionPending = false;
                }
                this._compactionPromise = null;
                this.state.summarizing = false;
                return result;
            }
            console.debug(`[voice:${this.connId}] background compaction ready (rollup id`, result.rollup_id +
                ") — awaiting safe restart window");
            // The call ended or restarted while the summary ran (end() and
            // start() clear _compactionPending), so nothing waits for this
            // rollup now. Marking it ready anyway would leave the flag stale
            // for the next call, which would then count as waiting for a
            // swap (holding idle events) with no fresh summary behind it.
            if (!this._compactionPending || this.state.sessionId !== sessionId) return result;
            this._compactionRollupReady = true;
            // A fresh wait for a free moment (see _maybeRunCompaction).
            this._compactionHeldBy = null;
            this._compactionFloorHoldSince = null;
            this._compactionFloorOverridden = false;
            this._compactionToolHoldSince = null;
            this._maybeRunCompaction();
            return result;
        } catch (e) {
            console.warn(`[voice:${this.connId}] background compaction failed:`, e);
            this._compactionPromise = null;
            this.state.summarizing = false;
            return null;
        }
    }

    /** Phase 2 of compaction: do the WS restart at the first free moment
     *  once the rollup is ready. Only someone holding the floor delays it
     *  (_compactionHold). While it waits, idle events start nothing new
     *  (compactionWaiting), and it re-checks every COMPACTION_RECHECK_MS on
     *  top of the instant triggers (response.done, audio drained, rollup
     *  ready), so the first free moment is never missed. */
    _maybeRunCompaction() {
        if (!this._compactionPending) return;
        if (!this._compactionRollupReady) return;
        if (this._compacting) return;
        const hold = this._compactionHold();
        if (hold) {
            if (hold !== this._compactionHeldBy) {
                this._compactionHeldBy = hold;
                console.debug(`[voice:${this.connId}] compaction ready — waiting (${hold})`);
            }
            this._scheduleCompactionRecheck();
            return;
        }
        this._compactionHeldBy = null;
        this._compacting = true;
        this._compactionPending = false;
        // Lock input ONLY for the brief restart window.
        this.state.compacting = true;
        this._restartForCompaction()
            .catch((e) => {
                console.warn(`[voice:${this.connId}] compaction restart failed:`, e);
                this._compactionPending = true;
            })
            .finally(() => {
                this._compacting = false;
                this._compactionPromise = null;
                this._compactionRollupReady = false;
                this.state.compacting = false;
                this.state.summarizing = false;
            });
    }

    /** A finished summary is waiting for its swap. Idle events start
     *  nothing new while this is true (lib/idle_events.js), so the swap
     *  goes first. */
    get compactionWaiting() {
        return this._compactionPending && this._compactionRollupReady && !this._compacting;
    }

    /** Why the swap can't run yet, or null once the floor is free.
     *  Call-wide: while it runs this leg drops mic audio and relayed lines,
     *  so it waits for everyone on the call. */
    _compactionHold() {
        const conns = [...this.manager.connections.values()];
        // The tool clock runs whatever else holds the swap: it measures how
        // long a tool round has been going while the summary waited, and
        // restarts once none is.
        const toolRunning = conns.some((c) => !c.isTerminal
            && (c._pendingToolReply || c.toolDispatcher?.hasPending?.()));
        if (!toolRunning) this._compactionToolHoldSince = null;
        else this._compactionToolHoldSince ??= Date.now();

        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return "connection not open";
        // One swap at a time. Checked before the terminal skip: a leg
        // mid-swap passes through "ended".
        if (conns.some((c) => c !== this && c._compacting)) return "another companion's swap";
        // Floor clock: same shape as the tool clock above.
        const floor = this._floorHold(conns);
        if (!floor) {
            this._compactionFloorHoldSince = null;
            this._compactionFloorOverridden = false;
        } else {
            this._compactionFloorHoldSince ??= Date.now();
            if (Date.now() - this._compactionFloorHoldSince < COMPACTION_FLOOR_WAIT_MS) return floor;
            if (!this._compactionFloorOverridden) {
                this._compactionFloorOverridden = true;
                console.warn(`[voice:${this.connId}] floor held ("${floor}") for `
                    + `${COMPACTION_FLOOR_WAIT_MS / 60000} min without a break — `
                    + `applying the compaction anyway`);
            }
        }
        if (toolRunning) {
            // A running tool's result would be lost across the reconnect.
            if (Date.now() - this._compactionToolHoldSince < COMPACTION_TOOL_WAIT_MS) return "tool running";
            console.warn(`[voice:${this.connId}] a tool is still running after `
                + `${COMPACTION_TOOL_WAIT_MS / 60000} min — applying the compaction anyway`);
        }
        return null;
    }

    /** Who holds the floor on the call, or null. */
    _floorHold(conns) {
        for (const c of conns) {
            if (c.isTerminal) continue;
            // Muted, nothing the user says reaches the call — and muting
            // mid-sentence leaves the flag set with no speech_stopped to come.
            if (c._userSpeaking && !c.state.muted) return "user speaking";
            if (c._userTranscriptPending()) return "user transcript pending";
            // _owedContextResponse: a reaction is about to be asked for
            // (_flushOwedContextResponse's timer). _replyAfterCancel: a reply
            // waits for a cancel to settle (a live memory refresh) - swapping
            // then drops it with the old socket and the user goes unanswered.
            if (c._responseInFlight || c._assistantAudioActive() || c._toolReplyStarting
                || c._owedContextResponse || c._replyAfterCancel) {
                return "companion speaking";
            }
        }
        // Chat already taken from the pool, a reply about to be asked for.
        if (this.manager.idleEvents?._firing) return "idle event sending";
        return null;
    }

    /** The user's last words are still being transcribed (bounded by
     *  AWAIT_USER_TRANSCRIPT_MS), or an assistant line is held back waiting
     *  for them. Swapping now would lose the late transcript with the old
     *  socket and leave the held line out of the rebuilt context. */
    _userTranscriptPending() {
        const since = this._awaitingUserTranscript;
        if (since && Date.now() - since < AWAIT_USER_TRANSCRIPT_MS) return true;
        return !!this._deferredAssistantFinals?.length;
    }

    _scheduleCompactionRecheck() {
        if (this._compactionRecheckTimer) return;
        this._compactionRecheckTimer = setTimeout(() => {
            this._compactionRecheckTimer = null;
            this._maybeRunCompaction();
        }, COMPACTION_RECHECK_MS);
    }

    /** Restart-on-compaction: close the current WebSocket without ending
     *  the session record, then call start() in resume mode. See the
     *  original singleton for why this beats in-place item.delete. */
    async _restartForCompaction() {
        const sessionId = this.state.sessionId;
        const agentId = this.lastAgentId || this.state.agentId;
        if (!sessionId || !agentId) {
            console.warn(`[voice:${this.connId}] compaction restart aborted: missing session or agent id`);
            return;
        }
        console.debug(`[voice:${this.connId}] applying compacted context — restarting WS`);

        // Preserve mute state so the user's mic preference survives.
        const savedMuted = this.state.muted;

        await this._closeWsOnly();
        await this.start(agentId, sessionId, true, { contextSwap: true });
        this.state.muted = savedMuted;
    }

    /** The socket died mid-call (1006, see _onWsClose): reconnect the way
     *  the compaction swap does — rows flushed, then start() in resume mode,
     *  which keeps the transcript, rebuilds the live context from the
     *  session record and doesn't greet again. Words said as it dropped are
     *  lost. If the reopen fails, start() reports it like any failed call. */
    async _reconnectAfterDrop({ expired = false } = {}) {
        if (!expired) this._dropReconnected = true;
        const sessionId = this.state.sessionId;
        const agentId = this.lastAgentId || this.state.agentId;
        console.warn(`[voice:${this.connId}] ${expired ? "session time limit reached" : "connection dropped (1006)"}`
            + ` — reconnecting session ${sessionId}`);
        const savedMuted = this.state.muted;
        // A finished summary waiting for its swap is in the context start()
        // rebuilds, so this reconnect is that swap. One still being written
        // keeps its wait and is swapped in once it lands.
        const swapped = this._compactionRollupReady;
        if (swapped) this._compactionPending = false;
        this._compacting = true;   // holds a summary swap off meanwhile
        try {
            await this._closeWsOnly();
            await this.start(agentId, sessionId, true);
        } catch (e) {
            console.error(`[voice:${this.connId}] reconnect failed`, e);
            this._fail(_t("Voice connection lost and could not be reopened."));
        } finally {
            this._compacting = false;
            this.state.muted = savedMuted;
            if (swapped) {
                this._compactionPromise = null;
                this._compactionRollupReady = false;
                this.state.summarizing = false;
            } else {
                this._maybeRunCompaction();   // the summary may have landed meanwhile
            }
        }
    }

    /** Tear down the active WebSocket + this leg's audio plumbing without
     *  touching the server-side session record. Used by the compaction
     *  restart path. */
    async _closeWsOnly() {
        this._stopAssistantAudio();
        this._responseInFlight = false;
        this.state.thinking = false;
        // Drop tool-call tracking — a stuck _invoke from the prior socket
        // would leave hasPending() permanently true after reconnect.
        this.toolDispatcher?.clearPending?.();
        this.pendingFunctionCalls?.clear?.();
        this._dispatchedCallIds?.clear?.();
        this._mcpCallArgs?.clear?.();

        // Flush queued appends + meta so nothing is lost across the
        // reconnect. Appends first (create rows), then meta (back-fill).
        // AWAITED: the restart's /start builds its replay from the DB, so
        // any row still in the queue when the query runs (e.g. a group-call
        // line mirrored in via recordMessage) would be missing from the
        // rebuilt live context until the next restart.
        if (this._appendFlushTimer) {
            clearTimeout(this._appendFlushTimer);
            this._appendFlushTimer = null;
        }
        await this._flushAppendQueue();
        if (this._metaFlushTimer) {
            clearTimeout(this._metaFlushTimer);
            this._metaFlushTimer = null;
        }
        await this._flushMetaQueue();

        if (this.ws) {
            // Detach handlers BEFORE closing — otherwise _onWsClose fires on
            // our intentional close and marks the session ended, breaking
            // the resume that follows.
            this.ws.onclose = null;
            this.ws.onerror = null;
            this.ws.onmessage = null;
            this.ws.onopen = null;
            if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
                try { this.ws.close(); } catch (e) { /* swallow */ }
            }
        }
        this.ws = null;
        if (this.lipsyncUnsub) {
            this.lipsyncUnsub();
            this.lipsyncUnsub = null;
        }
        if (this.lipsyncChannel) {
            try { this.lipsyncChannel.detach(); } catch (e) { /* swallow */ }
        }
        if (this.assistantPlaybackNode) {
            try { this.assistantPlaybackNode.disconnect(); } catch (e) { /* swallow */ }
            this.assistantPlaybackNode = null;
        }

        // Brief "ended" status so the start() gate lets us proceed.
        this.state.status = "ended";
    }

    /** Queue a back-fill patch for a row already created via /append. */
    _enqueueMetaPatch(patch) {
        if (!patch || !patch.call_id) return;
        const existing = this._pendingMetaPatches.get(patch.call_id) || { call_id: patch.call_id };
        if (patch.xai_item_id) existing.xai_item_id = patch.xai_item_id;
        if (patch.xai_previous_item_id) existing.xai_previous_item_id = patch.xai_previous_item_id;
        this._pendingMetaPatches.set(patch.call_id, existing);
        if (!this._metaFlushTimer) {
            this._metaFlushTimer = setTimeout(() => this._flushMetaQueue(), 1500);
        }
    }

    async _flushMetaQueue() {
        this._metaFlushTimer = null;
        if (!this.state.sessionId || !this._pendingMetaPatches.size) return;
        const patches = Array.from(this._pendingMetaPatches.values());
        this._pendingMetaPatches.clear();
        try {
            await rpc(`/api/voice/session/${this.state.sessionId}/append-meta`, { patches });
        } catch (e) {
            console.warn(`[voice:${this.connId}] append-meta failed, will retry on next flush`, e);
            for (const p of patches) {
                if (!this._pendingMetaPatches.has(p.call_id)) {
                    this._pendingMetaPatches.set(p.call_id, p);
                }
            }
        }
    }

    /** Inject a typed user message into the live conversation. The model
     *  still replies with voice. `promptResponse: false` records the item in
     *  the model's context without asking it to reply — the manager uses
     *  this when routing a typed group-call turn to a different agent. */
    sendText(text, { promptResponse = true } = {}) {
        text = (text || "").trim();
        if (!text) return false;
        this._continueStreak = 0;   // the user took a turn (see continue_after_beat)
        this._nextResponseIsGameNote = false;   // and the reply is theirs (cutGameReply)
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            this.env.services.notification?.add?.(
                _t("Connect first before sending a typed message."),
                { type: "warning" }
            );
            return false;
        }
        // Compaction tears down and reopens the WS — a message landed in
        // this window would be dropped or arrive in a half-rebuilt session.
        if (this.state.compacting) {
            this.env.services.notification?.add?.(
                _t("Compacting context — try again in a moment."),
                { type: "info" }
            );
            return false;
        }
        // If the assistant is mid-reply — or the response already completed
        // server-side but its audio tail is still playing out locally (the
        // common case: audio streams faster than realtime) — cut it off,
        // same shape as the VAD barge-in path. cancelActiveResponse checks
        // both conditions itself and no-ops when idle.
        this.cancelActiveResponse("typed-input");
        this._sendWs({
            type: "conversation.item.create",
            item: {
                type: "message",
                role: "user",
                content: [{ type: "input_text", text }],
            },
        });
        // A held assistant line came before this typed message — keep order.
        this._awaitingUserTranscript = null;
        this._flushDeferredAssistantFinals();
        this._appendMessage({ role: "user", content: text });
        if (promptResponse) {
            this._maybeCreateResponse();
        }
        return true;
    }

    /** Inject a hidden, non-transcript context item into the live session.
     *  The raw primitive behind sendContextEvent and the manager's
     *  cross-agent relay: `promptResponse` decides whether the model is
     *  asked to react now or the note just informs its next turn. */
    injectContextItem(text, { role = "user", promptResponse = false, itemId = null } = {}) {
        text = (text || "").trim();
        if (!text) return false;
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            console.warn(`[voice:${this.connId}] context injection DROPPED (ws not open): `
                + `"${text.slice(0, 80)}"`);
            return false;
        }
        if (this.state.compacting) {
            // Usually harmless: relayed lines are also recorded server-side
            // and come back via the compaction restart's replay. Logged so a
            // context gap can be traced to its cause.
            console.warn(`[voice:${this.connId}] context injection DROPPED (compacting): `
                + `"${text.slice(0, 80)}"`);
            return false;
        }
        this._sendWs({
            type: "conversation.item.create",
            item: {
                type: "message",
                ...(itemId ? { id: itemId } : {}),
                role,
                content: [{ type: "input_text", text }],
            },
        });
        if (!itemId?.startsWith('lm_')) {
            console.info(`[voice:${this.connId}] context injected`, { role, text, prompt_response: promptResponse });
        }
        // Deliberately no _appendMessage — stays out of the transcript.
        if (promptResponse) {
            // A note that arrives mid-reply would otherwise be absorbed
            // silently: _maybeCreateResponse no-ops while a response is in
            // flight and nothing ever retries it. That is how "the bot
            // finished its task" reached the companion's context but was
            // never spoken. Remember the debt and settle it on completion.
            if (this._responseInFlight) {
                this._owedContextResponse = true;
                console.debug(`[voice:${this.connId}] context note owed a reaction (response in flight) — deferred`);
            } else {
                this._maybeCreateResponse();
            }
        }
        return true;
    }

    /** Inject a hidden context note (e.g. a VR touch event) so the companion
     *  reacts in character. Debounced so rapid events don't flood the model.
     *  promptResponse=false stores the note for the next turn instead of
     *  asking the model to speak right now (used in group calls, where an
     *  unprompted reaction would steal the floor from the addressed agent). */
    sendContextEvent(text, { role = "user", minIntervalMs = 4000, promptResponse = true } = {}) {
        text = (text || "").trim();
        if (!text) return false;
        const now = Date.now();
        if (this._lastContextEventAt && now - this._lastContextEventAt < minIntervalMs) return false;
        this._lastContextEventAt = now;
        return this.injectContextItem(text, { role, promptResponse });
    }

    /** Enable the VR audio path. Registers ONE per-XR-frame driver that (1)
     *  ticks lipsync — an immersive session pauses window rAF — and (2)
     *  updates the spatial panner. Primary leg only (it owns the base
     *  avatar the panner tracks). */
    enableSpatialAudio() {
        if (this.role !== "primary") return;
        const renderer = this.env.services.voice_avatar_renderer;
        if (!renderer) return;
        if (!this._xrAudioUnsub) {
            this._xrAudioUnsub = renderer.addXRFrameCallback?.(() => {
                this.env.services.voice_lipsync?.tick?.();
                this._updateSpatialAudio();
            });
        }
        this._setupSpatialPanner();
    }

    /** Reroute assistant playback gain → HRTF panner → destination. The
     *  lipsync analyser stays tapped off the dry gain node. */
    _setupSpatialPanner() {
        if (this._panner) return;
        this._setupAssistantPlayback();
        const ctx = this.playbackContext;
        if (!ctx || !this.assistantPlaybackNode) return;
        const panner = ctx.createPanner();
        panner.panningModel = "HRTF";
        panner.distanceModel = "inverse";
        panner.refDistance = 0.6;
        panner.maxDistance = 12;
        panner.rolloffFactor = 0.5;
        try { this.assistantPlaybackNode.disconnect(ctx.destination); } catch (e) { /* may not be connected */ }
        this.assistantPlaybackNode.connect(panner);
        panner.connect(ctx.destination);
        this._panner = panner;
    }

    /** Tear down the VR audio path: unregister the frame driver and restore
     *  the flat stereo route (gain → destination). */
    disableSpatialAudio() {
        this._xrAudioUnsub?.();
        this._xrAudioUnsub = null;
        if (!this._panner) return;
        const ctx = this.playbackContext;
        try {
            this.assistantPlaybackNode?.disconnect(this._panner);
            this._panner.disconnect();
        } catch (e) { /* non-fatal */ }
        if (ctx && this.assistantPlaybackNode) {
            try { this.assistantPlaybackNode.connect(ctx.destination); } catch (e) { /* non-fatal */ }
        }
        this._panner = null;
    }

    _updateSpatialAudio() {
        const ctx = this.playbackContext;
        const renderer = this.env.services.voice_avatar_renderer;
        if (!ctx || !this._panner || !renderer) return;
        const head = renderer.getHeadWorldPosition?.();
        if (head) {
            if (this._panner.positionX) {
                this._panner.positionX.value = head.x;
                this._panner.positionY.value = head.y;
                this._panner.positionZ.value = head.z;
            } else {
                this._panner.setPosition(head.x, head.y, head.z);
            }
        }
        const lp = renderer.getXRListenerPose?.();
        if (lp) {
            const L = ctx.listener;
            if (L.positionX) {
                L.positionX.value = lp.px; L.positionY.value = lp.py; L.positionZ.value = lp.pz;
                L.forwardX.value = lp.fx; L.forwardY.value = lp.fy; L.forwardZ.value = lp.fz;
                L.upX.value = lp.ux; L.upY.value = lp.uy; L.upZ.value = lp.uz;
            } else {
                L.setPosition?.(lp.px, lp.py, lp.pz);
                L.setOrientation?.(lp.fx, lp.fy, lp.fz, lp.ux, lp.uy, lp.uz);
            }
        }
    }

    get isTerminal() {
        return ["idle", "ended", "error"].includes(this.state.status);
    }

    async end(reason = "client") {
        this._liveMemory?.cancel();
        if (this._sessionEnded) return;
        // Durable end-of-call marker for group-call legs. Sessions are
        // resumed later (peer legs auto-resume on the next invite, users
        // resume-last), and the replayed history contains join/roster notes
        // phrased in the present tense — without a closing marker a later
        // solo resume would read them as still current. Queued BEFORE
        // _sessionEnded flips so the flush below carries it.
        if (this.state.sessionId
            && (this.role === "peer" || this.manager?.hasPeers?.())) {
            this._pendingAppendQueue.push({
                role: "system",
                content: this.role === "peer"
                    ? "You left the group voice call at this point. Any participant roster above no longer applies."
                    : "The group voice call ended at this point. Any participant roster above no longer applies.",
            });
        }
        this._sessionEnded = true;
        this.state.status = "ending";
        this.state.thinking = false;
        // Clear compaction flags so the disabled-input UX doesn't outlive
        // the session. Any background /compact promise settles on its own.
        this.state.compacting = false;
        this.state.summarizing = false;
        this._compactionPending = false;
        this._compactionRollupReady = false;
        this._compactionPromise = null;
        // Drop tool-call tracking so an in-flight dispatch doesn't leak
        // state into a later start() on this connection object.
        this.toolDispatcher?.clearPending?.();
        this.pendingFunctionCalls?.clear?.();
        this._dispatchedCallIds?.clear?.();
        this._mcpCallArgs?.clear?.();
        this._stopAssistantAudio();
        // A response may still be "in flight" when the user ends mid-reply.
        // We deliberately don't send response.cancel — the socket is about
        // to close. But these flags must NOT survive into the next session.
        this._responseInFlight = false;
        this._currentResponseId = null;
        this._assistantTranscriptInProgress = "";
        this._bargedIn = false;
        // Release any assistant lines still held for user-transcript
        // ordering — better appended late than lost at teardown.
        this._awaitingUserTranscript = null;
        this._flushDeferredAssistantFinals();
        // Flush pending appends before ending. Order matters: append creates
        // the rows, append-meta back-fills ids on them.
        if (this._appendFlushTimer) {
            clearTimeout(this._appendFlushTimer);
            this._appendFlushTimer = null;
        }
        await this._flushAppendQueue();
        if (this._metaFlushTimer) {
            clearTimeout(this._metaFlushTimer);
            this._metaFlushTimer = null;
        }
        await this._flushMetaQueue();

        if (this.ws) {
            // Detach handlers BEFORE closing — a still-pending ws.onopen can
            // otherwise clobber status back to "live" after end() settled.
            this.ws.onopen = null;
            this.ws.onclose = null;
            this.ws.onerror = null;
            this.ws.onmessage = null;
            if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
                try { this.ws.close(); } catch (e) { /* swallow */ }
            }
        }
        this.ws = null;
        // Fully rebuild this leg's playback graph next start.
        await this._teardownPlayback();
        // Reset the avatar's face so ending mid-speech doesn't freeze the
        // mouth open on its last viseme.
        this.avatarApi?.resetExpression?.();

        if (this.state.sessionId) {
            try {
                await rpc(`/api/voice/session/${this.state.sessionId}/end`, {
                    reason,
                    // Final running totals even if the last debounced flush
                    // hasn't fired.
                    total_input_tokens: this._runningTokens.input,
                    total_output_tokens: this._runningTokens.output,
                });
            } catch (e) {
                console.warn(`[voice:${this.connId}] /end failed:`, e);
            }
        }
        // Reset the budget counter so the header reads as a fresh slate.
        this.state.tokenUsage = 0;
        this.state.status = "ended";
        try { this.manager.onConnectionEnded(this); } catch (e) { /* non-fatal */ }
    }

    _fail(message) {
        this._liveMemory?.cancel();
        this.state.status = "error";
        this.state.errorMessage = message;
        this._sessionEnded = true;
        this.state.tokenUsage = 0;
        this.state.tokenLimit = 0;
        this.state.compacting = false;
        this.state.summarizing = false;
        this._compactionPending = false;
        this._compactionRollupReady = false;
        this._compactionPromise = null;
        try { this.manager.onConnectionEnded(this); } catch (e) { /* non-fatal */ }
    }
}
