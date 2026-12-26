/**
 * From a tracked face (face_tracking.js: ARKit's 52 shapes and the head's
 * angles) to what an avatar has: a head turn, a look, lids, the five vowels
 * and the face director's channels (face_motion.js FACE_ACCENTS), which
 * every VRM, VRoid model and iki rig answers to in its own shapes.
 *
 * The vowels' formulas and the filter's settings are likeness's (MIT,
 * Copyright (c) 2026 Sricharan Chiruvolu, github.com/raincrash/likeness:
 * src/vrmMapping.ts PRESET_RULES, src/driver.ts). The other amounts here are
 * design choices, by eye.
 */

const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(v, 0, 1);
const smoothstep = (lo, hi, v) => {
    const t = clamp01((v - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
};

// As far as the head is followed, degrees: past this a tracked face is
// usually about to be lost, and its angles jump.
const LIMIT = { yaw: 50, pitch: 35, roll: 35 };
// Degrees of gaze at a full eyeLook… shape (likeness GAZE_YAW_DEG, GAZE_PITCH_DEG).
const GAZE_YAW = 30;
const GAZE_PITCH = 25;
// A lid this far down is shut: few people's shut eyes read as a full 1.
const SHUT = 0.8;
// The two lids close as one until they are this far apart: a tracked blink is
// never quite even, and a drawn face shows every bit of it as a wink.
const WINK = [0.3, 0.6];
// Taken off a shape's rest, at the most: a face caught mid-blink or mid-word
// when it was measured must not lose the shape for good.
const REST_MAX = 0.4;
// Kept under what swaps a drawn character's eyes for its surprised ones
// (iki_puppet.js EYES_ON): a picture that comes and goes with your lids.
const WIDE_MAX = 0.65;

// One Euro filter: cutoffs in Hz (the mouth's, everything else's), slope.
const FILTER_MOUTH = 6;
const FILTER_REST = 1.2;
const FILTER_BETA = 3;
const FILTER_SLOPE = 6;
const MOUTH = /^(mouth|jaw|tongue)/;

const ANGLES = ["yaw", "pitch", "roll"];

/** One Euro filter (Casiez, Roussel & Vogel 2012) over named values: steady
 *  while they rest, without lag while they move. */
class Smoother {
    constructor() { this.values = new Map(); }

    reset() { this.values.clear(); }

    next(name, value, dt, cutoff) {
        const s = this.values.get(name);
        if (!s) {
            this.values.set(name, { x: value, dx: 0 });
            return value;
        }
        const alpha = (hz) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
        s.dx += alpha(FILTER_SLOPE) * ((value - s.x) / dt - s.dx);
        s.x += alpha(cutoff + FILTER_BETA * Math.abs(s.dx)) * (value - s.x);
        return s.x;
    }
}

/** What "looking straight ahead with a calm face" reads as, off some frames
 *  of it: { yaw, pitch, roll, shapes }. */
export function neutralOf(frames) {
    const mean = (get) => frames.reduce((sum, f) => sum + (get(f) || 0), 0) / frames.length;
    const names = new Set(frames.flatMap((f) => Object.keys(f.shapes)));
    return {
        ...Object.fromEntries(ANGLES.map((a) => [a, mean((f) => f[a])])),
        shapes: Object.fromEntries([...names].map((n) => [n, Math.round(mean((f) => f.shapes[n]) * 1000) / 1000])),
    };
}

/** The shape of the same movement on the other side of the face. */
const otherSide = (name) => name.replace(/(Left|Right)$/, (side) => (side === "Left" ? "Right" : "Left"));

export class FaceSolver {
    constructor() {
        this.smoother = new Smoother();
        this.last = null;
    }

    reset() {
        this.smoother.reset();
        this.last = null;
    }

    /**
     * `frame` as the avatar should show it, `dt` seconds after the last one:
     *   head { yaw, pitch, roll }  radians, the frame's directions
     *   gaze { yaw, pitch }        degrees, three-vrm's (+ = their left, + = down)
     *   lids { left, right }       0 open – 1 shut
     *   vowels { aa, ih, ou, ee, oh }, channels { … }  weights
     *   shapes { … }               ARKit's own, for a model that has them
     */
    solve(frame, { neutral = null, mirror = true } = {}, dt = 1 / 60) {
        const step = clamp(dt, 1 / 240, 0.1);
        const flip = mirror ? -1 : 1;
        const angle = (name, sign) => sign * this.smoother.next(name,
            clamp(frame[name] - (neutral?.[name] || 0), -LIMIT[name], LIMIT[name]) * RAD, step, FILTER_REST);
        const head = { yaw: angle("yaw", flip), pitch: angle("pitch", 1), roll: angle("roll", flip) };

        const shapes = {};
        for (const [name, raw] of Object.entries(frame.shapes)) {
            const rest = Math.min(REST_MAX, neutral?.shapes?.[name] || 0);
            const v = clamp01((raw - rest) / (1 - rest));
            let to = mirror ? otherSide(name) : name;
            if (mirror && name === "mouthLeft") to = "mouthRight";
            else if (mirror && name === "mouthRight") to = "mouthLeft";
            shapes[to] = clamp01(this.smoother.next(name, v, step, MOUTH.test(name) ? FILTER_MOUTH : FILTER_REST));
        }
        const s = (name) => shapes[name] || 0;
        const both = (name) => (s(`${name}Left`) + s(`${name}Right`)) / 2;

        const gaze = {
            yaw: (s("eyeLookOutLeft") + s("eyeLookInRight") - s("eyeLookInLeft") - s("eyeLookOutRight")) / 2 * GAZE_YAW,
            pitch: (both("eyeLookDown") - both("eyeLookUp")) * GAZE_PITCH,
        };

        let left = clamp01(s("eyeBlinkLeft") / SHUT);
        let right = clamp01(s("eyeBlinkRight") / SHUT);
        const apart = smoothstep(WINK[0], WINK[1], Math.abs(left - right));
        const mean = (left + right) / 2;
        left = mean + (left - mean) * apart;
        right = mean + (right - mean) * apart;

        const jaw = s("jawOpen");
        const smile = both("mouthSmile");
        const stretch = both("mouthStretch");
        const open = Math.max(jaw - s("mouthClose"), 0);
        const vowels = {
            aa: clamp01(1.2 * open - 0.6 * (s("mouthFunnel") + s("mouthPucker")) / 2 - 0.4 * stretch),
            ou: clamp01(0.9 * s("mouthPucker") + 0.4 * s("mouthFunnel")),
            oh: clamp01(s("mouthFunnel") + 0.2 * open) * smoothstep(0.05, 0.25, open),
            ee: clamp01(1.2 * stretch + 0.4 * smile) * smoothstep(0.03, 0.2, open),
            ih: clamp01(0.6 * smile + 0.3 * stretch + 0.3 * open - 0.05) * smoothstep(0.02, 0.15, open),
        };
        const sum = Object.values(vowels).reduce((a, b) => a + b, 0);
        if (sum > 1) for (const name in vowels) vowels[name] /= sum;

        const inner = s("browInnerUp");
        const outer = both("browOuterUp");
        const channels = {
            brow_raise: clamp01(1.2 * outer),
            brow_sad: clamp01(inner - outer),
            brow_knit: clamp01(1.5 * both("browDown")),
            eye_widen: Math.min(WIDE_MAX, both("eyeWide")),
            smile: clamp01(1.2 * smile),
            "sad:mouth": clamp01(1.2 * both("mouthFrown")),
        };
        return (this.last = { head, gaze, lids: { left, right }, vowels, channels, shapes });
    }
}
