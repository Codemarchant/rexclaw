import React, { useEffect, useState } from "react";
import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";
import { notification } from "../lib/notification";
import { confirmAsk } from "../lib/confirm";
import VoiceSamplesDialog from "./VoiceSamplesDialog.jsx";

const ROLES = [
    ["stt", "fa-microphone", "Speech to text"],
    ["llm", "fa-comments", "Brain"],
    ["tts", "fa-volume-up", "Voice"],
];

// Fish Audio's open voice models, as files audio.cpp loads: [name, page, note].
const FISH = [
    ["S2 Pro", "https://huggingface.co/abhinand/Fish-Audio-S2-Pro-Q4_K-GGUF-audiocpp/tree/main",
        "5 GB. Needs more than 8 GB of graphics memory for calls. Personal use only."],
    ["Drama 3 Small", "https://huggingface.co/pentacoxian-dev/drama3-small-GGUF/tree/main",
        "10.5 GB. Needs about 12 GB of graphics memory. English and Japanese."],
    ["Drama 3", "https://huggingface.co/Jmica/Drama-3-GGUF/tree/main",
        "17 GB or more, and more graphics memory than that. The newest."],
];
// Speech to text, the same way. Each one tried through the app.
const EARS = [
    ["Cohere Transcribe 2.0", "https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main/Cohere-Transcribe-2-GGUF",
        "2.4 GB (q8_0). The full-size version of the built-in Nano. More accurate, but slower."],
    ["Nemotron 3.5 ASR", "https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main/Nemotron-3.5-ASR-Streaming-0.6B-GGUF",
        "0.9 GB. For 15 languages the Nano doesn't have, such as Russian, Hindi and Turkish."],
];

/** Settings → Models & providers → "This computer": the models the app
 *  downloads and runs itself (server/local_models.py). Downloads act at
 *  once, not on Save; `onAddSetup` adds a voice setup that runs on them,
 *  `onCatalog` gets the setups' pickers with the user's own files in them. */
