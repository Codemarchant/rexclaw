import React, { useEffect, useRef, useState } from "react";
import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";

/** The simulated chat window (/#simchat, or /#simchat=<id> for one chat):
 *  a stream-chat panel showing a simulated chat (server/chat_sim.py) as its
 *  viewers write it - to watch it during a private test stream, or to
 *  capture in streaming software as the stream's chat. Read-only, and it
 *  doesn't keep a chat running: a chat writes only while a call whose
 *  companion reads it is live. Not an App instance (see main.jsx), so none
 *  of the per-window services start in it. */

const POLL_MS = 1000;
const KEEP = 200;   // server/chat_sim.py _LOG_MAX
// Twitch's default name colours: a viewer who never picked one gets one of
// these, and keeps it.
const NAME_COLOURS = [
    "#FF0000", "#0000FF", "#008000", "#B22222", "#FF7F50", "#9ACD32", "#FF4500", "#2E8B57",
    "#DAA520", "#D2691E", "#5F9EA0", "#1E90FF", "#FF69B4", "#8A2BE2", "#00FF7F",
];

/** A viewer's name colour, by their name. The darker defaults (the blues,
 *  firebrick) are lifted towards white so they read on the dark panel, as
 *  Twitch's own dark theme does. */
function nameColour(name) {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    const hex = NAME_COLOURS[h % NAME_COLOURS.length];
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const luma = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
    if (luma >= 0.3) return hex;
    const lift = (0.3 - luma) / (1 - luma) + 0.25;
    return `rgb(${rgb.map((c) => Math.round(c + (255 - c) * lift)).join(", ")})`;
}

export default function SimChatWindowView() {
    const wanted = parseInt((window.location.hash.match(/^#simchat=(\d+)/) || [])[1], 10) || null;
    const [chat, setChat] = useState({ id: null, name: "", running: false });
    const [messages, setMessages] = useState([]);
    const listRef = useRef(null);
    const pinned = useRef(true);   // following the newest message
    const cursor = useRef({ key: null, after: 0 });

    useEffect(() => {
        document.title = _t("Simulated chat");
        let alive = true;
        const poll = async () => {
            let res;
            try {
                res = await rpc("/api/chat_sim/feed", { id: wanted, after: cursor.current.after });
            } catch (e) {
                return;   // server restarting — the next poll catches up
            }
            if (!alive) return;
            // Another chat started writing (no id pinned), or this one
            // started over for a new call: begin its list afresh.
            const last = res.messages.length ? res.messages[res.messages.length - 1].seq : null;
            const key = res.id ? `${res.id}:${res.stream}` : null;
            if (key !== cursor.current.key) {
                cursor.current = { key, after: 0 };
                if (key) {
                    setMessages([]);
                    setChat({ id: res.id, name: res.name, running: res.running });
                    return;   // the next poll reads it from the start
                }
            }
            setChat({ id: res.id, name: res.name, running: res.running });
            if (last != null) {
                cursor.current.after = last;
                setMessages((prev) => [...prev, ...res.messages].slice(-KEEP));
            }
        };
        poll();
        const timer = setInterval(poll, POLL_MS);
        return () => { alive = false; clearInterval(timer); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const el = listRef.current;
        if (el && pinned.current) el.scrollTop = el.scrollHeight;
    }, [messages]);

    return (
        <div className="rx_simchat">
            <div className="rx_simchat_head">
                <span className={`rx_simchat_dot${chat.running ? " is-live" : ""}`} />
                <strong>{chat.name || _t("Simulated chat")}</strong>
                <span className="rx_simchat_status">
                    {chat.running ? _t("live") : _t("waiting for a call")}
                </span>
            </div>
            <div className="rx_simchat_list" ref={listRef}
                 onScroll={(ev) => {
                     const el = ev.currentTarget;
                     pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
                 }}>
                {!messages.length && (
                    <p className="rx_simchat_empty">
                        {chat.running
                            ? _t("The viewers are just arriving…")
                            : _t("The chat is written during a call with a companion whose idle events read it.")}
                    </p>
                )}
                {messages.map((m) => (
                    <div key={m.seq} className="rx_simchat_line">
                        <span className="rx_simchat_name" style={{ color: nameColour(m.user) }}>{m.user}</span>
                        <span className="rx_simchat_colon">: </span>
                        <span>{m.text}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
