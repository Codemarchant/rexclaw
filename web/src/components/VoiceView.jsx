import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";
import { useReactive } from "../lib/reactive";
import { voice, avatarRenderer, notification } from "../services";
import { uiState, toggleImmersive, exitImmersive } from "../lib/ui_state";
import { registerHotkeyHandlers } from "../lib/hotkeys";
import { wakeState } from "../lib/wake_word";
import { offerAffection } from "../lib/affection_offer";
import { EMOTIONS, EMOTION_GESTURE_MAP, GESTURES } from "../models/avatar_catalog";
import { VRManager } from "../vr/vr_manager";
import { loadFaceViewerPref, saveFaceViewerPref } from "../services/face_viewer";
import AvatarCanvas from "./AvatarCanvas.jsx";
import Transcript from "./Transcript.jsx";
import StagePanel from "./StagePanel.jsx";
import NeuralMotionSection from "./NeuralMotionSection.jsx";
import OnscreenAvatarSection from "./OnscreenAvatarSection.jsx";
import { playsInOutfit } from "../lib/rig_gestures";
import { neuralMotion } from "../services/neural_motion/neural_motion_service";
import KaraokeOverlay from "./KaraokeOverlay.jsx";
import { CAPTION_SIZES, LiveCaptions } from "./Captions.jsx";
import { CAPTION_HOLD_OPTIONS, useCaptionPrefs } from "../lib/caption_prefs";
import MangaStudio from "./MangaStudio.jsx";
import ToyTray from "./ToyTray.jsx";
import { stage } from "../models/stage";
import { backgroundMusic } from "../models/background_music";
import { ToyBox, callMembers } from "../models/toys/toybox";
import { SceneStage } from "../models/toys/scene_stage";

import { downscaleImageFile, attachmentNote } from "../lib/attachments";
import { useFileDrop } from "../lib/use_file_drop";
import { screenCapture } from "../lib/screen_capture";
import { cameraAwareness } from "../lib/camera_awareness";
import ShareButton from "./ShareButton.jsx";
import { localShareActions, localShareState } from "./SharePanel.jsx";
import { VIEW_CONTROLS_CHANNEL, avatarControlsState, runAvatarControl } from "../services/controls_link";
import { refreshStoredOutfit, storeOutfitPref, storedOutfit } from "../lib/outfit_pref";
import { AMBIENCE_OPTIONS, ART_STYLE_OPTIONS, EFFECTS_PRESET_OPTIONS, LIGHTING_PRESET_OPTIONS, LIPSYNC_OPTIONS, useRenderPrefs } from "../lib/render_prefs";
import {
    backgroundPickerEntries as pickerEntries,
    currentBackgroundKey as pickerCurrentKey,
    resolveDefaultBackground,
} from "../lib/background_picker";

// "Type over the scene" (the floating message box), per browser; how far
// above the on-screen keyboard the box settles (px, design).
const FLOAT_COMPOSE_KEY = "rexclaw.float_compose";
// The top bar's status line shown or not, per browser.
const STATUS_ROW_KEY = "rexclaw.status_row";
const FLOAT_KEYBOARD_GAP = 12;
// The on-screen keyboard's height as last seen, per orientation (per
// browser), so a touch lifts the box clear of it before it opens. Until one
// has been seen, a guess per kind of device (design): erring tall only
// means the box slides down a little; erring short lets Safari pan the page.
// The slack covers the margin the browser keeps above a field it reveals
// (design).
const KEYBOARD_KEY = "rexclaw.keyboard_height";
const FLOAT_KEYBOARD_SLACK = 24;
// Past an on-screen keyboard's slide in (design), when the box settles even
// if nothing resized.
const FLOAT_SETTLE_MS = 700;
const orientationKey = () => (window.innerWidth > window.innerHeight ? "landscape" : "portrait");
function expectedKeyboard() {
    try {
        const seen = JSON.parse(localStorage.getItem(KEYBOARD_KEY) || "{}")[orientationKey()];
        if (seen > 0) return seen;
    } catch (e) { /* nothing remembered */ }
    const tablet = Math.min(window.screen.width, window.screen.height) >= 600;
    const share = orientationKey() === "landscape" ? 0.5 : tablet ? 0.33 : 0.42;
    return window.innerHeight * share;
}
/** Whether an on-screen keyboard is showing: Chromium's VirtualKeyboard
 *  says so outright; elsewhere the visual viewport has lost more than a
 *  toolbar's worth of the window's height (15%: design). */
function keyboardUp() {
    const vk = navigator.virtualKeyboard;
    if (vk?.overlaysContent) return vk.boundingRect.height > 0;
    const vv = window.visualViewport;
    return !!vv && vv.height < window.innerHeight * 0.85;
}
function rememberKeyboard(px) {
    // Smaller than this is a toolbar settling, not a keyboard (design).
    if (!(px > 120)) return;
    try {
        const all = JSON.parse(localStorage.getItem(KEYBOARD_KEY) || "{}");
        all[orientationKey()] = Math.round(px);
        localStorage.setItem(KEYBOARD_KEY, JSON.stringify(all));
    } catch (e) { /* private mode */ }
}

// WASD + arrows → camera-relative movement axes for the manual walk toggle.
const MOVE_KEY_MAP = {
    KeyW: "fwd", ArrowUp: "fwd",
    KeyS: "back", ArrowDown: "back",
    KeyA: "left", ArrowLeft: "left",
    KeyD: "right", ArrowRight: "right",
};

// Prefer an AR session: it supports passthrough AND can occlude it with a
// skybox, so the in-headset A/X button toggles AR↔VR with no session
// restart. Falls back to immersive-vr (skybox only) if AR is unsupported
// (handled in renderer.enterXR).
const XR_MODE = "immersive-ar";

/** Headset browsers (e.g. Pico) often don't repaint already-laid-out
 *  icon-font glyphs when the FontAwesome webfont finishes loading, so the
 *  topbar icons stay blank until an interaction forces a style recalc.
 *  Force a one-frame compositing repaint of the view once fonts are ready
 *  (and again after an explicit FA load in case `ready` resolved early). */
function ensureIconsPaint(rootRef) {
    const repaint = () => {
        const el = rootRef?.current;
        if (!el) return;
        el.style.transform = "translateZ(0)";
        void el.offsetHeight;  // force reflow
        requestAnimationFrame(() => {
            if (rootRef?.current) rootRef.current.style.transform = "";
        });
    };
    const fonts = document.fonts;
    if (fonts?.ready) {
        fonts.ready.then(repaint).catch(() => {});
        try { fonts.load("normal 16px FontAwesome").then(repaint).catch(() => {}); } catch (e) { /* non-fatal */ }
    } else {
        setTimeout(repaint, 300);
    }
}