export default function LocalModelsSettings({ hasSetup, onAddSetup, onCatalog }) {
    const [st, setSt] = useState(null);
    const [busy, setBusy] = useState(false);
    const [samples, setSamples] = useState(null);   // the model whose voices are open

    const apply = ({ catalog, ...status }) => {
        setSt(status);
        if (catalog) onCatalog(catalog);
    };
    const run = async (path, payload = {}) => {
        setBusy(true);
        try { apply(await rpc(`/api/local_models/${path}`, payload)); }
        catch (e) { notification.add(e.message, { type: "danger" }); }
        finally { setBusy(false); }
    };
    useEffect(() => { run("refresh"); }, []);
    const job = st?.job;
    const running = job?.state === "running";
    // A finished download can add to the setups' pickers: what one of the
    // user's own models is only shows once the program that runs it is here.
    useEffect(() => { if (job?.state === "done") run("refresh"); }, [job?.state]);
    useEffect(() => {
        if (!running) return undefined;
        const id = setInterval(async () => {
            try { setSt(await rpc("/api/local_models/status", {})); }
            catch { /* the next tick asks again */ }
        }, 1000);
        return () => clearInterval(id);
    }, [running]);

    if (!st) return null;
    if (!st.supported) {
        return <p className="text-muted small">{_t("These models have no version for this computer yet. They run on 64-bit Windows and Linux, and on Macs with Apple silicon.")}</p>;
    }
    const own = st.models.filter((m) => m.own);
    const defaults = st.models.filter((m) => m.default);
    const missing = defaults.filter((m) => !m.installed);
    const size = missing.reduce((sum, m) => sum + m.size_gb, 0).toFixed(1);
    const percent = running && job.total ? Math.min(100, Math.round((job.done / job.total) * 100)) : 0;
    const row = (m) => (
        <ModelRow key={m.key} model={m} job={job} disabled={busy || running} run={run}
                  onSamples={m.voices?.length ? () => setSamples(m) : null} />
    );
    return (
        <>
            <p className="text-muted small">
                {_t("Free and private. Good for casual chat and roleplay. For reliable tool use, we recommend a cloud model. The recommended brain needs about 2 GB of graphics memory.")}
                <br />{_t("These downloads are only our current recommendations. To use a model of your choice, see Your own models below, or add a separate connection to an app like LM Studio.")}
                <br />{_t("Download the models, add a voice setup that uses them, then pick that setup for a companion in the Companions tab.")}
            </p>
            <div className="rx_pipeline_actions">
                {missing.length > 0 && !running && (
                    <button className="btn btn-primary" disabled={busy}
                            onClick={() => run("install", { models: missing.map((m) => m.key) })}>
                        <i className="fa fa-download" /> {_t("Download the recommended models (%s GB)", size)}
                    </button>
                )}
                {missing.length === 0 && !hasSetup && (
                    <button className="btn btn-primary" onClick={onAddSetup}>
                        <i className="fa fa-plus" /> {_t("Add a voice setup that runs on this computer")}
                    </button>
                )}
            </div>
            {running && (
                <div className="rx_pipeline_actions small">
                    <span>
                        <i className="fa fa-spinner fa-spin" /> {job.stage}{" "}
                        {_t("%s of %s GB", (job.done / 1e9).toFixed(1), (job.total / 1e9).toFixed(1))} ({percent}%)
                    </span>
                    <progress value={percent} max={100} />
                    <button className="btn btn-light btn-sm" disabled={busy} onClick={() => run("cancel")}>
                        {_t("Cancel")}
                    </button>
                </div>
            )}
            {job?.state === "cancelled" && (
                <p className="small text-muted">{_t("Download stopped. Starting it again goes on from where it was.")}</p>
            )}
            {job?.state === "error" && <p className="small text-danger">{job.error}</p>}
            {ROLES.map(([role, icon, heading]) => (
                <div key={role}>
                    <h4><i className={`fa ${icon}`} /> {_t(heading)}</h4>
                    {st.models.filter((m) => m.role === role && !m.own && !m.variant_of).map((m) => {
                        const addOn = m.installed && st.models.find((v) => v.part_of === m.key);
                        const variants = st.models.filter((v) => v.variant_of === m.key);
                        return (
                            <React.Fragment key={m.key}>
                                {row(m)}
                                {addOn && <div style={{ paddingLeft: "1.5rem" }}>{row(addOn)}</div>}
                                {variants.length > 0 && (
                                    <details style={{ paddingLeft: "1.5rem" }}>
                                        <summary className="small">{_t("%s in other languages", m.name)}</summary>
                                        {variants.map(row)}
                                    </details>
                                )}
                            </React.Fragment>
                        );
                    })}
                </div>
            ))}
            <div className="rx_local_part">
                <h4><i className="fa fa-user" /> {_t("Your own voices")}</h4>
                {st.custom_voices.map(({ name, phonon }) => (
                    <div key={name} className="rx_row small" style={{ alignItems: "center" }}>
                        <div style={{ flex: 3 }}>
                            <b>{name}</b> <span className="text-muted">{phonon ? "Phonon" : "Pocket TTS, ZONOS3 Mini"}</span>
                        </div>
                        <div style={{ textAlign: "right" }}>
                            <button className="btn btn-light btn-sm" disabled={busy}
                                    onClick={async () => {
                                        if (await confirmAsk(_t("Remove the voice %s?", name))) run("remove_voice", { name });
                                    }}>
                                <i className="fa fa-trash" /> {_t("Remove")}
                            </button>
                        </div>
                    </div>
                ))}
                <p className="text-muted small" style={{ marginTop: "0.8rem" }}>
                    <b>{_t("From a recording:")}</b>{" "}
                    {_t("one person talking for about 10 seconds, with no music. Use your own voice, or one you have permission to use. Pocket TTS and ZONOS3 Mini can both speak with it: the one picked in the voice setup does the copying.")}
                </p>
                <AddVoice onSaved={apply} accept="audio/*" icon="fa-file-audio-o" choose={_t("Choose a recording")} />
                <p className="text-muted small" style={{ marginTop: "0.8rem" }}>
                    <b>{_t("For Phonon:")}</b>{" "}
                    {_t("make a voice on Gradium's website, then import it here.")}{" "}
                    <a href="https://studio.gradium.ai" target="_blank" rel="noreferrer noopener">studio.gradium.ai</a>
                </p>
                <AddVoice onSaved={apply} accept=".safetensors" icon="fa-upload" choose={_t("Import a Phonon voice")}
                          hint={_t("1. Sign in at studio.gradium.ai and make a voice, from a description or a recording.\n2. Choose Download for Phonon. You get a .safetensors file.\n3. Pick that file here.\n\nGradium's terms say what you may use the voice for.")} />
            </div>
            <div className="rx_local_part">
                <h4><i className="fa fa-folder-open" /> {_t("Your own models")}</h4>
                <p className="text-muted small">
                    {_t("For a bigger or different model. Put its .gguf file in this folder, press Refresh, then pick it in a voice setup.")}
                    <br /><code>{st.own_folder}</code>
                </p>
                <ul className="text-muted small">
                    <li>{_t("Brain: runs on llama.cpp, so any .gguf chat model it supports works. Pick one that can use tools. To let it see pictures, put its vision file (mmproj) in the same folder.")}</li>
                    <li>
                        {_t("Voice or speech to text: a .gguf made for audio.cpp. Other .gguf versions won't work. These run on the graphics card.")}{" "}
                        <a href="https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main" target="_blank" rel="noreferrer noopener">{_t("Find one")}</a>
                    </li>
                    <li>
                        {_t("Fish Audio's voices take speech tags such as laughs and whispers:")}
                        <ul>
                            {FISH.map(([name, url, note]) => (
                                <li key={name}><a href={url} target="_blank" rel="noreferrer noopener">{name}</a>: {_t(note)}</li>
                            ))}
                        </ul>
                    </li>
                    <li>
                        {_t("Speech to text, if the built-in ones don't suit you:")}
                        <ul>
                            {EARS.map(([name, url, note]) => (
                                <li key={name}><a href={url} target="_blank" rel="noreferrer noopener">{name}</a>: {_t(note)}</li>
                            ))}
                        </ul>
                    </li>
                </ul>
                {own.map((m) => (
                    <p key={m.key} className="small">
                        <b>{m.name}</b>{" "}
                        <span className="text-muted">
                            {m.role && <>{_t(ROLES.find(([role]) => role === m.role)[2])} · </>}
                            {_t("%s GB", m.size_gb)}
                            {m.context && <> · {_t("made for %s tokens", m.context.toLocaleString())}</>}
                            {m.sees && <> · {_t("sees pictures")}</>}
                            {m.running && <> · <i className="fa fa-circle text-success" /> {_t("Running")}</>}
                        </span>{" "}
                        {m.role === "tts" && m.installed && m.voices.length > 0 && (
                            <button className="btn btn-light btn-sm" onClick={() => setSamples(m)}>
                                <i className="fa fa-volume-up" /> {_t("Samples")}
                            </button>
                        )}
                        {m.context && m.context < 32000 && <><br /><span className="text-warning">{_t("Too short for most companions: their instructions alone take about 18,000 tokens.")}</span></>}
                        {!m.role && m.installed && <><br /><span className="text-warning">{_t("Not a voice or speech-to-text model Rexclaw can use.")}</span></>}
                    </p>
                ))}
                {own.some((m) => !m.installed) && !running && (
                    <button className="btn btn-light btn-sm" disabled={busy}
                            onClick={() => run("install", { models: own.filter((m) => !m.installed).map((m) => m.key) })}>
                        <i className="fa fa-download" /> {_t("Download the program that runs them")}
                    </button>
                )}{" "}
                <button className="btn btn-light btn-sm" disabled={busy} onClick={() => run("refresh")}>
                    <i className="fa fa-refresh" /> {_t("Refresh")}
                </button>
            </div>
            {samples && (
                <VoiceSamplesDialog title={samples.name} voices={samples.voices} onClose={() => setSamples(null)}
                                    request={(voice) => ({ stage: { connection: "local", model: samples.key, voice } })} />
            )}
        </>
    );
}

