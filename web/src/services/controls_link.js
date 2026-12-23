// The controls windows and the pages they drive.
//
// Two pages can own the avatar and the call: the Voice view in the app
// window, and the desktop mascot overlay. Each has a controls window (the
// Voice view's /#view-controls, the mascot's /#mascot-settings) that mirrors
// its owner's state over a BroadcastChannel and sends edits back as
// commands. This module holds what both owners publish and apply the same
// way; what only one of them has (the mascot's window prefs, the Voice
// view's panels and walk mode) stays in its view.
import { rpc } from "../lib/rpc";
import { playsInOutfit } from "../lib/rig_gestures";
import { backgroundPickerEntries, currentBackgroundKey } from "../lib/background_picker";
import { EMOTION_GESTURE_MAP, GESTURES } from "../models/avatar_catalog";
import { stage } from "../models/stage";
import { backgroundMusic } from "../models/background_music";
import { neuralMotion } from "./neural_motion/neural_motion_service";
import { voice, avatarRenderer, services } from "./index";

// The Voice view's channel (the mascot's is in lib/mascot_link.js). Its own,
// so neither controls window ever takes the other owner's state for its own.
export const VIEW_CONTROLS_CHANNEL = "rexclaw-view-controls";

/** Open the Voice view's controls window: the shell's own window in the
 *  desktop app (it has the always-on-top pin), a popup in a browser. */
export function openViewControlsWindow() {
    const bridge = window.rexclawDesktop;
    if (bridge?.openViewControls) {
        bridge.openViewControls();
        return;
    }
    window.open("/#view-controls", "rexclaw_view_controls", "popup=yes,width=500,height=760");
}

/** Open the transcript window (/#transcript), the same two ways. */
export function openTranscriptWindow() {
    const bridge = window.rexclawDesktop;
    if (bridge?.runHotkeyAction) {
        bridge.runHotkeyAction("app.transcriptWindow");
        return;
    }
    window.open("/#transcript", "rexclaw_transcript", "popup=yes,width=420,height=640");
}

/** The part of a state snapshot both owners publish. Plain data throughout:
 *  reactive state is Proxy-wrapped, and a Proxy can't be posted. */
export function avatarControlsState({ agents, selectedAgentId, currentAgent, toyBox }) {
    const avatar = currentAgent?.avatar;
    const bgEntries = backgroundPickerEntries(currentAgent, voice.state);
    return {
        // Call state — the window's Companion & call section.
        agents: agents.map((a) => ({ id: Number(a.id), name: a.name })),
        selectedAgentId: selectedAgentId == null ? null : Number(selectedAgentId),
        status: voice.state.status,
        muted: !!voice.state.muted,
        // The avatar payload's outfit list already leads with the main
        // outfit (id 0) under its own name.
        outfits: avatar?.vrm_url
            ? (avatar.outfits || []).map((o) => ({ id: Number(o.id), name: o.name }))
            : [],
        outfitId: Number(voice.state.selectedOutfitId || 0),
        // The background list the window selects from (labels only — the
        // owner resolves the pick).
        backgrounds: bgEntries.map(({ key, label }) => ({ key, label })),
        backgroundKey: currentBackgroundKey(currentAgent, voice.state, bgEntries),
        // Motion library switches — global config, held live by the
        // director on the owner's side.
        motion: services.motion_director?.motionSettings?.() || null,
        motionAvailable: !!services.motion_director?.enabled,
        // Catalog for the Emotions & gestures tab (built-ins are a static
        // import on both sides; only the per-avatar customs need to
        // travel). Full records stay with the owner — the window sends back
        // an id and the owner resolves it.
        customGestures: (avatar?.custom_gestures || [])
            .filter((g) => g.vrma_url && playsInOutfit(g, voice.state.selectedOutfitId))
            .map((g) => ({ id: g.id, name: g.name, type: g.type, loop: !!g.loop, rig: !!g.rig_outfits })),
        // The toy box, for the Toys tab (the catalog is a static import on
        // both sides).
        toys: { count: toyBox.state.count, idle: toyBox.state.idle, sounds: toyBox.state.sounds },
        // Karaoke stage, for the Songs tab.
        stage: {
            status: stage.state.status,
            songId: stage.state.song?.id ?? null,
            title: stage.state.song?.title || "",
            mode: stage.state.mode,
            error: stage.state.error || null,
        },
        // Background music, for the Songs tab (it plays with the call).
        music: {
            status: backgroundMusic.state.status,
            track: backgroundMusic.state.track ? { ...backgroundMusic.state.track } : null,
            playlist: backgroundMusic.state.playlist ? { ...backgroundMusic.state.playlist } : null,
            by: backgroundMusic.state.by,
            volume: backgroundMusic.state.volume,
            error: backgroundMusic.state.error || null,
        },
    };
}

