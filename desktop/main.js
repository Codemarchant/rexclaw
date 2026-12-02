// Rexclaw desktop shell — Electron wrapper around the FastAPI server.
//
// What it does:
//   1. Finds a Python interpreter (bundled runtime when packaged, else the
//      repo .venv, else PATH) and spawns `python -m uvicorn server.main:app`.
//   2. Polls the server until it answers, then opens a BrowserWindow on it.
//   3. Grants microphone/media permissions (voice mode needs getUserMedia),
//      routes external links to the system browser, and kills the server
//      when the last window closes.
//
// Dev:  cd desktop && npm install && npm start
// If a rexclaw server is already running on the default port (run.sh, PyCharm,
// Docker), the shell attaches to it instead of spawning a second one — handy
// for developing the wrapper against a live session.
const { app, BrowserWindow, Menu, Notification, Tray, dialog, globalShortcut, ipcMain,
        nativeImage, session, shell, systemPreferences } = require("electron");
const { execFile, execFileSync, spawn } = require("child_process");
const { startWindowFeed } = require("./roam_windows");
const { createUpdater } = require("./updater");
const http = require("http");
const https = require("https");
const net = require("net");
const os = require("os");
const path = require("path");
const fs = require("fs");

const REPO_ROOT = path.join(__dirname, "..");
const DEFAULT_PORT = parseInt(process.env.REXCLAW_PORT || "8990", 10);
// Windows attributes toasts by Application User Model ID. Same value as
// package.json build.appId so an installed build and the zip agree.
const APP_USER_MODEL_ID = "com.codemarchant.rexclaw";
const STARTUP_TIMEOUT_MS = 30000;

// The app is a realtime three.js scene — make sure Chromium actually uses the
// GPU. ignore-gpu-blocklist rescues setups Chromium is over-cautious about;
// the rasterization/zero-copy switches move 2D compositing off the CPU too.
// (If the GPU process still fails — e.g. under WSLg — Chromium falls back to
// software rendering, which is exactly the "avatars jitter" symptom; launch
// from native Windows/macOS/Linux in that case.)
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");

let serverProc = null;   // child_process we own (null when attached to external)
let serverPort = DEFAULT_PORT;   // resolved by ensureServer(); VR handoff needs it
let serverScheme = "http";       // https when headset access is on
let externalServer = false;      // attached to a server we didn't spawn
let headsetAccess = false;       // persisted toggle: HTTPS + LAN bind for headset browsers
let restartInFlight = false;     // toggle restart underway — child exits are ours to handle
let mainWindow = null;
let mascotWindow = null;         // pop-out avatar overlay (frameless, transparent)
let mascotPinned = true;         // page's always-on-top toggle, mirrored shell-side
let mascotSettingsWindow = null; // mascot settings (normal window)
let mascotShareWindow = null;    // mascot screen/camera share panel (normal window)
let viewControlsWindow = null;   // the Voice view's controls window (normal window)
let transcriptWindow = null;     // pop-out transcript mirror (normal window)
let captionsWindow = null;       // stream captions strip that comes with the mascot (transparent)
let tray = null;
let updater = null;              // in-app updates; null unless the installer put this copy in place
let cursorTimer = null;         // mascot cursor feed interval (ghost / cursor-follow)
let cursorFeedGhost = false;     // ghost mode on (page-owned; shell mirrors for the feed)
let cursorFeedFollow = false;    // page wants the feed for gaze cursor-follow
let roamState = null;            // mascot roaming the desktop: {prevBounds, displayId, stopFeed, ...}
let mascotRoamPref = false;      // the page's "Roam the desktop" toggle, mirrored for the tray
let quitting = false;
let hotkeyAccelerators = [];     // accelerators currently held OS-wide

// ---------------------------------------------------------------------------
// Shell settings (persisted under userData)
// ---------------------------------------------------------------------------

function settingsPath() {
    return path.join(app.getPath("userData"), "shell-settings.json");
}

function loadSettings() {
    try { return JSON.parse(fs.readFileSync(settingsPath(), "utf8")); } catch (e) { return {}; }
}

function saveSettings(patch) {
    try {
        const merged = { ...loadSettings(), ...patch };
        fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
        fs.writeFileSync(settingsPath(), JSON.stringify(merged, null, 2));
    } catch (e) {
        console.error("[desktop] settings save failed:", e);
    }
}

// ---------------------------------------------------------------------------
// Python + server management
// ---------------------------------------------------------------------------

/** Resolve the interpreter that runs the server, in preference order:
 *  REXCLAW_PYTHON env → bundled runtime (packaged app) → repo .venv → PATH. */
function resolvePython() {
    if (process.env.REXCLAW_PYTHON) return process.env.REXCLAW_PYTHON;
    const candidates = [];
    if (app.isPackaged) {
        // Phase-2 packaging drops an embedded runtime into resources/python
        // (see electron-builder extraResources in package.json).
        candidates.push(
            path.join(process.resourcesPath, "python",
                      process.platform === "win32" ? "python.exe" : "bin/python3"),
        );
    }
    candidates.push(
        path.join(REPO_ROOT, ".venv",
                  process.platform === "win32" ? "Scripts\\python.exe" : "bin/python"),
    );
    for (const c of candidates) {
        if (fs.existsSync(c)) return c;
    }
    // Last resort: whatever `python` is on PATH. spawn() will surface ENOENT.
    return process.platform === "win32" ? "python" : "python3";
}

/** macOS apps started from Finder or the Dock inherit launchd's minimal PATH
 *  (/usr/bin:/bin:/usr/sbin:/sbin), not the user's shell PATH — so the
 *  server's tool lookups (the grok CLI for local tasks, Homebrew binaries)
 *  would come up empty. Adopt the login shell's PATH once, before the server
 *  spawns; a terminal launch (npm start) already has it and is left alone. */
function adoptLoginShellPath() {
    if (process.platform !== "darwin" || !app.isPackaged) return;
    try {
        const out = execFileSync(
            process.env.SHELL || "/bin/zsh",
            ["-ilc", 'printf "__REXCLAW_PATH__%s__REXCLAW_PATH__" "$PATH"'],
            { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] },
        );
        const m = out.match(/__REXCLAW_PATH__(.*)__REXCLAW_PATH__/);
        if (m && m[1]) process.env.PATH = m[1];
    } catch (e) {
        console.warn("[desktop] could not read the login shell PATH:", e.message);
    }
}

/** Server working directory: the repo in dev, the bundled tree when packaged. */
function serverCwd() {
    return app.isPackaged ? path.join(process.resourcesPath, "app-server") : REPO_ROOT;
}

function probe(port, timeoutMs = 1500, scheme = "http") {
    // Resolves with the response body of GET / (or rejects) — used both for
    // "is something on this port" and "is that something rexclaw".
    return new Promise((resolve, reject) => {
        const mod = scheme === "https" ? https : http;
        const opts = { host: "127.0.0.1", port, path: "/", timeout: timeoutMs };
        // Headset access serves the app's own self-signed cert.
        if (scheme === "https") opts.rejectUnauthorized = false;
        const req = mod.get(opts, (res) => {
            let body = "";
            res.on("data", (d) => { body += d; if (body.length > 65536) req.destroy(); });
            res.on("end", () => resolve({ status: res.statusCode, body }));
        });
        req.on("timeout", () => { req.destroy(new Error("timeout")); });
        req.on("error", reject);
    });
}

function findFreePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.on("error", reject);
        srv.listen(0, "127.0.0.1", () => {
            const { port } = srv.address();
            srv.close(() => resolve(port));
        });
    });
}

function spawnServer(python, port) {
    const env = {
        ...process.env,
        REXCLAW_NO_BROWSER: "1",
        // The server watches this PID and exits when the shell dies, so a
        // crashed Electron never leaves an orphaned python.exe behind
        // (Steam would keep showing the app as "Running").
        REXCLAW_PARENT_PID: String(process.pid),
        // Never write __pycache__ into the bundled server tree. The install
        // dir (Steam depot, unzipped folder) should stay exactly as shipped.
        PYTHONDONTWRITEBYTECODE: "1",
    };
    if (headsetAccess) {
        // HTTPS + LAN bind so a headset browser on the same WiFi can
        // connect (WebXR/mic need a secure origin). The server generates
        // its self-signed cert under the data dir.
        env.REXCLAW_SSL = "1";
        env.REXCLAW_HOST = "0.0.0.0";
    }
    if (app.isPackaged) {
        // Keep user state out of the install dir: DB, uploads and avatar
        // packs live under the OS per-user app-data folder.
        env.REXCLAW_DATA_DIR = env.REXCLAW_DATA_DIR
            || path.join(app.getPath("userData"), "data");
    }
    // Headset mode goes through server.main (it resolves/generates the TLS
    // cert itself; the uvicorn CLI doesn't read the REXCLAW_SSL vars).
    const args = headsetAccess
        ? ["-m", "server.main"]
        : ["-m", "uvicorn", "server.main:app", "--host", "127.0.0.1", "--port", String(port)];
    if (headsetAccess) env.REXCLAW_PORT = String(port);
    const proc = spawn(
        python,
        args,
        { cwd: serverCwd(), env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    proc.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
    proc.stderr.on("data", (d) => process.stderr.write(`[server] ${d}`));
    proc.on("exit", (code, signal) => {
        // restartInFlight: the headset toggle owns this exit — its rollback
        // reports failures; the crash dialog would quit the app mid-recovery.
        const expected = quitting || restartInFlight || signal === "SIGTERM";
        serverProc = null;
        if (!expected) {
            dialog.showErrorBox(
                "Rexclaw server stopped",
                `The backend exited unexpectedly (code ${code}). Check the terminal output; ` +
                `common causes are missing Python dependencies (run run.sh / run.bat once) ` +
                `or another process taking the port.`,
            );
            app.quit();
        }
    });
    return proc;
}

async function waitUntilReady(port) {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (quitting) throw new Error("quit during startup");
        // Fail fast when the child we're waiting on already died (e.g. a
        // bad config) instead of polling out the full timeout.
        if (!externalServer && serverProc === null) {
            throw new Error("server exited during startup — check the terminal output");
        }
        try {
            const { status } = await probe(port, 1500, serverScheme);
            if (status && status < 500) return;
        } catch (e) { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`server did not answer on port ${port} within ${STARTUP_TIMEOUT_MS / 1000}s`);
}

/** Attach to an already-running rexclaw on the default port, else spawn our
 *  own (on the default port when free, otherwise on an ephemeral one). */
async function ensureServer() {
    // A dev server may be serving either protocol (REXCLAW_SSL) — probe both.
    for (const scheme of ["http", "https"]) {
        try {
            const { body } = await probe(DEFAULT_PORT, 1500, scheme);
            if (/rexclaw/i.test(body || "")) {
                console.log(`[desktop] attaching to existing ${scheme} server on :${DEFAULT_PORT}`);
                externalServer = true;
                serverScheme = scheme;
                return DEFAULT_PORT;
            }
            console.warn(`[desktop] port ${DEFAULT_PORT} is taken by something else — using a free port`);
            break;
        } catch (e) { /* nothing speaking this protocol on the default port */ }
    }
    serverScheme = headsetAccess ? "https" : "http";

    let port = DEFAULT_PORT;
    try {
        await probe(DEFAULT_PORT);
        port = await findFreePort();   // default port occupied by a non-rexclaw app
    } catch (e) { /* default port free — use it so PWA installs keep one origin */ }

    const python = resolvePython();
    console.log(`[desktop] starting server: ${python} (port ${port})`);
    serverProc = spawnServer(python, port);
    await waitUntilReady(port);
    return port;
}

function stopServer() {
    if (serverProc) {
        try { serverProc.kill("SIGTERM"); } catch (e) { /* already gone */ }
        serverProc = null;
    }
}

/** Before an update installs (Windows only): end the server and anything it
 *  started, and resolve once the server process has exited. The installer
 *  closes Rexclaw.exe by itself but knows nothing of the bundled python.exe,
 *  and it cannot replace a file that is still running. */
function stopServerForUpdate(timeoutMs = 5000) {
    quitting = true;   // this exit is ours: no "server stopped" dialog
    const proc = serverProc;
    serverProc = null;
    return new Promise((resolve) => {
        if (!proc || proc.exitCode !== null || proc.signalCode !== null) return resolve();
        const giveUp = setTimeout(resolve, timeoutMs);
        proc.once("exit", () => { clearTimeout(giveUp); resolve(); });
        execFile("taskkill", ["/pid", String(proc.pid), "/t", "/f"], { windowsHide: true }, () => {});
    });
}

// ---------------------------------------------------------------------------
// VR handoff
// ---------------------------------------------------------------------------
// WebXR is compiled out of Electron (checkout_webxr off in DEPS →
// enable_vr=false; electron/electron#35011), so the shell can never present
// an immersive session itself. "Enter VR" in the UI instead opens the same
// origin in a real Chromium browser in --app mode: a chromeless standalone
// window with full WebXR over whatever OpenXR runtime is active (SteamVR,
// VDXR/Virtual Desktop, Oculus). Same server, same session data.

/** Read a string value from the Windows registry via reg.exe (no native
 *  deps). Resolves null when the key/value doesn't exist. Pass no valueName
 *  to read the key's default value. */
function regQuery(key, valueName) {
    return new Promise((resolve) => {
        execFile("reg", ["query", key, ...(valueName ? ["/v", valueName] : ["/ve"])],
                 { windowsHide: true }, (err, stdout) => {
            if (err || !stdout) return resolve(null);
            const m = stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+)/);
            resolve(m ? m[1].trim().replace(/^"|"$/g, "") : null);
        });
    });
}

