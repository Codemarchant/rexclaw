import React, { useEffect, useRef, useState } from "react";
import { _t } from "../../lib/i18n";
import { VeilView } from "./veil_view";
import { picture } from "./fx";
import { CELEBRATE_MS, useGame, useGameKeys } from "./useGame";
import Companion, { HowTo, SoundControl } from "./Companion.jsx";

// What makes this round different (the server draws one: homework.py UNVEIL_MODES).
const MODES = {
    jealous: ["The jealous one", "The spirit comes after you whenever you are cutting."],
    twins: ["Two spirits", "Two of them under the velvet. Cut them apart, and the one with less room is caught."],
    mending: ["Mending velvet", "The velvet grows back while you play. Don't dawdle."],
    dark: ["Lights out", "You only see what is near the butterfly. Watch for a glint of the spirit."],
    clock: ["Against the clock", "The clock is running. Every cut wins you some time back."],
    thorns: ["Thorn garden", "One thorn more, and another each time you get further."],
};
const CAUGHT = { thorn: "The thorns caught the user", fuse: "The user stopped in the middle of a cut and it burnt up",
    shadow: "The jealous spirit caught the user", cut: "The jealous spirit ran into the user's cut" };
const PICTURES = ["velvet", "butterfly", "imp", "imp2", "thorn", "moon", "star", "heart", "perfume"];

/** The reward's own shape, once its file says what it is. */
function useRatio(under) {
    const [ratio, setRatio] = useState(null);
    useEffect(() => {
        const el = document.createElement(under.video ? "video" : "img");
        const done = () => setRatio((el.videoWidth || el.naturalWidth || 1) / (el.videoHeight || el.naturalHeight || 1));
        // The game can be played even if the file will not load.
        el.onerror = () => setRatio(1);
        if (under.video) { el.preload = "metadata"; el.onloadedmetadata = done; } else el.onload = done;
        el.src = under.url;
        return () => { el.onload = el.onloadedmetadata = el.onerror = null; el.removeAttribute("src"); };
    }, [under]);
    return ratio;
}

/** The picture (or video) is the game: it lies under velvet, and comes out
 *  piece by piece as the butterfly cuts it free. */
export default function Unveil(props) {
    // The page is only given it while the piece is open: keep it for the end.
    const [under] = useState(props.piece.under);
    const ratio = useRatio(under);
    return ratio ? <Game {...props} under={under} ratio={ratio} /> : <div className="hw_game" />;
}

