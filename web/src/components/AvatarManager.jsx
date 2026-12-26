import React, { useEffect, useRef, useState } from "react";
import { rpc } from "../lib/rpc";
import { notification } from "../lib/notification";
import { _t } from "../lib/i18n";
import { confirmAsk } from "../lib/confirm";
import Pager, { usePager } from "./Pager.jsx";
import { useUnsavedGuard } from "../lib/unsaved_guard";
import { useListSort } from "../lib/list_sort";
import { EditorBar } from "./UnsavedUI.jsx";
import Portrait from "./Portrait.jsx";
import FaceTuningDialog from "./FaceTuningDialog.jsx";
import { AMBIENCE_OPTIONS, EFFECTS_PRESET_OPTIONS, LIGHTING_PRESET_OPTIONS } from "../lib/render_prefs";
import { avatarRenderer } from "../services/avatar_renderer";
import { isIkiLook } from "../services/iki_puppet";
import { isMotionFile } from "../services/motion_file";
import { isPngLook } from "../services/png_puppet";
import { GESTURES } from "../models/avatar_catalog";
import { soundEffects } from "../models/sound_effects";

/** Avatar manager — create/edit/delete avatar packs from the desktop UI.
 *  Round-trips through the manifest: uploads land in the pack folder, Save
 *  writes avatar.json and the server re-scans. Bundled avatars are read-only.
 *
 *  Background presets — keys must match BACKGROUND_PRESETS in
 *  services/avatar_renderer.js. */
const PRESETS = [
    "gradient_indigo", "gradient_slate", "gradient_studio",
    "vignette_charcoal", "vignette_studio", "vignette_navy",
    "solid_dark", "solid_light", "solid_black",
];
// Dropdown labels — the manifest keeps the key.
const PRESET_LABELS = {
    gradient_indigo: "Indigo gradient",
    gradient_slate: "Slate gradient",
    gradient_studio: "Studio gradient (light)",
    vignette_charcoal: "Charcoal vignette",
    vignette_studio: "Studio vignette (light)",
    vignette_navy: "Navy vignette",
    solid_dark: "Solid dark",
    solid_light: "Solid light",
    solid_black: "Solid black (hologram devices)",
};

const BLANK_MANIFEST = {
    name: "", vrm: "", vrma_idle: "",
    physical_description: "", main_outfit_name: "", main_outfit_description: "",
    outfits: [], gestures: [], backgrounds: [],
};

/** Numeric input that doesn't fight the keyboard. A plain controlled number
 *  input re-renders from the parsed value on every keystroke, so an
 *  in-progress "-" or "" parses to NaN, snaps the field back to 0, and makes
 *  typing "-5" impossible. This keeps the box as free text while focused,
 *  commits every valid parse upward, and only snaps back on blur when what's
 *  left isn't a number. */
