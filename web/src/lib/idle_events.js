// Idle events: when a voice call goes quiet, draw one of the companion's
// configured events by weight and hand its prompt to the companion as a
// hidden note — a check-in after a silence, a topic to riff on, a message
// from the stream's chat to answer. The server stores the list
// (agents.idle_events, cleaned by server/idle_events.py) and sends the
// usable events with the call's start payload; the clock lives here,
// because only the browser knows when the companion's audio actually
// finished playing and when the user last spoke or typed.
//
// Timing:
//   - the quiet stretch counts from the end of PLAYBACK, not from when the
//     reply text arrives, so an event never fires over a line still being
//     spoken;
//   - with a min-max range, every quiet stretch re-rolls its length, so
//     events don't land like clockwork;
//   - a streak of events nobody answers pauses them until someone speaks,
//     types or chats. That is also what lets the idle-hangup watchdog end a
//     forgotten call: every companion turn counts as call activity.
//   - a 'call_start' event is not on the clock at all: one of them is the
//     companion's opening when the call connects (openCall), after which
//     the quiet-time events begin.
//   - a 'sim_chat' event reads a simulated chat (server/chat_sim.py) the way
//     a 'stream_chat' event reads Twitch or YouTube: it takes part in the
//     draw only while that chat has unread messages. Polling a simulated
//     chat is also what keeps its viewers writing.
//   - silent chat injections ('silent_chat') sit outside the draw: after
//     their own quiet time the newest chat is queued as background for the
//     companion's next reply, without asking for one - live chat's, or a
//     simulated chat's when the injection names one. Once per quiet
//     stretch, and again just ahead of an idle event's prompt, so what the
//     companion says then is said with the chat as it stands.
//   - a context summary waiting to be applied goes first: nothing new starts
//     until its swap has run (see AgentConnection._maybeRunCompaction).
import { rpc } from "./rpc";
import { _t } from "./i18n";
import { notification } from "./notification";
import { stage } from "../models/stage";

// Keep in sync with server/idle_events.py NOTE_PREFIX: the saved copy of a
// note is a system row the transcript hides by this prefix.
const NOTE_PREFIX = "[Idle event";
const TICK_MS = 500;
// Chat state poll while the companion has a chat event — the Minecraft
// pump's cadence. Each poll also keeps the server's chat readers running.
const CHAT_POLL_MS = 4000;
// How often a line still arriving is passed on to a simulated chat.
const SPEAKING_PUSH_MS = 500;
// "sim": a simulated chat (server/chat_sim.py) reads as plain "Stream chat".
const PLATFORM_LABELS = { twitch: "Twitch", youtube: "YouTube", sim: "Stream" };

/** A chat block: one heading naming the platform ("Stream chat" only when a
 *  read mixes Twitch and YouTube), then a "[name]: message" line each - the
 *  group-call relay's speaker format. */
function chatLines(chat) {
    const platforms = [...new Set(chat.map((m) => m.platform))];
    return [
        platforms.length === 1 ? `${PLATFORM_LABELS[platforms[0]] || platforms[0]} chat:` : "Stream chat:",
        ...chat.map((m) => `[${m.user}]: ${m.text}`),
    ];
}

/** 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd". */
function ordinal(n) {
    const tens = n % 100;
    if (tens >= 11 && tens <= 13) return `${n}th`;
    return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
}

export class IdleEventScheduler {
    constructor(call) {
        this.call = call;   // VoiceCallService
        this.cfg = null;
        this._timer = null;
    }

    /** Arm for this call from the primary leg's start payload (null = the
     *  companion has idle events off). A compaction restart re-arms too. */
    configure(cfg) {
        this.stop();
        if (!cfg?.events?.length) return;
        this.cfg = cfg;
        this._drawn = cfg.events.filter((e) => e.type !== "silent_chat" && e.type !== "call_start");
        this._silent = cfg.events.filter((e) => e.type === "silent_chat");
        this._openers = cfg.events.filter((e) => e.type === "call_start");
        this._usesChat = cfg.events.some((e) => (e.type === "stream_chat" || e.type === "silent_chat")
            && !this._simOf(e));
        // The simulated chats its events read, each polled like live chat:
        // the polls are what keep a simulated chat writing.
        this._sims = [...new Set(cfg.events.map((e) => this._simOf(e)).filter(Boolean))];
        this._simChat = {};
        this._simsPolledAt = 0;
        this._injected = new Set();   // silent injections done this quiet stretch
        this._quietSince = Date.now();
        this._quietTarget = null;
        this._unanswered = 0;
        this._capLogged = false;
        this._lastEvent = null;
        this._userSeq = 0;
        this._firing = false;
        this._chat = null;
        this._chatPolledAt = 0;
        this._warned = new Set();
        this._timer = setInterval(() => this._tick(), TICK_MS);
        console.log(`[idle_events] armed: ${cfg.events.length} event(s), `
            + `${cfg.min_seconds}-${cfg.max_seconds} s of quiet, `
            + `pause after ${cfg.max_unanswered || "∞"} unanswered`);
    }

