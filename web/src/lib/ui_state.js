// Cross-component UI chrome state. Kept separate from the voice service's
// reactive `state` so the app header doesn't re-render on every transcript /
// token tick — only when immersive mode actually toggles.
import { reactive } from "./reactive";
import { notification } from "./notification";
import { _t } from "./i18n";

// Mascot mode: this window was opened by the desktop shell as a frameless
// transparent always-on-top overlay (/#mascot or /#mascot-resume). Fixed for
// the window's lifetime — a reload keeps the mode (the hash stays put; only
// the -resume suffix is consumed after it triggers). Exact-match, so the
// settings window below doesn't get mistaken for the overlay.
export const MASCOT_MODE = /^#mascot(-resume)?$/.test(window.location.hash);

// Mascot settings window: a normal framed window (/#mascot-settings, opened
// from the overlay's ⚙ or the tray) holding the full set of mascot options.
export const MASCOT_SETTINGS_MODE = /^#mascot-settings/.test(window.location.hash);
// Mascot share window (/#mascot-share): the Screen / Camera panel for the
// popped-out avatar, driving the overlay page over its settings channel.
export const MASCOT_SHARE_MODE = /^#mascot-share/.test(window.location.hash);
// Voice view controls window (/#view-controls, opened from Settings →
// General): the mascot settings page again, driving the app window's Voice
// view over that view's own channel.
export const VIEW_CONTROLS_MODE = /^#view-controls/.test(window.location.hash);

// Transcript-mirror mode: a standalone window (Electron tray or a second
// browser tab on /#transcript) that mirrors the live call's transcript via
// BroadcastChannel. Like MASCOT_MODE, fixed for the window's lifetime.
export const TRANSCRIPT_MODE = /^#transcript/.test(window.location.hash);

export const uiState = reactive({
    // Immersive mode: hide the app header AND all in-canvas controls for a
    // pure full-screen avatar. Paired with the browser Fullscreen API so the
    // browser chrome goes too and native Esc exits cleanly.
    immersive: false,
    // Cross-tab handoff from the Sessions tab: requestedTab switches the app
    // tab (App consumes + clears it); pendingResume {mode, sessionId, agentId}
    // is picked up by the target Voice/Chat view, which owns the live-session
    // plumbing and resumes once it becomes active.
    requestedTab: null,
    pendingResume: null,
    // Manga Diary: pendingManga {agentId, sessionId, pageId?, scripts} asks
    // the Voice view to run the photoshoot; openMangaPage (a page id) asks
    // History → Manga to show the result.
    pendingManga: null,
    openMangaPage: null,
    // The companion standing beside a homework game (homework/Companion.jsx).
    // The Voice view owns the avatar: it loads the one asked for in
    // stageAgentId and says in stageShown whose avatar is up.
    stageAgentId: null,
    stageShown: null,
});

/** The homework game being played, for its companion to step into from a call:
 *  run(agentId, what, choice) answers like a tool, or null when the game is
 *  another companion's. */
export const homeworkHelp = { run: null };

export function exitImmersive() {
    uiState.immersive = false;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

// The how-to-exit hint: the first time each launch, not every time.
let immersiveHintShown = false;

export function toggleImmersive() {
    if (uiState.immersive) {
        exitImmersive();
        return;
    }
    uiState.immersive = true;
    if (!immersiveHintShown) {
        immersiveHintShown = true;
        notification.add(_t("Immersive view — press Esc or H to exit."), { type: "info", duration: 3000 });
    }
    // Best-effort real fullscreen; if denied, the UI is still hidden and the
    // Esc/H handlers in VoiceView still restore it.
    document.documentElement.requestFullscreen?.().catch(() => {});
}