function NumField({ value, step, onCommit }) {
    const [text, setText] = useState(String(value ?? 0));
    const focused = useRef(false);
    useEffect(() => {
        // Follow external changes (switching rows, loading a manifest) but
        // never clobber what the user is mid-typing.
        if (!focused.current && parseFloat(text) !== (value ?? 0)) setText(String(value ?? 0));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);
    return (
        <input type="number" step={step} value={text}
               onFocus={() => { focused.current = true; }}
               onChange={(ev) => {
                   setText(ev.target.value);
                   const n = parseFloat(ev.target.value);
                   if (!Number.isNaN(n)) onCommit(n);
               }}
               onBlur={() => {
                   focused.current = false;
                   const n = parseFloat(text);
                   setText(String(Number.isNaN(n) ? (value ?? 0) : n));
               }} />
    );
}

export default function AvatarManager({ onChange, active = true }) {
    const [list, setList] = useState([]);
    const [editing, setEditing] = useState(null); // { pack_key, manifest, files }
    const [busy, setBusy] = useState(false);
    const [dupFor, setDupFor] = useState(null);  // avatar id with the inline duplicate-name input open
    const [dupName, setDupName] = useState("");
    const [importingPack, setImportingPack] = useState(false);
    const [query, setQuery] = useState("");
    const packImportRef = useRef(null);

    const load = async () => {
        try {
            setList(await rpc("/api/avatars/manage_list", {}));
        } catch (e) {
            notification.add(e?.message || _t("Could not load avatars"), { type: "danger" });
        }
    };
    useEffect(() => { if (active) load(); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [active]);

    const startNew = async () => {
        try {
            // Allocate an empty pack up front so uploads have a folder to land
            // in; the name is collected in the form (required on save).
            const r = await rpc("/api/avatars/create", {});
            setEditing({
                pack_key: r.pack_key,
                manifest: { ...BLANK_MANIFEST, name: "" },
                files: { vrm: [], vrma: [], scene: [], image: [] },
                isNew: true,
            });
        } catch (e) {
            notification.add(e?.message || _t("Create failed"), { type: "danger" });
        }
    };

    const startEdit = async (a) => {
        try {
            const r = await rpc("/api/avatars/get", { pack_key: a.pack_key });
            setEditing({
                pack_key: a.pack_key,
                manifest: { ...BLANK_MANIFEST, ...r.manifest },
                files: r.files,
                isNew: false,
                portrait_url: a.portrait_url,   // from the saved main VRM
                fullbody_url: a.fullbody_url,
                outfit_portraits: r.outfit_portraits || {},   // {vrm ref: {face, fullbody}}
                version: r.version ?? null,   // avatar.json as opened — save refuses a newer one
            });
        } catch (e) {
            notification.add(e?.message || _t("Could not open avatar"), { type: "danger" });
        }
    };

    const cancelEdit = async () => {
        // A brand-new avatar that was never saved leaves an orphan folder —
        // clean it up on cancel.
        if (editing?.isNew) {
            try { await rpc("/api/avatars/delete", { pack_key: editing.pack_key }); } catch (e) { /* */ }
        }
        setEditing(null);
        load();
    };

    const save = async () => {
        if (!editing.manifest.name?.trim()) {
            notification.add(_t("Give the avatar a name."), { type: "warning" });
            return false;
        }
        if (!editing.manifest.vrm) {
            notification.add(_t("Upload a main VRM file."), { type: "warning" });
            return false;
        }
        setBusy(true);
        try {
            await rpc("/api/avatars/save", {
                pack_key: editing.pack_key,
                manifest: editing.manifest,
                is_new: editing.isNew,
                ...(editing.isNew ? {} : { version: editing.version ?? null }),
            });
            setEditing(null);
            load();
            onChange?.();
            return true;
        } catch (e) {
            notification.add(e?.message || _t("Save failed"), { type: "danger" });
            return false;
        } finally {
            setBusy(false);
        }
    };

    // Unsaved-changes guard for the open avatar editor: dirty when the draft
    // manifest differs from the snapshot captured on open, or it's a brand-new
    // (never-saved) pack — so leaving the tab prompts Save / Discard (Discard
    // runs cancelEdit, which cleans up an orphan folder) instead of silently
    // stranding the edit.
    const editBaseline = useRef(null);
    useEffect(() => {
        if (editing && editBaseline.current === null) editBaseline.current = JSON.stringify(editing.manifest);
        else if (!editing) editBaseline.current = null;
    }, [editing]);
    const editDirty = !!editing && (editing.isNew
        || (editBaseline.current !== null && JSON.stringify(editing.manifest) !== editBaseline.current));
    useUnsavedGuard(active, editDirty, save, cancelEdit);
    // Leaving the tab closes the editor so coming back lands on the list (a
    // never-saved new pack is always dirty, so the guard has already run
    // cancelEdit's orphan cleanup or saved it by the time `active` drops).
    useEffect(() => { if (!active) setEditing(null); }, [active]);

    // The name chosen here also names the pack folder (folders only follow
    // the display name at creation), so ask up front instead of hardcoding
    // "<name> - Copy" into the folder forever. Inline input rather than
    // window.prompt(): Electron doesn't implement prompt(), so the desktop
    // app would throw before the RPC ever fired.
    const startDuplicate = (a) => {
        setDupFor(a.id);
        setDupName(`${a.name} Copy`);
    };

    const confirmDuplicate = async (a) => {
        const name = dupName.trim();
        if (!name) return;
        try {
            await rpc("/api/avatars/duplicate", { pack_key: a.pack_key, name });
            setDupFor(null);
            load();
            onChange?.();
        } catch (e) {
            notification.add(e?.message || _t("Duplicate failed"), { type: "danger" });
        }
    };

    const duplicateControls = (a) => (
        dupFor === a.id ? (
            <span style={{ display: "inline-flex", gap: "0.3rem", alignItems: "center" }}>
                <input
                    type="text"
                    autoFocus
                    value={dupName}
                    style={{ width: "11rem", padding: "0.15rem 0.4rem" }}
                    title={_t("Name for the copy (also names the pack folder)")}
                    onChange={(e) => setDupName(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") confirmDuplicate(a);
                        if (e.key === "Escape") setDupFor(null);
                    }}
                />
                <button className="btn btn-sm btn-link p-0" title={_t("Create copy")}
                        disabled={!dupName.trim()} onClick={() => confirmDuplicate(a)}>
                    <i className="fa fa-check" />
                </button>
                <button className="btn btn-sm btn-link p-0" title={_t("Cancel")}
                        onClick={() => setDupFor(null)}>
                    <i className="fa fa-times" />
                </button>
            </span>
        ) : (
            <button className="btn btn-sm btn-link p-0"
                    title={_t("Duplicate — make an editable copy (e.g. to add custom gestures to a bundled avatar)")}
                    onClick={() => startDuplicate(a)}>
                <i className="fa fa-clone" />
            </button>
        )
    );

    // Pack zip export: plain GET download so the browser/Electron streams it
    // to disk — VRM packs run to hundreds of MB.
    const exportPack = (a) => {
        const link = document.createElement("a");
        link.href = `/api/avatars/export?pack_key=${encodeURIComponent(a.pack_key)}`;
        link.click();
    };

    const importPack = async (file) => {
        setImportingPack(true);
        try {
            const fd = new FormData();
            fd.append("file", file, file.name);
            const resp = await fetch("/api/avatars/import", { method: "POST", body: fd, credentials: "same-origin" });
            const body = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(body?.error?.message || `Import failed (${resp.status})`);
            notification.add(_t("%s imported.", body.name), { type: "success" });
            load();
            onChange?.();
        } catch (e) {
            notification.add(e?.message || _t("Import failed"), { type: "danger" });
        } finally {
            setImportingPack(false);
        }
    };

    const remove = async (a) => {
        if (!(await confirmAsk(_t("Delete avatar %s? Companions using it lose their avatar. This removes the pack folder and its files.", a.name)))) return;
        try {
            await rpc("/api/avatars/delete", { pack_key: a.pack_key });
            load();
            onChange?.();
        } catch (e) {
            notification.add(e?.message || _t("Delete failed"), { type: "danger" });
        }
    };

    const sort = useListSort("rexclaw.avatars_sort");
    const q = query.trim().toLowerCase();
    const visibleList = sort.apply(
        q ? list.filter((a) => (a.name || "").toLowerCase().includes(q)) : list);
    // Hook lives above the editor early-return so it runs every render.
    const pager = usePager(visibleList.length);

    if (editing) {
        return (
            <AvatarEditor editing={editing} setEditing={setEditing}
                          busy={busy} save={save} cancel={cancelEdit} dirty={editDirty} />
        );
    }


    return (
        <section>
            <h3><i className="fa fa-user-circle-o" /> {_t("Avatars")}</h3>
            <div style={{ display: "flex", alignItems: "stretch", gap: "0.5rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
                <input
                    type="text"
                    placeholder={_t("Search avatars…")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    style={{ flex: "1 1 14rem", minWidth: "10rem" }}
                />
                <select value={sort.sortBy} title={_t("List order")}
                        style={{ flex: "0 0 auto", width: "auto" }}
                        onChange={(e) => sort.setSortBy(e.target.value)}>
                    <option value="name">{_t("Sort: name")}</option>
                    <option value="created">{_t("Sort: created")}</option>
                </select>
                <button className="btn btn-sm" disabled={importingPack} style={{ whiteSpace: "nowrap" }}
                        title={_t("Import an avatar pack (.zip) — a zipped pack folder from any rexclaw install")}
                        onClick={() => packImportRef.current?.click()}>
                    <i className="fa fa-upload" /> {importingPack ? _t("Importing…") : _t("Import pack")}
                </button>
                <button className="btn btn-sm btn-primary" style={{ whiteSpace: "nowrap" }} onClick={startNew}>
                    <i className="fa fa-plus" /> {_t("New avatar")}
                </button>
                <input
                    ref={packImportRef}
                    type="file"
                    accept=".zip,application/zip"
                    style={{ display: "none" }}
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) importPack(file);
                    }}
                />
            </div>
            {!!q && !visibleList.length && (
                <p className="text-muted small">{_t("No matches.")}</p>
            )}
            <Pager pager={pager} />
            {pager.slice(visibleList).map((a) => (
                <div key={a.id} className="rx_memory_row rx_memory_row--portrait">
                    <Portrait url={a.portrait_url} size="sm" />
                    <strong>{a.name}</strong>
                    <span className="rx_memory_content text-muted small">
                        {a.outfit_count} {_t("outfits")} · {a.gesture_count} {_t("gestures")} · {a.background_count} {_t("backgrounds")}
                        {a.used_by ? ` · ${_t("used by")} ${a.used_by}` : ""}
                    </span>
                    {a.editable ? (
                        <>
                            <button className="btn btn-sm btn-link p-0" onClick={() => startEdit(a)}>{_t("Edit")}</button>
                            {a.pack_key && duplicateControls(a)}
                            {a.pack_key && (
                                <button className="btn btn-sm btn-link p-0" title={_t("Export as avatar pack (.zip)")}
                                        onClick={() => exportPack(a)}>
                                    <i className="fa fa-download" />
                                </button>
                            )}
                            <button className="btn btn-sm btn-link p-0" title={_t("Delete avatar")} onClick={() => remove(a)}>
                                <i className="fa fa-trash-o" />
                            </button>
                        </>
                    ) : (
                        <>
                            {a.pack_key && duplicateControls(a)}
                            {a.pack_key && (
                                <button className="btn btn-sm btn-link p-0" title={_t("Export as avatar pack (.zip)")}
                                        onClick={() => exportPack(a)}>
                                    <i className="fa fa-download" />
                                </button>
                            )}
                            <span className="rx_memory_meta" title={_t("Bundled avatars ship with the app and are read-only. Duplicate one to customize it.")}>
                                <i className="fa fa-lock" /> {_t("bundled")}
                            </span>
                        </>
                    )}
                </div>
            ))}
            <p className="text-muted small" style={{ marginTop: "0.6rem" }}>
                {_t("New and edited avatars are saved as packs under")} <code>data/avatars/</code> — {_t("shareable folders anyone can drop into another install. Bundled avatars are read-only.")}
            </p>
        </section>
    );
}

/** Upload a file to the pack, set a manifest field to the returned filename. */
// Live2D motion files, for the rigged 2D looks. A file picker knows a file by
// its last extension only.
const MOTION_ACCEPT = ".motion3,.json";
/** A custom gesture that is the 2D looks' (a motion file), not a VRMA. */
const isRigGesture = (g) => g.type === "rig" || isMotionFile(g.vrma);

function useUploader(packKey) {
    const [uploading, setUploading] = useState(false);
    const upload = async (kind, file) => {
        setUploading(true);
        try {
            const fd = new FormData();
            fd.append("pack_key", packKey);
            fd.append("kind", kind);
            fd.append("file", file, file.name);
            const resp = await fetch("/api/avatars/upload", { method: "POST", body: fd, credentials: "same-origin" });
            const body = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(body?.error?.message || `Upload failed (${resp.status})`);
            return body.filename;
        } finally {
            setUploading(false);
        }
    };
    return { upload, uploading };
}

/** A labelled file input that uploads on selection and shows the current file.
 *  `library` (optional): shared-asset records — matching-kind entries render
 *  as a "Library…" picker so one file in data/assets/ serves every avatar
 *  without a duplicate upload (the manifest stores its absolute web path). */
function FileField({ label, title, kind, packKey, value, accept, onUploaded, onClear, library }) {
    const ref = useRef(null);
    const { upload, uploading } = useUploader(packKey);
    const libraryOptions = (library || []).filter((f) => f.kind === kind);
    const pick = async (ev) => {
        const file = ev.target.files?.[0];
        ev.target.value = "";
        if (!file) return;
        try {
            const fn = await upload(kind, file);
            onUploaded(fn);
        } catch (e) {
            notification.add(e?.message || _t("Upload failed"), { type: "danger" });
        }
    };
    return (
        <div>
            {label && <label title={title}>{label}</label>}
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <button className="btn btn-sm" disabled={uploading} onClick={() => ref.current?.click()}>
                    <i className={uploading ? "fa fa-spinner fa-spin" : "fa fa-upload"} /> {value ? _t("Replace") : _t("Upload")}
                </button>
                {libraryOptions.length > 0 && (
                    <select className="rx_lib_select" value=""
                            title={_t("Pick from the shared asset library — files in data/assets/ plus bundled assets, usable by every avatar")}
                            onChange={(ev) => { if (ev.target.value) onUploaded(ev.target.value); }}>
                        <option value="">{_t("Library…")}</option>
                        {libraryOptions.map((f) => (
                            <option key={f.url} value={f.url}>
                                {f.name}{f.source === "bundled" ? " " + _t("(bundled)") : ""}
                            </option>
                        ))}
                    </select>
                )}
                <span className="text-muted small" title={value || undefined}
                      style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {value || _t("(none)")}
                </span>
                {value && onClear && (
                    <button className="btn btn-sm btn-link p-0" title={_t("Clear (back to default)")}
                            onClick={onClear}>
                        <i className="fa fa-times" />
                    </button>
                )}
                <input ref={ref} type="file" accept={accept} style={{ display: "none" }} onChange={pick} />
            </div>
        </div>
    );
}

// A look's model: a VRM, an iki rig (web/src/services/iki_puppet.js), or an
// image (a PNG look) with its optional PNGtuber frames — see
// web/src/services/png_puppet.js.
const PNG_LOOK_FRAMES = [
    ["mouth_open", "Mouth open"],
    ["eyes_closed", "Eyes closed"],
    ["mouth_open_eyes_closed", "Mouth open + eyes closed"],
];

// Generate a PNG look on create_image's engine, Grok Imagine or the user's
// ComfyUI (POST /generate_png_look): from a
// reference — another look of this avatar or an uploaded picture, which
// holds the likeness — or from a description alone.
function GenerateLook({ packKey, name, defaults, references, onDone }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [reference, setReference] = useState(references[0]?.ref || "");
    const [upload, setUpload] = useState(null);   // {name, dataUrl}
    const [character, setCharacter] = useState(defaults.character || "");
    const [outfit, setOutfit] = useState(defaults.outfit || "");
    const fileRef = useRef(null);
    const pickFile = (ev) => {
        const file = ev.target.files?.[0];
        ev.target.value = "";
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => { setUpload({ name: file.name, dataUrl: reader.result }); setReference("upload"); };
        reader.readAsDataURL(file);
    };
    const run = async () => {
        setBusy(true);
        try {
            const r = await rpc("/api/avatars/generate_png_look", {
                pack_key: packKey, name: name || "look", character, outfit,
                reference: reference === "upload" ? upload?.dataUrl : reference,
            });
            onDone(r);
            setOpen(false);
        } catch (e) {
            notification.add(e?.message || _t("Generation failed"), { type: "danger" });
        } finally {
            setBusy(false);
        }
    };
    if (!open) {
        return (
            <div>
                <button className="btn btn-sm" disabled={!packKey} onClick={() => setOpen(true)}
                        title={_t("Make the image and its talking and blinking frames on the provider picked for images: Grok Imagine, Venice AI or your ComfyUI (Settings → Image and video generation)")}>
                    <i className="fa fa-magic" /> {_t("Generate…")}
                </button>
            </div>
        );
    }
    return (
        <div className="rx_agent_editor">
            <div className="rx_row">
                <div>
                    <label>{_t("Likeness from")}</label>
                    <select value={reference} onChange={(ev) => {
                        if (ev.target.value === "pick") fileRef.current?.click();
                        else setReference(ev.target.value);
                    }}>
                        {references.map((r) => <option key={r.ref} value={r.ref}>{r.label}</option>)}
                        {upload && <option value="upload">{upload.name}</option>}
                        <option value="pick">{_t("Upload a picture…")}</option>
                        <option value="">{_t("Nothing — describe them below")}</option>
                    </select>
                    <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.webp" style={{ display: "none" }}
                           onChange={pickFile} />
                </div>
                {!reference && (
                    <div style={{ flex: 2 }}>
                        <label>{_t("Character")}</label>
                        <textarea rows={2} value={character}
                                  placeholder={_t("Who they are and what they look like")}
                                  onChange={(ev) => setCharacter(ev.target.value)} />
                    </div>
                )}
                <div style={{ flex: 2 }}>
                    <label>{_t("Outfit")}</label>
                    <textarea rows={2} value={outfit}
                              placeholder={reference ? _t("Empty keeps the outfit in the picture") : _t("What they wear")}
                              onChange={(ev) => setOutfit(ev.target.value)} />
                </div>
            </div>
            <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", alignItems: "center" }}>
                {busy && <span className="text-muted small">{_t("Four images — this takes a minute or so.")}</span>}
                <button className="btn btn-sm" disabled={busy} onClick={() => setOpen(false)}>{_t("Cancel")}</button>
                <button className="btn btn-sm btn-primary" disabled={busy || (!reference && !character.trim())}
                        title={_t("On Grok Imagine this uses the image quality and resolution from Settings.")}
                        onClick={run}>
                    <i className={busy ? "fa fa-spinner fa-spin" : "fa fa-magic"} /> {_t("Generate")}
                </button>
            </div>
        </div>
    );
}

function LookFields({ label, look, onChange, packKey, library, generate }) {
    // The type follows the look's file whenever it has one, so a row reused
    // for another look (a removed outfit, Discard) shows that look's; only
    // an empty look remembers the pick in local state.
    const [emptyType, setType] = useState("vrm");
    const type = look.vrm ? (isPngLook(look.vrm) ? "png" : isIkiLook(look.vrm) ? "iki" : "vrm") : emptyType;
    const frames = look.frames || {};
    const setFrame = (key, fn) => {
        const next = { ...frames, [key]: fn || undefined };
        Object.keys(next).forEach((k) => next[k] || delete next[k]);
        onChange({ frames: Object.keys(next).length ? next : undefined });
    };
    // Rows by role: the type (with a VRM's one file beside it), then a 2D
    // look's four images, then Generate on its own line underneath.
    return (
        <div className="rx_look">
            <div className="rx_look_fields">
                <div>
                    {label && <label>{label}</label>}
                    <select value={type}
                            title={_t("A 3D VRM model, a rigged 2D character (Iki) that turns, emotes and moves its hair, or a 2D image that blinks and talks with optional extra frames")}
                            onChange={(ev) => { setType(ev.target.value); onChange({ vrm: "", frames: undefined }); }}>
                        <option value="vrm">{_t("3D model (VRM)")}</option>
                        <option value="iki">{_t("2D rig (Iki)")}</option>
                        <option value="png">{_t("2D image (PNG)")}</option>
                    </select>
                </div>
                {type === "vrm" && (
                    <FileField library={library} label={_t("VRM")} kind="vrm" packKey={packKey}
                               value={look.vrm} accept=".vrm"
                               onUploaded={(fn) => onChange({ vrm: fn })} />
                )}
                {type === "iki" && (
                    <FileField library={library} label={_t("Iki model")} kind="iki" packKey={packKey}
                               value={look.vrm} accept=".iki"
                               onUploaded={(fn) => onChange({ vrm: fn })} />
                )}
            </div>
            {type === "png" && (
                <div className="rx_look_fields">
                    <FileField library={library} label={_t("Image (eyes open, mouth closed)")} kind="image"
                               packKey={packKey} value={look.vrm} accept=".png,.jpg,.jpeg,.webp"
                               onUploaded={(fn) => onChange({ vrm: fn })} />
                    {PNG_LOOK_FRAMES.map(([key, name]) => (
                        <FileField key={key} library={library} label={_t(name) + " " + _t("(optional)")} kind="image"
                                   packKey={packKey} value={frames[key]} accept=".png,.jpg,.jpeg,.webp"
                                   onUploaded={(fn) => setFrame(key, fn)}
                                   onClear={() => setFrame(key, null)} />
                    ))}
                </div>
            )}
            {type === "png" && generate && (
                <GenerateLook packKey={packKey} name={generate.name} defaults={generate.defaults}
                              references={generate.references}
                              onDone={(r) => onChange({ vrm: r.vrm, frames: r.frames })} />
            )}
        </div>
    );
}

function AvatarEditor({ editing, setEditing, busy, save, cancel, dirty }) {
    const { pack_key, manifest } = editing;
    const setM = (patch) => setEditing({ ...editing, manifest: { ...manifest, ...patch } });
    const rigGestures = useRigGestures(pack_key, manifest);
    const hasRig = [manifest, ...(manifest.outfits || [])].some((look) => isIkiLook(look.vrm));
    /** The user's words for when to play one; null, or the file's own, drops them. */
    const describeRigGesture = (g, text) => {
        const own = { ...manifest.rig_gesture_descriptions };
        if (text === null || text === g.description) delete own[g.id];
        else own[g.id] = text;
        setM({ rig_gesture_descriptions: Object.keys(own).length ? own : undefined });
    };

    // Shared asset library (data/assets + bundled glb/vrma) — one fetch per
    // editor open; FileFields filter it by their kind.
    const [library, setLibrary] = useState([]);
    useEffect(() => {
        rpc("/api/avatars/shared_assets", {}).then(setLibrary).catch(() => setLibrary([]));
    }, []);

    // One expanded item at a time — every other row shows as a compact
    // summary line with Edit/Remove, matching the companion editor's list
    // panels. Field edits write into the manifest draft live, but opening a
    // row snapshots the item so its Cancel can restore it (or remove a
    // just-added row) — a real per-row Save/Cancel flow. Row Save keeps the
    // edits in the draft; nothing reaches disk until "Save avatar".
    const [openItem, setOpenItem] = useState(null);   // { list, idx, orig } | null
    const isOpen = (list, idx) => openItem?.list === list && openItem.idx === idx;
    const openFor = (list, idx, item) =>
        setOpenItem({ list, idx, orig: JSON.parse(JSON.stringify(item)) });

    // Tracks a background can start: the avatar's own, plus the music
    // library's while it uses the library (call_music.tracks' names).
    const ownMusic = (manifest.music || []).map((m) => (m.name || "").trim()).filter(Boolean);
    const musicNames = [...new Set([
        ...ownMusic,
        ...(manifest.music_library !== false
            ? library.filter((f) => f.kind === "audio" && f.source !== "user").map((f) => f.name) : []),
    ])];
    // Playlists a background can start (call_music.playlists): the avatar's,
    // "All my tracks" with two or more own tracks, and the library's.
    const [libraryPlaylists, setLibraryPlaylists] = useState([]);
    useEffect(() => {
        rpc("/api/music/playlists", {}).then((r) => setLibraryPlaylists(r.playlists || [])).catch(() => {});
    }, []);
    // The sound effect library (sound_effects.library_effects): what the
    // Sound effects section's picker offers, and what "Use the whole sound
    // effect library too" adds.
    const [effectLibrary, setEffectLibrary] = useState([]);
    useEffect(() => {
        rpc("/api/sound_effects/list", { whole_library: true })
            .then((r) => setEffectLibrary(r.effects || [])).catch(() => {});
    }, []);
    const effectPicks = effectLibrary.map((e) => ({ kind: "audio", name: e.name, url: e.url, source: e.source }));
    // One preview at a time: ▶ starts an effect (cutting the one before),
    // and is ■ while that effect sounds.
    const [previewing, setPreviewing] = useState(null);   // the url sounding now
    const stopPreview = useRef(null);
    useEffect(() => () => stopPreview.current?.(), []);
    const togglePreview = async (ref, level = 0) => {
        const url = fileUrl(ref);
        stopPreview.current?.();
        stopPreview.current = null;
        if (previewing === url) return;   // it was the stop button
        try {
            const sound = await soundEffects.preview(url, level);
            stopPreview.current = sound.stop;
            setPreviewing(url);
            sound.ended.then(() => setPreviewing((now) => (now === url ? null : now)));
        } catch (e) {
            notification.add(e?.message || _t("Could not play the sound"), { type: "danger" });
        }
    };
    const previewButton = (ref, level = null, withLabel = false) => {
        // An effect taken from Your sounds plays at the level set there.
        level ??= effectLibrary.find((e) => e.url === ref)?.level || 0;
        const on = previewing === fileUrl(ref);
        return (
            <button className={withLabel ? "btn btn-sm" : "btn btn-sm btn-link p-0"}
                    style={withLabel ? { marginTop: "0.3rem" } : undefined}
                    title={on ? _t("Stop") : _t("Play")} onClick={() => togglePreview(ref, level)}>
                <i className={on ? "fa fa-stop" : "fa fa-play"} />{withLabel ? ` ${on ? _t("Stop") : _t("Play")}` : ""}
            </button>
        );
    };
    // Library effects this avatar leaves out (manifest sound_effects_off),
    // and the ones its own effects replace by name.
    const effectsOff = new Set((manifest.sound_effects_off || []).map((n) => String(n).toLowerCase()));
    const ownEffectNames = new Set((manifest.sound_effects || [])
        .map((s) => (s.name || "").trim().toLowerCase()).filter(Boolean));
    const setEffectOn = (name, on) => {
        const rest = (manifest.sound_effects_off || []).filter((n) => String(n).toLowerCase() !== name.toLowerCase());
        const off = on ? rest : [...rest, name];
        setM({ sound_effects_off: off.length ? off : undefined });   // none off = no key, as saved packs have it
    };
    const offeredEffects = effectLibrary.filter((e) => !ownEffectNames.has(e.name.toLowerCase()));
    const offeredOn = offeredEffects.filter((e) => !effectsOff.has(e.name.toLowerCase())).length;
    const playlistNames = [...new Set([
        ...(manifest.playlists || []).map((p) => (p.name || "").trim()).filter(Boolean),
        ...(ownMusic.length >= 2 ? ["All my tracks"] : []),
        ...(manifest.music_library !== false ? libraryPlaylists.map((p) => p.name) : []),
    ])];
    const togglePlaylistTrack = (i, name, on) => {
        const tracks = (manifest.playlists[i].tracks || []).filter((t) => t !== name);
        setList("playlists", i, { tracks: on ? [...tracks, name] : tracks });
    };
    const setDefaultPlaylist = (i, on) => setM({
        playlists: (manifest.playlists || []).map((p, j) => ({ ...p, default: on && j === i })),
    });

    const setList = (key, idx, patch) => {
        const arr = [...(manifest[key] || [])];
        arr[idx] = { ...arr[idx], ...patch };
        setM({ [key]: arr });
    };
    const replaceItem = (key, idx, item) => {
        const arr = [...(manifest[key] || [])];
        arr[idx] = item;
        setM({ [key]: arr });
    };
    // Prepend: new rows appear at the top of their list (matches the
    // memories view and every other list editor in the app), already
    // expanded for editing. orig=null marks "new" — its Cancel removes it.
    const addItem = (key, item) => {
        setM({ [key]: [item, ...(manifest[key] || [])] });
        setOpenItem({ list: key, idx: 0, orig: null });
    };
    // Indexes shift on removal — close whatever was open rather than
    // tracking the shift.
    const removeItem = (key, idx) => {
        setM({ [key]: (manifest[key] || []).filter((_, i) => i !== idx) });
        setOpenItem(null);
    };
    const cancelRow = () => {
        if (!openItem) return;
        if (openItem.orig == null) removeItem(openItem.list, openItem.idx);
        else { replaceItem(openItem.list, openItem.idx, openItem.orig); setOpenItem(null); }
    };

    const rowButtons = (
        <div style={{ marginTop: "0.5rem", display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
            <button className="btn btn-sm" onClick={cancelRow}
                    title={_t("Revert this entry to how it was when you opened it (a new entry is removed)")}>
                {_t("Cancel")}
            </button>
            <button className="btn btn-sm btn-primary" onClick={() => setOpenItem(null)}
                    title={_t("Keep the edits in the draft — 'Save avatar' writes them to the pack")}>
                <i className="fa fa-check" /> {_t("Save")}
            </button>
        </div>
    );

    // Portrait generation: render the pack's main VRM off-screen with the
    // renderer's face-framing preset, capture a PNG, and store it as a
    // sidecar beside the VRM (POST /set_portrait — the VRM itself is never
    // modified). The sidecar wins over the embedded thumbnail, so this both
    // fills in a missing portrait (Blender/UniVRM exports) and replaces a
    // blank or bad one. Pack-local files only — library refs are shared.
    // `generating` holds the filename being rendered (main VRM or an
    // outfit's) so each button shows its own spinner; "*" while a
    // generate-all run walks the whole pack.
    const [generating, setGenerating] = useState(null);
    // The avatar's other looks, as likeness references for generating one.
    const lookRefs = (exclude) => [
        manifest.vrm ? { label: manifest.main_outfit_name || _t("Main look"), ref: manifest.vrm } : null,
        ...(manifest.outfits || []).filter((o) => o.vrm)
            .map((o) => ({ label: o.name || _t("(unnamed)"), ref: o.vrm })),
    ].filter((r) => r && r.ref !== exclude);
    // A PNG look's portraits are its own image (server portraits.py: the
    // face one cropped to the head), so they show the moment the image is
    // uploaded or generated, before Save. The file name is the cache key:
    // a regenerated look lands under a new name.
    const lookPortraits = (ref) => {
        if (!ref || !isPngLook(ref)) return null;
        const q = `vrm=${encodeURIComponent(fileUrl(ref))}&v=${encodeURIComponent(ref)}`;
        return { face: `/api/avatars/portrait?${q}`, fullbody: `/api/avatars/fullbody?${q}` };
    };
    // A PNG look is its own portrait, so only VRMs render one.
    const isPackFile = (ref) => ref && !ref.startsWith("/") && !isPngLook(ref);
    const canGeneratePortrait = isPackFile(manifest.vrm);
    const fileUrl = (ref) => (ref.startsWith("/") ? ref : `/avatars/${pack_key}/${ref}`);

    // Tune model: the dialog for one look — { title, vrm, value, map, pose,
    // apply }. Tuning belongs to the model, so the main look and each outfit
    // carry their own `face_tuning`, `face_map` and `pose_tuning` (the arm
    // spread, idle events switched off); Apply puts them in the draft like
    // any edit.
    const [tuning, setTuning] = useState(null);
    const tuneButton = (title, vrm, value, map, pose, apply) => !isPngLook(vrm) && (
        <button className="btn btn-sm btn-light" disabled={!vrm || !pack_key}
                title={_t("How strongly the face moves on this model, which of its shapes it uses, and how far its arms hang out when standing — for a model whose expressions come out too big or too small, that has its own, or whose arms go through its body or clothes")}
                onClick={() => setTuning({ title, vrm, value, map, pose, apply })}>
            <i className="fa fa-sliders" /> {_t("Tune model")}
            {(value && Object.keys(value).length) || map || (pose && Object.keys(pose).length) ? " •" : ""}
        </button>
    );
    // Two portrait kinds per VRM, both sidecars beside it (POST
    // /set_portrait): "face" is the framed headshot the lists use,
    // "fullbody" frames the whole figure — the one that shows an outfit,
    // and the likeness text-mode include_self prefers. The renderer is a
    // singleton shared with the live views, so face framing is restored
    // in `finally` whatever happens.
    const renderPortrait = async (filename, kind) => {
        const fullBody = kind === "fullbody";
        const host = document.createElement("div");
        host.style.cssText = "position:fixed;left:-10000px;top:0;width:512px;height:512px;";
        document.body.appendChild(host);
        const showYou = avatarRenderer.hideOnscreenAvatar();
        try {
            const vrmUrl = `/avatars/${pack_key}/${filename}`;
            avatarRenderer.mount(host);
            await avatarRenderer.loadVRM(vrmUrl);
            avatarRenderer.setFullBodyMode?.(fullBody);
            if (manifest.vrma_idle) {
                const idleUrl = manifest.vrma_idle.startsWith("/")
                    ? manifest.vrma_idle
                    : `/avatars/${pack_key}/${manifest.vrma_idle}`;
                await avatarRenderer.loadVRMA(idleUrl).catch(() => {});
            }
            // Let the idle pose settle out of T-pose before the shot.
            await new Promise((r) => setTimeout(r, 600));
            const dataUrl = await avatarRenderer.captureSnapshot({ maxSize: 1024, art: false });
            if (!dataUrl) throw new Error(_t("Could not render the avatar."));
            return await rpc("/api/avatars/set_portrait", {
                pack_key, filename, kind, image_data_url: dataUrl,
            });
        } finally {
            if (fullBody) avatarRenderer.setFullBodyMode?.(false);
            showYou();
            avatarRenderer.unmount(host);
            host.remove();
        }
    };
    // Fold one set_portrait result into the editor state: main VRM → the
    // header portraits, outfit VRM → its entry in outfit_portraits.
    const applyPortraitResult = (state, filename, r) => {
        if (filename === manifest.vrm) {
            return { ...state, portrait_url: r.portrait_url, fullbody_url: r.fullbody_url };
        }
        return { ...state, outfit_portraits: {
            ...(state.outfit_portraits || {}),
            [filename]: { face: r.portrait_url, fullbody: r.fullbody_url },
        } };
    };
    const generateOne = async (filename, kind) => {
        if (generating) return;
        setGenerating(filename);
        try {
            const r = await renderPortrait(filename, kind);
            setEditing((prev) => applyPortraitResult(prev, filename, r));
        } catch (e) {
            notification.add(e?.message || _t("Portrait generation failed"), { type: "danger" });
        } finally {
            setGenerating(null);
        }
    };
    // Both kinds for the main VRM and every pack-local outfit, in one go —
    // how a pack gets fully portraited before it is exported or shipped.
    const generateAll = async () => {
        if (generating) return;
        setGenerating("*");
        const files = [manifest.vrm, ...(manifest.outfits || []).map((o) => o.vrm)].filter(isPackFile);
        try {
            for (const filename of files) {
                for (const kind of ["face", "fullbody"]) {
                    const r = await renderPortrait(filename, kind);
                    setEditing((prev) => applyPortraitResult(prev, filename, r));
                }
            }
        } catch (e) {
            notification.add(e?.message || _t("Portrait generation failed"), { type: "danger" });
        } finally {
            setGenerating(null);
        }
    };
    // Dropdown on the Generate button: which portrait to (re)render.
    const PortraitMenu = ({ filename, busy, items, title }) => (
        <details className="rx_menu">
            <summary className="btn btn-sm" title={title}>
                <i className={busy ? "fa fa-spinner fa-spin" : "fa fa-camera"} />{" "}
                {busy ? _t("Rendering…") : _t("Generate portrait")} <i className="fa fa-caret-down" />
            </summary>
            <div className="rx_menu_items">
                {items.map(([label, run]) => (
                    <button key={label} type="button" disabled={!!generating}
                            onClick={(ev) => { ev.currentTarget.closest("details")?.removeAttribute("open"); run(); }}>
                        {label}
                    </button>
                ))}
            </div>
        </details>
    );

    // Scene backgrounds carry an [x,y,z] offset; patch one axis in place.
    const setOffset = (idx, axis, val) => {
        const cur = (manifest.backgrounds[idx].offset || [0, 0, 0]).slice();
        cur[axis] = Number.isFinite(val) ? val : 0;
        setList("backgrounds", idx, { offset: cur });
    };

    /** The one-character custom gestures: the 2D ones (`rig`, a motion file
     *  each) or the rest (a VRMA each). */
    const gestureRows = (rig) => (
        (manifest.gestures || []).map((g, i) => ({ g, i }))
            .filter(({ g }) => g.type !== "combo" && isRigGesture(g) === rig)
            .map(({ g, i }) => isOpen("gestures", i) ? (
            <div key={i} className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
                <div className="rx_subrow rx_subrow--gesture">
                    <input type="text" placeholder={_t("enum (e.g. wave_hello)")} value={g.enum || ""}
                           title={_t("Gesture name the model calls — lowercase letters, digits and underscores, starting with a letter (e.g. wave_hello, test_1).")}
                           onChange={(ev) => setList("gestures", i, { enum: ev.target.value })} />
                    <FileField library={library} kind={rig ? "motion" : "vrma"} packKey={pack_key} value={g.vrma}
                               accept={rig ? MOTION_ACCEPT : ".vrma"}
                               onUploaded={(fn) => setList("gestures", i, { vrma: fn })} />
                    <input type="text" placeholder={_t("Description (when to use it)")} value={g.description || ""}
                           onChange={(ev) => setList("gestures", i, { description: ev.target.value })} />
                    <label className="rx_check" style={{ margin: 0 }}>
                        <input type="checkbox" checked={!!g.loop}
                               onChange={(ev) => setList("gestures", i, { loop: ev.target.checked })} />
                        <span>{_t("loop")}</span>
                    </label>
                    <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                            onClick={() => removeItem("gestures", i)}>
                        <i className="fa fa-trash-o" />
                    </button>
                </div>
                {rowButtons}
            </div>
        ) : (
            <div key={i} className="rx_memory_row">
                <strong>{g.enum || _t("(unnamed)")}</strong>
                <span className="rx_memory_content text-muted small">
                    {g.vrma || _t("(none)")}
                    {g.loop ? ` · ${_t("loop")}` : ""}
                    {g.description ? ` · ${g.description}` : ""}
                </span>
                <button className="btn btn-sm btn-link p-0"
                        onClick={() => openFor("gestures", i, g)}>
                    {_t("Edit")}
                </button>
                <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                        onClick={() => removeItem("gestures", i)}>
                    <i className="fa fa-trash-o" />
                </button>
            </div>
        ))
    );

    // Combo gestures carry [x,y,z] / [yaw,pitch,roll] triples; patch one slot.
    const setVec = (key, idx, field, axis, val) => {
        const cur = ((manifest[key][idx][field]) || [0, 0, 0]).slice();
        while (cur.length < 3) cur.push(0);
        cur[axis] = Number.isFinite(val) ? val : 0;
        setList(key, idx, { [field]: cur });
    };

    return (
        <>
            <section>
            <h3 className="rx_editor_head">
                <span>
                    <i className="fa fa-user-circle-o" />{" "}
                    {editing.isNew ? _t("New avatar") : _t("Edit avatar")}
                    {manifest.name ? ` — ${manifest.name}` : ""}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.6rem" }}>
                    {tuneButton(manifest.main_outfit_name || manifest.name, manifest.vrm, manifest.face_tuning,
                        manifest.face_map, manifest.pose_tuning,
                        (t, map, pose) => setM({ face_tuning: t, face_map: map, pose_tuning: pose }))}
                    {canGeneratePortrait && (
                        <PortraitMenu filename={manifest.vrm}
                                      busy={generating === manifest.vrm || generating === "*"}
                                      title={_t("Render the avatar and save the shot beside the VRM (the VRM file itself is not modified). Face portraits are used in lists; full-body ones show the outfit and are what the companion uses for pictures of themselves in text chat.")}
                                      items={[
                                          [_t("Face portrait"), () => generateOne(manifest.vrm, "face")],
                                          [_t("Full-body portrait"), () => generateOne(manifest.vrm, "fullbody")],
                                          [_t("All — face + full body, main and every outfit"), generateAll],
                                      ]} />
                    )}
                    <Portrait url={lookPortraits(manifest.vrm)?.face || editing.portrait_url} size="lg"
                              title={_t("Portrait — generated here, or the thumbnail embedded in the main VRM. Updates when the VRM changes (after Save).")} />
                    <Portrait url={lookPortraits(manifest.vrm)?.fullbody || editing.fullbody_url} size="tall"
                              title={_t("Full-body portrait — generated here; none yet if empty.")} />
                </span>
            </h3>
            <div className="rx_row">
                <div>
                    <label>{_t("Avatar name")}</label>
                    <input type="text" value={manifest.name || ""}
                           onChange={(ev) => setM({ name: ev.target.value })} />
                </div>
                <FileField library={library} label={_t("Idle animation VRMA (optional)")} kind="vrma" packKey={pack_key}
                           value={manifest.vrma_idle} accept=".vrma"
                           onUploaded={(fn) => setM({ vrma_idle: fn })}
                           onClear={() => setM({ vrma_idle: "" })} />
                {(hasRig || manifest.motion_idle) && (
                    <FileField library={library} label={_t("2D idle animation (optional)")} kind="motion" packKey={pack_key}
                               title={_t("What the avatar's rigged 2D looks stand on instead of the built-in idle: a Live2D motion file (.motion3.json), such as one VTube Studio records. It loops, and moves the head, the body and the arms the drawing has; the face, blinks and gaze stay the companion's.")}
                               value={manifest.motion_idle} accept={MOTION_ACCEPT}
                               onUploaded={(fn) => setM({ motion_idle: fn })}
                               onClear={() => setM({ motion_idle: undefined })} />
                )}
            </div>
            <div className="rx_row">
                <LookFields label={_t("Main look (required)")} look={manifest} packKey={pack_key}
                            library={library} onChange={setM}
                            generate={{
                                name: manifest.name,
                                references: lookRefs(manifest.vrm),
                                defaults: { character: manifest.physical_description, outfit: manifest.main_outfit_description },
                            }} />
            </div>
            {/* Appearance: rendered into the companion's prompt as its
                Appearance section and read by the outfit tools — so the
                persona prompt no longer needs a hand-written outfit block. */}
            <div className="rx_row">
                <div style={{ flex: 1 }}>
                    <label>{_t("Physical description")}</label>
                    <textarea rows={2} value={manifest.physical_description || ""}
                              placeholder={_t("Face, hair, eyes, build, species… — what the character looks like regardless of clothing.")}
                              onChange={(ev) => setM({ physical_description: ev.target.value })} />
                </div>
            </div>
            {/* Main outfit: name + description, same shape as each row of
                the Outfits list below (minus the VRM — that's the main VRM). */}
            <div className="rx_row">
                <div style={{ flex: 1 }}>
                    <label>{_t("Main outfit name")}</label>
                    <input type="text" value={manifest.main_outfit_name || ""}
                           placeholder={_t("e.g. Lab coat")}
                           onChange={(ev) => setM({ main_outfit_name: ev.target.value })} />
                </div>
                <div style={{ flex: 3 }}>
                    <label>{_t("Main outfit description")}</label>
                    <textarea rows={2} value={manifest.main_outfit_description || ""}
                              placeholder={_t("What the main VRM wears — fed to the LLM, the image tools read it too. Each extra outfit below carries its own.")}
                              onChange={(ev) => setM({ main_outfit_description: ev.target.value })} />
                </div>
            </div>
            <p className="text-muted small rx_pack_path">
                <i className="fa fa-folder-o" /> {_t("Pack folder:")}{" "}
                <code>data/avatars/{editing.isNew ? "…" : pack_key}/</code>
                {editing.isNew
                    ? " — " + _t("named after this avatar when you save.")
                    : " — " + _t("fixed folder id; renaming the avatar above doesn't move it.")}
                {" "}
                <i className="fa fa-book" /> {_t("Shared files: drop them into")}{" "}
                <code>data/assets/</code> — {_t("every upload field's Library picker can then reference the same file from any avatar, no duplicate uploads.")}
            </p>
            <p className="text-muted small rx_pack_path">
                <i className="fa fa-camera" /> {_t("Full-body portraits (Generate portrait ▾) are what the companion uses as their likeness for pictures of themselves in text chat. Generate one for the main look and each outfit.")}
            </p>
            </section>

            {/* Motion & gestures: idle fidgets + the built-in gesture whitelist */}
            <Section title={_t("Motion & gestures")}>
                <label className="rx_check"
                       title={_t("Emotions the companion sets fade back toward neutral after a few seconds. Turn off to hold each expression until the next one.")}>
                    <input type="checkbox" checked={manifest.emotion_decay !== false}
                           onChange={(ev) => setM({ emotion_decay: ev.target.checked })} />
                    <span>{_t("Fade emotions back to neutral")}</span>
                </label>
                <label className="rx_check"
                       title={_t("Offer the companion only the built-in gestures picked below (its play_gesture tool and the gesture panel). With nothing picked, built-in gestures are off entirely and only this avatar's custom gestures remain.")}>
                    <input type="checkbox" checked={!!manifest.restrict_base_gestures}
                           onChange={(ev) => setM({ restrict_base_gestures: ev.target.checked })} />
                    <span>{_t("Restrict built-in gestures to a whitelist")}</span>
                </label>
                {manifest.restrict_base_gestures && (
                    <GesturePicker value={manifest.base_gestures || ""} gestures={GESTURES}
                                   none={_t("Nothing picked — built-in gestures are off for this avatar.")}
                                   add={_t("Add a built-in gesture…")} all={_t("All built-in gestures added")}
                                   onChange={(v) => setM({ base_gestures: v })} />
                )}
                {rigGestures.length > 0 && (
                    <label className="rx_check"
                           title={_t("Offer the companion only the 2D gestures picked below: the motions that came with this avatar's rigged 2D looks. With nothing picked, they are off entirely.")}>
                        <input type="checkbox" checked={!!manifest.restrict_rig_gestures}
                               onChange={(ev) => setM({ restrict_rig_gestures: ev.target.checked })} />
                        <span>{_t("Restrict 2D gestures to a whitelist")}</span>
                    </label>
                )}
                {rigGestures.length > 0 && manifest.restrict_rig_gestures && (
                    <GesturePicker value={manifest.rig_gestures || ""} gestures={rigGestures}
                                   none={_t("Nothing picked — 2D gestures are off for this avatar.")}
                                   add={_t("Add a 2D gesture…")} all={_t("All 2D gestures added")}
                                   onChange={(v) => setM({ rig_gestures: v })} />
                )}
                <NeuralMotionDefaults value={manifest.neural_motion}
                                      onChange={(v) => setM({ neural_motion: v })} />
            </Section>

            {/* Outfits */}
            <Section title={_t("Outfits")}
                     onAdd={() => addItem("outfits", { name: "", vrm: "", description: "" })}>
                {(manifest.outfits || []).map((o, i) => isOpen("outfits", i) ? (
                    <div key={i} className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
                        <div className="rx_subrow rx_subrow--outfit">
                            <input type="text" placeholder={_t("Name")} value={o.name || ""}
                                   onChange={(ev) => setList("outfits", i, { name: ev.target.value })} />
                            <input type="text" placeholder={_t("Description (fed to the LLM — when to wear it)")}
                                   value={o.description || ""}
                                   onChange={(ev) => setList("outfits", i, { description: ev.target.value })} />
                            <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                    onClick={() => removeItem("outfits", i)}>
                                <i className="fa fa-trash-o" />
                            </button>
                        </div>
                        <div className="rx_row" style={{ marginTop: "0.5rem" }}>
                            <LookFields look={o} packKey={pack_key} library={library}
                                        onChange={(patch) => setList("outfits", i, patch)}
                                        generate={{
                                            name: `${manifest.name || "look"}_${o.name || "outfit"}`,
                                            references: lookRefs(o.vrm),
                                            defaults: { character: manifest.physical_description, outfit: o.description },
                                        }} />
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.5rem" }}>
                            <Portrait url={(lookPortraits(o.vrm) || editing.outfit_portraits?.[o.vrm])?.face} size="lg"
                                      title={_t("Face portrait")} />
                            <Portrait url={(lookPortraits(o.vrm) || editing.outfit_portraits?.[o.vrm])?.fullbody} size="tall"
                                      title={_t("Full-body portrait — what the companion looks like in this outfit for pictures of themselves in text chat")} />
                            {isPackFile(o.vrm) && (
                                <PortraitMenu filename={o.vrm}
                                              busy={generating === o.vrm || generating === "*"}
                                              title={_t("Render this outfit and save the shot beside its VRM (the VRM file itself is not modified).")}
                                              items={[
                                                  [_t("Face portrait"), () => generateOne(o.vrm, "face")],
                                                  [_t("Full-body portrait"), () => generateOne(o.vrm, "fullbody")],
                                              ]} />
                            )}
                            {tuneButton(o.name, o.vrm, o.face_tuning, o.face_map, o.pose_tuning,
                                (t, map, pose) => setList("outfits", i, { face_tuning: t, face_map: map, pose_tuning: pose }))}
                        </div>
                        {rowButtons}
                    </div>
                ) : (
                    <div key={i} className="rx_memory_row rx_memory_row--portrait">
                        <Portrait url={(lookPortraits(o.vrm) || editing.outfit_portraits?.[o.vrm])?.face} size="sm" />
                        <strong>{o.name || _t("(unnamed)")}</strong>
                        <span className="rx_memory_content text-muted small">
                            {o.vrm || _t("(none)")}{o.description ? ` · ${o.description}` : ""}
                        </span>
                        <button className="btn btn-sm btn-link p-0"
                                onClick={() => openFor("outfits", i, o)}>
                            {_t("Edit")}
                        </button>
                        <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                onClick={() => removeItem("outfits", i)}>
                            <i className="fa fa-trash-o" />
                        </button>
                    </div>
                ))}
            </Section>

            {/* 2D gestures: when to play each the rigs bring, over what their
                files say, and the user's own (motion files) */}
            {(hasRig || (manifest.gestures || []).some(isRigGesture)) && (
                <Section title={_t("2D gestures")}
                         onAdd={() => addItem("gestures", { enum: "", type: "rig", vrma: "", description: "", loop: false })}>
                    <p className="text-muted small">{_t("These only play while a rigged 2D look is worn. The descriptions tell the companion when to use them. Add your own from Live2D motion files (.motion3.json), which VTube Studio can record; one named like a gesture the look came with replaces it.")}</p>
                    {rigGestures.filter((g) => !(manifest.gestures || []).some((o) => o.enum === g.id)).map((g) => (
                        <div key={g.id} className="rx_subrow rx_subrow--rig">
                            <strong>{g.label}</strong>
                            <input type="text" aria-label={g.label} placeholder={g.description || _t("Description (when to use it)")}
                                   value={manifest.rig_gesture_descriptions?.[g.id] ?? g.description}
                                   onChange={(ev) => describeRigGesture(g, ev.target.value)}
                                   onBlur={(ev) => { if (!ev.target.value.trim()) describeRigGesture(g, null); }} />
                            {g.id in (manifest.rig_gesture_descriptions || {}) && (
                                <button className="btn btn-sm btn-link p-0" title={_t("Back to the file's own description")}
                                        onClick={() => describeRigGesture(g, null)}>
                                    <i className="fa fa-undo" />
                                </button>
                            )}
                        </div>
                    ))}
                    {gestureRows(true)}
                </Section>
            )}

            {/* Gestures (solo) */}
            <Section title={_t("Custom gestures")}
                     onAdd={() => addItem("gestures", { enum: "", vrma: "", description: "", loop: false })}>
                {gestureRows(false)}
            </Section>

            {/* Combo (two-character) gestures */}
            <Section title={_t("Combo gestures (two characters)")}
                     onAdd={() => addItem("gestures", {
                         enum: "", type: "combo", vrma: "", description: "", loop: false,
                         partner_avatar: "", partner_vrm: "", partner_vrma: "",
                         base_offset: [0, 0, 0], base_rotation: [0, 0, 0],
                         partner_offset: [0.6, 0, 0], partner_rotation: [0, 0, 0],
                         partner_scale: 1.0,
                     })}>
                <p className="text-muted small" style={{ margin: "0 0 0.25rem" }}>
                    {_t("Combo gestures animate two characters at once: this avatar plays the Base VRMA while a second VRM — an existing avatar or a dedicated upload — plays the Partner VRMA in sync (dancing together, hugging, …). The partner unloads when the gesture ends or is replaced.")}
                </p>
                {(manifest.gestures || []).map((g, i) => ({ g, i }))
                    .filter(({ g }) => g.type === "combo")
                    .map(({ g, i }) => !isOpen("gestures", i) ? (
                    <div key={i} className="rx_memory_row">
                        <strong>{g.enum || _t("(unnamed)")}</strong>
                        <span className="rx_memory_content text-muted small">
                            {_t("partner:")} {(g.partner_avatar || "").trim() || g.partner_vrm || _t("(none)")}
                            {g.loop ? ` · ${_t("loop")}` : ""}
                            {g.description ? ` · ${g.description}` : ""}
                        </span>
                        <button className="btn btn-sm btn-link p-0"
                                onClick={() => openFor("gestures", i, g)}>
                            {_t("Edit")}
                        </button>
                        <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                onClick={() => removeItem("gestures", i)}>
                            <i className="fa fa-trash-o" />
                        </button>
                    </div>
                ) : (
                    <div key={i} className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
                    <div className="rx_subrow rx_subrow--combo">
                        <div className="rx_combo_line">
                            <input type="text" className="rx_field_enum"
                                   placeholder={_t("enum (e.g. dance_together)")} value={g.enum || ""}
                                   title={_t("Gesture name the model calls — lowercase letters, digits and underscores, starting with a letter (e.g. dance_together).")}
                                   onChange={(ev) => setList("gestures", i, { enum: ev.target.value })} />
                            <FileField library={library} label={_t("Base VRMA")} kind="vrma" packKey={pack_key} value={g.vrma} accept=".vrma"
                                       onUploaded={(fn) => setList("gestures", i, { vrma: fn })} />
                            <input type="text" placeholder={_t("Description (when to use it)")} value={g.description || ""}
                                   onChange={(ev) => setList("gestures", i, { description: ev.target.value })} />
                            <label className="rx_check" style={{ margin: 0 }}
                                   title={_t("Looping combos: both clips should have the same duration or they drift out of phase with each repeat.")}>
                                <input type="checkbox" checked={!!g.loop}
                                       onChange={(ev) => setList("gestures", i, { loop: ev.target.checked })} />
                                <span>{_t("loop")}</span>
                            </label>
                            <button className="btn btn-sm btn-link p-0" onClick={() => removeItem("gestures", i)}>
                                <i className="fa fa-trash-o" />
                            </button>
                        </div>
                        <div className="rx_combo_line">
                            <input type="text" className="rx_field_enum" value={g.partner_avatar || ""}
                                   placeholder={_t("Partner avatar name (optional — else upload a VRM)")}
                                   title={_t("Existing avatar to load as the second character (name or pack folder). Leave empty to upload a dedicated Partner VRM instead.")}
                                   onChange={(ev) => setList("gestures", i, { partner_avatar: ev.target.value })} />
                            {!(g.partner_avatar || "").trim() && (
                                <FileField library={library} label={_t("Partner VRM")} kind="vrm" packKey={pack_key} value={g.partner_vrm} accept=".vrm"
                                           onUploaded={(fn) => setList("gestures", i, { partner_vrm: fn })} />
                            )}
                            <FileField library={library} label={_t("Partner VRMA")} kind="vrma" packKey={pack_key} value={g.partner_vrma} accept=".vrma"
                                       onUploaded={(fn) => setList("gestures", i, { partner_vrma: fn })} />
                        </div>
                        <div className="rx_combo_line">
                        <span className="rx_scene_xform"
                              title={_t("Base avatar placement during the combo. Offsets in metres; rotations in degrees applied yaw → pitch → roll (yaw 0 = facing the camera; pitch 90 = lying on the back — pair with a positive Y offset since models pivot at their feet).")}>
                            base
                            {["x", "y", "z"].map((ax, k) => (
                                <label key={ax}>{ax}<NumField step="0.1"
                                    value={(g.base_offset || [0, 0, 0])[k]}
                                    onCommit={(n) => setVec("gestures", i, "base_offset", k, n)} /></label>
                            ))}
                            {["yaw", "pitch", "roll"].map((ax, k) => (
                                <label key={ax}>{ax}<NumField step="5"
                                    value={(g.base_rotation || [0, 0, 0])[k]}
                                    onCommit={(n) => setVec("gestures", i, "base_rotation", k, n)} /></label>
                            ))}
                        </span>
                        <span className="rx_scene_xform"
                              title={_t("Partner placement during the combo — same conventions as the base avatar, plus a uniform scale.")}>
                            partner
                            {["x", "y", "z"].map((ax, k) => (
                                <label key={ax}>{ax}<NumField step="0.1"
                                    value={(g.partner_offset || [0.6, 0, 0])[k]}
                                    onCommit={(n) => setVec("gestures", i, "partner_offset", k, n)} /></label>
                            ))}
                            {["yaw", "pitch", "roll"].map((ax, k) => (
                                <label key={ax}>{ax}<NumField step="5"
                                    value={(g.partner_rotation || [0, 0, 0])[k]}
                                    onCommit={(n) => setVec("gestures", i, "partner_rotation", k, n)} /></label>
                            ))}
                            <label>scale<NumField step="0.05"
                                value={g.partner_scale ?? 1}
                                onCommit={(n) => setList("gestures", i, { partner_scale: n })} /></label>
                        </span>
                        </div>
                    </div>
                    {rowButtons}
                    </div>
                ))}
            </Section>

            {/* Backgrounds */}
            <Section title={_t("Backgrounds")}
                     onAdd={() => addItem("backgrounds", { name: "", type: "static", preset: "vignette_charcoal", is_default: false })}>
                {(manifest.backgrounds || []).map((b, i) => !isOpen("backgrounds", i) ? (
                    <div key={i} className="rx_memory_row">
                        <strong>{b.name || _t("(unnamed)")}</strong>
                        <span className="rx_memory_content text-muted small">
                            {b.type === "scene" ? `${_t("3D scene (GLB)")} · ${b.glb || _t("(none)")}`
                                : b.type === "image" ? `${_t("Image")} · ${b.image || _t("(none)")}`
                                : `${_t("Preset")} · ${b.preset || _t("(none)")}`}
                            {b.is_default ? ` · ${_t("default")}` : ""}
                        </span>
                        <button className="btn btn-sm btn-link p-0"
                                onClick={() => openFor("backgrounds", i, b)}>
                            {_t("Edit")}
                        </button>
                        <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                onClick={() => removeItem("backgrounds", i)}>
                            <i className="fa fa-trash-o" />
                        </button>
                    </div>
                ) : (
                    <div key={i} className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
                    <div className="rx_subrow rx_subrow--bg">
                        <input type="text" placeholder={_t("Name")} value={b.name || ""}
                               onChange={(ev) => setList("backgrounds", i, { name: ev.target.value })} />
                        <select value={b.type || "static"}
                                onChange={(ev) => setList("backgrounds", i, { type: ev.target.value })}>
                            <option value="static">{_t("Preset")}</option>
                            <option value="image">{_t("Image")}</option>
                            <option value="video">{_t("Video (muted loop)")}</option>
                            <option value="scene">{_t("3D scene (GLB)")}</option>
                        </select>
                        <div className="rx_bg_controls">
                            {b.type === "static" && (
                                <select value={b.preset || ""}
                                        onChange={(ev) => setList("backgrounds", i, { preset: ev.target.value })}>
                                    {PRESETS.map((p) => <option key={p} value={p}>{_t(PRESET_LABELS[p] || p)}</option>)}
                                </select>
                            )}
                            {b.type === "image" && (
                                <FileField library={library} kind="image" packKey={pack_key} value={b.image} accept=".png,.jpg,.jpeg,.webp"
                                           onUploaded={(fn) => setList("backgrounds", i, { image: fn })} />
                            )}
                            {b.type === "video" && (
                                <FileField library={library} kind="video" packKey={pack_key} value={b.video} accept=".mp4,.webm"
                                           onUploaded={(fn) => setList("backgrounds", i, { video: fn })} />
                            )}
                            {b.type === "scene" && (
                                <FileField library={library} kind="scene" packKey={pack_key} value={b.glb} accept=".glb,.gltf"
                                           onUploaded={(fn) => setList("backgrounds", i, { glb: fn })} />
                            )}
                        </div>
                        <label className="rx_check" style={{ margin: 0 }}>
                            <input type="checkbox" checked={!!b.is_default}
                                   onChange={(ev) => setList("backgrounds", i, { is_default: ev.target.checked })} />
                            <span>{_t("default")}</span>
                        </label>
                        <button className="btn btn-sm btn-link p-0" onClick={() => removeItem("backgrounds", i)}>
                            <i className="fa fa-trash-o" />
                        </button>
                        {/* Lighting preset the view switches to when this background is
                            picked (the user can still change it afterwards); blank
                            keeps whatever is selected. */}
                        <span className="rx_scene_xform" title={_t("Lighting preset selected whenever this background is switched to. Leave blank to keep the current selection.")}>
                            <strong className="rx_scene_xform_label">{_t("Default lighting")}</strong>
                            <select value={b.lighting || ""}
                                    onChange={(ev) => setList("backgrounds", i, { lighting: ev.target.value || "" })}>
                                <option value="">{_t("None (keep current)")}</option>
                                {LIGHTING_PRESET_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </span>
                        {/* Same for the Effects preset and the Ambience layer. "Off"
                            is a real pick here (a hologram-black backdrop wants no
                            rain), blank keeps the current selection. */}
                        <span className="rx_scene_xform" title={_t("Effects preset selected whenever this background is switched to. Leave blank to keep the current selection.")}>
                            <strong className="rx_scene_xform_label">{_t("Default effects")}</strong>
                            <select value={b.effects || ""}
                                    onChange={(ev) => setList("backgrounds", i, { effects: ev.target.value || "" })}>
                                <option value="">{_t("None (keep current)")}</option>
                                {EFFECTS_PRESET_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </span>
                        <span className="rx_scene_xform" title={_t("Ambience layer selected whenever this background is switched to. Leave blank to keep the current selection.")}>
                            <strong className="rx_scene_xform_label">{_t("Default ambience")}</strong>
                            <select value={b.ambience || ""}
                                    onChange={(ev) => setList("backgrounds", i, { ambience: ev.target.value || "" })}>
                                <option value="">{_t("None (keep current)")}</option>
                                {AMBIENCE_OPTIONS.map(([id, label]) => (
                                    <option key={id} value={id}>{_t(label)}</option>
                                ))}
                            </select>
                        </span>
                        <span className="rx_scene_xform" title={_t("Background music started whenever this background is switched to in a call (or the call opens on it). Leave blank to keep whatever is playing.")}>
                            <strong className="rx_scene_xform_label">{_t("Music")}</strong>
                            <select value={b.music || ""}
                                    onChange={(ev) => setList("backgrounds", i, { music: ev.target.value || "" })}>
                                <option value="">{_t("None (keep current)")}</option>
                                {playlistNames.length > 0 && (
                                    <optgroup label={_t("Playlists")}>
                                        {playlistNames.map((n) => <option key={n} value={`playlist:${n}`}>{n}</option>)}
                                    </optgroup>
                                )}
                                <optgroup label={_t("Tracks")}>
                                    {musicNames.map((n) => <option key={n} value={n}>{n}</option>)}
                                </optgroup>
                                {b.music && !musicNames.includes(b.music)
                                    && !playlistNames.some((n) => `playlist:${n}` === b.music)
                                    && <option value={b.music}>{b.music}</option>}
                            </select>
                        </span>
                        {/* Direct grid child pinned to the controls column — gets its
                            own grid line under the file controls (see rx_subrow--bg). */}
                        {/* Two DIFFERENT things get positioned here, easy to
                            conflate since both are scale/offset/rotation-shaped
                            numbers: the ROOM (the GLB model itself — aligning an
                            arbitrarily-exported scene so its floor/scale/facing
                            are sane) vs the CHARACTER (where the companion spawns
                            inside that room). Labelled inline, not just in the
                            tooltip, so the two rows read as clearly separate. */}
                        {b.type === "scene" && (
                            <span className="rx_scene_xform" title={_t("Placement of the GLB scene ITSELF, in metres (avatar ≈ 1.5 m tall) — aligning an arbitrarily-exported room so its floor/scale/facing line up. Scale, X/Y/Z offset, and Y-axis rotation in degrees.")}>
                                <strong className="rx_scene_xform_label">{_t("Room")}</strong>
                                <label>scale<NumField step="0.1" value={b.scale ?? 1}
                                       onCommit={(n) => setList("backgrounds", i, { scale: n })} /></label>
                                <label>x<NumField step="0.1" value={(b.offset || [0, 0, 0])[0]}
                                       onCommit={(n) => setOffset(i, 0, n)} /></label>
                                <label>y<NumField step="0.1" value={(b.offset || [0, 0, 0])[1]}
                                       onCommit={(n) => setOffset(i, 1, n)} /></label>
                                <label>z<NumField step="0.1" value={(b.offset || [0, 0, 0])[2]}
                                       onCommit={(n) => setOffset(i, 2, n)} /></label>
                                <label>y°<NumField step="1" value={b.rotation_y ?? 0}
                                       onCommit={(n) => setList("backgrounds", i, { rotation_y: n })} /></label>
                            </span>
                        )}
                        {/* Where the COMPANION spawns in this scene, not the room
                            itself — the fallback before anyone hand-places it in
                            walk mode. Read these off walk mode's live position
                            readout (or click "Set as default" there), then enter
                            them here as the shipped default. */}
                        {b.type === "scene" && (
                            <span className="rx_scene_xform" title={_t("Where the COMPANION spawns in this scene by default (in metres/degrees), before anyone has hand-placed it in walk mode. Tip: use walk mode's live position readout to find good numbers (or its \"Set as default\" button), then enter them here.")}>
                                <strong className="rx_scene_xform_label">{_t("Character spawn")}</strong>
                                <label>x<NumField step="0.1" value={b.default_x ?? 0}
                                       onCommit={(n) => setList("backgrounds", i, { default_x: n })} /></label>
                                <label>z<NumField step="0.1" value={b.default_z ?? 0}
                                       onCommit={(n) => setList("backgrounds", i, { default_z: n })} /></label>
                                <label>facing°<NumField step="1" value={b.default_yaw ?? 0}
                                       onCommit={(n) => setList("backgrounds", i, { default_yaw: n })} /></label>
                            </span>
                        )}
                    </div>
                    {rowButtons}
                    </div>
                ))}
            </Section>

            {/* Background music in calls (server/call_music.py) */}
            <Section title={_t("Music")}
                     onAdd={() => addItem("music", { name: "", file: "", description: "", credit: "" })}>
                <label className="rx_check" style={{ margin: "0.3rem 0" }}
                       title={_t("On: in calls this avatar can play every track in the music library (History → Recordings → Your sounds, music kind, plus the built-in music) as well as its own tracks below. Off: the companion picks only from its own; you can still play anything from the ♪ panel.")}>
                    <input type="checkbox" checked={manifest.music_library !== false}
                           onChange={(ev) => setM({ music_library: ev.target.checked })} />
                    <span>{_t("Use the whole music library too")}</span>
                </label>
                {(manifest.music || []).map((m, i) => !isOpen("music", i) ? (
                    <div key={i} className="rx_memory_row">
                        <strong>{m.name || _t("(unnamed)")}</strong>
                        <span className="rx_memory_content text-muted small">
                            {m.file || _t("(none)")}{m.description ? ` · ${m.description}` : ""}
                        </span>
                        <button className="btn btn-sm btn-link p-0" onClick={() => openFor("music", i, m)}>
                            {_t("Edit")}
                        </button>
                        <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                onClick={() => removeItem("music", i)}>
                            <i className="fa fa-trash-o" />
                        </button>
                    </div>
                ) : (
                    <div key={i} className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
                        <label>{_t("Name")}</label>
                        <input type="text" value={m.name || ""} placeholder={_t("e.g. Tavern jig")}
                               onChange={(ev) => setList("music", i, { name: ev.target.value })} />
                        <FileField label={_t("Audio file")} kind="audio" packKey={pack_key} value={m.file}
                                   library={library} accept="audio/*,.mp3,.ogg,.opus,.m4a,.aac,.flac,.wav"
                                   onUploaded={(fn) => {
                                       const lib = library.find((f) => f.url === fn);
                                       setList("music", i, { file: fn, name: m.name || (lib ? lib.name : fn.replace(/\.[^.]+$/, "")) });
                                   }} />
                        <label title={_t("Companions read this to pick the right track for the moment.")}>{_t("Description")}</label>
                        <input type="text" value={m.description || ""}
                               placeholder={_t("e.g. 'cheerful fiddle jig, upbeat; for lively evenings'")}
                               onChange={(ev) => setList("music", i, { description: ev.target.value })} />
                        <label title={_t("For your own records: who made it, where it came from, its licence.")}>{_t("Credit / licence")}</label>
                        <input type="text" value={m.credit || ""}
                               onChange={(ev) => setList("music", i, { credit: ev.target.value })} />
                        {rowButtons}
                    </div>
                ))}
            </Section>

            <Section title={_t("Playlists")}
                     onAdd={() => addItem("playlists", { name: "", tracks: [], default: false })}>
                <p className="text-muted small" style={{ margin: "0.3rem 0" }}>
                    {_t("Tracks played in turn, with a crossfade between them. The default playlist is what calls open with when \"Start music when a call starts\" is on (♪ panel); without one, the avatar's own tracks play in turn.")}
                </p>
                {(manifest.playlists || []).map((p, i) => !isOpen("playlists", i) ? (
                    <div key={i} className="rx_memory_row">
                        <strong>{p.name || _t("(unnamed)")}</strong>
                        <span className="rx_memory_content text-muted small">
                            {(p.tracks || []).join(", ") || _t("(no tracks)")}{p.default ? ` · ${_t("default")}` : ""}
                        </span>
                        <button className="btn btn-sm btn-link p-0" onClick={() => openFor("playlists", i, p)}>
                            {_t("Edit")}
                        </button>
                        <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                onClick={() => removeItem("playlists", i)}>
                            <i className="fa fa-trash-o" />
                        </button>
                    </div>
                ) : (
                    <div key={i} className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
                        <label>{_t("Name")}</label>
                        <input type="text" value={p.name || ""} placeholder={_t("e.g. Quiet evening")}
                               onChange={(ev) => setList("playlists", i, { name: ev.target.value })} />
                        <label className="rx_check" style={{ marginTop: "0.4rem" }}>
                            <input type="checkbox" checked={!!p.default}
                                   onChange={(ev) => setDefaultPlaylist(i, ev.target.checked)} />
                            <span>{_t("Default playlist")}</span>
                        </label>
                        <label>{_t("Tracks (played in the order you tick them)")}</label>
                        {musicNames.length === 0 && <p className="text-muted small">{_t("Add music above first.")}</p>}
                        {musicNames.map((n) => {
                            const at = (p.tracks || []).indexOf(n);
                            return (
                                <label key={n} className="rx_check" style={{ margin: "0.1rem 0" }}>
                                    <input type="checkbox" checked={at >= 0}
                                           onChange={(ev) => togglePlaylistTrack(i, n, ev.target.checked)} />
                                    <span>{at >= 0 ? `${at + 1}. ` : ""}{n}</span>
                                </label>
                            );
                        })}
                        {rowButtons}
                    </div>
                ))}
            </Section>

            {/* Sound effects in calls (server/sound_effects.py) */}
            <Section title={_t("Sound effects")}
                     onAdd={() => addItem("sound_effects", { name: "", file: "", description: "", credit: "" })}>
                <p className="text-muted small" style={{ margin: "0.3rem 0" }}>
                    {_t("The companion's soundboard in calls, when Sound effects is switched on for them (Companions → Tools). Add effects of this avatar's own here, or give a library effect a description that suits this character: an effect here replaces the library's effect of the same name.")}
                </p>
                <label className="rx_check" style={{ margin: "0.3rem 0" }}
                       title={_t("On: in calls this avatar can play the sound effect library (the built-in effects, plus the ones you add in History → Recordings → Your sounds with the Call sound effect kind) as well as its own effects below; untick single effects in the list underneath. Off: the companion picks only from its own.")}>
                    <input type="checkbox" checked={manifest.sound_effects_library !== false}
                           onChange={(ev) => setM({ sound_effects_library: ev.target.checked })} />
                    <span>{_t("Use the whole sound effect library too")}</span>
                </label>
                {(manifest.sound_effects || []).map((s, i) => !isOpen("sound_effects", i) ? (
                    <div key={i} className="rx_memory_row">
                        <strong>{s.name || _t("(unnamed)")}</strong>
                        <span className="rx_memory_content text-muted small">
                            {s.description || s.file || _t("(none)")}
                        </span>
                        {s.file && previewButton(s.file)}
                        <button className="btn btn-sm btn-link p-0" onClick={() => openFor("sound_effects", i, s)}>
                            {_t("Edit")}
                        </button>
                        <button className="btn btn-sm btn-link p-0" title={_t("Remove")}
                                onClick={() => removeItem("sound_effects", i)}>
                            <i className="fa fa-trash-o" />
                        </button>
                    </div>
                ) : (
                    <div key={i} className="rx_agent_editor" style={{ marginTop: "0.5rem" }}>
                        <label title={_t("What the companion calls it in the tool.")}>{_t("Name")}</label>
                        <input type="text" value={s.name || ""} placeholder={_t("e.g. ship-bell")}
                               onChange={(ev) => setList("sound_effects", i, { name: ev.target.value })} />
                        <FileField label={_t("Audio file")} kind="audio" packKey={pack_key} value={s.file}
                                   library={effectPicks} accept="audio/*,.mp3,.ogg,.opus,.m4a,.aac,.flac,.wav"
                                   onUploaded={(fn) => {
                                       const lib = effectLibrary.find((e) => e.url === fn);
                                       setList("sound_effects", i, {
                                           file: fn,
                                           name: s.name || (lib ? lib.name : fn.replace(/\.[^.]+$/, "")),
                                           description: s.description || lib?.description || "",
                                           credit: s.credit || lib?.credit || "",
                                       });
                                   }} />
                        {s.file && previewButton(s.file, null, true)}
                        <label title={_t("Companions read this to pick the right sound for the moment: say what it sounds like, then when to use it.")}>{_t("Description")}</label>
                        <input type="text" value={s.description || ""}
                               placeholder={_t("e.g. 'a ship's bell rung twice; when a decision is final or a round ends'")}
                               onChange={(ev) => setList("sound_effects", i, { description: ev.target.value })} />
                        <label title={_t("For your own records: who made it, where it came from, its licence.")}>{_t("Credit / licence")}</label>
                        <input type="text" value={s.credit || ""}
                               onChange={(ev) => setList("sound_effects", i, { credit: ev.target.value })} />
                        {rowButtons}
                    </div>
                ))}
                {manifest.sound_effects_library !== false && effectLibrary.length > 0 && (
                    <details style={{ marginTop: "0.4rem" }}>
                        <summary className="text-muted small" style={{ cursor: "pointer" }}
                                 title={_t("Untick a library effect to keep it from this avatar. New effects added to the library start ticked.")}>
                            {_t("Library effects: %s of %s on (open to choose)", offeredOn, offeredEffects.length)}
                        </summary>
                        {effectLibrary.map((e) => {
                            const replaced = ownEffectNames.has(e.name.toLowerCase());
                            return (
                                <div key={e.url} className="rx_memory_row" style={replaced ? { opacity: 0.55 } : undefined}>
                                    <input type="checkbox" disabled={replaced}
                                           title={replaced ? _t("Replaced by this avatar's own effect of the same name")
                                               : _t("Offered to this avatar's companion")}
                                           checked={!replaced && !effectsOff.has(e.name.toLowerCase())}
                                           onChange={(ev) => setEffectOn(e.name, ev.target.checked)} />
                                    <strong>{e.name}</strong>
                                    <span className="rx_memory_content text-muted small">
                                        {replaced ? _t("Replaced by this avatar's own effect of the same name") : e.description}
                                    </span>
                                    {previewButton(e.url, e.level)}
                                </div>
                            );
                        })}
                    </details>
                )}
            </Section>

            <EditorBar
                dirty={dirty}
                saving={busy}
                onSave={save}
                onCancel={cancel}
                saveLabel={_t("Save avatar")}
                saveDisabled={!editing.manifest.name?.trim() || !editing.manifest.vrm}
                pinned />
            {tuning && (
                <FaceTuningDialog title={tuning.title} vrmUrl={fileUrl(tuning.vrm)}
                                  idleUrl={manifest.vrma_idle ? fileUrl(manifest.vrma_idle) : null}
                                  rigIdleUrl={manifest.motion_idle ? fileUrl(manifest.motion_idle) : null}
                                  value={tuning.value} mapValue={tuning.map} poseValue={tuning.pose}
                                  onApply={(t, map, pose) => { tuning.apply(t, map, pose); setTuning(null); }}
                                  onClose={() => setTuning(null)} />
            )}
        </>
    );
}

/** The motions the avatar's rigged 2D looks bring (server/iki_looks.py), read
 *  off their files: [{ id, label, description }], empty without one. */
function useRigGestures(packKey, manifest) {
    const [gestures, setGestures] = useState([]);
    const rigs = [manifest.vrm, ...(manifest.outfits || []).map((o) => o.vrm)]
        .filter((v) => /\.iki$/i.test(v || "")).join("\n");
    useEffect(() => {
        let current = true;
        if (!rigs) { setGestures([]); return undefined; }
        rpc("/api/avatars/rig_gestures", { pack_key: packKey, vrms: rigs.split("\n") })
            .then((r) => { if (current) setGestures(r.gestures || []); }).catch(() => {});
        return () => { current = false; };
    }, [packKey, rigs]);
    return gestures;
}

/** Whitelist of gesture ids out of `gestures`, stored as a comma-separated
 *  string in the manifest (`base_gestures`, `rig_gestures`). Tag-style: a
 *  dropdown of those not yet listed adds one, each chip's × removes it. */
function GesturePicker({ value, gestures, none, add, all, onChange }) {
    // A hand-written manifest may give this as a JSON array — avatar_packs
    // ._id_list accepts either, so the editor has to as well or it throws on
    // the first render and blanks the whole avatar form.
    const raw = Array.isArray(value) ? value.join(",") : (value || "");
    const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
    const remaining = gestures.filter((g) => !ids.includes(g.id));
    const commit = (next) => onChange(next.join(","));
    return (
        <div className="rx_whitelist">
            <div className="rx_chips">
                {ids.length === 0 && (
                    <span className="text-muted small">{none}</span>
                )}
                {ids.map((id) => {
                    const g = gestures.find((x) => x.id === id);
                    return (
                        <span key={id} className="rx_chip">
                            {g ? _t(g.label) : id}
                            <button type="button" className="rx_chip_x" aria-label={_t("Remove")}
                                    title={_t("Remove")}
                                    onClick={() => commit(ids.filter((x) => x !== id))}>×</button>
                        </span>
                    );
                })}
            </div>
            <select className="rx_whitelist_add" value="" disabled={!remaining.length}
                    onChange={(ev) => { if (ev.target.value) commit([...ids, ev.target.value]); }}>
                <option value="">{remaining.length ? add : all}</option>
                {remaining.map((g) => (
                    <option key={g.id} value={g.id}>{_t(g.label)} ({g.id}){g.loop ? " · " + _t("loops") : ""}</option>
                ))}
            </select>
        </div>
    );
}

/** The pack's `neural_motion` defaults: the model and style (by name) taken
 *  when switching to a companion with this avatar. A default this install
 *  doesn't have stays as it is (listed as not installed), so a pack keeps
 *  working where the model is. */
function NeuralMotionDefaults({ value, onChange }) {
    const [models, setModels] = useState([]);
    useEffect(() => {
        rpc("/api/neural_motion/settings", {}).then((r) => setModels(r.models || [])).catch(() => {});
    }, []);
    const picked = value || {};
    const model = models.find((m) => m.id === picked.model);
    const set = (patch) => {
        const next = { ...picked, ...patch };
        onChange(next.model ? next : undefined);
    };
    return (
        <div className="rx_row" style={{ marginTop: "0.5rem" }}>
            <div title={_t("Taken when switching to a companion with this avatar; the voice view's Neural body motion controls can change it after.")}>
                <label>{_t("Neural body motion")}</label>
                <select value={picked.model || ""} onChange={(ev) => set({ model: ev.target.value, style: "" })}>
                    <option value="">{_t("No default")}</option>
                    {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                    {picked.model && !model && <option value={picked.model}>{picked.model} ({_t("not installed")})</option>}
                </select>
            </div>
            {picked.model && (
                <div>
                    <label>{_t("Style")}</label>
                    <select value={picked.style || ""} onChange={(ev) => set({ style: ev.target.value })}>
                        <option value="">{_t("Model's default")}</option>
                        {(model?.styles || []).map((s) => (
                            <option key={s.id} value={s.name || s.label}>{s.label}</option>
                        ))}
                        {picked.style && !(model?.styles || []).some((s) => (s.name || s.label) === picked.style)
                            && <option value={picked.style}>{picked.style} ({_t("not installed")})</option>}
                    </select>
                </div>
            )}
        </div>
    );
}

function Section({ title, onAdd, children }) {
    // NOT a <label> — a label wrapping the button makes a click anywhere in
    // the header row (including blank space) activate Add. Sections without
    // a list (settings groups) pass no onAdd and get no button.
    return (
        <section>
            <div className="rx_section_head" style={{ margin: 0 }}>
                <h3 style={{ margin: 0 }}>{title}</h3>
                {onAdd && (
                    <button className="btn btn-sm" onClick={onAdd}><i className="fa fa-plus" /> {_t("Add")}</button>
                )}
            </div>
            {children}
        </section>
    );
}