    stop() {
        if (this._timer) clearInterval(this._timer);
        this._timer = null;
        this.cfg = null;
    }

    /** The call has just connected: hand the companion one of its "When the
     *  call starts" events (drawn by weight) as its opening, in place of the
     *  generic speaks-first nudge. Called by the primary leg once it is
     *  live; false when the companion has none, and the caller falls back
     *  to that nudge. Not counted towards the unanswered streak - the
     *  quiet-time events start from here. */
    openCall() {
        if (!this.cfg || !this._openers.length) return false;
        const total = this._openers.reduce((sum, e) => sum + e.weight, 0);
        let r = Math.random() * total;
        const event = this._openers.find((e) => (r -= e.weight) < 0) || this._openers[0];
        const note = `${NOTE_PREFIX} — the call has just connected and the user is listening] ${event.prompt}`;
        const primary = this.call.primary;
        if (!primary?.injectContextItem(note, { promptResponse: true })) return false;
        // Saved as a hidden system row, like every event note.
        primary.recordMessage({ role: "system", content: note });
        this._restartQuiet();
        console.log(`[idle_events] "${event.name || event.prompt.slice(0, 40)}" opened the call`);
        return true;
    }

    /** A companion's line is arriving: `text` is all of it so far. Passed on
     *  to the simulated chats this call's events read, at most every
     *  SPEAKING_PUSH_MS, so their viewers can react while the line is still
     *  being spoken instead of after it has ended and been saved - a
     *  viewer's message takes a few seconds to write, and by then the next
     *  line may be on its way. */
    noteSpeaking(name, text) {
        if (!this.cfg || !this._sims.length || !text) return;
        this._speaking = { name, text };
        if (this._speakingTimer) return;
        this._speakingTimer = setTimeout(() => {
            this._speakingTimer = null;
            const line = this._speaking;
            if (!this.cfg || !line) return;
            for (const id of this._sims) {
                rpc("/api/chat_sim/heard", { id, name: line.name, text: line.text }).catch(() => {});
            }
        }, SPEAKING_PUSH_MS);
    }

    /** The user spoke or typed: the quiet stretch starts over and the
     *  unanswered streak resets. */
    noteUser() {
        if (!this.cfg) return;
        this._userSeq += 1;
        this._unanswered = 0;
        this._restartQuiet();
    }

    _restartQuiet() {
        this._quietSince = Date.now();
        this._quietTarget = null;
        this._injected = new Set();
    }

    /** The simulated chat an event reads, or null for live chat (Twitch,
     *  YouTube) or none: a 'sim_chat' event's, and a silent injection's
     *  when it names one. */
    _simOf(event) {
        return (event.type === "sim_chat" || event.type === "silent_chat") && event.chat_sim
            ? event.chat_sim : null;
    }

    _unread(event) {
        const sim = this._simOf(event);
        return (sim ? this._simChat[sim]?.unread : this._chat?.unread) || 0;
    }

    /** A chat event's read: the newest unread messages of its chat, which
     *  empties that chat's unread pool. */
    async _take(event) {
        const sim = this._simOf(event);
        const res = sim
            ? await rpc("/api/chat_sim/take", { id: sim, count: event.chat_messages })
            : await rpc("/api/live_chat/take", { count: event.chat_messages });
        const state = sim ? this._simChat[sim] : this._chat;
        if (state) state.unread = 0;
        // The chat filter could not check some messages and dropped them
        // (server live_chat.screen): no decision model, or no answer.
        if (res?.filter_error) this._warnOnce("chat_filter", res.filter_error);
        return res?.messages || [];
    }

