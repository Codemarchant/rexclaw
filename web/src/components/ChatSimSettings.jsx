import React, { useEffect, useState } from "react";
import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";
import { notification } from "../lib/notification";
import { confirmAsk } from "../lib/confirm";

/** Simulated chats (Settings → Live chat; server/chat_sim.py): a stream's
 *  chat written by companions playing its viewers, for trying a stream out
 *  in private. Rows save on their own, like heartbeats: an edit card works
 *  on a copy and "Save" writes it. A companion reads a chat through a
 *  "Read simulated stream chat" idle event that names it. */

const NEW_SIM = { id: null, name: "", about: "", messages_per_minute: 6, viewers: [], brain: "" };
// server/chat_sim.py PACE_RANGE.
const PACE_MIN = 0.1;
const PACE_MAX = 60;

// The chat's pace as named steps (messages a minute); any other number is
// "Custom". Quiet is what measured channels of 25 to 70 viewers ran at;
// Steady is the default (server/chat_sim.py DEFAULT_PACE); Busy is where
// "regular" ends and "dense" begins in a streaming platform's own presets
// for generated chat; Flood is where a chat stops being a conversation.
// Sources with the server's PACE_RANGE.
const PACES = [
    [2, "Quiet"],
    [6, "Steady"],
    [15, "Busy"],
    [40, "Flood"],
];

function clampPace(value, fallback) {
    const v = parseFloat(value);
    return Number.isFinite(v) ? Math.max(PACE_MIN, Math.min(PACE_MAX, v)) : fallback;
}

export function openSimChatWindow(id) {
    window.open(`/#simchat${id ? `=${id}` : ""}`, "rexclaw_simchat", "popup=yes,width=380,height=640");
}

