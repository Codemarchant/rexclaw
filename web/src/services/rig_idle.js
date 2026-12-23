// Copyright 2026 Codemarchant
/**
 * The idle of a drawn rig (iki_puppet.js): what moves a 2D character that is
 * only standing there, in the rig's own terms — head and body angles, arms.
 *
 * The 3D idle (idle_motion.js) is built out of a skeleton's weight: hips,
 * planted feet, spine. A drawing has none of that, and what is left of it on
 * a flat card is a few small turns. 2D characters live differently: the whole
 * figure rides slow sways, the head goes where the eyes go, and the body
 * follows the head late. The numbers for that are Live2D's own, which
 * its viewers and most apps move their characters by:
 *
 *   sway  — CubismBreath as its framework sets it up: a sine per angle, each
 *           with a cycle of its own, so they never line up.
 *   gaze  — its focus: the head turns with the eyes, tilts on a diagonal
 *           glance, and the body takes a third of the turn. At half reach,
 *           as AIRI drives its idle glances, but only for a real look away:
 *           people make shifts under some 20 degrees with the eyes alone,
 *           and past that the head's part grows with the shift (Freedman &
 *           Sparks 1997). A head that went along with every small dart of
 *           the eyes darted too.
 *   beats — a spring that dips the head as the voice rises, AIRI's for
 *           moving a head to a beat (stiffness 120, damping 16).
 *
 * That is the calm one. The poised one (STYLES) goes from pose to pose, slowly:
 * to the measure of the idle clips of Live2D's own sample characters Haru and
 * Natori, which move little, the quickest twentieth under 20 degrees/s, with a
 * considered tilt or shift of weight and long stillness. The moves are ours.
 *
 * Livelier ones were made the same way, to the measure of Hiyori's and Mark's
 * clips, and taken out: the right speeds and sizes without somebody's own
 * timing did not look natural. The lively one is somebody's: two recordings
 * AIRI made by moving a character by hand (rig_recordings.js), one idling and
 * one for while they speak, followed on AIRI's springs.
 *
 * And a rig can stand on a clip of its own instead (`clip`): a motion file
 * the user added, or the loop its maker named Idle.
 *
 * Eyes, blinks, and the face director's nods and postures come from the 3D
 * idle's engine unchanged: they are the companion's, not the body's. So does
 * the resting mouth, but its small movements, sized for a sculpted face, are
 * lost on a drawn line: they are larger here, and it smiles a little now and
 * then. A feeling has the mouth to itself.
 */

import { RECORDING_HZ, RECORDINGS } from "./rig_recordings";

// [reach, seconds a cycle], and the share of it that shows: Cubism's.
const SWAY = { x: [15, 6.5345], y: [8, 3.5345], z: [10, 5.5345], bodyX: [4, 15.5345] };
const SWAY_WEIGHT = 0.5;
// A sway that never lets up reads as a metronome: it breathes between this
// share and all of itself, over some 20 s (design choice).
const SWAY_LOW = 0.35;
const SWAY_SWELL_S = 21;

const FOCUS = { angle: 30, tilt: -30, body: 10 };   // Cubism's, at full gaze
const FOCUS_REACH = 0.5;                            // AIRI's
// The part of the gaze's reach the eyes cover alone: idle_motion.js's common
// small shifts (GAZE_MICRO). A glance and a look away go past it.
const EYES_ALONE = 0.62;
// The head's own pace, a spring without overshoot: it sets off slowly and
// takes about a second and a half to arrive (design choice, by eye).
const FOCUS_HZ = 0.4;

const BEAT_STIFFNESS = 120;
const BEAT_DAMPING = 16;
const BEAT_DIP = 7;            // degrees for the voice going from nothing to full
const VOICE_AVERAGE_S = 0.6;   // a rise is against the last moment's loudness

// The body answers the head late, and leans into talking a little.
const BODY_LAG_S = 0.5;
const BODY_TILT = 0.35;
const BODY_LEAN = 2;
// The arms hang from that body: later still, opening a touch on each breath.
const ARM_LAG_S = 0.8;
const ARM_TRAIL = 0.6;
const ARM_BREATH = 1.5;
const ELBOW_REST = 3;