export default function VoiceView({ active = true }) {
    const sv = useReactive(voice.state);
    const stg = useReactive(stage.state);
    const ui = useReactive(uiState);
    const wk = useReactive(wakeState);
    // Mirrored to the controls window (the sync block further down).
    const bgm = useReactive(backgroundMusic.state);
    const scap = useReactive(screenCapture.state);
    const awareState = useReactive(cameraAwareness.state);
    // Share actions sent from the controls window, run against the streams
    // that live here (the header's share button has its own, with toasts).
    // The last failure is published so the panel over there can show it.
    const [shareError, setShareError] = useState(null);
    const shareActions = useMemo(() => localShareActions({
        onError: (msg) => { console.error("[voice] share failed", msg); setShareError(msg); },
        onBusy: (flag) => { if (flag) setShareError(null); },
    }), []);

    /** Hotkey: stop whatever is shared, else start the preferred source
     *  (Screen / Camera switch in the share popover). Arming must happen
     *  in the gesture handler — getDisplayMedia/getUserMedia need it. */
    const toggleScreenShare = async () => {
        try {
            await screenCapture.toggle();
        } catch (e) {
            notification.add(_t("Sharing failed: %s", e?.message || e), { type: "danger" });
        }
    };
    const [agents, setAgents] = useState([]);
    const [history, setHistory] = useState([]);
    const [selectedAgentId, setSelectedAgentId] = useState(null);
    const [showHistory, setShowHistory] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showStage, setShowStage] = useState(false);
    // Shared-library .vrma files for the manual-triggers picker. Fetched the
    // first time the panel opens (null = not fetched yet); a failed fetch
    // leaves it empty, which just hides the picker.
    const [libraryGestures, setLibraryGestures] = useState(null);
    useEffect(() => {
        if (!showSettings || libraryGestures) return;
        rpc("/api/avatars/shared_assets", { kind: "vrma" })
            .then((files) => setLibraryGestures((files || []).filter((f) => f.kind === "vrma")))
            .catch(() => setLibraryGestures([]));
    }, [showSettings]);
    // Look prefs (lighting preset, cursor touch physics) — per-browser,
    // shared with the mascot; the renderer applies them itself.
    const [renderPrefs, updateRenderPrefs] = useRenderPrefs();
    const [showTranscript, setShowTranscript] = useState(true);
    // "Type over the scene": the transcript sidebar gives way to one message
    // box floating over the bottom of the full-width scene (per browser).
    const [floatCompose, setFloatComposeState] = useState(() => {
        try { return localStorage.getItem(FLOAT_COMPOSE_KEY) === "1"; } catch (e) { return false; }
    });
    const setFloatCompose = useCallback((on) => {
        setFloatComposeState(on);
        if (on) setShowTranscript(false);
        try { localStorage.setItem(FLOAT_COMPOSE_KEY, on ? "1" : "0"); } catch (e) { /* private mode */ }
    }, []);
    useEffect(() => { if (floatCompose) setShowTranscript(false); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    // The top bar's status line (call status, context counter, affection
    // meter): on unless switched off here (per browser) — on a phone in
    // full-body view it sits over the companion's head.
    const [showStatusRow, setShowStatusRowState] = useState(() => {
        try { return localStorage.getItem(STATUS_ROW_KEY) !== "0"; } catch (e) { return true; }
    });
    const setShowStatusRow = useCallback((on) => {
        setShowStatusRowState(on);
        try { localStorage.setItem(STATUS_ROW_KEY, on ? "1" : "0"); } catch (e) { /* private mode */ }
    }, []);
    const [showControls, setShowControls] = useState(true);
    // Stream captions along the bottom (off by default) — per-browser prefs,
    // shared with the mascot settings (the line hold is common to both).
    const [captionPrefs, updateCaptionPrefs] = useCaptionPrefs();
    const showCaptions = !!captionPrefs.fullscreen;
    const [fullBody, setFullBody] = useState(false);
    const [moveMode, setMoveMode] = useState(false);
    // "walk" (default; the companion stays facing however it stopped), "auto"
    // (same walking, with the camera directing itself), "camera" (WASD
    // flies the camera instead; companions untouched), or "avatar" (first
    // person as your own avatar).
    const [moveKind, setMoveKindState] = useState("walk");
    // Companions turn head and shoulders to you when you're close — per
    // browser, shared with the VR panel's "Face me".
    const [faceViewer, setFaceViewerState] = useState(() => {
        const on = loadFaceViewerPref();
        avatarRenderer.setFaceViewer?.(on);
        return on;
    });
    const setFaceViewer = useCallback((on) => {
        setFaceViewerState(on);
        avatarRenderer.setFaceViewer?.(on);
        saveFaceViewerPref(on);
    }, []);
    // Walk mode's settings panel — collapsed by default (minimal UI once
    // you've set what you want); the little arrow button next to the
    // gamepad toggle opens it. The live position readout just lives inside
    // it, no separate toggle.
    const [showWalkPanel, setShowWalkPanel] = useState(false);
    const [positionStats, setPositionStats] = useState(null);
    const [currentEmotion, setCurrentEmotion] = useState("neutral");
    const [draftText, setDraftText] = useState("");
    const [xrSupported, setXrSupported] = useState(false);   // headset/browser can present immersive VR
    const [mrSupported, setMrSupported] = useState(false);   // immersive-ar (passthrough MR) also available
    const [desktopVR, setDesktopVR] = useState(false);       // Electron shell: OpenXR runtime + browser for handoff
    const [vrPrompt, setVrPrompt] = useState(false);         // #vr auto-enter blocked by activation → one-click overlay
    const [addAgentId, setAddAgentId] = useState("");        // group-call "Add agent" dropdown selection
    const loadedAvatarId = useRef(null);
    const moveKeys = useRef(new Set());
    const textInputRef = useRef(null);
    const rootRef = useRef(null);
    const vrManagerRef = useRef(null);
    const vrGesturesRef = useRef(() => []);

    const isLive = sv.status === "live";
    const isConnecting = sv.status === "connecting";

    const findAgent = useCallback(
        (id) => agents.find((a) => Number(a.id) === Number(id)),
        [agents],
    );

    // ---- data loading ------------------------------------------------------

    const loadHistory = useCallback(async () => {
        try {
            setHistory(await rpc("/api/voice/sessions", { limit: 30 }));
        } catch (e) {
            console.error("[voice] could not load history", e);
        }
    }, []);

    const refreshAgents = useCallback(async () => {
        try {
            const data = await rpc("/api/voice/agents", {});
            setAgents(data.agents || []);
            avatarRenderer.setSelfAvatar?.(data.user_avatar || null);
            avatarRenderer.setOnscreenAvatar(data.onscreen_avatar);
        } catch (e) {
            console.error("[voice] could not refresh agents", e);
        }
    }, []);

    useEffect(() => {
        ensureIconsPaint(rootRef);
        // Probe WebXR support (async, headset/browser dependent) so the
        // Enter VR button only appears where an immersive session is possible.
        avatarRenderer.checkXRSupport?.()
            .then((ok) => setXrSupported(!!ok))
            .catch(() => {});
        avatarRenderer.checkARSupport?.()
            .then((ok) => setMrSupported(!!ok))
            .catch(() => {});
        // Electron shell (WebXR compiled out): offer the browser handoff
        // instead, but only when the machine can actually present VR.
        window.rexclawDesktop?.vrAvailable?.()
            .then((ok) => setDesktopVR(!!ok))
            .catch(() => {});
        // VR controllers/push-to-talk/haptics — attaches to the renderer's
        // XR lifecycle; dormant until enterVR() starts a session.
        vrManagerRef.current = new VRManager(avatarRenderer, {
            voice,
            getGestures: () => vrGesturesRef.current(),
        });
        vrManagerRef.current.attach();
        (async () => {
            try {
                const data = await rpc("/api/voice/agents", {});
                const list = data.agents || [];
                setAgents(list);
                avatarRenderer.setSelfAvatar?.(data.user_avatar || null);
                avatarRenderer.setOnscreenAvatar(data.onscreen_avatar);
                // Resolution: previous user pick → first in the list.
                const candidates = [voice.preferredAgentId, list[0]?.id];
                for (const id of candidates) {
                    if (id && list.some((a) => a.id === Number(id))) {
                        setSelectedAgentId(Number(id));
                        break;
                    }
                }
            } catch (e) {
                console.error("[voice] could not load agents", e);
            }
            loadHistory();
        })();
        return () => {
            // Tear down VR wiring (and end any live session) before the rest.
            vrManagerRef.current?.detach();
            vrManagerRef.current = null;
            // Drop walk mode + full-body framing when the view unmounts.
            avatarRenderer.setMoveMode?.(false);
            avatarRenderer.setMoveKind?.("walk");
            avatarRenderer.setFullBodyMode?.(false);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Re-fetch the agent list whenever this tab becomes active so companions
    // created/edited/deleted in Settings show up without a reload. If the
    // selected agent vanished (deleted), fall back to the first available.
    useEffect(() => {
        if (!active) return;
        refreshAgents();
        loadHistory();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active]);

    // A companion made something mid-call (create_outfit, create_character —
    // tool_dispatcher.js): re-read the list so the outfit picker and the
    // companion selector show it without waiting for the call to end.
    useEffect(() => {
        const onChanged = () => refreshAgents();
        window.addEventListener("rexclaw:agents-changed", onChanged);
        return () => window.removeEventListener("rexclaw:agents-changed", onChanged);
    }, [refreshAgents]);

    // A wake phrase started a call (lib/wake_word.js owns the start itself) —
    // sync the agent selector so the UI reflects who answered.
    useEffect(() => {
        const t = wk.lastTrigger;
        if (!t || !agents.some((a) => Number(a.id) === Number(t.agentId))) return;
        setSelectedAgentId(Number(t.agentId));
        voice.preferredAgentId = Number(t.agentId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wk.lastTrigger]);

    // Resume handoff from the Sessions tab: pick up the pending request once
    // this view is active. voice.start refuses politely (toast) if a session
    // is already live.
    useEffect(() => {
        const pr = uiState.pendingResume;
        if (!active || !pr || pr.mode === "text") return;
        uiState.pendingResume = null;
        (async () => {
            const ok = await voice.start(pr.agentId, pr.sessionId);
            if (ok !== false && pr.agentId) {
                setSelectedAgentId(pr.agentId);
                voice.preferredAgentId = pr.agentId;
            }
            loadHistory();
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, ui.pendingResume]);

    // Manga Diary handoff from History → Manga: the companion poses here,
    // on the renderer this view owns. Not mid-call — the photoshoot takes
    // the avatar's face, body and camera for half a minute.
    const [mangaJob, setMangaJob] = useState(null);
    useEffect(() => {
        const job = uiState.pendingManga;
        if (!active || !job || !agents.length) return;
        uiState.pendingManga = null;
        if (isLive || isConnecting) {
            notification.add(_t("End the call first: your companion can't pose for the manga mid-call."), { type: "warning" });
            uiState.requestedTab = "history";
            return;
        }
        const agent = findAgent(job.agentId);
        if (!agent?.avatar?.vrm_url) {
            notification.add(_t("This companion has no avatar to pose."), { type: "danger" });
            uiState.requestedTab = "history";
            return;
        }
        setSelectedAgentId(Number(job.agentId));
        setMangaJob({ ...job, avatarId: agent.avatar.id, avatar: agent.avatar, agentName: agent.name });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, ui.pendingManga, agents]);
    const closeManga = useCallback((pageId) => {
        setMangaJob(null);
        if (pageId) uiState.openMangaPage = pageId;
        uiState.requestedTab = "history";
    }, []);

    useEffect(() => {
        if (!agents.length) return;
        if (!agents.some((a) => Number(a.id) === Number(selectedAgentId))) {
            setSelectedAgentId(agents[0].id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agents]);

    // ---- avatar hydration (port of full_view._hydrateAvatar) ---------------

    const hydrateAvatar = useCallback((agentId) => {
        const agent = findAgent(agentId);
        const avatar = agent?.avatar;
        if (!avatar || !avatar.vrm_url) {
            avatarRenderer.configureFromAvatar(null);
            avatarRenderer.clearVRM?.();
            loadedAvatarId.current = null;
            voice.state.selectedOutfitId = 0;
            voice.state.backgroundPickedByUser = false;
            setCurrentEmotion("neutral");
            return;
        }
        avatarRenderer.configureFromAvatar(avatar);
        // Keyed by agent AND avatar: two companions can share an avatar but
        // each wears their own outfit, so a switch between them must
        // re-hydrate even though the model file is the same.
        const loadKey = `${agentId}:${avatar.id}`;
        if (loadedAvatarId.current === loadKey) return;
        loadedAvatarId.current = loadKey;
        avatarRenderer.resetExpression?.();
        setCurrentEmotion("neutral");
        // Resolve the initial background with the SAME precedence the server
        // uses at session start (lib/background_picker).
        const resolved = resolveDefaultBackground(agent, voice.state);
        voice.state.activeBackground = resolved;
        voice.state.backgroundPickedByUser = false;
        avatarRenderer.setBackground?.(resolved);
        // Restore what this companion is wearing from the recorded pick
        // (server-side, with this page's own latest picks layered on top).
        // NOT from voice.state.selectedOutfitId: on a companion switch that
        // still holds the previous companion's pick, and its 0 matched the
        // main-outfit entry (id 0) that leads every avatar's list, so the
        // stored pick was never consulted after a reload or a switch-back.
        const wantOutfit = storedOutfit(agent);
        const targetUrl = wantOutfit?.vrm_url || avatar.vrm_url;
        voice.state.selectedOutfitId = wantOutfit ? Number(wantOutfit.id) : 0;
        avatarRenderer.loadVRM(targetUrl).catch((e) => {
            console.error("[voice] avatar VRM load failed", e);
            loadedAvatarId.current = null;
        });
        // The recorded pick may have moved since the agents list was
        // fetched (the change_outfit tool, the mascot page): re-read it and
        // correct the outfit if it differs from what just loaded.
        refreshStoredOutfit(agent).then((fresh) => {
            if (loadedAvatarId.current !== loadKey) return;   // switched away meanwhile
            const id = fresh ? Number(fresh.id) : 0;
            if (id === Number(voice.state.selectedOutfitId || 0)) return;
            voice.state.selectedOutfitId = id;
            avatarRenderer.setOutfit(fresh?.vrm_url || avatar.vrm_url, avatar.vrma_idle_url || null)
                .catch((e) => console.error("[voice] outfit re-sync failed", e));
        });
        if (avatar.vrma_idle_url) {
            avatarRenderer.loadVRMA(avatar.vrma_idle_url).catch(() => {});
        }
    }, [findAgent]);

    // A homework game borrows the avatar for its own companion, never out of
    // a call; the selection here stays as it is and comes back after.
    const shownAgentId = ui.stageAgentId && ["idle", "ended", "error"].includes(sv.status) && agents.some((a) => a.id === ui.stageAgentId)
        ? ui.stageAgentId : selectedAgentId;
    useEffect(() => {
        if (shownAgentId && agents.length) hydrateAvatar(shownAgentId);
        uiState.stageShown = findAgent(shownAgentId)?.avatar?.vrm_url ? shownAgentId : null;
    }, [shownAgentId, agents, hydrateAvatar, findAgent]);

    // ---- walk mode ----------------------------------------------------------

    const clearMoveInput = useCallback(() => {
        moveKeys.current.clear();
        avatarRenderer.setMoveInput?.(0, 0);
    }, []);

    /** Point walk-mode input at character `idx` (0 = the main avatar,
     *  1… = call peers in join order, then you, while you stand in the
     *  scene) and toast who's being controlled. */
    const selectWalkActor = useCallback((idx) => {
        let ok;
        let name;
        if (idx === 0) {
            ok = avatarRenderer.setMoveActor?.("base");
            name = voice.state.agentName || _t("Main avatar");
        } else {
            const peers = voice.state.peers || [];
            const peer = peers[idx - 1];
            if (!peer && idx !== peers.length + 1) return;  // no such participant — ignore the key
            ok = avatarRenderer.setMoveActor?.(peer ? peer.connId : "onscreen");
            name = peer ? peer.agentName || _t("Companion") : _t("You");
        }
        if (ok) {
            notification.add(_t("Walk control: %s", name), { type: "info" });
        }
    }, []);

    const handleMoveKey = useCallback((ev, down) => {
        const t = ev.target;
        const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
        // Keys pressed in a text field type, they don't walk. A release
        // always counts, though: a key held while the focus moves into a
        // field (clicking into the chat box mid-walk) lets go there, and
        // ignoring that left them walking on their own.
        if (typing && down) return;
        // Number keys select WHICH character the movement keys drive:
        // 1 = the main avatar, 2… = the agents added to the call, in join
        // order, and then your own avatar in the scene (You on screen).
        if (/^Digit[1-9]$/.test(ev.code) && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
            if (!down) return;
            ev.preventDefault();
            selectWalkActor(Number(ev.code.slice(5)) - 1);
            return;
        }
        const dir = MOVE_KEY_MAP[ev.code];
        if (!dir) return;
        if (!typing) ev.preventDefault();
        if (down) moveKeys.current.add(dir);
        else moveKeys.current.delete(dir);
        avatarRenderer.setMoveInput?.(
            (moveKeys.current.has("right") ? 1 : 0) - (moveKeys.current.has("left") ? 1 : 0),
            (moveKeys.current.has("fwd") ? 1 : 0) - (moveKeys.current.has("back") ? 1 : 0),
        );
    }, [selectWalkActor]);

    const setMoveModeOn = useCallback((on) => {
        on = !!on;
        setMoveMode((prev) => {
            if (on === prev) return prev;
            avatarRenderer.setMoveMode?.(on);
            if (on && !fullBody) {
                setFullBody(true);
                avatarRenderer.setFullBodyMode?.(true);
            }
            if (!on) {
                clearMoveInput();
                setShowWalkPanel(false);  // start collapsed again next time
            }
            return on;
        });
    }, [fullBody, clearMoveInput]);

    /** Switch what WASD does while walk mode is on — walk / camera / auto
     *  (see the moveKind state comment). */
    const setMoveKindOn = useCallback((kind) => {
        avatarRenderer.setMoveKind?.(kind);
        setMoveKindState(kind);
    }, []);

    // Placement persistence: remember where a companion was last hand-placed
    // (walk / auto) in each GLB scene, per agent, so re-entering that
    // scene restores it instead of always respawning at the origin. Read the
    // reactive state directly (not the destructured `sv`) so these
    // long-lived callbacks always see the CURRENT agent/background rather
    // than whatever was active when the effect ran.
    useEffect(() => {
        const unsubLoaded = avatarRenderer.addRoomLoadedCallback?.(async (sceneUrl) => {
            const agentId = voice.state.agentId;
            if (!agentId) return;
            try {
                const res = await rpc("/api/voice/placement/get", { agent_id: agentId, scene_url: sceneUrl });
                if (res?.placement) avatarRenderer.setBasePlacement?.(res.placement);
            } catch (e) { /* best-effort — keep the default spawn */ }
        });
        const unsubSettled = avatarRenderer.addBasePlacementSettledCallback?.((placement) => {
            const agentId = voice.state.agentId;
            const sceneUrl = voice.state.activeBackground?.scene_url;
            if (!agentId || !sceneUrl) return;
            rpc("/api/voice/placement/save", { agent_id: agentId, scene_url: sceneUrl, ...placement })
                .catch(() => { /* best-effort */ });
        });
        return () => {
            unsubLoaded?.();
            unsubSettled?.();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Position stats readout: polled rather than driven by the render loop —
    // it's a scene-authoring aid, not something that needs frame-perfect
    // timing, and a poll keeps this out of the hot per-frame tick path.
    // Lives entirely inside the walk panel, so it tracks the panel's own
    // visibility rather than a separate toggle.
    useEffect(() => {
        if (!showWalkPanel) {
            setPositionStats(null);
            return;
        }
        // The VR panel's "Face me" may have flipped it since.
        setFaceViewerState(!!avatarRenderer.faceViewer);
        const tick = () => setPositionStats({
            avatar: avatarRenderer.getBasePlacement?.() || null,
            camera: avatarRenderer.getCameraPosition?.() || null,
        });
        tick();
        const id = setInterval(tick, 150);
        return () => clearInterval(id);
    }, [showWalkPanel]);

    const resetToDefaultPlacement = useCallback(() => {
        avatarRenderer.resetBaseToDefaultPlacement?.();
    }, []);

    /** Overwrite the CURRENT scene's authored default spawn with wherever
     *  the companion is standing/facing right now — the scene-authoring
     *  counterpart to the position stats readout, without hand-copying
     *  numbers into the Avatars tab. Only meaningful for a curated
     *  (avatar_backgrounds-backed) scene background, which always carries
     *  an id; an Imagine background never reaches here (walk mode requires
     *  type "scene", which Imagine images/videos never are). */
    const setAsDefaultPlacement = useCallback(async () => {
        const placement = avatarRenderer.getBasePlacement?.();
        const bg = voice.state.activeBackground;
        if (!placement || !bg?.id) return;
        const yawDeg = Math.round(placement.yaw * 180 / Math.PI);
        try {
            await rpc("/api/voice/background/set_default_placement", {
                background_id: bg.id, x: placement.x, z: placement.z, yaw: yawDeg,
            });
            // Keep the in-memory payload + live renderer in sync so a later
            // "reset to default" this same session uses the new value
            // without needing the scene to reload.
            bg.default_pos_x = placement.x;
            bg.default_pos_z = placement.z;
            bg.default_yaw = yawDeg;
            avatarRenderer.setSceneDefaultPlacement?.(placement);
        } catch (e) {
            notification.add(e?.message || _t("Could not save the default position."), { type: "danger" });
        }
    }, []);

    useEffect(() => {
        if (!moveMode) return;
        const down = (ev) => handleMoveKey(ev, true);
        const up = (ev) => handleMoveKey(ev, false);
        const blur = () => clearMoveInput();
        window.addEventListener("keydown", down);
        window.addEventListener("keyup", up);
        window.addEventListener("blur", blur);
        return () => {
            window.removeEventListener("keydown", down);
            window.removeEventListener("keyup", up);
            window.removeEventListener("blur", blur);
            clearMoveInput();
        };
    }, [moveMode, handleMoveKey, clearMoveInput]);

    // Walk mode only exists inside a 3D scene — if the active background
    // stops being one, switch it off.
    const canMoveMode = sv.activeBackground?.type === "scene";
    useEffect(() => {
        if (moveMode && sv.activeBackground?.type !== "scene") {
            setMoveModeOn(false);
        }
    }, [sv.activeBackground, moveMode, setMoveModeOn]);

    // Auto-grow the draft textarea (the sidebar's, or the floating box's).
    useEffect(() => {
        for (const el of [textInputRef.current, floatInputRef.current]) {
            if (!el) continue;
            el.style.height = "auto";
            el.style.height = el.scrollHeight + "px";
        }
    }, [draftText, floatCompose]);

    // The floating message box and the on-screen keyboard (tablets and
    // phones). Chromium's VirtualKeyboard API (HTTPS only) lets the keyboard
    // overlay the page and reports its rectangle; elsewhere — Safari, or a
    // plain-HTTP address on the LAN — the visual viewport says how much of
    // the screen is left above it. Safari never resizes the page for its
    // keyboard: it pans the whole page up to bring the focused box into
    // view, scene and all. So a touch on the box lifts it clear of where the
    // keyboard will be BEFORE it takes focus (onFloatTouchEnd): with
    // nothing to bring into view, nothing pans, and once the keyboard's real
    // size is known the box settles just above it. Only the box moves.
    // Always back down on blur: iOS 26 can leave the visual viewport's
    // offset set after the keyboard has gone.
    // The slot holds the box's place and never moves (so it measures true
    // even mid-slide); the box inside it is what lifts.
    const floatSlotRef = useRef(null);
    const floatBarRef = useRef(null);
    const floatInputRef = useRef(null);
    const onTextKeydownRef = useRef(null);   // this render's onTextKeydown (defined further down)
    const floatMeasureRef = useRef(null);    // settles the box over the keyboard (the effect below)
    /** `instant`: no slide — the lift before focus must be in place by the
     *  time the browser checks whether the box needs bringing into view. */
    const setFloatLift = useCallback((px, { instant = false } = {}) => {
        const lift = Math.max(0, Math.round(px));
        const bar = floatBarRef.current;
        if (!bar) return;
        bar.style.transition = instant ? "none" : "";
        bar.style.transform = lift ? `translateY(${-lift}px)` : "";
    }, []);
    /** How far to lift the box so its bottom clears a keyboard whose top
     *  is at `top` (layout-viewport px). */
    const liftFor = useCallback((top) => {
        const slot = floatSlotRef.current;
        return slot ? slot.getBoundingClientRect().bottom - top + FLOAT_KEYBOARD_GAP : 0;
    }, []);
    useEffect(() => {
        if (!floatCompose) return undefined;
        const vk = navigator.virtualKeyboard;
        const overlaid = vk?.overlaysContent;
        if (vk) vk.overlaysContent = true;
        const vv = window.visualViewport;
        const measure = () => {
            if (document.activeElement !== floatInputRef.current) { setFloatLift(0); return; }
            let top = window.innerHeight;
            if (vk?.boundingRect?.height > 0) {
                top = vk.boundingRect.top;
                rememberKeyboard(vk.boundingRect.height);
            } else if (vv) {
                // In layout-viewport px (where the box is measured), so a
                // pan Safari made anyway is allowed for; the keyboard's own
                // height (what's hidden below the visible area) is what's
                // remembered.
                top = vv.offsetTop + vv.height;
                rememberKeyboard(window.innerHeight - vv.height);
            }
            setFloatLift(liftFor(top));
        };
        floatMeasureRef.current = measure;
        vk?.addEventListener?.("geometrychange", measure);
        vv?.addEventListener("resize", measure);
        vv?.addEventListener("scroll", measure);
        window.addEventListener("resize", measure);
        return () => {
            vk?.removeEventListener?.("geometrychange", measure);
            vv?.removeEventListener("resize", measure);
            vv?.removeEventListener("scroll", measure);
            window.removeEventListener("resize", measure);
            if (vk) vk.overlaysContent = !!overlaid;
            floatMeasureRef.current = null;
            setFloatLift(0);
        };
    }, [floatCompose, liftFor, setFloatLift]);
    // On the tap's release, not its press: moving the box under a finger
    // that's still down makes the release land elsewhere and the tap never
    // focuses (the box jumped and a second tap was needed). So the tap's own
    // focus is cancelled, the box lifted at once, and focus given here —
    // still inside the touch, so iOS opens its keyboard — without scrolling
    // anything into view.
    // Keyed on the keyboard being up, not on focus: the iPad's hide-keyboard
    // key puts the keyboard away but leaves the box focused, and the next
    // tap would then reopen it unlifted, panning the page. Such a box is
    // blurred and refocused (iOS won't reopen its keyboard for a field that
    // already has focus). With the keyboard up, a tap just places the caret.
    const onFloatTouchEnd = useCallback((ev) => {
        const input = floatInputRef.current;
        if (!input || input.disabled || keyboardUp()) return;
        ev.preventDefault();
        // Blur first: its onBlur drops the lift.
        if (document.activeElement === input) input.blur();
        setFloatLift(liftFor(window.innerHeight - expectedKeyboard() - FLOAT_KEYBOARD_SLACK), { instant: true });
        input.focus({ preventScroll: true });
        // A touch screen with no on-screen keyboard (a touch laptop) never
        // resizes the viewport, so nothing else would bring the box back
        // down: settle it once the keyboard has had time to come up.
        setTimeout(() => floatMeasureRef.current?.(), FLOAT_SETTLE_MS);
    }, [liftFor, setFloatLift]);
    // Enter sends; on a touch screen with its keyboard up the keyboard goes
    // away with it, as in a chat app (a hardware keyboard keeps the box).
    const onFloatKeydown = useCallback((ev) => {
        const sending = ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing;
        onTextKeydownRef.current?.(ev);
        if (sending && keyboardUp()) floatInputRef.current?.blur();
    }, []);

    // ---- session actions ----------------------------------------------------

    /** The one-time affection offer, put up before the session opens (the
     *  call bills from connection). Only for explicit starts from this
     *  view: hands-free entries (VR, wake word, heartbeats, the Sessions
     *  tab) skip it and the question simply waits for the next click. */
    const maybeOfferAffection = async (offer) => {
        if (!offer) return;
        const agent = findAgent(selectedAgentId);
        if (!agent?.affection_offer) return;
        await offerAffection(agent);
        await refreshAgents();
    };

    const startSession = async ({ offer = true } = {}) => {
        await maybeOfferAffection(offer);
        await voice.start(selectedAgentId);
        loadHistory();
    };

    const endSession = async () => {
        await voice.end("client");
        await Promise.all([loadHistory(), refreshAgents()]);
    };

    const resumeSession = async (sess, { offer = true } = {}) => {
        await maybeOfferAffection(offer);
        const ok = await voice.start(selectedAgentId, sess.id);
        if (ok === false) return;
        if (sess?.agent_id && agents.some((a) => a.id === sess.agent_id)) {
            setSelectedAgentId(sess.agent_id);
            voice.preferredAgentId = sess.agent_id;
        }
        setShowHistory(false);
        await Promise.all([loadHistory(), refreshAgents()]);
    };

    const lastResumableSession = useMemo(() => {
        const agentId = Number(selectedAgentId);
        if (!agentId) return null;
        const agent = findAgent(agentId);
        if (agent?.last_resumable_session) {
            return { ...agent.last_resumable_session, agent_id: agentId };
        }
        return (history || []).find(
            (s) => s.agent_id === agentId && (s.state === "ended" || s.state === "active"),
        ) || null;
    }, [selectedAgentId, findAgent, history]);

    const onAgentChange = (ev) => {
        const id = parseInt(ev.target.value, 10) || null;
        setSelectedAgentId(id);
        voice.preferredAgentId = id;
    };

    // While no call is live, the transcript previews where the selected
    // companion's last conversation left off (read-only — Resume last is
    // still the explicit step, so peeking never stamps a resume note into
    // the session). Mirrors TextView's preview: without it an ended call
    // stayed on screen when the dropdown changed, showing the previous
    // companion's messages under the new companion's avatar.
    const previewSessionIdRef = useRef(null);
    // Bumped to load the preview again for the same session (pop-back-in).
    const [previewReload, setPreviewReload] = useState(0);
    useEffect(() => {
        if (isLive || isConnecting || sv.status === "ending" || sv.compacting) return;
        const sess = lastResumableSession;
        // The call that just ended is still on screen in full — keep it.
        // Matched on the companion too, not only the session id, so a
        // history refresh that hasn't landed yet can't swap the transcript
        // for an older session of the same companion.
        if (voice.state.sessionId
            && (sess?.id === voice.state.sessionId
                || Number(voice.state.agentId) === Number(selectedAgentId))) {
            return;
        }
        if ((sess?.id || null) === previewSessionIdRef.current) return;
        let cancelled = false;
        (async () => {
            let messages = [];
            if (sess) {
                try {
                    const data = await rpc("/api/sessions/messages", { id: sess.id, recent: true });
                    messages = (data.messages || []).map((m) => ({ ...m, replayed: true }));
                } catch (e) { /* preview only — leave the transcript empty */ }
            }
            if (cancelled) return;
            const status = voice.state.status;
            if (status === "live" || status === "connecting" || status === "ending") return;
            previewSessionIdRef.current = sess?.id || null;
            voice.state.messages = messages;
            voice.state.sessionId = null;
            voice.state.agentName = null;
            voice.state.tokenUsage = 0;
            voice.state.tokenLimit = 0;
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLive, isConnecting, sv.status, sv.compacting, selectedAgentId, lastResumableSession?.id, previewReload]);

    const toggleFullBody = () => {
        // A new view starts the companion back on its spot (where shuffling left them would sit
        // off-centre in the new framing).
        neuralMotion.resetRoot();
        setFullBody((prev) => {
            avatarRenderer.setFullBodyMode?.(!prev);
            return !prev;
        });
    };

    // ---- the toy box ---------------------------------------------------------
    // Treats, toys and gadgets dropped into the room (models/toys/). The stage
    // is made the first time the tray opens — in the full-body view, so
    // there's a floor in shot to drop things on — and kept with its toys
    // until the view goes.
    const toyBox = useMemo(() => new ToyBox(), []);
    const toys = useReactive(toyBox.state);
    const toyStageRef = useRef(null);
    const avatarAreaRef = useRef(null);
    /** Make the stage if there is none yet; false while the renderer isn't
     *  up. Also for a toy tossed from the controls window, tray unopened. */
    const ensureToyStage = useCallback(() => {
        if (toyStageRef.current) return true;
        if (!avatarRenderer.scene || !avatarRenderer.libs || !avatarAreaRef.current) return false;
        // (The renderer's flag, not `fullBody`: this may run well after
        // the render that scheduled it.)
        if (!avatarRenderer._fullBody) {
            setFullBody(true);
            avatarRenderer.setFullBodyMode?.(true);
        }
        const toyStage = new SceneStage({ renderer: avatarRenderer, host: avatarAreaRef.current });
        toyStageRef.current = toyStage;
        toyBox.setStage(toyStage);
        return true;
    }, [toyBox]);
    useEffect(() => {
        if (!toys.open || toyStageRef.current) return;
        // Opened before the renderer is up: tried again until it is.
        let retry = null;
        const make = () => {
            if (!ensureToyStage()) retry = setTimeout(make, 250);
        };
        make();
        return () => clearTimeout(retry);
    }, [toys.open, ensureToyStage]);
    useEffect(() => () => {
        toyStageRef.current?.dispose();
        toyStageRef.current = null;
    }, []);
    useEffect(() => { toyBox.companionKey = selectedAgentId; }, [selectedAgentId, toyBox]);
    // A live call hears about the toys (hidden notes, models/toys/toybox.js).
    useEffect(() => {
        toyBox.setCall(isLive ? () => callMembers(voice) : null);
        return () => toyBox.setCall(null);
    }, [isLive, toyBox]);
    // Who spoke last: no wandering off to a toy mid-conversation.
    useEffect(() => toyBox.setHeard(() => Math.max(voice.userVoiceAt(), avatarRenderer.lastSpeechAt || 0)), [toyBox]);

    const triggerEmotion = (emotionId) => {
        setCurrentEmotion(emotionId);
        avatarRenderer.setEmotion?.(emotionId, { explicit: false });
        const url = EMOTION_GESTURE_MAP[emotionId];
        if (url) avatarRenderer.playGesture?.(url);
    };

    const triggerGesture = (url, loop = false) => {
        avatarRenderer.playGesture?.(url, { loop });
    };

    /** Manually fire a custom gesture record from the settings panel. Combos
     *  need their whole payload (partner URLs + placement config), so this
     *  takes the record rather than a bare URL — routing mirrors the
     *  play_gesture tool dispatcher. */
    const triggerCustomGesture = (g) => {
        if (g.type === "combo" && g.partner_vrm_url && g.partner_vrma_url) {
            avatarRenderer.playComboGesture?.(g);
            return;
        }
        avatarRenderer.playGesture?.(g.vrma_url, { loop: !!g.loop });
    };

    /** Enter an immersive VR session, re-staging the already-loaded avatar +
     *  live conversation in the headset. Must run from this click (WebXR
     *  requires a user gesture). The renderer owns the session lifecycle,
     *  dolly rig, and render-loop switch; we just kick it off and surface
     *  failures. Exiting VR is done from the headset and restores the desktop
     *  framing automatically (renderer _onXRSessionEnd). */
    /** VR has no reach into the flat-view call controls, so entering it
     *  with no call running strands the user in a mute scene. Kick the
     *  session off alongside the immersive transition: resume the agent's
     *  last conversation when there is one, else start fresh. Deliberately
     *  not awaited by callers — requestSession must spend the click's
     *  transient activation in the same tick. */
    const startCallIfIdle = (opts) => {
        const st = voice.state.status;
        if (st === "live" || st === "connecting") return;
        // Group-call peers restore automatically: the resume payload
        // carries the last call roster and voice.start() re-adds them.
        (lastResumableSession ? resumeSession(lastResumableSession, opts) : startSession(opts))
            .catch((e) => console.error("[voice] VR call auto-start failed", e));
    };

    const enterVR = async () => {
        // No affection offer here: a modal would hold the call back while
        // the user is already in the headset.
        startCallIfIdle({ offer: false });
        try {
            await avatarRenderer.enterXR(XR_MODE);
        } catch (e) {
            console.error("[voice] enter VR failed", e);
            notification.add(_t("Could not start VR: %s", e?.message || e), { type: "danger" });
        }
    };

    // The auto-enter below fires up to 15 s after mount — go through a ref
    // so it sees the current session/agent state, not the first render's.
    const startCallIfIdleRef = useRef(startCallIfIdle);
    startCallIfIdleRef.current = startCallIfIdle;

    // ---- desktop mascot pop-out --------------------------------------------
    // The mascot is a second Electron window running its own page instance
    // (own renderer, audio pipeline, realtime websocket) — a live call can't
    // move between windows. Same handoff shape as VR: end the call leg here,
    // let the mascot page resume it server-side (#mascot-resume). The shell
    // hides this window; onMascotReturned reverses the trip.
    const desktopMascot = !!window.rexclawDesktop?.openMascot;

    const popOutMascot = async () => {
        const wasLive = isLive || isConnecting;
        if (wasLive) await voice.end("client");
        // A MediaStream can't migrate between windows — flag the handoff so
        // the mascot page silently re-arms the same share source, and drop
        // ours (this window keeps running hidden; without the disarm it
        // would keep capturing in the background).
        if (screenCapture.isArmed) {
            if (screenCapture.isSourceArmed("screen")) await window.rexclawDesktop.shareHandoffSet?.();
            screenCapture.cameraHandoffSet();
            screenCapture.disarm();
        }
        // The toys stay here, in a window that's about to hide: put away,
        // or they'd go on humming unseen (the mascot has its own toy box).
        toyBox.putAll();
        // Music started from the ♪ panel outside a call plays on here too
        // (a call's music already stopped with it), where the mascot's
        // controls can't reach it.
        backgroundMusic.stop({ note: false });
        await window.rexclawDesktop.openMascot({ resume: wasLive });
        loadHistory();
    };

    // Outfit re-sync on pop-back: the mascot page may have switched outfits
    // (tray picker, change_outfit tool). This window kept running hidden, so
    // its in-state selection and loaded VRM predate that — the persisted
    // pref is the cross-page-instance truth, re-hydrate from it. Ref
    // indirection: the handler below registers once, this must see the
    // current avatar.
    const resyncOutfitRef = useRef(() => {});

    useEffect(() => {
        window.rexclawDesktop?.onMascotReturned?.((data) => {
            if (data?.resume) {
                startCallIfIdleRef.current();
            } else {
                // The conversation carried on in the mascot window, so the
                // call this window ended at pop-out is out of date: drop it
                // and preview the saved transcript again.
                voice.state.sessionId = null;
                previewSessionIdRef.current = null;
                setPreviewReload((n) => n + 1);
            }
            // Reverse handoff: if the mascot had sharing armed, pick the
            // same source back up here.
            window.rexclawDesktop.shareHandoffTake?.().then((src) => {
                if (src) screenCapture.armSilent(src);
            });
            screenCapture.cameraHandoffTake();
            loadHistory();
            // The preview's session comes from the agents list first.
            refreshAgents();
            resyncOutfitRef.current();
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Camera awareness → the live call: presence/expression/gesture hints
    // ride the same hidden context-note channel as VR touch events. No
    // call, no sink — the popover still shows what it notices.
    useEffect(() => {
        cameraAwareness.setSink(isLive ? (text, opts) => voice.sendContextEvent(text, opts) : null);
        cameraAwareness.setVoicePresence(isLive ? () => voice.userVoiceAt() : null);
        return () => {
            cameraAwareness.setSink(null);
            cameraAwareness.setVoicePresence(null);
        };
    }, [isLive]);

    // Tray → "Pop out avatar" routes through this page so a live call ends
    // cleanly first. Ref indirection so the once-registered handler sees
    // current session state.
    const popOutMascotRef = useRef(popOutMascot);
    popOutMascotRef.current = popOutMascot;
    useEffect(() => {
        window.rexclawDesktop?.onMascotPopoutRequest?.(() => popOutMascotRef.current());
    }, []);

    // ---- browser picture-in-picture (non-Electron pop-out) -----------------
    // Document PiP (Chromium 116+) is the web-mode approximation of the
    // mascot: a real always-on-top window, but framed and opaque. Unlike the
    // Electron handoff it is the SAME page — the document just spans two
    // windows — so the live call, mic and canvas carry over with no
    // resume gap. The avatar canvas transplants via the normal host-stack
    // mount/unmount, and the renderer schedules rAF on the PiP window so the
    // avatar keeps animating when this tab is hidden.
    const [pipWindow, setPipWindow] = useState(null);
    const pipSupported = !desktopMascot
        && typeof window.documentPictureInPicture?.requestWindow === "function";

    // Companion window to the PiP avatar: the transcript mirror in a small
    // popup (same /#transcript page the desktop tray opens — BroadcastChannel
    // does the rest). Named + ref-tracked so repeat clicks focus, not spawn.
    const transcriptWinRef = useRef(null);
    const openTranscriptWindow = () => {
        const w = transcriptWinRef.current;
        if (w && !w.closed) {
            try { w.focus(); } catch (e) { /* non-fatal */ }
            return;
        }
        transcriptWinRef.current = window.open(
            "/#transcript", "rexclaw_transcript", "popup=yes,width=420,height=640");
    };

    const openPip = async () => {
        if (pipWindow) {
            try { pipWindow.focus(); } catch (e) { /* non-fatal */ }
            return;
        }
        try {
            const pw = await window.documentPictureInPicture.requestWindow({ width: 360, height: 540 });
            // Copy this document's stylesheets so the PiP document matches.
            for (const sheet of [...document.styleSheets]) {
                try {
                    if (sheet.href) {
                        const link = pw.document.createElement("link");
                        link.rel = "stylesheet";
                        link.href = sheet.href;
                        pw.document.head.appendChild(link);
                    } else if (sheet.ownerNode) {
                        const style = pw.document.createElement("style");
                        style.textContent = [...sheet.cssRules].map((r) => r.cssText).join("\n");
                        pw.document.head.appendChild(style);
                    }
                } catch (e) { /* cross-origin sheet — skip */ }
            }
            pw.document.body.classList.add("rx_pip_body");
            // Unmount the portal SYNCHRONOUSLY while the PiP document is
            // still alive: an async state update loses the race against the
            // document's destruction, and a WebGL canvas stranded in a
            // destroyed document drops its GL context — avatar gone until a
            // full reload. flushSync runs the AvatarCanvas cleanup (which
            // transplants the canvas back to the fullscreen host) before the
            // browser proceeds with teardown.
            pw.addEventListener("pagehide", () => {
                try { flushSync(() => setPipWindow(null)); } catch (e) { setPipWindow(null); }
            });
            setPipWindow(pw);
        } catch (e) {
            console.error("[voice] document PiP failed", e);
            notification.add(_t("Could not open picture-in-picture: %s", e?.message || e), { type: "danger" });
        }
    };

    // ---- hotkeys -------------------------------------------------------------
    // The actions this window owns. Handlers are re-assigned on every render
    // and reached through a ref, so the once-registered wrappers always run
    // against current session state (same pattern as the tray handlers).
    // Window placement, the pop-out handoff and — in the desktop shell — the
    // transcript window belong to the shell; leaving them unregistered here
    // is what routes them there.
    const hotkeyHandlers = useRef({});
    hotkeyHandlers.current = {
        // Both call keys are toggles: idle → start (their two flavours),
        // live/connecting → end. See the catalog note in lib/hotkeys.js.
        "call.startOrResume": () => {
            if (isLive || isConnecting) endSession();
            else startCallIfIdle();
        },
        "call.startNew": () => {
            if (isLive || isConnecting) endSession();
            else startSession();
        },
        // Only inside a call: unmuting is what asks for the microphone, and
        // a permission prompt out of nowhere is a startling way to learn you
        // fat-fingered a shortcut.
        "call.toggleMute": () => {
            if (isLive) voice.setMuted(!voice.state.muted);
        },
        "call.screenShare": () => { toggleScreenShare(); },
        "app.immersive": () => {
            // Only the Voice tab has an avatar to go full-screen with, so
            // bring it forward rather than full-screening the settings page.
            if (!uiState.immersive) uiState.requestedTab = "voice";
            toggleImmersive();
        },
        "app.transcriptWindow": () => openTranscriptWindow(),
    };
    useEffect(() => {
        const ids = ["call.startOrResume", "call.startNew",
                     "call.toggleMute", "call.screenShare", "app.immersive"];
        if (!window.rexclawDesktop) ids.push("app.transcriptWindow");
        return registerHotkeyHandlers(Object.fromEntries(
            ids.map((id) => [id, () => hotkeyHandlers.current[id]?.()]),
        ));
    }, []);

    // Desktop VR handoff lands here with #vr in the URL: try to enter the
    // immersive session without another click. Chrome enforces user
    // activation for requestSession (the no-gesture switch no longer covers
    // WebXR), so when the silent attempt is rejected we fall back to a
    // single-click overlay rather than an error toast. Waits for the VRM
    // first — session-start placement runs once, on the first XR frame, and
    // needs a body to stand the viewer in front of.
    useEffect(() => {
        if (!xrSupported || !/vr/.test(window.location.hash)) return;
        // Drop the hash so a manual reload of the window behaves normally.
        window.history.replaceState(null, "", window.location.pathname);
        let tries = 0;
        const timer = setInterval(() => {
            if (avatarRenderer.vrm || ++tries > 50) {   // ≤15 s wait
                clearInterval(timer);
                startCallIfIdleRef.current();   // talking works either way
                avatarRenderer.enterXR(XR_MODE).catch(() => setVrPrompt(true));
            }
        }, 300);
        return () => clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [xrSupported]);

    // ---- group calls (multi-agent) -----------------------------------------

    const callPeers = sv.peers || [];

    /** Agents that can still be added: everyone except the primary agent
     *  and the peers already in the call. */
    const availableCallAgents = useMemo(() => {
        const taken = new Set([Number(sv.agentId) || Number(selectedAgentId)]);
        for (const p of callPeers) taken.add(Number(p.agentId));
        return agents.filter((a) => !taken.has(Number(a.id)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agents, selectedAgentId, sv.agentId, sv.peers]);

    const addAgentToCall = async () => {
        const id = Number(addAgentId);
        if (!id) return;
        const agent = findAgent(id);
        const ok = await voice.addAgentToCall(id, agent?.name || "");
        if (ok) setAddAgentId("");
    };

    // Group calls need the wide shot: enter full-body view when a second
    // character joins — whether added from the UI or invited by an agent via
    // the add_agent_to_call tool. Fires on count changes only, so manually
    // leaving full-body afterwards isn't fought.
    useEffect(() => {
        if (callPeers.length > 0 && !fullBody) {
            setFullBody(true);
            avatarRenderer.setFullBodyMode?.(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [callPeers.length]);

    const removeCallPeer = async (connId) => {
        await voice.removeAgentFromCall(connId);
    };

    const sendTextMessage = () => {
        const text = draftText.trim();
        const images = pendingImages;
        const docs = pendingDocs;
        if (!text && !images.length && !docs.length) return;
        if (images.length || docs.length) {
            // Hidden note first (no response prompt), THEN the visible turn —
            // the model reads both and reacts once. With no typed text the
            // service default decides (react now solo; inform-next-turn in
            // group calls, where an unprompted reaction would steal the floor).
            voice.sendContextEvent(attachmentNote(images, docs), {
                ...(text ? { promptResponse: false } : {}),
                minIntervalMs: 0,
            });
            setPendingImages([]);
            setPendingDocs([]);
        }
        if (text && voice.sendText(text)) setDraftText("");
    };

    const onTextKeydown = (ev) => {
        // isComposing: Enter that confirms an IME conversion (Japanese on
        // macOS arrives as a real "Enter") must not send the half-typed line.
        if (ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing) {
            ev.preventDefault();
            sendTextMessage();
        }
    };
    onTextKeydownRef.current = onTextKeydown;

    const dismissError = () => {
        voice.state.errorMessage = null;
        if (voice.state.status === "error") voice.state.status = "idle";
    };

    // ---- derived view data --------------------------------------------------

    const currentAgent = findAgent(selectedAgentId);
    const currentOutfits = currentAgent?.avatar?.outfits || [];

    resyncOutfitRef.current = async () => {
        const avatar = currentAgent?.avatar;
        if (!avatar?.vrm_url) return;
        // The mascot page wrote its pick to the server — re-read it.
        const outfit = await refreshStoredOutfit(currentAgent);   // null = main → base VRM
        const wantId = outfit ? Number(outfit.id) : 0;
        if (wantId === Number(voice.state.selectedOutfitId || 0)) return;
        voice.state.selectedOutfitId = wantId;
        avatarRenderer.setOutfit(outfit?.vrm_url || avatar.vrm_url, avatar.vrma_idle_url || null)
            .catch((e) => console.error("[voice] outfit re-sync failed", e));
    };
    // A rigged 2D look's own motions are only there while it is worn.
    const customGestures = (currentAgent?.avatar?.custom_gestures || []).filter((g) => g.vrma_url
        && playsInOutfit(g, sv.selectedOutfitId));
    // Built-ins filtered by the avatar's whitelist — the same rule the
    // server applies to the companion's play_gesture enum: unrestricted =
    // all, restricted = only `base_gestures` (possibly none).
    const avatarForGestures = currentAgent?.avatar;
    const allowedBase = avatarForGestures?.restrict_base_gestures
        ? new Set(avatarForGestures.base_gestures || []) : null;
    const builtinGestures = allowedBase ? GESTURES.filter((g) => allowedBase.has(g.id)) : GESTURES;
    // Unified gesture list for the VR panel's Gestures tab: the built-in pack
    // plus the current agent's custom VRMA gestures. Shape: {id,label,url,loop}
    // — combo customs additionally carry their full payload record in `combo`
    // so vr_manager can route them to the two-character player.
    useEffect(() => {
        vrGesturesRef.current = () => {
            const builtin = builtinGestures.map((g) => ({ id: g.id, label: g.label, url: g.url, loop: !!g.loop }));
            const custom = customGestures.map((g) => ({
                id: "c" + g.id, label: g.name, url: g.vrma_url, loop: !!g.loop,
                combo: g.type === "combo" ? g : null,
            }));
            return [...builtin, ...custom];
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentAgent, sv.selectedOutfitId]);

    // Background picker (shared with the mascot settings window —
    // lib/background_picker): the avatar's backgrounds plus the newest
    // still and animated Imagine ones as separate entries.
    const backgroundPickerEntries = pickerEntries(currentAgent, sv);
    const currentBackgroundKey = pickerCurrentKey(currentAgent, sv, backgroundPickerEntries);

    const applyBackground = (key) => {
        if (!key) return;
        const entry = backgroundPickerEntries.find((e) => e.key === key);
        if (!entry) return;
        avatarRenderer.setBackground?.(entry.bg);
        voice.state.activeBackground = entry.bg;
        voice.state.backgroundPickedByUser = true;
    };
    const onBackgroundChange = (ev) => applyBackground(ev?.target?.value);

    // Voice-mode attachments: picked files upload eagerly and queue as
    // chips on the message box; SEND delivers one hidden context note for
    // the whole batch alongside the typed text, so the model reacts once —
    // to message + attachments together — instead of after every upload.
    // Images downscale to a data URI and land in the Imagine library
    // (create_video/create_image can USE them); any other file type (PDF,
    // CSV, …) streams to xAI /v1/files and the note carries its
    // xai_file_id so the model can hand it to delegate_task for analysis.
    // The voice model itself can't see or read either kind.
    const imageInputRef = useRef(null);
    const transcriptPanelRef = useRef(null);
    const [pendingImages, setPendingImages] = useState([]);
    const [pendingDocs, setPendingDocs] = useState([]);
    const [uploadingImages, setUploadingImages] = useState(false);
    const addFiles = async (picked) => {
        const files = (picked || []).slice(0, 6);
        if (!files.length || !sv.sessionId) return;
        setUploadingImages(true);
        try {
            for (const file of files) {
                if ((file.type || "").startsWith("image/")) {
                    const dataUrl = await downscaleImageFile(file);
                    const result = await rpc(`/api/voice/session/${sv.sessionId}/upload_image`, {
                        image_data_url: dataUrl,
                        name: file.name,
                    });
                    setPendingImages((prev) => [...prev, result]);
                } else {
                    if (file.size > 48 * 1024 * 1024) {
                        throw new Error(_t('"%s" is too large (max 48 MB).', file.name));
                    }
                    const fd = new FormData();
                    fd.append("file", file, file.name);
                    const resp = await fetch(`/api/voice/session/${sv.sessionId}/upload_file`, {
                        method: "POST",
                        body: fd,
                        credentials: "same-origin",
                    });
                    if (!resp.ok) {
                        const errBody = await resp.json().catch(() => ({}));
                        throw new Error(errBody.error || `Upload failed (${resp.status})`);
                    }
                    const meta = await resp.json();
                    setPendingDocs((prev) => [...prev, {
                        xai_file_id: meta.file_id,
                        name: meta.filename || file.name,
                        // Library ref — every upload is ingested server-side
                        // now; this is the durable ref the note advertises
                        // (delegate_task any file, edit/extend for videos).
                        imagine_image_id: meta.imagine_image_id || null,
                        mimetype: meta.mimetype || file.type || "",
                    }]);
                }
            }
        } catch (e) {
            notification.add(_t("Upload failed: %s", e?.data?.message || e?.message || e), { type: "danger" });
        } finally {
            setUploadingImages(false);
        }
    };
    const onFilesChosen = (ev) => {
        const files = [...(ev.target.files || [])];
        ev.target.value = "";
        addFiles(files);
    };
    // Drag & drop anywhere on the transcript panel queues files exactly like
    // the paperclip. Enabled only while the panel is actually mounted (the
    // hook captures the element per enable).
    useFileDrop(transcriptPanelRef, addFiles,
                active && isLive && showTranscript && !ui.immersive);
    const removePendingImage = (id) => {
        // Chip removal only unqueues it from THIS message — an image upload
        // already lives in the Imagine library, which is harmless.
        setPendingImages((prev) => prev.filter((p) => p.imagine_image_id !== id));
    };
    const removePendingDoc = (fileId) => {
        setPendingDocs((prev) => prev.filter((p) => p.xai_file_id !== fileId));
    };
    const applyOutfit = (rawId) => {
        const id = Number(rawId);
        const avatar = currentAgent?.avatar;
        const outfit = (avatar?.outfits || []).find((o) => Number(o.id) === id);
        if (!outfit) return;
        voice.state.selectedOutfitId = id;
        // Persist server-side so reloads, restarts, companion switches and
        // the mascot pop-out all hydrate with this outfit.
        storeOutfitPref(currentAgent, id);
        // Mid-call: a silent note so the companion knows what they now wear.
        voice.noteOutfitChange?.(outfit.name, { id });
        avatarRenderer.setOutfit(outfit.vrm_url, avatar?.vrma_idle_url || null).catch((e) => {
            console.error("[voice] outfit load failed", e);
        });
    };
    const onOutfitChange = (ev) => applyOutfit(ev.target.value);

    // ---- controls window sync -----------------------------------------------
    // The controls window (/#view-controls, opened from Settings → General)
    // drives this view from another window — a second monitor, say, while
    // the scene itself is streamed with nothing over it. Same arrangement
    // as the mascot and its settings window (services/controls_link.js),
    // with this view as the owner: state is published on every change and
    // in answer to the window's periodic "request" pings, which double as
    // its liveness probe; edits come back as commands and go through the
    // same functions as the buttons here. Ref indirection: subscribed once,
    // must see current state.
    const controlsChannel = useRef(null);
    const controlsSync = useRef({});
    // Popped out as the desktop mascot, this window is hidden and the call
    // lives over there, with a settings window of its own: nothing is
    // published or obeyed, so the controls window shows this view as away.
    const controlsAway = useRef(false);
    // One Voice view answers the controls window: with the app open in two
    // tabs, each would run every command (a Start would start two calls)
    // and publish its state over the other's. The first one open holds the
    // lock and the next takes over when it closes. Without Web Locks (the
    // page over plain http on another device) every view answers.
    const controlsOwner = useRef(!navigator.locks);
    const callBusy = isLive || isConnecting;
    controlsSync.current = {
        publish: () => {
            if (controlsAway.current || !controlsOwner.current) return;
            controlsChannel.current?.postMessage({
                type: "state",
                // The call, outfits, backgrounds, gestures, toys, songs and
                // music: what the mascot publishes to its settings window too.
                ...avatarControlsState({ agents, selectedAgentId, currentAgent, toyBox }),
                hasResumable: !!lastResumableSession,
                // Share panel snapshot (components/SharePanel.jsx shape).
                share: localShareState(scap, awareState, shareError),
                // Group call: who the call is with, and who joined it.
                callAgentId: Number(sv.agentId) || null,
                peers: callPeers.map((p) => ({
                    connId: p.connId, agentId: Number(p.agentId), agentName: p.agentName || "",
                })),
                // The built-in gestures this avatar is limited to (null = all).
                baseGestures: allowedBase ? [...allowedBase] : null,
                // What's showing over the scene.
                fullBody,
                immersive: !!ui.immersive,
                showControls,
                showTranscript,
                floatCompose,
                showStatusRow,
                // Walk mode (3D scene backgrounds only).
                canWalk: canMoveMode,
                walkMode: moveMode,
                moveKind,
                faceViewer,
                // "Set as default" needs a curated scene (see setAsDefaultPlacement).
                canSetDefaultPlacement: !!sv.activeBackground?.id,
            });
        },
        command: (msg) => {
            switch (msg.type) {
                case "request": controlsSync.current.publish(); return;
                case "agent": {
                    const id = Number(msg.id);
                    if (!callBusy && agents.some((a) => Number(a.id) === id)) {
                        setSelectedAgentId(id);
                        voice.preferredAgentId = id;
                    }
                    return;
                }
                // No affection offer on a start from over there: its dialog
                // would open here, over the scene, where nobody is looking.
                case "call":
                    if (msg.action === "end") { if (callBusy) endSession(); }
                    else if (callBusy) return;
                    else if (msg.action === "resume" && lastResumableSession) {
                        resumeSession(lastResumableSession, { offer: false });
                    }
                    else startSession({ offer: false });
                    return;
                case "peer":
                    if (!isLive) return;
                    if (msg.action === "add") {
                        const agent = findAgent(msg.id);
                        if (agent) voice.addAgentToCall(Number(agent.id), agent.name || "");
                    }
                    else if (msg.action === "remove") removeCallPeer(msg.connId);
                    return;
                case "outfit": applyOutfit(msg.id); return;
                case "background": applyBackground(msg.key); return;
                // (Here rather than the shared path: this view's own panel
                // highlights the emotion too.)
                case "emotion": triggerEmotion(msg.id); return;
                // The Toys tab: a pick is tossed over, as a click on a tray tile.
                case "toy": if (ensureToyStage()) toyBox.toss(String(msg.id || "")); return;
                case "moveKind":
                    if (moveMode && ["walk", "camera", "auto", "avatar"].includes(msg.kind)) setMoveKindOn(msg.kind);
                    return;
                case "placement":
                    if (msg.action === "reset") resetToDefaultPlacement();
                    else if (msg.action === "setDefault") setAsDefaultPlacement();
                    return;
                case "set": {
                    const want = !!msg.value;
                    if (msg.key === "fullBody" && want !== fullBody) toggleFullBody();
                    else if (msg.key === "immersive" && want !== uiState.immersive) {
                        // Only the Voice tab has a scene to go full-screen
                        // with (as the hotkey does).
                        if (want) uiState.requestedTab = "voice";
                        toggleImmersive();
                    }
                    else if (msg.key === "showControls") setShowControls(want);
                    else if (msg.key === "showTranscript") {
                        setShowTranscript(want);
                        if (want) setFloatCompose(false);
                    }
                    else if (msg.key === "floatCompose") setFloatCompose(want);
                    else if (msg.key === "showStatusRow") setShowStatusRow(want);
                    else if (msg.key === "walkMode") { if (canMoveMode || !want) setMoveModeOn(want); }
                    else if (msg.key === "faceViewer") setFaceViewer(want);
                    return;
                }
                // Mute, sharing, gestures, motion, songs, music and the toy
                // box switches: the same on either surface.
                default:
                    runAvatarControl(msg, {
                        currentAgent, selectedAgentId, toyBox, shareActions, toggleScreenShare,
                        publish: () => controlsSync.current.publish(),
                    });
            }
        },
    };
    useEffect(() => {
        const ch = new BroadcastChannel(VIEW_CONTROLS_CHANNEL);
        controlsChannel.current = ch;
        ch.onmessage = async (ev) => {
            if (!ev.data || !controlsOwner.current) return;
            // Asked of the shell per message: the mascot can be up without
            // this page having popped it out ("Open in mascot mode").
            let away = false;
            try {
                away = !!(await window.rexclawDesktop?.mascotOpen?.());
            } catch (e) { /* a shell without the answer: this view is all there is */ }
            controlsAway.current = away;
            if (!away) controlsSync.current.command(ev.data);
        };
        // Held until this view unmounts (controlsOwner above).
        const abort = new AbortController();
        let release = null;
        navigator.locks?.request("rexclaw-view-controls-owner", { signal: abort.signal }, () => {
            controlsOwner.current = true;
            controlsSync.current.publish();
            return new Promise((resolve) => { release = resolve; });
        }).catch(() => { /* aborted while waiting: unmounted */ });
        return () => {
            controlsChannel.current = null;
            ch.close();
            if (navigator.locks) {
                abort.abort();
                release?.();
                controlsOwner.current = false;
            }
        };
    }, []);
    // Push every change. The share/awareness proxies and the peer list keep
    // their identity across mutations, so compare a snapshot of them rather
    // than the objects.
    const shareKey = JSON.stringify(localShareState(scap, awareState, shareError));
    const peersKey = callPeers.map((p) => p.connId).join(",");
    useEffect(() => { controlsSync.current.publish(); },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [agents, selectedAgentId, sv.status, sv.muted, sv.agentId, peersKey, lastResumableSession?.id,
         sv.selectedOutfitId, sv.activeBackground, shareKey,
         fullBody, ui.immersive, showControls, showTranscript, floatCompose, showStatusRow,
         canMoveMode, moveMode, moveKind, faceViewer, toys.count, toys.idle, toys.sounds,
         stg.status, stg.song?.id, stg.mode, stg.error,
         bgm.status, bgm.track?.url, bgm.playlist?.name, bgm.by, bgm.volume, bgm.error]);

    const tokenBudgetLabel = sv.tokenLimit > 0
        ? `${(sv.tokenUsage || 0).toLocaleString()} / ${sv.tokenLimit.toLocaleString()}`
            + (sv.summarizing ? ` · ${_t("summarising…")}` : "")
        : null;

    // Affection readout for the meta row, e.g. "Lv 4 · 340/1000". Null when
    // the companion has the affection meter disabled (server sends
    // affection: null), which hides the pill entirely.
    const affectionLabel = sv.affection
        ? `Lv ${sv.affection.level} · ${sv.affection.score}/${sv.affection.max_score}`
        : null;

    // Heart burst for a live adjust_affection pulse. Positions, sizes and
    // timing are randomized once per pulse (memo keyed on the pulse object,
    // fresh per adjust_affection) so the particles don't jump between
    // re-renders mid-animation. Positive pulses rain hearts — solid ♥ with
    // the odd outline ♡ — while drops get a handful of subdued sparkles.
    const affectionParticles = useMemo(() => {
        const pulse = sv.affectionPulse;
        if (!pulse) return [];
        const positive = pulse.delta > 0;
        return Array.from({ length: positive ? 18 : 6 }, (_, i) => ({
            id: i,
            cls: positive ? "is-heart" : "is-sparkle",
            glyph: positive ? (i % 4 === 3 ? "♡" : "♥") : "✦",
            style: {
                left: `${(12 + Math.random() * 76).toFixed(1)}%`,
                top: `${(32 + Math.random() * 40).toFixed(1)}%`,
                fontSize: `${(0.9 + Math.random() * 1.6).toFixed(2)}rem`,
                "--drift": `${(Math.random() * 5 - 2.5).toFixed(2)}rem`,
                animationDelay: `${(Math.random() * 1.1).toFixed(2)}s`,
                animationDuration: `${(1.8 + Math.random()).toFixed(2)}s`,
            },
        }));
    }, [sv.affectionPulse]);

    const statusLabel = (() => {
        if (sv.compacting) return _t("Compacting context…");
        switch (sv.status) {
            case "idle": return _t("Ready");
            case "connecting": return _t("Connecting…");
            case "live": return sv.muted ? _t("Muted (live)") : _t("Live");
            case "ending": return _t("Ending…");
            case "ended": return _t("Ended");
            case "error": return sv.errorMessage || _t("Error");
            default: return sv.status;
        }
    })();

    // ---- immersive mode ------------------------------------------------------
    // Hide ALL chrome (app header + canvas controls) for a pure full-screen
    // avatar, paired with the browser Fullscreen API so the browser chrome
    // goes too and native Esc exits. H toggles; Esc exits. The toggle itself
    // lives in lib/ui_state so the app header can drive it too.

    // H toggles; Esc exits when not in native fullscreen (when it IS, the
    // browser swallows Esc to exit fullscreen — the fullscreenchange handler
    // below catches that). Ignored while typing in the chat box.
    useEffect(() => {
        if (!active) return;
        const onKey = (ev) => {
            const t = ev.target;
            if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
            if (ev.key === "h" || ev.key === "H") {
                ev.preventDefault();
                toggleImmersive();
            } else if (ev.key === "Escape" && uiState.immersive && !document.fullscreenElement) {
                exitImmersive();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [active]);

    // Native fullscreen exit (Esc / F11 / OS) → drop immersive so the UI returns.
    useEffect(() => {
        const onFs = () => { if (!document.fullscreenElement && uiState.immersive) uiState.immersive = false; };
        document.addEventListener("fullscreenchange", onFs);
        return () => document.removeEventListener("fullscreenchange", onFs);
    }, []);

    // Leaving the Voice tab while immersive would full-screen another view —
    // exit cleanly.
    useEffect(() => {
        if (!active && uiState.immersive) exitImmersive();
    }, [active]);

    // ---- render --------------------------------------------------------------

    return (
        <div ref={rootRef}
             className={"o_voice_full_view" + (ui.immersive ? " o_voice_full_view--immersive" : "")}>
            {vrPrompt && (
                <div style={{ position: "fixed", inset: 0, zIndex: 2000,
                              background: "rgba(15, 23, 42, 0.75)", display: "flex",
                              alignItems: "center", justifyContent: "center" }}>
                    <button className="btn btn-primary btn-lg"
                            onClick={() => { setVrPrompt(false); enterVR(); }}>
                        <i className="fa fa-cube" /> {_t("Enter VR")}
                    </button>
                </div>
            )}
            {!ui.immersive && showHistory && (
                <div className="o_voice_full_history">
                    <div className="o_voice_full_history_header"><strong>{_t("History")}</strong></div>
                    {!history.length && <p className="text-muted small p-3">{_t("No previous sessions yet.")}</p>}
                    {history.map((sess) => (
                        <div key={sess.id} className="o_voice_history_item">
                            <div className="o_voice_history_meta">
                                <strong>{sess.name}</strong>
                                <span className="o_voice_history_state">{sess.state}</span>
                            </div>
                            <div className="o_voice_history_sub">
                                <span>{sess.agent_name}</span> · <span>{sess.message_count}</span> {_t("messages")}
                            </div>
                            {sess.summary && (
                                <div className="o_voice_history_summary" title={sess.summary}>{sess.summary}</div>
                            )}
                            <button className="btn btn-sm btn-link p-0" onClick={() => resumeSession(sess)}>
                                {_t("Resume")}
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <div className="o_voice_full_avatar" ref={avatarAreaRef}>
                <AvatarCanvas size="full" />
                {!ui.immersive && toys.open && toys.stage && <ToyTray box={toyBox} variant="full" />}
                <KaraokeOverlay sidePanel={!ui.immersive && (showStage || showSettings)} />
                {/* With the call controls up, the captions ride above them
                    in their overlay (below); without, in one of their own. */}
                {/* On their own only when nothing else is at the bottom: with the
                    call controls or the floating message box up, they stack above
                    those in the shared overlay below. */}
                {showCaptions && (ui.immersive || (!showControls && !(floatCompose && isLive))) && (
                    <div className="o_voice_full_overlay">
                        <LiveCaptions lines={captionPrefs.lines} size={captionPrefs.size} />
                    </div>
                )}
                {mangaJob && createPortal(<MangaStudio job={mangaJob} onClose={closeManga} />, document.body)}
                {/* Affection pulse: rose shine around the avatar + floating
                    signed delta + heart burst. Keyed on the pulse timestamp
                    so a new adjust_affection remounts the nodes and restarts
                    the CSS keyframes even while the previous effect is still
                    on screen (a plain conditional would patch the existing
                    nodes and never replay). */}
                {sv.affectionPulse && (
                    <div key={sv.affectionPulse.at} className="o_voice_affection_effect">
                        <div className={"o_voice_affection_glow" + (sv.affectionPulse.delta > 0 ? "" : " is-negative")} />
                        <div className={"o_voice_affection_delta" + (sv.affectionPulse.delta > 0 ? "" : " is-negative")}>
                            {(sv.affectionPulse.delta > 0 ? "+" : "") + sv.affectionPulse.delta}
                        </div>
                        {affectionParticles.map((p) => (
                            <span key={p.id} className={"o_voice_affection_particle " + p.cls} style={p.style}>
                                {p.glyph}
                            </span>
                        ))}
                    </div>
                )}
                {!ui.immersive && <div className="o_voice_full_topbar">
                    <div className="o_voice_full_topbar_row">
                        <button className="btn btn-light" onClick={() => setShowHistory(!showHistory)}
                                title={showHistory ? _t("Hide history") : _t("Show history")}>
                            <i className="fa fa-history" />
                        </button>
                        <ShareButton />
                        {xrSupported ? (
                            <button className="btn btn-light" onClick={enterVR}
                                    title={mrSupported
                                        ? _t("Enter MR/VR — passthrough mixed reality (toggle Virtual/Passthrough on the in-headset panel)")
                                        : _t("Enter VR — stand with your companion in a headset (passthrough MR unavailable on this browser)")}>
                                <i className="fa fa-cube" />
                            </button>
                        ) : (desktopVR && (
                            // Electron shell: WebXR is compiled out of Electron, so
                            // hand off to a real Chromium browser in --app mode
                            // (same server, same session) where it works.
                            <button className="btn btn-light"
                                    onClick={() => window.rexclawDesktop.openVR()}
                                    title={_t("Enter VR — opens this companion in a VR-capable browser window")}>
                                <i className="fa fa-cube" />
                            </button>
                        ))}
                        {desktopMascot && (
                            <button className="btn btn-light" onClick={popOutMascot}
                                    title={_t("Pop out — float the avatar in a small always-on-top window")}>
                                <i className="fa fa-external-link" />
                            </button>
                        )}
                        {pipSupported && (
                            <button className={"btn btn-light" + (pipWindow ? " active" : "")} onClick={openPip}
                                    title={_t("Pop out — float the avatar in a small always-on-top window")}>
                                <i className="fa fa-external-link" />
                            </button>
                        )}
                        <button className={"btn btn-light" + (fullBody ? " active" : "")}
                                onClick={toggleFullBody}
                                title={fullBody ? _t("Switch to face view") : _t("Switch to full body (drag to rotate, scroll to zoom, Shift + drag to move; in a group call, Shift + drag a companion to move just them, right-drag to turn, scroll while holding to resize)")}>
                            <i className={fullBody ? "fa fa-user" : "fa fa-male"} />
                        </button>
                        {canMoveMode && (
                            <button className={"btn btn-light" + (moveMode ? " active" : "")}
                                    onClick={() => setMoveModeOn(!moveMode)}
                                    title={moveMode ? _t("Disable walk mode") : _t("Enable walk mode (WASD / arrow keys — number keys pick which character to move in a group call)")}>
                                <i className="fa fa-gamepad" />
                            </button>
                        )}
                        {canMoveMode && moveMode && (
                            <button className="btn btn-light o_voice_walk_panel_toggle"
                                    onClick={() => setShowWalkPanel((v) => !v)}
                                    title={showWalkPanel ? _t("Hide walk mode settings") : _t("Walk mode settings (mode, reset, position)")}>
                                <i className={showWalkPanel ? "fa fa-caret-up" : "fa fa-caret-down"} />
                            </button>
                        )}
                        <button className={"btn btn-light" + (showSettings ? " active" : "")}
                                onClick={() => { setShowSettings(!showSettings); setShowStage(false); }}
                                title={showSettings ? _t("Hide manual triggers") : _t("Show manual emotion/gesture triggers")}>
                            <i className="fa fa-sliders" />
                        </button>
                        <button className={"btn btn-light" + (showStage ? " active" : "")}
                                onClick={() => { setShowStage(!showStage); setShowSettings(false); }}
                                title={showStage ? _t("Hide the stage") : _t("Stage: your companion sings and dances to a song, karaoke style")}>
                            <i className="fa fa-music" />
                        </button>
                        <button className={"btn btn-light" + (toys.open ? " active" : "")}
                                onClick={() => toyBox.toggle()}
                                title={toys.open ? _t("Close the toy box") : _t("Toy box: treats, toys and gadgets to play with")}>
                            <i className="fa fa-gift" />
                        </button>
                        {/* A song on the stage (perform_song, or the Stage panel): stop it
                            from here without opening the panel. */}
                        {(stg.status === "playing" || stg.status === "paused") && (
                            <button className="btn btn-danger" onClick={() => stage.stop({ byUser: true })}
                                    title={_t("Stop the song")}>
                                <i className="fa fa-stop" />
                            </button>
                        )}
                        <button className={"btn btn-light" + (!showControls ? " active" : "")}
                                onClick={() => setShowControls(!showControls)}
                                title={showControls ? _t("Hide agent selector + call controls") : _t("Show agent selector + call controls")}>
                            <i className={showControls ? "fa fa-eye" : "fa fa-eye-slash"} />
                        </button>
                        <button className={"btn btn-light" + (!showTranscript ? " active" : "")}
                                onClick={() => {
                                    setShowTranscript(!showTranscript);
                                    if (!showTranscript) setFloatCompose(false);
                                }}
                                title={showTranscript ? _t("Hide transcript (full-width avatar)") : _t("Show transcript")}>
                            <i className={showTranscript ? "fa fa-comment" : "fa fa-comment-o"} />
                        </button>
                        <button className={"btn btn-light" + (floatCompose ? " active" : "")}
                                onClick={() => setFloatCompose(!floatCompose)}
                                title={floatCompose ? _t("Back to the transcript sidebar")
                                    : _t("Type over the scene: one message box, full-width scene")}>
                            <i className="fa fa-keyboard-o" />
                        </button>
                    </div>
                    <div className="o_voice_full_topbar_row o_voice_full_topbar_row--meta"
                         style={showStatusRow ? undefined : { display: "none" }}>
                        <span className={
                            "o_voice_full_status"
                            + (isLive ? " is-live" : "")
                            + (isConnecting ? " is-connecting" : "")
                        }>
                            {statusLabel}
                        </span>
                        {tokenBudgetLabel && (
                            <span className="o_voice_token_budget"
                                  title={sv.summarizing
                                      ? _t("Over the threshold — the summary is being written in the background; the counter resets once it is applied at the next quiet moment.")
                                      : _t("Tokens used since the last summary rollup, over the configured auto-compact threshold.")}>
                                {tokenBudgetLabel}
                            </span>
                        )}
                        {affectionLabel && (
                            <span className="o_voice_affection_readout"
                                  title={_t("Affection — level %s of %s. The companion adjusts this as your relationship evolves.",
                                            sv.affection.level, sv.affection.max_level)}>
                                <i className="fa fa-heart" />
                                {affectionLabel}
                            </span>
                        )}
                    </div>
                </div>}

                {!ui.immersive && showStage && (
                    <StagePanel agent={findAgent(selectedAgentId)} />
                )}

                {!ui.immersive && showSettings && (
                    <div className="o_voice_full_settings">
                        <NeuralMotionSection agentId={selectedAgentId} />
                        <OnscreenAvatarSection />
                        <div className="o_voice_full_settings_section">
                            <strong>{_t("Look")}</strong>
                            <div className="o_voice_full_settings_row">
                                <label htmlFor="rx_fv_lighting">{_t("Lighting")}</label>
                                <select id="rx_fv_lighting" value={renderPrefs.lighting}
                                        onChange={(ev) => updateRenderPrefs({ lighting: ev.target.value })}>
                                    {LIGHTING_PRESET_OPTIONS.map(([id, label]) => (
                                        <option key={id} value={id}>{_t(label)}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <label htmlFor="rx_fv_effects">{_t("Effects")}</label>
                                <select id="rx_fv_effects" value={renderPrefs.effects}
                                        onChange={(ev) => updateRenderPrefs({ effects: ev.target.value })}>
                                    {EFFECTS_PRESET_OPTIONS.map(([id, label]) => (
                                        <option key={id} value={id}>{_t(label)}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <label htmlFor="rx_fv_art">{_t("Art style")}</label>
                                <select id="rx_fv_art" value={renderPrefs.art}
                                        title={_t("Repaint the whole scene live in a medium: oil on canvas, watercolour, manga ink and screentone, a three-colour risograph print or pixel art. Your companion keeps moving, talking and blinking inside the painting.")}
                                        onChange={(ev) => updateRenderPrefs({ art: ev.target.value })}>
                                    {ART_STYLE_OPTIONS.map(([id, label]) => (
                                        <option key={id} value={id}>{_t(label)}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <label htmlFor="rx_fv_ambience">{_t("Ambience")}</label>
                                <select id="rx_fv_ambience" value={renderPrefs.ambience}
                                        title={_t("Weather and atmosphere around your companion: rain, snow, drifting cherry petals, fireflies, rising embers or manga focus lines. They show on the desktop mascot too.")}
                                        onChange={(ev) => updateRenderPrefs({ ambience: ev.target.value })}>
                                    {AMBIENCE_OPTIONS.map(([id, label]) => (
                                        <option key={id} value={id}>{_t(label)}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <input id="rx_fv_moodamb" type="checkbox" checked={!!renderPrefs.moodAmbience}
                                       onChange={(ev) => updateRenderPrefs({ moodAmbience: ev.target.checked })} />
                                <label htmlFor="rx_fv_moodamb"
                                       title={_t("Their mood picks the ambience: petals when happy, rain when sad, embers when angry, fireflies when relaxed, focus lines when surprised, then back to your choice.")}>
                                    {_t("Mood-reactive ambience")}
                                </label>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <input id="rx_fv_moods" type="checkbox" checked={!!renderPrefs.moodMarks}
                                       onChange={(ev) => updateRenderPrefs({ moodMarks: ev.target.checked })} />
                                <label htmlFor="rx_fv_moods"
                                       title={_t("Manga-style marks pop up by their head when their mood changes: a ♪ when happy, an anger mark when angry, an exclamation mark when surprised, a rain cloud when sad, a sigh puff when relaxed.")}>
                                    {_t("Mood marks")}
                                </label>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <label htmlFor="rx_fv_lipsync">{_t("Lip sync")}</label>
                                <select id="rx_fv_lipsync" value={renderPrefs.lipsync}
                                        title={_t("Which sounds their mouth shapes. Voice matching compares the voice with recorded vowels and picks the right one far more often; Classic goes by the loudest pitches. Voice matching needs this app opened on this computer or over https, and falls back to Classic otherwise.")}
                                        onChange={(ev) => updateRenderPrefs({ lipsync: ev.target.value })}>
                                    {LIPSYNC_OPTIONS.map(([id, label]) => (
                                        <option key={id} value={id}>{_t(label)}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <input id="rx_fv_touch" type="checkbox" checked={!!renderPrefs.touch}
                                       onChange={(ev) => updateRenderPrefs({ touch: ev.target.checked })} />
                                <label htmlFor="rx_fv_touch"
                                       title={_t("Hair, skirts and other swinging parts move out of the cursor's way, ruffle with quick mouse sweeps, and bounce when clicked.")}>
                                    {_t("Touch physics")}
                                </label>
                            </div>
                            <div className="o_voice_full_settings_row">
                                <input id="rx_fv_captions" type="checkbox" checked={showCaptions}
                                       onChange={(ev) => updateCaptionPrefs({ fullscreen: ev.target.checked })} />
                                <label htmlFor="rx_fv_captions"
                                       title={_t("Their words along the bottom as they speak, live-subtitle style.")}>
                                    {_t("Stream captions")}
                                </label>
                            </div>
                            {showCaptions && (<>
                                <div className="o_voice_full_settings_row">
                                    <label htmlFor="rx_fv_caption_lines">{_t("Caption lines")}</label>
                                    <select id="rx_fv_caption_lines" value={captionPrefs.lines}
                                            onChange={(ev) => updateCaptionPrefs({ lines: +ev.target.value })}>
                                        {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                                    </select>
                                </div>
                                <div className="o_voice_full_settings_row">
                                    <label htmlFor="rx_fv_caption_size">{_t("Caption size")}</label>
                                    <select id="rx_fv_caption_size" value={captionPrefs.size}
                                            onChange={(ev) => updateCaptionPrefs({ size: ev.target.value })}>
                                        {CAPTION_SIZES.map(([id, label]) => <option key={id} value={id}>{_t(label)}</option>)}
                                    </select>
                                </div>
                                <div className="o_voice_full_settings_row">
                                    <label htmlFor="rx_fv_caption_hold">{_t("Lines stay for")}</label>
                                    <select id="rx_fv_caption_hold" value={captionPrefs.hold}
                                            onChange={(ev) => updateCaptionPrefs({ hold: +ev.target.value })}>
                                        {CAPTION_HOLD_OPTIONS.map(([s, label]) => <option key={s} value={s}>{_t(label)}</option>)}
                                    </select>
                                </div>
                            </>)}
                            <div className="o_voice_full_settings_row">
                                <input id="rx_fv_status_row" type="checkbox" checked={showStatusRow}
                                       onChange={(ev) => setShowStatusRow(ev.target.checked)} />
                                <label htmlFor="rx_fv_status_row"
                                       title={_t("The line under the top buttons: call status, context used and the affection meter. Off keeps the top of the scene clear.")}>
                                    {_t("Show call status bar")}
                                </label>
                            </div>
                        </div>
                        <div className="o_voice_full_settings_section">
                            <strong>{_t("Emotions")}</strong>
                            <div className="o_voice_full_settings_grid">
                                {EMOTIONS.map((emo) => (
                                    <button key={emo.id}
                                            className={"btn btn-sm " + (currentEmotion === emo.id ? "btn-primary" : "btn-outline-light")}
                                            onClick={() => triggerEmotion(emo.id)}
                                            title={_t(emo.label)}>
                                        <i className={"fa " + emo.icon} />
                                        <span className="ms-1">{_t(emo.label)}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="o_voice_full_settings_section">
                            <strong>{_t("Gestures")}</strong>
                            <div className="o_voice_full_settings_grid">
                                {builtinGestures.map((g) => (
                                    <button key={g.id} className="btn btn-sm btn-outline-light"
                                            onClick={() => triggerGesture(g.url, !!g.loop)}
                                            title={_t(g.label) + (g.loop ? " " + _t("(loops)") : "")}>
                                        <i className={"fa " + g.icon} />
                                        <span className="ms-1">{_t(g.label)}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        {[["Custom Gestures", customGestures.filter((g) => !g.rig_outfits)],
                          ["2D gestures", customGestures.filter((g) => g.rig_outfits)]]
                            .filter(([, list]) => list.length > 0).map(([title, list]) => (
                            <div key={title} className="o_voice_full_settings_section">
                                <strong>{_t(title)}</strong>
                                <div className="o_voice_full_settings_grid">
                                    {list.map((g) => (
                                        <button key={g.id} className="btn btn-sm btn-outline-light"
                                                onClick={() => triggerCustomGesture(g)}
                                                title={(g.type === "combo" ? `${g.name} ${_t("(combo)")}` : g.name) + (g.loop ? " " + _t("(loops)") : "")}>
                                            <i className={g.type === "combo" ? "fa fa-users" : (g.loop ? "fa fa-repeat" : "fa fa-star-o")} />
                                            <span className="ms-1">{g.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}
                        {(libraryGestures || []).length > 0 && (
                            <div className="o_voice_full_settings_section">
                                <strong>{_t("Library animations")}</strong>
                                <div className="o_voice_full_settings_row">
                                    {/* value stays "" so the same entry can be picked again to replay it */}
                                    <select value=""
                                            title={_t("Play any animation from the shared asset library once, even if it is not one of this avatar's gestures")}
                                            onChange={(ev) => { if (ev.target.value) triggerGesture(ev.target.value); }}>
                                        <option value="">{_t("Library…")}</option>
                                        {libraryGestures.map((f) => (
                                            <option key={f.url} value={f.url}>
                                                {f.name}{f.source === "bundled" ? " " + _t("(bundled)") : ""}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {!ui.immersive && moveMode && showWalkPanel && (
                    <div className="o_voice_full_settings o_voice_walk_settings">
                        <div className="o_voice_full_settings_section">
                            <strong>{_t("Movement mode")}</strong>
                            <div className="o_voice_full_settings_grid">
                                {[
                                    ["walk", _t("Walk"), _t("Moves the companion. It stays facing however it stopped, so you can pose it")],
                                    ["camera", _t("Camera"), _t("Flies the camera itself; companions untouched")],
                                    ["auto", _t("Camera - auto follow"), _t("Walks the companion like Walk, while the camera directs itself: it follows them from the front in a wide shot that shows the room, and now and then moves in to waist-up or the face for a while when they finish a line. Drag or zoom to take the camera back until the next shot")],
                                    ["avatar", _t("Walk as me"), _t("First person as your own avatar (Settings → Your avatar): WASD walks you, drag to look around, look down to see your body. With no avatar set you walk as an unseen camera at eye height")],
                                ].map(([id, label, hint]) => (
                                    <button key={id}
                                            className={"btn btn-sm " + (moveKind === id ? "btn-primary" : "btn-outline-light")}
                                            onClick={() => setMoveKindOn(id)}
                                            title={hint}>
                                        {label}
                                    </button>
                                ))}
                            </div>
                            <div className="o_voice_full_settings_row">
                                <input id="rx_walk_face_me" type="checkbox" checked={faceViewer}
                                       onChange={(ev) => setFaceViewer(ev.target.checked)} />
                                <label htmlFor="rx_walk_face_me"
                                       title={_t("When you come within a few metres, companions turn their head and shoulders toward you, over whatever they're doing, talking included. Works with every movement mode and in VR")}>
                                    {_t("Face me when I'm close")}
                                </label>
                            </div>
                            <div className="o_voice_full_settings_grid">
                                <button className="btn btn-sm btn-outline-light" onClick={resetToDefaultPlacement}
                                        title={_t("Reset to this scene's default position (discards any hand-placed spot) and its default camera framing")}>
                                    <i className="fa fa-undo" /> <span className="ms-1">{_t("Reset to default")}</span>
                                </button>
                                <button className="btn btn-sm btn-outline-light" onClick={setAsDefaultPlacement}
                                        title={_t("Make the CURRENT position/facing this scene's new default spawn point for everyone")}>
                                    <i className="fa fa-thumb-tack" /> <span className="ms-1">{_t("Set as default")}</span>
                                </button>
                            </div>
                            {positionStats && (
                                <div className="o_voice_walk_position_readout">
                                    {positionStats.avatar && (
                                        <div>{_t("Avatar")}: x {positionStats.avatar.x.toFixed(2)}, z {positionStats.avatar.z.toFixed(2)}, {_t("facing")} {Math.round(positionStats.avatar.yaw * 180 / Math.PI)}°</div>
                                    )}
                                    {positionStats.camera && (
                                        <div>{_t("Camera")}: x {positionStats.camera.x.toFixed(2)}, y {positionStats.camera.y.toFixed(2)}, z {positionStats.camera.z.toFixed(2)}</div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {!ui.immersive && (showControls || (floatCompose && isLive)) && (
                    <div className="o_voice_full_overlay">
                        {showCaptions && !(floatCompose && isLive) && <LiveCaptions lines={captionPrefs.lines} size={captionPrefs.size} />}
                        {floatCompose && isLive && (
                            <div className="o_voice_float_slot" ref={floatSlotRef}>
                            {/* Captions ride with the box: lifted over the keyboard, it
                                would otherwise cover them. */}
                            <div className="o_voice_float_stack" ref={floatBarRef}>
                            {showCaptions && <LiveCaptions lines={captionPrefs.lines} size={captionPrefs.size} />}
                            <div className="o_voice_float_compose">
                                {(pendingImages.length > 0 || pendingDocs.length > 0) && (
                                    <div className="o_voice_float_attachments">
                                        {pendingImages.map((p) => (
                                            <span key={p.imagine_image_id} className="o_voice_text_attach_chip" title={p.name}>
                                                <img src={p.image_url} alt={p.name} />
                                                <button className="btn btn-link p-0"
                                                        onClick={() => removePendingImage(p.imagine_image_id)}
                                                        title={_t("Remove")}>
                                                    <i className="fa fa-times" />
                                                </button>
                                            </span>
                                        ))}
                                        {pendingDocs.map((d) => (
                                            <span key={d.xai_file_id} className="o_voice_text_attach_chip" title={d.name}>
                                                <i className="fa fa-file-o" />
                                                <button className="btn btn-link p-0"
                                                        onClick={() => removePendingDoc(d.xai_file_id)}
                                                        title={_t("Remove")}>
                                                    <i className="fa fa-times" />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                )}
                                <div className="o_voice_float_row">
                                    <button className="btn btn-link"
                                            disabled={sv.compacting || uploadingImages}
                                            onClick={() => imageInputRef.current?.click()}
                                            title={_t("Attach files")}>
                                        <i className={uploadingImages ? "fa fa-spinner fa-spin" : "fa fa-paperclip"} />
                                    </button>
                                    {/* The sidebar (and its file input) is never up in this mode. */}
                                    <input ref={imageInputRef} type="file" multiple
                                           style={{ display: "none" }} onChange={onFilesChosen} />
                                    <textarea rows={1}
                                              ref={floatInputRef}
                                              placeholder={sv.compacting ? _t("Compacting context…") : _t("Type a message…")}
                                              value={draftText}
                                              disabled={sv.compacting}
                                              onTouchEnd={onFloatTouchEnd}
                                              onBlur={() => setFloatLift(0)}
                                              onChange={(ev) => setDraftText(ev.target.value)}
                                              onKeyDown={onFloatKeydown} />
                                    <button className="btn btn-link"
                                            disabled={(!draftText.trim() && !pendingImages.length && !pendingDocs.length) || sv.compacting}
                                            onClick={sendTextMessage}
                                            title={_t("Send")}>
                                        <i className="fa fa-paper-plane" />
                                    </button>
                                </div>
                            </div>
                            </div>
                            </div>
                        )}
                        {showControls && (<>
                        <div className="o_voice_full_controls">
                            <select value={selectedAgentId ?? ""} onChange={onAgentChange}
                                    disabled={isLive || isConnecting}>
                                {agents.map((agent) => (
                                    <option key={agent.id} value={agent.id}>
                                        {agent.name} · {agent.voice_label || agent.voice}
                                    </option>
                                ))}
                            </select>
                            {currentOutfits.length > 1 && (
                                <select value={sv.selectedOutfitId ?? 0} onChange={onOutfitChange} title={_t("Outfit")}>
                                    {currentOutfits.map((outfit) => (
                                        <option key={outfit.id} value={outfit.id}>{outfit.name}</option>
                                    ))}
                                </select>
                            )}
                            {backgroundPickerEntries.length > 1 && (
                                <select value={currentBackgroundKey} onChange={onBackgroundChange} title={_t("Background")}>
                                    {backgroundPickerEntries.map((entry) => (
                                        <option key={entry.key} value={entry.key}>{entry.label}</option>
                                    ))}
                                </select>
                            )}
                            <div className="o_voice_full_controls_buttons">
                                {/* Resume last leads (and gets the primary style) when a
                                    session exists — it continues the rolling long-running
                                    conversation, which is the intended default; Start is
                                    the deliberate "fresh session" choice. */}
                                {!isLive && !isConnecting && lastResumableSession && (
                                    <button className="btn btn-primary btn-lg"
                                            title={_t("Resume %s", lastResumableSession.name)}
                                            onClick={() => resumeSession(lastResumableSession)}>
                                        <i className="fa fa-history" /> {_t("Resume last")}
                                    </button>
                                )}
                                {!isLive && !isConnecting && (
                                    <button className={"btn btn-lg " + (lastResumableSession ? "btn-secondary" : "btn-primary")}
                                            onClick={() => startSession()}>
                                        {/* "Start new" only beside Resume — that's when plain
                                            "Start" turns ambiguous. Alone, it's just Start. */}
                                        <i className="fa fa-microphone" /> {_t(lastResumableSession ? "Start new" : "Start")}
                                    </button>
                                )}
                                {isLive && (
                                    <button className={"btn btn-lg " + (sv.muted ? "btn-warning" : "btn-secondary")}
                                            onClick={() => voice.setMuted(!sv.muted)}>
                                        <i className={sv.muted ? "fa fa-microphone-slash" : "fa fa-microphone"}
                                           title={sv.muted ? _t("Unmute") : _t("Mute")} />
                                    </button>
                                )}
                                {(isLive || isConnecting) && (
                                    <button className="btn btn-lg btn-danger" onClick={endSession}>
                                        <i className="fa fa-stop" /> {_t("End")}
                                    </button>
                                )}
                            </div>
                            {/* Group call: agents currently in the call + "add another" picker.
                                Only shown while live — adding an agent opens a second realtime
                                connection and stands its avatar beside the current one. */}
                            {isLive && (
                                <div className="o_voice_call_agents">
                                    {callPeers.map((peer) => (
                                        <span key={peer.connId} className="o_voice_call_peer_chip"
                                              title={_t("%s is in this call", peer.agentName || _t("Agent"))}>
                                            <i className="fa fa-user" />
                                            <span>{peer.agentName || _t("Agent")}</span>
                                            <button className="btn btn-link p-0 ms-1"
                                                    onClick={() => removeCallPeer(peer.connId)}
                                                    title={_t("Remove from call")}>
                                                <i className="fa fa-times" />
                                            </button>
                                        </span>
                                    ))}
                                    {availableCallAgents.length > 0 && (
                                        <>
                                            <select value={addAgentId}
                                                    onChange={(ev) => setAddAgentId(ev.target.value)}
                                                    title={_t("Add another agent to the call")}>
                                                <option value="">{_t("Add agent to call…")}</option>
                                                {availableCallAgents.map((agent) => (
                                                    <option key={agent.id} value={agent.id}>
                                                        {agent.name} · {agent.voice_label || agent.voice}
                                                    </option>
                                                ))}
                                            </select>
                                            <button className="btn btn-sm btn-secondary"
                                                    disabled={!addAgentId}
                                                    onClick={addAgentToCall}
                                                    title={_t("Add the selected agent to this call")}>
                                                <i className="fa fa-user-plus" /> {_t("Add")}
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                        {sv.errorMessage && (
                            <div className="o_voice_error">
                                <strong>{_t("Error:")}</strong> {sv.errorMessage}
                                <button className="btn btn-link p-0 float-end" onClick={dismissError} title={_t("Dismiss")}>
                                    <i className="fa fa-times" />
                                </button>
                            </div>
                        )}
                        </>)}
                    </div>
                )}
            </div>

            {!ui.immersive && showTranscript && (
                <div className="o_voice_full_transcript rx_dropzone" ref={transcriptPanelRef}
                     data-drop-hint={_t("Drop files to attach")}>
                    <Transcript messages={sv.messages} isLive={isLive}
                                thinking={sv.thinking} truncated={sv.transcriptTruncated} />
                    {isLive && (pendingImages.length > 0 || pendingDocs.length > 0) && (
                        <div className="o_voice_text_attachments">
                            {pendingImages.map((p) => (
                                <span key={p.imagine_image_id} className="o_voice_text_attach_chip" title={p.name}>
                                    <img src={p.image_url} alt={p.name} />
                                    <span className="o_voice_text_attach_name">{p.name}</span>
                                    <button className="btn btn-link p-0"
                                            onClick={() => removePendingImage(p.imagine_image_id)}
                                            title={_t("Remove")}>
                                        <i className="fa fa-times" />
                                    </button>
                                </span>
                            ))}
                            {pendingDocs.map((d) => (
                                <span key={d.xai_file_id} className="o_voice_text_attach_chip" title={d.name}>
                                    <i className="fa fa-file-o" />
                                    <span className="o_voice_text_attach_name">{d.name}</span>
                                    <button className="btn btn-link p-0"
                                            onClick={() => removePendingDoc(d.xai_file_id)}
                                            title={_t("Remove")}>
                                        <i className="fa fa-times" />
                                    </button>
                                </span>
                            ))}
                        </div>
                    )}
                    {isLive && (
                        <div className="o_voice_text_input">
                            <button className="btn btn-sm btn-secondary"
                                    disabled={sv.compacting || uploadingImages}
                                    onClick={() => imageInputRef.current?.click()}
                                    title={_t("Attach files")}>
                                <i className={uploadingImages ? "fa fa-spinner fa-spin" : "fa fa-paperclip"} />
                            </button>
                            <input ref={imageInputRef} type="file" multiple
                                   style={{ display: "none" }} onChange={onFilesChosen} />
                            <textarea rows={1}
                                      ref={textInputRef}
                                      placeholder={sv.compacting ? _t("Compacting context…") : _t("Type a message…")}
                                      value={draftText}
                                      disabled={sv.compacting}
                                      onChange={(ev) => setDraftText(ev.target.value)}
                                      onKeyDown={onTextKeydown} />
                            <button className="btn btn-sm btn-primary"
                                    disabled={(!draftText.trim() && !pendingImages.length && !pendingDocs.length) || sv.compacting}
                                    onClick={sendTextMessage}
                                    title={_t("Send")}>
                                <i className="fa fa-paper-plane" />
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Browser PiP pop-out: same page, second window. The portal
                target lives in the PiP document; the singleton canvas
                transplants into its AvatarCanvas host while open and falls
                back to the fullscreen host when it closes. */}
            {pipWindow && createPortal(
                <div className="rx_pip">
                    <AvatarCanvas size="mascot" />
                    <div className="rx_mascot_island">
                        <span
                            className={
                                "rx_mascot_status"
                                + (isLive ? " is-live" : "")
                                + (isConnecting ? " is-connecting" : "")
                            }
                            title={statusLabel}
                        />
                        {!isLive && !isConnecting && (
                            <button onClick={() => (lastResumableSession
                                        ? resumeSession(lastResumableSession) : startSession())}
                                    title={lastResumableSession ? _t("Resume last") : _t("Start")}>
                                <i className="fa fa-microphone" />
                            </button>
                        )}
                        {isLive && (
                            <button className={sv.muted ? "is-active" : ""}
                                    onClick={() => voice.setMuted(!sv.muted)}
                                    title={sv.muted ? _t("Unmute") : _t("Mute")}>
                                <i className={sv.muted ? "fa fa-microphone-slash" : "fa fa-microphone"} />
                            </button>
                        )}
                        {(isLive || isConnecting) && (
                            <button onClick={endSession} title={_t("End")}>
                                <i className="fa fa-stop" />
                            </button>
                        )}
                        <button className={fullBody ? "is-active" : ""} onClick={toggleFullBody}
                                title={fullBody
                                    ? _t("Switch to face view")
                                    : _t("Switch to full body (drag to rotate, scroll to zoom, Shift + drag to move; in a group call, Shift + drag a companion to move just them, right-drag to turn, scroll while holding to resize)")}>
                            <i className={fullBody ? "fa fa-user" : "fa fa-male"} />
                        </button>
                        <button onClick={openTranscriptWindow}
                                title={_t("Open the transcript in its own window")}>
                            <i className="fa fa-comments" />
                        </button>
                        <button onClick={() => {
                                    // Reclaim the canvas BEFORE closing (see
                                    // the pagehide note in openPip) — then the
                                    // close's own pagehide finds nothing left
                                    // to unmount.
                                    const pw = pipWindow;
                                    try { flushSync(() => setPipWindow(null)); } catch (e) { setPipWindow(null); }
                                    try { pw.close(); } catch (e) { /* already gone */ }
                                }}
                                title={_t("Back to the app window")}>
                            <i className="fa fa-window-restore" />
                        </button>
                    </div>
                </div>,
                pipWindow.document.body,
            )}
        </div>
    );
}