/** First installed Chromium browser that can run WebXR. Chrome is preferred
 *  (broadest runtime support), Edge is the ships-with-Windows guarantee.
 *  Resolution goes through the App Paths registry — the mechanism installers
 *  use to register an executable's real location, wherever it was installed
 *  (HKCU covers per-user installs) — with the conventional paths only as a
 *  fallback for unregistered copies. Desktop WebXR is OpenXR-on-Windows
 *  only, so other platforms return null and the caller falls back to the
 *  default browser. */
async function findVRBrowser() {
    if (process.platform !== "win32") return null;
    for (const exe of ["chrome.exe", "msedge.exe"]) {
        for (const hive of ["HKCU", "HKLM"]) {
            const p = await regQuery(
                `${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`);
            if (p && fs.existsSync(p)) return p;
        }
    }
    const pf = process.env["ProgramFiles"] || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const candidates = [
        path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
        path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
        process.env.LOCALAPPDATA
            ? path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe")
            : null,
        path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
        path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
    ];
    return candidates.filter(Boolean).find((c) => fs.existsSync(c)) || null;
}

/** True when an OpenXR runtime (SteamVR, VDXR/Virtual Desktop, Oculus, …)
 *  is registered as active — without one, desktop WebXR has no headset to
 *  present to and the handoff button would be a dead end. */
async function hasOpenXRRuntime() {
    if (process.platform !== "win32") return false;
    const manifest = await regQuery("HKLM\\SOFTWARE\\Khronos\\OpenXR\\1", "ActiveRuntime");
    return !!(manifest && fs.existsSync(manifest));
}

// The UI shows its VR button only when this resolves true — mirrors the
// browser behaviour of probing isSessionSupported() before offering VR.
ipcMain.handle("vr-available", async () => {
    return (await hasOpenXRRuntime()) && !!(await findVRBrowser());
});

ipcMain.handle("open-vr-handoff", async () => {
    // #vr tells the page to auto-enter the immersive session once the
    // avatar is up; the presentation-gesture switch lets that happen
    // without a click (if a future Chrome drops the switch, the auto-enter
    // fails quietly and the in-page VR button still works).
    const url = `${serverScheme}://127.0.0.1:${serverPort}/#vr`;
    const browser = await findVRBrowser();
    if (browser) {
        console.log(`[desktop] VR handoff → ${browser}`);
        const proc = spawn(
            browser,
            ["--disable-gesture-requirement-for-presentation", `--app=${url}`],
            { detached: true, stdio: "ignore" },
        );
        proc.unref();
        return path.basename(browser);
    }
    // No Chromium browser found — a default-browser tab still beats nothing.
    shell.openExternal(url);
    return "external";
});

// ---------------------------------------------------------------------------
// Headset access (HTTPS + LAN bind so a headset browser can connect)
// ---------------------------------------------------------------------------

/** The LAN address a headset would dial — prefer the classic home ranges so
 *  virtual adapters (Hyper-V, VPN) don't win. Best-effort; null when offline. */
function lanIP() {
    const addrs = [];
    for (const ifaces of Object.values(os.networkInterfaces())) {
        for (const i of ifaces || []) {
            if (i.family === "IPv4" && !i.internal && !i.address.startsWith("169.254.")) {
                addrs.push(i.address);
            }
        }
    }
    return addrs.find((a) => a.startsWith("192.168."))
        || addrs.find((a) => a.startsWith("10."))
        || addrs[0] || null;
}

function headsetInfo() {
    const ip = lanIP();
    return {
        enabled: headsetAccess,
        external: externalServer,
        url: headsetAccess && ip ? `https://${ip}:${serverPort}/` : null,
    };
}

ipcMain.handle("headset-info", () => headsetInfo());

ipcMain.handle("headset-toggle", async () => {
    if (externalServer) {
        return { ...headsetInfo(),
                 error: "The server is running outside the app — set REXCLAW_SSL/REXCLAW_HOST there instead." };
    }
    const previous = headsetAccess;
    headsetAccess = !headsetAccess;
    try {
        await restartServer();
        saveSettings({ headsetAccess });
    } catch (err) {
        // Roll back so a failed HTTPS start doesn't strand the app.
        headsetAccess = previous;
        try { await restartServer(); } catch (e2) { /* reported below either way */ }
        return { ...headsetInfo(), error: `Could not switch modes: ${err.message}` };
    }
    if (mainWindow) mainWindow.loadURL(`${serverScheme}://127.0.0.1:${serverPort}/`);
    return headsetInfo();
});

/** Kill the owned server and resolve once it has actually exited — spawning
 *  the replacement before the old process releases the port makes uvicorn
 *  die with a bind error (exit code 3). */
function stopServerAndWait(timeoutMs = 5000) {
    return new Promise((resolve) => {
        const proc = serverProc;
        if (!proc) return resolve();
        const hardKill = setTimeout(() => {
            try { proc.kill("SIGKILL"); } catch (e) { /* already gone */ }
        }, timeoutMs);
        proc.once("exit", () => { clearTimeout(hardKill); resolve(); });
        try { proc.kill("SIGTERM"); } catch (e) { clearTimeout(hardKill); resolve(); }
    });
}

async function restartServer() {
    restartInFlight = true;
    try {
        await stopServerAndWait();
        // Small grace so the OS finishes releasing the listener.
        await new Promise((r) => setTimeout(r, 300));
        serverScheme = headsetAccess ? "https" : "http";
        serverProc = spawnServer(resolvePython(), serverPort);
        await waitUntilReady(serverPort);
    } finally {
        restartInFlight = false;
    }
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

/** `show:false` is the "open in mascot mode" boot: the app window still
 *  exists (it owns the pop-back destination, and closing every window quits
 *  the app) — it just never appears. */
function createWindow(port, { show = true } = {}) {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 860,
        minWidth: 720,
        minHeight: 520,
        show,
        title: "Rexclaw Companions",
        backgroundColor: "#0f172a",
        autoHideMenuBar: true,
        webPreferences: {
            // The UI is the served web app — no Node access in the renderer;
            // the preload exposes only the VR handoff bridge.
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            // Chromium's spellchecker: native on macOS, Hunspell for the OS
            // language on Windows/Linux (dictionary fetched once from
            // Google's CDN; no typed text leaves the machine). Suggestions
            // live in the right-click menu below.
            spellcheck: true,
            // Keep the render loop (and a live voice call) at full rate even
            // when the window loses focus.
            backgroundThrottling: false,
        },
    });

    // Diagnosis aid: REXCLAW_GPU_INFO=1 opens Chromium's GPU status page in a
    // second window. "Graphics Feature Status" should be all green
    // (Hardware accelerated); "Software only" entries explain avatar jitter.
    if (process.env.REXCLAW_GPU_INFO === "1") {
        const gpuWin = new BrowserWindow({ width: 900, height: 700, title: "GPU status" });
        gpuWin.loadURL("chrome://gpu");
    }

    // Voice mode needs the microphone; fullscreen is used by immersive view;
    // pointer lock is the mini-games' free-look mouse.
    // Everything else is denied — the app has no use for geolocation etc.
    const ses = mainWindow.webContents.session;
    const allowed = ["media", "fullscreen", "clipboard-sanitized-write", "pointerLock"];
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
        if (!allowed.includes(permission)) return callback(false);
        // macOS gates the mic and camera per app on top of Chromium's own
        // permission: settle the OS grant first (it prompts once, with the
        // Info.plist usage strings), so a refusal reaches the page as its
        // usual NotAllowedError.
        if (permission === "media" && process.platform === "darwin") {
            macMediaAccess(details && details.mediaTypes).then(callback, () => callback(false));
            return;
        }
        callback(true);
    });
    ses.setPermissionCheckHandler((wc, permission) => {
        return allowed.includes(permission);
    });

    // target=_blank / external links (x.ai, GitHub, …) → system browser.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return { action: "allow" };
        shell.openExternal(url);
        return { action: "deny" };
    });

    // X button while a form holds unsaved edits: the page's beforeunload
    // would cancel the close SILENTLY (Electron shows no prompt, unlike a
    // browser), which reads as a dead button. Hand it to the page's own
    // Save / Discard / Cancel dialog instead — it calls window-close once
    // resolved. Tray Quit (quitting) and that forced close pass straight
    // through.
    mainWindow.on("close", (e) => {
        if (quitting || mainCloseForced || !mainUnsaved) return;
        e.preventDefault();
        mainWindow.webContents.send("close-requested");
    });
    mainWindow.on("closed", () => { mainWindow = null; mainUnsaved = false; mainCloseForced = false; });
    mainWindow.loadURL(`${serverScheme}://127.0.0.1:${port}/`);
}

/** macOS: ask the OS for each device a getUserMedia request wants. Resolves
 *  without a prompt once the user has answered (either way). */
async function macMediaAccess(mediaTypes) {
    const devices = { audio: "microphone", video: "camera" };
    for (const type of mediaTypes || []) {
        if (devices[type] && !(await systemPreferences.askForMediaAccess(devices[type]))) return false;
    }
    return true;
}

// Unsaved-changes guard mirror for the close interception above.
let mainUnsaved = false;
let mainCloseForced = false;

ipcMain.handle("window-unsaved", (event, dirty) => {
    if (mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents) {
        mainUnsaved = !!dirty;
    }
    return true;
});

ipcMain.handle("window-close", (event) => {
    const w = BrowserWindow.fromWebContents(event.sender);
    if (!w || w.isDestroyed()) return false;
    if (w === mainWindow) mainCloseForced = true;
    w.close();
    return true;
});

// ---------------------------------------------------------------------------
// Desktop mascot (pop-out avatar overlay)
// ---------------------------------------------------------------------------
// "Pop out" floats the avatar in a small frameless transparent always-on-top
// window — the companion stays on the desktop while the user works. The
// mascot is a second full instance of the web app (its own renderer, audio
// pipeline and realtime websocket — a live call cannot move between browser
// windows), so the handoff mirrors the VR flow: the main view ends its call
// leg first, and #mascot-resume tells the mascot page to resume the session
// server-side. Popping back in reverses it via the "mascot-returned" event.

const MASCOT_DEFAULT_SIZE = { width: 380, height: 560 };

function mascotStartBounds() {
    const { screen } = require("electron");
    const saved = loadSettings().mascotBounds || {};
    const width = Math.max(220, saved.width || MASCOT_DEFAULT_SIZE.width);
    const height = Math.max(320, saved.height || MASCOT_DEFAULT_SIZE.height);
    let x = saved.x;
    let y = saved.y;
    // A remembered position is only good while it still lands on a display
    // (monitors unplug, resolutions change) — else park at the bottom-right
    // of the primary work area, clear of the taskbar.
    const onScreen = Number.isFinite(x) && Number.isFinite(y)
        && screen.getAllDisplays().some((d) => {
            const wa = d.workArea;
            return x + width > wa.x + 40 && x < wa.x + wa.width - 40
                && y + height > wa.y + 20 && y < wa.y + wa.height - 20;
        });
    if (!onScreen) {
        const wa = screen.getPrimaryDisplay().workArea;
        x = wa.x + wa.width - width - 24;
        y = wa.y + wa.height - height - 24;
    }
    return { x: Math.round(x), y: Math.round(y), width, height };
}

