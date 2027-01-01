import { rpc } from "../lib/rpc";
import { backgroundMusic } from "./background_music";
import { soundEffects } from "./sound_effects";
import { EMOTION_GESTURE_MAP, GESTURE_FILE_MAP, GESTURE_LOOP_MAP } from "./avatar_catalog";
// The shared renderer singleton (imported directly, not via services/index,
// to avoid an import cycle through voice_service). take_selfie snapshots the
// whole live canvas, not one agent's model, so it bypasses the per-agent
// avatarApi adapter.
import { avatarRenderer } from "../services/avatar_renderer";
import { isRigMotion } from "../services/iki_puppet";
import { outfitMovesNote, playsInOutfit } from "../lib/rig_gestures";
// Screen-share singleton for take_screenshot / record_screen_clip — same
// direct-import pattern as the renderer.
import { screenCapture } from "../lib/screen_capture";
import { storeOutfitPref } from "../lib/outfit_pref";
import { homeworkHelp } from "../lib/ui_state";

/**
 * Browser-side tool dispatcher.
 *
 * xAI's session config declares browser tools as `type: function`. When Grok
 * emits a `response.function_call_arguments.done` event, this dispatcher
 * routes the call to a JS handler and sends back a `conversation.item.create`
 * (function_call_output) over the WebSocket per the xAI spec.
 *
 * Ported from the Odoo module with the ERP navigation / DOM automation tools
 * removed. What remains: the avatar-control tools (set_emotion, play_gesture,
 * change_outfit) handled in the browser, and the server-side native tools
 * (Grok Imagine + memory) proxied through /api/voice/session/<id>/tool_call.
 *
 * Critical: with parallel function calls we MUST resolve all of them before
 * sending `response.create`. The voice service tracks pending calls and only
 * triggers a response when the queue empties.
 */

const NATIVE_TOOL_NAMES = new Set([
    // Grok Imagine tools execute server-side (xAI API key required) and come
    // back with an image/video URL. Side effects (swap background) are
    // applied in dispatch() after the result.
    "change_background",
    "create_image",
    "create_video",
    // Memory tools execute server-side. No browser-side side effects.
    "remember",
    "recall",
    "forget",
    // Lore story archive: reads the shared lore_entries table server-side.
    "recall_stories",
    // Affection meter: score persists server-side; the result payload
    // drives the heart effect in dispatch()'s post-result hook.
    "adjust_affection",
    // Task delegation runs entirely server-side (spawns/continues a hidden
    // text-mode task session). Slow — seconds to minutes — but dispatch()
    // already runs server tools without blocking the UI.
    "delegate_task",
    // Local computer tasks: the server drives the Grok Build CLI headlessly
    // on the machine it runs on. Same slow server-side shape as delegate_task.
    "local_task",
    // Homework for the user (server/homework.py). Slow only with a reward
    // picture or video, which is made before the homework is set.
    "assign_homework",
    "manage_homework",
    // The user's OpenClaw agent, asked over its Gateway by the server. Same
    // slow server-side shape again.
    "openclaw_task",
    // Web search for a brain whose provider has none (server/search_tools.py).
    "search_web",
    "read_web_page",
    // Minecraft bot: the server relays directives to the game sidecar over
    // its WebSocket. Fast — the bot acks immediately and works async;
    // progress comes back through the voice service's event pump.
    "minecraft_command",
    "minecraft_status",
    // Games over the Neuro API: the server hands the move to the game and
    // waits for its verdict (the game answers within 20 s by protocol).
    "game_action",
    "game_status",
    // Companion texting: the server injects into the target companion's own
    // session and runs a headless turn there. Same slow server-side shape as
    // delegate_task/local_task.
    "text_companion",
    // Gesture generation: the server asks the user's Text-To-VRMA app for a
    // new .vrma (seconds on its local engine, longer on an LLM one). The call
    // waits for it on purpose: the clip is played in dispatch() the moment it
    // lands and the result goes back with it, so whatever the companion says
    // next lines up with the motion instead of running ahead of it.
    "generate_gesture",
    // New looks drawn with Grok Imagine (server look_tools.py, about a
    // minute): the outfit is put on, the character invited, in dispatch().
    "create_outfit",
    "create_character",
]);

// Slow tools that don't run the exact same call twice at once. A companion
// that replies before a slow result is back (the user spoke over the wait)
// sees its own call unanswered and makes it again — on 2026-09-21 the same
// change_background prompt ran 1, then 2, then 4 times in parallel, each
// billed. Different arguments (another task, a new background) still run, as
// does another companion's call: only the caller ever gets the result.
// Fast tools finish before another reply can exist; the avatar tools repeat
// on purpose ("jump twice"), and create_image's same prompt twice can mean
// two versions.
const NO_DUPLICATE_WHILE_RUNNING = new Set([
    "change_background", "create_video", "generate_gesture", "delegate_task",
    "create_outfit", "create_character",
    "text_companion", "analyze_screen", "record_screen_clip",
    "play_background_music",   // a link downloads for up to a minute
    "assign_homework",         // a reward picture or video is generated first
]);

// Slow tools that run one call at a time, whatever the arguments: each hands
// work to an agent that acts for real (files and shell, messages sent in the
// user's name) and takes up to minutes. A companion that replies during the
// wait tends to read the missing result as a failure and send the task again
// in other words, or a "did that work?" task on top; both would run beside
// the first. The next call waits for the result of the one running
// (a cancel=true call aside, see dispatch).
const ONE_AT_A_TIME = new Set(["local_task", "openclaw_task"]);

// How long point_at_screen's rings stay up (and the avatar looks at them):
// long enough to cover the reply that refers to them. A judgment call.
const POINT_HOLD_MS = 5000;

// How many of the user's turns a repeated set_emotion counts as a run rather
// than a new moment (see _setEmotion). A judgment call, not a measured rate.
const EMOTION_REPEAT_TURNS = 10;

// play_sound_effect: this many sounds, of any kind, within this many of the
// user's turns is a run (see _playSoundEffect). Judgment calls too.
const SOUND_EFFECT_RUN = 3;
const SOUND_EFFECT_RUN_TURNS = 5;

