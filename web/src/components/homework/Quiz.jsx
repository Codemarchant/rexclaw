import React, { useEffect, useRef, useState } from "react";
import { _t } from "../../lib/i18n";
import { party } from "./fx";
import { effectsOver, useGame } from "./useGame";
import Companion, { SoundControl } from "./Companion.jsx";

/** A companion's quiz, one question at a time, with them looking on. The first
 *  answer stands; the server says whether it was right. `onFinish` leaves for
 *  the results, once the last answer has been read. */
export default function Quiz({ piece, act, busy, active, onFinish }) {
    const total = piece.questions.length;
    const nextOpen = () => {
        const i = piece.questions.findIndex((q) => q.given === undefined);
        return i < 0 ? total - 1 : i;
    };
    const [at, setAt] = useState(nextOpen);
    const [streak, setStreak] = useState(0);
    const panel = useRef(null), stage = useRef(null);
    const q = piece.questions[Math.min(at, total - 1)];
    const answered = q.given !== undefined;
    const last = piece.questions.every((x) => x.given !== undefined);
    const given = piece.questions.filter((x) => x.given !== undefined).length;
    const right = piece.questions.filter((x) => x.right).length;

    const { game, audio, fxRef } = useGame({
        music: "music_study", pictures: ["heart", "star", "broken"], active, create: effectsOver(panel),
    });
    useEffect(() => { audio.setWarmth(0.4 + 0.6 * (given / total)); }, [audio, given, total]);
    useEffect(() => {
        if (!game) return;
        stage.current?.tell(`The user has opened your quiz "${piece.title}" and you are standing beside them. ${total} questions`
            + `${piece.pass_mark ? `, ${piece.pass_mark} right to pass` : ""}.`, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game]);

    const answer = async (choice, button) => {
        const after = await act("answer", { question: at, choice });
        if (!after) return;
        const them = stage.current;
        const now = after.questions[at], good = now.right;
        const inARow = good ? streak + 1 : 0;
        setStreak(inARow);
        const done = after.state === "done", failed = after.must_retake;
        if (game) {
            const { fx, images } = game, p = fx.at(button);
            if (good) {
                fx.burst(p.x, p.y, { color: "#ffd66b", n: 34, speed: 420, size: 15, img: images.star, shards: 9 });
                fx.ring(p.x, p.y, { color: "#7dffb0", to: 200, width: 11 });
                if (inARow > 1) fx.word(_t("%s in a row!", inARow), p.x, p.y - 34, { size: 40, life: 1.4 });
            } else {
                fx.burst(p.x, p.y, { color: "#ff5a76", n: 18, speed: 260, size: 12, img: images.broken, shards: 6 });
            }
            if (done) party(fx, panel.current, images.heart);
        }
        if (good) audio.note("chime", Math.min(9, inARow * 2), { gain: 0.8 });
        else audio.play("break", { gain: 0.6 });
        if (done || failed) audio.play(done ? "win" : "lose", { gain: 0.8, delay: 0.35 });
        if (done) audio.duck(true);
        them?.react(done ? "won" : failed ? "lost" : good ? (inARow >= 3 ? "fever" : inARow === 2 ? "chain5" : "chain4") : "hit");
        them?.tell(`Question ${at + 1} of ${total}, "${now.question}": the user said "${now.options[choice]}", which is ${good ? "right" : "wrong"}.`
            + (failed ? ` That is ${after.right} right of the ${after.pass_mark} needed, so they have to take the quiz again.` : ""));
    };

    return (
        <div className="hw_game hw_game--study">
            <Companion piece={piece} active={active} stage={stage} />
            <div className="hw_game_main">
                <div className="hw_meters">
                    <div className="hw_meter hw_meter--score">
                        <span><strong key={right}>{right}</strong> {_t("right")}</span>
                        <div className="hw_quiz_dots" aria-label={_t("%s of %s", at + 1, total)}>
                            {piece.questions.map((x, i) => (
                                <i key={i} className={(i === at ? "is-now " : "") + (x.given === undefined ? "" : x.right ? "is-right" : "is-wrong")} />
                            ))}
                        </div>
                    </div>
                    <div className="hw_meter hw_meter--moves">
                        <span>{_t("In a row")}</span><strong key={streak}>{streak}</strong>
                    </div>
                </div>
                <div ref={panel} className="hw_quiz">
                    <h2 key={at} className="hw_quiz_question">{q.question}</h2>
                    <div className="hw_quiz_options">
                        {q.options.map((o, i) => (
                            <button key={i} disabled={answered || busy}
                                    className={answered && i === q.answer ? "is-right" : answered && i === q.given ? (q.right ? "is-right" : "is-wrong") : ""}
                                    onClick={(ev) => answer(i, ev.currentTarget)}>
                                {o}
                            </button>
                        ))}
                    </div>
                    {answered && (
                        <div className={"hw_quiz_verdict " + (q.right ? "is-right" : "is-wrong")} role="status">
                            <strong>{q.right ? _t("Right!") : _t("Not quite.")}</strong> {q.comment}
                        </div>
                    )}
                    {answered && !last && (
                        <button className="btn btn-primary btn-lg" autoFocus onClick={() => { audio.play("slide", { gain: 0.5 }); setAt(nextOpen()); }}>{_t("Next")}</button>
                    )}
                    {piece.state === "done" && (
                        <button className="btn btn-primary btn-lg" autoFocus onClick={onFinish}>{_t("Finish")}</button>
                    )}
                    {piece.must_retake && (
                        <div className="hw_quiz_retake">
                            <p>{_t("%s of %s right. You need %s to pass.", piece.right, total, piece.pass_mark)}</p>
                            <button className="btn btn-primary btn-lg" disabled={busy}
                                    onClick={async () => { await act("retake"); setAt(0); setStreak(0); }}>{_t("Take it again")}</button>
                        </div>
                    )}
                </div>
                <div className="hw_gifts"><SoundControl audio={audio} /></div>
            </div>
            <canvas ref={fxRef} className="hw_fx" aria-hidden="true" />
        </div>
    );
}