function createMascotWindow(resume) {
    if (mascotWindow && !mascotWindow.isDestroyed()) {
        mascotWindow.focus();
        return;
    }
    mascotWindow = new BrowserWindow({
        ...mascotStartBounds(),
        title: "Rexclaw",
        frame: false,
        // The page paints only the avatar (see rx_mascot_mode CSS) — the
        // desktop shows through everywhere else.
        transparent: true,
        hasShadow: false,
        // Electron: native resize of a transparent window is unreliable on
        // Windows — size changes go through the mascot-size IPC instead.
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        alwaysOnTop: true,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,
            // The live call keeps running whether or not the tiny window
            // has focus.
            backgroundThrottling: false,
        },
    });
    // 'screen-saver' level keeps the mascot above fullscreen apps too.
    // The window is born pinned; the page re-applies a persisted unpin via
    // the mascot-pin IPC right after mount, which updates the mirror.
    mascotPinned = true;
    mascotWindow.setAlwaysOnTop(true, "screen-saver");
    // macOS: skipTransformProcessType keeps Rexclaw a regular app. Without
    // it this call turns the whole process into an accessory (no Dock icon
    // or menu bar) for the rest of the run, main window included. The cost:
    // the mascot no longer floats over other apps' fullscreen Spaces.
    mascotWindow.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true, skipTransformProcessType: true,
    });
    // Same policy as the main window: same-origin navigation stays in-app,
    // everything else goes to the system browser. (Permission handlers are
    // session-level and already cover this window.)
    mascotWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return { action: "allow" };
        shell.openExternal(url);
        return { action: "deny" };
    });
    // Remember where the user parked it ("move" fires continuously — debounce).
    let saveTimer = null;
    const rememberBounds = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            // Roaming fills the screen; the spot to come back to is the one
            // from before it (roamState.prevBounds).
            if (mascotWindow && !mascotWindow.isDestroyed() && !roamState) {
                saveSettings({ mascotBounds: mascotWindow.getBounds() });
            }
        }, 300);
    };
    mascotWindow.on("move", rememberBounds);
    mascotWindow.on("resize", rememberBounds);
    mascotWindow.on("closed", () => {
        clearTimeout(saveTimer);
        stopCursorFeed();
        if (roamState) saveSettings({ mascotBounds: roamState.prevBounds });
        stopRoam();
        closeCaptionsWindow();
        mascotRoamPref = false;
        mascotWindow = null;
        rebuildTrayMenu();
        // However the mascot went away (pop-back IPC, Alt+F4, crash), never
        // leave the user with no window at all.
        if (!quitting && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
            mainWindow.show();
        }
    });
    mascotWindow.loadURL(`${serverScheme}://127.0.0.1:${serverPort}/#mascot${resume ? "-resume" : ""}`);
    if (captionsPrefs().shown) createCaptionsWindow();
    rebuildTrayMenu();
}

/** Pop-out/pop-back requests from the tray are routed THROUGH the renderer
 *  that owns the live call, so it can end its leg cleanly before the window
 *  swap (the handoff protocol lives in VoiceView/MascotView). Direct window
 *  manipulation is only the no-renderer fallback. */
function requestMascotPopOut() {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("mascot-popout-request");
    } else {
        createMascotWindow(false);
    }
}

function requestMascotPopBack() {
    if (mascotWindow && !mascotWindow.isDestroyed()) {
        mascotWindow.webContents.send("mascot-popback-request");
    }
}

/** Snap the mascot to a corner of whichever display it currently occupies. */
function alignMascot(corner) {
    // A roaming companion already has the whole screen.
    if (!mascotWindow || mascotWindow.isDestroyed() || roamState) return;
    const { screen } = require("electron");
    const b = mascotWindow.getBounds();
    const wa = screen.getDisplayMatching(b).workArea;
    // Flush with the work area's edges: the face view crops the character
    // at the window's bottom edge, so any gap left the cropped body
    // floating above the taskbar.
    const x = corner.endsWith("left") ? wa.x : wa.x + wa.width - b.width;
    const y = corner.startsWith("top") ? wa.y : wa.y + wa.height - b.height;
    mascotWindow.setPosition(x, y);
}

/** Send the mascot to the next display, keeping where it sits WITHIN the
 *  work area (a bottom-right companion stays bottom-right over there). The
 *  position is carried as a fraction of the free space rather than as an
 *  offset, so it survives monitors of different sizes; the last display
 *  wraps back to the first. No-op with a single monitor. */
function moveMascotToNextDisplay() {
    if (!mascotWindow || mascotWindow.isDestroyed()) return;
    const { screen } = require("electron");
    const displays = screen.getAllDisplays();
    if (displays.length < 2) return;
    const b = mascotWindow.getBounds();
    const current = screen.getDisplayMatching(b);
    const idx = displays.findIndex((d) => d.id === current.id);
    if (roamState) {
        // Roaming moves to the next screen whole, and the page lands there
        // with a fresh entrance.
        fitRoamWindow(displays[(Math.max(0, idx) + 1) % displays.length]);
        return;
    }
    const target = displays[(Math.max(0, idx) + 1) % displays.length].workArea;
    const wa = current.workArea;
    const frac = (pos, start, span, size) => (span > size ? Math.min(1, Math.max(0, (pos - start) / (span - size))) : 0);
    const fx = frac(b.x, wa.x, wa.width, b.width);
    const fy = frac(b.y, wa.y, wa.height, b.height);
    mascotWindow.setPosition(
        Math.round(target.x + fx * Math.max(0, target.width - b.width)),
        Math.round(target.y + fy * Math.max(0, target.height - b.height)),
    );
}

/** Push a setting change to every window — the overlay applies it, and the
 *  mascot settings window keeps its checkboxes honest whichever surface
 *  (tray, hotkey, either window) flipped the value. */
function broadcastToWindows(channel, payload) {
    for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.webContents.send(channel, payload);
    }
}

/** "Hide avatar between calls": persist + push to the overlay page, which
 *  owns the actual show/hide timing (it knows the call state and lets the
 *  Ended flash play out before hiding). */
function setMascotHideIdle(flag) {
    saveSettings({ mascotHideIdle: !!flag });
    broadcastToWindows("mascot-hide-idle", !!flag);
    rebuildTrayMenu();   // its tray checkbox mirrors this
    return !!flag;
}

/** Show/hide the overlay window without closing it — the page keeps running
 *  (standby wake-listening included). showInactive: popping up on a wake
 *  phrase or an incoming call must not steal keyboard focus from whatever
 *  the user is doing. */
function setMascotVisible(on) {
    if (!mascotWindow || mascotWindow.isDestroyed()) return false;
    if (on) {
        if (!mascotWindow.isVisible()) {
            mascotWindow.showInactive();
            // Windows: the hide()/showInactive() round-trip can drop the
            // window out of its always-on-top z-order — it "shows", but
            // buried behind the app the user is working in, which for a
            // transparent overlay reads as not appearing at all (until a
            // taskbar click raises it). Re-assert from the shell-side pin
            // mirror (NOT isAlwaysOnTop(), which is unreliable right after
            // the round-trip); moveTop() raises without stealing focus, so
            // unpinned mascots still get the initial pop-up.
            if (mascotPinned) {
                mascotWindow.setAlwaysOnTop(true, "screen-saver");
            }
            mascotWindow.setVisibleOnAllWorkspaces(true, {
                visibleOnFullScreen: true, skipTransformProcessType: true,
            });
            mascotWindow.moveTop();
        }
    } else if (mascotWindow.isVisible()) {
        mascotWindow.hide();
    }
    return !!on;
}

/** Flip the "Hide avatar controls" pin from anywhere (tray, settings
 *  window, hotkey, the mascot page itself) — persist it and push it
 *  everywhere. */
function setMascotControlsHidden(hidden) {
    saveSettings({ mascotControlsHidden: !!hidden });
    broadcastToWindows("mascot-controls-hidden", !!hidden);
    rebuildTrayMenu();   // its tray checkbox mirrors this
    return !!hidden;
}

/** "Open in mascot mode on start" — same persist + broadcast shape as the
 *  two settings above. */
function setStartupMascot(flag) {
    saveSettings({ startInMascot: !!flag });
    broadcastToWindows("startup-mascot", !!flag);
    return !!flag;
}

function stopCursorFeed() {
    if (cursorTimer) { clearInterval(cursorTimer); cursorTimer = null; }
    cursorFeedGhost = false;
    cursorFeedFollow = false;
}

// Cursor feed: ghost mode and gaze cursor-follow both need global cursor
// positions from the shell — a click-through window receives no native mouse
// events at all, and cursor-follow wants the cursor even while it's outside
// the window, which no DOM event covers. ~30 Hz, window-relative DIP (== the
// page's CSS px), running only while at least one consumer is on.
function syncCursorFeed() {
    if (!cursorFeedGhost && !cursorFeedFollow) {
        if (cursorTimer) { clearInterval(cursorTimer); cursorTimer = null; }
        return;
    }
    if (cursorTimer) return;
    const { screen } = require("electron");
    cursorTimer = setInterval(() => {
        if (!mascotWindow || mascotWindow.isDestroyed()) { stopCursorFeed(); return; }
        const p = screen.getCursorScreenPoint();
        const b = mascotWindow.getBounds();
        mascotWindow.webContents.send("mascot-cursor", {
            x: p.x - b.x,
            y: p.y - b.y,
            inside: p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height,
        });
    }, 33);
}

// Hover watch: whether the cursor is over the mascot window, sent on change
// only. The page reveals its controls on DOM mouseenter, but a leave is
// often never delivered (out through the -webkit-app-region: drag handle,
// or after a window drag), so the bar would stay up; this is the exit it
// can rely on. 10 Hz is plenty under the island's 0.5 s fade-out delay.
let hoverTimer = null;
let hoverInside = null;
ipcMain.handle("mascot-hover-watch", (event, on) => {
    if (hoverTimer) { clearInterval(hoverTimer); hoverTimer = null; }
    hoverInside = null;
    if (!on || !mascotWindow || mascotWindow.isDestroyed()) return false;
    const { screen } = require("electron");
    hoverTimer = setInterval(() => {
        if (!mascotWindow || mascotWindow.isDestroyed()) { clearInterval(hoverTimer); hoverTimer = null; return; }
        const p = screen.getCursorScreenPoint();
        const b = mascotWindow.getBounds();
        const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
        if (inside === hoverInside) return;
        hoverInside = inside;
        mascotWindow.webContents.send("mascot-hover", inside);
    }, 100);
    return true;
});

// cursorFeedGhost doubles as the shell's knowledge of ghost state — the page
// calls this on every arm/disarm (including the restored-pref arm on mount).
ipcMain.handle("mascot-ghost", (event, on) => {
    if (!mascotWindow || mascotWindow.isDestroyed()) { stopCursorFeed(); return false; }
    cursorFeedGhost = !!on;
    if (!on) mascotWindow.setIgnoreMouseEvents(false);
    syncCursorFeed();
    return cursorFeedGhost;
});

// Gaze cursor-follow: same feed, independent of ghost mode (mirror of the
// ghost handler above).
ipcMain.handle("mascot-cursor-follow", (event, on) => {
    if (!mascotWindow || mascotWindow.isDestroyed()) { stopCursorFeed(); return false; }
    cursorFeedFollow = !!on;
    syncCursorFeed();
    return cursorFeedFollow;
});

ipcMain.handle("mascot-ignore-mouse", (event, on) => {
    if (mascotWindow && !mascotWindow.isDestroyed()) {
        // forward:true keeps delivering hover events to the page while
        // clicks fall through to whatever sits behind the window.
        mascotWindow.setIgnoreMouseEvents(!!on, { forward: true });
    }
    return true;
});

// Grab-the-character dragging: the renderer pointer-captures the canvas and
// streams absolute screen-coordinate targets (window origin + cursor delta).
// On fractional display scaling, repeated setPosition on a NON-RESIZABLE
// window accumulates DIP↔physical rounding error — the window grows a few
// pixels per move event (electron#10862 family). Mitigation: lift the
// resizable lock for the drag's duration and re-assert the captured size on
// every move so rounding can never compound.
let mascotDragSize = null;

