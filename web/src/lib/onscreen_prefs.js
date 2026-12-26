// The on-screen avatar's switches (services/onscreen_avatar.js): whether you
// are shown beside your companion, and how. Per browser (localStorage), like
// the look prefs (render_prefs.js): the avatar view, the mascot and both
// settings windows read the same key, and a change in one shows in the others
// at once. Which avatar it is, and the tracking device's address, are the
// app's own settings (config onscreen_avatar_id, face_tracking_host).
import { useEffect, useState } from "react";

const STORAGE_KEY = "rexclaw.onscreen_avatar";
const CHANGE_EVENT = "rexclaw:onscreen-avatar";

const DEFAULTS = {
    on: false,
    place: "head",      // on their "head", or "beside" them
    size: 1,
    mirror: true,       // as in a mirror: lean to your left, it leans to the screen's left
    mouth: "auto",      // "auto" (camera, the microphone without one), "camera" or "mic"
    picked: "",         // which avatar Settings last saved, as a sign to ask for it anew
    neutral: null,      // your resting face and where you sit (services/face_solver.js)
};
export const SIZE_RANGE = [0.5, 2];

export function loadOnscreenPrefs() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { /* unreadable: the defaults */ }
    const prefs = { ...DEFAULTS, ...(raw && typeof raw === "object" ? raw : {}) };
    prefs.size = Math.max(SIZE_RANGE[0], Math.min(SIZE_RANGE[1], Number(prefs.size) || 1));
    return prefs;
}

/** Merge `patch` into the stored prefs; everyone subscribed hears of it. */
export function saveOnscreenPrefs(patch) {
    const next = { ...loadOnscreenPrefs(), ...patch };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch (e) { /* private mode */ }
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
    return next;
}

/** Hear of changes made in this window or any other. Returns the way out. */
export function onOnscreenPrefsChange(cb) {
    const onLocal = (ev) => cb(ev.detail);
    const onStorage = (ev) => { if (ev.key === STORAGE_KEY || ev.key === null) cb(loadOnscreenPrefs()); };
    window.addEventListener(CHANGE_EVENT, onLocal);
    window.addEventListener("storage", onStorage);
    return () => {
        window.removeEventListener(CHANGE_EVENT, onLocal);
        window.removeEventListener("storage", onStorage);
    };
}

/** React binding: [prefs, update(patch)]. */
export function useOnscreenPrefs() {
    const [prefs, setPrefs] = useState(loadOnscreenPrefs);
    useEffect(() => onOnscreenPrefsChange(setPrefs), []);
    return [prefs, saveOnscreenPrefs];
}