export class ToolDispatcher {
    constructor({ avatarApi, avatarRenderer, sendWs, conversationState, sessionId, callManager, faceDirector = false, nativeTools = [], cooldownTools = [] }) {
        this.faceDirector = faceDirector;   // the face director runs this call (see _setEmotion)
        // The tools this companion has a cooldown on (see _invokeCooled).
        // Voice calls only: a text turn's are checked by the server.
        this.cooldownTools = new Set(cooldownTools);
        // The session's own list of server-side tools: covers the ones an
        // extension adds, which NATIVE_TOOL_NAMES can't know about.
        this.nativeTools = new Set([...NATIVE_TOOL_NAMES, ...nativeTools]);
        // Voice call manager (the voice service singleton) — powers the
        // add_agent_to_call tool. Null on surfaces without group calls
        // (text mode), where the tool isn't offered anyway.
        this.callManager = callManager || null;
        // Avatar tools route through an adapter so each agent in a
        // multi-agent call drives ITS OWN model (base avatar vs. peer slot).
        // Legacy callers may still pass a raw renderer — wrap it.
        this.avatarApi = avatarApi || (avatarRenderer ? {
            setEmotion: (e, o) => avatarRenderer.setEmotion?.(e, o),
            playGesture: (u, o) => avatarRenderer.playGesture?.(u, o),
            hasRigMotion: (url) => !!avatarRenderer.hasRigMotion?.(url),
            playComboGesture: (c) => avatarRenderer.playComboGesture?.(c),
            stopGesture: () => avatarRenderer.stopGesture?.(),
            isGestureBusy: () => !!avatarRenderer.isGestureBusy?.(),
            toyBusy: () => avatarRenderer.toyBusy || null,
            riding: () => avatarRenderer.riding?.note || null,
            setOutfit: (u, i) => avatarRenderer.setOutfit?.(u, i),
            setBackground: (bg) => avatarRenderer.setBackground?.(bg),
            stageMove: (action) => avatarRenderer.stageMove?.(action),
        } : null);
        this.sendWs = sendWs;
        this.conversationState = conversationState;
        this.sessionId = sessionId;
        this._pending = new Map();    // call_id → tool name, awaiting handler resolution
        // Calls in progress that hold back another: a NO_DUPLICATE_WHILE_RUNNING
        // one by its arguments, a ONE_AT_A_TIME one by its name → its call_id.
        this._running = new Map();
    }

    /** Returns true if any tool calls are still resolving. */
    hasPending() {
        return this._pending.size > 0;
    }

    /** [call_id, tool name] of each call still resolving. */
    pendingCalls() {
        return [...this._pending];
    }

    /** Drop tracking for in-flight calls. Used on WS close/teardown so a
     *  stuck _invoke doesn't leave hasPending() stuck true after reconnect —
     *  which would block response.create on every subsequent turn. */
    clearPending() {
        this._pending.clear();
        this._running.clear();
        this.avatarApi?.toolsCleared?.();
    }

    /**
     * Handle a fully-arrived function call. callId is xAI's correlation id.
     * Returns a promise that resolves once the function_call_output has been sent.
     */
    async dispatch({ callId, name, argumentsJson, responseId = null }) {
        this._pending.set(callId, name);
        let args = {};
        try {
            args = argumentsJson ? JSON.parse(argumentsJson) : {};
        } catch (e) {
            args = {};
        }
        let result;
        // See ONE_AT_A_TIME and NO_DUPLICATE_WHILE_RUNNING.
        // Their cancel is the one call that has to get through while a task
        // runs: it stops that task.
        const oneAtATime = ONE_AT_A_TIME.has(name) && args.cancel !== true;
        const runKey = oneAtATime ? name
            : NO_DUPLICATE_WHILE_RUNNING.has(name) ? `${name}:${JSON.stringify(args)}` : null;
        if (runKey && this._running.has(runKey)) {
            result = oneAtATime ? {
                ok: false,
                status: "not_started",
                note: `Your earlier ${name} call is still running, so this one was not started. `
                    + "Its result comes back when it is done; call again after that if "
                    + "something is still left to do.",
            } : {
                ok: true,
                status: "already_running",
                note: "This exact call is already running; its result comes back when it is done.",
            };
        } else {
            if (runKey) this._running.set(runKey, callId);
            // A slow tool's waiting motion, if it has one (tool_motion.js).
            this.avatarApi?.toolStarted?.(callId, name, responseId);
            try {
                result = await this._invokeCooled(callId, name, args, { responseId });
            } catch (e) {
                result = { error: String(e?.message || e) };
            } finally {
                // Only its own entry: after a clearPending() the same call
                // may have started again, and that one is still running.
                if (runKey && this._running.get(runKey) === callId) this._running.delete(runKey);
            }
        }
        // Apply post-result UI side effects BEFORE acknowledging the call
        // upstream — keeps the visual change tightly correlated with the
        // model's "done" beat.
        try {
            if (result && !result.error) {
                // change_background returns image_url (still) or video_url
                // (animated=true) — each side swaps the live backdrop and
                // updates its own "latest Imagine" picker slot.
                if (name === "change_background" && result.video_url) {
                    await this._applyImagineVideoBackground(result);
                } else if (name === "change_background" && result.image_url) {
                    await this._applyImagineBackground(result);
                }
                if (name === "adjust_affection" && result.ok) {
                    this._applyAffection(result);
                }
                if ((name === "create_outfit" && result.vrm_url) || (name === "create_character" && result.agent_id)) {
                    // The call screen's outfit picker and companion list (VoiceView).
                    window.dispatchEvent(new CustomEvent("rexclaw:agents-changed"));
                }
                if (name === "assign_homework" || name === "manage_homework") {
                    window.dispatchEvent(new CustomEvent("rexclaw:homework-changed"));
                }
                if (name === "create_outfit" && result.vrm_url) {
                    this._wearCreatedOutfit(result);
                    // The companion needs the outcome, not the wardrobe payload.
                    const { avatar, vrm_url, ...told } = result;
                    result = told;
                }
                if (name === "create_character" && result.agent_id) {
                    // Same path as add_agent_to_call; its result's note
                    // already tells the companion they are joining.
                    const joined = this._addAgentToCall({ agent_id: result.agent_id });
                    if (!joined.ok) result = { ...result, status: "not_joined", note: joined.error };
                }
                if (name === "generate_gesture" && result.vrma_url) {
                    // Same path as play_gesture: the companion's own choice owns
                    // the body, and a loop runs until 'idle' or another gesture.
                    // keepTravel: a generated motion can really walk somewhere —
                    // in a 3D scene they stay where it took them (renderer's call).
                    this.avatarApi?.noteExpressionTool?.();
                    this.avatarApi?.playGesture?.(result.vrma_url, { loop: !!result.loop, keepTravel: true });
                }
            }
        } finally {
            // After the side effects: the motion's outro plays as the new
            // background (or whatever the tool made) appears. In a finally
            // so a side effect that throws can't leave the motion looping.
            this.avatarApi?.toolEnded?.(callId, result);
        }
        this._pending.delete(callId);
        // Send the result back to the model.
        this.sendWs({
            type: "conversation.item.create",
            item: {
                type: "function_call_output",
                call_id: callId,
                output: JSON.stringify(result ?? { ok: true }),
            },
        });
        return result;
    }