ipcMain.handle("mascot-drag-start", () => {
    if (!mascotWindow || mascotWindow.isDestroyed()) return null;
    const b = mascotWindow.getBounds();
    mascotDragSize = { width: b.width, height: b.height };
    mascotWindow.setResizable(true);
    return { x: b.x, y: b.y };
});

ipcMain.handle("mascot-drag-move", (event, pos) => {
    if (!mascotWindow || mascotWindow.isDestroyed()) return false;
    const x = Math.round(Number(pos && pos.x));
    const y = Math.round(Number(pos && pos.y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const size = mascotDragSize || mascotWindow.getBounds();
    mascotWindow.setBounds({ x, y, width: size.width, height: size.height });
    return true;
});

// Tray "Hide avatar controls" — a hard pin: the island doesn't render even
// on hover (useful with ghost mode, where any UI defeats the point). Living
// in the tray means it stays reachable while every in-window control is
// hidden. Persisted, so a hidden bar stays hidden across restarts. Off by
// default: a first pop-out needs visible controls to find its way around.
const mascotControlsHidden = () => !!loadSettings().mascotControlsHidden;
ipcMain.handle("mascot-controls-hidden", () => mascotControlsHidden());

ipcMain.handle("mascot-drag-end", () => {
    if (mascotWindow && !mascotWindow.isDestroyed()) {
        if (mascotDragSize) {
            const b = mascotWindow.getBounds();
            mascotWindow.setBounds({ x: b.x, y: b.y, width: mascotDragSize.width, height: mascotDragSize.height });
        }
        mascotWindow.setResizable(false);
    }
    mascotDragSize = null;
    return true;
});

// ---------------------------------------------------------------------------
// Roaming the desktop (mascot roam mode)
// ---------------------------------------------------------------------------
// Between calls the companion can leave its little window and wander the
// whole screen: the overlay grows to the display's work area (taskbar left
// alone, so it never sits over it) and the page moves the character around
// inside it, click-through like ghost mode. The shell's part is the window
// itself, where the other apps' windows are (roam_windows.js, Windows only),
// whether the user is around (system idle time) and, for the screen-aware
// tricks, a still frame of the screen.

function roamDisplay() {
    const { screen } = require("electron");
    return screen.getAllDisplays().find((d) => d.id === roamState?.displayId)
        || screen.getDisplayMatching(mascotWindow.getBounds());
}

/** Fill `display`'s work area and tell the page where it now is. */
function fitRoamWindow(display) {
    if (!roamState || !mascotWindow || mascotWindow.isDestroyed()) return;
    roamState.displayId = display.id;
    const wa = display.workArea;
    const want = { x: wa.x, y: wa.y, width: wa.width, height: wa.height };
    mascotWindow.setResizable(true);
    mascotWindow.setBounds(want);
    // Onto a display with another scale factor, Windows rescales the window
    // by the change once it lands there, so the first move comes out the
    // wrong size: set it again from where it now is.
    const got = mascotWindow.getBounds();
    if (got.x !== want.x || got.y !== want.y || got.width !== want.width || got.height !== want.height) {
        mascotWindow.setBounds(want);
    }
    mascotWindow.setResizable(false);
    mascotWindow.webContents.send("roam-area", { width: wa.width, height: wa.height, displayId: display.id });
    pushRoamEnv();
}

/** The latest window list, in the page's coordinates (DIP from the work
 *  area's top-left), plus the foreground window and the user's idle time.
 *  The foreground window counts as fullscreen when it covers its whole
 *  display (a game, a video): the page steps aside for those. */
function pushRoamEnv() {
    if (!roamState || !mascotWindow || mascotWindow.isDestroyed()) return;
    const { screen, powerMonitor } = require("electron");
    const display = roamDisplay();
    const wa = display.workArea;
    const snap = roamState.snapshot || { fg: null, windows: [] };
    let fullscreen = false;
    const windows = [];
    const minimized = [];
    for (const w of snap.windows || []) {
        if (w.min) { minimized.push(w.id); continue; }
        let r = { x: w.l, y: w.t, width: w.r - w.l, height: w.b - w.t };
        try { r = screen.screenToDipRect(null, r); } catch (e) { /* not Windows: already DIP */ }
        if (w.id === snap.fg) {
            const d = screen.getDisplayMatching(r).bounds;
            fullscreen = r.x <= d.x + 1 && r.y <= d.y + 1
                && r.x + r.width >= d.x + d.width - 1 && r.y + r.height >= d.y + d.height - 1;
        }
        windows.push({
            id: w.id, title: w.title, maximized: !!w.max,
            x: r.x - wa.x, y: r.y - wa.y, width: r.width, height: r.height,
        });
    }
    let idle = 0;
    try { idle = powerMonitor.getSystemIdleTime(); } catch (e) { /* unsupported */ }
    mascotWindow.webContents.send("roam-env", { fg: snap.fg, fullscreen, windows, minimized, idle });
}

function stopRoam() {
    if (!roamState) return null;
    const state = roamState;
    roamState = null;
    try { state.stopFeed(); } catch (e) { /* gone */ }
    clearInterval(state.envTimer);
    if (state.onDisplays) {
        const { screen } = require("electron");
        screen.removeListener("display-metrics-changed", state.onDisplays);
        screen.removeListener("display-removed", state.onDisplays);
    }
    return state;
}

ipcMain.handle("roam-start", () => {
    if (!mascotWindow || mascotWindow.isDestroyed()) return null;
    const { screen } = require("electron");
    if (!roamState) {
        const display = screen.getDisplayMatching(mascotWindow.getBounds());
        roamState = { prevBounds: mascotWindow.getBounds(), displayId: display.id, snapshot: null };
        roamState.stopFeed = startWindowFeed((snap) => {
            if (!roamState) return;
            roamState.snapshot = snap;
            pushRoamEnv();
        });
        // Idle time moves on its own; the window list only when it changes.
        roamState.envTimer = setInterval(pushRoamEnv, 2000);
        // A resolution change or an unplugged monitor: refit (or fall back
        // to wherever the window ended up).
        roamState.onDisplays = () => setTimeout(() => {
            if (roamState) fitRoamWindow(roamDisplay());
        }, 300);
        screen.on("display-metrics-changed", roamState.onDisplays);
        screen.on("display-removed", roamState.onDisplays);
    }
    const display = roamDisplay();
    fitRoamWindow(display);
    rebuildTrayMenu();
    const wa = display.workArea;
    return { width: wa.width, height: wa.height, displayId: display.id, platform: process.platform };
});

ipcMain.handle("roam-stop", () => {
    const state = stopRoam();
    if (state && mascotWindow && !mascotWindow.isDestroyed()) {
        mascotWindow.setResizable(true);
        mascotWindow.setBounds(state.prevBounds);
        mascotWindow.setResizable(false);
    }
    rebuildTrayMenu();
    return true;
});

// Hearing what's playing (a roaming companion dances to your music): the
// page's next getDisplayMedia, within a few seconds of this, is granted the
// roaming display with system audio, no picker — Windows only, the one
// platform with loopback audio. The page keeps only the audio, analysed on
// the spot (models/roam_ears.js); nothing is recorded or sent.
let roamAudioArmAt = 0;
ipcMain.handle("roam-audio-arm", () => {
    if (!roamState || process.platform !== "win32") return false;
    roamAudioArmAt = Date.now();
    return true;
});

/** The roam audio grant, if one is armed: true when it answered. */
async function grantRoamAudio(callback) {
    if (!roamState || !roamAudioArmAt || Date.now() - roamAudioArmAt > 4000) return false;
    roamAudioArmAt = 0;
    const { desktopCapturer } = require("electron");
    const display = roamDisplay();
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
    const src = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
    if (!src) { callback(null); return true; }
    callback({ video: src, audio: "loopback" });
    return true;
}

// The page's toggle, mirrored so the tray checkbox shows it (the tray is
// the way out of a click-through companion with the controls hidden).
ipcMain.handle("roam-pref", (event, on) => {
    mascotRoamPref = !!on;
    rebuildTrayMenu();
    return mascotRoamPref;
});

// One still of the roaming display for the screen-aware tricks, at Jev's
// largest side (1568 px, see server/screen_pointer.py). Only on platforms
// where it needs no prompt: macOS with Screen Recording already granted,
// Linux on X11 (Wayland would raise the portal picker every time).
ipcMain.handle("roam-capture", async () => {
    if (!roamState || !mascotWindow || mascotWindow.isDestroyed()) return null;
    if (process.platform === "darwin"
        && systemPreferences.getMediaAccessStatus("screen") !== "granted") return null;
    if (process.platform === "linux" && (process.env.XDG_SESSION_TYPE === "wayland" || process.env.WAYLAND_DISPLAY)) {
        return null;
    }
    const { desktopCapturer } = require("electron");
    const display = roamDisplay();
    try {
        const sources = await desktopCapturer.getSources({
            types: ["screen"], thumbnailSize: { width: 1568, height: 1568 },
        });
        const src = sources.find((s) => String(s.display_id) === String(display.id))
            || (sources.length === 1 ? sources[0] : null);
        if (!src || src.thumbnail.isEmpty()) return null;
        const size = src.thumbnail.getSize();
        const b = display.bounds, wa = display.workArea;
        return {
            dataUrl: "data:image/jpeg;base64," + src.thumbnail.toJPEG(88).toString("base64"),
            width: size.width, height: size.height,
            // The frame covers the whole display; the page's origin is the
            // work area's corner.
            frame: { x: b.x - wa.x, y: b.y - wa.y, width: b.width, height: b.height },
        };
    } catch (e) {
        console.warn("[roam] capture failed:", e.message);
        return null;
    }
});

// ---------------------------------------------------------------------------
// Screen-share picker
// ---------------------------------------------------------------------------
// Electron has no built-in getDisplayMedia picker on Windows/Linux, so we
// follow the standard pattern (Discord/Slack/Teams all do this): a small
// modal listing every screen and window with a live thumbnail; the pick is
// handed back to the display-media request handler. Closing without picking
// denies the request, which surfaces web-side as the same NotAllowedError a
// dismissed browser picker produces.

let pickerWindow = null;
// Last granted share source + whether loopback audio was granted with it.
// Powers the pop-out handoff: a window that had sharing armed sets the
// pending flag before the switch, and the arriving window silently re-arms
// the SAME source (legacy desktop-capture constraints need no gesture).
// displayId (a screen source's display, "" for windows) places
// point_at_screen's rings.
let lastShareSource = null;
let shareHandoffPending = false;

function _escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => (
        { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
}

/** macOS: Screen Recording isn't granted — say where to turn it on and
 *  offer the settings pane. Run from Applications: an app opened straight
 *  from Downloads runs from a hidden temporary copy, which is what the
 *  permission would attach to. "+" covers a list that doesn't show it. */
async function showMacScreenAccessHelp() {
    const { response } = await dialog.showMessageBox({
        type: "info",
        message: "Rexclaw needs Screen Recording permission",
        detail: "Open Privacy & Security › Screen & System Audio Recording and turn on Rexclaw. "
            + "If it isn't listed, click + and choose Rexclaw from your Applications folder "
            + "(run Rexclaw from there, not from Downloads). Then quit Rexclaw (⌘Q) and open it "
            + "again: macOS only applies the permission after a restart.",
        buttons: ["Open System Settings", "Cancel"],
        defaultId: 0,
        cancelId: 1,
    });
    if (response === 0) {
        shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture");
    }
}

async function showScreenSharePicker(request, callback) {
    const { desktopCapturer } = require("electron");
    if (pickerWindow && !pickerWindow.isDestroyed()) {
        // One request at a time — deny the newcomer rather than stacking
        // modals (the tools retry cleanly on NotAllowedError).
        callback(null);
        return;
    }
    // macOS Screen Recording status is only ever "granted" or "denied" —
    // Chromium's check (CheckSystemScreenCapturePermission) has no
    // "not asked yet" — so it can't gate the capture attempt below: that
    // attempt is what lists Rexclaw in the setting and raises the prompt.
    const macScreen = process.platform === "darwin"
        ? () => systemPreferences.getMediaAccessStatus("screen") : null;
    // Linux Wayland session: WebRTC picks the capturer from the session env
    // (not our XWayland windows), so getSources opens the desktop's own
    // portal dialog and returns just the one source chosen there. Grant it
    // directly rather than asking twice; no thumbnail lets it resolve as
    // soon as the user picks. (One source only — the X11-capturer fallback
    // without libpipewire still gets our picker.)
    const waylandPortal = process.platform === "linux"
        && /^wayland/.test(process.env.XDG_SESSION_TYPE || "") && !!process.env.WAYLAND_DISPLAY;
    const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: waylandPortal ? { width: 0, height: 0 } : { width: 320, height: 180 },
        fetchWindowIcons: false,
    });
    // macOS, not granted (yet): the attempt above has now listed Rexclaw in
    // Screen Recording and raised the system prompt, the sources are bare
    // wallpaper, and a grant only applies after a restart — so explain the
    // steps rather than show a picker of blanks.
    if (macScreen && macScreen() !== "granted") {
        callback(null);
        await showMacScreenAccessHelp();
        return;
    }
    if (!sources.length) {
        callback(null);
        return;
    }
    if (waylandPortal && sources.length === 1) {
        lastShareSource = { id: sources[0].id, audio: false, displayId: sources[0].display_id || "" };
        callback({ video: sources[0] });
        return;
    }
    // Screens first — they're what "share your screen" usually means.
    sources.sort((a, b) => (a.id.startsWith("screen") ? 0 : 1) - (b.id.startsWith("screen") ? 0 : 1));
    const cards = sources.map((s) => `
        <button class="card" data-id="${_escapeHtml(s.id)}">
            <img src="${s.thumbnail.toDataURL()}" alt=""/>
            <span>${_escapeHtml(s.name)}</span>
        </button>`).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Share your screen</title><style>
        body { margin: 0; background: #0f172a; color: #e2e8f0; font: 14px system-ui, sans-serif; }
        h1 { font-size: 15px; font-weight: 600; margin: 14px 16px 10px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
                gap: 10px; padding: 0 16px 16px; max-height: 400px; overflow-y: auto; }
        .card { background: #1e293b; border: 2px solid transparent; border-radius: 8px;
                padding: 8px; cursor: pointer; color: inherit; text-align: left; }
        .card:hover, .card:focus { border-color: #3b82f6; outline: none; }
        .card img { width: 100%; border-radius: 4px; background: #000; display: block; }
        .card span { display: block; margin-top: 6px; white-space: nowrap;
                     overflow: hidden; text-overflow: ellipsis; font-size: 12px; }
        .foot { display: flex; justify-content: flex-end; padding: 0 16px 14px; }
        .cancel { background: #334155; border: 0; border-radius: 6px; color: inherit;
                  padding: 8px 18px; cursor: pointer; }
        .cancel:hover { background: #475569; }
    </style></head><body>
        <h1>Choose what to share</h1>
        <div class="grid">${cards}</div>
        <div class="foot"><button class="cancel">Cancel</button></div>
        <script>
            for (const el of document.querySelectorAll(".card")) {
                el.addEventListener("click", () => window.rexclawPicker.choose(el.dataset.id));
            }
            document.querySelector(".cancel").addEventListener("click",
                () => window.rexclawPicker.choose(null));
            window.addEventListener("keydown", (ev) => {
                if (ev.key === "Escape") window.rexclawPicker.choose(null);
            });
        <\/script>
    </body></html>`;
    pickerWindow = new BrowserWindow({
        width: 780,
        height: 520,
        resizable: false,
        minimizable: false,
        maximizable: false,
        alwaysOnTop: true,
        autoHideMenuBar: true,
        title: "Share your screen",
        webPreferences: {
            preload: path.join(__dirname, "picker_preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    let done = false;
    const finish = (sourceId) => {
        if (done) return;
        done = true;
        ipcMain.removeAllListeners("rexclaw-screen-pick");
        const source = sourceId && sources.find((s) => s.id === sourceId);
        if (!source) {
            callback(null);
        } else {
            const audioGranted = !!(request.audioRequested && process.platform === "win32");
            lastShareSource = { id: source.id, audio: audioGranted, displayId: source.display_id || "" };
            callback({
                video: source,
                // System ('loopback') audio capture is Windows-only in
                // Electron; other platforms record silent clips.
                ...(audioGranted ? { audio: "loopback" } : {}),
            });
        }
        const w = pickerWindow;
        pickerWindow = null;
        if (w && !w.isDestroyed()) w.close();
    };
    ipcMain.once("rexclaw-screen-pick", (_ev, sourceId) => finish(sourceId));
    pickerWindow.on("closed", () => {
        pickerWindow = null;
        finish(null);   // no-op if a pick already resolved this request
    });
    pickerWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
}

// ---------------------------------------------------------------------------
// Transcript window
// ---------------------------------------------------------------------------
// A normal window on /#transcript — a live mirror of whichever window owns
// the current call (main view or mascot), synced in the page layer over a
// BroadcastChannel. Pairs with the mascot: avatar floating on the desktop,
// conversation readable (and typable) on another monitor.

function createTranscriptWindow() {
    if (transcriptWindow && !transcriptWindow.isDestroyed()) {
        transcriptWindow.focus();
        return;
    }
    // On top by default — at the mascot's own topmost level, because plain
    // alwaysOnTop sits BELOW a 'screen-saver'-level window and the pinned
    // mascot covered the transcript it pairs with. The window's own pin
    // button flips it (persisted, see the window-pin IPC).
    const onTop = loadSettings().transcriptOnTop !== false;
    transcriptWindow = new BrowserWindow({
        width: 420,
        height: 640,
        minWidth: 300,
        minHeight: 400,
        title: "Rexclaw — Transcript",
        backgroundColor: "#0f172a",
        autoHideMenuBar: true,
        alwaysOnTop: onTop,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: true,   // its message box, same as the main window
            backgroundThrottling: false,
        },
    });
    if (onTop) transcriptWindow.setAlwaysOnTop(true, "screen-saver");
    transcriptWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return { action: "allow" };
        shell.openExternal(url);
        return { action: "deny" };
    });
    transcriptWindow.on("closed", () => { transcriptWindow = null; });
    transcriptWindow.loadURL(`${serverScheme}://127.0.0.1:${serverPort}/#transcript`);
}

// ---------------------------------------------------------------------------
// Captions window
// ---------------------------------------------------------------------------
// Stream captions for mascot mode: a transparent always-on-top strip on
// /#captions showing the companion's words as they are heard (fed by the
// mascot page over a BroadcastChannel). It comes and goes with the mascot
// while "Show captions" is on (off by default). Move mode shows a frame to
// drag and resize; locked, only the words show and clicks pass through.
// Not hidden from capture: it exists to be streamed.

// Four lines at the Medium caption size (Captions.jsx CAPTION_SIZES).
const CAPTIONS_DEFAULT_SIZE = { width: 900, height: 220 };
const CAPTIONS_MIN_SIZE = { width: 240, height: 60 };

function captionsPrefs() {
    const s = loadSettings();
    return { shown: !!s.captionsShown, locked: s.captionsLocked !== false };
}

/** The remembered spot while it still lands on a display, else the bottom
 *  middle of the primary work area. */
function captionsStartBounds() {
    const { screen } = require("electron");
    const saved = loadSettings().captionsBounds || {};
    const width = Math.max(CAPTIONS_MIN_SIZE.width, saved.width || CAPTIONS_DEFAULT_SIZE.width);
    const height = Math.max(CAPTIONS_MIN_SIZE.height, saved.height || CAPTIONS_DEFAULT_SIZE.height);
    let { x, y } = saved;
    const onScreen = Number.isFinite(x) && Number.isFinite(y)
        && screen.getAllDisplays().some((d) => {
            const wa = d.workArea;
            return x + width > wa.x + 40 && x < wa.x + wa.width - 40
                && y + height > wa.y + 20 && y < wa.y + wa.height - 20;
        });
    if (!onScreen) {
        const wa = screen.getPrimaryDisplay().workArea;
        x = wa.x + (wa.width - width) / 2;
        y = wa.y + wa.height - height - 48;
    }
    return { x: Math.round(x), y: Math.round(y), width, height };
}

function createCaptionsWindow() {
    if (captionsWindow && !captionsWindow.isDestroyed()) return;
    const win = captionsWindow = new BrowserWindow({
        ...captionsStartBounds(),
        title: "Rexclaw — Captions",
        frame: false,
        transparent: true,
        hasShadow: false,
        // Sized through captions-resize (same transparent-window caveat as
        // the mascot); moved by the page's drag region in move mode.
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,
            backgroundThrottling: false,
        },
    });
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    if (captionsPrefs().locked) win.setIgnoreMouseEvents(true);
    win.once("ready-to-show", () => { if (!win.isDestroyed()) win.showInactive(); });
    let saveTimer = null;
    const rememberBounds = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            if (!win.isDestroyed()) saveSettings({ captionsBounds: win.getBounds() });
        }, 300);
    };
    win.on("move", rememberBounds);
    win.on("resize", rememberBounds);
    win.on("closed", () => {
        clearTimeout(saveTimer);
        if (captionsWindow === win) captionsWindow = null;
    });
    win.loadURL(`${serverScheme}://127.0.0.1:${serverPort}/#captions`);
}

function closeCaptionsWindow() {
    if (captionsWindow && !captionsWindow.isDestroyed()) captionsWindow.close();
}

function setCaptionsShown(flag) {
    saveSettings({ captionsShown: !!flag });
    if (flag && mascotWindow && !mascotWindow.isDestroyed()) createCaptionsWindow();
    if (!flag) closeCaptionsWindow();
    broadcastToWindows("captions-prefs", captionsPrefs());
    return !!flag;
}

function setCaptionsLocked(flag) {
    saveSettings({ captionsLocked: !!flag });
    if (captionsWindow && !captionsWindow.isDestroyed()) {
        captionsWindow.setIgnoreMouseEvents(!!flag);
        // Unlocking is for placing it: bring it up where it can be seen.
        if (!flag) captionsWindow.showInactive();
    }
    broadcastToWindows("captions-prefs", captionsPrefs());
    return !!flag;
}

ipcMain.handle("captions-prefs-get", () => captionsPrefs());
ipcMain.handle("captions-shown-set", (event, flag) => setCaptionsShown(flag));
ipcMain.handle("captions-locked-set", (event, flag) => setCaptionsLocked(flag));

ipcMain.handle("captions-resize", (event, size) => {
    if (!captionsWindow || captionsWindow.isDestroyed()) return false;
    const width = Math.round(Number(size && size.width));
    const height = Math.round(Number(size && size.height));
    if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
    const b = captionsWindow.getBounds();
    captionsWindow.setBounds({
        x: b.x, y: b.y,
        width: Math.max(CAPTIONS_MIN_SIZE.width, width),
        height: Math.max(CAPTIONS_MIN_SIZE.height, height),
    });
    return true;
});

// ---------------------------------------------------------------------------
// Mascot settings window
// ---------------------------------------------------------------------------
// A normal window on /#mascot-settings — the full range of mascot options in
// one friendly place, opened from the overlay island's ⚙ or the tray (the
// only in-app path once "Hide avatar controls" is on). Page-owned prefs sync
// with the overlay page over a BroadcastChannel in the page layer; the
// shell-owned ones ride the existing settings IPC.

function createMascotSettingsWindow() {
    if (mascotSettingsWindow && !mascotSettingsWindow.isDestroyed()) {
        mascotSettingsWindow.focus();
        return;
    }
    // On top by default so the settings never open buried behind the avatar
    // they configure (same level note as the transcript window); the
    // window's own pin button flips it.
    const onTop = loadSettings().mascotSettingsOnTop !== false;
    mascotSettingsWindow = new BrowserWindow({
        width: 500,
        height: 760,
        minWidth: 360,
        minHeight: 480,
        title: "Rexclaw — Mascot settings",
        backgroundColor: "#f1f5f9",
        autoHideMenuBar: true,
        alwaysOnTop: onTop,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,
        },
    });
    if (onTop) mascotSettingsWindow.setAlwaysOnTop(true, "screen-saver");
    mascotSettingsWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return { action: "allow" };
        shell.openExternal(url);
        return { action: "deny" };
    });
    mascotSettingsWindow.on("closed", () => { mascotSettingsWindow = null; });
    mascotSettingsWindow.loadURL(`${serverScheme}://127.0.0.1:${serverPort}/#mascot-settings`);
}

