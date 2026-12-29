import React, { useEffect, useState } from "react";
import VoiceView from "./components/VoiceView.jsx";
import TextView from "./components/TextView.jsx";
import HistoryView from "./components/HistoryView.jsx";
import CompanionsView from "./components/CompanionsView.jsx";
import AvatarsView from "./components/AvatarsView.jsx";
import GameIntegrationsView from "./components/GameIntegrationsView.jsx";
import HomeworkView from "./components/HomeworkView.jsx";
import SettingsView from "./components/SettingsView.jsx";
import MascotView from "./components/MascotView.jsx";
import MascotSettingsView from "./components/MascotSettingsView.jsx";
import TranscriptWindowView from "./components/TranscriptWindowView.jsx";
import Toasts from "./components/Toasts.jsx";
import ConfirmDialog from "./components/ConfirmDialog.jsx";
import AffectionOfferDialog from "./components/AffectionOfferDialog.jsx";
import { UnsavedDialog } from "./components/UnsavedUI.jsx";
import { unsavedGuard, getUnsavedHandlers, clearUnsaved } from "./lib/unsaved_guard";
import { uiState, toggleImmersive, MASCOT_MODE, MASCOT_SETTINGS_MODE, MASCOT_SHARE_MODE, TRANSCRIPT_MODE, VIEW_CONTROLS_MODE } from "./lib/ui_state";
import MascotShareView from "./components/MascotShareView.jsx";
import { startHotkeys } from "./lib/hotkeys";
import { wakeWord } from "./lib/wake_word";
import { heartbeatCall } from "./lib/heartbeat_call";
import { heartbeatNotify, notifyState } from "./lib/heartbeat_notify";
import { homework, homeworkState } from "./lib/homework";
import { startTranscriptOwner } from "./services/transcript_sync";
import { useReactive } from "./lib/reactive";
import { _t, i18nState } from "./lib/i18n";
import { rpc } from "./lib/rpc";

// Windows that only drive another page: they never own a call or an avatar.
const CONTROLS_WINDOW = MASCOT_SETTINGS_MODE || MASCOT_SHARE_MODE || VIEW_CONTROLS_MODE;

const TABS = [
    { id: "voice", label: "Voice", icon: "fa-microphone" },
    { id: "chat", label: "Chat", icon: "fa-comments" },
    { id: "history", label: "History", icon: "fa-history" },
    { id: "companions", label: "Companions", icon: "fa-users" },
    { id: "avatars", label: "Avatars", icon: "fa-user-circle-o" },
    { id: "homework", label: "Homework", icon: "fa-pencil-square-o" },
    { id: "games", label: "Games", icon: "fa-gamepad" },
    { id: "settings", label: "Settings", icon: "fa-cog" },
];

// `pendingTab` value for "the desktop shell's X button" — the leave prompt
// resolves by closing the window instead of switching tabs.
const CLOSE_WINDOW = "__close__";

