import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";
import { MASCOT_MODE } from "../lib/ui_state";
import { makeConversationState } from "../models/conversation_state";
import { backgroundMusic } from "../models/background_music";
import { soundEffects } from "../models/sound_effects";
import {
    AgentConnection,
    GAME_RAPID_MS,
    floatToPcm16,
    arrayBufferToBase64,
} from "../models/agent_connection";
import { IdleEventScheduler } from "../lib/idle_events";
import { Coach } from "../lib/coach";
import { outfitMovesNote } from "../lib/rig_gestures";
import { MotionDirector } from "../models/motion_director";
import { neuralMotion, peerNeuralMotion } from "./neural_motion/neural_motion_service";

/**
 * Voice CALL manager (the "voice_companion" registry service).
 *
 * Historically this service WAS the single voice connection. It is now the
 * coordinator of one-or-more AgentConnection legs (models/agent_connection.js)
 * so a call can hold several agents at once:
 *
 *   - owns the SHARED capture pipeline: one AudioContext + one mic
 *     AudioWorklet, whose PCM frames fan out to every leg via
 *     conn.handleMicFrame() (each leg applies its own gating — peers are
 *     deaf by design and receive the conversation as relayed text);
 *   - owns the PRIMARY leg and its reactive state — `this.state` is the
 *     same object the systray / side panel / full view always bound to, so
 *     single-agent behaviour and the public API (start/end/setMuted/
 *     sendText/sendContextEvent) are unchanged;
 *   - owns TURN ORCHESTRATION for group calls: a server-side LLM director
 *     (/voice/director/decide, running on the fastest non-reasoning
 *     model) decides who answers each user utterance and whether agents
 *     continue among themselves; when it can't decide, a user turn falls
 *     to the current floor holder (whoever the user was talking to) and
 *     agent chatter simply waits for the user; a chain cap returns the
 *     floor to the user so two agents can't loop forever;
 *   - relays every spoken/typed turn into the other legs as
 *     speaker-labelled hidden context items, so all agents "hear" the
 *     whole conversation without any audio cross-feeding (text relay is
 *     what every serious multi-agent voice implementation does — audio
 *     cross-feed doubles transcription cost and creates feedback loops).
 */

// Natural pause between one agent's audio finishing and the next agent
// starting to speak. Machine-gun turn handoffs read as two bots talking at
// each other; a small beat reads as conversation.
const INTER_TURN_PAUSE_MS = 350;

// Client-side ceiling on the LLM director round-trip. Past this the caller
// gives up on the decision (a user turn falls to the floor holder; agent
// chatter waits for the user) — a late decision arriving after the user
// has moved on is worse than no decision. The director runs on a fast
// non-reasoning model, so typical round-trips are well under a second.
const DIRECTOR_TIMEOUT_MS = 4000;

// How often the idle-call watchdog looks at the clock. Fine-grained enough
// that the hangup lands within a few seconds of the configured minute, cheap
// enough to ignore.
const INACTIVITY_TICK_MS = 15000;
const MINECRAFT_POLL_MS = 4000;
// Games poll at the Minecraft cadence until one is connected, then fast:
// in a turn-based game every move the companion owes waits on this poll.
const GAMES_POLL_IDLE_MS = 4000;
const GAMES_POLL_LIVE_MS = 1000;
// Within homework.py's _CALL_SECONDS (10), with room for a slow poll.
const HOMEWORK_POLL_MS = 4000;

class VoiceCallService {
    // xAI's accepted PCM sample rates (from the server validator). Browsers
    // can return native rates outside this set on studio-grade hardware
    // (96000, 88200) — ensureAudioContext snaps to the closest valid rate.
    static XAI_PCM_RATES = [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000];

    constructor(env) {
        this.env = env;
        // The primary leg's reactive store doubles as the call-level UI
        // state (status, messages, peers, mute, token budget…). Components
        // keep binding to `voice.state` exactly as before.
        this.state = makeConversationState();
        this.connections = new Map();
        this.primary = new AgentConnection(env, this, {
            connId: "primary",
            role: "primary",
            state: this.state,
        });
        this.connections.set("primary", this.primary);

        // ---- shared capture pipeline ----
        this.audioContext = null;      // capture (mic) context — playback is per-leg
        this._sampleRate = 24000;
        this.micStream = null;
        this.micProcessor = null;
        this.micSource = null;         // the mic as a node, while micProcessor is up
        this._micWorkletReady = false;
        this._micStartPromise = null;

        // UI-side companion preference — see the preferredAgentId accessors
        // below (localStorage-backed so pop-out windows and reloads inherit
        // the pick; this in-memory field is only the private-mode fallback).
        this._preferredAgentId = null;

        // ---- group-call orchestration state ----
        this._peerSeq = 0;
        this._floorConnId = null;          // agent currently holding the floor
        this._suppressPrimaryOnce = false; // eat primary's next auto-response (turn routed to a peer)
        this._directorGeneration = 0;      // bumped on every user turn; stales pending director decisions
        this._userTurnSeq = 0;             // the user's turns only (spoken or typed), unlike the generation
        this._owedUserTurn = null;         // the user's last turn until a companion answers it (onUserTurnWithoutWords)
        this.endingCall = null;            // token of an end_call hangup under way (endCallWhenIdle)
        this._consecutiveAgentTurns = 0;
        // How many agent→agent turns run in a row before the floor is
        // steered back to the user (Settings, config.group_chain_turns —
        // see setChainTurnLimit and _maybeContinueAgentChatter). 0 until the
        // call's config arrives.
        this._maxChainTurns = 0;
        // Set once the chain cap fired and the wrap-up nudge turn was
        // granted — no further agent-to-agent turns until the user speaks.
        this._userTurnNudgeSent = false;

        // ---- idle-call watchdog ----
        // xAI bills a realtime call by connection time, so a call left open
        // after everyone stopped talking keeps costing money. Configured in
        // Settings → Grok Realtime calls; 0 disables it (voice-setup calls get 0).
        this._inactivityMinutes = 0;
        this._lastActivityAt = 0;
        this._inactivityTimer = null;

        // Minecraft sidecar events → the live call. Server-buffered; polled
        // only while live (guarded in the pump), injected as context notes
        // so the companion reacts aloud unprompted ("found diamonds!").
        this._minecraftCursor = null;
        this._minecraftIneligible = false; // set per-call once the server says the companion can't use the bot
        this._minecraftTimer = setInterval(() => this._pumpMinecraftEvents(), MINECRAFT_POLL_MS);

        // Games over the Neuro API (server/games.py) → the live call, the
        // same way: polled while live, injected as [Game: …] notes.
        this._gamesCursor = null;
        this._gamesIneligible = false;
        this._gamesConnected = false;
        // Rapid play: the user's last answers to the companion's moves (ms),
        // whether they were all quicker than GAME_RAPID_MS, and when the
        // last one came (see the gamesRapid getter).
        this._gameAnswerTimes = [];
        this._gamesRapid = false;
        this._gameAnswerAt = 0;
        this._scheduleGamesPoll();

        // Homework the user finished (server/homework.py) → the live call,
        // as a note the companion answers. The poll also tells the server
        // this call will take the note, so it doesn't write a chat message.
        this._homeworkIneligible = false;
        this._homeworkTimer = setInterval(() => this._pumpHomework(), HOMEWORK_POLL_MS);

        // Idle events: the companion's prompts for when the call goes quiet
        // (lib/idle_events.js), armed per call from the primary's start.
        this.idleEvents = new IdleEventScheduler(this);
        // Conversation coach: notes from a second model reading the call
        // (lib/coach.js), per leg.
        this.coach = new Coach(this);
        // Set by queueSilentContext: the primary's next server-VAD reply is
        // swapped for one that sees the queued note.
        this._refreshNextAutoReply = false;

        // Debug handle, mirroring the renderer's window.__voiceRenderer.
        if (typeof window !== "undefined") {
            window.__voiceCall = this;
        }
    }

    get sampleRate() {
        return this._sampleRate;
    }

    /** Back-compat: a couple of callers read the last agent id off the service. */
    get lastAgentId() {
        return this.primary.lastAgentId;
    }

    // ------------------------------------------------------------------
    // Shared capture audio (one mic, fanned out to every leg)
    // ------------------------------------------------------------------

    /** Lazily get the capture AudioContext. Tries the device's native rate
     *  first; if it's outside xAI's accepted set (96000/88200 studio DACs),
     *  recreates the context at the nearest valid rate so xAI's
     *  session.update validator doesn't reject the configuration. */
    ensureAudioContext() {
        if (!this.audioContext || this.audioContext.state === "closed") {
            const Ctor = window.AudioContext || window.webkitAudioContext;
            let ctx = new Ctor();
            if (!VoiceCallService.XAI_PCM_RATES.includes(ctx.sampleRate)) {
                const original = ctx.sampleRate;
                const target = VoiceCallService._snapXaiRate(ctx.sampleRate);
                console.info(
                    `[voice] device native rate ${original}Hz not in xAI's set — recreating AudioContext at ${target}Hz`,
                );
                try { ctx.close(); } catch (_) { /* swallow */ }
                ctx = new Ctor({ sampleRate: target });
            }
            this.audioContext = ctx;
            this._sampleRate = this.audioContext.sampleRate;
        }
        if (this.audioContext.state === "suspended") {
            this.audioContext.resume().catch(() => {});
        }
        return this.audioContext;
    }

    /** Reopen the capture context at a rate a call requires (OpenAI Realtime:
     *  24 kHz only). Called by the mic-bearing leg between its audio prep and
     *  startMic, so no mic or worklet is attached yet; the browser resamples
     *  the device's audio into the context. */
    useSampleRate(rate) {
        if (this.audioContext && this.audioContext.state !== "closed" && this.audioContext.sampleRate === rate) return;
        if (this.micProcessor || this.micStream) {
            console.warn(`[voice] capture already running at ${this._sampleRate}Hz — can't switch to ${rate}Hz`);
            return;
        }
        if (this.audioContext && this.audioContext.state !== "closed") {
            try { this.audioContext.close(); } catch (_) { /* swallow */ }
        }
        const Ctor = window.AudioContext || window.webkitAudioContext;
        this.audioContext = new Ctor({ sampleRate: rate });
        this._sampleRate = this.audioContext.sampleRate;
        this._micWorkletReady = false;
        if (this.audioContext.state === "suspended") this.audioContext.resume().catch(() => {});
    }

    /** Pick the closest xAI-supported PCM rate. Ties break to the lower rate. */
    static _snapXaiRate(rate) {
        const rates = VoiceCallService.XAI_PCM_RATES;
        if (rate <= rates[0]) return rates[0];
        if (rate >= rates[rates.length - 1]) return rates[rates.length - 1];
        let best = rates[0];
        let bestDiff = Math.abs(rates[0] - rate);
        for (const r of rates) {
            const d = Math.abs(r - rate);
            if (d < bestDiff) { best = r; bestDiff = d; }
        }
        return best;
    }

