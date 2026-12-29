// What the homework games need around them: the effects canvas, sound, the
// pictures, and a frame loop that rests while the tab is out of sight.
import { useEffect, useRef, useState } from "react";
import { Effects, loadPictures } from "./fx";
import { GameAudio } from "./audio";

// A win stays on screen this long before the results.
export const CELEBRATE_MS = 3200;

/** Keys for the game, while nothing else on the page wants them. `space`: the
 *  game has it even with a button in focus (one just clicked keeps it). */
export function useGameKeys(game, active, down, up = null, { space = false } = {}) {
    const now = useRef(null);
    now.current = { down, up };
    useEffect(() => {
        if (!game || !active) return undefined;
        const held = new Map();   // key code → its keydown
        const onDown = (ev) => {
            if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
            const on = ev.target.tagName;
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(on) || (on === "BUTTON" && (ev.key === "Enter" || (ev.key === " " && !space)))) return;
            held.set(ev.code, ev);
            if (now.current.down(ev)) ev.preventDefault();
        };
        // Let go under the name it was pressed by: "a" may come up as "A".
        const onUp = (ev) => {
            const was = held.get(ev.code) || ev;
            held.delete(ev.code);
            if (now.current.up?.(was)) ev.preventDefault();
        };
        // The window doesn't hear a key come up while it is behind another.
        const letGo = () => { for (const ev of held.values()) now.current.up?.(ev); held.clear(); };
        window.addEventListener("keydown", onDown);
        window.addEventListener("keyup", onUp);
        window.addEventListener("blur", letGo);
        return () => {
            window.removeEventListener("keydown", onDown);
            window.removeEventListener("keyup", onUp);
            window.removeEventListener("blur", letGo);
            letGo();
        };
    }, [game, active, space]);
}

/** For useGame's `create`, where the page itself is the game (lines, quiz):
 *  the effects over the element in `ref`, and nothing to run each frame.
 *  `drift`: motes floating over the whole scene. */
export const effectsOver = (ref, { drift = true } = {}) => ({ fx, images }) => {
    if (drift) fx.drift = { color: "#ffd98a", rate: 1.1 };
    return { canvas: ref.current, fx, images, tick() {}, resize() {}, close() {} };
};

/** `create({fx, audio, images})` builds the game once the pictures are in; it
 *  needs tick(dt), resize() and close(). Returns {game, audio, fxRef}. */
export function useGame({ music, pictures, active, create }) {
    const [audio] = useState(() => new GameAudio(music));
    const [game, setGame] = useState(null);
    const fxRef = useRef(null);
    const fx = useRef(null);

    useEffect(() => {
        let gone = false, made = null;
        fx.current = new Effects(fxRef.current);
        loadPictures(pictures).then((images) => {
            if (gone) return;
            made = create({ fx: fx.current, audio, images });
            setGame(made);
            window.__homeworkGame = made;   // debug handle, like the renderer's
        }).catch((e) => console.error("[homework] the game's pictures did not load", e));
        return () => { gone = true; made?.close(); audio.close(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!active) return undefined;
        const wake = () => audio.start();
        const el = fxRef.current.parentElement;
        el.addEventListener("pointerdown", wake);
        window.addEventListener("keydown", wake);
        return () => { el.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); };
    }, [audio, active]);

    useEffect(() => {
        audio.suspend(!active);
        if (!game || !active) return undefined;
        const fit = () => { fx.current.resize(); game.resize(); };
        fit();
        const watch = new ResizeObserver(fit);
        watch.observe(fxRef.current);
        watch.observe(game.canvas);
        let frame = 0, last = performance.now();
        const loop = (now) => {
            frame = requestAnimationFrame(loop);
            const dt = Math.min(0.1, (now - last) / 1000);
            last = now;
            game.tick(dt);
            fx.current.tick(dt);
        };
        frame = requestAnimationFrame(loop);
        return () => { cancelAnimationFrame(frame); watch.disconnect(); };
    }, [game, active, audio]);

    return { game, audio, fxRef };
}