const rand = (a, b) => a + Math.random() * (b - a);

/*
 * A style's moves are each a list of [seconds, pose], the poses in degrees as
 * a rig counts them (x turn, y nod, z tilt; body*), `look` where the eyes go
 * along (−1..1). What a pose leaves out is at rest. `s` is a side, 1 or −1.
 */
const POISED = {
    // Head a little to one side, listening.
    incline: (s) => [[rand(2.2, 4), { z: s * rand(8, 12), x: s * rand(1, 4), bodyZ: -s * 1.5 }]],
    // Weight onto the other hip.
    shift: (s) => [[rand(2, 3.5), { bodyX: s * 6, bodyZ: s * 4, z: -s * 4, x: -s * 3 }]],
    // A thought: down and away, and back to you.
    consider: (s) => [[rand(1.4, 2.4), { x: s * 9, y: -7, z: -s * 4, look: s * 0.45 }], [rand(1, 1.8), { y: 3 }]],
    // Drawn up tall.
    settle: () => [[0.7, { y: -4, bodyY: -2 }], [rand(1.6, 2.6), { y: 5, bodyY: 3 }]],
    // A slow nod, to themselves.
    nod: (s) => [[0.8, { y: -9, z: s * 2 }], [1.2, { y: 1 }]],
};

const POSE_KEYS = ["x", "y", "z", "bodyX", "bodyY", "bodyZ", "look"];

/**
 * `spring`: how each part takes a pose, cycles a second and damping (1 arrives
 * without going past). `rest` is the breather between moves (s),
 * `long` a longer one now and then so it isn't a routine. `talk` is what stays
 * of a pose while they speak: still themselves, but facing you.
 */
const STYLES = {
    poised: {
        moves: POISED,
        spring: {
            x: [0.42, 1], y: [0.5, 1], z: [0.4, 1], look: [1.5, 1],
            bodyX: [0.35, 1], bodyY: [0.4, 1], bodyZ: [0.32, 1],
        },
        rest: [1.2, 2.8], long: [3.5, 6], longP: 0.25, talk: { all: 0.8, x: 0.5, look: 0 },
    },
};

/** An idle of poses: one move of its style after another, on springs. */
class Posing {
    constructor() {
        this.style = null;
        this.steps = [];
        this.left = 0;
        this.pose = {};
        this.last = null;
        this.at = Object.fromEntries(POSE_KEYS.map((k) => [k, { x: 0, v: 0 }]));
    }

    /** Change over, or stand down (null): the springs carry what is left. */
    use(style) {
        if (style === this.style) return;
        this.style = style;
        this.steps = [];
        this.left = 0;
        this.pose = {};
    }

    _next() {
        const { moves, rest, long, longP } = this.style;
        if (!this.steps.length) {
            const names = Object.keys(moves).filter((n) => n !== this.last);
            this.last = names[Math.floor(Math.random() * names.length)];
            const side = Math.random() < 0.5 ? 1 : -1;
            const pause = rand(...(Math.random() < longP ? long : rest));
            this.steps = moves[this.last](side);
            if (pause > 0) this.steps.push([pause, { z: -side * rand(0, 4) }]);
        }
        const [seconds, pose] = this.steps.shift();
        this.left += seconds;
        this.pose = pose;
    }

    update(dt, speak) {
        if (this.style) {
            this.left -= dt;
            while (this.left <= 0) this._next();
        }
        const { spring, talk } = this.style || STYLES.poised;
        const talking = Math.min(1, speak * 3);
        for (let left = Math.min(dt, 0.1); left > 1e-5;) {
            const h = Math.min(left, 1 / 120);
            for (const k of POSE_KEYS) {
                const s = this.at[k];
                const [hz, zeta] = spring[k];
                const w = 2 * Math.PI * hz;
                const keep = 1 + (talk.all * (talk[k] ?? 1) - 1) * talking;
                s.v += (w * w * ((this.pose[k] || 0) * keep - s.x) - 2 * zeta * w * s.v) * h;
                s.x += s.v * h;
            }
            left -= h;
        }
    }
}

