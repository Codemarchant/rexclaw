import React, { useEffect, useRef, useState } from "react";
import { rpc } from "../lib/rpc";
import { _t } from "../lib/i18n";
import { notification } from "../lib/notification";
import { SIZE_RANGE, useOnscreenPrefs } from "../lib/onscreen_prefs";
import { faceTracking, useFaceTracking } from "../services/face_tracking";
import { neutralOf } from "../services/face_solver";

const MEASURE_MS = 700;

/** How the tracking is doing: [icon class, words]. */
function statusOf({ state, detail }) {
    switch (state) {
        case "tracking": return ["fa fa-check-circle text-success", _t("Following your face")];
        case "no_face": return ["fa fa-user-o", _t("Connected, but it can't see your face")];
        case "no_address": return ["fa fa-info-circle", _t("Type the address VTube Studio shows on the iPad")];
        case "bad_address": return ["fa fa-exclamation-triangle text-warning", _t("That isn't an address. It looks like 192.168.1.20")];
        case "waiting": return ["fa fa-spinner fa-spin", _t("No answer from the iPad yet. VTube Studio has to be open there, with \"3rd Party PC Clients\" on, on the same network")];
        case "error": return ["fa fa-exclamation-triangle text-warning", detail];
        default: return ["fa fa-spinner fa-spin", _t("Connecting…")];
    }
}

/** You on screen with your companion (services/onscreen_avatar.js): the
 *  switch, where it sits and what moves it. In the Voice view's settings and
 *  both settings windows; everything but the address is a pref they share
 *  (lib/onscreen_prefs.js). */
export default function OnscreenAvatarSection() {
    const [prefs, update] = useOnscreenPrefs();
    const tracking = useFaceTracking();
    const [host, setHost] = useState("");
    const savedHost = useRef("");
    const [hasAvatar, setHasAvatar] = useState(true);
    const [measuring, setMeasuring] = useState(false);

    useEffect(() => {
        rpc("/api/config/get", {}).then((config) => {
            savedHost.current = config.face_tracking_host || "";
            setHost(savedHost.current);
            setHasAvatar(!!(config.onscreen_avatar_id || config.user_avatar_id));
        }).catch((e) => notification.add(e.message, { type: "danger" }));
    }, []);

    // This window's own link, for the status and the button below.
    useEffect(() => (prefs.on ? faceTracking.use() : undefined), [prefs.on]);

    const saveHost = () => {
        // Only what was typed here: another window may have saved a newer one.
        const next = host.trim();
        if (next === savedHost.current) return;
        savedHost.current = next;
        rpc("/api/config/set", { face_tracking_host: next })
            .catch((e) => notification.add(e.message, { type: "danger" }));
    };

    const recentre = () => {
        const frames = [];
        setMeasuring(true);
        const timer = setInterval(() => {
            const frame = faceTracking.fresh(100);
            if (frame?.face && frame !== frames[frames.length - 1]) frames.push(frame);
        }, 15);
        setTimeout(() => {
            clearInterval(timer);
            setMeasuring(false);
            if (frames.length) update({ neutral: neutralOf(frames) });
        }, MEASURE_MS);
    };

    const placeHint = _t("Drag it with Ctrl or Shift held to move it, right-drag to turn it, and scroll meanwhile to resize it. In walk mode, press the number after your companions' (2 with one companion) to walk it.");
    const [icon, words] = statusOf(tracking);
    return (
        <div className="o_voice_full_settings_section">
            <strong>{_t("You on screen")}</strong>
            <div className="o_voice_full_settings_row">
                <input id="rx_me_on" type="checkbox" checked={prefs.on}
                       onChange={(ev) => update({ on: ev.target.checked })} />
                <label htmlFor="rx_me_on"
                       title={_t("Your own avatar with your companion, moving with your head and face. An iPad or iPhone running the free VTube Studio app does the tracking.")}>
                    {_t("Show me as my avatar")}
                </label>
            </div>
            {prefs.on && !hasAvatar && (
                <div className="text-muted small">{_t("Pick your avatar first: Settings, then On-screen avatar.")}</div>
            )}
            {prefs.on && <>
                <div className="o_voice_full_settings_row">
                    <label htmlFor="rx_me_host">{_t("iPad address")}</label>
                    <input id="rx_me_host" type="text" inputMode="decimal" className="rx_onscreen_host"
                           value={host} placeholder="192.168.1.20"
                           title={_t("In VTube Studio on the iPad: Settings, first tab, at the bottom. Turn on \"3rd Party PC Clients\", then \"Show IP list\".")}
                           onChange={(ev) => setHost(ev.target.value)} onBlur={saveHost}
                           onKeyDown={(ev) => { if (ev.key === "Enter") saveHost(); }} />
                </div>
                <div className="text-muted small rx_onscreen_status"><i className={icon} /> {words}</div>
                <div className="o_voice_full_settings_row">
                    <label htmlFor="rx_me_place">{_t("Where")}</label>
                    <select id="rx_me_place" value={prefs.place} onChange={(ev) => update({ place: ev.target.value })}>
                        <option value="head">{_t("On their head")}</option>
                        <option value="beside">{_t("In the scene")}</option>
                    </select>
                </div>
                {prefs.place === "beside" && <div className="text-muted small rx_onscreen_status">{placeHint}</div>}
                <div className="o_voice_full_settings_row">
                    <label htmlFor="rx_me_size">{_t("Size")}</label>
                    <input id="rx_me_size" type="range" min={SIZE_RANGE[0]} max={SIZE_RANGE[1]} step="0.05" value={prefs.size}
                           onChange={(ev) => update({ size: Number(ev.target.value) })} />
                </div>
                <div className="o_voice_full_settings_row">
                    <label htmlFor="rx_me_mouth">{_t("Mouth")}</label>
                    <select id="rx_me_mouth" value={prefs.mouth}
                            title={_t("Automatic follows your mouth on camera, and your microphone in a call while the camera can't see you.")}
                            onChange={(ev) => update({ mouth: ev.target.value })}>
                        <option value="auto">{_t("Automatic")}</option>
                        <option value="camera">{_t("Camera only")}</option>
                        <option value="mic">{_t("Microphone only")}</option>
                    </select>
                </div>
                <div className="o_voice_full_settings_row">
                    <input id="rx_me_mirror" type="checkbox" checked={prefs.mirror}
                           onChange={(ev) => update({ mirror: ev.target.checked })} />
                    <label htmlFor="rx_me_mirror" title={_t("Lean to one side and it leans the same way on screen, as in a mirror.")}>
                        {_t("Mirror me")}
                    </label>
                    <button className="btn btn-sm btn-secondary" disabled={measuring || tracking.state !== "tracking"}
                            title={_t("Sit as you usually do, look at the screen with a calm face, and press. Do it again whenever the iPad moves.")}
                            onClick={recentre}>
                        <i className={measuring ? "fa fa-spinner fa-spin" : "fa fa-crosshairs"} /> {_t("Recentre")}
                    </button>
                </div>
            </>}
        </div>
    );
}