/** Apply one of the commands both owners take the same way; anything else
 *  is the calling view's own and is left alone. `shareActions` are the
 *  owner's (components/SharePanel.jsx localShareActions), `publish` posts
 *  its state again. */
export function runAvatarControl(msg, { currentAgent, selectedAgentId, toyBox, shareActions, toggleScreenShare, publish }) {
    switch (msg.type) {
        case "mute": if (voice.state.status === "live") voice.setMuted(!!msg.value); return;
        // Share panel actions, run against the streams that live with the
        // owner. Legacy {type:"share"} with no action = the old toggle.
        case "share": {
            const a = msg.action;
            if (!a) toggleScreenShare();
            else if (a === "preferred") shareActions.setPreferred(msg.source);
            else if (a === "start") shareActions.start(msg.source);
            else if (a === "stop") shareActions.stop(msg.source);
            else if (a === "pick") shareActions.pickCamera(msg.deviceId);
            else if (a === "flip") shareActions.flip();
            else if (a === "awareness") shareActions.setAwareness(!!msg.value);
            return;
        }
        case "emotion": {
            avatarRenderer.setEmotion?.(msg.id, { explicit: false });
            const url = EMOTION_GESTURE_MAP[msg.id];
            if (url) avatarRenderer.playGesture?.(url);
            return;
        }
        case "gesture": {
            const g = GESTURES.find((x) => x.id === msg.id);
            if (g) avatarRenderer.playGesture?.(g.url, { loop: !!g.loop });
            return;
        }
        case "customGesture": {
            const g = (currentAgent?.avatar?.custom_gestures || [])
                .find((x) => x.id === msg.id && x.vrma_url);
            if (!g) return;
            // Routing mirrors VoiceView's triggerCustomGesture.
            if (g.type === "combo" && g.partner_vrm_url && g.partner_vrma_url) {
                avatarRenderer.playComboGesture?.(g);
            } else {
                avatarRenderer.playGesture?.(g.vrma_url, { loop: !!g.loop });
            }
            return;
        }
        // Any .vrma from the shared asset library, picked in the controls
        // window: played once, by url.
        case "libraryGesture": {
            const url = msg.url;
            if (typeof url !== "string" || !url.startsWith("/") || !url.toLowerCase().endsWith(".vrma")) return;
            avatarRenderer.playGesture?.(url);
            return;
        }
        // Motion library switches (Settings → Background Avatar Motion,
        // mirrored in the window so they can be flipped mid-call). Global
        // config, so this persists as well as applying live.
        case "motion": {
            const patch = msg.settings || {};
            services.motion_director?.applySettings?.(patch);
            publish();
            rpc("/api/motion/settings", patch).catch(() => {});
            return;
        }
        // Body motion tab: the window saved neural motion config; the
        // avatar it drives is with the owner, so it applies there.
        case "neuralMotion": {
            neuralMotion.configure(msg.call || null);
            return;
        }
        // Karaoke stage from the Songs tab: the song plays and the avatar
        // performs with the owner, like the voice view's Stage panel.
        case "stage": {
            const a = msg.action;
            const performing = stage.state.status === "playing" || stage.state.status === "paused";
            if (a === "play" && !performing) {
                stage.attach(avatarRenderer);
                Object.assign(stage.state.options, msg.options || {});
                (async () => {
                    if (!(await stage.load(Number(msg.songId), { agentId: selectedAgentId }))) return;
                    stage.state.mode = ["companion", "duet", "solo"].includes(msg.mode) ? msg.mode : "companion";
                    await stage.play({ agentName: currentAgent?.name || "", call: voice });
                })().catch((e) => { stage.state.error = e.message || String(e); });
            } else if (a === "pause") stage.pause();
            else if (a === "resume") stage.resume();
            else if (a === "stop") stage.stop({ byUser: true });
            else if (a === "options") Object.assign(stage.state.options, msg.options || {});
            return;
        }
        // Background music from the Songs tab (the window resolves the
        // track; it plays with the owner).
        case "music": {
            if (msg.action === "play" && msg.track) backgroundMusic.play(msg.track).catch(() => {});
            else if (msg.action === "playlist" && msg.playlist) backgroundMusic.playPlaylist(msg.playlist).catch(() => {});
            else if (msg.action === "stop") backgroundMusic.stop();
            else if (msg.action === "volume") backgroundMusic.setVolume(msg.volume);
            return;
        }
        case "toys":
            if (msg.action === "clear") toyBox.clear();
            else if (msg.action === "idle") toyBox.setIdlePlay(!!msg.value);
            else if (msg.action === "sounds") toyBox.setSounds(!!msg.value);
            publish();
            return;
        default:
    }
}
