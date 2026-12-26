import React, { useEffect, useRef, useState } from "react";
import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";
import { MASCOT_SETTINGS_CHANNEL, MASCOT_SIZES } from "../lib/mascot_link";
import { AMBIENCE_OPTIONS, ART_STYLE_OPTIONS, EFFECTS_PRESET_OPTIONS, LIGHTING_PRESET_OPTIONS, LIPSYNC_OPTIONS, useRenderPrefs } from "../lib/render_prefs";
import { EMOTIONS, GESTURES } from "../models/avatar_catalog";
import { CAPTION_HOLD_OPTIONS, useCaptionPrefs } from "../lib/caption_prefs";
import { CAPTION_SIZES } from "./Captions.jsx";
import { VIEW_CONTROLS_CHANNEL, openTranscriptWindow } from "../services/controls_link";
import MascotSongsTab from "./MascotSongsTab.jsx";
import MascotToysTab from "./MascotToysTab.jsx";
import NeuralMotionSection from "./NeuralMotionSection.jsx";
import OnscreenAvatarSection from "./OnscreenAvatarSection.jsx";
import SharePanel from "./SharePanel.jsx";
import { remoteShareActions, useCameraPreview } from "./MascotShareView.jsx";

// The Voice view's movement modes: [id, label, hint], as in its walk panel.
const MOVE_KINDS = [
    ["walk", "Walk", "Moves the companion. It stays facing however it stopped, so you can pose it"],
    ["camera", "Camera", "Flies the camera itself; companions untouched"],
    ["auto", "Camera - auto follow", "Walks the companion like Walk, while the camera directs itself: it follows them from the front in a wide shot that shows the room, and now and then moves in to waist-up or the face for a while when they finish a line. Drag or zoom to take the camera back until the next shot"],
    ["avatar", "Walk as me", "First person as your own avatar (Settings → Your avatar): WASD walks you, drag to look around, look down to see your body. With no avatar set you walk as an unseen camera at eye height"],
];

/** Mascot settings window (/#mascot-settings) — the mascot's full control
 *  panel in one friendly place, opened from the overlay island's ⚙ or the
 *  tray's "Full mascot settings" (the only in-app path when the controls
 *  island is hidden). Tabs: Settings (call controls first, then
 *  behavior/placement/visibility), Emotions & gestures (the same manual
 *  triggers as the full-screen view, played on the desktop avatar), Songs,
 *  Toys (the mascot's only toy box) and Body motion (neural motion: global
 *  config like the voice view's, applied live through the overlay).
 *
 *  Two kinds of controls, two transports:
 *  - Overlay-owned state (the call, prefs, emotions/gestures) lives in the
 *    overlay page — this window mirrors it over a BroadcastChannel,
 *    transcript-window style: periodic "request" pings double as the
 *    liveness probe, and edits go back as commands applied through the same
 *    functions the island uses, so every surface (island, hotkeys, here)
 *    agrees.
 *  - Shell-owned settings (hide controls, hide between calls, open in mascot
 *    mode) go straight to the Electron bridge and work with the overlay
 *    closed too; pushes keep the checkboxes honest wherever one is flipped.
 *
 *  `surface="view"` is the Voice view's controls window (/#view-controls,
 *  opened from Settings → General): the same page driving the app window's
 *  Voice view instead, over that view's own channel, so it can be run from
 *  another monitor with nothing showing over the scene. The mascot-only
 *  sections (window size and placement, ghost mode, roaming, the captions
 *  strip) give way to that view's own: what shows over the scene, walk
 *  mode, group calls and the share panel. It needs no desktop shell, so it
 *  opens in a plain browser too.
 */
