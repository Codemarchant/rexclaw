import { _t } from "../lib/i18n";
import { formatClock } from "../lib/format_clock";
import React, { useEffect, useRef, useState } from "react";

/** Transcript renderer, ported from the OWL component. Voice mode renders
 *  plain text; text mode renders markdown for assistant content, draws the
 *  agent thumbnail beside assistant rows, and shows attachment chips on user
 *  messages. Consecutive tool_call + tool_result messages collapse into one
 *  accordion row, and so do the rows a silent heartbeat wrote (when that
 *  heartbeat's collapse_in_transcript is on) and an incoming companion text
 *  with its reply (always). */

/** Tiny markdown renderer: HTML-escapes input first, then re-introduces a
 *  whitelist of safe constructs (paragraphs, line breaks, bold, italic,
 *  inline code, fenced code, links to http(s)/mailto, headings, lists). */
function markdownToSafeHtml(text) {
    if (!text) return "";
    let s = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    s = s.replace(/```([a-zA-Z0-9_+\-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
        const langClass = lang ? ` class="language-${lang.replace(/[^a-zA-Z0-9_+\-]/g, "")}"` : "";
        return `<pre><code${langClass}>${code.replace(/\n$/, "")}</code></pre>`;
    });
    s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    s = s.replace(/^### (.+)$/gm, "<h4>$1</h4>");
    s = s.replace(/^## (.+)$/gm, "<h3>$1</h3>");
    s = s.replace(/^# (.+)$/gm, "<h2>$1</h2>");
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
    s = s.replace(/_([^_\n]+)_/g, "<em>$1</em>");
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/((?:^[ \t]*[-*] .+(?:\n|$))+)/gm, (match) => {
        const items = match.trim().split(/\n/).map((ln) => ln.replace(/^[ \t]*[-*] /, "")).map((it) => `<li>${it}</li>`).join("");
        return `<ul>${items}</ul>`;
    });
    s = s.replace(/((?:^[ \t]*\d+\. .+(?:\n|$))+)/gm, (match) => {
        const items = match.trim().split(/\n/).map((ln) => ln.replace(/^[ \t]*\d+\. /, "")).map((it) => `<li>${it}</li>`).join("");
        return `<ol>${items}</ol>`;
    });
    const blocks = s.split(/\n{2,}/);
    const blockTagRe = /^\s*<(?:h\d|ul|ol|pre|blockquote|p|div|table|hr)\b/i;
    s = blocks.map((b) => {
        if (!b.trim()) return "";
        if (blockTagRe.test(b)) return b;
        return `<p>${b.replace(/\n/g, "<br/>")}</p>`;
    }).filter(Boolean).join("");
    return s;
}

/** Voice rows are plain text, but a companion on a voice setup can write a
 *  link into its reply (the voice skips it; the transcript keeps it): make
 *  markdown links and bare http(s) URLs clickable, everything else as is. */
const LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;
function withLinks(text) {
    if (!text || !text.includes("http")) return text;
    const out = [];
    let last = 0;
    for (const m of text.matchAll(LINK_RE)) {
        if (m.index > last) out.push(text.slice(last, m.index));
        const href = m[2] || m[3];
        out.push(<a key={m.index} href={href} target="_blank" rel="noopener noreferrer">{m[1] || href}</a>);
        last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
}

/** Google's Search Suggestions (a Gemini reply's searchEntryPoint HTML),
 *  shown as Google sent it, in a frame that runs no scripts: same-origin
 *  only so its height can be read, and its links open in a new window
 *  (the browser, in the desktop app). */
function SearchSuggestions({ html }) {
    const ref = useRef(null);
    const [height, setHeight] = useState(48);
    const fit = () => {
        const doc = ref.current?.contentDocument;
        if (doc?.documentElement) setHeight(Math.min(doc.documentElement.scrollHeight, 240));
    };
    return (
        <iframe ref={ref} className="o_voice_msg_search_suggestions" title={_t("Google Search suggestions")}
                sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                srcDoc={`<!doctype html><html><head><base target="_blank"></head><body style="margin:0">${html}</body></html>`}
                style={{ height }} onLoad={fit} />
    );
}

/** Text mode lets the model send several "texts" in one reply by putting
 *  `[next]` on its own line between them (see the text-mode Surface prompt
 *  in session_service). The reply is stored as ONE row with the tags in it —
 *  the model sees its own format on resume — and is split into bubbles only
 *  here. A reply without the tag is one bubble. The tag splits wherever it
 *  lands — grok-4.7 sometimes writes it inline, mid-paragraph. */
const NEXT_TAG_RE = /\s*\[next\]\s*/i;
function splitBubbles(content) {
    const parts = (content || "").split(NEXT_TAG_RE).map((p) => p.trim()).filter(Boolean);
    return parts.length ? parts : [content || ""];
}

// Pause before each follow-up bubble, scaled by its length like someone
// typing it, bounded so long texts don't stall the conversation.
function revealDelayMs(chunk) {
    return Math.min(2200, 450 + chunk.length * 18);
}

function classFor(role) {
    switch (role) {
        case "user": return "o_voice_msg o_voice_msg--user";
        case "assistant": return "o_voice_msg o_voice_msg--assistant";
        case "tool_call": return "o_voice_msg o_voice_msg--tool";
        case "tool_result": return "o_voice_msg o_voice_msg--tool-result";
        case "system": return "o_voice_msg o_voice_msg--system";
        default: return "o_voice_msg";
    }
}

function pretty(value) {
    if (!value) return "";
    try {
        return JSON.stringify(JSON.parse(value), null, 2);
    } catch (e) {
        return value;
    }
}

/** What a homework call shows when its row is opened: not the prize, the
 *  answers or the companion's note to itself, which the user is not meant to
 *  know yet. Anything left out is named, so nothing goes missing unsaid. */
const HOMEWORK_SHOWN = new Set(["type", "title", "instructions", "difficulty", "text", "count", "pass_mark",
    "due_in_hours", "action", "homework_id", "grade", "comment"]);
function homeworkArgs(args) {
    let given;
    try { given = JSON.parse(args || "{}"); } catch (e) { given = {}; }
    if (!given || typeof given !== "object") given = {};
    return JSON.stringify(Object.fromEntries(Object.entries(given)
        .map(([k, v]) => [k, HOMEWORK_SHOWN.has(k) ? v : _t("(hidden: open it in the Homework tab)")])));
}
function homeworkResult(result) {
    return (result || "").replace(/("your_completion_note":\s*)"(?:[^"\\]|\\.)*"/g,
        (_, key) => key + JSON.stringify(_t("(private)")));
}

/** Build a kind='tool' row, opportunistically pulling image_url out of a JSON
 *  result so the template can surface a clickable thumbnail for Grok-Imagine
 *  create_image / change_background results. */
function toolRow(base) {
    const row = { kind: "tool", ...base };
    if (row.tool_name === "assign_homework" || row.tool_name === "manage_homework") {
        return { ...row, args: row.args && homeworkArgs(row.args), result: homeworkResult(row.result) };
    }
    if (row.result) {
        try {
            const parsed = JSON.parse(row.result);
            if (parsed && typeof parsed === "object" && parsed.image_url) {
                row.image_url = parsed.image_url;
                row.image_name = parsed.name || parsed.prompt || _t("Generated image");
                row.image_prompt = parsed.prompt || "";
            } else if (parsed && typeof parsed === "object" && parsed.video_url) {
                row.video_url = parsed.video_url;
                row.video_name = parsed.name || parsed.prompt || _t("Generated video");
                row.video_prompt = parsed.prompt || "";
            } else if (parsed && typeof parsed === "object" && parsed.audio_url) {
                row.audio_url = parsed.audio_url;
                row.audio_name = parsed.name || _t("Voice message");
                row.audio_seconds = parsed.duration_seconds || 0;
            }
        } catch (_) {
            // result wasn't JSON — fine for non-imagine tools.
        }
    }
    return row;
}

/** Collapse tool_call + tool_result message pairs into display rows.
 *
 *  Pairing is by xAI call id when both rows carry one: with parallel tool
 *  calls the stream interleaves (call A, call B, result B, result A), so
 *  naive adjacency merges a call with a NEIGHBOUR'S result and strands the
 *  real one as a duplicate row. Id-less rows (live text-mode pairs, and
 *  history persisted before call ids existed) fall back to claiming the
 *  nearest following unclaimed id-less result with a matching tool name,
 *  bounded by the next spoken turn. */
// Tool rows that persist (the model needs the result on resume) but are
// noise in the transcript: the score change is a silent background
// mechanic the companion is told never to mention.
const HIDDEN_TOOLS = new Set(["adjust_affection"]);

function buildDisplayRows(messages) {
    const rows = [];
    const msgs = messages || [];
    // First occurrence of each call id among results, by index.
    const resultIdxByCallId = new Map();
    for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        if (m.role === "tool_result" && m.xai_call_id && !resultIdxByCallId.has(m.xai_call_id)) {
            resultIdxByCallId.set(m.xai_call_id, i);
        }
    }
    const claimed = new Set(); // result indices already merged into a call row
    for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        // Summary rollups are a backend artifact — the user's visible
        // transcript shows the full conversation.
        if (m.is_summary_rollup) continue;
        if ((m.role === "tool_call" || m.role === "tool_result") && HIDDEN_TOOLS.has(m.tool_name)) continue;
        if (m.role === "tool_call") {
            let ri = m.xai_call_id ? resultIdxByCallId.get(m.xai_call_id) : undefined;
            if (ri !== undefined && claimed.has(ri)) ri = undefined; // duplicate call rows
            if (ri === undefined && !m.xai_call_id) {
                // Id-less fallback (legacy rows persisted before call ids):
                // claim the nearest FOLLOWING unclaimed id-less result with a
                // matching tool name. Parallel calls interleave (call A,
                // call B, result A, result B), so strict next-row adjacency
                // strands pairs. Stop at the next spoken turn — a burst's
                // results always land before the model speaks again.
                for (let j = i + 1; j < msgs.length; j++) {
                    const c = msgs[j];
                    if (c.role === "user" || c.role === "assistant") break;
                    if (c.role !== "tool_result" || c.xai_call_id || claimed.has(j)) continue;
                    if (c.tool_name && m.tool_name && c.tool_name !== m.tool_name) continue;
                    ri = j;
                    break;
                }
            }
            const result = ri === undefined ? null : msgs[ri];
            if (result) {
                claimed.add(ri);
                rows.push(toolRow({
                    key: `tcr-${m.sequence}-${result.sequence}`,
                    tool_name: m.tool_name || result.tool_name || "tool",
                    args: m.tool_arguments_json || "",
                    result: result.content || "",
                    pending: false,
                    fold: m.fold || null,
                }));
            } else {
                rows.push(toolRow({
                    key: `tc-${m.sequence}`,
                    tool_name: m.tool_name || "tool",
                    args: m.tool_arguments_json || "",
                    result: "",
                    pending: true,
                    fold: m.fold || null,
                }));
            }
        } else if (m.role === "tool_result") {
            if (claimed.has(i)) continue;
            rows.push(toolRow({
                key: `tr-${m.sequence}`,
                tool_name: m.tool_name || "tool",
                args: "",
                result: m.content || "",
                pending: false,
                fold: m.fold || null,
            }));
        } else {
            rows.push({ kind: "msg", key: `m-${m.sequence}`, msg: m, fold: m.fold || null });
        }
    }
    return foldRows(rows);
}

/** Fold each run of consecutive rows carrying the same fold tag (a silent
 *  heartbeat tick, or an incoming companion text and its reply) into one
 *  kind='fold' accordion row, when the tag asks for it (collapsed). Rows
 *  whose tag doesn't, and ordinary rows, pass through unchanged. */
function foldRows(rows) {
    const out = [];
    let group = null;
    for (const row of rows) {
        const tag = row.fold && row.fold.collapsed ? row.fold : null;
        const groupKey = tag ? `${tag.kind}-${tag.id}` : null;
        if (tag && group && group.groupKey === groupKey) {
            group.rows.push(row);
            continue;
        }
        group = null;
        if (tag) {
            group = { kind: "fold", key: `fold-${row.key}`, groupKey, tag, rows: [row] };
            out.push(group);
        } else {
            out.push(row);
        }
    }
    return out;
}

// The model-facing preamble on an incoming companion text ("[Companion text
// from "X": another companion is texting you, ...]\n"). The transcript shows
// the message itself under the sender's name instead.
const TEXT_TAG_RE = /^\[Companion text from [^\]]*\]\s*/;

// The app's note to a companion that homework is finished or skipped
// (server/homework.py NOTE_PREFIXES): the reader gets which piece, not the text
// meant for the model.
const HOMEWORK_NOTE = /^\[Homework (done|skipped)\]/;
const homeworkTitles = (note, what) => [...note.matchAll(/ has (finished|skipped) homework #\d+, "(.*)" \(\w+\)[.,]/g)]
    .filter((m) => m[1] === what).map((m) => m[2]).join(", ");

export default function Transcript({
    messages,
    isLive = false,
    thinking = false,
    mode = "voice",
    agentThumbnailUrl = null,
    agentInitial = "•",
    // Group calls: companion name → chat thumbnail URL. Assistant rows that
    // carry a `speaker` (voice group-call turns) draw that companion's
    // portrait instead of the session owner's.
    speakerThumbnails = null,
    truncated = false,
}) {
    const scrollRef = useRef(null);
    const [expanded, setExpanded] = useState({});
    const lastCount = useRef("");
    const isTextMode = mode === "text";
    const rows = buildDisplayRows(messages);

    // Paced reveal of `[next]`-split replies: row.key → bubbles shown so far.
    // Only a reply that arrived live (msg.fresh, set by text_service) is
    // paced; history, resume and the Sessions tab show every bubble at once.
    const [revealed, setRevealed] = useState({});
    const isMdAssistantRow = (row) => row.kind === "msg" && isTextMode && row.msg.role === "assistant";
    useEffect(() => {
        const updates = {};
        for (const row of rows) {
            if (!isMdAssistantRow(row) || revealed[row.key] !== undefined) continue;
            const n = splitBubbles(row.msg.content).length;
            updates[row.key] = isLive && row.msg.fresh ? 1 : n;
        }
        if (Object.keys(updates).length) setRevealed((r) => ({ ...r, ...updates }));
    });
    const pendingRow = rows.find((row) =>
        isMdAssistantRow(row) && revealed[row.key] !== undefined
        && revealed[row.key] < splitBubbles(row.msg.content).length);
    const pendingKey = pendingRow?.key || null;
    const pendingShown = pendingKey ? revealed[pendingKey] : 0;
    useEffect(() => {
        if (!pendingKey) return undefined;
        const chunks = splitBubbles(pendingRow.msg.content);
        const t = setTimeout(
            () => setRevealed((r) => ({ ...r, [pendingKey]: (r[pendingKey] || 0) + 1 })),
            revealDelayMs(chunks[pendingShown] || ""),
        );
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingKey, pendingShown]);
    const revealTick = Object.values(revealed).reduce((a, b) => a + b, 0);

    // Auto-scroll to the latest message when new ones arrive (or on mount
    // with existing history, or as a paced bubble lands). Walk up to the
    // nearest scrollable ancestor — in text mode the scroll is hoisted to
    // the parent.
    useEffect(() => {
        const count = `${(messages || []).length}/${revealTick}`;
        if (count === lastCount.current) return;
        lastCount.current = count;
        const el = scrollRef.current;
        if (!el) return;
        let scroller = el;
        while (scroller && scroller.scrollHeight <= scroller.clientHeight) {
            scroller = scroller.parentElement;
        }
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });

    const toggleRow = (key) => setExpanded((e) => ({ ...e, [key]: !e[key] }));
    // A reply a Gemini brain grounded in Google Search: Google's Search
    // Suggestions as Google sent them (its terms: shown with the reply,
    // unmodified), one per search.
    const renderGrounding = (msg) => {
        const shown = (Array.isArray(msg.grounding) ? msg.grounding : []).filter((g) => typeof g === "string" && g);
        return shown.length > 0 && (
            <div className="o_voice_msg_grounding">
                {shown.map((html, gi) => <SearchSuggestions key={gi} html={html} />)}
            </div>
        );
    };
    // Lines the reply filter cut from a reply (server/reply_filter.py): a
    // marker under it that opens onto what was cut and which filters caught
    // it. The reply itself shows the filtered message, as it went out.
    const renderFiltered = (msg, key) => {
        const cut = (Array.isArray(msg.filtered) ? msg.filtered : []).filter((c) => c && typeof c.text === "string");
        if (!cut.length) return null;
        const open = !!expanded[`filtered-${key}`];
        return (
            <div className="o_voice_msg_filtered">
                <button type="button" className="btn btn-link p-0" aria-expanded={open ? "true" : "false"}
                        title={_t("Show what the reply filter cut")} onClick={() => toggleRow(`filtered-${key}`)}>
                    <i className="fa fa-eye-slash" />{" "}
                    {cut.length === 1 ? _t("1 line filtered") : _t("%s lines filtered", cut.length)}
                </button>
                {open && cut.map((c, ci) => (
                    <div key={ci} className="o_voice_msg_filtered_line">
                        {c.text}
                        {Array.isArray(c.filters) && c.filters.length > 0 && (
                            <span className="text-muted"> · {c.filters.map((n) => (
                                // reply_filter.UNCHECKED: the check failed, so the line was held back.
                                n === "could not be checked" ? _t("could not be checked") : n)).join(", ")}</span>
                        )}
                    </div>
                ))}
            </div>
        );
    };
    const renderAttachments = (msg) => msg.attachments && msg.attachments.length > 0 && (
        <div className="o_voice_msg_attachments">
            {msg.attachments.map((att, attIdx) => {
                const title = att.filename + (att.size_bytes ? ` (${att.size_bytes} bytes)` : "");
                // A file with a library copy opens from the chat; an image
                // shows a small preview.
                return att.url ? (
                    <a key={`${att.xai_file_id}-${attIdx}`} className="o_voice_msg_attachment_chip"
                       href={att.url} target="_blank" rel="noreferrer" download={att.filename} title={title}>
                        {(att.mimetype || "").startsWith("image/")
                            ? <img className="o_voice_msg_attachment_thumb" src={att.url} alt="" />
                            : <i className="fa fa-paperclip" />}
                        {" "}<span>{att.filename}</span>
                    </a>
                ) : (
                    <span key={`${att.xai_file_id}-${attIdx}`} className="o_voice_msg_attachment_chip" title={title}>
                        <i className="fa fa-paperclip" /> <span>{att.filename}</span>
                    </span>
                );
            })}
        </div>
    );

    return (
        <div
            className={"o_voice_transcript" + (isTextMode ? " o_voice_transcript--text" : "")}
            ref={scrollRef}
        >
            {!rows.length && isLive && (
                <div className="o_voice_transcript_empty">
                    {isTextMode ? _t("Type a message to get started.") : _t("Say something to get started.")}
                </div>
            )}
            {truncated && (
                <div
                    className="o_voice_transcript_truncated"
                    title={_t("Earlier messages exist on the server but are not loaded in this view.")}
                >
                    <i className="fa fa-ellipsis-h" />
                    <span>{_t("Earlier messages not shown")}</span>
                </div>
            )}
            {rows.map(function renderRow(row) {
                if (row.kind === "fold") {
                    // Folded silent-heartbeat tick or incoming companion
                    // text: a pill with the heartbeat's / sender's name; the
                    // rows render inside (recursively, so tool rows keep
                    // their own accordion).
                    const open = !!expanded[row.key];
                    const isText = row.tag.kind === "text";
                    return (
                        <div
                            key={row.key}
                            className={"o_voice_msg o_voice_msg--heartbeat" + (open ? " is-expanded" : "")}
                        >
                            <button
                                type="button"
                                className="o_voice_tool_header"
                                onClick={() => toggleRow(row.key)}
                                aria-expanded={open ? "true" : "false"}
                                title={isText
                                    ? _t("A text from another companion and the reply. Click to show or hide it.")
                                    : _t("Written by a scheduled heartbeat while you were away. Click to show or hide it.")}
                            >
                                <i className={open ? "fa fa-caret-down" : "fa fa-caret-right"} />
                                <i className={(isText ? "fa fa-commenting-o" : "fa fa-heartbeat") + " o_voice_tool_icon"} />
                                <span className="o_voice_tool_name">
                                    {isText ? _t("Text from %s", row.tag.name) : row.tag.name}
                                </span>
                            </button>
                            {open && (
                                <div className="o_voice_hb_body">
                                    {row.rows.map(renderRow)}
                                </div>
                            )}
                        </div>
                    );
                }
                if (row.kind === "tool") {
                    return (
                        <div
                            key={row.key}
                            className={
                                "o_voice_msg o_voice_msg--tool"
                                + (expanded[row.key] ? " is-expanded" : "")
                                + (row.pending ? " is-pending" : "")
                            }
                        >
                            <button
                                type="button"
                                className="o_voice_tool_header"
                                onClick={() => toggleRow(row.key)}
                                aria-expanded={expanded[row.key] ? "true" : "false"}
                            >
                                <i className={expanded[row.key] ? "fa fa-caret-down" : "fa fa-caret-right"} />
                                <i className="fa fa-wrench o_voice_tool_icon" title="Tool call" />
                                <span className="o_voice_tool_name">{row.tool_name}</span>
                                {row.pending && (
                                    <span className="o_voice_tool_pending" title="Awaiting result">…</span>
                                )}
                            </button>
                            {row.image_url && (
                                <a
                                    className="o_voice_tool_image"
                                    href={row.image_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={row.image_prompt || row.image_name}
                                >
                                    <img src={row.image_url} alt={row.image_name} />
                                    <span className="o_voice_tool_image_label">{row.image_name}</span>
                                </a>
                            )}
                            {row.video_url && (
                                <div
                                    className="o_voice_tool_image o_voice_tool_video"
                                    title={row.video_prompt || row.video_name}
                                >
                                    <video src={row.video_url} controls preload="metadata" playsInline />
                                    <span className="o_voice_tool_image_label">{row.video_name}</span>
                                </div>
                            )}
                            {row.audio_url && (
                                <div className="o_voice_tool_audio">
                                    <span className="o_voice_tool_audio_label">
                                        <i className="fa fa-headphones" /> {row.audio_name}
                                        {row.audio_seconds > 0 && (
                                            <span className="o_voice_tool_audio_len">{formatClock(row.audio_seconds)}</span>
                                        )}
                                    </span>
                                    <audio src={row.audio_url} controls preload="metadata" />
                                </div>
                            )}
                            {expanded[row.key] && (
                                <div className="o_voice_tool_details">
                                    {row.args && (
                                        <>
                                            <div className="o_voice_tool_section_label">arguments</div>
                                            <pre className="o_voice_tool_section">{pretty(row.args)}</pre>
                                        </>
                                    )}
                                    {row.result && (
                                        <>
                                            <div className="o_voice_tool_section_label">result</div>
                                            <pre className="o_voice_tool_section">{pretty(row.result)}</pre>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                }
                const msg = row.msg;
                if (msg.role !== "assistant" && HOMEWORK_NOTE.test(msg.content || "")) {
                    const done = homeworkTitles(msg.content, "finished"), skipped = homeworkTitles(msg.content, "skipped");
                    return (
                        <div key={row.key} className={"o_voice_msg o_voice_msg--homework" + (done ? "" : " is-skipped")}>
                            {done && <span><i className="fa fa-check-circle" /> {_t("Homework done: %s", done)}</span>}{" "}
                            {skipped && <span><i className="fa fa-step-forward" /> {_t("Homework skipped: %s", skipped)}</span>}
                        </div>
                    );
                }
                if (isMdAssistantRow(row)) {
                    // One stored reply → one bubble per `[next]` segment, each
                    // with the portrait; truncation notice and attachments on
                    // the last.
                    const chunks = splitBubbles(msg.content);
                    const shown = Math.min(chunks.length, revealed[row.key] ?? chunks.length);
                    // Speaker-stamped rows (group calls) use that companion's
                    // portrait; unstamped rows belong to the session's agent.
                    const speaker = msg.speaker || null;
                    const thumbUrl = speaker ? (speakerThumbnails?.[speaker] ?? null) : agentThumbnailUrl;
                    const initial = speaker
                        ? (speaker.trim()[0] || "•").toUpperCase()
                        : (agentInitial || "•");
                    return chunks.slice(0, shown).map((chunk, i) => {
                        const last = i === chunks.length - 1;
                        return (
                            <div key={`${row.key}-${i}`}
                                 className={classFor("assistant") + (i ? " o_voice_msg--cont" : "")}>
                                <div className="o_voice_msg_assistant_layout">
                                    {thumbUrl ? (
                                        <img className="o_voice_msg_thumb" src={thumbUrl}
                                             alt={speaker || "agent"} title={speaker || undefined} />
                                    ) : (
                                        <div className="o_voice_msg_thumb o_voice_msg_thumb--placeholder"
                                             title={speaker || undefined}>
                                            {initial}
                                        </div>
                                    )}
                                    <div
                                        className="o_voice_msg_content o_voice_msg_content--md"
                                        dangerouslySetInnerHTML={{ __html: markdownToSafeHtml(chunk) }}
                                    />
                                </div>
                                {last && msg.incomplete_reason && (
                                    <div
                                        className="o_voice_msg_incomplete"
                                        title={_t("Reply was truncated by xAI: %s", msg.incomplete_reason)}
                                    >
                                        <i className="fa fa-warning" /> {msg.incomplete_reason}
                                    </div>
                                )}
                                {last && !!msg.search_capped && (
                                    <div
                                        className="o_voice_msg_incomplete"
                                        title={_t("Stopped searching after %s searches; this reply was written without them.", msg.search_capped)}
                                    >
                                        <i className="fa fa-warning" /> {_t("search limit")}
                                    </div>
                                )}
                                {last && renderFiltered(msg, row.key)}
                                {last && renderGrounding(msg)}
                                {last && renderAttachments(msg)}
                            </div>
                        );
                    });
                }
                // Voice-surface rendering. A text-mode reply resumed into a
                // voice session still carries `[next]` breaks — split it the
                // same way (no pacing), role label on the first bubble only.
                // An incoming companion text is a user-role row for the
                // model; to the reader it is the sender speaking, so label
                // it with their name and drop the model-facing preamble.
                const fromCompanion = msg.role === "user" && msg.fold?.kind === "text";
                const content = fromCompanion ? (msg.content || "").replace(TEXT_TAG_RE, "") : (msg.content || "");
                const chunks = msg.role === "assistant" ? splitBubbles(content) : [content];
                return chunks.map((chunk, i) => (
                    <div key={`${row.key}-${i}`}
                         className={classFor(msg.role) + (i ? " o_voice_msg--cont" : "")}>
                        {/* Group calls stamp assistant rows with the speaking
                            agent's name — show it instead of the generic role
                            so three-way exchanges read clearly. */}
                        {!i && <div className="o_voice_msg_role">{fromCompanion ? msg.fold.name : (msg.speaker || msg.role)}</div>}
                        <div className="o_voice_msg_content">{withLinks(chunk)}</div>
                        {i === chunks.length - 1 && renderFiltered(msg, row.key)}
                        {i === chunks.length - 1 && renderGrounding(msg)}
                        {i === chunks.length - 1 && renderAttachments(msg)}
                    </div>
                ));
            })}
            {(thinking || !!pendingKey) && (
                <div className="o_voice_transcript_thinking" aria-label="Assistant is thinking">
                    <span /><span /><span />
                </div>
            )}
        </div>
    );
}