ipcMain.handle("mascot-settings-open", () => {
    createMascotSettingsWindow();
    return true;
});

// ---------------------------------------------------------------------------
// Mascot share window
// ---------------------------------------------------------------------------
// A small normal window on /#mascot-share — the Screen / Camera share panel
// for mascot mode, opened from the island's share button or the mascot
// settings window. The streams live in the overlay page: the panel mirrors
// its share state over the settings BroadcastChannel and sends actions
// back; the window opens its OWN camera stream purely for the live preview
// (Chromium lets two windows read one webcam).

function createMascotShareWindow() {
    if (mascotShareWindow && !mascotShareWindow.isDestroyed()) {
        mascotShareWindow.focus();
        return;
    }
    const onTop = loadSettings().mascotShareOnTop !== false;
    mascotShareWindow = new BrowserWindow({
        width: 380,
        height: 560,
        minWidth: 320,
        minHeight: 420,
        title: "Rexclaw — Share screen or camera",
        backgroundColor: "#0f172a",
        autoHideMenuBar: true,
        alwaysOnTop: onTop,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,
        },
    });
    if (onTop) mascotShareWindow.setAlwaysOnTop(true, "screen-saver");
    mascotShareWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return { action: "allow" };
        shell.openExternal(url);
        return { action: "deny" };
    });
    mascotShareWindow.on("closed", () => { mascotShareWindow = null; });
    mascotShareWindow.loadURL(`${serverScheme}://127.0.0.1:${serverPort}/#mascot-share`);
}