    /** Audio-graph prep hook called by every leg's start(). The mic-bearing
     *  (primary) leg gets the full capture teardown + rebuild — stale
     *  capture state surviving across sessions is the root of the
     *  "speak does nothing after Connect" bug family, and after a
     *  compaction restart a reused worklet put server VAD in a subtly bad
     *  state. Peer legs only need the context (for its rate); their
     *  playback contexts are their own. */
    async prepareAudioForConnection(conn) {
        if (conn.role === "primary") {
            await this._destroyCaptureGraph();
        }
        this.ensureAudioContext();
    }

    /** Tear the shared capture graph down to bare metal. Safe to call
     *  repeatedly — every step is null-guarded. */
    async _destroyCaptureGraph() {
        if (this.micProcessor) {
            try { this.micProcessor.disconnect(); } catch (e) { /* swallow */ }
            this.micProcessor = null;
        }
        if (this.micStream) {
            for (const track of this.micStream.getTracks()) {
                try { track.stop(); } catch (e) { /* swallow */ }
            }
            this.micStream = null;
        }
        if (this.audioContext && this.audioContext.state !== "closed") {
            try { await this.audioContext.close(); } catch (e) { /* swallow */ }
        }
        this.audioContext = null;
        // Worklet module load is per-AudioContext; resetting the flag forces
        // startMic to re-addModule against the fresh context next time.
        this._micWorkletReady = false;
        this._micStartPromise = null;
    }

    /** Acquire mic + wire the PCM-streaming worklet (idempotent, deduped).
     *
     *  Returns true on success, false if the user denied/blocked the mic. A
     *  denial is NOT a session failure — the session starts muted so the
     *  user can still type, and Unmute re-prompts. */
    startMic() {
        if (this.micStream && this.micProcessor) return Promise.resolve(true);
        if (this._micStartPromise) return this._micStartPromise;
        this._micStartPromise = this._doStartMic().finally(() => {
            this._micStartPromise = null;
        });
        return this._micStartPromise;
    }