    /** The new background goes behind a portal for the motion's outro to
     *  tear open (renderer + tool_motion.js), or straight in where it can't. */
    async _showBackground(bg) {
        const ready = await this.avatarApi?.prepareBackgroundPortal?.(bg);
        if (!ready) this.avatarApi?.setBackground?.(bg);
    }

    /** Swap the live background to the freshly-generated Imagine image and
     *  reflect it in the shared conversation state so the fullscreen picker
     *  shows 'Imagine background' as the current selection. */
    async _applyImagineBackground(result) {
        const bg = {
            type: "imagine",
            preset_style: false,
            image_url: result.image_url,
            id: result.imagine_image_id,
            name: result.name || "Imagine background",
            prompt: result.prompt || "",
        };
        await this._showBackground(bg);
        if (this.conversationState) {
            this.conversationState.activeBackground = bg;
            const agentId = this.conversationState.agentId;
            if (agentId) {
                this.conversationState.latestImagineBackgroundByAgent[agentId] = bg;
            }
        }
    }

    /** Swap the live background to the freshly-animated Imagine clip. Same
     *  state plumbing as _applyImagineBackground, but type 'imagine_video'
     *  routes the renderer to a looping <video> layer instead of a CSS
     *  backdrop, and the entry lands in the parallel animated-latest picker
     *  slot — still and animated backgrounds coexist in the dropdown. */
    async _applyImagineVideoBackground(result) {
        const bg = {
            type: "imagine_video",
            preset_style: false,
            video_url: result.video_url,
            id: result.imagine_image_id,
            name: result.name || "Animated background",
            prompt: result.prompt || "",
            created_at: result.created_at || new Date().toISOString(),
        };
        await this._showBackground(bg);
        if (this.conversationState) {
            this.conversationState.activeBackground = bg;
            const agentId = this.conversationState.agentId;
            if (agentId) {
                this.conversationState.latestImagineVideoBackgroundByAgent[agentId] = bg;
            }
        }
    }

    /** Reflect an adjust_affection result in the shared state: update the
     *  persistent readout and stamp a pulse token that the full view and
     *  mascot key their heart animations off. delta_applied can be 0 when
     *  the score is pinned at a bound — no pulse then, nothing changed. */
    _applyAffection(result) {
        if (!this.conversationState) return;
        // The animations flag arrives with the session payload's affection
        // seed (a UI concern — the tool result the model reads back stays
        // clean of it), so carry it forward through every readout update.
        const animations = this.conversationState.affection?.animations !== false;
        const minDelta = this.conversationState.affection?.animation_min_delta || 1;
        this.conversationState.affection = {
            score: result.score,
            level: result.level,
            max_score: result.max_score,
            max_level: result.max_level,
            animations,
            animation_min_delta: minDelta,
        };
        // Small nudges stay invisible — only a change of at least the
        // configured size is worth a heart burst (major-severity calls
        // clear it by construction).
        if (!result.delta_applied || !animations || Math.abs(result.delta_applied) < minDelta) return;
        // In a group call each leg has its own conversation state, but the
        // full view and mascot only watch the primary/shared one — stamp
        // the pulse there so a PEER companion's adjustment animates too.
        // The readout update above stays on the leg's own state, so a
        // peer's score never overwrites the primary companion's pill.
        const effectsState = this.callManager?.state || this.conversationState;
        const pulse = { delta: result.delta_applied, score: result.score, at: Date.now() };
        effectsState.affectionPulse = pulse;
        // Clear once the slowest particle (max delay + max duration) has
        // finished. Overlapping pulses don't wait on this: the views key
        // the effect on `at`, so a replacement pulse remounts and restarts
        // the animation immediately. Compare by timestamp, NOT object
        // identity — the reactive store returns a proxy wrapper on read, so
        // `state.affectionPulse === pulse` is always false and the pulse
        // would never clear (leaving the animation to replay every time the
        // view is re-shown, e.g. on a tab switch).
        setTimeout(() => {
            if (effectsState.affectionPulse?.at === pulse.at) {
                effectsState.affectionPulse = null;
            }
        }, 4200);
    }

    /** _invoke, behind the tool's cooldown when it has one
     *  (server/tool_cooldowns.py). A call inside the wait is not run: the
     *  companion gets the server's "on cooldown" result instead. A call
     *  that fails gives the tool back, so only one that worked starts the
     *  wait; the call's id says whose wait it is to give back. */
    async _invokeCooled(callId, name, args, opts) {
        if (!this.cooldownTools.has(name)) return this._invoke(name, args, opts);
        const url = `/api/voice/session/${this.sessionId}/tool_cooldown`;
        const { blocked } = await rpc(url, { tool_name: name, call_id: callId });
        if (blocked) return blocked;
        let result;
        try {
            result = await this._invoke(name, args, opts);
        } catch (e) {
            result = { error: String(e?.message || e) };
        }
        if (result?.error || result?.ok === false) {
            await rpc(url, { tool_name: name, call_id: callId, release: true }).catch(() => {});
        }
        return result;
    }

    async _invoke(name, args, { responseId = null } = {}) {
        if (this.nativeTools.has(name)) {
            if (!this.sessionId) {
                throw new Error("Native tool dispatch requires sessionId.");
            }
            if (name === "manage_homework" && args.action === "help" && homeworkHelp.run) {
                // Into the game the user is playing with them (homework/Rush.jsx).
                const done = homeworkHelp.run(this.conversationState?.agentId, args.help, Number(args.choice));
                if (done) return done;
            }
            args = await this._resolveIncludeSelf(name, args);
            return await rpc(`/api/voice/session/${this.sessionId}/tool_call`, {
                tool_name: name,
                arguments: args,
            });
        }
        switch (name) {
            case "set_emotion":
                return this._setEmotion(args);
            case "play_gesture":
                return this._playGesture(args, { responseId });
            case "move_around":
                return this._moveAround(args);
            case "continue_after_beat":
                // Nothing to do here: the follow-up reply it earns is the
                // point (agent_connection._handleFunctionCall).
                return { ok: true, note: "Go on: this is your next turn." };
            case "perform_song":
                return this._performSong(args);
            case "play_background_music":
                // One track per call, whichever companion changes it
                // (models/background_music.js).
                return backgroundMusic.runTool(args || {}, {
                    agentId: this.conversationState?.agentId,
                    agentName: this.conversationState?.agentName,
                    call: this.callManager,
                });
            case "play_sound_effect":
                // Timed against this companion's own queued speech, or
                // played over it (models/sound_effects.js).
                return this._playSoundEffect(args || {});
            case "change_outfit":
                return this._changeOutfit(args);
            case "take_selfie":
                return this._takeSelfie(args);
            case "take_screenshot":
                return this._takeScreenshot(args);
            case "analyze_screen":
                return this._analyzeScreen(args);
            case "point_at_screen":
                return this._pointAtScreen(args);
            case "record_screen_clip":
                return this._recordScreenClip(args);
            case "add_agent_to_call":
                return this._addAgentToCall(args);
            case "remove_agent_from_call":
                return this._removeAgentFromCall(args);
            case "end_call":
                return this._endCall(args);
            default:
                throw new Error(`Unknown tool: ${name}`);
        }
    }

