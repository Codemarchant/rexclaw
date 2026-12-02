// Bridge for the served web app. WebXR is compiled out of Electron
// (electron/electron#35011), so the UI needs a way to ask the shell to open
// the app in a VR-capable browser instead. Nothing else is exposed — the
// renderer stays a plain web page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rexclawDesktop", {
    // Native notification for a heartbeat that wrote to the user
    // ({title, body, agentId, sessionId}); resolves false when the OS has
    // no notification support. A click comes back through onOpenChat with
    // the same {agentId, sessionId} after the shell has raised the window.
    notify: (payload) => ipcRenderer.invoke("notify", payload || {}),
    onOpenChat: (cb) => {
        ipcRenderer.removeAllListeners("open-companion-chat");
        ipcRenderer.on("open-companion-chat", (event, payload) => cb(payload));
    },
    // True when the machine can actually present VR: an active OpenXR
    // runtime is registered AND a WebXR-capable browser is installed.
    vrAvailable: () => ipcRenderer.invoke("vr-available"),
    // Resolves with the browser used ("chrome.exe" / "msedge.exe" /
    // "external" for the default-browser fallback).
    openVR: () => ipcRenderer.invoke("open-vr-handoff"),
    // Headset access: {enabled, external, url, error?}. Toggling restarts
    // the bundled server (HTTPS + LAN bind) and reloads the window.
    headsetInfo: () => ipcRenderer.invoke("headset-info"),
    headsetToggle: () => ipcRenderer.invoke("headset-toggle"),
    // Desktop mascot: pop the avatar out into a small frameless transparent
    // always-on-top window (loads /#mascot in a second BrowserWindow and
    // hides this one). resume:true → the mascot page auto-resumes the
    // session the caller just ended.
    openMascot: (opts) => ipcRenderer.invoke("mascot-open", opts || {}),
    // Screen-share handoff across pop-out/in: the leaving window sets the
    // flag when its share is armed; the arriving window takes it (once) and
    // silently re-arms the same source. take resolves {id, audio} or null.
    shareHandoffSet: () => ipcRenderer.invoke("share-handoff-set"),
    shareHandoffTake: () => ipcRenderer.invoke("share-handoff-take"),
    // Called FROM the mascot window: restore the main window (telling it
    // whether to resume the call) and close this one.
    closeMascot: (opts) => ipcRenderer.invoke("mascot-close", opts || {}),
    setMascotPin: (flag) => ipcRenderer.invoke("mascot-pin", !!flag),
    setMascotSize: (size) => ipcRenderer.invoke("mascot-size", size || {}),
    // Right-click menu: the tray's items, popped over the mascot.
    mascotMenu: () => ipcRenderer.invoke("mascot-menu"),
    // Ghost mode: while on, the shell streams global cursor positions
    // (window-relative) and the page decides per-region/per-pixel whether
    // the window should ignore mouse events.
    setMascotGhost: (on) => ipcRenderer.invoke("mascot-ghost", !!on),
    setMascotIgnoreMouse: (on) => ipcRenderer.invoke("mascot-ignore-mouse", !!on),
    // Gaze cursor-follow: asks the shell for the same cursor stream ghost
    // mode uses (with or without ghost being on); the page feeds it to the
    // avatar renderer so the eyes/head track the desktop cursor.
    setMascotCursorFollow: (on) => ipcRenderer.invoke("mascot-cursor-follow", !!on),
    // Hover watch: the shell reports the cursor entering/leaving the window
    // (on change), the reliable exit for hiding the controls island.
    setMascotHoverWatch: (on) => ipcRenderer.invoke("mascot-hover-watch", !!on),
    onMascotHover: (cb) => {
        ipcRenderer.removeAllListeners("mascot-hover");
        ipcRenderer.on("mascot-hover", (event, inside) => cb(!!inside));
    },
    // Grab-the-character dragging: origin fetch + absolute position stream +
    // end (restores the non-resizable lock the drag temporarily lifts).
    mascotDragStart: () => ipcRenderer.invoke("mascot-drag-start"),
    mascotDragMove: (pos) => ipcRenderer.invoke("mascot-drag-move", pos || {}),
    mascotDragEnd: () => ipcRenderer.invoke("mascot-drag-end"),
    // Roam mode: the overlay takes the display's work area (roamStart
    // resolves its size) and gives it back (roamStop). While it roams the
    // shell pushes the other windows' rectangles + idle time (onRoamEnv)
    // and a new area after a display change (onRoamArea); roamCapture is
    // one still of the screen for the screen-aware tricks (null where it
    // would need a prompt). setRoamPref mirrors the toggle for the tray.
    roamStart: () => ipcRenderer.invoke("roam-start"),
    roamStop: () => ipcRenderer.invoke("roam-stop"),
    roamCapture: () => ipcRenderer.invoke("roam-capture"),
    // The next getDisplayMedia gets system audio without the picker (Windows).
    roamAudioArm: () => ipcRenderer.invoke("roam-audio-arm"),
    setRoamPref: (on) => ipcRenderer.invoke("roam-pref", !!on),
    onRoamEnv: (cb) => {
        ipcRenderer.removeAllListeners("roam-env");
        ipcRenderer.on("roam-env", (event, env) => cb(env));
    },
    onRoamArea: (cb) => {
        ipcRenderer.removeAllListeners("roam-area");
        ipcRenderer.on("roam-area", (event, area) => cb(area));
    },
    // Snap the overlay to a corner of its current display, or send it to the
    // next monitor (keeping the corner it sits in).
    alignMascot: (corner) => ipcRenderer.invoke("mascot-align", corner),
    mascotNextDisplay: () => ipcRenderer.invoke("mascot-next-display"),
    // "Hide avatar between calls": setting get/set + push, and the raw
    // window visibility call the mascot page drives from its call state.
    mascotHideIdle: () => ipcRenderer.invoke("mascot-hide-idle-get"),
    setMascotHideIdle: (flag) => ipcRenderer.invoke("mascot-hide-idle-set", !!flag),
    onMascotHideIdle: (cb) => {
        ipcRenderer.removeAllListeners("mascot-hide-idle");
        ipcRenderer.on("mascot-hide-idle", (event, flag) => cb(flag));
    },
    setMascotVisible: (on) => ipcRenderer.invoke("mascot-visible", !!on),
    // Tray "Hide avatar controls" pin — initial value, setter, change pushes.
    mascotControlsHidden: () => ipcRenderer.invoke("mascot-controls-hidden"),
    setMascotControlsHidden: (flag) => ipcRenderer.invoke("mascot-controls-hidden-set", !!flag),
    // "Open in mascot mode": open straight into the desktop overlay at launch.
    startupMascot: () => ipcRenderer.invoke("startup-mascot-get"),
    setStartupMascot: (flag) => ipcRenderer.invoke("startup-mascot-set", !!flag),
    onStartupMascot: (cb) => {
        ipcRenderer.removeAllListeners("startup-mascot");
        ipcRenderer.on("startup-mascot", (event, flag) => cb(flag));
    },
    // "Launch at login": {supported, enabled, error?} — OS login item for
    // this executable (Windows/macOS; supported:false elsewhere).
    launchAtLogin: () => ipcRenderer.invoke("launch-at-login-get"),
    setLaunchAtLogin: (flag) => ipcRenderer.invoke("launch-at-login-set", !!flag),
    // In-app updates: {supported, checkAtLaunch}. supported is true only in
    // a copy made by the Windows installer. checkForUpdates answers with the
    // shell's own dialogs.
    updateInfo: () => ipcRenderer.invoke("update-info"),
    setUpdateCheckAtLaunch: (flag) => ipcRenderer.invoke("update-check-at-launch-set", !!flag),
    checkForUpdates: () => ipcRenderer.invoke("update-check"),
    // Mascot settings window (/#mascot-settings): the island's ⚙ and the
    // tray both open it here — the shell owns window creation.
    openMascotSettings: () => ipcRenderer.invoke("mascot-settings-open"),
    // Mascot share window (/#mascot-share): the Screen / Camera panel for
    // mascot mode, opened from the island's share button or the settings
    // window.
    openMascotShare: () => ipcRenderer.invoke("mascot-share-open"),
    // Voice view controls window (/#view-controls): the app window's Voice
    // view driven from a window of its own, opened from Settings → General.
    // mascotOpen tells that view whether the avatar is popped out instead,
    // when it leaves the answering to the mascot.
    openViewControls: () => ipcRenderer.invoke("view-controls-open"),
    mascotOpen: () => ipcRenderer.invoke("mascot-is-open"),
    // Stream captions window (/#captions, comes with the mascot): {shown,
    // locked} get + setters + change pushes; captionsResize is the window's
    // own corner grip ({width, height}).
    captionsPrefs: () => ipcRenderer.invoke("captions-prefs-get"),
    setCaptionsShown: (flag) => ipcRenderer.invoke("captions-shown-set", !!flag),
    setCaptionsLocked: (flag) => ipcRenderer.invoke("captions-locked-set", !!flag),
    captionsResize: (size) => ipcRenderer.invoke("captions-resize", size || {}),
    onCaptionsPrefs: (cb) => {
        ipcRenderer.removeAllListeners("captions-prefs");
        ipcRenderer.on("captions-prefs", (event, prefs) => cb(prefs));
    },
    // point_at_screen: rings over the shared screen around {left, top,
    // right, bottom, label} boxes (fractions of the screen) for holdMs.
    // Resolves {shown, look}: look = the first ring's centre relative to
    // this window, in CSS px, for the avatar's gaze.
    showScreenPoints: (opts) => ipcRenderer.invoke("screen-points", opts || {}),
    // Per-window "always on top" pin (transcript + mascot settings windows).
    // get resolves null in windows that have no pin — hide the button then.
    windowPin: () => ipcRenderer.invoke("window-pin-get"),
    setWindowPin: (flag) => ipcRenderer.invoke("window-pin-set", !!flag),
    // Hotkeys. setGlobalHotkeys replaces the OS-wide registration wholesale
    // ([{action, accelerator}]) and resolves {registered, failed};
    // runHotkeyAction asks the shell to perform the actions it owns (window
    // placement, the pop-out handoff, the transcript window); onHotkeyAction
    // receives the ones this window should perform.
    setGlobalHotkeys: (list) => ipcRenderer.invoke("set-global-hotkeys", list || []),
    runHotkeyAction: (action) => ipcRenderer.invoke("run-hotkey-action", action),
    onHotkeyAction: (cb) => {
        ipcRenderer.removeAllListeners("hotkey-action");
        ipcRenderer.on("hotkey-action", (event, action) => cb(action));
    },
    onMascotControlsHidden: (cb) => {
        ipcRenderer.removeAllListeners("mascot-controls-hidden");
        ipcRenderer.on("mascot-controls-hidden", (event, flag) => cb(flag));
    },
    // Unsaved-changes guard: the page reports its dirty state, the shell
    // turns the X button into a close-requested ping while dirty, and the
    // page closes for real once its Save / Discard prompt resolves.
    setUnsaved: (dirty) => ipcRenderer.invoke("window-unsaved", !!dirty),
    onCloseRequested: (cb) => {
        ipcRenderer.removeAllListeners("close-requested");
        ipcRenderer.on("close-requested", () => cb());
    },
    closeWindow: () => ipcRenderer.invoke("window-close"),
    // Push channels. Re-registering replaces the previous callback (single
    // subscriber — survives React remounts/HMR).
    onMascotReturned: (cb) => {
        ipcRenderer.removeAllListeners("mascot-returned");
        ipcRenderer.on("mascot-returned", (event, data) => cb(data));
    },
    onMascotCursor: (cb) => {
        ipcRenderer.removeAllListeners("mascot-cursor");
        ipcRenderer.on("mascot-cursor", (event, data) => cb(data));
    },
    onMascotPopoutRequest: (cb) => {
        ipcRenderer.removeAllListeners("mascot-popout-request");
        ipcRenderer.on("mascot-popout-request", () => cb());
    },
    onMascotPopbackRequest: (cb) => {
        ipcRenderer.removeAllListeners("mascot-popback-request");
        ipcRenderer.on("mascot-popback-request", () => cb());
    },
});