    /** Anything that holds an event back, on any leg of the call: a reply
     *  being generated or still playing, a tool round owing its follow-up,
     *  the user mid-utterance, a compaction restart - or a song on the
     *  karaoke stage: its vocal plays outside the call and the user's mic is
     *  muted, so the call looks silent, and a check-in fired mid-song had
     *  the companion talk over it as if it had ended. */
    _busy() {
        if (stage.state.status === "playing" || stage.state.status === "paused") return true;
        return [...this.call.connections.values()].some((c) => !c.isTerminal && (
            c._responseInFlight || c._pendingToolReply || c._toolReplyStarting
            || c._assistantAudioActive() || c._userSpeaking || c.state.compacting
            || c.toolDispatcher?.hasPending?.()));
    }

    _tick() {
        if (!this.cfg || this.call.state.status !== "live") return;
        if (this._usesChat && Date.now() - this._chatPolledAt >= CHAT_POLL_MS) this._pollChat();
        if (this._sims.length && Date.now() - this._simsPolledAt >= CHAT_POLL_MS) this._pollSims();
        if (this._firing) return;
        // A finished context summary waiting for its swap goes first: start
        // nothing new until it has run (AgentConnection._maybeRunCompaction
        // takes the first moment nobody holds the floor).
        if ([...this.call.connections.values()].some((c) => c.compactionWaiting)) {
            this._restartQuiet();
            return;
        }
        if (this._busy()) {
            this._restartQuiet();
            return;
        }
        const quietMs = Date.now() - this._quietSince;
        // Silent chat injections keep their own quiet time, outside the
        // weighted draw and the unanswered pause (they ask for no reply).
        if (this._silent.length) this._injectChat(quietMs);
        if (!this._drawn.length || this._firing) return;
        const { min_seconds: lo, max_seconds: hi, max_unanswered: cap } = this.cfg;
        if (cap > 0 && this._unanswered >= cap) {
            if (!this._capLogged) {
                this._capLogged = true;
                console.log(`[idle_events] ${cap} in a row went unanswered — paused until someone speaks, types or chats`);
            }
            return;
        }
        this._capLogged = false;
        if (this._quietTarget == null) this._quietTarget = (lo + Math.random() * (hi - lo)) * 1000;
        if (quietMs >= this._quietTarget) this._fire(quietMs);
    }

    /** Weighted draw among the events that can run now — chat events only
     *  while there is unread chat. A plain prompt doesn't fire twice in a
     *  row while another event could; chat events bring fresh messages
     *  each time, so they may repeat. */
    _pick() {
        let pool = this._drawn.filter((e) => e.type === "prompt" || this._unread(e) > 0);
        if (this._lastEvent?.type === "prompt" && pool.length > 1) {
            pool = pool.filter((e) => e !== this._lastEvent);
        }
        const total = pool.reduce((sum, e) => sum + e.weight, 0);
        let r = Math.random() * total;
        for (const e of pool) {
            r -= e.weight;
            if (r < 0) return e;
        }
        return null;
    }

    async _fire(quietMs) {
        const event = this._pick();
        if (!event) {
            // Only chat events, and nothing unread: wait out another stretch.
            this._restartQuiet();
            return;
        }
        this._firing = true;
        const userSeq = this._userSeq;
        try {
            let chat = [];
            if (event.type !== "prompt") {
                chat = await this._take(event);
                if (!chat.length) return;   // aged out, or a moderator cleared it meanwhile
            }
            // Chat that came in since this stretch's silent injection goes in
            // ahead of the prompt, so the reply is written with the chat as
            // it stands - a viewer's answer that arrived a second ago
            // included.
            await this._queueSilentChat(quietMs, true);
            // The floor may have changed hands while chat was fetched.
            if (!this.cfg || userSeq !== this._userSeq || this._busy()
                || this.call.state.status !== "live") return;
            const quietS = Math.round(quietMs / 1000);
            // How many nudges in a row nobody has answered, so the companion
            // can tell a fresh silence from a long one.
            const streak = this._unanswered
                ? `, ${ordinal(this._unanswered + 1)} in a row with no reply` : "";
            const lines = [`${NOTE_PREFIX} — quiet for ${quietS} s${streak}] ${event.prompt}`];
            if (chat.length) lines.push(...chatLines(chat));
            const note = lines.join("\n");
            const primary = this.call.primary;
            if (!primary.injectContextItem(note, { promptResponse: true })) return;
            // Also saved, as a hidden system row: a resumed conversation
            // still knows what the companion was answering.
            primary.recordMessage({ role: "system", content: note });
            this._lastEvent = event;
            this._unanswered += 1;
            console.log(`[idle_events] "${event.name || event.prompt.slice(0, 40)}" after ${quietS} s of quiet`
                + (chat.length ? ` with ${chat.length} chat message(s)` : "")
                + ` (${this._unanswered} unanswered)`);
        } catch (e) {
            console.warn("[idle_events] event failed", e);
        } finally {
            this._firing = false;
            this._restartQuiet();
        }
    }