    /** create_image / create_video `include_self` on the voice surface: the
     *  companion's likeness is the LIVE avatar (outfit, scene, call
     *  peers), so snapshot the canvas here and hand it to the server as
     *  `self_snapshot`, which it uses as the likeness in place of the
     *  static portrait. The flag itself stays set: the server orders
     *  likenesses self → companions → user → other sources, so the
     *  snapshot has to travel as "self" to stay <IMAGE_0> — splicing it
     *  into source_images (the old way) put any include_companion
     *  portrait ahead of it and mislabelled everyone. If there is no
     *  canvas to capture, the flag goes through alone and the server
     *  falls back to the portrait. A named `outfit` also goes through
     *  untouched: the user asked for a different look, so the server's
     *  outfit portrait is the likeness — nothing on screen changes. */
    async _resolveIncludeSelf(name, args) {
        if (name === "assign_homework") {
            // Its reward is a create_image or create_video call in all but name.
            for (const [field, tool] of [["reward_picture", "create_image"], ["reward_video", "create_video"]]) {
                let reward = args?.[field];
                if (typeof reward === "string") {
                    try { reward = JSON.parse(reward); } catch (e) { continue; }
                }
                if (reward && typeof reward === "object") {
                    return { ...args, [field]: await this._resolveIncludeSelf(tool, reward) };
                }
            }
            return args;
        }
        if (!args?.include_self) return args;
        if (name !== "create_image" && name !== "create_video") return args;
        if (args.outfit) return args;
        // Plain render: the snapshot is a likeness reference, not a picture
        // in the on-screen art style.
        const shot = await this._takeSelfie({ include_background: true, art: false });
        const ref = shot?.imagine_image_id || shot?.image_url;
        if (!shot?.ok || !ref) return args;
        return { ...args, self_snapshot: ref };
    }

    /** take_selfie: snapshot the live canvas and persist it server-side as
     *  an Imagine-library image the model can feed straight into
     *  create_video. Awaited (not fire-and-forget) — the whole point is
     *  returning the image_url in the function_call_output. */
    async _takeSelfie({ include_background, art = true } = {}) {
        if (!this.sessionId) {
            return { ok: false, error: "take_selfie requires an active session." };
        }
        // Backdrop in frame unless explicitly declined — the scene is the
        // reason to take a live selfie rather than create_image include_self.
        const dataUrl = await avatarRenderer.captureSnapshot?.({
            includeBackground: include_background !== false, art,
        });
        if (!dataUrl) {
            return { ok: false, error: "No live avatar canvas to capture." };
        }
        const result = await rpc(`/api/voice/session/${this.sessionId}/selfie`, {
            image_data_url: dataUrl,
        });
        return {
            ok: true,
            ...result,
            note: "Snapshot saved. Pass image_url (or imagine_image_id) to "
                + "create_video as reference_images or source_image.",
        };
    }

    /** Shared precondition for the capture tools. Returns {source} when a
     *  frame can be read (the model's requested source when live, else
     *  whichever single source is), or {error} when it can't. Distinguishes
     *  "this device can never do it" (mobile/headset browsers have no
     *  Screen Capture API — steer the model toward the camera or the
     *  paperclip) from "the user just hasn't armed that source yet". */
    _resolveCaptureSource(requested) {
        const wanted = requested === "camera" || requested === "screen" ? requested : null;
        const source = screenCapture.resolveSource(wanted);
        if (source) return { source };
        if (wanted === "screen" && !screenCapture.isSupported) {
            return {
                error: "Screen capture is not supported on this device's "
                    + "browser (mobile browsers don't allow it). "
                    + (screenCapture.isCameraSupported
                        ? "The camera IS available: ask the user to open the "
                          + "share button, pick Camera and start it, then call "
                          + "this tool with source='camera'. "
                        : "")
                    + "Otherwise suggest the user take a screenshot with "
                    + "their device and attach it via the paperclip; you can "
                    + "then analyze it via delegate_task.",
            };
        }
        if (wanted === "camera" && !screenCapture.isCameraSupported) {
            return {
                error: "The camera is not available in this browser"
                    + (window.isSecureContext ? "" : " (it needs the https:// address — HTTPS mode in Settings)")
                    + ". Ask the user to attach a photo via the paperclip "
                    + "instead; you can then analyze it via delegate_task.",
            };
        }
        const armedOther = screenCapture.resolveSource(null);
        if (wanted && armedOther) {
            return {
                error: `The ${wanted} is not being shared (only the ${armedOther} is). `
                    + `Either call again with source='${armedOther}', or ask the `
                    + `user to open the share button in the header, switch to `
                    + `${wanted === "camera" ? "Camera" : "Screen"} and start it.`,
            };
        }
        return {
            error: "Nothing is being shared. Ask the user to click the share "
                + "button (screen icon) in the header, choose Screen or Camera "
                + "at the top of the panel and start it, then call this tool "
                + "again.",
        };
    }

