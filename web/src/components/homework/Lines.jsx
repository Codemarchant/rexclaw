import React, { useEffect, useRef, useState } from "react";
import { _t } from "../../lib/i18n";
import { CELEBRATE_MS, effectsOver, useGame } from "./useGame";
import Companion, { SoundControl } from "./Companion.jsx";

// Curly quotes, dashes and the like count as the plain ones a keyboard has,
// as on the server (homework.py _keyboard).
const PLAIN = { "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u00a0": " " };
const plain = (s) => s.normalize("NFC").replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u00a0]/g, (c) => PLAIN[c]);

// The player's own choice, remembered: whether punctuation has to be typed.
const PUNCTUATION_KEY = "rexclaw.homework.punctuation";
const readPunctuation = () => { try { return localStorage.getItem(PUNCTUATION_KEY) !== "off"; } catch (e) { return true; } };
const LETTER = /[\p{L}\p{M}\p{N}]/u;

/** What was typed, laid over the line: `shown` has {c, ok} for every character
 *  reached, `next` is where they are. With `loose`, punctuation fills itself in:
 *  leaving it out or adding some is all the same. */
function trace(chars, target, same, loose) {
    const shown = target.map(() => null);
    if (!loose) {
        chars.forEach((c, i) => { if (i < target.length) shown[i] = { c, ok: same(c, target[i]) }; });
        return { shown, next: chars.length, extra: chars.slice(target.length).join(""),
            wrong: chars.some((c, i) => !same(c, target[i] || "")), complete: chars.join("") === target.join("") };
    }
    let i = 0, extra = "", wrong = false;
    const fill = () => { shown[i] = { c: target[i], ok: true }; i += 1; };
    const mark = (t) => t !== undefined && t !== " " && !LETTER.test(t);
    for (const c of chars) {
        if (c !== " " && !LETTER.test(c)) { if (target[i] === c) fill(); continue; }
        const from = i;
        while (mark(target[i])) fill();
        if (c === " ") {
            if (target[i] === " ") fill();
            else if (i === from && target[i - 1] !== " " && i < target.length) { shown[i] = { c, ok: false }; i += 1; wrong = true; }
            continue;
        }
        // "well - yes" typed as "well yes": the second space goes with the dash.
        while (i > from && (target[i] === " " || mark(target[i]))) fill();
        if (i >= target.length) { extra += c; wrong = true; continue; }
        const ok = same(c, target[i]);
        shown[i] = { c, ok };
        wrong ||= !ok;
        i += 1;
    }
    const complete = !wrong && !target.slice(i).some((t) => LETTER.test(t));
    return { shown, next: i, extra, wrong, complete };
}

// Chalk lines kept on the board: the latest ones, so it never overflows.
const SHOWN = 7;
// Lines without a slip in a row, for a fuss to be made of it.
const STREAK = 5;
// Words a minute means nothing where a key press isn't a letter.
const NO_WPM = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/** Writing lines on a chalkboard, with the companion looking on. On hard, a
 *  wrong character wipes the line; otherwise it is marked and can be
 *  corrected, and Enter hands the line in. */
