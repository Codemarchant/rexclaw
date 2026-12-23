// Copyright 2026 Codemarchant
/**
 * Live2D motion files (.motion3.json) on an iki rig (iki_puppet.js): what
 * VTube Studio records and Cubism exports. Iki names its parameters as Live2D
 * does, so a file's curves play as they are; the ones a rig has no parameter
 * for (another model's arms) are left out by the rig.
 *
 * A file becomes a clip like the rig's own: { duration, curves:
 * [{ parameter, keys: [[seconds, value], …], interpolation }] }.
 */

const MOTION_FILE_RE = /\.motion3(\.json)?$/i;
const BEZIER_HZ = 30;       // keys a second a Bézier piece is cut into

/** True when this gesture or idle URL is a Live2D motion file. */
export function isMotionFile(url) {
    return typeof url === "string" && MOTION_FILE_RE.test(url.split("#")[0].split("?")[0]);
}

const bezier = (a, b, c, d, u) => {
    const w = 1 - u;
    return w * w * w * a + 3 * w * w * u * b + 3 * w * u * u * c + u * u * u * d;
};

/** One curve's flat `Segments` → [seconds, value] keys to join with lines:
 *  a first point, then pieces that each start with their type (0 a line, 1 a
 *  Bézier, 2 a step at its end, 3 a step at its start). */
function keysOf(s, restricted) {
    const keys = [[s[0], s[1]]];
    for (let i = 2; i < s.length;) {
        const type = s[i];
        const [t0, v0] = keys[keys.length - 1];
        if (type === 1) {
            const [t1, v1, t2, v2, t3, v3] = s.slice(i + 1, i + 7);
            const n = Math.max(1, Math.ceil((t3 - t0) * BEZIER_HZ));
            for (let k = 1; k <= n; k++) {
                const t = t0 + (t3 - t0) * k / n;
                let u = k / n;
                if (!restricted) {
                    // Free handles: the place on the curve where it is `t`.
                    let lo = 0, hi = 1;
                    for (let j = 0; j < 20; j++) {
                        u = (lo + hi) / 2;
                        if (bezier(t0, t1, t2, t3, u) < t) lo = u; else hi = u;
                    }
                }
                keys.push([t, bezier(v0, v1, v2, v3, u)]);
            }
            i += 7;
        } else {
            const [t, v] = [s[i + 1], s[i + 2]];
            if (type === 2) keys.push([t, v0]);
            if (type === 3) keys.push([t0, v]);
            keys.push([t, v]);
            i += 3;
        }
    }
    return keys;
}

/** A parsed motion3.json as a clip. */
export function readMotion3(json) {
    const curves = (json.Curves || [])
        .filter((c) => c.Target === "Parameter" && c.Segments?.length >= 2 && c.Segments.every(Number.isFinite))
        .map((c) => ({
            parameter: c.Id,
            keys: keysOf(c.Segments, json.Meta?.AreBeziersRestricted !== false),
            interpolation: "linear",
        }));
    const end = Math.max(0, ...curves.map((c) => c.keys[c.keys.length - 1][0]));
    const duration = json.Meta?.Duration > 0 ? json.Meta.Duration : end;
    if (!curves.length || !(duration > 0)) throw new Error("no motion in the file");
    return { duration, curves };
}

const loaded = new Map();       // URL → its clip's promise

export function loadMotionFile(url) {
    if (!loaded.has(url)) {
        loaded.set(url, fetch(url).then(async (res) => {
            if (!res.ok) throw new Error(`motion file fetch failed (${res.status}): ${url}`);
            return readMotion3(JSON.parse((await res.text()).replace(/^\uFEFF/, "")));
        }).catch((e) => { loaded.delete(url); throw e; }));
    }
    return loaded.get(url);
}