export default function App() {
    const [tab, setTab] = useState("voice");
    // Odoo-style unsaved-changes guard. `pendingTab` holds the tab we're
    // trying to reach while the leave prompt is open.
    const [pendingTab, setPendingTab] = useState(null);
    const [leaveSaving, setLeaveSaving] = useState(false);
    const guard = useReactive(unsavedGuard);
    const ui = useReactive(uiState);

    // Guarded navigation: switch immediately when clean, otherwise open the
    // Save / Discard / Cancel prompt and defer the switch to its resolution.
    const requestTab = (next) => {
        if (!next || next === tab) return;
        if (unsavedGuard.dirty) setPendingTab(next);
        else setTab(next);
    };

    const resolveLeave = async (action) => {
        if (action === "cancel") { setPendingTab(null); return; }
        const handlers = getUnsavedHandlers();
        if (action === "save") {
            setLeaveSaving(true);
            let ok = false;
            try { ok = await handlers.save?.(); } catch (e) { ok = false; }
            setLeaveSaving(false);
            if (ok === false) return;   // save failed — keep the prompt, stay put
        } else if (action === "discard") {
            try { await handlers.discard?.(); } catch (e) { /* revert best-effort */ }
        }
        clearUnsaved();
        const next = pendingTab;
        setPendingTab(null);
        if (next === CLOSE_WINDOW) window.rexclawDesktop?.closeWindow?.();
        else if (next) setTab(next);
    };

    // Browser window close: the native prompt is the only guard available
    // here (no custom Save/Discard on unload).
    useEffect(() => {
        const onBeforeUnload = (e) => {
            if (unsavedGuard.dirty) { e.preventDefault(); e.returnValue = ""; }
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, []);
    // Desktop shell: Electron cancels a beforeunload-blocked close silently,
    // so the X button looked dead while a form was dirty. The shell mirrors
    // the dirty flag and, while set, turns the X into a close-requested ping
    // that opens the same Save / Discard / Cancel prompt as the tab bar.
    useEffect(() => { window.rexclawDesktop?.setUnsaved?.(!!guard.dirty); }, [guard.dirty]);
    useEffect(() => {
        const bridge = window.rexclawDesktop;
        if (!bridge?.onCloseRequested) return;
        bridge.onCloseRequested(() => {
            if (unsavedGuard.dirty) setPendingTab(CLOSE_WINDOW);
            else bridge.closeWindow?.();
        });
    }, []);
    // Subscribing App to the locale makes a language switch re-render the
    // whole mounted tree in place — children aren't memoized, and nothing
    // remounts, so a live voice session survives the flip.
    useReactive(i18nState);
    // Tab handoff from the Sessions tab (Resume buttons set requestedTab).
    useEffect(() => {
        if (ui.requestedTab) {
            requestTab(ui.requestedTab);
            uiState.requestedTab = null;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ui.requestedTab]);
    // Any call-capable page (main view or mascot) mirrors its transcript to
    // /#transcript windows; mirror windows themselves stay passive — and so
    // do the mascot settings, share and Voice view controls windows, which
    // never own a call.
    useEffect(() => {
        if (!TRANSCRIPT_MODE && !CONTROLS_WINDOW) startTranscriptOwner();
    }, []);
    // Keyboard shortcuts: every page instance loads the bindings and listens.
    // The views register the handlers for the actions they own.
    useEffect(() => startHotkeys(), []);
    // Voice activation standby ("hey Eve") — the service no-ops unless the
    // feature is enabled and elects one window to hold the mic. Never a
    // controls window (the mascot's settings and share windows, the Voice
    // view's controls): each ranks level with the app window, and a call
    // one of them won would start in a page with no avatar.
    useEffect(() => { if (!CONTROLS_WINDOW) wakeWord.start(); }, []);
    // Heartbeat call mode — one elected window polls for due "call the
    // user" heartbeats and answers by starting the call.
    useEffect(() => { if (!CONTROLS_WINDOW) heartbeatCall.start(); }, []);
    useEffect(() => { if (!CONTROLS_WINDOW) heartbeatNotify.start(); }, []);
    // Homework companions set: the main window only, like the notifications.
    useEffect(() => { if (!CONTROLS_WINDOW && !MASCOT_MODE && !TRANSCRIPT_MODE) homework.start(); }, []);
    const hw = useReactive(homeworkState);
    const openHomework = hw.items.filter((h) => h.state === "open").length;
    // The tab is there once a companion can set homework, or has.
    const tabs = TABS.filter((t) => t.id !== "homework" || hw.enabled || hw.items.length || tab === "homework");
    // A desktop notification click lands on the Chat tab; TextView takes it
    // from there (and clears the request once it has opened the session).
    // Read the request at render time: `ns` is the live proxy, and TextView's
    // effect (child → runs first) has already nulled it by the time this
    // effect fires, so checking the proxy here would always skip the switch.
    const ns = useReactive(notifyState);
    const openChatReq = ns.openChat;
    useEffect(() => { if (openChatReq) requestTab("chat"); }, [openChatReq]);
    // First-run pointer: companions need either an xAI key or a voice setup
    // that runs entirely on local models, and a fresh install has no reason
    // to know either lives under Settings. Checked on load and again
    // whenever the tab changes (i.e. after leaving Settings) so the banner
    // clears itself once a key or a fully local setup is saved. Dismiss
    // lasts for the window's lifetime only.
    const [needsKey, setNeedsKey] = useState(false);
    const [keyBannerDismissed, setKeyBannerDismissed] = useState(false);
    useEffect(() => {
        if (keyBannerDismissed) return;
        let cancelled = false;
        rpc("/api/config/get", {})
            .then((cfg) => {
                // A speech-to-speech setup needs its realtime and brain stages off xAI.
                const local = (cfg.voice_setups || []).some((s) => (s.stages?.realtime ? ["realtime", "llm"]
                    : ["stt", "llm", "tts"]).every(
                    (stage) => s.stages?.[stage]?.connection && s.stages[stage].connection !== "xai"));
                if (!cancelled) setNeedsKey(!cfg.has_api_key && !cfg.xai_oauth?.signed_in && !local);
            })
            .catch(() => { /* server unreachable; the views report that themselves */ });
        return () => { cancelled = true; };
    }, [tab, keyBannerDismissed]);
    const showKeyBanner = needsKey && !keyBannerDismissed;
    // In immersive mode on the Voice tab, hide the whole header for a pure
    // full-screen avatar. Other tabs always keep their header.
    const hideHeader = ui.immersive && tab === "voice";
    // Desktop mascot overlay: the whole window IS the avatar — no tabs, no
    // header, just the pop-out view with its floating controls. (Constant
    // for the window's lifetime, so the early return can't reorder hooks.)
    if (MASCOT_MODE) {
        return (
            <div className="rx_mascot_app">
                <MascotView />
                <Toasts />
            </div>
        );
    }
    if (MASCOT_SETTINGS_MODE) {
        return (
            <>
                <MascotSettingsView />
                <Toasts />
            </>
        );
    }
    if (MASCOT_SHARE_MODE) {
        return (
            <>
                <MascotShareView />
                <Toasts />
            </>
        );
    }
    if (VIEW_CONTROLS_MODE) {
        return (
            <>
                <MascotSettingsView surface="view" />
                <Toasts />
            </>
        );
    }
    if (TRANSCRIPT_MODE) {
        return (
            <>
                <TranscriptWindowView />
                <Toasts />
            </>
        );
    }
    // Views stay mounted across tab switches (display:none) so a live voice
    // session keeps running while the user peeks at chat or settings — the
    // renderer canvas, WebSocket and mic all survive.
    return (
        <div className="rx_app">
            {!hideHeader && <nav className="rx_tabbar">
                <span className="rx_brand" title="Rexclaw Companions">
                    <img className="rx_brand_icon" src="/icons/lobster.png" alt="" /> <span className="rx_label">Rexclaw</span>
                </span>
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        className={"rx_tab" + (tab === t.id ? " is-active" : "")}
                        onClick={() => requestTab(t.id)}
                        title={_t(t.label)}
                    >
                        <i className={"fa " + t.icon} /> <span className="rx_label">{_t(t.label)}</span>
                        {t.id === "homework" && openHomework > 0 && <span className="rx_tab_badge">{openHomework}</span>}
                        {tab === t.id && guard.dirty && (
                            <span className="rx_tab_dirty" title={_t("Unsaved changes")} />
                        )}
                    </button>
                ))}
                {tab === "voice" && (
                    <button className="rx_tab rx_tab--immersive" onClick={toggleImmersive}
                            title={_t("Immersive view — hide all UI for a full-screen avatar (H · Esc to exit)")}>
                        <i className="fa fa-expand" /> <span className="rx_label">{_t("Immersive")}</span>
                    </button>
                )}
            </nav>}
            {showKeyBanner && !hideHeader && (
                <div className="rx_key_banner" role="status">
                    <i className="fa fa-key" />
                    <span>
                        {_t("Companions talk through your own xAI (Grok) account: an API key billed by usage, or your SuperGrok or X Premium subscription.")}{" "}
                        {_t("Add a key or sign in with Grok in Settings to get started - or run them on another provider or models on this computer (Settings → Models & providers).")}{" "}
                        <a href="https://console.x.ai" target="_blank" rel="noreferrer">{_t("Get a key")}</a>
                    </span>
                    {tab !== "settings" && (
                        <button className="btn btn-sm btn-light" onClick={() => requestTab("settings")}>
                            {_t("Open Settings")}
                        </button>
                    )}
                    <button className="rx_key_banner_close" onClick={() => setKeyBannerDismissed(true)} title={_t("Dismiss")}>
                        <i className="fa fa-times" />
                    </button>
                </div>
            )}
            <main className="rx_main">
                <div className="rx_view" style={{ display: tab === "voice" ? "" : "none" }}>
                    <VoiceView active={tab === "voice"} />
                </div>
                <div className="rx_view" style={{ display: tab === "chat" ? "" : "none" }}>
                    <TextView active={tab === "chat"} />
                </div>
                <div className="rx_view" style={{ display: tab === "history" ? "" : "none" }}>
                    <HistoryView active={tab === "history"} />
                </div>
                <div className="rx_view" style={{ display: tab === "companions" ? "" : "none" }}>
                    <CompanionsView active={tab === "companions"} />
                </div>
                <div className="rx_view" style={{ display: tab === "avatars" ? "" : "none" }}>
                    <AvatarsView active={tab === "avatars"} />
                </div>
                <div className="rx_view" style={{ display: tab === "homework" ? "" : "none" }}>
                    <HomeworkView active={tab === "homework"} />
                </div>
                <div className="rx_view" style={{ display: tab === "games" ? "" : "none" }}>
                    <GameIntegrationsView active={tab === "games"} />
                </div>
                <div className="rx_view" style={{ display: tab === "settings" ? "" : "none" }}>
                    <SettingsView active={tab === "settings"} />
                </div>
            </main>
            <UnsavedDialog
                open={!!pendingTab}
                saving={leaveSaving}
                onSave={() => resolveLeave("save")}
                onDiscard={() => resolveLeave("discard")}
                onCancel={() => resolveLeave("cancel")} />
            <ConfirmDialog />
            <AffectionOfferDialog />
            <Toasts />
        </div>
    );
}