export default function Lines({ piece, act, active, onFinish }) {
    const target = [...plain(piece.text)];
    const hard = piece.difficulty === "hard";
    const [punctuation, setPunctuation] = useState(readPunctuation);
    // A line with no letters in it ("<3 <3") has only its characters.
    const loose = !punctuation && target.some((c) => LETTER.test(c));
    const same = (c, t) => (hard ? c === t : c.toLowerCase() === t.toLowerCase());
    const [typed, setTyped] = useState("");
    // Lines written, ahead of the server's count while its answer is under way.
    const [done, setDone] = useState(piece.done);
    const [wiped, setWiped] = useState(0);
    const [streak, setStreak] = useState(0);
    const [speed, setSpeed] = useState(null);
    const [won, setWon] = useState(false);
    const composing = useRef(false);
    const slips = useRef(0);
    const line = useRef({ flawed: false, from: 0 });   // the one being written
    const waiting = useRef(Promise.resolve());
    const input = useRef(null), board = useRef(null), chalk = useRef(null), stage = useRef(null);

    const { game, audio, fxRef } = useGame({
        // Words over the board, but no particles: they get in the way of reading.
        music: "music_study", pictures: [], active, create: effectsOver(board, { drift: false }),
    });
    useEffect(() => { if (active) input.current?.focus(); }, [active]);
    useEffect(() => { audio.setWarmth(0.35 + 0.65 * (done / piece.count)); }, [audio, done, piece.count]);
    useEffect(() => {
        if (!game) return;
        stage.current?.tell(`The user has opened "${piece.title}" and is writing out "${piece.text}", with you standing beside `
            + `the board. ${piece.done} of ${piece.count} lines are written.`, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game]);

    /** A line went down: a chime, and a word at every quarter of the way. */
    const celebrate = (now, clean) => {
        const them = stage.current, { count } = piece;
        const quarter = (n) => Math.floor((4 * n) / count);
        const passed = now < count && quarter(now) > quarter(now - 1);
        const inARow = clean > 0 && clean % STREAK === 0;
        audio.note("chime", Math.min(9, clean), { gain: 0.6 });
        if (passed) audio.play("star", { gain: 0.7, delay: 0.1 });
        if (game && chalk.current && (passed || inARow)) {
            const mid = game.fx.at(chalk.current);
            game.fx.word(passed ? _t("%s to go!", count - now) : _t("%s in a row!", clean), mid.x, mid.y - 40, { size: 44, life: 1.5 });
        }
        if (now === count - 1 && count > 2) them?.react("nearly");
        else if (passed) them?.react(quarter(now) >= 2 ? "chain5" : "chain4");
        else if (inARow) them?.react("wish");
        else them?.react("chain3");
        if (passed) them?.tell(`The user has written ${now} of ${count} lines${clean >= STREAK ? `, the last ${clean} without a slip` : ""}.`);
    };

    const handIn = (text) => {
        const { flawed, from } = line.current;
        const right = loose ? trace([...plain(text)], target, same, true).complete
            : plain(text).toLowerCase() === target.join("").toLowerCase();
        const clean = !flawed && right ? streak + 1 : 0;
        const minutes = (performance.now() - from) / 60000;
        if (from && !NO_WPM.test(piece.text)) setSpeed(Math.round(target.length / 5 / minutes));
        line.current = { flawed: false, from: 0 };
        setTyped("");
        setDone((n) => n + 1);
        setStreak(clean);
        celebrate(done + 1, clean);
        const slipped = slips.current;
        slips.current = 0;
        // One at a time, in order: a fast typist finishes the next line first.
        waiting.current = waiting.current.then(async () => {
            const after = await act("line", { text, slips: slipped, letters_only: loose });
            if (!after || !after.line_ok) {
                setDone((n) => Math.max(0, n - 1));
                setStreak(0);
                slipUp();
                setTyped((now) => now || text);   // to correct, unless they typed on
            } else if (after.state === "done") {
                setWon(true);
                stage.current?.react("won");
                audio.duck(true);
                audio.play("win");
                setTimeout(onFinish, CELEBRATE_MS);
            }
        });
    };

    /** The line shakes, and the companion saw it. */
    const slipUp = () => {
        setWiped((n) => n + 1);
        audio.play("break", { gain: 0.45 });
        stage.current?.react("bad");
    };

    const check = (value) => {
        const chars = [...plain(value)], before = [...plain(typed)].length;
        const { wrong, complete, next } = trace(chars, target, same, loose);
        if (!line.current.from && chars.length) line.current.from = performance.now();
        if (wrong) {
            // Told once a line: a hard one can take a lot of tries.
            if (hard && !line.current.flawed) stage.current?.tell(`The user slipped on line ${done + 1} of ${piece.count} and it was wiped.`);
            line.current.flawed = true;
            setStreak(0);
        }
        if (hard && wrong) {
            slips.current += 1;
            line.current.from = 0;
            setTyped("");
            slipUp();
        } else if (done < piece.count && complete) {
            handIn(value);
        } else {
            setTyped(value);
            if (chars.length <= before) return;
            // Every letter sounds a little higher than the last.
            audio.play(wrong ? "slide" : "pick", { gain: 0.22, rate: wrong ? 0.8 : 0.9 + (0.5 * (next - 1)) / target.length });
        }
    };

    const onChange = (ev) => {
        // Mid-composition (Japanese, Chinese...) the text isn't what they mean yet.
        if (composing.current) setTyped(ev.target.value);
        else check(ev.target.value);
    };
    const onKeyDown = (ev) => {
        if (ev.key !== "Enter" || ev.nativeEvent.isComposing) return;
        ev.preventDefault();
        if (!hard && typed.trim() && done < piece.count) handIn(typed);
    };
    const noPaste = (ev) => ev.preventDefault();

    const chars = [...plain(typed)];
    const now = trace(chars, target, same, loose);
    const setMarks = (on) => {
        setPunctuation(on);
        try { localStorage.setItem(PUNCTUATION_KEY, on ? "on" : "off"); } catch (e) { /* private mode */ }
        input.current?.focus();
    };
    return (
        <div className="hw_game hw_game--study">
            <Companion piece={piece} active={active} stage={stage} />
            <div className="hw_game_main">
                <div className="hw_meters">
                    <div className="hw_meter hw_meter--score" aria-live="polite">
                        <span><strong key={done}>{Math.min(done, piece.count)}</strong> / {piece.count}</span>
                        <div className="hw_tube"><i style={{ width: `${Math.min(100, (100 * done) / piece.count)}%` }} /></div>
                    </div>
                    <div className="hw_meter hw_meter--moves" title={_t("Lines in a row without a slip")}>
                        <span>{_t("In a row")}</span><strong key={streak}>{streak}</strong>
                    </div>
                    {speed !== null && (
                        <div className="hw_meter hw_meter--moves" title={_t("Words a minute, on the last line")}>
                            <span>{_t("Speed")}</span><strong key={speed}>{speed}</strong>
                        </div>
                    )}
                </div>
                <div ref={board} className="hw_board" onClick={() => input.current?.focus()}>
                    <ol className="hw_board_lines" aria-hidden="true">
                        {Array.from({ length: Math.min(done, SHOWN) }, (_, i) => {
                            const n = Math.max(0, done - SHOWN) + i + 1;
                            return <li key={n} style={{ "--tilt": `${((n * 37) % 7 - 3) * 0.12}deg` }}><b>{n}.</b> {piece.text}</li>;
                        })}
                    </ol>
                    {done < piece.count && (
                        <div key={wiped} className={"hw_board_now" + (wiped ? " is-wiped" : "")}>
                            <p ref={chalk} aria-hidden="true">
                                {target.map((t, i) => {
                                    const at = now.shown[i];
                                    const state = !at ? (i === now.next ? "is-next" : "") : at.ok ? "is-right" : "is-wrong";
                                    return <span key={i} className={state}>{at && at.c !== " " ? at.c : t}</span>;
                                })}
                                {now.extra && <span className="is-wrong">{now.extra}</span>}
                            </p>
                            <input ref={input} type="text" value={typed} aria-label={_t("Type the line: %s", piece.text)}
                                   autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} autoFocus
                                   onChange={onChange} onKeyDown={onKeyDown} onPaste={noPaste} onDrop={noPaste}
                                   onCompositionStart={() => { composing.current = true; }}
                                   onCompositionEnd={(ev) => { composing.current = false; check(ev.target.value); }} />
                        </div>
                    )}
                    <p className="hw_board_rule">
                        {hard ? (loose ? _t("Every letter counts. One wrong key wipes the line.") : _t("Every character counts. One wrong key wipes the line."))
                            : piece.difficulty === "easy" ? _t("Press Enter at the end of a line. Small slips are fine.")
                                : _t("Press Enter at the end of a line. Capitals and punctuation don't matter.")}
                    </p>
                    {won && <h2 className="hw_won">{_t("You did it!")}</h2>}
                </div>
                <div className="hw_gifts">
                    <label className="hw_switch" title={_t("Off, commas, full stops and the like fill themselves in: only the letters count.")}>
                        <input type="checkbox" checked={punctuation} onChange={(ev) => setMarks(ev.target.checked)} /> {_t("Punctuation counts")}
                    </label>
                    <SoundControl audio={audio} />
                </div>
            </div>
            <canvas ref={fxRef} className="hw_fx" aria-hidden="true" />
        </div>
    );
}
