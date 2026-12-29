import React, { useEffect, useRef, useState } from "react";
import { _t } from "../../lib/i18n";
import { GIFTS, MAX_MOONLIGHT, MAX_SPARK, newRun } from "./match3";
import { BOARD_RATIO, Board } from "./board";
import { party, picture } from "./fx";
import { CELEBRATE_MS, useGame, useGameKeys } from "./useGame";
import Companion, { HowTo, SoundControl } from "./Companion.jsx";

const PICTURES = ["heart", "star", "moon", "gem", "clover", "broken", "rose", "perfume", "musicbox"];
const GIFT_TEXT = {
    musicbox: ["Music box", "Stirs the whole board up."],
    perfume: ["Perfume", "The next move scores triple."],
    rose: ["Rose", "Turns every broken heart into a heart."],
};
const KIND_NAME = { heart: "hearts", star: "stars", moon: "moons", gem: "gems", clover: "clovers" };

const Token = ({ kind }) => <img className="hw_icon" src={picture(kind)} alt="" draggable="false" />;

/** The match-3 game with the companion standing beside it. As many tries as it
 *  takes; each finished one is reported. */
export default function Puzzle({ piece, keep, active, onFinish }) {
    const [run, setRun] = useState(() => newRun(piece.moves));
    const [phase, setPhase] = useState("play");      // play | won | lost
    const [helpOpen, setHelpOpen] = useState(true);
    const stage = useRef(null);
    const canvas = useRef(null);
    const score = useRef(null), spark = useRef(null), moves = useRef(null), gifts = useRef(null), wish = useRef(null);
    const hear = useRef(null);

    const { game, audio, fxRef } = useGame({
        music: "music_date", pictures: PICTURES, active,
        create: ({ fx, audio: sound, images }) => {
            fx.drift = { color: "#ff9ac6", rate: 1.6 };
            const at = (ref, x = 0.5, y = 0.5) => (ref.current ? fx.at(ref.current, x, y) : { x: 0, y: 0 });
            return new Board(canvas.current, {
                fx, audio: sound, images, target: piece.target, moves: piece.moves,
                on: (event, data) => hear.current?.(event, data),
                anchors: () => ({ score: at(score), spark: at(spark), moves: at(moves), moonlight: at(gifts, 0.1),
                    gifts: at(gifts), companion: at(wish, 0.5, -3) }),
            });
        },
    });
    useGameKeys(game, active, (ev) => game.key(ev.key));

    hear.current = (event, data) => {
        const them = stage.current;
        if (event === "run") {
            setRun(data);
            audio.setWarmth(data.fever ? 1 : 0.15 + (data.spark / MAX_SPARK) * 0.6);
        } else if (event === "step") {
            if (data.granted) {
                them?.react("wish");
                them?.tell(`The user just gave you the ${KIND_NAME[data.granted.kind]} you were asking for.`);
            } else if (data.feverStarted) {
                them?.react("fever");
                them?.tell("The user filled the spark: everything scores double for the next few moves.");
            } else if (data.chain >= 4) them?.react("chain5");
            else if (data.chain === 3) them?.react("chain4");
            else if (data.blasts.length) them?.react("blast");
            else if (data.chain === 2) them?.react("chain3");
            else if (data.gain.points < 0) them?.react("bad");
        } else if (event === "moved") {
            if (data.chain >= 4) {
                them?.tell(`The user set off a chain of ${data.chain} with one move. Score ${data.run.score} of ${piece.target}, `
                    + `${data.run.moves} moves left.`);
            }
        } else if (event === "nearly") {
            them?.react("nearly");
            them?.tell(`The user is nearly there: ${data.score} of ${piece.target}, ${data.moves} moves left.`);
        } else if (event === "gift") {
            them?.react("gift");
        } else if (event === "won" || event === "lost") {
            const won = event === "won";
            setPhase(event);
            them?.react(event);
            audio.duck(true);
            audio.play(won ? "win" : "lose", { gain: won ? 1 : 0.8 });
            if (won) party(game.fx, canvas.current, game.images.heart);
            else them?.tell(`The user ran out of moves at ${data.score} of ${piece.target}. They can try again.`);
            const kept = keep("game", { score: data.score, left: data.moves, best_chain: data.bestChain, wishes: data.wishes });
            if (won) setTimeout(() => kept.then(onFinish), CELEBRATE_MS);
        }
    };

    useEffect(() => {
        if (!game) return;
        stage.current?.tell(`The user has opened the puzzle "${piece.title}" and you are standing beside the board. `
            + `They need ${piece.target} points in ${piece.moves} moves. During the game you ask for one kind of token after another.`, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game]);

    const again = () => { audio.duck(false); setPhase("play"); game.fresh(); };

    return (
        <div className={"hw_game hw_game--puzzle" + (run.fever ? " is-fever" : "")}>
            <Companion piece={piece} active={active} stage={stage}>
                <div ref={wish} className="hw_wish" key={run.wishes}
                     title={_t("Clear this many of them, in as many moves as you like: points and a move back.")}>
                    <span>{_t("wants")}</span> <Token kind={run.wish.kind} />
                    <b>{Math.min(run.wish.got, run.wish.need)}/{run.wish.need}</b>
                    <div className="hw_tube"><i style={{ width: `${Math.min(100, (100 * run.wish.got) / run.wish.need)}%` }} /></div>
                </div>
            </Companion>
            <div className="hw_game_main">
                <div className="hw_meters">
                    <div ref={score} className="hw_meter hw_meter--score">
                        <span><strong key={run.score}>{run.score.toLocaleString()}</strong> / {piece.target.toLocaleString()}</span>
                        <div className="hw_tube"><i style={{ width: `${Math.min(100, (100 * run.score) / piece.target)}%` }} /></div>
                    </div>
                    <div ref={spark} className="hw_meter hw_meter--spark"
                         title={_t("Match hearts to raise it: everything after scores more. Full, it is fever: double points for a few moves.")}>
                        <span>{run.fever ? _t("Fever!") : _t("Spark")}</span>
                        <div>{Array.from({ length: MAX_SPARK }, (_, i) => (
                            <img key={i} src={picture("heart")} alt="" className={i < run.spark ? "is-lit" : ""} />))}</div>
                    </div>
                    <div ref={moves} className={"hw_meter hw_meter--moves" + (run.moves <= 3 ? " is-low" : "")}>
                        <span>{_t("Moves")}</span><strong key={run.moves}>{run.moves}</strong>
                    </div>
                </div>
                <div className="hw_board_wrap" style={{ aspectRatio: BOARD_RATIO }}>
                    <canvas ref={canvas} className="hw_canvas" aria-label={_t("The puzzle board")}
                            onPointerDown={(ev) => {
                                if (ev.button !== 0) return;
                                ev.currentTarget.setPointerCapture(ev.pointerId);
                                game?.down(ev);
                            }}
                            onPointerMove={(ev) => game?.move(ev)} onPointerUp={() => game?.up()} onPointerCancel={() => game?.cancel()} />
                    {helpOpen && (
                        <HowTo onPlay={() => setHelpOpen(false)}>
                            <li className="is-wide">{_t("Drag a token along its row or column, as far as you like, to line up three or more.")}</li>
                            <li><Token kind="heart" /> {_t("raises the spark: more points from then on")}</li>
                            <li><Token kind="star" /> {_t("gives moves back")}</li>
                            <li><Token kind="moon" /> {_t("pays for gifts")}</li>
                            <li><Token kind="clover" /> {_t("mends a broken heart")}</li>
                            <li><Token kind="gem" /> {_t("the most points")}</li>
                            <li><Token kind="broken" /> {_t("costs points and spark")}</li>
                            <li className="is-wide">{_t("Four in a row leave a charged token that clears its row and column. Five leave one that takes every token of its kind.")}</li>
                        </HowTo>
                    )}
                    {phase === "lost" && (
                        <div className="hw_over">
                            <h2>{_t("Out of moves")}</h2>
                            <p>{_t("%s points short.", (piece.target - run.score).toLocaleString())}</p>
                            <button className="btn btn-primary btn-lg" autoFocus onClick={again}>{_t("Try again")}</button>
                        </div>
                    )}
                    {phase === "won" && <h2 className="hw_won">{_t("You did it!")}</h2>}
                </div>
                <div className="hw_gifts" ref={gifts}>
                    <div className="hw_moonlight" title={_t("Match moons to fill it, then spend it on gifts.")}>
                        <Token kind="moon" />
                        <div className="hw_tube"><i style={{ width: `${(100 * run.moonlight) / MAX_MOONLIGHT}%` }} /></div>
                    </div>
                    {Object.entries(GIFTS).map(([name, { cost }]) => (
                        <button key={name} className={"hw_gift" + (name === "perfume" && run.triple ? " is-on" : "")}
                                disabled={phase !== "play" || run.moonlight < cost || (name === "perfume" && run.triple)}
                                title={_t(GIFT_TEXT[name][1])} onClick={() => game?.gift(name)}>
                            <img src={picture(name)} alt="" draggable="false" />
                            <span>{_t(GIFT_TEXT[name][0])}</span>
                            <small><Token kind="moon" />{cost}</small>
                        </button>
                    ))}
                    <button className="btn btn-sm" onClick={() => setHelpOpen(true)}>
                        {_t("How to play")}
                    </button>
                    <SoundControl audio={audio} />
                </div>
            </div>
            <canvas ref={fxRef} className="hw_fx" aria-hidden="true" />
        </div>
    );
}