    /** A silent chat injection: the newest unread messages go in as
     *  background for the companion's next reply, once per quiet stretch,
     *  without asking for one. Queued rather than sent now - the voice API
     *  hides text sent ahead of the user's next spoken turn from the reply
     *  to it (see VoiceCallService.queueSilentContext). */
    async _injectChat(quietMs) {
        if (!this._silent.some((e) => this._silentDue(e, quietMs, false))) return;
        this._firing = true;
        try {
            await this._queueSilentChat(quietMs, false);
        } finally {
            this._firing = false;
        }
    }

    /** Whether a silent injection has chat to queue now: its quiet time is
     *  up, its chat (live chat, or the simulated chat it names) has unread
     *  messages, and it hasn't gone this quiet stretch - or, `again`, an
     *  idle event is about to prompt the companion. */
    _silentDue(event, quietMs, again) {
        return quietMs >= event.after_seconds * 1000 && this._unread(event) > 0
            && (again || !this._injected.has(event));
    }

    async _queueSilentChat(quietMs, again) {
        for (const event of this._silent.filter((e) => this._silentDue(e, quietMs, again))) {
            this._injected.add(event);
            try {
                const chat = await this._take(event);
                if (!chat.length || !this.cfg || this.call.state.status !== "live") continue;
                const note = [`${NOTE_PREFIX} — chat in the background]${event.prompt ? ` ${event.prompt}` : ""}`,
                    ...chatLines(chat)].join("\n");
                this.call.queueSilentContext(note);
                this.call.primary.recordMessage({ role: "system", content: note });
                console.log(`[idle_events] "${event.name || "silent chat"}" queued ${chat.length} chat message(s) for the next reply`);
            } catch (e) {
                console.warn("[idle_events] chat injection failed", e);
            }
        }
    }

    async _pollChat() {
        this._chatPolledAt = Date.now();
        let state;
        try {
            state = await rpc("/api/live_chat/state", {});
        } catch (e) {
            return;   // server restarting — the next poll catches up
        }
        if (!this.cfg) return;
        // New chat counts as someone answering: a stream with a lively chat
        // never runs into the unanswered pause.
        if (this._chat && state.received > this._chat.received) this._unanswered = 0;
        this._chat = state;
        const platforms = Object.entries(state.platforms || {});
        if (!platforms.length) {
            this._warnOnce("setup", _t("This companion has chat idle events, but no live chat is set up — add a Twitch channel or a YouTube stream in Settings → Live chat."));
        }
        for (const [platform, p] of platforms) {
            if (p.status === "error" && p.error) {
                this._warnOnce(platform, _t("%s chat: %s", PLATFORM_LABELS[platform] || platform, p.error));
            }
        }
    }

    /** Each simulated chat this companion's events read: the poll keeps it
     *  writing (it stops a minute after the polls do) and tells it which
     *  conversation its viewers are watching. */
    async _pollSims() {
        this._simsPolledAt = Date.now();
        const sessionId = this.call.primary?.state?.sessionId;
        for (const id of this._sims) {
            let state;
            try {
                state = await rpc("/api/chat_sim/state", { id, session_id: sessionId });
            } catch (e) {
                continue;   // server restarting — the next poll catches up
            }
            if (!this.cfg) return;
            // New chat counts as someone answering, as with live chat.
            const before = this._simChat[id];
            if (before && state.received > before.received) this._unanswered = 0;
            this._simChat[id] = state;
            if (state.error) this._warnOnce(`sim:${id}`, _t("Simulated chat: %s", state.error));
        }
    }

    _warnOnce(key, message) {
        if (this._warned.has(key)) return;
        this._warned.add(key);
        notification.add(message, { type: "warning" });
    }
}