// The lively idle: the recordings' full reach, in a rig's degrees, and how it
// is followed: AIRI's smoothing of it (its share of the last value kept, 30
// times a second) and its spring for hand-moved models (stiffness 220, mass
// 2.1, 0.55 damped), which goes a little past and comes back.
const LIVELY_HEAD = 30;
// The tilt was a key, all or nothing, not the hand: less of it (design choice).
const LIVELY_TILT = 18;
const LIVELY_BODY = 10;
const LIVELY_KEEP = 0.8;
const LIVELY_SPRING = { w: Math.sqrt(220 / 2.1), zeta: 0.55 };
// AIRI's body is on the head's spring; here it comes after (design choice).
const LIVELY_BODY_SPRING = { w: 6.5, zeta: 0.6 };
// A stretch of recording before going on from another place in it (s), out of
// this many of the likest places, each as recorded or mirrored; so a minute
// of it never comes round the same way.
const LIVELY_STRETCH = [6, 14];
const LIVELY_LIKEST = 12;
const LIVELY_APART_S = 4;      // never back to about where it just was
// Speaking, for the talking recording, and how long a pause still counts.
const LIVELY_SPEAKS = 0.05;
const LIVELY_PAUSE_S = 0.9;

// The recordings' smiles and pouts were keys too, at full: this much of them
// shows, and while speaking a smile's share and no pout, which would be a
// comment on what is said (design choices).
const LIVELY_SMILE = 0.6;
const LIVELY_SMILE_SPEAKING = 0.4;
const MOUTH_TAU = 0.22;

// The other idles' soft smile, when nothing is said (design choices): how much
// of a smile, and the seconds it takes to come, stays, goes, and stays away.
const SOFT_SMILE = { peak: [0.35, 0.55], rise: 0.9, hold: [1.5, 4], fall: 1.3, gap: [7, 18] };
// The resting mouth's spread and purse (idle_motion.js MOUTH_EVENTS), as
// shares of a rig's smile and pout.
const LIPS = 1.5;
// A feeling on the face takes the mouth over at once; the idle comes back to
// it slowly.
const FELT = 0.1;
const FELT_IN_S = 0.2;
const FELT_OUT_S = 2.5;

const DEG = 180 / Math.PI;
const toward = (from, to, dt, tau) => from + (to - from) * (1 - Math.exp(-dt / tau));

/** The lively idle: AIRI's recordings, followed on springs. `head` and `body`
 *  are where each is, −1..1 (they may go a little past). */
class Lively {
    constructor() {
        this.kind = "idle";
        this.t = 0;
        this.left = 0;           // of the stretch playing (s)
        this.side = 1;           // −1 mirrored
        this.pause = 0;
        this.mouth = 0;          // −1 a pout, 1 a smile, as much as shows
        this.aim = { x: 0, y: 0, z: 0 };
        this.head = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
        this.body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
    }

    _at(kind, t, side) {
        const r = RECORDINGS[kind];
        const f = Math.max(0, Math.min(r.x.length - 1.001, t * RECORDING_HZ));
        const i = Math.floor(f);
        const at = (a) => (a[i] + (a[i + 1] - a[i]) * (f - i)) / 100;
        return { x: at(r.x) * side, y: at(r.y), z: at(r.z) * side, m: at(r.m) };
    }

    /** On from another place, one of those most like where they are now. */
    _jump(kind) {
        const end = RECORDINGS[kind].x.length / RECORDING_HZ;
        const places = [];
        for (let t = 0; t < end - LIVELY_STRETCH[0]; t += 0.25) {
            if (kind === this.kind && Math.abs(t - this.t) < LIVELY_APART_S) continue;
            for (const side of [1, -1]) {
                const p = this._at(kind, t, side);
                places.push({ t, side, off: Math.hypot(p.x - this.aim.x, p.y - this.aim.y, p.z - this.aim.z) });
            }
        }
        places.sort((a, b) => a.off - b.off);
        const to = places[Math.floor(Math.random() * LIVELY_LIKEST)];
        this.kind = kind;
        this.t = to.t;
        this.side = to.side;
        this.left = Math.min(rand(...LIVELY_STRETCH), end - to.t);
    }

