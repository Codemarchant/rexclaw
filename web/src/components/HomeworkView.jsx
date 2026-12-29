import React, { useEffect, useRef, useState } from "react";
import { _t, i18nState } from "../lib/i18n";
import { useReactive } from "../lib/reactive";
import { uiState } from "../lib/ui_state";
import { notification } from "../lib/notification";
import { confirmAsk } from "../lib/confirm";
import { homework, homeworkDo, homeworkState, bubbles, fromNow, stamp } from "../lib/homework";
import Portrait from "./Portrait.jsx";
import Lines from "./homework/Lines.jsx";
import Prize from "./homework/Prize.jsx";
import Puzzle from "./homework/Puzzle.jsx";
import Quiz from "./homework/Quiz.jsx";
import Rush from "./homework/Rush.jsx";
import Unveil from "./homework/Unveil.jsx";

const TYPES = {
    lines: { label: "Write lines", icon: "fa-pencil", Play: Lines },
    puzzle: { label: "Puzzle", icon: "fa-heart", Play: Puzzle },
    quiz: { label: "Quiz", icon: "fa-question-circle", Play: Quiz },
    unveil: { label: "Unveiling", icon: "fa-picture-o", Play: Unveil },
    rush: { label: "Heart Rush", icon: "fa-bolt", Play: Rush },
};
const DIFFICULTY = { easy: "Easy", normal: "Normal", hard: "Hard" };
const STATE = { done: "Done", skipped: "Skipped", cancelled: "Taken back" };
// While a companion's answer is on its way.
const ANSWER_POLL_MS = 2000;
// Between tries to save how a game went.
const KEEP_AGAIN_MS = 3000;

const typeOf = (h) => TYPES[h.type] || { label: h.type, icon: "fa-pencil-square-o", Play: null };

/** The Homework tab: what companions have set, and the piece that is open. */
export default function HomeworkView({ active }) {
    const s = useReactive(homeworkState);
    useEffect(() => { homeworkState.onScreen = active; if (active) homework.refresh(); }, [active]);
    return s.openId
        ? <Piece key={s.openId} id={s.openId} active={active} onClose={() => { homeworkState.openId = null; homework.refresh(); }} />
        : <List items={s.items} enabled={s.enabled} />;
}