function ModelRow({ model: m, job, disabled, run, onSamples }) {
    const loading = job?.state === "running" && job.model === m.key;
    return (
        <div className="rx_row" style={{ alignItems: "center" }}>
            <div style={{ flex: 3 }}>
                <b>{m.name}</b>{" "}
                {m.default && <span className="rx_pipeline_badge">{_t("Recommended")}</span>}{" "}
                <span className="text-muted small">
                    {_t("%s GB", m.size_gb)} · {m.license}
                    {m.running && <> · <i className="fa fa-circle text-success" /> {_t("Running")}</>}
                    {m.note && <><br />{_t(m.note)}</>}
                </span>
            </div>
            <div style={{ textAlign: "right" }}>
                {m.installed && onSamples && (
                    <button className="btn btn-light btn-sm" onClick={onSamples}>
                        <i className="fa fa-volume-up" /> {_t("Samples")}
                    </button>
                )}{" "}
                {m.installed ? (
                    <button className="btn btn-light btn-sm" disabled={disabled}
                            onClick={async () => {
                                if (!(await confirmAsk(_t("Remove %s? Its files are deleted from the data folder.", m.name)))) return;
                                run("uninstall", { model: m.key });
                            }}>
                        <i className="fa fa-trash" /> {_t("Remove")}
                    </button>
                ) : (
                    <button className="btn btn-light btn-sm" disabled={disabled}
                            onClick={() => run("install", { models: [m.key] })}>
                        <i className={loading ? "fa fa-spinner fa-spin" : "fa fa-download"} /> {_t("Download")}
                    </button>
                )}
            </div>
        </div>
    );
}