export default function ChatSimSettings({ active }) {
    const [sims, setSims] = useState([]);
    const [agents, setAgents] = useState([]);
    const [setups, setSetups] = useState(null);
    const [draft, setDraft] = useState(null);
    const [busy, setBusy] = useState(false);
    // The "Generate viewers" form inside the open card, null = closed.
    const [gen, setGen] = useState(null);
    const setD = (patch) => setDraft((d) => ({ ...d, ...patch }));

    const load = async () => {
        try {
            const [rows, ags, opts] = await Promise.all([
                rpc("/api/chat_sim/list", {}),
                rpc("/api/agents/list", {}),
                rpc("/api/voice/setups/options", {}),
            ]);
            setSims(rows || []);
            setAgents(ags || []);
            setSetups(opts || null);
        } catch (e) {
            notification.add(e?.message || _t("Could not load the simulated chats"), { type: "danger" });
        }
    };
    // Reloaded whenever the Settings tab is shown: the companions it lists
    // are edited on another tab.
    useEffect(() => { if (active) load(); }, [active]);

    const agentName = (id) => agents.find((a) => a.id === id)?.name || _t("(deleted companion)");
    const fields = (d) => ({
        id: d.id, name: d.name, about: d.about,
        messages_per_minute: clampPace(d.messages_per_minute, NEW_SIM.messages_per_minute),
        viewers: d.viewers, brain: d.brain || "",
    });

    const save = async () => {
        setBusy(true);
        try {
            await rpc("/api/chat_sim/save", fields(draft));
            setDraft(null);
            setGen(null);
            await load();
        } catch (e) {
            notification.add(e?.message || _t("Could not save the simulated chat"), { type: "danger" });
        } finally {
            setBusy(false);
        }
    };

    const remove = async (sim) => {
        if (!(await confirmAsk(_t("Delete the simulated chat '%s'? Its viewers stay on the Companions tab.", sim.name || _t("(unnamed)"))))) return;
        try {
            await rpc("/api/chat_sim/delete", { id: sim.id });
            if (draft?.id === sim.id) setDraft(null);
            load();
        } catch (e) {
            notification.add(e?.message || _t("Delete failed"), { type: "danger" });
        }
    };

    /** Generate viewers: the card is saved first (the new companions are
     *  added to the saved chat), then it reopens on the result. */
    const generate = async () => {
        setBusy(true);
        try {
            const saved = await rpc("/api/chat_sim/save", fields(draft));
            const [textBrain, voiceSetup] = gen.brain === "app" ? ["app", ""] : ["voice_setup", gen.brain];
            const res = await rpc("/api/chat_sim/generate_viewers", {
                id: saved.id, count: gen.count, description: gen.description,
                text_brain: textBrain, voice_setup: voiceSetup,
            });
            setDraft({ ...res.sim });
            setGen(null);
            await load();
        } catch (e) {
            notification.add(e?.message || _t("Could not generate viewers"), { type: "danger" });
        } finally {
            setBusy(false);
        }
    };

    const setViewer = (i, patch) => setD({ viewers: draft.viewers.map((v, j) => (j === i ? { ...v, ...patch } : v)) });
    const totalWeight = (draft?.viewers || []).reduce((sum, v) => sum + Math.max(0, v.weight || 0), 0);
    const shareOf = (v) => (totalWeight ? Math.round((Math.max(0, v.weight || 0) / totalWeight) * 100) : 0);
    const notIn = draft ? agents.filter((a) => !draft.viewers.some((v) => v.agent_id === a.id)) : [];
    const paceStep = (value) => PACES.find(([n]) => n === Number(value))?.[0] ?? "";
    // The setups whose brain can write text: every one but Grok Realtime,
    // which has no text brain of its own (the app's Grok text model is).
    const brainOptions = (setups?.options || []).filter((o) => o.value !== "realtime");

    const card = draft && (
        <div className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
            <div className="rx_row">
                <div style={{ flex: 2 }}>
                    <label>{_t("Name")}</label>
                    <input type="text" value={draft.name || ""} placeholder={_t("e.g. Friday test stream")}
                           onChange={(ev) => setD({ name: ev.target.value })} />
                </div>
                <div>
                    <label title={_t("How fast the chat moves on average. Quiet (2 a minute) is about what a real channel with a few dozen viewers gets; from around 40 a minute a chat stops being a conversation. Messages arrive at random, more of them right after something is said and fewer once the call has been silent for five minutes. Every message is one request to the viewer's brain.")}>
                        {_t("Pace")}
                    </label>
                    <select value={paceStep(draft.messages_per_minute)}
                            onChange={(ev) => ev.target.value && setD({ messages_per_minute: Number(ev.target.value) })}>
                        {PACES.map(([n, label]) => <option key={n} value={n}>{_t(label)}</option>)}
                        <option value="">{_t("Custom")}</option>
                    </select>
                </div>
                <div>
                    <label>{_t("Messages a minute")}</label>
                    <input type="number" min={PACE_MIN} max={PACE_MAX} step="any" style={{ width: "6rem" }}
                           value={draft.messages_per_minute ?? ""}
                           onChange={(ev) => setD({ messages_per_minute: ev.target.value === "" ? "" : Number(ev.target.value) })}
                           onBlur={() => setD({ messages_per_minute: clampPace(draft.messages_per_minute, NEW_SIM.messages_per_minute) })} />
                </div>
            </div>
            <div className="rx_row">
                <div>
                    <label title={_t("What the viewers write their messages on. Their own: each on the brain their own text chat uses. A setup: all of them on that setup's text chat brain, without changing the companions themselves. A viewer needs about as long as a message takes to write before a reaction shows, so a quick model (one that answers in about a second, without long reasoning) keeps the chat in step with what is being said.")}>
                        {_t("Viewers' brain")}
                    </label>
                    <select value={draft.brain || ""} onChange={(ev) => setD({ brain: ev.target.value })}>
                        <option value="">{_t("Each viewer's own")}</option>
                        {brainOptions.map((o) => (
                            <option key={o.value} value={o.value}>{_t(o.label)}{o.brain ? ` — ${o.brain}` : ""}</option>
                        ))}
                    </select>
                </div>
            </div>
            <label title={_t("What the viewers are told about the stream they're watching: who is on, what it's about, what the channel is like. They also see the last things said on the call and the chat so far.")}>
                {_t("About the stream")}
            </label>
            <textarea rows={2} value={draft.about || ""}
                      placeholder={_t("e.g. 'A late-night just-chatting stream: Eve and a co-host talk about games and whatever chat brings up.'")}
                      onChange={(ev) => setD({ about: ev.target.value })} />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "0.75rem 0 0.25rem" }}>
                <strong title={_t("The companions who write this chat. Each writes as themselves, on the brain their own text chat uses. Weight is how much of the chat is theirs compared with the others - in a real chat a few viewers do most of the talking; 0 keeps them in the list without writing.")}>
                    {_t("Viewers")} ({draft.viewers.length})
                </strong>
                <span style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <select value="" disabled={!notIn.length} style={{ width: "auto" }}
                            onChange={(ev) => {
                                const id = parseInt(ev.target.value, 10);
                                if (id) setD({ viewers: [...draft.viewers, { agent_id: id, weight: 100 }] });
                            }}>
                        <option value="">{_t("Add a companion…")}</option>
                        {notIn.map((a) => (
                            <option key={a.id} value={a.id}>{a.name}{a.auto_generated ? ` (${_t("auto-generated")})` : ""}</option>
                        ))}
                    </select>
                    <button className="btn btn-sm" disabled={busy || !(draft.name || "").trim()}
                            title={(draft.name || "").trim()
                                ? _t("Invent new viewers from a rough description. Each becomes an auto-generated companion with the stand-in robot for a picture, and joins this chat.")
                                : _t("Name the chat first.")}
                            onClick={() => setGen(gen ? null : { count: 6, description: "", brain: "app" })}>
                        <i className="fa fa-magic" /> {_t("Generate viewers…")}
                    </button>
                </span>
            </div>
            {gen && (
                <div className="rx_agent_editor">
                    <div className="rx_row">
                        <div style={{ flex: "0 0 7rem" }}>
                            <label>{_t("How many")}</label>
                            <input type="number" min={1} max={20} value={gen.count}
                                   onChange={(ev) => setGen({ ...gen, count: Math.max(1, Math.min(20, parseInt(ev.target.value, 10) || 1)) })} />
                        </div>
                        <div>
                            <label title={_t("The brain the new viewers write their messages on. It also invents them. Each viewer is a companion, so this can be changed per viewer on the Companions tab later.")}>
                                {_t("Their brain")}
                            </label>
                            <select value={gen.brain} onChange={(ev) => setGen({ ...gen, brain: ev.target.value })}>
                                <option value="app">{_t("Grok (Settings → Text model)")}</option>
                                {brainOptions.map((o) => (
                                    <option key={o.value} value={o.value}>{_t(o.label)}{o.brain ? ` — ${o.brain}` : ""}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <label>{_t("Who they are, roughly (optional)")}</label>
                    <textarea rows={2} value={gen.description}
                              placeholder={_t("e.g. 'A mix of regulars and newcomers: a couple of jokers, someone who asks a lot of questions, a quiet fan who mostly posts emotes.'")}
                              onChange={(ev) => setGen({ ...gen, description: ev.target.value })} />
                    <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem", alignItems: "center" }}>
                        <button className="btn btn-sm" disabled={busy} onClick={generate}>
                            <i className={busy ? "fa fa-spinner fa-spin" : "fa fa-magic"} /> {busy ? _t("Generating…") : _t("Generate")}
                        </button>
                        <button className="btn btn-sm" disabled={busy} onClick={() => setGen(null)}>{_t("Cancel")}</button>
                        <span className="text-muted small">{_t("Saves this chat, then adds the new viewers to it.")}</span>
                    </div>
                </div>
            )}
            {!draft.viewers.length && (
                <p className="text-muted small" style={{ margin: "0.25rem 0" }}>{_t("No viewers yet — add companions, or generate some.")}</p>
            )}
            {draft.viewers.map((v, i) => (
                <div key={v.agent_id} className="rx_memory_row" style={{ alignItems: "center" }}>
                    <strong className="rx_memory_content">{agentName(v.agent_id)}</strong>
                    <span className="rx_memory_meta">{_t("weight")}</span>
                    <input type="number" min={0} max={1000} step={1} style={{ width: "5.5rem" }}
                           value={v.weight ?? 100}
                           onChange={(ev) => setViewer(i, { weight: Math.max(0, Math.min(1000, parseInt(ev.target.value, 10) || 0)) })} />
                    <span className="rx_memory_meta" style={{ width: "3rem" }}>{shareOf(v)}%</span>
                    <button className="btn btn-sm btn-link p-0" title={_t("Remove from this chat (the companion stays)")}
                            onClick={() => setD({ viewers: draft.viewers.filter((_, j) => j !== i) })}>
                        <i className="fa fa-trash-o" />
                    </button>
                </div>
            ))}
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
                <button className="btn btn-sm" disabled={busy || !(draft.name || "").trim()} onClick={save}>
                    {_t("Save simulated chat")}
                </button>
                <button className="btn btn-sm" disabled={busy} onClick={() => { setDraft(null); setGen(null); }}>{_t("Cancel")}</button>
            </div>
        </div>
    );

    return (
        <div style={{ marginTop: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>{_t("Simulated chats")}</strong>
                <span style={{ display: "flex", gap: "0.5rem" }}>
                    <button className="btn btn-sm" onClick={() => openSimChatWindow()}
                            title={_t("A window that shows the simulated chat as it is written during a call - to watch it yourself, or to capture in your streaming software.")}>
                        <i className="fa fa-external-link" /> {_t("Chat window")}
                    </button>
                    <button className="btn btn-sm" disabled={!!draft} onClick={() => { setGen(null); setDraft({ ...NEW_SIM }); }}>
                        <i className="fa fa-plus" /> {_t("Add simulated chat")}
                    </button>
                </span>
            </div>
            <p className="text-muted small" style={{ margin: "0.25rem 0" }}>
                {_t("Try a stream out in private: companions play the viewers and write the chat while you're on a call, following what is said. Give a companion an idle event of the type 'Read simulated stream chat' and pick one of these. A chat writes only during such a call.")}
            </p>
            {draft && draft.id == null && card}
            {!sims.length && !draft && (
                <p className="text-muted small" style={{ margin: "0.25rem 0" }}>{_t("No simulated chats yet.")}</p>
            )}
            {sims.map((sim) => (draft && draft.id === sim.id) ? (
                <React.Fragment key={sim.id}>{card}</React.Fragment>
            ) : (
                <div key={sim.id} className="rx_memory_row">
                    <strong>{sim.name || _t("(unnamed)")}</strong>
                    <span className="rx_memory_content text-muted small">{sim.about}</span>
                    <span className="rx_memory_meta">
                        {[_t("%s viewers", sim.viewers.length), _t("%s messages a minute", sim.messages_per_minute)].join(" · ")}
                    </span>
                    <button className="btn btn-sm btn-link p-0" disabled={!!draft}
                            onClick={() => { setGen(null); setDraft({ ...sim, viewers: sim.viewers.map((v) => ({ ...v })) }); }}>
                        {_t("Edit")}
                    </button>
                    <button className="btn btn-sm btn-link p-0" title={_t("Delete")} onClick={() => remove(sim)}>
                        <i className="fa fa-trash-o" />
                    </button>
                </div>
            ))}
        </div>
    );
}