ipcMain.handle("mascot-share-open", () => {
    createMascotShareWindow();
    return true;
});

// ---------------------------------------------------------------------------
// Voice view controls window
// ---------------------------------------------------------------------------
// A normal window on /#view-controls — the app window's Voice view driven
// from a window of its own (Settings → General opens it): for a second
// monitor while the scene itself is streamed or shown full screen with
// nothing over it. The same page as the mascot settings window, linked to
// the Voice view over its own BroadcastChannel in the page layer.

function createViewControlsWindow() {
    if (viewControlsWindow && !viewControlsWindow.isDestroyed()) {
        viewControlsWindow.focus();
        return;
    }
    // On top by default like its siblings, so it stays reachable beside a
    // full-screen scene; the window's own pin button flips it.
    const onTop = loadSettings().viewControlsOnTop !== false;
    viewControlsWindow = new BrowserWindow({
        width: 500,
        height: 760,
        minWidth: 360,
        minHeight: 480,
        title: "Rexclaw — Voice view controls",
        backgroundColor: "#f1f5f9",
        autoHideMenuBar: true,
        alwaysOnTop: onTop,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,
        },
    });
    if (onTop) viewControlsWindow.setAlwaysOnTop(true, "screen-saver");
    viewControlsWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return { action: "allow" };
        shell.openExternal(url);
        return { action: "deny" };
    });
    viewControlsWindow.on("closed", () => { viewControlsWindow = null; });
    viewControlsWindow.loadURL(`${serverScheme}://127.0.0.1:${serverPort}/#view-controls`);
}

ipcMain.handle("view-controls-open", () => {
    createViewControlsWindow();
    return true;
});

// Whether the avatar is popped out as the mascot. The Voice view asks before
// it answers its controls window: while the mascot is up the app window is
// hidden, and the mascot's own settings window is the one to use.
ipcMain.handle("mascot-is-open", () => !!(mascotWindow && !mascotWindow.isDestroyed()));

// Per-window "always on top" pin for the transcript, mascot settings and
// Voice view controls windows (default on — they'd otherwise open buried
// under the topmost mascot). Keyed by which window is asking, so the pages
// need no window identity of their own; other windows get null and hide
// the button.
function windowPinKey(win) {
    if (win && win === transcriptWindow) return "transcriptOnTop";
    if (win && win === mascotSettingsWindow) return "mascotSettingsOnTop";
    if (win && win === mascotShareWindow) return "mascotShareOnTop";
    if (win && win === viewControlsWindow) return "viewControlsOnTop";
    return null;
}

ipcMain.handle("window-pin-get", (event) => {
    const key = windowPinKey(BrowserWindow.fromWebContents(event.sender));
    return key ? loadSettings()[key] !== false : null;
});

ipcMain.handle("window-pin-set", (event, flag) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const key = windowPinKey(win);
    if (!key || win.isDestroyed()) return null;
    saveSettings({ [key]: !!flag });
    // 'screen-saver' level so pinned windows clear the mascot overlay too.
    win.setAlwaysOnTop(!!flag, "screen-saver");
    return !!flag;
});

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------
// The mascot makes a tray icon earn its place: with the main window hidden
// and a small frameless overlay as the app's face, the tray is the reliable
// "where did Rexclaw go" anchor. Menu state follows the mascot lifecycle.

function trayIconPath() {
    // Dev serves the repo tree; packaged builds bundle web/dist under
    // resources/app-server. Vite copies web/public/* into dist verbatim.
    const candidates = [
        path.join(serverCwd(), "web", "dist", "icons", "lobster.png"),
        path.join(REPO_ROOT, "web", "public", "icons", "lobster.png"),
    ];
    return candidates.find((c) => fs.existsSync(c)) || null;
}

/** Bring the app's face forward: the mascot while popped out (a hide-idle
 *  mascot may be invisible right now — an explicit show brings it back
 *  until the next call ends, when the page re-hides it), else the main
 *  window. Tray click, tray "Show Rexclaw" and the macOS Dock icon. */
function showApp() {
    if (mascotWindow && !mascotWindow.isDestroyed()) {
        if (!mascotWindow.isVisible()) mascotWindow.show();
        mascotWindow.focus();
        return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
    }
}

// Deliberately short: every mascot option lives in the settings window now,
// so the tray keeps only the essentials — surface the app, swap between
// mascot and app window, open the full settings, quit.
/** The tray menu's items — also popped by a right-click on the mascot, so
 *  the shell-owned toggles stay reachable without a trip to the tray even
 *  with the controls island hidden. Built fresh per use: the checkboxes
 *  read the current settings. */
function trayMenuTemplate() {
    const mascotOpen = !!(mascotWindow && !mascotWindow.isDestroyed());
    return [
        { label: "Show Rexclaw", click: showApp },
        { label: "Transcript window", click: createTranscriptWindow },
        {
            // Same path as the Ctrl+Alt+S hotkey: the page owns the share
            // (picking a screen needs its picker), so this just routes the
            // action to whichever window holds the call. Dropped silently
            // when no call is live, exactly as the hotkey behaves.
            label: "Start / stop screen sharing",
            click: () => dispatchHotkeyAction("call.screenShare"),
        },
        {
            // Kept in the tray (not only the settings window): with the
            // island hidden this pairs with ghost mode, and the tray is the
            // zero-navigation way back out.
            label: "Hide avatar controls",
            type: "checkbox",
            checked: mascotControlsHidden(),
            click: (item) => setMascotControlsHidden(item.checked),
        },
        {
            label: "Hide avatar between calls",
            type: "checkbox",
            checked: !!loadSettings().mascotHideIdle,
            click: (item) => setMascotHideIdle(item.checked),
        },
        {
            // Page-owned like ghost mode, so the click goes to the page
            // (the hotkey's path). A roaming companion is click-through:
            // this is one way back, with the hotkey and the settings window.
            label: "Roam the desktop",
            type: "checkbox",
            checked: mascotOpen && mascotRoamPref,
            enabled: mascotOpen,
            click: () => dispatchHotkeyAction("mascot.roam"),
        },
        { type: "separator" },
        mascotOpen
            ? { label: "Pop back in", click: requestMascotPopBack }
            : { label: "Pop out avatar", click: requestMascotPopOut },
        // With "Hide avatar controls" on, this is the only other in-app path
        // to the mascot settings window (the island's ⚙ never renders).
        { label: "Full mascot settings", click: createMascotSettingsWindow },
        ...(updater ? [updater.menuItem()] : []),
        { label: "Quit Rexclaw", click: () => app.quit() },
    ];
}

function rebuildTrayMenu() {
    if (!tray) return;
    tray.setContextMenu(Menu.buildFromTemplate(trayMenuTemplate()));
}

// Right-click on the mascot: the tray menu, in place. The page decides when
// (it skips the end of a right-drag orbit pan), the shell just pops it.
ipcMain.handle("mascot-menu", () => {
    if (!mascotWindow || mascotWindow.isDestroyed()) return false;
    Menu.buildFromTemplate(trayMenuTemplate()).popup({ window: mascotWindow });
    return true;
});

function createTray() {
    const iconPath = trayIconPath();
    if (!iconPath) return;   // icon missing (very early dev tree) — skip the tray
    let icon = nativeImage.createFromPath(iconPath);
    if (process.platform === "darwin") {
        // The menu bar draws tray images at their natural size — scale the
        // 64px icon to the 18pt status-item height (plus a @2x
        // representation for Retina).
        const full = icon;
        icon = full.resize({ height: 18 });
        icon.addRepresentation({ scaleFactor: 2, buffer: full.resize({ height: 36 }).toPNG() });
    }
    try {
        tray = new Tray(icon);
    } catch (e) {
        console.warn("[desktop] tray unavailable:", e.message);
        return;
    }
    tray.setToolTip("Rexclaw Companions");
    tray.on("click", showApp);
    rebuildTrayMenu();
}

// ---------------------------------------------------------------------------
// Hotkeys
// ---------------------------------------------------------------------------
// The web app owns the catalog and the bindings (web/src/lib/hotkeys.js,
// stored in the server config); the shell's job is to hold the accelerators
// OS-wide and put each action in front of the right window. That matters
// because the mascot overlay is normally unfocused — in ghost mode it can't
// even be clicked — so page-level key handling would never fire while the
// user is off working in another app, which is exactly when a desktop
// companion's shortcuts need to work.
//
// Window placement and the pop-out handoff are handled here directly; every
// other action is forwarded to the window that owns the call, whose view
// knows how to perform it.

const SHELL_HOTKEY_ACTIONS = {
    "mascot.toggle": () => (
        mascotWindow && !mascotWindow.isDestroyed()
            ? requestMascotPopBack()
            : requestMascotPopOut()
    ),
    "mascot.cornerTopLeft": () => alignMascot("top-left"),
    "mascot.cornerTopRight": () => alignMascot("top-right"),
    "mascot.cornerBottomLeft": () => alignMascot("bottom-left"),
    "mascot.cornerBottomRight": () => alignMascot("bottom-right"),
    "mascot.nextDisplay": () => moveMascotToNextDisplay(),
    "mascot.settings": () => createMascotSettingsWindow(),
    "app.transcriptWindow": () => createTranscriptWindow(),
};

function dispatchHotkeyAction(action) {
    const shellAction = SHELL_HOTKEY_ACTIONS[action];
    if (shellAction) {
        shellAction();
        return true;
    }
    // "app.*" is about the main window itself; everything else follows the
    // call, which lives in the mascot while it is popped out.
    const target = action.startsWith("app.")
        ? mainWindow
        : ((mascotWindow && !mascotWindow.isDestroyed()) ? mascotWindow : mainWindow);
    if (!target || target.isDestroyed()) return false;
    target.webContents.send("hotkey-action", action);
    return true;
}

/** Replace the OS-wide registration wholesale. An accelerator another
 *  application already holds comes back in `failed` — Windows gives it to
 *  whoever asked first, and a shortcut that silently does nothing is worth
 *  saying out loud in Settings. */
ipcMain.handle("set-global-hotkeys", (event, list) => {
    for (const acc of hotkeyAccelerators) {
        try { globalShortcut.unregister(acc); } catch (e) { /* never registered */ }
    }
    hotkeyAccelerators = [];
    const failed = [];
    for (const entry of Array.isArray(list) ? list : []) {
        const accelerator = String((entry && entry.accelerator) || "");
        const action = String((entry && entry.action) || "");
        if (!accelerator || !action) continue;
        try {
            if (globalShortcut.register(accelerator, () => dispatchHotkeyAction(action))) {
                hotkeyAccelerators.push(accelerator);
            } else {
                failed.push(accelerator);
            }
        } catch (e) {
            // Electron throws on a malformed accelerator rather than
            // returning false — same outcome for the user either way.
            failed.push(accelerator);
        }
    }
    return { registered: hotkeyAccelerators.length, failed };
});