/** A file of the user's → one of their voices (local_models.add_voice). */
function AddVoice({ onSaved, accept, icon, choose, hint }) {
    const [name, setName] = useState("");
    const [file, setFile] = useState(null);
    const [adding, setAdding] = useState(false);

    const add = async () => {
        setAdding(true);
        try {
            const form = new FormData();
            form.append("file", file, file.name);
            form.append("name", name);
            const resp = await fetch("/api/local_models/add_voice", { method: "POST", body: form, credentials: "same-origin" });
            const body = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(body?.error?.message || `Request failed (${resp.status})`);
            onSaved(body);
            setName("");
            setFile(null);
        } catch (e) { notification.add(e.message, { type: "danger" }); }
        finally { setAdding(false); }
    };
    return (
        <div className="rx_row" style={{ alignItems: "center" }}>
            <label className="btn btn-light btn-sm" style={{ flex: "0 1 auto", margin: 0 }} title={hint}>
                <i className={`fa ${icon}`} /> {file ? file.name : choose}
                <input type="file" accept={accept} hidden
                       onChange={(ev) => {
                           const picked = ev.target.files[0];
                           ev.target.value = "";
                           if (!picked) return;
                           setFile(picked);
                           setName((n) => n || picked.name.replace(/\.[^.]+$/, "").slice(0, 40));
                       }} />
            </label>
            <input type="text" maxLength={40} style={{ flex: 1, minWidth: 0 }} value={name} placeholder={_t("Name")}
                   onChange={(ev) => setName(ev.target.value)} />
            <button className="btn btn-light btn-sm" style={{ flex: "0 0 auto" }} disabled={adding || !file || !name.trim()} onClick={add}>
                <i className={adding ? "fa fa-spinner fa-spin" : "fa fa-plus"} /> {_t("Add voice")}
            </button>
        </div>
    );
}