function List({ items, enabled }) {
    const open = items.filter((h) => h.state === "open");
    const past = items.filter((h) => h.state !== "open");
    const remove = async (h) => {
        if (!(await confirmAsk(_t("Delete \"%s\"?", h.title)))) return;
        try {
            await homeworkDo(h.id, "delete");
            homework.refresh();
        } catch (e) {
            notification.add(e.message, { type: "danger" });
        }
    };
    return (
        <div className="rx_settings hw_page">
            <div className="rx_settings_inner">
                {!open.length && (
                    <section className="hw_empty">
                        <i className="fa fa-pencil-square-o" />
                        <h3>{_t("No homework right now")}</h3>
                        <p>{enabled
                            ? _t("Your companions set it when they feel like it, or when you ask: \"give me something to do\".")
                            : _t("Turn on Homework for a companion on the Companions tab, and they can set you some.")}</p>
                        {!enabled && (
                            <button className="btn btn-primary" onClick={() => { uiState.requestedTab = "companions"; }}>
                                {_t("Open Companions")}
                            </button>
                        )}
                    </section>
                )}
                <div className="hw_cards">
                    {open.map((h) => <Card key={h.id} h={h} />)}
                </div>
                {!!past.length && (
                    <section>
                        <h3>{_t("Handed in")}</h3>
                        <ul className="hw_past">
                            {past.map((h) => (
                                <li key={h.id}>
                                    <button onClick={() => { homeworkState.openId = h.id; }} disabled={h.state === "cancelled"}>
                                        <Portrait url={h.agent_icon_url} />
                                        <span className="hw_past_title">
                                            <strong>{h.title}</strong>
                                            <small>{_t(typeOf(h).label)} · {_t(STATE[h.state])} {fromNow(h.completed_at, i18nState.locale)}</small>
                                        </span>
                                        {h.grade && <Stamp grade={h.grade} small />}
                                    </button>
                                    <button className="btn btn-sm btn-link" title={_t("Delete")} aria-label={_t("Delete")} onClick={() => remove(h)}>
                                        <i className="fa fa-trash-o" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </div>
    );
}

function Card({ h }) {
    const kind = typeOf(h);
    const late = h.due_at && stamp(h.due_at) < new Date();
    return (
        <button className={`hw_card hw_card--${h.type}`} onClick={() => { homeworkState.openId = h.id; }}>
            <span className="hw_card_kind"><i className={`fa ${kind.icon}`} /> {_t(kind.label)}</span>
            <strong className="hw_card_title">{h.title}</strong>
            <span className="hw_card_from">
                <Portrait url={h.agent_icon_url} /> {h.agent_name}
            </span>
            <span className="hw_card_tags">
                {h.type !== "quiz" && <em>{_t(DIFFICULTY[h.difficulty])}</em>}
                {h.due_at && <em className={late ? "is-late" : ""}>{late ? _t("Was due %s", fromNow(h.due_at, i18nState.locale)) : _t("Due %s", fromNow(h.due_at, i18nState.locale))}</em>}
                {h.sealed_picture && <em className="is-prize"><i className="fa fa-picture-o" /> {_t("Sealed picture")}</em>}
                {h.sealed_video && <em className="is-prize"><i className="fa fa-film" /> {_t("Sealed video")}</em>}
                {h.sealed_letter && <em className="is-prize"><i className="fa fa-envelope" /> {_t("Sealed letter")}</em>}
            </span>
            <span className="hw_bar"><i style={{ width: `${100 * h.fraction}%` }} /></span>
        </button>
    );
}

function Stamp({ grade, comment, small }) {
    return (
        <span className={"hw_stamp" + (small ? " hw_stamp--small" : "")}>
            {grade && <b>{grade}</b>}
            {comment && <span>{comment}</span>}
        </span>
    );
}

/** One piece: its activity while it is open, what it earned once it is done. */
function Piece({ id, active, onClose }) {
    const [piece, setPiece] = useState(null);
    const [busy, setBusy] = useState(false);
    // The last step stays up: a quiz until they have read the answer, a game
    // while it celebrates.
    const [reading, setReading] = useState(false);
    const alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        homeworkDo(id, "open").then((p) => { if (alive.current) setPiece(p); })
            .catch((e) => { notification.add(e.message, { type: "danger" }); onClose(); });
        return () => { alive.current = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const act = async (action, params) => {
        setBusy(true);
        try {
            const after = await homeworkDo(id, action, params);
            if (alive.current) setPiece(after);
            if (after.state !== "open") {
                setReading(action !== "skip");
                homework.refresh();
            }
            return after;
        } catch (e) {
            notification.add(e.message, { type: "warning" });
            return null;
        } finally {
            if (alive.current) setBusy(false);
        }
    };

    /** How a game went. It is sent until the server has it, so that nothing
     *  won is lost to a request that failed. */
    const keep = async (action, params) => {
        for (let tries = 0; ; tries++) {
            try {
                const after = await homeworkDo(id, action, params);
                if (alive.current) {
                    setPiece(after);
                    if (after.state !== "open") setReading(true);
                }
                if (after.state !== "open") homework.refresh();
                return after;
            } catch (e) {
                // Refused, so asking again won't help: the piece as it stands.
                if (e.status >= 400 && e.status < 500) {
                    if (alive.current) notification.add(e.message, { type: "warning" });
                    const now = await homeworkDo(id, "show").catch(() => null);
                    if (now && alive.current) setPiece(now);
                    return now;
                }
                if (!tries) notification.add(_t("Your result isn't saved yet. Trying again…"), { type: "warning" });
                await new Promise((done) => { setTimeout(done, KEEP_AGAIN_MS); });
            }
        }
    };

    // The answer comes a few seconds after the last step, or after a skip. In a
    // call the companion takes it there; hung up before they did, they write.
    const waiting = !!piece && piece.state !== "open" && !piece.reply_text && !piece.reply_error
        && (piece.notice === "pending" || piece.replying);
    useEffect(() => {
        if (!waiting) return undefined;
        const t = setInterval(async () => {
            try {
                const after = await homeworkDo(id, "show");
                if (!alive.current) return;
                setPiece(after);
                if (after.reply_text) homework.refresh();
            } catch (e) { /* asked again in a moment */ }
        }, ANSWER_POLL_MS);
        return () => clearInterval(t);
    }, [waiting, id]);

    if (!piece) return <div className="hw_play" />;
    const kind = typeOf(piece);
    const done = piece.state === "done";
    const open = piece.state === "open";
    const playing = open || reading;
    const skip = async () => {
        if (!(await confirmAsk(_t("Skip this homework? %s will hear about it right away, and anything sealed stays sealed.", piece.agent_name)))) return;
        await act("skip");
    };
    return (
        <div className={`hw_play hw_play--${piece.type}` + (done ? " is-done" : "")}>
            <header className="hw_play_head">
                <button className="btn btn-sm" onClick={onClose}><i className="fa fa-arrow-left" /> {_t("All homework")}</button>
                <h1>{piece.title}</h1>
                {open && <button className="btn btn-sm" disabled={busy} onClick={skip}>{_t("Skip")}</button>}
            </header>
            <div className={"hw_play_body" + (playing ? " hw_play_body--game" : "")}>
                {!playing && <Says piece={piece} waiting={waiting} />}
                <div className="hw_play_main">
                    {playing ? <kind.Play piece={piece} act={act} keep={keep} busy={busy} active={active} onFinish={() => setReading(false)} />
                        : done ? <Finished piece={piece} onAgain={() => setReading(true)} />
                            : <p className="hw_skipped">{_t("Skipped.")}</p>}
                </div>
                {open && (piece.tease || piece.sealed_letter) && (
                    <aside className="hw_prize">
                        {piece.tease && (
                            <figure>
                                <img src={piece.tease.url} alt="" style={{ aspectRatio: piece.tease.ratio }} />
                                <i className="fa fa-lock" />
                            </figure>
                        )}
                        {piece.sealed_letter && <div className="hw_envelope"><i className="fa fa-envelope" /></div>}
                        <p>{piece.tease ? _t("Yours when you finish. It clears a little as you go.") : _t("A letter, for when you finish.")}</p>
                    </aside>
                )}
            </div>
        </div>
    );
}

/** What the companion says once it is over. While it is open they stand beside
 *  it and do their own talking (homework/Companion.jsx). */
function Says({ piece, waiting }) {
    const lines = (piece.reply_text ? bubbles(piece.reply_text)
        : [piece.on_call ? _t("%s knows. Listen.", piece.agent_name)
            : piece.reply_error ? _t("%s couldn't answer just now, and will hear about it when you next talk.", piece.agent_name)
                : null]).filter(Boolean);
    const openChat = () => {
        uiState.pendingResume = { mode: "text", sessionId: piece.reply_session_id, agentId: piece.agent_id };
        uiState.requestedTab = "chat";
    };
    return (
        <div className="hw_says">
            <Portrait url={piece.agent_icon_url} title={piece.agent_name} />
            <div className="hw_says_lines" aria-live="polite">
                {lines.map((l) => <p key={l}>{l}</p>)}
                {waiting && !piece.on_call && <p className="hw_says_typing" aria-label={_t("%s is writing", piece.agent_name)}><i /><i /><i /></p>}
                {piece.reply_text && (
                    <button className="btn btn-sm btn-link" onClick={openChat}>{_t("Answer in chat")}</button>
                )}
            </div>
        </div>
    );
}

function Finished({ piece, onAgain }) {
    const r = piece.result;
    const facts = {
        lines: () => _t("%s lines written", piece.count),
        puzzle: () => _t("%s points, on try %s", r.score.toLocaleString(), r.tries),
        quiz: () => _t("%s of %s right", r.right, piece.questions.length),
        unveil: () => _t("%s% uncovered, on try %s", r.score, r.tries),
        rush: () => _t("Level %s beaten on run %s. High score: %s", piece.goal, r.tries, piece.high_score.toLocaleString()),
    }[piece.type]?.();
    return (
        <div className="hw_done">
            <div className="hw_done_head">
                <h2>{_t("Done!")}</h2>
                <p>{facts}</p>
                {piece.type === "rush" && (
                    <button className="btn btn-primary" onClick={onAgain}><i className="fa fa-trophy" /> {_t("Play for the high score")}</button>
                )}
                {(piece.grade || piece.grade_comment) && <Stamp grade={piece.grade} comment={piece.grade_comment} />}
            </div>
            <Prize piece={piece} />
        </div>
    );
}
