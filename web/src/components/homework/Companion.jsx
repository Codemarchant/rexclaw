import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { _t } from "../../lib/i18n";
import { useReactive } from "../../lib/reactive";
import { uiState } from "../../lib/ui_state";
import { voice } from "../../services";
import { avatarRenderer } from "../../services/avatar_renderer";
import AvatarCanvas from "../AvatarCanvas.jsx";
import Portrait from "../Portrait.jsx";

const clip = (name) => `/assets/vrma/${name}.vrma`;
// How they take what happens: a face, and for the bigger moments a gesture.
// `mood` picks which of their own lines goes with it (cheers or setbacks);
// `strong` cuts into a gesture that is still playing.
const REACTIONS = {
    chain3: { face: "happy" },
    chain4: { face: "happy", gesture: "Clapping", mood: "cheers" },
    chain5: { face: "surprised", gesture: "Jump", mood: "cheers" },
    blast: { face: "surprised", gesture: "Clapping" },
    fever: { face: "happy", gesture: "VRMA_05_spin", mood: "cheers", strong: true },
    wish: { face: "happy", gesture: "BlowKiss", mood: "cheers" },
    gift: { face: "happy", gesture: "Blush" },
    nearly: { face: "happy", gesture: "VRMA_03_peace_sign", mood: "cheers" },
    bad: { face: "sad", mood: "setbacks" },
    hit: { face: "surprised", gesture: "Surprised", mood: "setbacks" },
    lost: { face: "sad", gesture: "Sad", mood: "setbacks", strong: true },
    won: { face: "happy", gesture: "Jump", mood: "cheers", strong: true },
};
// Long enough to read before the next line replaces it.
const LINE_MS = 4500;

/** Borrows the companion's avatar from the Voice view while a piece is open,
 *  and gives them their lines. `stage` (a ref) takes react(name), which leaves
 *  the body alone with `still`. In a call with them, `tell` passes a moment
 *  on, so they talk about it themselves. Returns whether the avatar is here to
 *  be shown, and the line to show: their instructions until something happens,
 *  or, with `brief`, only what they say to what happens, and only for as long
 *  as it takes to read. */
export function useStage(piece, active, stage, { brief = false } = {}) {
    const ui = useReactive(uiState);
    const call = useReactive(voice.state);
    const id = piece.agent_id;
    const [line, setLine] = useState({ text: brief ? "" : piece.instructions, at: 0 });
    const next = useRef({ cheers: 0, setbacks: 0 });
    useEffect(() => {
        if (!brief || !line.at) return undefined;
        const t = setTimeout(() => setLine((now) => ({ ...now, text: "" })), LINE_MS);
        return () => clearTimeout(t);
    }, [brief, line.at]);

    useEffect(() => {
        if (!active) return undefined;
        uiState.stageAgentId = id;
        return () => { uiState.stageAgentId = null; };
    }, [active, id]);

    // Popped out in a window of its own, the avatar stays there.
    const away = avatarRenderer.activeCanvas && avatarRenderer.activeCanvas.ownerDocument !== document;
    const onStage = active && ui.stageShown === id && !away && !ui.immersive;
    const inCall = call.status === "live" && !!voice.legOf(id);

    useEffect(() => {
        if (!onStage) return undefined;
        const before = avatarRenderer._fullBody;
        avatarRenderer.setFullBodyMode(true);
        return () => avatarRenderer.setFullBodyMode(before);
    }, [onStage]);

    const react = useCallback((name, { still = false } = {}) => {
        const r = REACTIONS[name];
        if (!r) return;
        if (onStage) {
            avatarRenderer.setEmotion(r.face, { explicit: false, marks: !!r.gesture });
            if (r.gesture && !still && (r.strong || !avatarRenderer.isGestureBusy())) avatarRenderer.playGesture(clip(r.gesture));
        }
        const lines = r.mood ? piece[r.mood] : [];
        if (!lines.length || voice.legOf(id)) return;
        setLine((now) => {
            if (!r.strong && Date.now() - now.at < LINE_MS) return now;
            const n = next.current[r.mood]++;
            return { text: lines[n % lines.length], at: Date.now() };
        });
    }, [onStage, id, piece]);
    useImperativeHandle(stage, () => ({
        react,
        tell: (text, speak = true) => voice.homeworkMoment(id, text, { speak }),
    }), [react, id]);

    return { onStage, says: inCall && line.at ? "" : line.text };
}

/** The companion beside an open piece of homework: their own avatar when it can
 *  be borrowed, their portrait otherwise, with what they say above it. */
export default function Companion({ piece, active, stage, children }) {
    const { onStage, says } = useStage(piece, active, stage);
    return (
        <div className="hw_companion">
            <div className="hw_companion_says" aria-live="polite">
                {says && <p key={says}>{says}</p>}
            </div>
            <div className="hw_companion_body">
                {onStage ? <AvatarCanvas size="stage" /> : <Portrait url={piece.agent_icon_url} title={piece.agent_name} />}
            </div>
            <div className="hw_companion_foot">
                <strong>{piece.agent_name}</strong>
                {children}
            </div>
        </div>
    );
}

/** How the game goes, over the board until they press Play (which is also the
 *  click browsers want before they let any sound out). */
export function HowTo({ onPlay, children }) {
    return (
        <div className="hw_over hw_howto">
            <ul>{children}</ul>
            <button className="btn btn-primary btn-lg" autoFocus onClick={onPlay}>{_t("Play")}</button>
        </div>
    );
}

/** Sound effects and music, each on or off, and how loud they are. */
export function SoundControl({ audio }) {
    const [prefs, setPrefs] = useState(audio.prefs);
    const change = (c) => { audio.start(); audio.setPrefs(c); setPrefs({ ...audio.prefs }); };
    const toggle = (what, name, icon) => (
        <button className={"btn btn-sm" + (prefs[what] ? "" : " is-off")} title={name} aria-label={name} aria-pressed={prefs[what]}
                onClick={() => change({ [what]: !prefs[what] })}>
            <i className={`fa ${icon}`} />
        </button>
    );
    return (
        <div className="hw_sound">
            {toggle("effects", _t("Sound effects"), "fa-volume-up")}
            {toggle("music", _t("Music"), "fa-music")}
            <input type="range" min="0" max="1" step="0.05" value={prefs.volume} aria-label={_t("Volume")} disabled={!prefs.effects && !prefs.music}
                   // In focus it would go on taking the game's arrow keys.
                   onPointerUp={(ev) => ev.target.blur()} onChange={(ev) => change({ volume: Number(ev.target.value) })} />
        </div>
    );
}
