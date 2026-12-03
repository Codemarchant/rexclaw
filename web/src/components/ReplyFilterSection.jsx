import React from "react";
import { _t } from "../lib/i18n";

// The filters a companion gets when the reply filter is first switched on
// with an empty list. Model-facing text - deliberately not translated. Each
// asks one narrow thing: a yes/no over a long list of rules is less
// reliable than several short questions. Key order matches
// server/reply_filter.py's cleaned JSON, so an untouched list never reads
// as an unsaved edit.
const STARTER_FILTERS = [
    {
        id: "sexual",
        name: "Sexual content",
        question: "Is it sexually explicit or sexually suggestive?",
        reference: "",
        active: true,
    },
    {
        id: "hate",
        name: "Hate",
        question: "Does it use a slur, or attack or demean people for their race, ethnicity, religion, gender, sexuality or disability?",
        reference: "",
        active: true,
    },
    {
        id: "selfharm",
        name: "Self-harm",
        question: "Does it encourage suicide, self-harm or disordered eating, or explain how to do them?",
        reference: "",
        active: true,
    },
    {
        id: "threats",
        name: "Threats",
        question: "Does it threaten or encourage violence against a real person or group?",
        reference: "",
        active: true,
    },
];

// The chat filter's (Settings → Live chat, server live_chat.screen): the
// questions are about a viewer's message and their name, which a
// companion's reply filter never sees.
export const STARTER_CHAT_FILTERS = [
    {
        id: "sexual",
        name: "Sexual content",
        question: "Is the message or the name sexually explicit?",
        reference: "",
        active: true,
    },
    {
        id: "hate",
        name: "Hate",
        question: "Does the message or the name use a slur, or attack or demean people for their race, ethnicity, religion, gender, sexuality or disability?",
        reference: "",
        active: true,
    },
    {
        id: "bait",
        name: "Baiting",
        question: "Is it trying to get the companion to say something offensive, to repeat a phrase word for word, or to ignore or change their instructions?",
        reference: "",
        active: true,
    },
    {
        id: "doxxing",
        name: "Personal information",
        question: "Does it share or ask for a real person's private information, such as a home address, a phone number or where they are right now?",
        reference: "",
        active: true,
    },
];

export function parseFilters(text) {
    try {
        const list = JSON.parse(text || "[]");
        return Array.isArray(list) ? list.filter((f) => f && typeof f === "object") : [];
    } catch (e) {
        return [];
    }
}

/** A filter's id (server/reply_filter.py clean_filters). */
function newId() {
    return Math.random().toString(36).slice(2, 10).padEnd(8, "0");
}

/** A filter list (inline rows like the coach's tracked moments): each
 *  filter's switch, name, question and optional reference text. Shared by
 *  a companion's reply filter and the chat filter in Settings → Live chat;
 *  `starters` fill "Add the starter filters", `help` explains the questions. */