function Game({ piece, keep, active, onFinish, under, ratio }) {
    const [now, setNow] = useState({ percent: 0, lives: piece.lives, shield: false, time: null });
    const [modeName, modeText] = MODES[piece.mode] || MODES.jealous;
    const [phase, setPhase] = useState("play");
    const [helpOpen, setHelpOpen] = useState(true);
    const stage = useRef(null);
    const canvas = useRef(null);
    const video = useRef(null);
    const hear = useRef(null);

    const { game, audio, fxRef } = useGame({
        music: "music_unveil", pictures: PICTURES, active,
        create: ({ fx, audio: sound, images }) => {
            fx.drift = { color: "#c79bff", rate: 1.2 };
            return new VeilView(canvas.current, {
                fx, audio: sound, images, portrait: piece.agent_icon_url, ratio, difficulty: piece.difficulty, target: piece.target, lives: piece.lives, mode: piece.mode,
                on: (event, data) => hear.current?.(event, data),
            });
        },
    });
    useGameKeys(game, active, (ev) => game.key(ev.key, true), (ev) => game.key(ev.key, false));

    const what = under.video ? "video" : "picture";
    hear.current = (event, data) => {
        const them = stage.current;
        setNow(data);
        audio.setWarmth(0.35 + 0.65 * (data.percent / piece.target));
        if (event === "wish") {
            them?.react("wish");
            them?.tell(`The user uncovered your portrait on the velvet, so you blew a kiss, and it takes a patch off your ${what} for them.`);
        } else if (event === "caught") {
            them?.react("chain5");
            them?.tell("The user cut the two spirits apart and caught one of them. One is left.");
        } else if (event === "opened") {
            if (data.kiss) return;
            if (data.gain >= 10) {
                them?.react(data.gain >= 20 ? "chain5" : "chain4");
                them?.tell(`The user uncovered ${data.gain}% of your ${what} in one cut. ${data.percent}% of the ${piece.target}% needed is open now.`);
            } else if (data.gain >= 4) them?.react("chain3");
        } else if (event === "charm") {
            them?.react("gift");
        } else if (event === "hit") {
            them?.react("hit");
            them?.tell(`${CAUGHT[data.by]}: ${data.lives} ${data.lives === 1 ? "life" : "lives"} left, ${data.percent}% open.`);
        } else if (event === "won" || event === "lost") {
            const won = event === "won";
            setPhase(event);
            them?.react(event);
            audio.duck(true);
            audio.play(won ? "win" : "lose", { gain: won ? 1 : 0.8 });
            if (won) audio.play("unveil");
            else them?.tell(`The user ran out of ${data.by === "time" ? "time" : "lives"} with ${data.percent}% of the ${piece.target}% open. They can try again.`);
            const kept = keep("game", { score: data.percent, left: data.lives });
            if (won) setTimeout(() => kept.then(onFinish), CELEBRATE_MS + 1200);
        }
    };

    useEffect(() => {
        if (!game) return;
        stage.current?.tell(`The user has opened "${piece.title}" and is uncovering your ${what}, with you standing beside it. `
            + `They need ${piece.target}% open and have ${piece.lives} lives. This one is "${modeName}": ${modeText}`, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game]);

    // Silent while it is being uncovered; its sound comes with the reward.
    useEffect(() => {
        const el = video.current;
        if (el) { if (active) el.play().catch(() => {}); else el.pause(); }
    }, [active]);

    useEffect(() => { if (game) game.paused = helpOpen; }, [game, helpOpen]);

    const again = () => { audio.duck(false); setPhase("play"); game.fresh(); };
    const steer = (ev) => { if (ev.buttons & 1) game?.point(ev); };

    return (
        <div className="hw_game hw_game--unveil">
            <Companion piece={piece} active={active} stage={stage}>
                <div className="hw_lives" aria-label={_t("%s lives left", now.lives)}>
                    {Array.from({ length: Math.max(piece.lives, now.lives) }, (_, i) => (
                        <img key={i} src={picture("heart")} alt="" className={i < now.lives ? "is-lit" : ""} />))}
                    {now.shield && <img src={picture("perfume")} alt={_t("Shielded!")} className="is-lit" />}
                </div>
            </Companion>
            <div className="hw_game_main">
                <div className="hw_meters">
                    <div className="hw_meter hw_meter--score">
                        <span><strong key={now.percent}>{now.percent}%</strong> {_t("of %s% uncovered", piece.target)}</span>
                        <div className="hw_tube"><i style={{ width: `${Math.min(100, (100 * now.percent) / piece.target)}%` }} /></div>
                    </div>
                    {now.time !== null && (
                        <div className={"hw_meter hw_meter--moves" + (now.time <= 10 ? " is-low" : "")}>
                            <span>{_t("Seconds")}</span><strong key={now.time}>{now.time}</strong>
                        </div>
                    )}
                </div>
                <div className="hw_board_wrap hw_veil" style={{ aspectRatio: ratio, "--ratio": ratio }}>
                    {under.video
                        ? <video ref={video} src={under.url} muted loop playsInline autoPlay />
                        : <img src={under.url} alt="" draggable="false" />}
                    <canvas ref={canvas} className="hw_canvas" aria-label={_t("The covered picture")}
                            onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); steer(ev); }}
                            onPointerMove={steer} onPointerUp={() => game?.point(null)} onPointerCancel={() => game?.point(null)} />
                    {helpOpen && (
                        <HowTo onPlay={() => setHelpOpen(false)}>
                            <li className="is-wide hw_mode"><strong>{_t(modeName)}</strong> {_t(modeText)}</li>
                            <li className="is-wide">{_t("Arrow keys or WASD, or hold the mouse button (or a finger) where the butterfly should go.")}</li>
                            <li className="is-wide">{_t("Cut into the velvet and back out: the side without the spirit comes off. Stop halfway, and the cut burns up.")}</li>
                            <li className="is-wide"><strong>{_t("What glows red can hurt you right now:")}</strong></li>
                            <li><i className="hw_icon hw_imp" /> {_t("while you cut, if it touches you or the cut")}</li>
                            <li><img className="hw_icon" src={picture("thorn")} alt="" /> {_t("while you are out in the open")}</li>
                            <li className="is-wide"><img className="hw_icon hw_face" src={piece.agent_icon_url || picture("heart")} alt="" /> {_t("Uncover %s's portrait, and their kiss takes off a patch for you.", piece.agent_name)}</li>
                            <li className="is-wide hw_charms">
                                {[["moon", _t("It sleeps")], ["star", _t("Speed")], ["heart", _t("A life")], ["perfume", _t("A shield")]].map(([p, does]) => (
                                    <span key={p}><img className="hw_icon" src={picture(p)} alt="" /> {does}</span>))}
                            </li>
                        </HowTo>
                    )}
                    {phase === "lost" && (
                        <div className="hw_over">
                            <h2>{now.time === 0 ? _t("Out of time") : _t("No lives left")}</h2>
                            <p>{_t("%s% uncovered, %s% needed.", now.percent, piece.target)}</p>
                            <button className="btn btn-primary btn-lg" autoFocus onClick={again}>{_t("Try again")}</button>
                        </div>
                    )}
                </div>
                <div className="hw_gifts">
                    <button className="btn btn-sm" onClick={() => setHelpOpen(true)}>{_t("How to play")}</button>
                    <SoundControl audio={audio} />
                </div>
            </div>
            <canvas ref={fxRef} className="hw_fx" aria-hidden="true" />
        </div>
    );
}