/** In-page path (global shortcuts off, or a plain browser window): the page
 *  ran what it could and hands the shell-owned actions over. Deliberately
 *  does NOT fall back to dispatchHotkeyAction — forwarding an unknown action
 *  back to the renderer that just asked us would loop. */
ipcMain.handle("run-hotkey-action", (event, action) => {
    const shellAction = SHELL_HOTKEY_ACTIONS[String(action || "")];
    if (!shellAction) return false;
    shellAction();
    return true;
});

// "Open in mascot mode": start straight into the desktop overlay, with the
// app window loaded but hidden behind it.
ipcMain.handle("startup-mascot-get", () => !!loadSettings().startInMascot);

ipcMain.handle("startup-mascot-set", (event, flag) => setStartupMascot(flag));

// "Launch at login": an OS login item pointing at this executable (registry
// Run key on Windows, login item on macOS — Electron 33 supports no other
// platform, so the UI hides the toggle elsewhere). In dev the login item
// would point at the bare electron binary, hence the app-path arg.
const LOGIN_ITEM_OPTS = {
    path: process.execPath,
    args: app.isPackaged ? [] : [path.resolve(process.argv[1] || ".")],
};

function launchAtLoginInfo() {
    const supported = process.platform === "win32" || process.platform === "darwin";
    let enabled = false;
    if (supported) {
        try { enabled = !!app.getLoginItemSettings(LOGIN_ITEM_OPTS).openAtLogin; } catch (e) { /* ignore */ }
    }
    return { supported, enabled };
}

ipcMain.handle("launch-at-login-get", () => launchAtLoginInfo());

ipcMain.handle("launch-at-login-set", (event, flag) => {
    const info = launchAtLoginInfo();
    if (!info.supported) return info;
    try {
        app.setLoginItemSettings({ ...LOGIN_ITEM_OPTS, openAtLogin: !!flag });
    } catch (err) {
        return { ...info, error: `Could not update the login item: ${err.message}` };
    }
    return launchAtLoginInfo();
});

// In-app updates, for Settings. `supported` is false in a copy that does not
// update itself (the zip, itch.io, macOS, Linux, a dev run). The launch
// check is on unless the user turned it off; it lives in the shell's
// settings because it is read before any window exists.
function updateInfo() {
    return { supported: !!updater, checkAtLaunch: loadSettings().updateCheckAtLaunch !== false };
}

ipcMain.handle("update-info", () => updateInfo());

ipcMain.handle("update-check-at-launch-set", (event, flag) => {
    saveSettings({ updateCheckAtLaunch: !!flag });
    return updateInfo();
});

ipcMain.handle("update-check", () => {
    if (updater) updater.check(true);
});

ipcMain.handle("mascot-align", (event, corner) => {
    const valid = ["top-left", "top-right", "bottom-left", "bottom-right"];
    if (!valid.includes(corner)) return false;
    alignMascot(corner);
    return true;
});

ipcMain.handle("mascot-next-display", () => {
    moveMascotToNextDisplay();
    return true;
});

ipcMain.handle("mascot-controls-hidden-set", (event, flag) => setMascotControlsHidden(flag));

// "Hide avatar between calls": setting get/set + the page-driven visibility.
ipcMain.handle("mascot-hide-idle-get", () => !!loadSettings().mascotHideIdle);
ipcMain.handle("mascot-hide-idle-set", (event, flag) => setMascotHideIdle(flag));
ipcMain.handle("mascot-visible", (event, on) => setMascotVisible(!!on));

// Screen-share handoff across the mascot pop-out/in: the leaving window
// (which is about to lose its MediaStream — streams are per-document) sets
// the flag; the arriving window takes it exactly once and silently re-arms
// the remembered source.
ipcMain.handle("share-handoff-set", () => {
    shareHandoffPending = !!lastShareSource;
    return shareHandoffPending;
});
ipcMain.handle("share-handoff-take", () => {
    if (!shareHandoffPending || !lastShareSource) return null;
    shareHandoffPending = false;
    return lastShareSource;
});

// point_at_screen: rings drawn over the user's real screen around what the
// companion points at — a click-through, transparent, always-on-top window
// covering the shared display, made per call and closed once the rings
// have faded. Only a whole-screen share maps to the desktop: its source
// names the display, while a shared window's position isn't knowable from
// here (the transcript's marked frame covers that case). Not hidden from
// capture on purpose: a stream or recording should show the rings too.
let pointWindow = null;

// Ring geometry mirrors server/screen_pointer.py ring(): padded by a
// quarter of each side (at least 10 px), never smaller than 36 px.
function pointOverlayHtml(points, width, height, holdMs) {
    const rings = points.map((p, i) => {
        const w = (p.right - p.left) * width, h = (p.bottom - p.top) * height;
        const pw = Math.max(10, w * 0.25, (36 - w) / 2), ph = Math.max(10, h * 0.25, (36 - h) / 2);
        const x = p.left * width - pw, y = p.top * height - ph;
        const style = `left:${x}px;top:${y}px;`
            + `width:${w + 2 * pw}px;height:${h + 2 * ph}px;animation-delay:${i * 150}ms,${i * 150 + 300}ms,${holdMs - 400}ms`;
        // The number sits off the ring's top-left corner, kept on screen.
        const label = p.label
            ? `<span style="left:${-Math.max(0, Math.min(26, x))}px;top:${-Math.max(0, Math.min(26, y))}px">`
              + `${_escapeHtml(String(p.label).slice(0, 2))}</span>`
            : "";
        return `<div class="ring" style="${style}">${label}</div>`;
    }).join("");
    return `<!doctype html><html><head><meta charset="utf-8"><style>
        html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden}
        .ring{position:absolute;box-sizing:border-box;border:4px solid #ffcc00;border-radius:12px;
            box-shadow:0 0 0 2px rgba(0,0,0,.55),inset 0 0 0 2px rgba(0,0,0,.35),0 0 18px rgba(255,204,0,.7);
            opacity:0;animation:pop .3s ease-out forwards,pulse .9s ease-in-out 2,fade .4s ease-in forwards}
        .ring span{position:absolute;width:28px;height:28px;border-radius:50%;
            background:#ffcc00;border:2px solid rgba(0,0,0,.6);color:#111;font:700 15px/24px Segoe UI,Arial,sans-serif;text-align:center}
        @keyframes pop{from{opacity:0;transform:scale(1.25)}to{opacity:1;transform:scale(1)}}
        @keyframes pulse{50%{transform:scale(1.06)}}
        @keyframes fade{from{opacity:1}to{opacity:0}}
    </style></head><body>${rings}</body></html>`;
}

ipcMain.handle("screen-points", (event, { points, holdMs } = {}) => {
    const { screen } = require("electron");
    const src = lastShareSource;
    if (!src?.id?.startsWith("screen:") || !Array.isArray(points) || !points.length) return { shown: false };
    const display = screen.getAllDisplays().find((d) => String(d.id) === String(src.displayId));
    if (!display) return { shown: false };
    const b = display.bounds;
    const hold = Math.max(1000, Math.min(15000, Number(holdMs) || 5000));
    if (pointWindow && !pointWindow.isDestroyed()) pointWindow.destroy();
    const win = pointWindow = new BrowserWindow({
        x: b.x, y: b.y, width: b.width, height: b.height,
        frame: false,
        transparent: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        focusable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        show: false,
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    win.once("ready-to-show", () => { if (!win.isDestroyed()) win.showInactive(); });
    win.loadURL("data:text/html;charset=utf-8,"
        + encodeURIComponent(pointOverlayHtml(points, b.width, b.height, hold)));
    setTimeout(() => {
        if (!win.isDestroyed()) win.destroy();
        if (pointWindow === win) pointWindow = null;
    }, hold + 200);
    // The first ring's centre relative to the calling window's page (the
    // window whose avatar should look at it).
    const caller = BrowserWindow.fromWebContents(event.sender);
    if (!caller || caller.isDestroyed()) return { shown: true, look: null };
    const cb = caller.getContentBounds();
    const p = points[0];
    return {
        shown: true,
        look: {
            x: b.x + ((p.left + p.right) / 2) * b.width - cb.x,
            y: b.y + ((p.top + p.bottom) / 2) * b.height - cb.y,
        },
    };
});

ipcMain.handle("mascot-open", (event, opts) => {
    createMascotWindow(!!(opts && opts.resume));
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
    return true;
});

ipcMain.handle("mascot-close", (event, opts) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
        // resume:true → the mascot ended a live call for this handoff; the
        // main view picks the session back up (VoiceView onMascotReturned).
        mainWindow.webContents.send("mascot-returned", { resume: !!(opts && opts.resume) });
    }
    if (mascotWindow && !mascotWindow.isDestroyed()) mascotWindow.close();
    return true;
});

/** Make Windows treat our AppUserModelID as a real app so toasts are
 *  delivered. Microsoft's current guidance for unpackaged desktop apps is a
 *  per-user registry entry (no Start Menu shortcut needed):
 *  HKCU\Software\Classes\AppUserModelId\<AUMID> with DisplayName and
 *  IconUri — that name and icon are what the toast and the Windows
 *  notification settings show. Without it the toast fails with HRESULT
 *  0x803E0114 (WPN_E_NOTIFICATION_TYPE_DISABLED). reg.exe ships with
 *  Windows, needs no elevation for HKCU, and the writes are idempotent. */
function ensureWindowsToastRegistration() {
    if (process.platform !== "win32") return;
    const key = `HKCU\\Software\\Classes\\AppUserModelId\\${APP_USER_MODEL_ID}`;
    const values = [["DisplayName", "Rexclaw"]];
    const icon = trayIconPath();
    if (icon) values.push(["IconUri", icon]);
    for (const [name, value] of values) {
        execFile("reg.exe", ["add", key, "/v", name, "/t", "REG_SZ", "/d", value, "/f"],
            (err) => { if (err) console.warn(`[notify] AUMID registration (${name}) failed:`, err.message); });
    }
}

/** Native "the companion wrote to you" notification, raised from the main
 *  process (the documented path for click handling: the click must bring a
 *  possibly hidden window up, which only the shell can do). On click the
 *  main window is shown and told which chat to open. */
// Recent notifications. A Notification object that nothing references gets
// garbage-collected once show() returns, and a collected notification never
// delivers its click event. On Windows "close" also fires when the toast
// merely slides off into the Action Center, where it stays clickable — so
// do NOT release on close; keep the last few alive until clicked, and let
// the oldest drop off when the list is full.
const liveNotifications = [];
const LIVE_NOTIFICATIONS_MAX = 20;

/** Fetch a small image from our own server (the companion's portrait) as a
 *  NativeImage for the toast icon; null on any failure so the caller can
 *  fall back. Only 127.0.0.1 is ever contacted — the page hands us a URL on
 *  its own origin — and the headset-mode cert is self-signed. */
function fetchIconImage(url, timeoutMs = 3000) {
    return new Promise((resolve) => {
        let u;
        try { u = new URL(url); } catch (e) { return resolve(null); }
        if (!["127.0.0.1", "localhost"].includes(u.hostname)) return resolve(null);
        const mod = u.protocol === "https:" ? https : http;
        const opts = {
            host: u.hostname, port: u.port, path: u.pathname + u.search,
            timeout: timeoutMs, rejectUnauthorized: false,
        };
        const req = mod.get(opts, (res) => {
            const chunks = [];
            let size = 0;
            res.on("data", (d) => { chunks.push(d); size += d.length; if (size > 4_000_000) req.destroy(); });
            res.on("end", () => {
                if (res.statusCode !== 200) return resolve(null);
                const img = nativeImage.createFromBuffer(Buffer.concat(chunks));
                resolve(img.isEmpty() ? null : img);
            });
        });
        req.on("timeout", () => { req.destroy(); resolve(null); });
        req.on("error", () => resolve(null));
    });
}