    /** Resolve once no call leg is audibly speaking, or after maxMs. Polling
     *  (150 ms) rather than event plumbing: _assistantAudioActive() is a
     *  live computation on each connection and this only runs once per
     *  recording. */
    async _waitForSpeechIdle(maxMs) {
        const connections = this.callManager?.connections;
        if (!connections) return;
        const anySpeaking = () => [...connections.values()].some(
            (c) => !c.isTerminal && c._assistantAudioActive?.());
        const deadline = Date.now() + maxMs;
        while (anySpeaking() && Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 150));
        }
    }

    /** take_screenshot: grab a frame from the user's armed screen share and
     *  persist it as a files-library image (kind 'screenshot'). The capture
     *  can't be initiated from here — getDisplayMedia needs a user gesture
     *  — so when sharing isn't armed the tool returns an error telling the
     *  model to ask the user for the Share-screen button. */
    async _takeScreenshot({ name, source: requested } = {}) {
        if (!this.sessionId) {
            return { ok: false, error: "take_screenshot requires an active session." };
        }
        const { source, error } = this._resolveCaptureSource(requested);
        if (error) return { ok: false, error };
        const dataUrl = screenCapture.grabFrame(2048, source);
        if (!dataUrl) {
            return {
                ok: false,
                error: `The shared ${source} has not produced a frame yet — `
                    + "try again in a moment.",
            };
        }
        const result = await rpc(`/api/voice/session/${this.sessionId}/screenshot`, {
            image_data_url: dataUrl,
            source,
            ...(typeof name === "string" && name.trim() ? { name } : {}),
        });
        return {
            ok: true,
            ...result,
            source,
            note: `${source === "camera" ? "Camera photo" : "Screenshot"} captured (imagine_image_id ${result.imagine_image_id}) `
                + "— the user can see it in the transcript. You cannot see it "
                + `yourself. Pass THIS id (${result.imagine_image_id}) — never an `
                + "older one — to local_task or create_video as needed. If the "
                + "goal was to READ the screen, analyze_screen does capture + "
                + "answer in one step.",
        };
    }

    /** analyze_screen: one-step screen read — grab a frame from the armed
     *  share and have the server run it through the fast vision model in
     *  the same round trip. The server stores the frame like
     *  take_screenshot, so the transcript still shows the capture. */
    async _analyzeScreen({ question, source: requested } = {}) {
        if (!this.sessionId) {
            return { ok: false, error: "analyze_screen requires an active session." };
        }
        const { source, error } = this._resolveCaptureSource(requested);
        if (error) return { ok: false, error };
        const dataUrl = screenCapture.grabFrame(2048, source);
        if (!dataUrl) {
            return {
                ok: false,
                error: `The shared ${source} has not produced a frame yet — `
                    + "try again in a moment.",
            };
        }
        const result = await rpc(`/api/voice/session/${this.sessionId}/analyze_screen`, {
            image_data_url: dataUrl,
            source,
            ...(typeof question === "string" && question.trim() ? { question } : {}),
        });
        return { ...result, source };
    }

    /** point_at_screen: grab a frame of the shared screen at full size (the
     *  server's second look crops from it), have the server find each named
     *  target with Jev, then highlight the ones it found. The desktop app
     *  draws rings over the real screen when a whole screen is shared (the
     *  shell knows where that screen sits) and returns where the first one
     *  is relative to this window, for the avatar's gaze. The frame with the
     *  rings drawn on it lands in the transcript everywhere. */
    async _pointAtScreen({ targets } = {}) {
        if (!this.sessionId) {
            return { ok: false, error: "point_at_screen requires an active session." };
        }
        const { source, error } = this._resolveCaptureSource("screen");
        if (error) {
            // The shared messages offer the camera instead, which this tool can't use.
            if (!screenCapture.isSupported) {
                return { ok: false, error: "This device's browser can't share its screen (mobile browsers don't allow it), so there is nothing to point at." };
            }
            return screenCapture.resolveSource(null) === "camera"
                ? { ok: false, error: "Only the camera is being shared. Ask the user to open the share button in the header, switch to Screen and start it." }
                : { ok: false, error };
        }
        const dataUrl = screenCapture.grabFrame(4096, source);
        if (!dataUrl) {
            return { ok: false, error: "The shared screen has not produced a frame yet — try again in a moment." };
        }
        const result = await rpc(`/api/voice/session/${this.sessionId}/point_at_screen`, {
            image_data_url: dataUrl,
            targets: Array.isArray(targets) ? targets : [targets],
        });
        if (!result.ok) return result;
        const numbered = result.targets.length > 1;
        const points = result.targets
            .map((t, i) => t.visible && { ...t.box, label: numbered ? String(i + 1) : "" })
            .filter(Boolean);
        let onScreen = false;
        if (points.length && window.rexclawDesktop?.showScreenPoints) {
            const shown = await window.rexclawDesktop.showScreenPoints({ points, holdMs: POINT_HOLD_MS })
                .catch(() => null);
            onScreen = !!shown?.shown;
            if (shown?.look) avatarRenderer.lookAtPoint(shown.look, POINT_HOLD_MS);
        }
        const missing = result.targets.filter((t) => !t.visible).map((t) => t.target);
        return {
            ok: true,
            imagine_image_id: result.imagine_image_id,
            found: result.targets.filter((t) => t.visible).map((t) => t.target),
            not_found: missing,
            note: (points.length
                ? (onScreen
                    ? "Highlighted on the user's screen for a few seconds, and the marked screenshot is in the transcript."
                    : "Marked on the screenshot in the transcript (highlights over the screen itself need the desktop app sharing a whole screen).")
                : "Nothing was found, so nothing is highlighted.")
                + (missing.length ? " Not found on screen: describe those by what is visibly there, or look again with analyze_screen." : ""),
        };
    }

    /** record_screen_clip: record the armed screen share for N seconds and
     *  store the clip in the files library (kind 'screen_clip'). Same
     *  arming contract as take_screenshot; the tool blocks for the whole
     *  recording, which the schema warns the model about. Multipart, not a
     *  data URI — clips run to tens of MB. */
    async _recordScreenClip({ duration_seconds, name, source: requested } = {}) {
        if (!this.sessionId) {
            return { ok: false, error: "record_screen_clip requires an active session." };
        }
        const { source, error } = this._resolveCaptureSource(requested);
        if (error) return { ok: false, error };
        const seconds = Number(duration_seconds);
        if (!Number.isFinite(seconds) || seconds < 1) {
            return {
                ok: false,
                error: "duration_seconds must be a number of seconds (1-90). "
                    + "Ask the user how long to record if they didn't say.",
            };
        }
        // The function call lands while the agent's own "I'll start
        // recording now…" is still playing out — starting immediately both
        // eats into the requested duration before the user can act and,
        // with shared system audio, literally records the agent talking.
        // Wait for every call leg to finish speaking first (capped so a
        // stuck audio flag can't hang the tool).
        await this._waitForSpeechIdle(12000);
        let clip;
        try {
            clip = await screenCapture.recordClip(seconds, source);
        } catch (e) {
            return { ok: false, error: String(e?.message || e) };
        }
        if (!clip?.blob) {
            return { ok: false, error: "Recording produced no clip — is the share still active?" };
        }
        const blob = clip.blob;
        const ext = (blob.type || "").includes("mp4") ? "mp4" : "webm";
        const fd = new FormData();
        fd.append("file", blob, `${source}-recording.${ext}`);
        fd.append("source", source);
        if (typeof name === "string" && name.trim()) {
            fd.append("name", name.trim());
        }
        const resp = await fetch(`/api/voice/session/${this.sessionId}/screen_clip`, {
            method: "POST",
            body: fd,
            credentials: "same-origin",
        });
        const meta = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            return { ok: false, error: meta.error || meta.detail || `Clip upload failed (${resp.status}).` };
        }
        return {
            ok: true,
            ...meta,
            source,
            has_audio: clip.hasAudio,
            note: `${source === "camera" ? "Camera clip" : "Clip"} recorded`
                + (clip.hasAudio
                    ? " with audio"
                    : source === "camera"
                        ? " WITHOUT audio (camera shares are video-only)"
                        : " WITHOUT audio (the user didn't tick 'share audio' "
                          + "when starting the share, or their platform doesn't "
                          + "support audio for the shared surface — e.g. "
                          + "whole-monitor shares carry audio on Windows only)")
                + ` — the user can play it in the transcript. You cannot `
                + "watch it yourself: to analyze this clip, pass THIS id "
                + `(imagine_image_id ${meta.imagine_image_id}) to delegate_task `
                + "in files — not the id of any earlier capture.",
        };
    }

    /** The user took a turn (spoken or typed) — the clock the emotion repeat
     *  note counts in. */
    noteUserTurn() {
        this._userTurns = (this._userTurns || 0) + 1;
    }

    _setEmotion({ emotion }) {
        if (!emotion) return { ok: false, error: "No emotion specified" };
        // A repeat: the same emotion as this call's last one, set within the
        // user's last EMOTION_REPEAT_TURNS turns. Further apart it is a new
        // moment (surprised now and again much later), not a run. The
        // dispatcher is new each call, so a new call's first one never is.
        const turn = this._userTurns || 0;
        const last = this._lastEmotion;
        const repeat = last?.emotion === emotion && turn - last.turn <= EMOTION_REPEAT_TURNS;
        this._lastEmotion = { emotion, turn };
        // The companion is driving its own expression this turn — the
        // motion director's speech-gesture picker stands down (see
        // motion_director.noteExpressionTool).
        this.avatarApi?.noteExpressionTool?.();
        this.avatarApi?.setEmotion?.(emotion);
        // Auto-play matching VRMA gesture if one exists. Fire-and-forget — we
        // don't await the load so the function_call_output round-trip stays fast.
        // Skipped while a deliberate gesture (play_gesture clip, any combo)
        // owns the body: the face still changes, the body keeps its beat —
        // a "happy" must never cut a wave or a two-character dance short.
        // The check runs after a short beat so the pair is order-independent:
        // a play_gesture fired in the same turn wins even when the emotion
        // call landed first (an auto-clip cut off 300ms in read as a glitch).
        const url = EMOTION_GESTURE_MAP[emotion];
        if (url) {
            setTimeout(() => {
                if (this.conversationState && this.conversationState.emotion !== emotion) return;
                if (this.avatarApi?.isGestureBusy?.()) return;
                this.avatarApi?.playGesture?.(url, { auto: true });
            }, 300);
        }
        if (this.conversationState) {
            this.conversationState.emotion = emotion;
        }
        // Decay back toward neutral is the renderer's job (setEmotion /
        // setPeerEmotion arm it per the avatar's `emotion_decay` config), so
        // manual UI triggers and VR reactions settle the same way this does.
        const result = { ok: true, emotion, gesture: url ? emotion : null };
        // Said here, right after a call, it steers the next ones. A repeat of
        // the last emotion is how a run starts — once or twice, then the
        // model copies its own pattern — so it is named whenever it happens.
        // With the face director on, the face already moves with every line
        // and set_emotion is the big shift: an expressive persona puts a
        // feeling into nearly every line and set "happy" on most replies, so
        // that note stands on every call — framed on the mood changing, not
        // on how often, so a real surprise still gets marked.
        const notes = [];
        const busy = url && this.avatarApi?.toyBusy?.();
        if (busy) notes.push(`Your face changed; the gesture that goes with it didn't play, as you're busy ${busy} right now.`);
        if (repeat) notes.push("Emotion spam warning - the emotion just played was the same as your last set_emotion, set only recently.");
        if (this.faceDirector) {
            notes.push("Your face already shows the feeling of each line by itself. "
                + "Only call set_emotion again when the mood between you actually changes or a "
                + "moment really stands out - a real surprise, a revelation worthy of anger - "
                + "not to mark the same mood again.");
        } else if (repeat) {
            notes.push("Set this emotion again only after the mood has moved to another one and come back - not to repeat the mood you're already in.");
        }
        if (notes.length) result.note = notes.join(" ");
        return result;
    }

    async _playSoundEffect(args) {
        const result = await soundEffects.runTool(args, {
            agentId: this.conversationState?.agentId,
            lookahead: () => this.avatarApi?.audioLookahead?.() ?? 0,
            holdSpeech: this.avatarApi?.holdSpeechFor
                ? (seconds) => this.avatarApi.holdSpeechFor(seconds) : null,
        });
        if (!result.ok) return result;
        // Every sound plays; in a run of them, a note steers the next, as in
        // _setEmotion. Any sound counts: a run is usually a different one
        // each time.
        const turn = this._userTurns || 0;
        this._soundEffectTurns = [...(this._soundEffectTurns || []), turn]
            .filter((t) => turn - t < SOUND_EFFECT_RUN_TURNS);
        if (this._soundEffectTurns.length >= SOUND_EFFECT_RUN) {
            result.note = [result.note,
                "That's a few sound effects close together. They land better with a little space, "
                + "so let the next one wait for a moment that suits it."].filter(Boolean).join(" ");
        }
        return result;
    }

    _playGesture({ gesture }, { responseId = null } = {}) {
        if (!gesture) return { ok: false, error: "No gesture specified" };
        // Busy with a toy (the avatar renderer's toyBusy): its routine owns
        // the body until it's done.
        const busy = this.avatarApi?.toyBusy?.();
        if (busy) return { ok: false, note: `Not played: you're busy ${busy} right now.` };
        // As in _setEmotion: the companion's own choice owns this turn.
        this.avatarApi?.noteExpressionTool?.();
        // Reserved sentinel: stop any running gesture (notably a continuous
        // loop, which never ends on its own) and return to the idle animation.
        if (gesture === "idle") {
            this._gestureGen = (this._gestureGen || 0) + 1;   // drops any queued ones
            this.avatarApi?.stopGesture?.();
            return { ok: true, gesture: "idle" };
        }
        // Built-in gestures live in the static catalog; custom ones come from
        // the avatar's gesture rows, passed through on the avatar payload so
        // their VRMA URL resolves without an RPC.
        let url = GESTURE_FILE_MAP[gesture];
        let loop = !!GESTURE_LOOP_MAP[gesture];
        if (!url) {
            const customs = this.conversationState?.avatar?.custom_gestures || [];
            const custom = customs.find((g) => g.gesture_enum === gesture);
            // Combo gestures stage a second VRM character alongside the base
            // avatar — the payload entry carries both clip URLs plus the
            // placement config, so hand the whole record to the renderer.
            // Fire-and-forget like playGesture below: the partner VRM
            // download can take a while and the function_call_output
            // round-trip must not wait on it.
            if (custom?.type === "combo" && custom.partner_vrm_url && custom.partner_vrma_url) {
                this._gestureGen = (this._gestureGen || 0) + 1;   // a combo owns both bodies
                if (this.avatarApi?.playComboGesture) {
                    // Idempotent: a combo that's already on screen is left
                    // running, and the result says so — re-issuing it is
                    // how two companions end up "joining" each other's
                    // dance in a loop.
                    if (this.avatarApi.playComboGesture(custom) === "running") {
                        return {
                            ok: true, gesture,
                            note: "That two-character gesture is already running with your partner — "
                                + "nothing restarted. It continues until one of you plays 'idle' "
                                + "or another gesture.",
                        };
                    }
                } else if (custom.vrma_url) {
                    // Peer avatars can't stage a combo partner — play the
                    // base clip solo rather than failing the tool call.
                    this.avatarApi?.playGesture?.(custom.vrma_url, { loop: !!custom.loop });
                }
                return {
                    ok: true, gesture,
                    note: "Two-character gesture started — it owns both bodies "
                        + (custom.loop ? "until one of you ends it" : "until the clip finishes")
                        + ". Don't start another gesture on top of it (emotions are fine); "
                        + "play_gesture 'idle' ends it for both.",
                };
            }
            // A rigged 2D look's move: only such a look can play it, on
            // already or still loading (the renderer waits for it).
            if (isRigMotion(custom?.vrma_url)
                && !playsInOutfit(custom, this.conversationState?.selectedOutfitId)
                && !this.avatarApi?.hasRigMotion?.(custom.vrma_url)) {
                return { ok: false, note: "Not played: that move is drawn into a 2D outfit you don't have on. Pick another gesture." };
            }
            if (custom?.vrma_url) {
                url = custom.vrma_url;
                loop = !!custom.loop;
            }
        }
        if (!url) return { ok: false, error: `Unknown gesture: ${gesture}` };
        const queued = this._playGestureInTurn(url, loop, responseId);
        return queued
            ? { ok: true, gesture, note: "Queued: it plays as soon as your previous gesture finishes." }
            : { ok: true, gesture };
    }

    /** Play one reply's gestures one after another. A clip starting
     *  replaces the running one outright, so "spin, then backflip" called
     *  in the same reply showed only the backflip. Within a reply, each
     *  call waits for the one-shot before it to finish or be replaced (a
     *  loop never finishes, so the next call replaces it). A gesture from
     *  a later reply cuts in at once, as it always has, and drops anything
     *  the earlier reply still had queued. Returns whether this one had to
     *  wait. */
    _playGestureInTurn(url, loop, responseId) {
        if (!responseId || responseId !== this._gestureResponseId) {
            this._gestureGen = (this._gestureGen || 0) + 1;
            this._gestureChain = null;
            this._gestureTailLoop = false;
        }
        this._gestureResponseId = responseId;
        const gen = this._gestureGen || 0;
        const queued = !!this._gestureChain && !this._gestureTailLoop;
        this._gestureTailLoop = loop;
        const run = async () => {
            if ((this._gestureGen || 0) !== gen) return;   // 'idle' or a combo since
            const action = await this.avatarApi?.playGesture?.(url, { loop });
            while (action?.isRunning?.() && (this._gestureGen || 0) === gen) {
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
        };
        const chain = (this._gestureChain || Promise.resolve()).then(run, run);
        this._gestureChain = chain;
        chain.catch(() => { /* a failed clip just ends its wait */ }).finally(() => {
            if (this._gestureChain === chain) this._gestureChain = null;
        });
        return queued;
    }

    /** move_around: the companion walking about on its own (the renderer's
     *  stageMove). Answered at once with how long the walk takes rather than
     *  held for the arrival — people talk while they walk. */
    _moveAround({ action }) {
        if (!action) return { ok: false, error: "move_around requires `action`." };
        if (!this.avatarApi?.stageMove) {
            return { ok: false, error: "Only the main companion of a call can move around." };
        }
        // Up on a toy-box mount (the renderer's `riding`: what they're on)
        // they can still go about: it carries them.
        const riding = this.avatarApi?.riding?.() || null;
        const busy = this.avatarApi?.toyBusy?.();
        if (busy && !riding) return { ok: false, note: `Not moved: you're busy ${busy} right now.` };
        this.avatarApi?.noteExpressionTool?.();
        const res = this.avatarApi.stageMove(action) || { ok: false, error: "The avatar is not on screen." };
        if (!res.ok) return res;
        const notes = {
            come_close: "You are walking right up to the user now. step_back takes you back to your usual spot.",
            step_back: "You are walking back to your usual spot.",
            wander: "You are strolling to another spot.",
            pace: "You are pacing to and fro, and end up back at your usual spot.",
            follow_camera: "You now keep walking over to wherever the user's view moves. Any other move ends it.",
            stay: "You stopped where you are.",
            face_user: "You turned to face the user.",
        };
        const note = riding ? `${notes[action]} (You're riding ${riding}, so it's the one doing the walking.)` : notes[action];
        return { ok: true, action, ...(res.seconds ? { takes_seconds: res.seconds } : {}), note };
    }

    /** perform_song: perform a learned song on the karaoke stage (models/
     *  stage.js). Answered at once: the song runs for minutes, the stage
     *  mutes the user's mic meanwhile and tells the companion when it ends. */
    async _performSong({ song, mode = "i_sing" }) {
        if (!song) return { ok: false, error: "perform_song requires `song`." };
        if (!this.avatarApi?.stageMove) {
            return { ok: false, error: "Only the main companion of a call can take the stage." };
        }
        const { stage } = await import("./stage.js");
        if (song === "stop") {
            // Asked to stop (typed: the mic is muted mid-song). No "user
            // stopped it" note: the companion made this call itself.
            if (stage.state.status !== "playing" && stage.state.status !== "paused") {
                return { ok: true, note: "No song is playing." };
            }
            stage.stop();
            return { ok: true, note: "The song is stopped and the user's mic is back on." };
        }
        if (stage.state.status === "playing" || stage.state.status === "paused") {
            return { ok: false, error: "A song is already playing on the stage." };
        }
        const agentId = this.conversationState?.agentId;
        const lib = await rpc("/api/songs/bootstrap", { agent_id: agentId });
        const singer = lib.singer || this.conversationState?.voice;
        const match = lib.songs.find((s) => s.title === song && s.vocals.some((v) => v.voice === singer))
            || lib.songs.find((s) => s.title === song);
        if (!match) return { ok: false, error: `No song called "${song}" on the stage.` };
        const vocal = match.vocals.find((v) => v.voice === singer);
        if (!vocal && mode !== "user_sings") return { ok: false, error: `You haven't learned "${song}" yet.` };
        stage.attach(avatarRenderer);
        await stage.load(match.id, { agentId });
        stage.state.mode = mode === "duet" ? "duet" : mode === "user_sings" ? "solo" : "companion";
        // Starts once the current reply has had a moment to finish.
        setTimeout(() => stage.play({ call: this.callManager }), 1200);
        return {
            ok: true,
            song: match.title,
            lasts_seconds: Math.round(match.duration_seconds || 0),
            note: "The song is starting. Don't talk over it; you'll get a note when it ends.",
        };
    }

    /** Swap the avatar's VRM to the chosen outfit. outfit_id=0 reverts to the
     *  avatar's main VRM; other values map to outfit records embedded in
     *  conversationState.avatar.outfits. */
    _changeOutfit({ outfit_id }) {
        if (outfit_id == null || !Number.isInteger(outfit_id)) {
            return { ok: false, error: "change_outfit requires integer `outfit_id` (0 for the main outfit)." };
        }
        if (!this.avatarApi?.setOutfit) {
            return { ok: false, error: "No avatar renderer attached — outfit changes are only available in voice mode with an avatar visible." };
        }
        const avatar = this.conversationState?.avatar;
        const outfits = avatar?.outfits || [];
        const outfit = outfits.find(o => Number(o.id) === Number(outfit_id));
        if (!outfit) {
            return { ok: false, error: `Unknown outfit_id ${outfit_id}. Valid ids: ${outfits.map(o => o.id).join(", ")}.` };
        }
        if (!outfit.vrm_url) {
            return { ok: false, error: `Outfit ${outfit_id} has no VRM file uploaded.` };
        }
        // Write the new selection onto the shared reactive state so the
        // pickers re-render to match, and persist it server-side so fresh
        // page instances (mascot pop-out, reloads, restarts) hydrate with
        // this outfit.
        if (this.conversationState) {
            this.conversationState.selectedOutfitId = Number(outfit_id);
        }
        storeOutfitPref(this.conversationState?.agentId, outfit_id);
        // Fire-and-forget: setOutfit is async (VRM load), but the model just
        // needs the ack to continue speaking.
        Promise.resolve(this.avatarApi.setOutfit(outfit.vrm_url, avatar?.vrma_idle_url || null)).catch((e) => {
            console.error("[voice] change_outfit setOutfit failed", e);
        });
        const moves = outfitMovesNote(avatar, outfit_id);
        return { ok: true, outfit_id: Number(outfit_id), name: outfit.name, ...(moves && { note: moves }) };
    }

    /** create_outfit's new outfit: the wardrobe it was added to replaces
     *  this companion's avatar payload (a save reissues outfit ids), then
     *  the companion changes into it as change_outfit would. */
    _wearCreatedOutfit(result) {
        const state = this.conversationState;
        if (state && result.avatar && Number(state.avatar?.id) === Number(result.avatar.id)) {
            state.avatar = result.avatar;
            state.selectedOutfitId = Number(result.outfit_id);
            storeOutfitPref(state.agentId, result.outfit_id);
        }
        Promise.resolve(this.avatarApi?.setOutfit?.(result.vrm_url, result.avatar?.vrma_idle_url || null))
            .catch((e) => console.error("[voice] create_outfit setOutfit failed", e));
    }

    /** Bring another companion into the live group call. The join itself
     *  takes seconds (session mint + websocket + avatar load + greeting), so
     *  it runs fire-and-forget: blocking here would hold this call's
     *  function_call_output — and the calling agent's spoken follow-up —
     *  hostage until after the newcomer had already greeted. Synchronous
     *  pre-checks (call live? already present?) run first so the model gets
     *  a truthful immediate result. */
    _addAgentToCall({ agent_id }) {
        if (!Number.isInteger(agent_id) || agent_id <= 0) {
            return {
                ok: false,
                error: "add_agent_to_call requires `agent_id` (integer) from the roster in the tool description.",
            };
        }
        if (!this.callManager?.addAgentToCall) {
            return { ok: false, error: "Group calls are not available on this surface." };
        }
        const check = this.callManager.canAddAgentToCall(agent_id);
        if (!check.ok) {
            return { ok: false, error: check.reason };
        }
        this.callManager.addAgentToCall(agent_id)
            .then((ok) => {
                if (!ok) console.warn("[voice] add_agent_to_call: join failed for agent", agent_id);
            })
            .catch((e) => console.error("[voice] add_agent_to_call failed", e));
        return {
            ok: true,
            status: "joining",
            note: "The companion is connecting now and will greet the call in a few "
                + "seconds. Acknowledge briefly and continue naturally — do not "
                + "speak on their behalf or wait silently for them.",
        };
    }

    /** End the whole call at the user's spoken request. Fire-and-forget
     *  after the check: the manager waits for the post-tool goodbye (which
     *  this result explicitly asks for) to finish playing before the call
     *  actually disconnects — same farewell choreography as a self-removal
     *  from a group call. */
    _endCall() {
        if (!this.callManager?.endCallWhenIdle) {
            return { ok: false, error: "Ending the call is not available on this surface." };
        }
        // Called again while hanging up: the goodbye already under way is
        // the last line (agent_connection owes no reply for this call).
        if (this.callManager.endingCall) {
            return { ok: true, status: "ending", note: "The call is already ending." };
        }
        this.callManager.endCallWhenIdle()
            .catch((e) => console.error("[voice] end_call failed", e));
        return {
            ok: true,
            status: "ending",
            note: "The call will disconnect once you finish speaking. Say a "
                + "brief goodbye in character now — that reply is your last. "
                + "The conversation is saved and can be resumed later.",
        };
    }

    /** Disconnect a companion from the group call — agent_id 0 means the
     *  CALLING agent disconnects itself (user dismissed it). Like
     *  _addAgentToCall this is fire-and-forget after synchronous checks:
     *  the manager waits out the farewell (for a self-disconnect, the
     *  caller's post-tool reply is the goodbye) before ending the leg. */
    _removeAgentFromCall({ agent_id }) {
        if (!Number.isInteger(agent_id) || agent_id < 0) {
            return {
                ok: false,
                error: "remove_agent_from_call requires `agent_id` (integer; 0 disconnects yourself).",
            };
        }
        if (!this.callManager?.removeAgentFromCallWhenIdle) {
            return { ok: false, error: "Group calls are not available on this surface." };
        }
        const selfId = Number(this.conversationState?.agentId) || 0;
        const isSelf = agent_id === 0 || agent_id === selfId;
        const targetId = agent_id === 0 ? selfId : agent_id;
        const check = this.callManager.canRemoveAgentFromCall(targetId);
        if (!check.ok) {
            return { ok: false, error: check.reason };
        }
        this.callManager.removeAgentFromCallWhenIdle(check.connId)
            .catch((e) => console.error("[voice] remove_agent_from_call failed", e));
        return {
            ok: true,
            status: "disconnecting",
            note: isSelf
                ? "You are being disconnected from the call. Your next reply is your "
                  + "last — say a brief goodbye, then you will leave the conversation."
                : "The companion will be disconnected once any current speech "
                  + "finishes. Acknowledge briefly and continue with the remaining "
                  + "participants — do not address the departing companion further.",
        };
    }
}