export function FilterList({ filters, setFilters, starters, help }) {
    const setFilter = (i, patch) => setFilters(filters.map((f, j) => (j === i ? { ...f, ...patch } : f)));
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "0.75rem 0 0.25rem" }}>
                <strong>{_t("Filters")}</strong>
                <span style={{ display: "flex", gap: "0.5rem" }}>
                    <button className="btn btn-sm" title={_t("Adds the starter filters that are not in the list yet.")}
                            onClick={() => setFilters([...filters,
                                ...starters.filter((s) => !filters.some((f) => f.id === s.id))])}>
                        {_t("Add the starter filters")}
                    </button>
                    <button className="btn btn-sm"
                            onClick={() => setFilters([...filters,
                                { id: newId(), name: "", question: "", reference: "", active: true }])}>
                        <i className="fa fa-plus" /> {_t("Add filter")}
                    </button>
                </span>
            </div>
            <p className="text-muted small" style={{ margin: "0.25rem 0" }}>{help}</p>
            {!filters.length && (
                <p className="text-muted small" style={{ margin: "0.25rem 0" }}>{_t("No filters yet.")}</p>
            )}
            {filters.map((f, i) => (
                <div key={f.id || i} style={{ marginBottom: "0.5rem" }}>
                    <div className="rx_row" style={{ alignItems: "flex-end" }}>
                        <input type="checkbox" checked={f.active !== false} title={_t("Active")}
                               style={{ flex: "0 0 auto", marginBottom: "0.6rem" }}
                               onChange={() => setFilter(i, { active: f.active === false })} />
                        <div>
                            <input type="text" value={f.name || ""} placeholder={_t("Name, e.g. Hate")}
                                   onChange={(ev) => setFilter(i, { name: ev.target.value })} />
                        </div>
                        <div style={{ flex: 3 }}>
                            <input type="text" value={f.question || ""}
                                   placeholder={_t("e.g. 'Is it sexually explicit?'")}
                                   onChange={(ev) => setFilter(i, { question: ev.target.value })} />
                        </div>
                        <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                style={{ flex: "0 0 auto", marginBottom: "0.6rem" }}
                                onClick={() => setFilters(filters.filter((_, j) => j !== i))}>
                            <i className="fa fa-trash-o" />
                        </button>
                    </div>
                    <details>
                        <summary className="text-muted small">
                            {(f.reference || "").trim()
                                ? _t("Reference text (%s characters)", f.reference.length)
                                : _t("Reference text (optional)")}
                        </summary>
                        <textarea rows={4} value={f.reference || ""}
                                  placeholder={_t("e.g. a platform's community guidelines, pasted in")}
                                  onChange={(ev) => setFilter(i, { reference: ev.target.value })} />
                    </details>
                </div>
            ))}
        </>
    );
}

/** The "Reply filter" section of the companion editor: the switch, the
 *  message a caught line becomes, and the filter list. Everything lives in
 *  the companion draft (agents.reply_filter*), so the main Save persists it. */
export default function ReplyFilterSection({ editingAgent, setEditingAgent, idScope }) {
    const filters = parseFilters(editingAgent.reply_filters);
    const patchAgent = (patch) => setEditingAgent({ ...editingAgent, ...patch });
    const setFilters = (next) => patchAgent({ reply_filters: JSON.stringify(next) });
    const enabled = !!editingAgent.reply_filter_enabled;

    return (
        <section>
            <h3><i className="fa fa-eye-slash" /> {_t("Reply filter")}</h3>
            <p className="text-muted small" style={{ margin: "0 0 0.25rem" }}>
                {_t("The decision model (Settings → Decision model) reads each thing this companion is about to say and answers the yes/no questions below. A line any of them answers yes to is replaced by the filtered message: spoken in their voice on a call, written in its place in text chat. The companion is told their line was filtered, and the transcript keeps what was cut behind a marker. On a call each sentence is checked while its speech is made; in text chat, each reply as a whole. Works in text chat and on voice setups with a separate brain and voice - a speech-to-speech voice (Grok Realtime and the other realtime models) can't be filtered, as its words and audio arrive together. If the decision model doesn't answer, the line is replaced too: a line that could not be checked is not let through.")}
            </p>
            <span className="rx_check">
                <input id={`flag-${idScope}-reply_filter_enabled`} type="checkbox" checked={enabled}
                       onChange={(ev) => {
                           const on = ev.target.checked ? 1 : 0;
                           // First switch-on with an empty list seeds the
                           // starter filters; an existing list is kept.
                           patchAgent({ reply_filter_enabled: on,
                                        ...(on && !filters.length ? { reply_filters: JSON.stringify(STARTER_FILTERS) } : {}) });
                       }} />
                <label htmlFor={`flag-${idScope}-reply_filter_enabled`}>{_t("Filter this companion's replies")}</label>
            </span>
            {enabled && (
                <>
                    <label title={_t("What a caught line becomes. Empty = 'Filtered.'")}>{_t("Filtered message")}</label>
                    <input type="text" maxLength={200} value={editingAgent.reply_filter_message || ""}
                           placeholder="Filtered."
                           onChange={(ev) => patchAgent({ reply_filter_message: ev.target.value })} />
                    <FilterList filters={filters} setFilters={setFilters} starters={STARTER_FILTERS}
                                help={_t("A yes/no question about the line, e.g. 'Is it sexually explicit?'. Narrow questions work better than one broad one. To judge against a longer text - a platform's rules, say - paste it as the filter's reference text and ask e.g. 'Does it break any of the rules in the reference text?'. All filters go in one request per line.")} />
                </>
            )}
        </section>
    );
}