ipcMain.handle("notify", async (event, payload) => {
    if (!Notification.isSupported()) return false;
    const p = payload || {};
    // Companion portrait when the page offers one, else the app icon.
    const portrait = p.icon ? await fetchIconImage(String(p.icon)) : null;
    const n = new Notification({
        title: String(p.title || "Rexclaw").slice(0, 100),
        body: String(p.body || "").slice(0, 250),
        icon: portrait || trayIconPath() || undefined,
        // Chime rather than nag: the toast is the message, the sound is the
        // OS default; nothing critical, so let it auto-dismiss.
        silent: false,
    });
    liveNotifications.push(n);
    while (liveNotifications.length > LIVE_NOTIFICATIONS_MAX) liveNotifications.shift();
    const release = () => {
        const i = liveNotifications.indexOf(n);
        if (i >= 0) liveNotifications.splice(i, 1);
    };
    n.on("click", () => {
        release();
        console.log("[notify] clicked → opening chat", { agentId: p.agentId, sessionId: p.sessionId });
        if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            if (!mainWindow.isVisible()) mainWindow.show();
            mainWindow.focus();
            mainWindow.webContents.send("open-companion-chat", {
                agentId: p.agentId || null,
                sessionId: p.sessionId || null,
            });
        }
    });
    n.on("failed", (ev, error) => { release(); console.warn("[notify] failed:", error); });
    n.show();
    return true;
});

ipcMain.handle("mascot-pin", (event, flag) => {
    // Mirror the page's toggle shell-side: the topmost guard and the
    // hide/show path both need to know it, and querying isAlwaysOnTop()
    // after a hide() round-trip is exactly what Windows is unreliable about.
    mascotPinned = !!flag;
    if (mascotWindow && !mascotWindow.isDestroyed()) {
        mascotWindow.setAlwaysOnTop(!!flag, "screen-saver");
    }
    return !!flag;
});

ipcMain.handle("mascot-size", (event, size) => {
    // Roaming holds the whole work area until it stops.
    if (!mascotWindow || mascotWindow.isDestroyed() || roamState) return false;
    // "Whole screen" preset: fill the current display's work area (taskbar
    // excluded) — no caps, no corner anchoring, the window simply becomes
    // the screen. Scroll-to-resize from there shrinks it back as usual.
    if (size && size.full) {
        try {
            const { screen } = require("electron");
            const wa = screen.getDisplayMatching(mascotWindow.getBounds()).workArea;
            mascotWindow.setResizable(true);
            mascotWindow.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height });
            mascotWindow.setResizable(false);
            return true;
        } catch (e) {
            return false;
        }
    }
    // No fixed caps: the work-area clamp below bounds every request to the
    // actual screen. The whole-screen preset sits exactly at it, so
    // scroll-to-resize has to step down from (and back up to) there, and
    // group calls widen the window per extra character.
    let width = Math.round(Math.max(220, Number(size && size.width) || 0));
    let height = Math.round(Math.max(320, Number(size && size.height) || 0));
    if (!width || !height) return false;
    // Clamp to the current display's work area — the biggest presets are
    // taller than a 1080p screen, and with the bottom edge pinned the
    // overflow would push the avatar's head off the top.
    try {
        const { screen } = require("electron");
        const wa = screen.getDisplayMatching(mascotWindow.getBounds()).workArea;
        if (height > wa.height) {
            width = Math.round(width * (wa.height / height));
            height = wa.height;
        }
        width = Math.min(width, wa.width);
    } catch (e) { /* no display info — keep the requested size */ }
    const b = mascotWindow.getBounds();
    // Anchor: presets grow around the bottom-right corner (the mascot
    // usually sits by the taskbar corner, which should stay put);
    // scroll-to-resize passes bottom-center so the character scales in
    // place. Bottom edge is pinned either way — her feet stay planted.
    // resizable:false blocks programmatic setBounds on some platforms, so
    // lift it for the call.
    const x = size && size.anchor === "bottom-center"
        ? b.x + Math.round((b.width - width) / 2)
        : b.x + b.width - width;
    mascotWindow.setResizable(true);
    mascotWindow.setBounds({
        x,
        y: b.y + b.height - height,
        width,
        height,
    });
    mascotWindow.setResizable(false);
    return true;
});

// Headset mode serves the app's own self-signed certificate — trust it for
// loopback only; anything else keeps Chromium's normal verdict.
app.on("certificate-error", (event, webContents, url, error, certificate, callback) => {
    let host = "";
    try { host = new URL(url).hostname; } catch (e) { /* fall through to deny */ }
    if (host === "127.0.0.1" || host === "localhost") {
        event.preventDefault();
        callback(true);
    } else {
        callback(false);
    }
});

// Right-click "Save as…" on any image/video, in every window — the popped-out
// viewer windows have no menu of their own, so this is the save path.
// downloadURL goes through Electron's default will-download flow, which shows
// the native save dialog.
// Text fields and selections get the usual Cut / Copy / Paste too: Electron
// ships no context menu at all, so right-click → Paste (the natural way to
// drop in an API key, especially on macOS) did nothing. A misspelled word
// leads with the spellchecker's suggestions and "Add to dictionary".
app.on("web-contents-created", (event, wc) => {
    wc.on("context-menu", (e, params) => {
        const items = [];
        if (params.misspelledWord) {
            for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
                items.push({ label: suggestion, click: () => wc.replaceMisspelling(suggestion) });
            }
            if (!items.length) items.push({ label: "No suggestions", enabled: false });
            items.push(
                { label: "Add to dictionary",
                  click: () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord) },
                { type: "separator" },
            );
        }
        if (params.srcURL && params.mediaType === "image") {
            items.push({ label: "Save image as…", click: () => wc.downloadURL(params.srcURL) });
            items.push({ label: "Copy image", click: () => wc.copyImageAt(params.x, params.y) });
        } else if (params.srcURL && params.mediaType === "video") {
            items.push({ label: "Save video as…", click: () => wc.downloadURL(params.srcURL) });
        }
        if (params.isEditable) {
            if (items.length && items[items.length - 1].type !== "separator") items.push({ type: "separator" });
            const f = params.editFlags;
            items.push(
                { role: "cut", enabled: f.canCut },
                { role: "copy", enabled: f.canCopy },
                { role: "paste", enabled: f.canPaste },
                { type: "separator" },
                { role: "selectAll", enabled: f.canSelectAll },
            );
        } else if (params.selectionText && params.selectionText.trim()) {
            if (items.length) items.push({ type: "separator" });
            items.push({ role: "copy" });
        }
        if (items.length) Menu.buildFromTemplate(items).popup();
    });
    // Navigation guard: the windows only ever show the app's own loopback
    // server. A file dropped outside a drop zone (or a plain link) would
    // otherwise navigate the whole window away — the app vanishes behind a
    // bare image with no way back. Web links go to the system browser like
    // target=_blank ones do; anything else (file://…) is simply dropped.
    wc.on("will-navigate", (e, url) => {
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return;
        e.preventDefault();
        if (/^https?:\/\//.test(url)) shell.openExternal(url);
    });
});

// A renderer that dies (GPU driver reset, out of memory) leaves its window
// blank — Electron has no "Aw, Snap!" page. Say so and offer the reload a
// browser would. destroy() rather than close(): the unsaved-changes guard
// would wait on a page that no longer exists.
app.on("render-process-gone", async (event, wc, details) => {
    if (quitting || details.reason === "clean-exit") return;
    console.error("[desktop] renderer gone:", details.reason, details.exitCode);
    const win = BrowserWindow.fromWebContents(wc);
    if (!win || win.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(win, {
        type: "warning",
        message: "This Rexclaw window stopped unexpectedly",
        detail: `Its page process ended (${details.reason}). Reload to carry on; `
            + "a call running in this window was cut off.",
        buttons: ["Reload", "Close window"],
        defaultId: 0,
        cancelId: 1,
    });
    if (win.isDestroyed()) return;
    if (response === 0) wc.reload();
    else win.destroy();
});

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on("second-instance", () => {
        // While popped out, the mascot is the app's face — focus it.
        if (mascotWindow && !mascotWindow.isDestroyed()) {
            mascotWindow.focus();
            return;
        }
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            if (!mainWindow.isVisible()) mainWindow.show();
            mainWindow.focus();
        }
    });

    app.whenReady().then(async () => {
        try {
            // Windows toasts are attributed by Application User Model ID.
            // An installer (Squirrel/NSIS) registers one on the Start Menu
            // shortcut and Electron picks it up; the zip build has no
            // installer, so set the id by hand AND register it (below), or
            // Windows refuses the toast ("notification type disabled").
            // No-op on other platforms.
            app.setAppUserModelId(APP_USER_MODEL_ID);
            ensureWindowsToastRegistration();
            // Drop the HTTP cache before the first load. The server didn't
            // always send Cache-Control on index.html, so shells that ran an
            // older version can have a heuristically-cached entry page (and
            // through it, the old hashed bundles) — which no one ever
            // force-reloads in an app window. Clearing only the HTTP cache
            // keeps localStorage (locale, UI prefs) intact, and costs
            // nothing meaningful against a localhost server.
            await session.defaultSession.clearCache();
            // Electron ships no screen-share picker: without this handler
            // every getDisplayMedia call (the Share-screen button /
            // take_screenshot / record_screen_clip) fails with "Not
            // supported". Our own thumbnail picker on every platform — the
            // standard Electron pattern. (macOS 15's native picker,
            // useSystemPicker, would bypass this handler and with it the
            // remembered source the mascot pop-out handoff re-arms.)
            // Cancelling denies the request (NotAllowedError), which the
            // web side already treats as a benign dismissal. 'loopback'
            // system audio is Windows-only; other platforms record silent.
            session.defaultSession.setDisplayMediaRequestHandler(
                (request, callback) => {
                    grantRoamAudio(callback).then((done) => {
                        if (!done) return showScreenSharePicker(request, callback);
                        return undefined;
                    }).catch(() => callback(null));
                },
            );
            // Downloads (the audio player's ⋮ → Download, download links,
            // "Save image as…"): ask for the path ourselves and hand it to
            // the item. Left to Electron's default save dialog, a recording
            // download never reached the chosen folder; setting the path
            // is the documented pattern and completes (tested over the
            // headset-mode https server too). A failure says so instead of
            // vanishing.
            session.defaultSession.on("will-download", (event, item, wc) => {
                const win = BrowserWindow.fromWebContents(wc) || mainWindow || undefined;
                const target = dialog.showSaveDialogSync(win, {
                    defaultPath: path.join(app.getPath("downloads"), item.getFilename()),
                });
                if (!target) { item.cancel(); return; }
                item.setSavePath(target);
                item.once("done", (e, state) => {
                    if (state === "interrupted") {
                        dialog.showErrorBox("Download failed", `${item.getFilename()} could not be saved.`);
                    }
                });
            });
            headsetAccess = !!loadSettings().headsetAccess;
            // "Open in mascot mode": boot straight to the desktop overlay.
            // The app window is still created (hidden) — it is where "pop
            // back in" lands, and window-all-closed quits the app.
            const startInMascot = !!loadSettings().startInMascot;
            adoptLoginShellPath();
            const port = await ensureServer();
            serverPort = port;
            createWindow(port, { show: !startInMascot });
            updater = createUpdater({
                getWindow: () => mainWindow,
                onChange: rebuildTrayMenu,
                stopServer: stopServerForUpdate,
                hasUnsavedEdits: () => mainUnsaved,
            });
            createTray();
            if (startInMascot) createMascotWindow(false);
            if (updater && loadSettings().updateCheckAtLaunch !== false) updater.check();
            // macOS Dock click. The main window exists until quit (only
            // hidden behind the mascot), so this is "show", not "create".
            app.on("activate", () => {
                if (mainWindow && !mainWindow.isDestroyed()) showApp();
                else createWindow(port);
            });
        } catch (err) {
            dialog.showErrorBox(
                "Rexclaw failed to start",
                `${err.message}\n\nIf this is the first run, execute run.sh / run.bat once ` +
                `so the Python environment and frontend are built.`,
            );
            app.quit();
        }
    });

    app.on("window-all-closed", () => {
        // The server is the app — no reason to keep it warm in the background
        // on any platform, macOS included.
        app.quit();
    });

    app.on("before-quit", () => {
        quitting = true;
        // Back to the remembered spot for next time, and the window feed off.
        if (roamState) saveSettings({ mascotBounds: roamState.prevBounds });
        stopRoam();
        stopServer();
    });
    // Accelerators are held process-wide — hand them back so a restart (or
    // another app) can claim them again.
    app.on("will-quit", () => { globalShortcut.unregisterAll(); hotkeyAccelerators = []; });
    process.on("exit", stopServer);
}