    update(dt, speak) {
        this.pause = speak > LIVELY_SPEAKS ? LIVELY_PAUSE_S : this.pause - dt;
        const kind = this.pause > 0 ? "talk" : "idle";
        this.left -= dt;
        this.t += dt;
        if (kind !== this.kind || this.left <= 0) this._jump(kind);
        const to = this._at(this.kind, this.t, this.side);
        this.mouth = toward(this.mouth, kind === "talk" ? Math.max(0, to.m) * LIVELY_SMILE_SPEAKING
            : to.m * LIVELY_SMILE, dt, MOUTH_TAU);
        const k = 1 - LIVELY_KEEP ** (dt * 30);
        for (const a of ["x", "y", "z"]) this.aim[a] += (to[a] - this.aim[a]) * k;
        for (let left = Math.min(dt, 0.1); left > 1e-5;) {
            const h = Math.min(left, 1 / 120);
            for (const [s, { w, zeta }] of [[this.head, LIVELY_SPRING], [this.body, LIVELY_BODY_SPRING]]) {
                for (const a of ["x", "y", "z"]) {
                    const v = `v${a}`;
                    s[v] += (w * w * (this.aim[a] - s[a]) - 2 * zeta * w * s[v]) * h;
                    s[a] += s[v] * h;
                }
            }
            left -= h;
        }
    }
}

export class RigIdle {
    constructor() {
        this.t = Math.random() * 60;
        this.gaze = { x: 0, y: 0, vx: 0, vy: 0 };
        this.beat = { x: 0, v: 0 };
        this.voice = 0;
        this.body = { x: 0, z: 0 };
        this.arms = 0;
        this.posing = new Posing();
        this.lively = new Lively();
        this.pep = 0;            // 0 the calm idle, 1 any other
        this.live = 0;           // how much of the lively one shows
        this.smile = { peak: 0, hold: 0, t: 0, gap: rand(...SOFT_SMILE.gap) };
        this.quiet = 1;          // 0 while speaking
        this.free = 1;           // 0 while a feeling has the mouth
        this.out = {
            x: 0, y: 0, z: 0, bodyX: 0, bodyY: 0, bodyZ: 0, armL: 0, armR: 0, elbow: 0,
            look: 0,             // where the eyes go of themselves, −1..1
            shiftX: 0, shiftY: 0,   // the whole figure's place, −1..1
            mouth: 0,            // −1 a pout, 1 a smile
        };
    }

    /** One frame. `sig` is the idle engine's (IdleMotion.sig), `gaze` where
     *  the eyes are, −1..1 each way (+x the viewer's right, +y up), `speak`
     *  0..1, `breath` 0..1, `style` one of STYLES, "lively", "clip" for a
     *  clip of the rig's own, or anything else for the calm idle. `clip`
     *  is where that clip has the head and body (degrees off their rest, by
     *  the names in `out`), `felt` how much of a feeling the face shows,
     *  0..1. Angles in degrees, as a rig counts them. */
    update(dt, sig, gaze, speak, breath, style = "calm", clip = null, felt = 0) {
        this.t += dt;
        const o = this.out;
        const swell = SWAY_LOW + (1 - SWAY_LOW) * (0.5 + 0.5 * Math.sin(this.t * 2 * Math.PI / SWAY_SWELL_S));
        const posed = STYLES[style] || null;
        this.posing.use(posed);
        this.pep = toward(this.pep, posed || style === "lively" || style === "clip" ? 1 : 0, dt, 0.4);
        this.live = toward(this.live, style === "lively" ? 1 : 0, dt, 0.4);
        const calm = 1 - this.pep;
        const sway = ([reach, cycle]) => calm * reach * SWAY_WEIGHT * swell * Math.sin(this.t * 2 * Math.PI / cycle);

        const past = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - EYES_ALONE) / (1 - EYES_ALONE);
        const w = 2 * Math.PI * FOCUS_HZ;
        for (const [at, speed, to] of [["x", "vx", past(gaze.x)], ["y", "vy", past(gaze.y)]]) {
            // Critically damped, solved exactly: any frame length is stable.
            const g = this.gaze;
            const d = g[at] - to;
            const k = g[speed] + w * d;
            const e = Math.exp(-w * dt);
            g[at] = to + (d + k * dt) * e;
            g[speed] = (g[speed] - w * k * dt) * e;
        }
        const fx = this.gaze.x * FOCUS_REACH * calm;
        const fy = this.gaze.y * FOCUS_REACH * calm;