    async _doStartMic() {
        try {
            this.micStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    // No sampleRate hint — let the browser deliver at native
                    // device rate (matches our AudioContext).
                    channelCount: 1,
                    echoCancellation: true,
                    noiseSuppression: true,
                    // AGC normalises the user's input level — crucial for
                    // soft speakers, whose utterances server VAD otherwise
                    // misses below threshold.
                    autoGainControl: true,
                },
            });
        } catch (e) {
            console.warn("[voice] mic unavailable, staying muted:", e?.message || e);
            this.state.muted = true;
            this.env.services.notification?.add?.(
                _t("Microphone unavailable — session is muted. You can type instead, or click Unmute to retry."),
                { type: "info" }
            );
            return false;
        }
        // Bail if the call was torn down while we awaited the permission
        // prompt — don't leave a mic track running with no consumer.
        if (this.primary._sessionEnded) {
            for (const track of this.micStream.getTracks()) {
                try { track.stop(); } catch (_) { /* swallow */ }
            }
            this.micStream = null;
            return false;
        }
        // Detect the mic track ending outside our control (USB yank, OS
        // permission revoke, tab muted) — surface as mute + notification.
        for (const track of this.micStream.getTracks()) {
            track.addEventListener("ended", () => this._onMicTrackEnded(track), { once: true });
        }
        try {
            const ctx = this.ensureAudioContext();
            const source = (this.micSource = ctx.createMediaStreamSource(this.micStream));
            if (!this._micWorkletReady) {
                if (this.primary._sessionEnded) {
                    for (const track of this.micStream.getTracks()) {
                        try { track.stop(); } catch (_) { /* swallow */ }
                    }
                    this.micStream = null;
                    return false;
                }
                await ctx.audioWorklet.addModule(
                    "/voice_mic_worklet.js",
                );
                this._micWorkletReady = true;
            }
            if (this.primary._sessionEnded) {
                for (const track of this.micStream.getTracks()) {
                    try { track.stop(); } catch (_) { /* swallow */ }
                }
                this.micStream = null;
                return false;
            }
            this.micProcessor = new AudioWorkletNode(ctx, "mic-capture", {
                numberOfInputs: 1,
                numberOfOutputs: 1,
                outputChannelCount: [1],
                processorOptions: { frameSize: 2048 },
            });
            source.connect(this.micProcessor);
            // The worklet emits silent output; connecting to destination
            // keeps the node alive in the graph.
            this.micProcessor.connect(ctx.destination);
            this.micProcessor.port.onmessage = (ev) => {
                // User-level mute gates ALL legs; per-leg gating (deaf
                // peers, per-leg compaction) happens inside handleMicFrame.
                if (this.state.muted) return;
                const pcm16 = floatToPcm16(ev.data);
                const base64 = arrayBufferToBase64(pcm16.buffer);
                for (const conn of this.connections.values()) {
                    conn.handleMicFrame(base64);
                }
            };
        } catch (e) {
            console.error("[voice] mic setup failed", e);
            if (this.micStream) {
                for (const track of this.micStream.getTracks()) track.stop();
                this.micStream = null;
            }
            this.primary._fail(_t("Microphone setup failed: ") + (e?.message || e));
            throw e;
        }
        return true;
    }

    /** Mic track ended outside our control — disconnect the graph and flip
     *  the UI into muted state; the next setMuted(false) rebuilds. */
    _onMicTrackEnded(track) {
        if (!this.micStream || !this.micStream.getTracks().includes(track)) return;
        if (this.primary._sessionEnded) return;
        console.warn("[voice] mic track ended unexpectedly — going muted");
        if (this.micProcessor) {
            try { this.micProcessor.disconnect(); } catch (_) { /* swallow */ }
            this.micProcessor = null;
        }
        for (const t of this.micStream.getTracks()) {
            try { t.stop(); } catch (_) { /* swallow */ }
        }
        this.micStream = null;
        this.state.muted = true;
        this.env.services.notification?.add?.(
            _t("Microphone disconnected — session muted. Click Unmute to retry."),
            { type: "warning" }
        );
    }

    /** Toggle mic mute. Unmuting lazy-prompts for mic permission if needed. */
    async setMuted(muted) {
        this.noteActivity();
        if (!muted && !this.micProcessor) {
            const ok = await this.startMic();
            if (!ok) return;  // permission denied again; stay muted
        }
        this.state.muted = !!muted;
    }

    // ------------------------------------------------------------------
    // Idle-call watchdog
    // ------------------------------------------------------------------
    // A call nobody is using still bills by the minute, and the usual way
    // that happens is that the user simply walks away. Everything that means
    // "this call is still in use" — someone spoke or typed, a companion took
    // a turn, a tool ran, the roster changed — pushes the deadline out.
    // Muting counts as an action, but staying muted does not: a muted call
    // costs exactly as much as an unmuted one.

    /** Reset the idle countdown. */
    noteActivity() {
        this._lastActivityAt = Date.now();
    }

    /** Poll the server's Minecraft event buffer during a live call and
     *  inject fresh events as [Minecraft bot] context notes, split by
     *  urgency: low = context only (the companion knows, and mentions it
     *  when it next matters), anything higher = react now. The cursor
     *  resets on every call start ("first live tick subscribes only"), so
     *  backlog from before the call is never spoken; the server drops the
     *  events for sessions whose companion has the bot disabled. Not live →
     *  no network at all. */
    async _pumpMinecraftEvents() {
        if (this.state.status !== "live") {
            this._minecraftCursor = null;
            this._minecraftIneligible = false;
            return;
        }
        // The first poll of a call learns whether this companion has the bot
        // enabled at all; if not, stop polling until the next call rather
        // than hitting the endpoint every 4s for nothing.
        if (this._minecraftIneligible) return;
        const sessionId = this.primary?.state?.sessionId;
        if (!sessionId) return;
        try {
            const res = await rpc("/api/minecraft/state", {
                cursor: this._minecraftCursor,
                session_id: sessionId,
            });
            if (res.eligible === false) {
                this._minecraftIneligible = true;
                return;
            }
            const hadCursor = this._minecraftCursor != null;
            this._minecraftCursor = res.cursor ?? this._minecraftCursor;
            if (!hadCursor) return;
            const fresh = (res.events || [])
                .filter((e) => e.kind !== "ack");   // tool result already covered the ack
            if (!fresh.length) return;
            // Urgency decides whether the companion SPEAKS now or merely
            // KNOWS. Prompting a reaction to every tick is what made them
            // narrate constantly and fire "corrective" directives off their
            // own status notes; low-urgency lines (their own game chat,
            // snags mid-retry, other players' chatter, connectivity) inform
            // the next turn instead. Milestones, danger, deaths and
            // completions still interrupt.
            const speakNow = fresh.filter((e) => e.urgency !== "low");
            const quiet = fresh.filter((e) => e.urgency === "low");
            // Prefix declares the speaker: events are written first-person
            // by the game-side brain ("I found diamonds"), and the label
            // keeps that "I" bound to the companion's in-game self instead
            // of reading as the user or some third-party bot.
            const render = (events) => events
                .map((e) => `[Minecraft — your in-game self] ${e.text}`)
                .join("\n");
            // Self-batched by the poll cadence — bypass the 4s drop-gate so
            // a batch never silently vanishes.
            if (quiet.length) {
                this.sendContextEvent(render(quiet), { minIntervalMs: 0, promptResponse: false });
            }
            if (speakNow.length) {
                this.sendContextEvent(render(speakNow), { minIntervalMs: 0 });
            }
        } catch (e) { /* endpoint gated or server restarting — quiet */ }
    }

    /** Finished homework → the leg of the companion who set it. */
    async _pumpHomework() {
        if (this.state.status !== "live") {
            this._homeworkIneligible = false;
            this._homeworkMoments = [];
            return;
        }
        this._tellHomeworkMoments();
        if ((this._homeworkIneligible && !this.hasPeers()) || this._homeworkPolling) return;
        const legs = [...this.connections.values()].filter((leg) => leg.state.sessionId && !leg.isTerminal);
        if (!legs.length) return;
        // Not while a note would be dropped or would talk over the user (as
        // _pumpGameEvents): it waits on the server for the next poll.
        const ready = legs.filter((leg) => !leg.state.compacting && leg.ws?.readyState === WebSocket.OPEN
            && !leg._userSpeaking && !leg._userTranscriptPending());
        this._homeworkPolling = true;
        try {
            const res = await rpc("/api/homework/notes", {
                session_ids: legs.map((leg) => leg.state.sessionId),
                ready: ready.map((leg) => leg.state.sessionId),
            });
            // Asked again only if others join: one of them may set homework.
            if (!res.eligible && !this.hasPeers()) this._homeworkIneligible = true;
            for (const { session_id, text } of res.notes || []) {
                const leg = legs.find((l) => l.state.sessionId === session_id);
                this.noteActivity();
                // In a group call the turn director hands out the floor.
                leg.injectContextItem(text, { promptResponse: !this.hasPeers() });
                leg.recordMessage({ role: "system", content: text });
            }
        } catch (e) { /* server restarting — quiet */ } finally {
            this._homeworkPolling = false;
        }
    }

    /** The leg of a call this companion is in, or null. */
    legOf(agentId) {
        if (this.state.status !== "live") return null;
        return [...this.connections.values()].find((leg) => leg.lastAgentId === agentId && !leg.isTerminal) || null;
    }

    /** Something happened in a homework game this companion is watching. With
     *  `speak` they react aloud; otherwise they just know. */
    homeworkMoment(agentId, text, { speak = false } = {}) {
        if (this.legOf(agentId)) (this._homeworkMoments ||= []).push({ agentId, text, speak });
    }

    /** Everything since the last poll in one note, held back like the other
     *  game notes while it would be dropped or would talk over the user. */
    _tellHomeworkMoments() {
        const moments = this._homeworkMoments || [];
        for (const agentId of new Set(moments.map((m) => m.agentId))) {
            const leg = this.legOf(agentId);
            if (leg && (leg.state.compacting || leg.ws?.readyState !== WebSocket.OPEN
                || leg._userSpeaking || leg._userTranscriptPending())) continue;
            const theirs = moments.filter((m) => m.agentId === agentId);
            this._homeworkMoments = this._homeworkMoments.filter((m) => m.agentId !== agentId);
            if (!leg) continue;
            this.noteActivity();
            leg.injectContextItem(`[Homework game, live] ${theirs.map((m) => m.text).join(" ")}`,
                { promptResponse: theirs.some((m) => m.speak) && !this.hasPeers() });
        }
    }

    _scheduleGamesPoll() {
        this._gamesTimer = setTimeout(async () => {
            await this._pumpGameEvents();
            this._scheduleGamesPoll();
        }, this._gamesConnected ? GAMES_POLL_LIVE_MS : GAMES_POLL_IDLE_MS);
    }

    /** Feed the connected games into a live call. The server writes the
     *  notes; `prompt` says whether the companion should react now (a
     *  move the game waits on, a non-silent context) or just know. The
     *  call's first poll (no cursor) brings where each game stands rather
     *  than the backlog, including a move still owed. A "critical" move
     *  cuts the companion off mid-sentence, as it does Neuro; the other
     *  priorities wait for the current reply to finish. */
    async _pumpGameEvents() {
        if (this.state.status !== "live") {
            this._gamesCursor = null;
            this._gamesIneligible = false;
            this._gamesConnected = false;
            this._gameAnswerTimes = [];
            this._gamesRapid = false;
            return;
        }
        if (this._gamesIneligible) return;
        const sessionId = this.primary?.state?.sessionId;
        if (!sessionId) return;
        try {
            const res = await rpc("/api/games/state", {
                cursor: this._gamesCursor,
                session_id: sessionId,
            });
            if (res.eligible === false) {
                this._gamesIneligible = true;
                return;
            }
            this._gamesConnected = !!res.connected;
            // A note sent now would be dropped (compaction restart, socket
            // reopening): keep the cursor so a later poll brings them again.
            const leg = this.primary;
            if (leg.state.compacting || leg.ws?.readyState !== WebSocket.OPEN) return;
            // The user has the floor (talking, or their words are still being
            // transcribed): hold the notes the same way. A move note now would
            // start a reply over them; their own turn comes first, and the
            // move is asked for once it's answered.
            if (leg._userSpeaking || leg._userTranscriptPending()) return;
            this._gamesCursor = res.cursor ?? this._gamesCursor;
            const events = res.events || [];
            const quiet = events.filter((e) => !e.prompt);
            const speakNow = events.filter((e) => e.prompt);
            const render = (list) => list.map((e) => e.text).join("\n\n");
            if (quiet.length) {
                this.sendContextEvent(render(quiet), { minIntervalMs: 0, promptResponse: false });
            }
            if (speakNow.length) {
                if (speakNow.some((e) => e.priority === "critical")) {
                    this.primary.cancelActiveResponse("game: critical move");
                } else if (speakNow.some((e) => e.priority === "high")) {
                    // Neuro's "high": answer now, cutting short what's being
                    // said - here only the commentary on the last game move.
                    this.primary.cutGameReply("game: high-priority move");
                } else if (speakNow.some((e) => e.priority === "medium")) {
                    // Neuro's "medium": finish sooner. A line can't be sped
                    // up, so one about the last move that hasn't started yet
                    // is dropped, and one already playing finishes.
                    this.primary.cutGameReply("game: medium-priority move", { midSpeech: false });
                }
                if (speakNow.some((e) => e.kind === "force" && e.after_user)) this._timeGameAnswer();
                // A move note's reply is the game's own (cut or held for the
                // next move); the user typing in the game makes it theirs.
                if (speakNow.some((e) => e.kind === "force") && !speakNow.some((e) => e.kind === "chat")) {
                    this.primary.markNextReplyFromGame();
                }
                this.sendContextEvent(render(speakNow), { minIntervalMs: 0 });
            }
        } catch (e) { /* server restarting — quiet */ }
    }

    /** A game asked for the companion's next move because the user just made
     *  theirs (our games mark these; Neuro games don't, so a solo game's
     *  back-to-back moves are never mistaken for the user's): time that
     *  answer from the companion's last move. Two quick ones running is
     *  rapid play; one slow one ends it. */
    _timeGameAnswer() {
        const landed = this.primary?._lastGameMoveAt;
        if (!landed) return;
        this.primary._lastGameMoveAt = 0;   // one answer per move
        this._gameAnswerAt = Date.now();
        this._gameAnswerTimes = [...this._gameAnswerTimes, this._gameAnswerAt - landed].slice(-2);
        const rapid = this._gameAnswerTimes.length === 2 && this._gameAnswerTimes.every((t) => t < GAME_RAPID_MS);
        if (rapid !== this._gamesRapid) console.debug(`[voice] games: rapid play ${rapid ? "on" : "off"}`, this._gameAnswerTimes);
        this._gamesRapid = rapid;
    }

    /** Rapid play, while the user's last quick answer is recent: it lapses on
     *  its own when they stop (or another game takes over), with no slow
     *  move needed to end it. */
    get gamesRapid() {
        return this._gamesRapid && Date.now() - this._gameAnswerAt < 3 * GAME_RAPID_MS;
    }

    /** Arm this call's idle events from the primary's start payload (null =
     *  the companion has them off). */
    setIdleEvents(cfg) {
        this.idleEvents.configure(cfg);
    }

    /** Adopt the configured chain cap (Settings; the server checks it). */
    setChainTurnLimit(turns) {
        this._maxChainTurns = turns;
    }

    /** Adopt the configured idle budget (minutes; 0/absent disables) and arm
     *  the watchdog. Called at session start with the server's config. */
    setInactivityLimit(minutes) {
        const value = Number(minutes);
        this._inactivityMinutes = Number.isFinite(value) && value > 0 ? value : 0;
        this.noteActivity();
        this._stopInactivityWatch();
        if (!this._inactivityMinutes) return;
        this._inactivityTimer = setInterval(
            () => this._checkInactivity(), INACTIVITY_TICK_MS);
    }

    _stopInactivityWatch() {
        if (this._inactivityTimer) {
            clearInterval(this._inactivityTimer);
            this._inactivityTimer = null;
        }
    }

    _checkInactivity() {
        if (!this._inactivityMinutes) {
            this._stopInactivityWatch();
            return;
        }
        // Only a live call can go idle: "connecting" hasn't started billing
        // in earnest, and a terminal one is already over.
        if (this.state.status !== "live") return;
        // A companion mid-sentence (or mid-tool-call) is activity even though
        // no transcript has landed yet — a long monologue must not be cut off.
        const busy = [...this.connections.values()].some(
            (c) => !c.isTerminal
                && (c._responseInFlight || c._pendingToolReply || c._assistantAudioActive()));
        if (busy) {
            this.noteActivity();
            return;
        }
        if (Date.now() - this._lastActivityAt < this._inactivityMinutes * 60000) return;
        const minutes = this._inactivityMinutes;
        this._stopInactivityWatch();
        console.log(`[voice] idle for ${minutes} min — ending the call`);
        // The mascot overlay skips the toast: its corner flash badge is the
        // feedback there, and a toast box floating over the transparent
        // window reads as clutter. The main window keeps it.
        if (!MASCOT_MODE) {
            this.env.services.notification?.add?.(
                _t("Call ended after %s minutes with nothing happening.", minutes),
                { type: "info" },
            );
        }
        this.end("inactivity").catch((e) => console.error("[voice] idle hangup failed", e));
    }

    // ------------------------------------------------------------------
    // Public API (unchanged surface for systray / side panel / full view)
    // ------------------------------------------------------------------

    /** Last companion the user picked. localStorage-backed so it survives
     *  reloads AND crosses windows — the mascot pop-out is a separate page
     *  instance whose own service starts fresh; without this it fell back
     *  to the default agent instead of the one on the call. */
    get preferredAgentId() {
        try {
            return Number(localStorage.getItem("rexclaw.preferred_agent_id")) || this._preferredAgentId || null;
        } catch (e) {
            return this._preferredAgentId || null;
        }
    }

    set preferredAgentId(id) {
        this._preferredAgentId = Number(id) || null;
        try {
            if (id) localStorage.setItem("rexclaw.preferred_agent_id", String(id));
            else localStorage.removeItem("rexclaw.preferred_agent_id");
        } catch (e) { /* private mode — in-memory fallback covers this page */ }
    }

    async start(agentId = null, resumeSessionId = null, { speaksFirst = true } = {}) {
        this.noteActivity();
        // Stale end reasons must not outlive the call they described — the
        // mascot's flash badge reads it on the NEXT end transition.
        this.state.endReason = null;
        // Nor a hangup the last call's end_call started (endCallWhenIdle).
        this.endingCall = null;
        // speaksFirst=false: the caller brings its own opening (heartbeat
        // calls) — the companion's speaks-first kickoff must not also fire.
        const ok = await this.primary.start(agentId, resumeSessionId, false, { speaksFirst });
        // Fire-and-forget: rebuild the group-call roster the resumed
        // session last ended with (the server sends it on resume). Covers
        // both manual "Resume last" and window handoffs (mascot pop-out),
        // which are just resumes.
        if (ok !== false) this._restoreCallRoster();
        return ok;
    }

    async end(reason = "client") {
        // Observable end reason: lets the UI tell an automatic hangup (the
        // idle watchdog) from a user-initiated one after the fact.
        this.state.endReason = reason;
        this._stopInactivityWatch();
        this.idleEvents.stop();
        this._refreshNextAutoReply = false;
        // Peers go first (their playback stops and the avatars leave the
        // scene), then the primary leg, then the shared capture graph.
        for (const conn of [...this.connections.values()]) {
            if (conn.role === "peer") {
                await conn.end(reason);
            }
        }
        await this.primary.end(reason);
        await this._destroyCaptureGraph();
        this.env.services.voice_lipsync?.disconnect?.();
        // Out of the call: the state machine has nothing to listen to, but
        // the neutral idle + fidgets keep the standing companion alive.
        this.env.services.motion_director?.setConversationState?.({ listening: false, thinking: false });
        // Nobody is talking any more, so there is no line for the face to
        // follow: it goes back to neutral.
        this.env.services.motion_director?.setFaceDirector?.(false);
    }

    /** Typed input. Solo calls behave exactly as before; group calls ask
     *  the LLM director who answers, same as spoken input. */
    sendText(text) {
        this.noteActivity();
        this.idleEvents.noteUser();
        this.coach.noteUser();
        if (!this.hasPeers()) {
            return this.primary.sendText(text);
        }
        text = (text || "").trim();
        if (!text) return false;
        this._userTurnSeq++;
        this._directorGeneration++;
        const generation = this._directorGeneration;
        this._consecutiveAgentTurns = 0;
        this._userTurnNudgeSent = false;
        // The primary leg records the typed turn (visible transcript + its
        // own model context); nobody speaks until the director has picked.
        const ok = this.primary.sendText(text, { promptResponse: false });
        if (!ok) return false;
        const label = this._userLabel();
        for (const peer of this.activePeers()) {
            peer.cancelActiveResponse("typed-input");
            peer.injectContextItem(`[${label}]: ${text}`, { promptResponse: false });
            peer.recordMessage({ role: "user", content: text });
        }
        this._owedUserTurn = text;
        this._routeUserTurn(text, generation);
        return true;
    }

    /** Hidden context notes (VR touch events etc.) go to the primary leg.
     *  Solo call: the companion reacts to the note immediately. Group call:
     *  the note only informs the primary's NEXT turn — an unprompted
     *  spoken reaction would talk over whichever agent the user actually
     *  addressed (the "wrong agent answers first" failure mode). */
    sendContextEvent(text, opts) {
        this.noteActivity();
        return this.primary.sendContextEvent(text, {
            promptResponse: !this.hasPeers(),
            ...opts,
        });
    }

    /** When the user's voice was last heard on the primary leg — now while
     *  they are speaking. Camera awareness counts it as presence: someone
     *  talking to the companion has not stepped away, wherever the camera
     *  is pointing. */
    userVoiceAt() {
        return this.primary?._userSpeaking ? Date.now() : (this._userVoiceAt || 0);
    }

    enableSpatialAudio() {
        this.primary.enableSpatialAudio();
    }

    disableSpatialAudio() {
        this.primary.disableSpatialAudio();
    }

    // ------------------------------------------------------------------
    // Group calls: add / remove agents
    // ------------------------------------------------------------------

    hasPeers() {
        return this.activePeers().length > 0;
    }

    /** A companion said something: the user's open row on every leg is
     *  finished, so the next words start a new one. */
    closeUserRows() {
        for (const conn of this.connections.values()) conn.closeUserRow();
    }

    /** A leg's motion director: the service for the primary (base avatar),
     *  the leg's own for a peer. */
    _directorOf(conn) {
        return conn === this.primary ? this.env.services.motion_director : conn._motion;
    }

    /** Group calls: the other companions hear `conn`'s lines as its voice
     *  reaches each one, and stop listening when its turn is over — the
     *  same listening face the user's words get. */
    _relaySpokenLines(conn, director) {
        const others = () => [...this.connections.values()].filter((c) => c !== conn && !c.isTerminal);
        const name = () => conn.agentName || _t("Companion");
        director.onLineSpoken = (line) => {
            for (const other of others()) this._directorOf(other)?.hearCompanionLine?.(name(), line);
        };
        director.onTurnSpoken = (cut) => {
            for (const other of others()) this._directorOf(other)?.hearCompanionEnd?.(name(), cut);
        };
    }

    activePeers() {
        return [...this.connections.values()].filter(
            (c) => c.role === "peer" && !c.isTerminal,
        );
    }

    /** All live legs, primary first — the candidate roster sent to the
     *  LLM director (primary is the last-resort answerer). */
    _participants() {
        const out = [{
            key: "primary",
            name: this.primary.agentName || this.state.agentName || _t("Assistant"),
        }];
        for (const peer of this.activePeers()) {
            out.push({ key: peer.connId, name: peer.agentName || "" });
        }
        return out;
    }

    /** Generic speaker label for the human's relayed lines. Deliberately
     *  NOT the user's real name — if an agent should know the user's name,
     *  that belongs in its system prompt (include_user_name_in_prompt) or
     *  memories, not leaked through call plumbing. */
    _userLabel() {
        return _t("User");
    }

    _setFloor(conn) {
        this._floorConnId = conn ? conn.connId : null;
    }

    /** One line naming everyone CURRENTLY in the call — appended to join/
     *  leave notes so agents never rely on stale history for the roster
     *  (a resumed conversation can mention companions who are long gone). */
    /** A manual outfit switch (fullscreen dropdown, mascot picker) during a
     *  live call: let the primary know what they now have on, silently —
     *  parked as deferred context so it rides in ahead of their next
     *  response rather than prompting one. Not recorded: it's a nudge about
     *  the present, and the server already tracks the outfit itself. The
     *  change_outfit tool path needs nothing — the model chose that one. */
    noteOutfitChange(outfitName, { id = 0 } = {}) {
        if (this.state.status !== "live" || !this.primary || this.primary.isTerminal) return;
        const name = (outfitName || "").trim();
        if (!name) return;
        const text = Number(id) === 0
            ? `The user switched you back to your main outfit, "${name}" - that is what you have on now.`
            : `The user switched your outfit to "${name}" - that is what you have on now.`;
        this.primary.queueDeferredContext(
            `[System] (call context) ${text} ${outfitMovesNote(this.state.avatar, id)} No need to comment on it unless it comes up.`);
    }

    /** Background the primary must see in its very next reply, whoever
     *  triggers it (an idle event's silent chat). Queued like the outfit
     *  note - text sent ahead of the user's next spoken turn is hidden from
     *  the reply to it (see queueDeferredContext) - and the next server-VAD
     *  reply is refreshed to include it (onAgentResponseStarted). */
    queueSilentContext(text) {
        if (!this.primary || this.primary.isTerminal) return;
        this.primary.queueDeferredContext(text);
        this._refreshNextAutoReply = true;
    }

    _rosterNote() {
        const names = this._participants().map((p) => p.name).filter(Boolean);
        return `Participants currently in the call: the user and ${names.join(", ")}. ` +
            `If earlier conversation mentions any other companion, they are NOT in the call now — do not address them.`;
    }

    /** Inject a hidden [System] note into every live leg (optionally
     *  skipping one). Join/leave announcements must reach ALL agents — a
     *  peer that only the primary knows about keeps getting addressed as a
     *  ghost by the other peers.
     *
     *  `record: true` additionally persists the note (role 'system', without
     *  the label prefix) to each leg's session so join/leave events survive
     *  into resumed sessions — agents remember who was called in and when
     *  they left. Ephemeral steering nudges should NOT set it. */
    _broadcastSystemNote(text, { except = null, record = false } = {}) {
        for (const conn of this.connections.values()) {
            if (conn === except || conn.isTerminal) continue;
            // Primary has live audio input — immediate text injections get
            // lost behind its audio turns (xAI quirk; see
            // queueDeferredContext). Defer; peers take them immediately.
            if (conn === this.primary) {
                conn.queueDeferredContext(`[System]: ${text}`);
            } else {
                conn.injectContextItem(`[System]: ${text}`, { promptResponse: false });
            }
            if (record) {
                conn.recordMessage({ role: "system", content: text });
            }
        }
    }

    /** Extra /voice/session/start params per leg. Peers run with manual
     *  turn detection (they only speak when the director says so) and are
     *  linked to the primary session for history grouping; every leg gets
     *  the other participants' names so the server can inject a group-call
     *  note into its instructions. */
    getGroupCallParams(conn) {
        const others = this._participants()
            .filter((p) => p.key !== conn.connId)
            .map((p) => p.name)
            .filter(Boolean);
        if (conn.role === "peer") {
            return {
                manual_turn: true,
                call_parent_session_id: this.primary?.state?.sessionId || null,
                group_peers: others,
                // Invited agents continue their most recent session instead
                // of starting amnesiac — same semantics as the solo "Resume
                // last" button. Ignored by the server whenever an explicit
                // resume_session_id is passed (the compaction-restart path).
                resume_last: true,
            };
        }
        // Primary leg: only relevant on a compaction restart while peers
        // are live (a fresh solo start has no peers yet).
        return others.length ? { group_peers: others } : {};
    }

    /** Synchronous pre-check shared by the UI path and the
     *  add_agent_to_call browser tool: can this agent join right now? */
    canAddAgentToCall(agentId) {
        if (this.state.status !== "live") {
            return { ok: false, reason: _t("Start a call before adding another agent.") };
        }
        agentId = Number(agentId);
        if (!agentId) {
            return { ok: false, reason: _t("Unknown agent.") };
        }
        // state.peers covers still-connecting legs; activePeers covers live
        // ones whose roster entry might already be gone mid-teardown.
        if (Number(this.state.agentId) === agentId
            || this.state.peers.some((p) => Number(p.agentId) === agentId)
            || this.activePeers().some((p) => Number(p.state.agentId) === agentId)) {
            return { ok: false, reason: _t("That agent is already in the call.") };
        }
        return { ok: true };
    }

    /** Add another agent to the live call: opens a second xAI websocket
     *  (deaf, manual-turn), resumes the agent's most recent session so it
     *  keeps its memory of past conversations (server-side resume_last),
     *  loads its avatar beside the primary one, and announces the arrival.
     *  It receives NO pre-join transcript — like anyone walking into a
     *  call, it only hears the conversation from the moment it joins. */
    /** Silently re-add the agents from the resumed session's last group
     *  call. Their legs resume their own sessions (memory intact), so a
     *  greeting round would read as amnesia — the silent join path skips
     *  it. Skips anyone already in the call, making the restore idempotent
     *  across resume paths. */
    async _restoreCallRoster() {
        const roster = this.primary?._callPeerAgents || [];
        if (this.primary) this.primary._callPeerAgents = [];
        if (!roster.length) return;
        await this._waitForLive(this.primary, 15000);
        if (this.primary.state.status !== "live") return;
        for (const r of roster) {
            const id = Number(r.agent_id);
            if (!id || id === Number(this.primary.state.agentId)) continue;
            if (this.state.peers.some((p) => Number(p.agentId) === id)) continue;
            try {
                await this.addAgentToCall(id, r.agent_name || "", { silent: true });
            } catch (e) {
                console.error("[voice] call roster restore failed", e);
            }
        }
    }

    async addAgentToCall(agentId, agentName = "", { silent = false } = {}) {
        this.noteActivity();
        const check = this.canAddAgentToCall(agentId);
        if (!check.ok) {
            this.env.services.notification?.add?.(check.reason, { type: "warning" });
            return false;
        }
        agentId = Number(agentId);
        const connId = `peer-${++this._peerSeq}`;
        const conn = new AgentConnection(this.env, this, {
            connId,
            role: "peer",
            state: makeConversationState(),
        });
        this.connections.set(connId, conn);
        this.state.peers.push({
            connId,
            agentId,
            agentName: agentName || "",
            status: "connecting",
        });
        let ok = false;
        try {
            ok = await conn.start(agentId);
        } catch (e) {
            console.error("[voice] add-to-call start failed", e);
        }
        if (!ok || conn.state.status === "error") {
            const msg = conn.state.errorMessage || _t("Could not add the agent to the call.");
            this.env.services.notification?.add?.(msg, { type: "danger" });
            this.connections.delete(connId);
            this.state.peers = this.state.peers.filter((p) => p.connId !== connId);
            conn._motion?.dispose();
            conn._motion = null;
            peerNeuralMotion(connId, null);
            return false;
        }
        // Update the roster entry with the server-confirmed name.
        const entry = this.state.peers.find((p) => p.connId === connId);
        if (entry) {
            entry.agentName = conn.agentName || agentName || "";
            entry.status = "live";
        }
        // Wait for the leg to actually reach "live" (ws open + session
        // configured) before injecting context — items sent earlier drop.
        await this._waitForLive(conn, 15000);
        if (conn.isTerminal) return false;

        if (silent) {
            // Window-handoff restore (mascot pop-out/in): this peer isn't
            // NEW to the conversation — its resumed session already carries
            // the original join/group notes and everything said since, so
            // the full join ceremony (join note, room broadcast, greeting
            // round) would read as amnesia and set off a chatter cascade.
            // Reconnect quietly; whoever speaks next goes through the
            // normal director flow.
            conn.injectContextItem(
                _t("[System]: The call reconnected after a window change on the user's side. "
                    + "Do not greet or announce yourself — simply continue the "
                    + "conversation from where it left off."),
                { promptResponse: false },
            );
            return true;
        }

        // Deliberately NO transcript seed: someone walking into a call
        // realistically doesn't know what was said before they arrived, and
        // handing the newcomer the recent lines broke that illusion (it
        // reacted to conversation it "couldn't" have heard). The other
        // participants can catch it up in-conversation if it matters. The
        // short join note still goes in — live and persisted (role 'system')
        // so the resumed record reads naturally: previous conversations →
        // "you were called into a live call" → the group conversation.
        const joinNote = _t(
            "You are joining a live voice call already in progress. " +
            "You have not heard what was said before you joined."
        );
        conn.injectContextItem(`[System]: ${joinNote}`, { promptResponse: false });
        conn.recordMessage({ role: "system", content: joinNote });
        // Tell everyone already in the call who just walked in (the
        // primary's instructions were rendered before the group existed,
        // and other peers' group notes don't include the newcomer).
        this._broadcastSystemNote(
            `${conn.agentName || _t("Another companion")} has joined the voice call. ` +
            `Messages prefixed with a name in brackets were spoken by that participant. ` +
            `Only respond when you are addressed or when it is naturally your turn. ` +
            `When chatting with the other companion(s), do not close your turns by ` +
            `inviting the user back in ("jump back in whenever you're ready") — the ` +
            `user hears everything and will interject when they wish. ` +
            this._rosterNote(),
            { except: conn, record: true },
        );
        // Let the newcomer greet the room (one response, floor then returns
        // to the user unless someone is addressed). Hold the greeting until
        // every other leg's in-flight speech has played out — the joiner may
        // have been summoned by an agent (add_agent_to_call) whose spoken
        // follow-up ("getting Bob now…") is still streaming on ITS leg.
        const userTurns = this._userTurnSeq;
        for (const other of this.connections.values()) {
            if (other === conn || other.isTerminal) continue;
            await this._waitForPlayoutEnd(other, this._directorGeneration);
        }
        // Same natural beat as agent-to-agent handoffs — the greeting
        // shouldn't start the instant the previous speaker's audio cuts.
        await new Promise((r) => setTimeout(r, INTER_TURN_PAUSE_MS));
        if (conn.isTerminal) return false;
        // The user spoke meanwhile ("Ara, say something…"): their turn owns
        // the floor and is being routed. The greeting's generation bump
        // below would drop that routing and leave them unanswered, so the
        // newcomer skips it — answering the user is its hello.
        if (this._userTurnSeq !== userTurns) {
            console.log(`[voice] ${conn.agentName || conn.connId} joined while the user spoke — no greeting`);
            return true;
        }
        this._consecutiveAgentTurns = 0;
        // The greeting owns the floor: invalidate any agent-chatter
        // deliberation still pending from before the join, so it can't
        // grant another companion right over the newcomer's hello.
        this._directorGeneration++;
        conn.injectContextItem(
            _t("[System]: You have just joined the call. Briefly greet the participants in character."),
            { promptResponse: true },
        );
        this._setFloor(conn);
        return true;
    }

    /** Remove a peer agent from the call (its session ends server-side and
     *  its avatar leaves the scene). The departure announcement happens in
     *  onConnectionEnded so it also covers legs that die on their own. */
    async removeAgentFromCall(connId) {
        this.noteActivity();
        const conn = this.connections.get(connId);
        if (!conn || conn.role !== "peer") return;
        // 'removed', not 'client': a deliberate removal unlinks the leg
        // from the call server-side, so the resume-time roster restore
        // doesn't bring this agent back. Whole-call teardown keeps the
        // link (reason 'client') — that roster SHOULD restore.
        await conn.end("removed");
    }

    /** Synchronous pre-check for the remove_agent_from_call browser tool:
     *  can this agent be disconnected right now? Returns the peer's connId
     *  on success so the caller doesn't need a second lookup. */
    canRemoveAgentFromCall(agentId) {
        agentId = Number(agentId);
        if (!agentId) {
            return { ok: false, reason: _t("Unknown agent.") };
        }
        if (Number(this.state.agentId) === agentId) {
            return {
                ok: false,
                reason: _t("The main companion of this call cannot be removed — only the user can end the call itself."),
            };
        }
        const peer = this.activePeers().find((p) => Number(p.state.agentId) === agentId);
        if (!peer) {
            return { ok: false, reason: _t("That companion is not currently in the call.") };
        }
        return { ok: true, connId: peer.connId };
    }

    /** Agent-initiated whole-call hangup (the end_call tool): same farewell
     *  choreography as removeAgentFromCallWhenIdle, but every leg drains and
     *  then the WHOLE call ends. The grace beat lets the tool caller's
     *  post-tool goodbye start; the playout wait lets it finish. Reason
     *  'agent' keeps it distinguishable from a user click (the mascot's
     *  flash badge cares). Fire-and-forget from the dispatcher. */
    async endCallWhenIdle() {
        // Read by a repeat end_call (often called again inside the goodbye):
        // it must not ask for another goodbye, or each one owes the next. A
        // token, so a hangup still draining from an earlier call can neither
        // clear a newer call's flag nor end that call (start() drops it).
        const token = {};
        this.endingCall = token;
        try {
            await new Promise((r) => setTimeout(r, 1500));
            // Plain drain poll, NOT _waitForPlayoutEnd: its generation-bump abort
            // would fire on ordinary group-call chatter and cut the goodbye off
            // mid-word. A user barge-in cancels the active response anyway, so
            // the loop still exits promptly if the user talks over the farewell.
            const deadline = Date.now() + 30000;
            const anyBusy = () => [...this.connections.values()].some(
                (c) => !c.isTerminal
                    && (c._responseInFlight || c._pendingToolReply
                        || c._toolReplyStarting || c._assistantAudioActive()));
            while (anyBusy() && Date.now() < deadline) {
                await new Promise((r) => setTimeout(r, 150));
            }
            if (this.primary._sessionEnded) return false;   // user beat us to it
            if (this.endingCall !== token) return false;    // ...and started another call
            await this.end("agent");
            return true;
        } finally {
            if (this.endingCall === token) this.endingCall = null;
        }
    }

    /** Graceful, agent-initiated disconnect: wait out the farewell before
     *  pulling the plug. A short grace period lets the tool caller's
     *  post-tool reply START (function_call_output → response.create takes
     *  a beat — and for a self-disconnect that reply IS the goodbye, spoken
     *  on the very leg being removed), then the target's playout drains
     *  before the leg ends. Fire-and-forget from the dispatcher. */
    async removeAgentFromCallWhenIdle(connId) {
        const conn = this.connections.get(connId);
        if (!conn || conn.role !== "peer") return false;
        await new Promise((r) => setTimeout(r, 1500));
        // Ignore the result: a user barge-in aborts the wait early, but the
        // disconnect was requested and still happens.
        await this._waitForPlayoutEnd(conn, this._directorGeneration);
        await this.removeAgentFromCall(connId);
        return true;
    }

    /** Poll a leg until it's live (or terminal / timeout). */
    _waitForLive(conn, timeoutMs = 15000) {
        return new Promise((resolve) => {
            const deadline = Date.now() + timeoutMs;
            const check = () => {
                if (conn.state.status === "live" || conn.isTerminal || Date.now() >= deadline) {
                    resolve();
                    return;
                }
                setTimeout(check, 100);
            };
            check();
        });
    }

    /** Last N user/assistant rows of the visible transcript as
     *  speaker-labelled lines (tool rows skipped). */
    _recentTranscriptLines(limit) {
        const primaryName = this.primary.agentName || _t("Assistant");
        const rows = (this.state.messages || [])
            .filter((m) => m.role === "user" || m.role === "assistant")
            .slice(-limit);
        return rows.map((m) => {
            const who = m.role === "user"
                ? this._userLabel()
                : (m.speaker || primaryName);
            return `[${who}]: ${m.content}`;
        });
    }

    // ------------------------------------------------------------------
    // Connection lifecycle hooks (called by AgentConnection)
    // ------------------------------------------------------------------

    onConnectionEnded(conn) {
        if (conn.role === "peer") {
            this.connections.delete(conn.connId);
            this.state.peers = this.state.peers.filter((p) => p.connId !== conn.connId);
            conn._motion?.dispose();
            conn._motion = null;
            peerNeuralMotion(conn.connId, null);
            const renderer = this.env.services.voice_avatar_renderer;
            renderer?.removePeer?.(conn.connId);
            if (conn.lipsyncChannel) {
                this.env.services.voice_lipsync?.removeChannel?.(conn.lipsyncChannel);
            }
            if (this._floorConnId === conn.connId) this._floorConnId = null;
            // Announce the departure to every remaining leg — with the
            // updated roster — but only for participants the room actually
            // met (_everLive), and not while the whole call is tearing down.
            if (conn._everLive && conn.agentName && !this.primary._sessionEnded) {
                this._broadcastSystemNote(
                    `${conn.agentName} has left the voice call. Do not address them anymore. ` +
                    this._rosterNote(),
                    { record: true },
                );
            }
            return;
        }
        // Primary leg went down (End click, ws death, cap) — the call is
        // over; take every peer down with it. Fire-and-forget: each peer's
        // end() re-enters this hook on the peer branch above.
        for (const peer of [...this.connections.values()]) {
            if (peer.role === "peer" && !peer._sessionEnded) {
                peer.end("primary-ended").catch(() => {});
            }
        }
        this._floorConnId = null;
        this._suppressPrimaryOnce = false;
        this._owedUserTurn = null;
        this._consecutiveAgentTurns = 0;
        this._userTurnNudgeSent = false;
        // However the call died (End click, ws death, token cap, idle
        // hangup), there's nothing left to time out.
        this._stopInactivityWatch();
        // Background music stops with the call, and so do sound effects.
        backgroundMusic.callEnded();
        soundEffects.callEnded();
    }

    // ------------------------------------------------------------------
    // Avatar routing
    // ------------------------------------------------------------------

    /** Build the renderer adapter for a leg. Primary drives the base
     *  avatar; peers drive their own peer slot. Tool dispatchers and the
     *  lipsync listener call through this so each agent's emotions,
     *  gestures, outfits and visemes land on ITS model. */
    buildAvatarApi(conn) {
        const renderer = () => this.env.services.voice_avatar_renderer;
        if (conn.role === "primary") {
            return {
                setVowels: (v) => renderer()?.setVowels?.(v),
                setSpeakingIntensity: (v) => renderer()?.setSpeakingIntensity?.(v),
                setEmotion: (e, o) => renderer()?.setEmotion?.(e, o),
                playGesture: (u, o) => renderer()?.playGesture?.(u, o),
                hasRigMotion: (url) => !!renderer()?.hasRigMotion?.(url),
                playComboGesture: (c) => {
                    const r = renderer();
                    if (r?.isComboRunning?.(c)) return "running";
                    r?.playComboGesture?.(c);
                    this._notifyComboPartner(conn, c);
                    return "started";
                },
                stopGesture: () => renderer()?.stopGesture?.(),
                isGestureBusy: () => !!renderer()?.isGestureBusy?.(),
                // What a toy routine has them busy with (base avatar only:
                // the toys play with the main companion).
                toyBusy: () => renderer()?.toyBusy || null,
                // The toy-box mount they're up on, if any (mounts.js).
                riding: () => renderer()?.riding?.note || null,
                setOutfit: (u, i) => renderer()?.setOutfit?.(u, i),
                resetExpression: () => renderer()?.resetExpression?.(),
                setBackground: (bg) => renderer()?.setBackground?.(bg),
                // move_around (base avatar only — a group call's row layout
                // leaves a peer nowhere to walk, so its adapter lacks this).
                stageMove: (action) => renderer()?.stageMove?.(action),
                // Motion director signals (base avatar only — peers neither
                // fidget nor get speech gestures, so their adapter lacks these).
                setConversationState: (s) => this.env.services.motion_director?.setConversationState?.(s),
                onAssistantTranscript: (d, ahead) => this.env.services.motion_director?.onAssistantTranscript?.(d, ahead),
                noteExpressionTool: () => this.env.services.motion_director?.noteExpressionTool?.(),
                toolStarted: (c, n, r) => this.env.services.motion_director?.toolStarted?.(c, n, r),
                toolEnded: (c, r) => this.env.services.motion_director?.toolEnded?.(c, r),
                toolsCleared: () => this.env.services.motion_director?.toolsCleared?.(),
                prepareBackgroundPortal: (bg) => this.env.services.motion_director?.prepareBackgroundPortal?.(bg),                // Live audio-schedule probe, for diagnosing gesture timing.
                audioLookahead: () => conn._audioLookaheadSec?.() ?? 0,
                // A sound effect's length: this leg's next words start after it.
                holdSpeechFor: (seconds) => conn.holdSpeechFor?.(seconds),
            };
        }
        const id = conn.connId;
        // Kept across a compaction restart, which builds the adapter again.
        if (!conn._motion) {
            conn._motion = new MotionDirector(this.env, {
                peer: conn, shared: this.env.services.motion_director,
            });
            this._relaySpokenLines(conn, conn._motion);
        }
        return {
            setVowels: (v) => renderer()?.setPeerVowels?.(id, v),
            setSpeakingIntensity: (v) => renderer()?.setPeerSpeakingIntensity?.(id, v),
            setEmotion: (e) => renderer()?.setPeerEmotion?.(id, e),
            playGesture: (u, o) => renderer()?.playPeerGesture?.(id, u, o),
            hasRigMotion: (url) => !!renderer()?.hasRigMotion?.(url, id),
            // The combo machinery is anchored on the BASE avatar. A
            // peer-triggered combo whose partner IS the base avatar works by
            // swapping the roles: the primary performs the partner half, and
            // the triggering peer is picked up as the live "partner" via the
            // borrow-by-avatar-id path. Any other shape (partner is a third
            // character) still falls back to the peer's half solo.
            playComboGesture: (c) => {
                const r = renderer();
                if (!r?.playComboGesture || !c) return;
                if (r.isComboRunning?.(c)) return "running";
                const baseAvatarId = r._currentAvatarPayload?.id;
                const peerAvatarId = conn.state?.avatar?.id;
                if (!baseAvatarId || !c.partner_avatar_id
                    || Number(c.partner_avatar_id) !== Number(baseAvatarId)) {
                    console.warn(`[voice] peer combo ${c.gesture_enum}: partner is not the base avatar — playing solo half`);
                    r.playPeerGesture?.(id, c.vrma_url, { loop: !!c.loop });
                    return "solo";
                }
                // Placement slots: for SYMMETRIC combos (both halves play the
                // same clip) the two authored spots are interchangeable, so
                // give each character the spot nearest where it already
                // stands — the pair steps inward instead of crossing sides
                // (Ara leaping a metre left reads as broken staging).
                // Asymmetric combos keep placements bound to their clip half:
                // there the position IS the choreography.
                const symmetric = c.vrma_url === c.partner_vrma_url;
                const baseX = r.vrm?.scene?.position?.x ?? 0;
                const baseKeepsOwnSlot = symmetric
                    && Math.abs((c.base_offset_x || 0) - baseX)
                        <= Math.abs((c.partner_offset_x || 0) - baseX);
                const slotFor = (who) => (who === "base") === baseKeepsOwnSlot
                    ? { x: c.base_offset_x, y: c.base_offset_y, z: c.base_offset_z,
                        yaw: c.base_yaw, pitch: c.base_pitch, roll: c.base_roll }
                    : { x: c.partner_offset_x, y: c.partner_offset_y, z: c.partner_offset_z,
                        yaw: c.partner_yaw, pitch: c.partner_pitch, roll: c.partner_roll };
                const basePos = slotFor("base");
                const peerPos = slotFor("peer");
                r.playComboGesture({
                    ...c,
                    vrma_url: c.partner_vrma_url,
                    partner_vrma_url: c.vrma_url,
                    partner_avatar_id: peerAvatarId || false,
                    partner_vrm_url: conn.state?.avatar?.vrm_url || c.partner_vrm_url,
                    base_offset_x: basePos.x,
                    base_offset_y: basePos.y,
                    base_offset_z: basePos.z,
                    base_yaw: basePos.yaw,
                    base_pitch: basePos.pitch,
                    base_roll: basePos.roll,
                    partner_offset_x: peerPos.x,
                    partner_offset_y: peerPos.y,
                    partner_offset_z: peerPos.z,
                    partner_yaw: peerPos.yaw,
                    partner_pitch: peerPos.pitch,
                    partner_roll: peerPos.roll,
                    // The config's partner_scale sized the ORIGINAL partner
                    // (now the base performer, which can't be scaled) — the
                    // live borrowed peer keeps its natural size.
                    partner_scale: 1.0,
                });
                this._notifyComboPartner(conn, c);
                return "started";
            },
            stopGesture: () => renderer()?.stopPeerGesture?.(id),
            isGestureBusy: () => !!renderer()?.isPeerGestureBusy?.(id),
            toyBusy: () => renderer()?._peers?.get(id)?.toyBusy || null,
            setOutfit: (u, i) => renderer()?.setPeerOutfit?.(id, u, i),
            resetExpression: () => {},
            setBackground: (bg) => renderer()?.setBackground?.(bg),
            // The peer's own motion director: face director, speech
            // gestures and fidgets on its avatar, as the base avatar has.
            setConversationState: (s) => conn._motion?.setConversationState(s),
            onAssistantTranscript: (d, ahead) => conn._motion?.onAssistantTranscript(d, ahead),
            noteExpressionTool: () => conn._motion?.noteExpressionTool(),
            toolStarted: (c, n, r) => conn._motion?.toolStarted(c, n, r),
            toolEnded: (c, r) => conn._motion?.toolEnded(c, r),
            toolsCleared: () => conn._motion?.toolsCleared(),
            prepareBackgroundPortal: (bg) => conn._motion?.prepareBackgroundPortal(bg),            audioLookahead: () => conn._audioLookaheadSec?.() ?? 0,
            // A sound effect's length: this leg's next words start after it.
            holdSpeechFor: (seconds) => conn.holdSpeechFor?.(seconds),
        };
    }

    /** Tell the OTHER leg of a two-character gesture that its body was
     *  just borrowed. The renderer stages a combo silently, so without this
     *  the partner companion has no idea it's mid-dance and casually breaks
     *  it with a greeting wave. Stored for their next turn (no prompted
     *  response) — the trigger keeps the floor. Resolved the same way the
     *  renderer picks a live partner: avatar id, then VRM url. No-op when
     *  the partner is a spawned prop rather than a call participant. */
    _notifyComboPartner(triggerConn, combo) {
        if (!combo) return;
        let partner = null;
        if (triggerConn.role === "primary") {
            partner = [...this.connections.values()].find((c) => {
                const av = c !== this.primary && c.state?.avatar;
                if (!av) return false;
                return (combo.partner_avatar_id && Number(av.id) === Number(combo.partner_avatar_id))
                    || (combo.partner_vrm_url && av.vrm_url === combo.partner_vrm_url);
            }) || null;
        } else {
            // Peer-triggered combos only stage when the partner IS the base
            // avatar (see the role swap above), so the primary is the one.
            partner = this.primary;
        }
        if (!partner) return;
        const who = triggerConn.agentName || "Your call partner";
        const how = combo.loop
            ? "It loops until one of you plays 'idle' or another gesture - be conscious not to break it by accident"
            : "It runs until the clip finishes";
        const text = `[Avatar] ${who} just started the two-character gesture '${combo.gesture_enum}' with you — `
            + `your body is already performing the other half. Nothing to do on your side: do NOT play this `
            + `gesture yourself (that only restarts it). ${how}. No need to comment on it unless it comes up.`;
        // Same delivery split as the line relay: the primary loses text
        // items injected ahead of an audio turn, so its copy waits in the
        // deferred queue and flushes right before its next response.
        if (partner === this.primary) partner.queueDeferredContext(text);
        else partner.injectContextItem(text, { promptResponse: false });
    }

    /** Role-dependent avatar wiring at session start. Primary keeps the
     *  exact legacy behaviour (configure + background guard + lazy VRM
     *  load); peers load a second VRM into the shared scene. */
    configureAvatarForConnection(conn, payload) {
        const renderer = this.env.services.voice_avatar_renderer;
        if (!renderer) return;
        if (conn.role === "peer") {
            if (payload.avatar?.vrm_url) {
                renderer.setPeerAvatar?.(conn.connId, payload.avatar)
                    .catch?.((e) => console.error("[voice] peer avatar load failed", e));
            }
            conn._motion?.setFaceDirector(!!payload.face_director);
            // Their own neural motion: the call's settings with their avatar's model and style.
            peerNeuralMotion(conn.connId, payload.neural_motion || null)?.setFaceDirector(!!payload.face_director);
            return;
        }
        // active_background is resolved server-side, but an explicit pick
        // made in the fullscreen dropdown beats it — see the guard notes in
        // full_view._hydrateAvatar.
        const keepUserBackground = this.state.backgroundPickedByUser;
        // Rule-driven motion for the base avatar (state idles / fidgets /
        // word gestures). Reloads the library every call so a folder added
        // under data/assets/motion is live on the next call.
        this.env.services.motion_director?.start?.().catch?.(() => {});
        this.env.services.motion_director?.setSpeechGestures?.(!!payload.speech_gestures);
        this.env.services.motion_director?.setFaceDirector?.(!!payload.face_director);
        neuralMotion.configure(payload.neural_motion || null);
        neuralMotion.setFaceDirector(!!payload.face_director);
        if (this.env.services.motion_director) this._relaySpokenLines(conn, this.env.services.motion_director);
        // Not in the main outfit as the call opens: one silent line so the
        // companion knows what they have on, whether it was switched by
        // hand mid-call last time (never recorded) or while idle. Deferred,
        // so it lands right before the first response — a speak-first
        // companion can even react to it — without prompting one itself.
        if (payload.current_outfit_name) {
            conn.queueDeferredContext(
                `[System] (call context) You currently have on your "${payload.current_outfit_name}" outfit. `
                + `No need to comment on it unless it comes up.`);
        }
        if (payload.avatar) {
            renderer.configureFromAvatar(payload.avatar);
            if (!keepUserBackground && payload.active_background !== undefined && renderer.setBackground) {
                renderer.setBackground(payload.active_background || null);
            }
            // Only when no surface has loaded or is loading the avatar: the
            // mascot pop-out starts its own load (in the recorded outfit)
            // and resumes the call at once, and this base-outfit load would
            // supersede it.
            if (payload.avatar.vrm_url && !renderer.vrm && !renderer._loadingVrmPromise) {
                renderer.loadVRM(payload.avatar.vrm_url).catch((e) => {
                    console.error("[voice] avatar VRM load failed", e);
                });
                if (payload.avatar.vrma_idle_url) {
                    renderer.loadVRMA(payload.avatar.vrma_idle_url).catch(() => {});
                }
            }
        }
        if (!keepUserBackground) {
            this.state.activeBackground = payload.active_background || null;
        }
        // Background music follows the call from here, and the background
        // in view starts its own track if it names one.
        backgroundMusic.callStarted(this, this.state.agentId, renderer._currentBackground);
    }

    // ------------------------------------------------------------------
    // Turn orchestration hooks (called by AgentConnection)
    // ------------------------------------------------------------------

    /** What the user has said so far, while they are still speaking
     *  (streaming transcription): the base avatar's listening face. */
    onUserPartial(conn, text) {
        if (conn !== this.primary) return;
        this.env.services.motion_director?.onUserPartial?.(text);
        // Every companion on the call hears it, each with their own face.
        for (const peer of this.activePeers()) peer._motion?.onUserPartial(text);
    }

    /** The user stopped speaking (primary leg's VAD): the peers stop
     *  listening too. The primary's own director already heard it. */
    onUserSpeechStopped(conn) {
        if (conn !== this.primary) return;
        for (const peer of this.activePeers()) peer._motion?.setConversationState({ listening: false });
    }

    /** The user's spoken words arrived (primary leg's transcription). Relay
     *  them to every peer, then let the LLM director pick who answers.
     *  The primary's server-VAD auto-response is held back while the
     *  director deliberates so the answer can come from any leg.
     *  `joinedRow`: the primary added `text` onto the user's open row (a
     *  sentence a pause cut short) — the whole row as it now reads. */
    onUserTranscript(conn, text, joinedRow = null) {
        this.noteActivity();
        if (conn === this.primary) this._userVoiceAt = Date.now();
        this.idleEvents.noteUser();
        this.coach.noteUser();
        // The base avatar's listening face (face director, when on).
        if (conn === this.primary) {
            this.env.services.motion_director?.onUserLine?.(text);
            for (const peer of this.activePeers()) peer._motion?.onUserLine(text);
        }
        if (conn !== this.primary || !this.hasPeers()) return;
        this._directorGeneration++;
        const generation = this._directorGeneration;
        this._consecutiveAgentTurns = 0;
        this._userTurnNudgeSent = false;
        const label = this._userLabel();
        for (const peer of this.activePeers()) {
            peer.injectContextItem(`[${label}]: ${text}`, { promptResponse: false });
            // Full-conversation tracking: the user's words belong in every
            // leg's session record, not just the primary's (which persists
            // them via its own transcription append). A joined sentence
            // stays one row here too while this leg still holds its copy.
            if (!joinedRow) {
                peer.recordMessage({ role: "user", content: text }, { holdOpen: true });
            } else if (!peer.reviseHeldUserRow(joinedRow)) {
                peer.recordMessage({ role: "user", content: text });
            }
        }
        // Kill primary's server-VAD auto-response for this turn — whether it
        // already started (cancel) or is yet to arrive (one-shot suppression
        // consumed in onAgentResponseStarted). The director's pick gets an
        // explicit response request instead.
        this._suppressPrimaryOnce = true;
        this.primary.cancelActiveResponse("director-deliberating");
        this._owedUserTurn = text;
        this._routeUserTurn(text, generation);
    }

    /** The primary's VAD heard "speech" that brought no new words: a noise,
     *  an echo, music coming back up after the duck. xAI then re-sends the
     *  turn it already transcribed, which _extractNewUserSpeech strips to
     *  nothing (measured live). Its speech_started still cut off every peer
     *  and staled the routing of the user's turn, so a turn nobody has
     *  answered yet would get no reply: route it again, once. Not after an
     *  answered turn (answering a noise intrudes), not while the user is
     *  speaking again, and not while the primary replies: its VAD
     *  auto-reply to the segment already answers the re-sent turn. */
    onUserTurnWithoutWords(conn) {
        if (conn !== this.primary || !this.hasPeers() || !this._owedUserTurn) return;
        if (conn._userSpeaking || conn._responseInFlight) return;
        const text = this._owedUserTurn;
        this._owedUserTurn = null;
        console.log("[voice] director: speech with no words cut off the user's turn — routing it again");
        // The voice pipeline answers such a turn itself, after its final
        // (session.py _settle_owed): held back like any auto-response.
        this._suppressPrimaryOnce = true;
        this._directorGeneration++;
        this._routeUserTurn(text, this._directorGeneration);
    }

    /** Ask the LLM director which agent answers the user's turn, then grant
     *  it the floor. The user just spoke, so SOMEONE must answer: when the
     *  director can't decide (unreachable, timeout, or a nonsensical
     *  "user"), the current floor holder answers — whoever the user was
     *  already talking to — then the primary. */
    async _routeUserTurn(text, generation) {
        const candidates = this._participants();
        const decision = await this._askDirector({
            lastLabel: this._userLabel(),
            text,
            candidates,
        });
        // A newer user turn arrived while the director deliberated — that
        // turn's own routing pass owns the floor now.
        if (generation !== this._directorGeneration) return;
        let targetKey = decision && decision !== "user" ? decision : null;
        if (!targetKey && this._floorConnId
            && candidates.some((p) => p.key === this._floorConnId)) {
            targetKey = this._floorConnId;
        }
        let target = (targetKey && this.connections.get(targetKey)) || this.primary;
        if (target.isTerminal) target = this.primary;
        console.log(`[voice] director: user turn routed to ${target.connId} (${target.agentName})`
            + (decision && decision !== "user" ? "" : " (fallback rules)"));
        if (target === this.primary) {
            // Disarm the one-shot suppression — this response is
            // director-granted, not a stray auto-response.
            this._suppressPrimaryOnce = false;
            if (this.primary._deferredContextItems?.length) {
                // The VAD auto-response (possibly already in flight) was
                // assembled BEFORE the deferred peer lines existed in
                // context — kill it, then _maybeCreateResponse flushes the
                // deferred lines and asks fresh with full knowledge.
                this.primary.cancelActiveResponse("context-refresh");
            }
            this.primary._maybeCreateResponse();
        } else {
            this.primary.cancelActiveResponse(`routed-to-${target.connId}`);
            this._grantPeerTurn(target, generation);
        }
        this._setFloor(target);
    }

    /** Give a peer the user's turn. One that can't take it yet — still
     *  joining, mid-compaction, or finishing another reply (its greeting) —
     *  gets it as soon as it can; one that never can hands it to the
     *  primary. requestResponse refuses silently, and the user's turn used
     *  to go unanswered. A reply queued behind a cancel is not a refusal. */
    async _grantPeerTurn(target, generation) {
        if (target.requestResponse() || target._replyAfterCancel) return;
        console.log(`[voice] director: ${target.connId} (${target.agentName}) can't take the turn yet `
            + `(status=${target.state.status}, inFlight=${!!target._responseInFlight}, `
            + `compacting=${!!target.state.compacting}) — waiting`);
        await this._waitForLive(target, 15000);
        await this._waitForPlayoutEnd(target, generation);
        if (generation !== this._directorGeneration) return;
        if (!target.isTerminal && (target.requestResponse() || target._replyAfterCancel)) return;
        console.log(`[voice] director: ${target.connId} never took the turn — the primary answers`);
        this._suppressPrimaryOnce = false;
        this.primary._maybeCreateResponse();
        this._setFloor(this.primary);
    }

    /** The user physically started speaking: they always win the floor.
     *  Silence every leg (the primary's own handler already stopped its
     *  local audio) and invalidate any pending director decision. */
    onUserSpeechStarted(conn) {
        this.noteActivity();
        if (conn === this.primary) this._userVoiceAt = Date.now();
        this.idleEvents.noteUser();
        if (conn !== this.primary) return;
        this._userTurnSeq++;
        this._directorGeneration++;
        console.log(`[voice] chatter: VAD speech_started — generation now ${this._directorGeneration} (pending grants invalidated)`);
        this._consecutiveAgentTurns = 0;
        this._userTurnNudgeSent = false;
        for (const peer of this.activePeers()) {
            peer.cancelActiveResponse("user-barge-in");
            // What the primary's own speech_started tells its director.
            peer._motion?.setConversationState({ listening: true, thinking: false, interrupted: true });
        }
    }

    /** A response started on some leg. Consume the one-shot suppression
     *  when the primary auto-responds to a turn that was routed to a peer. */
    onAgentResponseStarted(conn) {
        this.noteActivity();
        if (conn === this.primary && this._suppressPrimaryOnce) {
            this._suppressPrimaryOnce = false;
            console.log("[voice] suppressing primary auto-response (turn routed to a peer)");
            conn.cancelActiveResponse("routed-away");
        } else if (conn === this.primary && this._refreshNextAutoReply
            && !(conn._liveMemoryStreaming && conn._userSpeaking)) {
            // Silent context was queued for this reply (queueSilentContext).
            // A reply we created ourselves already flushed it; a server-VAD
            // one was built without it, so swap it for one created after the
            // flush - the context refresh group calls do in _routeUserTurn.
            // Not while the user still holds the floor with live memory
            // listening: a reply can start before their speech ends, and
            // _maybeCreateResponse refuses to replace it then, so cancelling
            // it would leave them with no answer at all.
            this._refreshNextAutoReply = false;
            if (conn._deferredContextItems?.length) {
                console.log("[voice] refreshing primary auto-response to include queued context");
                conn.cancelActiveResponse("context-refresh");
                conn._maybeCreateResponse();
            }
        }
    }

    /** An agent finished a spoken turn. Mirror peer speech into the visible
     *  transcript, relay the words into every other leg, then decide
     *  whether another agent should respond (LLM director, hard chain
     *  cap). */
    onAgentFinalTranscript(conn, text) {
        this.noteActivity();
        this.coach.review(conn);
        // The companion's games show what it said (a speech bubble), and
        // games that pace themselves on Neuro's speech_finished get ours.
        // Sent when the transcript is done, which can be a moment before
        // the last of the audio has played.
        if (conn === this.primary && this._gamesConnected) {
            rpc("/api/games/speech", { session_id: conn.state.sessionId, text }).catch(() => {});
        }
        if (!this.hasPeers()) return;
        this._owedUserTurn = null;
        this.closeUserRows();
        if (conn.role === "peer") {
            // Display-only mirror: the peer leg already persisted the row
            // to ITS OWN session via its append queue.
            this.state.messages.push({
                role: "assistant",
                speaker: conn.agentName || _t("Companion"),
                content: text,
                sequence: this.state.messages.length + 1,
                mirrored: true,
            });
        }
        const label = conn.agentName || _t("Companion");
        for (const other of this.connections.values()) {
            if (other === conn || other.isTerminal) continue;
            // Primary: DEFER — xAI loses text items injected before an audio
            // turn, and the user's next spoken turn always lands after this
            // relay. The line is flushed right before the primary's next
            // response, where the model can actually see it.
            if (other === this.primary) {
                other.queueDeferredContext(`[${label}]: ${text}`);
            } else {
                const delivered = other.injectContextItem(`[${label}]: ${text}`, { promptResponse: false });
                if (!delivered) {
                    console.warn(`[voice] relay of ${label}'s line to ${other.connId} `
                        + `(${other.agentName}) was NOT delivered — that leg won't know it was said`);
                }
            }
            // Full-conversation tracking: mirror the line into the other
            // leg's session record with speaker attribution. Replay tells
            // "own speech" from "another agent's speech" by comparing the
            // speaker to the session's agent, so the label matters.
            other.recordMessage({ role: "assistant", speaker: label, content: text });
        }
        this._maybeContinueAgentChatter(conn, text);
    }

    /** Agent-to-agent continuation.
     *
     *  Timing: the transcript `.done` event that triggers this fires when
     *  GENERATION completes — the speaker's audio is usually still playing
     *  out of the scheduled buffer. The who-speaks-next decision (LLM
     *  director) runs during that playout so its latency is hidden, but
     *  the floor is only granted AFTER the audio has fully
     *  drained plus a small natural pause — response.create starts the
     *  reply's audio within a second, and granting early made the second
     *  agent talk over the first one's tail.
     *
     *  Chain cap: up to _maxChainTurns agent→agent turns run freely
     *  (real back-and-forth). When the cap is reached the next agent gets
     *  ONE wrap-up turn with a hidden nudge to hand the conversation back
     *  to the user, after which agent chatter pauses until the user speaks. */
    async _maybeContinueAgentChatter(speaker, text) {
        const others = this._participants().filter((p) => p.key !== speaker.connId);
        if (!others.length) return;
        const generation = this._directorGeneration;
        console.log(`[voice] chatter: ${speaker.connId} (${speaker.agentName}) finished a line — deciding who's next (gen ${generation})`);

        const capReached = this._consecutiveAgentTurns >= this._maxChainTurns;
        if (capReached && this._userTurnNudgeSent) {
            // The wrap-up turn already happened — the floor belongs to the
            // user until they take it (any user turn resets the counter).
            console.log("[voice] chatter: chain cap spent — waiting for the user");
            return;
        }

        // Decide the target while the speaker's audio plays. The LLM
        // director is the sole authority here — no decision (unreachable,
        // timeout, or an explicit "user") means the floor returns to the
        // user.
        let targetKey = null;
        if (!capReached) {
            const decision = await this._askDirector({
                lastLabel: speaker.agentName || _t("Companion"),
                text,
                candidates: others,
            });
            // A user turn (spoken or typed) arrived while we deliberated —
            // the user always outranks agent chatter.
            if (generation !== this._directorGeneration) {
                console.log(`[voice] chatter: decision ${JSON.stringify(decision)} DISCARDED — generation bumped mid-deliberation`);
                return;
            }
            console.log(`[voice] chatter: director → ${JSON.stringify(decision)}`);
            targetKey = decision !== "user" ? decision : null;
        } else {
            // Cap hit: force one wrap-up turn on the next participant (in a
            // two-agent call, simply "the other one").
            targetKey = others[0].key;
        }
        if (!targetKey) {
            console.log("[voice] chatter: waiting for the user");
            return;
        }
        const target = this.connections.get(targetKey);
        if (!target || target.isTerminal) {
            console.log(`[voice] chatter: target ${targetKey} missing/terminal — grant dropped`);
            return;
        }

        // Hold the floor grant until the speaker has actually finished
        // SPEAKING (generation done + playback drained), then leave a beat.
        const drained = await this._waitForPlayoutEnd(speaker, generation);
        if (!drained || generation !== this._directorGeneration) {
            console.log(`[voice] chatter: grant to ${targetKey} dropped after playout wait `
                + `(drained=${drained}, generationBumped=${generation !== this._directorGeneration})`);
            return;
        }
        await new Promise((r) => setTimeout(r, INTER_TURN_PAUSE_MS));
        if (generation !== this._directorGeneration) {
            console.log(`[voice] chatter: grant to ${targetKey} dropped — generation bumped during inter-turn pause`);
            return;
        }
        if (target.isTerminal) return;
        // ANY leg still generating or audibly speaking blocks the grant —
        // not just the target and the primary. With 3+ agents, a sibling
        // continuation may have granted another peer while this one waited
        // on the speaker's playout; granting over it would stack two voices.
        // Dropping is self-correcting: the busy leg's own finished line
        // triggers a fresh director pass.
        const busy = [...this.connections.values()].find(
            (c2) => !c2.isTerminal && (c2._responseInFlight || c2._assistantAudioActive()));
        if (busy) {
            console.log(`[voice] chatter: grant to ${targetKey} dropped — ${busy.connId} is busy `
                + `(inFlight=${!!busy._responseInFlight}, audio=${busy._assistantAudioActive()})`);
            return;
        }

        console.log(`[voice] director: ${target.connId} (${target.agentName}) responds to ${speaker.agentName}`
            + (capReached ? " (wrap-up nudge)" : ""));
        // This grant supersedes every other pending deliberation from older
        // lines — bump the generation so a slower sibling continuation can't
        // double-grant a second speaker over this one.
        this._directorGeneration++;
        this._consecutiveAgentTurns++;
        if (capReached) {
            this._userTurnNudgeSent = true;
            target.injectContextItem(
                `[System]: You companions have been talking among yourselves for a while. ` +
                `Give a brief reply, then hand the conversation back to the user — ` +
                `address them directly, e.g. with a question or an invitation to weigh in.`,
                { promptResponse: false },
            );
        }
        if (target === this.primary) {
            // The primary's context got the speaker's words via the relay
            // above; ask it to take the turn. Disarm any leftover one-shot
            // suppression from a routed-away turn whose auto-response never
            // materialised — this response is director-granted, not a stray.
            this._suppressPrimaryOnce = false;
            this.primary._maybeCreateResponse();
        } else {
            target.requestResponse();
        }
        this._setFloor(target);
    }

    /** Resolve true once `conn` has fully finished its spoken turn —
     *  response no longer in flight, no post-tool follow-up reply still
     *  owed (the silent gap between a function_call_output and its
     *  response.create would otherwise read as "idle"), AND all scheduled
     *  audio played out. Resolves false if the user takes the floor
     *  (generation bump), the leg dies, or a generous safety deadline
     *  passes (long monologues are fine; a wedged schedule is not). */
    _waitForPlayoutEnd(conn, generation) {
        return new Promise((resolve) => {
            const deadline = Date.now() + 120000;
            let nextHeartbeat = Date.now() + 5000;
            const check = () => {
                if (generation !== this._directorGeneration) { resolve(false); return; }
                if (conn.isTerminal) { resolve(false); return; }
                if (!conn._responseInFlight && !conn._pendingToolReply
                    && !conn._toolReplyStarting
                    && !conn._assistantAudioActive()) { resolve(true); return; }
                // Diagnostic heartbeat: name what's still holding the floor —
                // a flag that never clears here is a wedged handover.
                if (Date.now() >= nextHeartbeat) {
                    nextHeartbeat = Date.now() + 5000;
                    console.log(`[voice] chatter: still waiting on ${conn.connId} playout `
                        + `(inFlight=${!!conn._responseInFlight}, pendingTool=${!!conn._pendingToolReply}, `
                        + `toolStarting=${!!conn._toolReplyStarting}, audio=${conn._assistantAudioActive()})`);
                }
                if (Date.now() >= deadline) { resolve(false); return; }
                setTimeout(check, 100);
            };
            check();
        });
    }

    /** Server-side LLM director: given the recent labelled transcript,
     *  which of `candidates` (or the user) should speak next?
     *
     *  Return contract mirrors the server's: a candidate key routes to
     *  that agent; the literal "user" is an EXPLICIT decision to wait for
     *  the user; null means the director was unreachable (no model
     *  configured, timeout, error, garbage answer) — callers apply their
     *  own default (user turns: floor holder; agent turns: wait). */
    async _askDirector({ lastLabel, text, candidates }) {
        const sessionId = this.primary?.state?.sessionId;
        if (!sessionId) return null;
        // 12 lines (the server's cap) rather than a bare minimum: standing
        // user instructions like "keep talking amongst yourselves" must stay
        // inside the director's window across several agent turns.
        const transcript = this._recentTranscriptLines(12);
        // The freshly-finished line may not be in state.messages yet —
        // make sure the director sees it last.
        const lastLine = `[${lastLabel}]: ${text}`;
        if (!transcript.length || transcript[transcript.length - 1] !== lastLine) {
            transcript.push(lastLine);
        }
        const payload = {
            session_id: sessionId,
            transcript,
            participants: candidates.map((p) => ({ key: p.key, name: p.name })),
            user_name: this._userLabel(),
            floor_key: this._floorConnId,
        };
        try {
            const resp = await Promise.race([
                rpc("/api/voice/director/decide", payload),
                new Promise((resolve) => setTimeout(() => resolve(null), DIRECTOR_TIMEOUT_MS)),
            ]);
            if (!resp || !resp.next) return null;
            if (resp.next === "user") return "user";
            return candidates.some((p) => p.key === resp.next) ? resp.next : null;
        } catch (e) {
            console.warn("[voice] director decide failed", e);
            return null;
        }
    }
}

// Exported under the legacy name — services/index.js instantiates the
// singleton (`new VoiceService(env)`), same as before the call-manager
// refactor split the per-leg logic into models/agent_connection.js.
export { VoiceCallService as VoiceService };
