import React, { useEffect, useRef, useState } from "react";
import { rpc } from "../lib/rpc";
import { _t, i18nState } from "../lib/i18n";
import { SAMPLE_LANGUAGES } from "../lib/sample_lines";

const COMPANIONS = ["eve", "ara", "rex", "leo", "sal"];
const NAMES = { female: "Female", male: "Male", character: "Characters", anime: "Anime-style", yours: "Yours" };
// A voice's tags to filter by: [tag, the "any" choice, how a value reads].
const FILTERS = [
    ["suits", "For any companion", (who) => _t("For %s", who[0].toUpperCase() + who.slice(1))],
    ["gender", "Any gender", (v) => _t(NAMES[v])],
    ["accent", "Any accent", (v) => _t(v)],
    ["style", "Any style", (v) => _t(NAMES[v])],
];

/** Every voice of a model saying the same line, to compare them by ear.
 *  `voices` is the engine's list (TtsEngine.voices); `request(voice)` makes
 *  the test_voice payload. `onPick`, when given, adds a button to use one. */
export default function VoiceSamplesDialog({ title, voices, request, selected, onPick, onClose }) {
    // A model that speaks only some languages says which on each voice.
    const spoken = voices[0]?.[2]?.languages;
    const languages = SAMPLE_LANGUAGES.filter(([code]) => !spoken || spoken.includes(code));
    const [language, setLanguage] = useState(() => (
        languages.some(([code]) => code === i18nState.locale) ? i18nState.locale : languages[0][0]));
    const lines = languages.find(([code]) => code === language)[2];
    const [line, setLine] = useState(0);
    const [picked, setPicked] = useState({});  // tag -> the value filtered by
    const [search, setSearch] = useState("");
    const [now, setNow] = useState(null);      // { voice, state: "busy" | "playing" }
    const [error, setError] = useState("");
    const [all, setAll] = useState(false);     // playing the list from top to bottom
    const audio = useRef(null);
    const clips = useRef(new Map());           // "language:line:voice" -> promise of a data URL
    const turn = useRef(0);                    // a newer press ends the older one

    const stop = () => {
        turn.current += 1;
        audio.current?.pause();
        setNow(null);
        setAll(false);
    };
    useEffect(() => stop, []);
    useEffect(() => {
        const onKey = (ev) => { if (ev.key === "Escape") onClose(); };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);

    const clip = (voice) => {
        const key = `${language}:${line}:${voice}`;
        if (!clips.current.has(key)) {
            const made = rpc("/api/voice/pipeline/test_voice", { ...request(voice), text: lines[line] })
                .then((result) => {
                    if (!result.audio) throw new Error(result.tts?.error || _t("The test failed."));
                    return result.audio;
                });
            made.catch(() => clips.current.delete(key));   // the next press tries again
            clips.current.set(key, made);
        }
        return clips.current.get(key);
    };
    // True once the clip has played to its end, false when another press ended
    // it. `next` is made meanwhile, so the list plays on without a wait.
    const play = async (voice, next, mine) => {
        setNow({ voice, state: "busy" });
        const url = await clip(voice);
        if (turn.current !== mine) return false;
        if (next) clip(next);
        const player = new Audio(url);
        audio.current = player;
        const ended = new Promise((resolve) => { player.onended = () => resolve(true); player.onpause = () => resolve(player.ended); });
        await player.play();
        setNow({ voice, state: "playing" });
        return (await ended) && turn.current === mine;
    };
    const start = async (list, whole) => {
        stop();
        const mine = turn.current;
        setError("");
        setAll(whole);
        try {
            for (const [i, voice] of list.entries()) {
                if (!(await play(voice, list[i + 1], mine))) return;
            }
        } catch (e) {
            if (turn.current !== mine) return;
            setError(e?.message || _t("The test failed."));
        }
        if (turn.current === mine) { setNow(null); setAll(false); }
    };

    const choices = FILTERS.map(([key, any, name]) => {
        const has = new Set(voices.flatMap(([, , tags]) => tags?.[key] || []));
        // The companions in their usual order, anything else by name.
        const options = key === "suits" ? COMPANIONS.filter((who) => has.has(who)) : [...has].sort();
        return { key, any, name, options };
    }).filter(({ options }) => options.length);
    const words = search.trim().toLowerCase();
    const shown = voices.filter(([, label, tags]) => (
        choices.every(({ key }) => !picked[key] || [tags?.[key] || []].flat().includes(picked[key]))
        && _t(label).toLowerCase().includes(words)));
    // Closest fit first.
    if (picked.suits) shown.sort((a, b) => a[2].suits.indexOf(picked.suits) - b[2].suits.indexOf(picked.suits));
    return (
        <div className="rx_dialog_backdrop" onMouseDown={onClose}>
            <div className="rx_dialog rx_dialog--voices" role="dialog" aria-modal="true" aria-label={title}
                 onMouseDown={(ev) => ev.stopPropagation()}>
                <h4>{title}</h4>
                <label>{_t("They say")}</label>
                <div className="rx_voices_line">
                    {languages.length > 1 && (
                        <select value={language} aria-label={_t("Language")}
                                onChange={(ev) => { stop(); setLanguage(ev.target.value); }}>
                            {languages.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                        </select>
                    )}
                    <select value={line} aria-label={_t("They say")}
                            onChange={(ev) => { stop(); setLine(Number(ev.target.value)); }}>
                        {lines.map((text, i) => <option key={i} value={i}>{text}</option>)}
                    </select>
                </div>
                <div className="rx_voices_bar">
                    {choices.map(({ key, any, name, options }) => (
                        <select key={key} value={picked[key] || ""} aria-label={_t(any)}
                                onChange={(ev) => { stop(); setPicked({ ...picked, [key]: ev.target.value }); }}>
                            <option value="">{_t(any)}</option>
                            {options.map((v) => <option key={v} value={v}>{name(v)}</option>)}
                        </select>
                    ))}
                    <input type="text" value={search} placeholder={_t("Search, e.g. warm")}
                           onChange={(ev) => { stop(); setSearch(ev.target.value); }} />
                    <button className="btn btn-light btn-sm rx_voices_all" disabled={!shown.length}
                            onClick={() => (all ? stop() : start(shown.map(([v]) => v), true))}>
                        <i className={`fa ${all ? "fa-stop" : "fa-play"}`} /> {all ? _t("Stop") : _t("Play all")}
                    </button>
                </div>
                {error && <p className="text-danger small">{error}</p>}
                {shown.length === 0 && <p>{_t("No voice matches.")}</p>}
                <ul hidden={!shown.length}>
                    {shown.map(([voice, label]) => {
                        const state = now?.voice === voice ? now.state : "idle";
                        const text = _t(label);
                        const cut = text.indexOf(" - ");
                        return (
                            <li key={voice} className={state !== "idle" ? "is-on" : ""}>
                                <button className="btn btn-light btn-sm" aria-label={_t("Play %s", text)}
                                        onClick={() => (state === "idle" ? start([voice], false) : stop())}>
                                    <i className={`fa fa-fw ${{ idle: "fa-play", busy: "fa-spinner fa-spin", playing: "fa-stop" }[state]}`} />
                                </button>
                                <span>
                                    <b>{cut < 0 ? text : text.slice(0, cut)}</b>
                                    {cut >= 0 && <span className="text-muted"> {text.slice(cut + 3)}</span>}
                                </span>
                                {onPick && (selected === voice
                                    ? <span className="rx_voices_picked"><i className="fa fa-check" /> {_t("In use")}</span>
                                    : (
                                        <button className="btn btn-light btn-sm" onClick={() => onPick(voice)}>
                                            {_t("Use this voice")}
                                        </button>
                                    ))}
                            </li>
                        );
                    })}
                </ul>
                <div className="rx_dialog_actions">
                    <button className="btn btn-secondary" onClick={onClose}>{_t("Close")}</button>
                </div>
            </div>
        </div>
    );
}