        this.voice = toward(this.voice, speak, dt, VOICE_AVERAGE_S);
        const dip = -BEAT_DIP * Math.max(0, speak - this.voice);
        // Short steps: the spring is stiff for a slow frame.
        for (let left = Math.min(dt, 0.05); left > 1e-5;) {
            const h = Math.min(left, 1 / 120);
            this.beat.v += (BEAT_STIFFNESS * (dip - this.beat.x) - BEAT_DAMPING * this.beat.v) * h;
            this.beat.x += this.beat.v * h;
            left -= h;
        }

        // The engine's head: the director's nods and postures, small drifts.
        const yaw = ((sig?.headYaw || 0) + (sig?.neckYaw || 0)) * DEG;
        const pitch = ((sig?.headPitch || 0) + (sig?.neckPitch || 0)) * DEG;
        const roll = ((sig?.headRoll || 0) + (sig?.neckRoll || 0)) * DEG;
        o.x = yaw + sway(SWAY.x) + FOCUS.angle * fx;
        o.y = -pitch + sway(SWAY.y) + FOCUS.angle * fy + this.beat.x;
        o.z = -roll + sway(SWAY.z) + FOCUS.tilt * fx * fy;
        const { live } = this;
        const { head, body } = this.lively;
        if (live > 0.002) {
            this.lively.update(dt, speak);
            o.x += head.x * LIVELY_HEAD * live;
            o.y += head.y * LIVELY_HEAD * live;
            o.z += head.z * LIVELY_TILT * live;
        }

        this.body.x = toward(this.body.x, FOCUS.body * fx, dt, BODY_LAG_S);
        this.body.z = toward(this.body.z, o.z * BODY_TILT, dt, BODY_LAG_S);
        o.bodyX = sway(SWAY.bodyX) + this.body.x + body.x * LIVELY_BODY * live;
        o.bodyY = -BODY_LEAN * this.voice + body.y * LIVELY_BODY * live;
        o.bodyZ = this.body.z;

        o.shiftX = body.x * live;
        o.shiftY = body.y * live;
        for (const k in clip) o[k] += clip[k];

        this.arms = toward(this.arms, o.bodyZ, dt, ARM_LAG_S);
        const trail = (this.arms - o.bodyZ) * ARM_TRAIL;
        o.armL = breath * ARM_BREATH + trail;
        o.armR = breath * ARM_BREATH - trail;
        o.elbow = ELBOW_REST + breath * ARM_BREATH;
        o.mouth = this._mouth(dt, sig, speak, felt);
        o.look = 0;
        if (this.pep > 0.002) {
            const L = this.posing;
            L.update(dt, speak);
            const at = (k) => L.at[k].x * this.pep;
            for (const k of ["x", "y", "z", "bodyX", "bodyY", "bodyZ"]) o[k] += at(k);
            o.look = at("look");
        }
        return o;
    }

    /** The mouth of someone saying nothing in particular. */
    _mouth(dt, sig, speak, felt) {
        this.free = toward(this.free, felt > FELT ? 0 : 1, dt, felt > FELT ? FELT_IN_S : FELT_OUT_S);
        this.quiet = toward(this.quiet, speak > LIVELY_SPEAKS ? 0 : 1, dt, 0.3);
        const s = this.smile;
        const { peak, rise, hold, fall, gap } = SOFT_SMILE;
        s.t += dt;
        if (s.t > s.gap + rise + s.hold + fall || !s.peak) {
            this.smile = { peak: rand(...peak), hold: rand(...hold), t: 0, gap: rand(...gap) };
        }
        const at = this.smile.t - this.smile.gap;
        const up = Math.max(0, Math.min(1, at / rise, (rise + this.smile.hold + fall - at) / fall));
        const soft = this.smile.peak * up * up * (3 - 2 * up) * this.quiet;
        const lips = ((sig?.mouth?.ih || 0) - (sig?.mouth?.ou || 0)) * LIPS;
        return (soft + (this.lively.mouth - soft) * this.live + lips) * this.free;
    }
}