export default function MascotSettingsView({ surface = "mascot" }) {
    const forView = surface === "view";
    const heading = forView ? _t("Voice view controls") : _t("Mascot settings");
    const bridge = window.rexclawDesktop;
    const [tab, setTab] = useState("settings");
    const [mascot, setMascot] = useState(null);   // last state snapshot from the overlay
    const [stale, setStale] = useState(true);
    const [controlsHidden, setControlsHidden] = useState(false);
    const [hideIdle, setHideIdle] = useState(false);
    const [startInMascot, setStartInMascot] = useState(false);
    // Stream captions window: {shown, locked}, shell-owned (null = shell
    // without the feature — section hidden).
    const [captions, setCaptions] = useState(null);
    // Caption text size + line hold: per-browser prefs, shared with the strip.
    const [captionPrefs, updateCaptionPrefs] = useCaptionPrefs();
    // Roaming's "Try one now": the picked action.
    const [tryId, setTryId] = useState(null);
    // Cosmetic highlight for the emotion buttons — mirrors the click, not
    // the renderer (which decays emotions on its own schedule).
    const [emotion, setEmotion] = useState(null);
    // This window's own "always on top" pin (null = shell without the
    // feature — button hidden).
    const [onTop, setOnTop] = useState(null);
    // Look prefs are per-browser localStorage, not overlay state: this
    // window writes them directly and the overlay (same origin) picks the
    // change up through the storage event — so they work with it closed too.
    const [renderPrefs, updateRenderPrefs] = useRenderPrefs();
    const chRef = useRef(null);
    // Shared-library .vrma files for the Emotions & gestures picker. Fetched
    // the first time that tab opens (null = not fetched yet); a failed fetch
    // leaves it empty, which just hides the picker.
    const [libraryGestures, setLibraryGestures] = useState(null);
    useEffect(() => {
        if (tab !== "emotions" || libraryGestures) return;
        rpc("/api/avatars/shared_assets", { kind: "vrma" })
            .then((files) => setLibraryGestures((files || []).filter((f) => f.kind === "vrma")))
            .catch(() => setLibraryGestures([]));
    }, [tab]);

    useEffect(() => { document.title = heading; }, []);

    useEffect(() => {
        window.rexclawDesktop?.windowPin?.().then((v) => setOnTop(v)).catch(() => {});
    }, []);

    const togglePin = async () => {
        try {
            const v = await bridge.setWindowPin(!onTop);
            if (v !== null) setOnTop(v);
        } catch (e) { /* shell gone — leave as is */ }
    };

    // Overlay link — request/response over the BroadcastChannel. Silence
    // means the overlay is closed: grey the overlay-owned controls out
    // rather than letting them edit nothing.
    useEffect(() => {
        const ch = new BroadcastChannel(forView ? VIEW_CONTROLS_CHANNEL : MASCOT_SETTINGS_CHANNEL);
        chRef.current = ch;
        let lastAt = 0;
        ch.onmessage = (ev) => {
            if (ev.data?.type !== "state") return;
            lastAt = Date.now();
            setMascot(ev.data);
            setStale(false);
        };
        ch.postMessage({ type: "request" });
        const timer = setInterval(() => {
            if (Date.now() - lastAt > 4500) setStale(true);
            ch.postMessage({ type: "request" });
        }, 2000);
        return () => {
            clearInterval(timer);
            ch.close();
        };
    }, []);

    // Shell-side settings: fetch once, then follow pushes (wherever flipped).
    // All the mascot's.
    useEffect(() => {
        if (!bridge || forView) return;
        bridge.mascotControlsHidden?.().then((v) => setControlsHidden(!!v)).catch(() => {});
        bridge.mascotHideIdle?.().then((v) => setHideIdle(!!v)).catch(() => {});
        bridge.startupMascot?.().then((v) => setStartInMascot(!!v)).catch(() => {});
        bridge.onMascotControlsHidden?.((v) => setControlsHidden(!!v));
        bridge.onMascotHideIdle?.((v) => setHideIdle(!!v));
        bridge.onStartupMascot?.((v) => setStartInMascot(!!v));
        bridge.captionsPrefs?.().then((p) => setCaptions(p)).catch(() => {});
        bridge.onCaptionsPrefs?.((p) => setCaptions(p));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const send = (msg) => chRef.current?.postMessage(msg);
    // Custom size draft: seeded from the overlay's live window size and
    // re-synced whenever that changes (a preset click, a scroll resize), so
    // the fields always read what's on screen until the user types.
    const [custom, setCustom] = useState({ width: "", height: "" });
    const liveW = mascot?.windowSize?.width;
    const liveH = mascot?.windowSize?.height;
    useEffect(() => {
        if (liveW && liveH) setCustom({ width: String(liveW), height: String(liveH) });
    }, [liveW, liveH]);
    const applyCustom = () => send({ type: "customSize", width: Number(custom.width), height: Number(custom.height) });
    // Motion switches are global config rather than overlay prefs, but they
    // travel the same way: the overlay owns the director, so it applies and
    // persists them and pushes the new state back.
    const sendMotion = (settings) => {
        setMascot((m) => (m ? { ...m, motion: { ...m.motion, ...settings } } : m));
        send({ type: "motion", settings });
    };
    // Optimistic flip + rollback on failure, same as the Settings tab's
    // shell toggles.
    const setShell = async (fn, setLocal, flag) => {
        setLocal(flag);
        try {
            await fn(flag);
        } catch (e) {
            setLocal(!flag);
        }
    };

    const alive = !stale && !!mascot;
    const isLive = alive && mascot.status === "live";
    const busy = alive && (mascot.status === "live" || mascot.status === "connecting");

    // The Voice view's share panel sits in this window (the mascot's has a
    // window of its own): opened from the call row, with this window's own
    // camera stream for the preview while it's up.
    const [showShare, setShowShare] = useState(false);
    // In a browser a screen share only starts from a click on the Voice
    // view itself: the page that captures needs one, and a command from
    // here carries none. Screen shows here once it's on, to stop it.
    const screenFromHere = !!bridge || !!mascot?.share?.screen;
    const share = alive && mascot.share && forView && !screenFromHere
        ? { ...mascot.share, screenSupported: false, preferred: "camera" }
        : mascot?.share;
    const sharePanel = forView && showShare && alive ? share : null;
    const previewStream = useCameraPreview(sharePanel);
    const shareActions = remoteShareActions(send);

    if (!bridge && !forView) {
        return (
            <div className="rx_settings rx_mascot_settings">
                <div className="rx_settings_inner">
                    <section>
                        <h3><i className="fa fa-cog" /> {_t("Mascot settings")}</h3>
                        <p className="text-muted">
                            {_t("The desktop mascot is part of the desktop app. Open this window from there.")}
                        </p>
                    </section>
                </div>
            </div>
        );
    }

    // One checkbox + description row (overlay-owned ones ride the channel).
    const check = (id, label, desc, checked, onChange, disabled = false) => (
        <div className="rx_mascot_set_item">
            <div className="rx_check">
                <input id={id} type="checkbox" checked={!!checked} disabled={disabled}
                       onChange={(ev) => onChange(ev.target.checked)} />
                <label htmlFor={id}>{label}</label>
            </div>
            {desc && <p className="rx_mascot_set_desc">{desc}</p>}
        </div>
    );

    const statusLabel = (() => {
        if (!alive) return _t("Ready");
        switch (mascot.status) {
            case "idle": return _t("Ready");
            case "connecting": return _t("Connecting…");
            case "live": return mascot.muted ? _t("Muted (live)") : _t("Live");
            case "ending": return _t("Ending…");
            case "ended": return _t("Ended");
            case "error": return _t("Error");
            default: return mascot.status;
        }
    })();

    return (
        <div className="rx_settings rx_mascot_settings">
            <div className="rx_settings_inner">
                <section>
                    <h3 className="rx_mascot_set_head">
                        <span><i className={forView ? "fa fa-sliders" : "fa fa-cog"} /> {heading}</span>
                        {onTop !== null && (
                            <button className={"btn btn-sm " + (onTop ? "btn-primary" : "btn-light")}
                                    onClick={togglePin} title={_t("Always on top")}>
                                <i className="fa fa-thumb-tack" />
                            </button>
                        )}
                    </h3>
                    <div className="rx_mascot_set_tabs">
                        <button className={"btn btn-sm " + (tab === "settings" ? "btn-primary" : "btn-light")}
                                onClick={() => setTab("settings")}>
                            <i className="fa fa-sliders" /> {_t("Settings")}
                        </button>
                        <button className={"btn btn-sm " + (tab === "emotions" ? "btn-primary" : "btn-light")}
                                onClick={() => setTab("emotions")}>
                            <i className="fa fa-smile-o" /> {_t("Emotions & gestures")}
                        </button>
                        <button className={"btn btn-sm " + (tab === "songs" ? "btn-primary" : "btn-light")}
                                onClick={() => setTab("songs")}>
                            <i className="fa fa-music" /> {_t("Songs")}
                        </button>
                        <button className={"btn btn-sm " + (tab === "toys" ? "btn-primary" : "btn-light")}
                                onClick={() => setTab("toys")}>
                            <i className="fa fa-gift" /> {_t("Toys")}
                        </button>
                        <button className={"btn btn-sm " + (tab === "motion" ? "btn-primary" : "btn-light")}
                                onClick={() => setTab("motion")}>
                            <i className="fa fa-child" /> {_t("Body motion")}
                        </button>
                    </div>
                    {!alive && !forView && (
                        <div className="rx_mascot_set_offline">
                            <span>{_t("The avatar isn't popped out. Most settings come alive when it is.")}</span>
                            <button className="btn btn-sm btn-primary"
                                    onClick={() => bridge.runHotkeyAction?.("mascot.toggle")}>
                                <i className="fa fa-external-link" /> {_t("Pop out avatar")}
                            </button>
                        </div>
                    )}
                    {!alive && forView && (
                        <div className="rx_mascot_set_offline">
                            <span>{_t("The Voice view isn't answering: the app window is closed, or the avatar is popped out as the desktop mascot (it has its own settings window).")}</span>
                        </div>
                    )}
                </section>

                {tab === "settings" && <>
                    <section>
                        <h3><i className="fa fa-microphone" /> {_t("Companion & call")}</h3>
                        <fieldset disabled={!alive}>
                            <label>{_t("Companion")}</label>
                            <select value={mascot?.selectedAgentId ?? ""}
                                    disabled={!alive || busy}
                                    onChange={(ev) => send({ type: "agent", id: Number(ev.target.value) })}>
                                {(mascot?.agents || []).map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                ))}
                            </select>
                            <div className="rx_mascot_set_call">
                                <span className={
                                    "rx_mascot_status"
                                    + (isLive ? " is-live" : "")
                                    + (alive && mascot.status === "connecting" ? " is-connecting" : "")
                                } />
                                <span className="rx_mascot_set_call_state">{statusLabel}</span>
                                {!busy && (
                                    <button className="btn btn-sm btn-primary"
                                            onClick={() => send({ type: "call", action: mascot?.hasResumable ? "resume" : "start" })}>
                                        <i className="fa fa-microphone" /> {mascot?.hasResumable ? _t("Resume last") : _t("Start")}
                                    </button>
                                )}
                                {!busy && mascot?.hasResumable && (
                                    <button className="btn btn-sm btn-light"
                                            onClick={() => send({ type: "call", action: "start" })}>
                                        {_t("Start new")}
                                    </button>
                                )}
                                {isLive && (
                                    <button className={"btn btn-sm " + (mascot.muted ? "btn-primary" : "btn-light")}
                                            onClick={() => send({ type: "mute", value: !mascot.muted })}>
                                        <i className={mascot.muted ? "fa fa-microphone-slash" : "fa fa-microphone"} />
                                        {" "}{mascot.muted ? _t("Unmute") : _t("Mute")}
                                    </button>
                                )}
                                {busy && (
                                    <button className="btn btn-sm btn-danger"
                                            onClick={() => send({ type: "call", action: "end" })}>
                                        <i className="fa fa-stop" /> {_t("End")}
                                    </button>
                                )}
                                {share && (share.screenSupported || share.cameraSupported) && (
                                    // Screen / Camera sharing: the mascot's has its
                                    // own window (same one the island's share button
                                    // opens), the Voice view's panel opens below.
                                    <button className={"btn btn-sm " + (mascot.share.screen || mascot.share.camera ? "btn-primary" : "btn-light")}
                                            title={_t("Share your screen or camera — lets the companion take a look, grab screenshots or record clips on request")}
                                            onClick={() => (forView ? setShowShare(!showShare) : bridge.openMascotShare?.())}>
                                        <i className={mascot.share.recording
                                            ? "fa fa-circle text-danger"
                                            : mascot.share.camera && !mascot.share.screen ? "fa fa-camera" : "fa fa-desktop"} />
                                        {" "}{_t("Share screen or camera…")}
                                    </button>
                                )}
                            </div>
                            {sharePanel && (
                                <div className="rx_mascot_set_call">
                                    <SharePanel className="rx_share_popover--inline" share={sharePanel}
                                                actions={shareActions} previewStream={previewStream} />
                                    {!screenFromHere && mascot.share.screenSupported && (
                                        <p className="text-muted small mb-0">
                                            {_t("Screen sharing starts from the app window's Share button.")}
                                        </p>
                                    )}
                                </div>
                            )}
                            {/* Group call (the Voice view's): who joined, and
                                adding another. Only while live, as over there. */}
                            {forView && isLive && (() => {
                                const peers = mascot.peers || [];
                                const taken = new Set([Number(mascot.callAgentId) || Number(mascot.selectedAgentId),
                                                       ...peers.map((p) => Number(p.agentId))]);
                                const free = (mascot.agents || []).filter((a) => !taken.has(Number(a.id)));
                                if (!peers.length && !free.length) return null;
                                return (
                                    <div className="rx_mascot_set_call">
                                        {peers.map((p) => (
                                            <button key={p.connId} className="btn btn-sm btn-light"
                                                    title={_t("Remove from call")}
                                                    onClick={() => send({ type: "peer", action: "remove", connId: p.connId })}>
                                                <i className="fa fa-user" /> {p.agentName || _t("Agent")} <i className="fa fa-times" />
                                            </button>
                                        ))}
                                        {free.length > 0 && (
                                            // value stays "" so it reads as the prompt again once someone is added
                                            <select value="" style={{ width: "auto" }}
                                                    title={_t("Add another agent to the call")}
                                                    onChange={(ev) => {
                                                        if (ev.target.value) send({ type: "peer", action: "add", id: Number(ev.target.value) });
                                                    }}>
                                                <option value="">{_t("Add agent to call…")}</option>
                                                {free.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                                            </select>
                                        )}
                                    </div>
                                );
                            })()}
                            <div className="rx_mascot_set_call">
                                {!forView && (
                                    <button className="btn btn-sm btn-light"
                                            title={_t("Back to the app window")}
                                            onClick={() => send({ type: "popback" })}>
                                        <i className="fa fa-window-restore" /> {_t("Pop back in")}
                                    </button>
                                )}
                                <button className="btn btn-sm btn-light" onClick={openTranscriptWindow}>
                                    <i className="fa fa-comments" /> {_t("Transcript window")}
                                </button>
                            </div>
                        </fieldset>
                    </section>

                    {forView && (
                        <section>
                            <h3><i className="fa fa-television" /> {_t("Over the scene")}</h3>
                            <fieldset disabled={!alive}>
                                {check("rx_vc_immersive", _t("Immersive view (hide all UI)"),
                                    _t("Everything over the scene goes, and the app window goes full screen. H or Esc over there brings it back."),
                                    mascot?.immersive,
                                    (v) => send({ type: "set", key: "immersive", value: v }))}
                                {check("rx_vc_controls", _t("Show agent selector + call controls"), null,
                                    mascot?.showControls,
                                    (v) => send({ type: "set", key: "showControls", value: v }))}
                                {check("rx_vc_transcript", _t("Show transcript"), null,
                                    mascot?.showTranscript,
                                    (v) => send({ type: "set", key: "showTranscript", value: v }))}
                                {check("rx_vc_float", _t("Type over the scene: one message box, full-width scene"), null,
                                    mascot?.floatCompose,
                                    (v) => send({ type: "set", key: "floatCompose", value: v }))}
                                {check("rx_vc_status", _t("Show call status bar"), null,
                                    mascot?.showStatusRow,
                                    (v) => send({ type: "set", key: "showStatusRow", value: v }))}
                            </fieldset>
                        </section>
                    )}

                    {/* Walk mode only exists inside a 3D scene background. */}
                    {forView && alive && mascot.canWalk && (
                        <section>
                            <h3><i className="fa fa-gamepad" /> {_t("Movement mode")}</h3>
                            {check("rx_vc_walk",
                                _t("Enable walk mode (WASD / arrow keys — number keys pick which character to move in a group call)"),
                                null, mascot.walkMode,
                                (v) => send({ type: "set", key: "walkMode", value: v }))}
                            <fieldset disabled={!mascot.walkMode}>
                                <div className="rx_mascot_set_grid">
                                    {MOVE_KINDS.map(([id, label, hint]) => (
                                        <button key={id} title={_t(hint)}
                                                className={"btn btn-sm " + (mascot.walkMode && mascot.moveKind === id ? "btn-primary" : "btn-light")}
                                                onClick={() => send({ type: "moveKind", kind: id })}>
                                            {_t(label)}
                                        </button>
                                    ))}
                                </div>
                            </fieldset>
                            {check("rx_vc_faceme", _t("Face me when I'm close"),
                                _t("When you come within a few metres, companions turn their head and shoulders toward you, over whatever they're doing, talking included. Works with every movement mode and in VR"),
                                mascot.faceViewer,
                                (v) => send({ type: "set", key: "faceViewer", value: v }))}
                            <div className="rx_mascot_set_grid">
                                <button className="btn btn-sm btn-light"
                                        title={_t("Reset to this scene's default position (discards any hand-placed spot) and its default camera framing")}
                                        onClick={() => send({ type: "placement", action: "reset" })}>
                                    <i className="fa fa-undo" /> {_t("Reset to default")}
                                </button>
                                {mascot.canSetDefaultPlacement && (
                                    <button className="btn btn-sm btn-light"
                                            title={_t("Make the CURRENT position/facing this scene's new default spawn point for everyone")}
                                            onClick={() => send({ type: "placement", action: "setDefault" })}>
                                        <i className="fa fa-thumb-tack" /> {_t("Set as default")}
                                    </button>
                                )}
                            </div>
                        </section>
                    )}

                    <section>
                        <OnscreenAvatarSection />
                    </section>

                    <section>
                        <h3><i className="fa fa-sliders" /> {_t("Behavior")}</h3>
                        <fieldset disabled={!alive}>
                            {alive && (mascot?.outfits || []).length > 1 && (
                                <div className="rx_mascot_set_item">
                                    <label>{_t("Outfit")}</label>
                                    <select value={Number(mascot.outfitId || 0)}
                                            onChange={(ev) => send({ type: "outfit", id: Number(ev.target.value) })}>
                                        {mascot.outfits.map((o) => (
                                            <option key={o.id} value={Number(o.id)}>{o.name}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {check("rx_ms_fullbody", _t("Full body view"),
                                // (The mascot's mouse controls; the Voice view's
                                // differ a little and are on its own button.)
                                forView ? null : _t("Whole character instead of the face. Drag to rotate, scroll to zoom, Shift + drag to move. In a group call, Shift + drag a companion to move just them, Shift + right-drag to turn them, and scroll while holding to resize them."),
                                mascot?.fullBody,
                                (v) => send({ type: "set", key: "fullBody", value: v }))}
                            {!forView && check("rx_ms_ghost", _t("Ghost mode"),
                                _t("Clicks pass through to whatever is behind the window, and the avatar fades out of the cursor's way."),
                                mascot?.ghost,
                                (v) => send({ type: "set", key: "ghost", value: v }))}
                            {!forView && mascot?.ghost && (() => {
                                // Opacity under the cursor, shown as a percentage.
                                const pct = Math.round((mascot.ghostFade ?? 0.15) * 100);
                                return (
                                    <div className="rx_mascot_set_item rx_mascot_set_range">
                                        <label htmlFor="rx_ms_ghostfade">{_t("Fade to")} {pct}%</label>
                                        <input id="rx_ms_ghostfade" type="range" min="0" max="100" step="5"
                                               value={pct}
                                               onChange={(ev) => {
                                                   const v = Number(ev.target.value) / 100;
                                                   setMascot((m) => (m ? { ...m, ghostFade: v } : m));
                                                   send({ type: "ghostFade", value: v });
                                               }} />
                                    </div>
                                );
                            })()}
                            {!forView && check("rx_ms_follow", _t("Follow the cursor"),
                                _t("Eyes and head track your mouse across the desktop."),
                                mascot?.cursorFollow,
                                (v) => send({ type: "set", key: "cursorFollow", value: v }))}
                        </fieldset>
                        {/* A shared look pref (localStorage, read by the overlay
                            and the full-screen view), not overlay state, so it
                            stays live with the avatar popped back in. */}
                        {check("rx_ms_touch", _t("Touch physics"),
                            _t("Hair and clothes dodge the cursor, ruffle on quick sweeps and bounce when clicked."),
                            renderPrefs.touch,
                            (v) => updateRenderPrefs({ touch: v }))}
                        {!forView && (
                            <fieldset disabled={!alive}>
                                {check("rx_ms_pin", _t("Always on top"),
                                    _t("Keep the avatar above every other window."),
                                    mascot?.pinned,
                                    (v) => send({ type: "set", key: "pinned", value: v }))}
                            </fieldset>
                        )}
                    </section>

                    {!forView && <section>
                        <h3><i className="fa fa-arrows" /> {_t("Placement")}</h3>
                        <fieldset disabled={!alive}>
                            <label>{_t("Window size")}</label>
                            <div className="rx_mascot_set_sizes">
                                {MASCOT_SIZES.map((s, idx) => (
                                    <button key={idx}
                                            className={"btn btn-sm "
                                                + (alive && mascot?.sizeIdx === idx ? "btn-primary" : "btn-light")}
                                            title={s.full ? _t("Whole screen (this display, taskbar excluded)") : `${s.width}×${s.height}`}
                                            onClick={() => send({ type: "size", idx })}>
                                        {s.full ? _t("Full") : ["S", "M", "L", "XL"][idx]}
                                    </button>
                                ))}
                            </div>
                            <p className="rx_mascot_set_desc rx_mascot_set_desc--flush">
                                {_t("Or scroll on the avatar (face view) for fine control.")}
                            </p>
                            <label>{_t("Custom size")}</label>
                            <div className="rx_mascot_set_sizes rx_mascot_set_custom">
                                <input type="number" min={220} step={10} value={custom.width}
                                       title={_t("Width (px)")}
                                       onChange={(ev) => setCustom((c) => ({ ...c, width: ev.target.value }))}
                                       onKeyDown={(ev) => { if (ev.key === "Enter") applyCustom(); }} />
                                <span>×</span>
                                <input type="number" min={320} step={10} value={custom.height}
                                       title={_t("Height (px)")}
                                       onChange={(ev) => setCustom((c) => ({ ...c, height: ev.target.value }))}
                                       onKeyDown={(ev) => { if (ev.key === "Enter") applyCustom(); }} />
                                <button className={"btn btn-sm "
                                            + (alive && mascot?.sizeIdx === -1 ? "btn-primary" : "btn-light")}
                                        onClick={applyCustom}>
                                    {_t("Apply")}
                                </button>
                                <button className="btn btn-sm btn-light"
                                        title={_t("Set the width to this display's full width")}
                                        disabled={!mascot?.screenSize?.width}
                                        onClick={() => setCustom((c) => ({ ...c, width: String(mascot.screenSize.width) }))}>
                                    <i className="fa fa-arrows-h" /> {_t("Screen width")}
                                </button>
                                <button className="btn btn-sm btn-light"
                                        title={_t("Set the height to this display's full height (taskbar excluded)")}
                                        disabled={!mascot?.screenSize?.height}
                                        onClick={() => setCustom((c) => ({ ...c, height: String(mascot.screenSize.height) }))}>
                                    <i className="fa fa-arrows-v" /> {_t("Screen height")}
                                </button>
                            </div>
                            <label>{_t("Snap to corner")}</label>
                            <div className="rx_mascot_set_corners">
                                {[["top-left", "↖"], ["top-right", "↗"],
                                  ["bottom-left", "↙"], ["bottom-right", "↘"]].map(([corner, arrow]) => (
                                    <button key={corner} className="btn btn-sm btn-light"
                                            title={corner.replace("-", " ")}
                                            onClick={() => bridge.alignMascot?.(corner)}>
                                        {arrow}
                                    </button>
                                ))}
                                <button className="btn btn-sm btn-light"
                                        onClick={() => bridge.mascotNextDisplay?.()}>
                                    <i className="fa fa-television" /> {_t("Next monitor")}
                                </button>
                            </div>
                        </fieldset>
                    </section>}

                    <section>
                        <h3><i className="fa fa-lightbulb-o" /> {_t("Look")}</h3>
                        {/* Overlay-owned (the mascot page paints it), unlike
                            the look prefs below — greyed out with it closed.
                            The Voice view always has its background. */}
                        {!forView && check("rx_ms_backdrop", _t("Show a background"), null,
                            mascot?.backdrop,
                            (v) => send({ type: "set", key: "backdrop", value: v }),
                            !alive)}
                        {alive && (forView || mascot?.backdrop) && (mascot.backgrounds || []).length > 1 && (
                            <div className="rx_mascot_set_item">
                                <label htmlFor="rx_ms_background">{_t("Background")}</label>
                                <select id="rx_ms_background" value={mascot.backgroundKey || ""}
                                        onChange={(ev) => send({ type: "background", key: ev.target.value })}>
                                    {mascot.backgrounds.map((b) => (
                                        <option key={b.key} value={b.key}>{b.label}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div className="rx_mascot_set_item">
                            <label htmlFor="rx_ms_lighting">{_t("Lighting")}</label>
                            <select id="rx_ms_lighting" value={renderPrefs.lighting}
                                    onChange={(ev) => updateRenderPrefs({ lighting: ev.target.value })}>
                                {LIGHTING_PRESET_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </div>
                        <div className="rx_mascot_set_item">
                            <label htmlFor="rx_ms_effects">{_t("Effects")}</label>
                            <select id="rx_ms_effects" value={renderPrefs.effects}
                                    onChange={(ev) => updateRenderPrefs({ effects: ev.target.value })}>
                                {EFFECTS_PRESET_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </div>
                        <div className="rx_mascot_set_item">
                            <label htmlFor="rx_ms_art">{_t("Art style")}</label>
                            <select id="rx_ms_art" value={renderPrefs.art}
                                    title={forView
                                        ? _t("Repaint the whole scene live in a medium: oil on canvas, watercolour, manga ink and screentone, a three-colour risograph print or pixel art. Your companion keeps moving, talking and blinking inside the painting.")
                                        : _t("Repaint your companion live in a medium, like a paper cut-out on the desktop.")}
                                    onChange={(ev) => updateRenderPrefs({ art: ev.target.value })}>
                                {ART_STYLE_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </div>
                        <div className="rx_mascot_set_item">
                            <label htmlFor="rx_ms_lipsync">{_t("Lip sync")}</label>
                            <select id="rx_ms_lipsync" value={renderPrefs.lipsync}
                                    title={_t("Which sounds their mouth shapes. Voice matching compares the voice with recorded vowels and picks the right one far more often; Classic goes by the loudest pitches. Voice matching needs this app opened on this computer or over https, and falls back to Classic otherwise.")}
                                    onChange={(ev) => updateRenderPrefs({ lipsync: ev.target.value })}>
                                {LIPSYNC_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </div>
                        <div className="rx_mascot_set_item">
                            <label htmlFor="rx_ms_ambience">{_t("Ambience")}</label>
                            <select id="rx_ms_ambience" value={renderPrefs.ambience}
                                    onChange={(ev) => updateRenderPrefs({ ambience: ev.target.value })}>
                                {AMBIENCE_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </div>
                        {check("rx_ms_moodamb", _t("Mood-reactive ambience"),
                            _t("Their mood picks the ambience, then back to your pick."),
                            renderPrefs.moodAmbience,
                            (v) => updateRenderPrefs({ moodAmbience: v }))}
                        {check("rx_ms_moods", _t("Mood marks"),
                            _t("Manga-style marks by their head when their mood changes."),
                            renderPrefs.moodMarks,
                            (v) => updateRenderPrefs({ moodMarks: v }))}
                    </section>

                    {!forView && <section>
                        <h3><i className="fa fa-eye-slash" /> {_t("Visibility & startup")}</h3>
                        {check("rx_ms_controls", _t("Hide avatar controls"),
                            _t("The floating controls never show, even on hover. Right-click the avatar or use the tray to get back here."),
                            controlsHidden,
                            (v) => setShell(bridge.setMascotControlsHidden, setControlsHidden, v))}
                        {check("rx_ms_hideidle", _t("Hide the avatar between calls"),
                            _t("The avatar hides while no call is live and pops back up when one starts. Pairs well with voice activation. While hidden, the tray icon brings it back."),
                            hideIdle,
                            (v) => setShell(bridge.setMascotHideIdle, setHideIdle, v))}
                        {check("rx_ms_startup", _t("Open in mascot mode"),
                            _t("Start as the desktop companion instead of the app window. From the next launch."),
                            startInMascot,
                            (v) => setShell(bridge.setStartupMascot, setStartInMascot, v))}
                    </section>}

                    {/* The Voice view's captions run along the bottom of the
                        scene: per-browser prefs it reads itself, so these
                        work with it away too. (The mascot's strip, below, is
                        a window of the shell's.) */}
                    {forView && (
                        <section>
                            <h3><i className="fa fa-cc" /> {_t("Stream captions")}</h3>
                            {check("rx_vc_captions", _t("Show captions"),
                                _t("Their words along the bottom as they speak, live-subtitle style."),
                                captionPrefs.fullscreen,
                                (v) => updateCaptionPrefs({ fullscreen: v }))}
                            {captionPrefs.fullscreen && (<>
                                <div className="rx_mascot_set_item">
                                    <label htmlFor="rx_vc_caption_lines">{_t("Caption lines")}</label>
                                    <select id="rx_vc_caption_lines" value={captionPrefs.lines}
                                            onChange={(ev) => updateCaptionPrefs({ lines: +ev.target.value })}>
                                        {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                                    </select>
                                </div>
                                <div className="rx_mascot_set_item">
                                    <label htmlFor="rx_vc_caption_size">{_t("Caption size")}</label>
                                    <select id="rx_vc_caption_size" value={captionPrefs.size}
                                            onChange={(ev) => updateCaptionPrefs({ size: ev.target.value })}>
                                        {CAPTION_SIZES.map(([id, label]) => <option key={id} value={id}>{_t(label)}</option>)}
                                    </select>
                                </div>
                                <div className="rx_mascot_set_item">
                                    <label htmlFor="rx_vc_caption_hold">{_t("Lines stay for")}</label>
                                    <select id="rx_vc_caption_hold" value={captionPrefs.hold}
                                            onChange={(ev) => updateCaptionPrefs({ hold: +ev.target.value })}>
                                        {CAPTION_HOLD_OPTIONS.map(([s, label]) => <option key={s} value={s}>{_t(label)}</option>)}
                                    </select>
                                </div>
                            </>)}
                        </section>
                    )}

                    {captions && (
                        <section>
                            <h3><i className="fa fa-cc" /> {_t("Stream captions")}</h3>
                            {check("rx_ms_captions", _t("Show captions"),
                                _t("Their words on screen as they speak, in a strip you can place anywhere."),
                                captions.shown,
                                (v) => setShell(bridge.setCaptionsShown,
                                    (f) => setCaptions((c) => ({ ...c, shown: f })), v))}
                            {check("rx_ms_captions_move", _t("Move or resize the captions"),
                                _t("Shows a frame to drag and resize. Turn off to leave just the words."),
                                !captions.locked,
                                (v) => setShell((f) => bridge.setCaptionsLocked(!f),
                                    (f) => setCaptions((c) => ({ ...c, locked: !f })), v),
                                !captions.shown)}
                            <div className="rx_mascot_set_item">
                                <label htmlFor="rx_ms_caption_size">{_t("Caption size")}</label>
                                <select id="rx_ms_caption_size" value={captionPrefs.stripSize}
                                        onChange={(ev) => updateCaptionPrefs({ stripSize: ev.target.value })}>
                                    {CAPTION_SIZES.map(([id, label]) => <option key={id} value={id}>{_t(label)}</option>)}
                                </select>
                            </div>
                            <div className="rx_mascot_set_item">
                                <label htmlFor="rx_ms_caption_hold">{_t("Lines stay for")}</label>
                                <select id="rx_ms_caption_hold" value={captionPrefs.hold}
                                        onChange={(ev) => updateCaptionPrefs({ hold: +ev.target.value })}>
                                    {CAPTION_HOLD_OPTIONS.map(([s, label]) => <option key={s} value={s}>{_t(label)}</option>)}
                                </select>
                            </div>
                        </section>
                    )}

                    {/* Near the end on purpose: the least-used section, and a niche one. */}
                    {mascot?.motion && (
                        <section>
                            <h3><i className="fa fa-child" /> {_t("Background Avatar Motion")}</h3>
                            {!mascot.motionAvailable && (
                                <p className="rx_mascot_set_desc">
                                    {_t("No motion library installed, so these have nothing to play yet.")}
                                </p>
                            )}
                            <fieldset disabled={!alive}>
                                {check("rx_ms_speechgest",
                                    _t("Automated background gestures while speaking (legacy)"),
                                    _t("Gestures along with what they're saying. Matched per sentence by the director model, so it adds a little usage."),
                                    mascot.motion.speech_gestures,
                                    (v) => sendMotion({ speech_gestures: v }))}
                                {check("rx_ms_fidgets", _t("Idle fidgets"),
                                    _t("Small movements while they stand quietly: a weight shift, folded arms, a touch of their hair."),
                                    mascot.motion.idle_fidgets,
                                    (v) => sendMotion({ idle_fidgets: v }))}
                                {check("rx_ms_gesturezoom", _t("Zoom out for manual gestures in face view"),
                                    _t("Pulls the camera out while a chosen gesture plays (the companion's own, or a manual trigger), so the body is in shot, and eases back in afterwards. The automated ones above never move the camera."),
                                    mascot.motion.gesture_zoom_out,
                                    (v) => sendMotion({ gesture_zoom_out: v }))}
                                {check("rx_ms_toolanim", _t("Act out slow tools on calls"),
                                    _t("While one slow tool runs on a call, they act it out until the result is back: a phone to text someone, a ball of light for a new background, a brush for a picture."),
                                    mascot.motion.tool_animations !== false,
                                    (v) => sendMotion({ tool_animations: v }))}
                            </fieldset>
                        </section>
                    )}

                    {/* Last: the whole-screen mode, apart from the window's own settings. */}
                    {!forView && mascot?.roamAvailable !== false && (
                        <section>
                            <h3><i className="fa fa-paw" /> {_t("Roaming")}</h3>
                            <fieldset disabled={!alive}>
                                {check("rx_ms_roam", _t("Roam the desktop"),
                                    _t("Between calls your companion leaves the window and wanders the whole screen: along the bottom and over your windows, sitting on them, napping while you're away, doodling. Clicks pass through them. A call brings them back. On Windows they hear whether anything is playing (the sound stays on this computer), so a stream or a video you're watching keeps them awake."),
                                    mascot?.roam,
                                    (v) => send({ type: "set", key: "roam", value: v }))}
                                {check("rx_ms_roam_tricks", _t("Play with what's on the screen"),
                                    _t("Every twenty seconds or so while they roam, a screenshot goes to the decision model to find links, videos, pictures and the like, so they can eat a link or sit on a video. Needs Jev (a TypeSafe API key and the jev-preview model) or a local Valen model, picked in Settings → Decision model. Whatever is on the screen goes in those screenshots, so turn this off before opening anything private. On Windows they also dance to your music and jump at loud sounds."),
                                    mascot?.roamTricks,
                                    (v) => send({ type: "set", key: "roamTricks", value: v }))}
                                <label>{_t("Size while roaming")}</label>
                                <div className="rx_mascot_set_sizes">
                                    {["S", "M", "L"].map((label, idx) => (
                                        <button key={label}
                                                className={"btn btn-sm " + (alive && mascot?.roamSize === idx ? "btn-primary" : "btn-light")}
                                                onClick={() => send({ type: "roamSize", value: idx })}>
                                            {label}
                                        </button>
                                    ))}
                                </div>
                                <div className="rx_mascot_set_item">
                                    <label htmlFor="rx_ms_roam_nap">{_t("Nap after")}</label>
                                    {/* MascotView checks these against ROAM_NAP_MINUTES. */}
                                    <select id="rx_ms_roam_nap" value={mascot?.roamNap ?? 5}
                                            onChange={(ev) => send({ type: "roamNap", value: Number(ev.target.value) })}>
                                        {[0, 2, 5, 10, 20, 30].map((m) => (
                                            <option key={m} value={m}>{m ? _t("%s min away", m) : _t("Never")}</option>
                                        ))}
                                    </select>
                                </div>
                                {mascot?.roamLive && (mascot.roamActions || []).length > 0 && (() => {
                                    const acts = [...mascot.roamActions].sort((a, b) => a.id.localeCompare(b.id));
                                    const name = (id) => id.replace(/_/g, " ");
                                    const chosen = acts.find((a) => a.id === tryId) || acts[0];
                                    return (
                                        <>
                                            <label htmlFor="rx_ms_roam_try">{_t("Try one now")}</label>
                                            <div className="rx_mascot_set_sizes">
                                                <select id="rx_ms_roam_try" value={chosen.id}
                                                        onChange={(ev) => setTryId(ev.target.value)}>
                                                    {acts.map((a) => <option key={a.id} value={a.id}>{name(a.id)}</option>)}
                                                </select>
                                                <button className="btn btn-sm btn-light"
                                                        onClick={() => send({ type: "roamForce", id: chosen.id })}>
                                                    <i className="fa fa-play" /> {_t("Do it")}
                                                </button>
                                            </div>
                                            <p className="rx_mascot_set_desc rx_mascot_set_desc--flush">
                                                {_t("The ones that play with the screen look at it first, and only happen when Jev finds something for them (a link to eat, a face, a video).")}
                                            </p>
                                        </>
                                    );
                                })()}
                            </fieldset>
                        </section>
                    )}
                </>}

                {tab === "emotions" && <>
                    <section>
                        <h3><i className="fa fa-smile-o" /> {_t("Emotions")}</h3>
                        {!forView && (
                            <p className="text-muted">
                                {_t("Play on the desktop avatar right away, call or no call.")}
                            </p>
                        )}
                        <fieldset disabled={!alive}>
                            <div className="rx_mascot_set_grid">
                                {EMOTIONS.map((emo) => (
                                    <button key={emo.id}
                                            className={"btn btn-sm "
                                                + (emotion === emo.id ? "btn-primary" : "btn-light")}
                                            onClick={() => { setEmotion(emo.id); send({ type: "emotion", id: emo.id }); }}>
                                        <i className={"fa " + emo.icon} /> {_t(emo.label)}
                                    </button>
                                ))}
                            </div>
                        </fieldset>
                    </section>
                    <section>
                        <h3><i className="fa fa-hand-paper-o" /> {_t("Gestures")}</h3>
                        <fieldset disabled={!alive}>
                            <div className="rx_mascot_set_grid">
                                {/* The Voice view lists only the built-ins the
                                    avatar is limited to, when it is. */}
                                {GESTURES.filter((g) => !mascot?.baseGestures || mascot.baseGestures.includes(g.id)).map((g) => (
                                    <button key={g.id} className="btn btn-sm btn-light"
                                            title={_t(g.label) + (g.loop ? " " + _t("(loops)") : "")}
                                            onClick={() => send({ type: "gesture", id: g.id })}>
                                        <i className={"fa " + g.icon} /> {_t(g.label)}
                                    </button>
                                ))}
                            </div>
                        </fieldset>
                    </section>
                    {alive && [["Custom Gestures", (mascot?.customGestures || []).filter((g) => !g.rig)],
                               ["2D gestures", (mascot?.customGestures || []).filter((g) => g.rig)]]
                        .filter(([, list]) => list.length > 0).map(([title, list]) => (
                        <section key={title}>
                            <h3><i className="fa fa-star-o" /> {_t(title)}</h3>
                            <fieldset disabled={!alive}>
                                <div className="rx_mascot_set_grid">
                                    {list.map((g) => (
                                        <button key={g.id} className="btn btn-sm btn-light"
                                                title={(g.type === "combo" ? `${g.name} ${_t("(combo)")}` : g.name)
                                                    + (g.loop ? " " + _t("(loops)") : "")}
                                                onClick={() => send({ type: "customGesture", id: g.id })}>
                                            <i className={g.type === "combo" ? "fa fa-users" : (g.loop ? "fa fa-repeat" : "fa fa-star-o")} />
                                            {" "}{g.name}
                                        </button>
                                    ))}
                                </div>
                            </fieldset>
                        </section>
                    ))}
                    {(libraryGestures || []).length > 0 && (
                        <section>
                            <h3><i className="fa fa-folder-open-o" /> {_t("Library animations")}</h3>
                            <fieldset disabled={!alive}>
                                {/* value stays "" so the same entry can be picked again to replay it */}
                                <select value=""
                                        title={_t("Play any animation from the shared asset library once, even if it is not one of this avatar's gestures")}
                                        onChange={(ev) => { if (ev.target.value) send({ type: "libraryGesture", url: ev.target.value }); }}>
                                    <option value="">{_t("Library…")}</option>
                                    {libraryGestures.map((f) => (
                                        <option key={f.url} value={f.url}>
                                            {f.name}{f.source === "bundled" ? " " + _t("(bundled)") : ""}
                                        </option>
                                    ))}
                                </select>
                            </fieldset>
                        </section>
                    )}
                </>}

                {tab === "songs" && <MascotSongsTab mascot={mascot} alive={alive} send={send} forView={forView} />}
                {tab === "toys" && <MascotToysTab mascot={mascot} alive={alive} send={send} />}
                {tab === "motion" && (
                    <section>
                        <NeuralMotionSection agentId={alive ? mascot?.selectedAgentId : null} testable={false}
                                             apply={(call) => send({ type: "neuralMotion", call })} />
                    </section>
                )}
            </div>
        </div>
    );
}
