// Copyright 2026 Codemarchant
/**
 * Iki looks: a rigged 2D character (.iki, github.com/zeikar/iki, MIT) where
 * a VRM would stand.
 *
 * Like a PNG look (png_puppet.js) it loads as a minimal VRM built in code,
 * so every system that drives a VRM keeps writing its bones and expressions
 * as usual. Each frame this reads them back as the rig's own parameters
 * (the Live2D-style ParamAngleX, ParamMouthForm, …), has iki's engine draw
 * the character on a canvas, and shows that on a card facing the camera:
 *
 *   - the head's and torso's turn, nod and tilt → the rig's head and body
 *     angles; the arms → its shoulders and elbows, within what it was drawn
 *     for; the look-at → its irises;
 *   - blinks, winks and the speech visemes → its lids and mouth;
 *   - the five emotion expressions (set_emotion) → the rig's own
 *     expressions (EMOTION_EXPRESSIONS, or the look's pick);
 *   - the face director's channels (face_motion.js) → CHANNELS: the rig
 *     offers one shape per channel, `iki:<channel>`, beside its own
 *     expressions and drawn eyes by name, for Tune model to pick from.
 *
 * Drawn eyes (a rig's ParamEyeSet…: ^^, > <, an angry glare) are pictures, so
 * a feeling has them or hasn't, never half; they fade in and out over the
 * character's own (EYES_FADE_S), which a rig with ParamEyesOwn keeps whole
 * underneath until they are covered. Ones whose every picture is masked by the
 * character's own eye (a star or a heart in place of the iris) keep its lids,
 * blink and gaze: only the iris goes (ParamIrisOwn). Such pictures can beat
 * (ParamEyeBeat) and turn (ParamEyeSpin).
 *
 * The rig's head motions (Nod, EarFlick, …) play on top (playMotion), and
 * its hair physics runs last, on the pose everything else made.
 */
import * as THREE from "three";
import { VRM, VRMLookAt, VRMLookAtRangeMap } from "@pixiv/three-vrm";
import { HairChainMotion, PhysicsMotion, landParts } from "@ikijs/engine";
import { loadIkiModel } from "@ikijs/format";
import { RigPlayer } from "./iki_player";
import { isMotionFile, loadMotionFile } from "./motion_file";
import { RigIdle } from "./rig_idle";
import { puppetRig } from "./png_puppet";

export const IKI_LOOK_RE = /\.iki$/i;
/** A gesture URL that is one of the rig's own motions, not a clip file
 *  (server/iki_looks.py MOTION_URL). */
export const IKI_MOTION_URL = "iki-motion:";
/** The motion's names in such a URL: one gesture can be spelled differently
 *  in each of the wardrobe's rigs. */
export const rigMotionNames = (url) =>
    url.slice(IKI_MOTION_URL.length).split("/").map(decodeURIComponent);
/** Whether a gesture's URL is one only a rig can play: a motion of its own, or
 *  a Live2D motion file. */
export const isRigMotion = (url) => typeof url === "string" && (url.startsWith(IKI_MOTION_URL) || isMotionFile(url));

/** The rig's expression each emotion plays, the first it has. */
export const EMOTION_EXPRESSIONS = {
    happy: ["laugh", "smile", "happy"],
    relaxed: ["smile", "relieved", "smug"],
    sad: ["sad"],
    angry: ["angry"],
    surprised: ["surprised"],
};
// set_emotion's caps are for sculpted morphs, 0.7–0.8 (avatar_renderer.js
// EMOTION_STATES): the rig's expression is whole there.
const EMOTION_FULL = 0.7;

// Metres between the irises: sizes the card, so a face is as big as a VRM
// character's beside it (the VRoid models here measure 0.08–0.09).
const EYE_DISTANCE = 0.085;
// The skeleton's eye line (png_puppet.js BONES).
const EYE_Y = 1.465;
// Taller than this for its width, the picture is a whole figure: it stands
// on the floor. Under it, it is a bust, which fades out at its lower edge.
const FULL_BODY_ASPECT = 2;
// Room round the picture for a tilted head, swinging hair and raised arms,
// and how much of a bust's lower edge stays out of view (an arm that swings
// lifts its own cut end), as shares of the picture.
const PAD_X = 0.15;
const PAD_ARMS = 40;        // past the fingertips of arms that go anywhere (model units)
// "Waist up" on a full-length drawing: this many times the eyes' distance
// below them, where a character drawn to the waist ends; and never more than
// this share of the figure, for eyes set far apart.
const WAIST_BELOW_EYES = 5.25;
const WAIST_MOST = 0.32;
const PAD_TOP = 0.06;
const BUST_CUT = 0.03;
const BUST_FADE = 0.1;
const BUST_DROP = 0.12;     // the farthest a clip lowers one (m)
// The rig is drawn at the size it shows on screen, between these many canvas
// pixels to one of the model's (a model may carry finer textures than its own
// units), and redrawn at another size once it is this far off.
const DRAW_MIN = 0.4;
const DRAW_MAX = 2;
const DRAW_STEP = 1.25;
const MAX_CANVAS = 4096;
// Drawn past what is on screen on each side, as a share of it, so that a sway
// of the view doesn't redraw at another size.
const WINDOW_PAD = 0.3;
const SCREEN_CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
// How fast a gesture takes the body over from the drawn idle, and gives it back.
const CLIP_S = 0.18;

// The lively idle moves the whole figure, as AIRI's does: sideways it leans
// from where it stands and up it stretches, so feet stay put. At the eyes, in
// metres (design choices).
const SHIFT_X = 0.022;
const SHIFT_Y = 0.02;
// How much of the lively idle goes on under a gesture, which would otherwise
// still them (design choice).
const LIVELY_UNDER = 0.5;
// An idle clip moves the head, the body and the arms. The face is the
// companion's, and the eyes stay on you; breath and sway are driven here.
const IDLE_ANGLES = {
    ParamAngleX: "x", ParamAngleY: "y", ParamAngleZ: "z",
    ParamBodyAngleX: "bodyX", ParamBodyAngleY: "bodyY", ParamBodyAngleZ: "bodyZ",
};
const NOT_IDLE = /^Param(Eye|Iris|Mouth|Brow|Cheek|Tears|Sweat|Anger|Gloom|Breath|AmbientSway)/;
const IDLE_SEAM_S = 0.6;     // the end of a loop runs over into its start
const IDLE_IN_S = 0.6;
const STOP_S = 0.3;          // a looping motion told to stop fades out

const DEG = 180 / Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const bump = (t) => (t > 0 && t < 1 ? Math.sin(Math.PI * t) : 0);
const ease = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

// Degrees of look-at at which the irises reach the end of their travel. A
// VRM's are 10–12 (its range maps); drawn eyes travel farther across the
// white, and the idle's glances have to show.
const GAZE_YAW = 30;
const GAZE_PITCH = 25;
// The arms' hang in the procedural idle, degrees from straight down: the
// rig's rest pose.
const ARM_HANG = 15;
// A drawn arm with a small range (iki's one-piece arms, ±12°) reaches its
// end with the VRM's arm straight out, rather than at the first shrug.
const ARM_FULL = 75;
// A rig with forearms drawn to go anywhere (_reach): where the palm is along
// one, how far it leaves hanging (degrees) before the hand shows, how far the
// arm is raised when its cuff comes into the picture on its own, how long
// the drawings take to change over (s), and the shortest it is drawn.
const PALM = 0.75;
const HAND_SHOWS = 48;
const HAND_KEEPS = 12;
const CUFF_SHOWS = 24;
const HAND_SWAP_S = 0.09;
const FOREARM_SHORT = 0.6;
// The puppet skeleton's arm (png_puppet.js): upper, lower to the palm, and a
// shoulder joint from the middle.
const BONE_UPPER = 0.25;
const BONE_LOWER = 0.27;
const BONE_WIDE = 0.15;
// The pointer brushing past (design choices): how near a loose drawing counts
// (model units), the degrees of head movement its physics is told for a metre
// a second, the most of them, and how fast that comes and goes (1/s).
const BRUSH_NEAR = 60;
const BRUSH_GAIN = 45;
const BRUSH_MAX = 30;
const BRUSH_RATE = 14;
// A tap's nudge, in the rig's degrees: AIRI's touch reaction (MIT,
// stage-ui-live2d touch.ts), its rise, fall (s) and limit. `aside` goes by the
// side touched. The head ends this many eye distances below the eyes.
const TAP_ATTACK = 0.05;
const TAP_MAX = 14;
const TAPS = {
    head: { decay: 0.35, to: { ParamAngleY: -7, lids: 0.45 }, aside: { ParamAngleX: -4, ParamAngleZ: 6 } },
    body: { decay: 0.3, to: { ParamAngleY: 6, ParamBodyAngleY: -3 }, aside: { ParamBodyAngleX: -4 } },
};
const CHIN_BELOW_EYES = 1.35;
// The top of the head is looked for this far to either side of its middle
// (eye distances): room for a parting, not for cat ears.
const CROWN_WIDE = 0.45;

// What a drawing does in place of a 3D clip that a flat card can't show: the
// whole picture turns, as VTubers spin theirs. Keys are [seconds, degrees];
// `axis` z spins it in the picture's plane, x flips it like a page; `hop` is
// how high it jumps (m).
const CARD_MOVES = {
    Spin: { axis: "z", hop: 0.05, keys: [[0, 0], [0.22, 14], [1.05, -372], [1.3, -360]] },
    Flip: { axis: "x", hop: 0.28, keys: [[0, 0], [0.2, 0], [0.95, -360], [1.1, -360]] },
};
const CARD_VERSIONS = [[/_spin\.vrma$/i, "Spin"], [/backflip\.vrma$/i, "Flip"]];

/** The 2D version of a built-in gesture clip as a rig motion's URL, or the
 *  clip's own. */
export function rigGestureUrl(url) {
    const own = CARD_VERSIONS.find(([re]) => re.test(String(url).split("?")[0]));
    return own ? IKI_MOTION_URL + own[1] : url;
}

// How far the character turning away from the camera (walking, or the view
// orbited) turns the picture's head: a card can't show its side.
const VIEW_TURN = 0.4;
const VIEW_TURN_MAX = 18;
// Drawn eyes: shown past this weight, and faded in and out over this long (s):
// what Live2D's sample characters with drawn eye effects are set to
// (Mao's and Ren's exp3.json). Open ones give way to a blink past this much
// closing, as fast as a blink is.
const EYES_ON = 0.7;
const EYES_FADE_S = 0.5;
const EYES_SWAP_S = 0.07;
const EYES_BLINK = 0.35;
const EYES_SHUT_S = 0.2;      // drawn closed eyes: the lids down as in a blink,
const LIDS_FIRST = 0.65;      // this share of it, then the change
const EYES_COVER = 0.85;      // covered this far, the character's own eyes go
const EYE_BEATS_S = 1.2;       // 72 a minute, a resting heart
const EYE_TURNS_S = 0.5;
const EYE_SET = "ParamEyeSet";
const SHUT_EYES = /laugh|squeeze|smile|blink|closed/i;

const NO_GAZE = { x: 0, y: 0 };
// The most the face director's idle stirring moves a brow (face_motion.js FACE_MICRO_AMP).
const STIR = 0.3;

const VISEMES = {
    // How far each viseme opens the mouth, and its spread (+) or round (−).
    aa: [1, 0], ih: [0.4, 0.4], ou: [0.4, -0.7], ee: [0.5, 0.5], oh: [0.75, -0.5],
};

// What each face director channel does on the rig, at weight w. `brows`
// takes height and angry (+) or worried (−) tilt; `eyes` names the drawn
// eyes a peak swaps in; `iris` is Live2D's ParamEyeBallForm, −1 small to 1
// large, as far as its sample Haru's shrink in surprise. The other amounts are the rig's own default expressions'
// (@ikijs/editor animations.ts), which its author picked by eye.
const CHANNELS = {
    brow_raise: { brows: [0.8, 0] },
    brow_knit: { brows: [-0.45, 0.8] },
    brow_sad: { brows: [0.35, -0.8] },
    eye_widen: { brows: [0.3, 0], iris: -0.65, eyes: "surprised" },
    "happy:upper": { brows: [0.3, 0], lids: 0.35, arch: 1, eyes: "laugh" },
    "relaxed:upper": { lids: 0.3, arch: 1 },
    "sad:upper": { brows: [0.35, -0.8], lids: 0.2, eyes: "sad" },
    "angry:upper": { brows: [-0.5, 0.8], lids: 0.15, eyes: "angry" },
    smile: { form: 0.8 },
    smirk: { form: 0.5 },
    pout: { form: -0.7 },
    lip_stretch: { form: -0.45 },
    "happy:mouth": { form: 1, open: 0.7 },
    "sad:mouth": { form: -0.8 },
    "angry:mouth": { form: -0.9 },
    "surprised:mouth": { form: -0.4, open: 0.7 },
    blush: { cheek: 1 },
};

/** True when this look URL is an iki rig. */
export function isIkiLook(url) {
    return typeof url === "string" && IKI_LOOK_RE.test(url.split("#")[0].split("?")[0]);
}

/** An iki clip curve's value at t (s): its keys joined smoothly, holding at
 *  both ends. */
function curveAt(curve, t) {
    const k = curve.keys;
    if (t <= k[0][0]) return k[0][1];
    if (t >= k[k.length - 1][0]) return k[k.length - 1][1];
    let lo = 0, i = k.length - 1;       // a recording has thousands
    while (i - lo > 1) {
        const mid = (lo + i) >> 1;
        if (k[mid][0] < t) lo = mid; else i = mid;
    }
    const u = (t - k[lo][0]) / Math.max(1e-6, k[i][0] - k[lo][0]);
    return lerp(k[lo][1], k[i][1], curve.interpolation === "linear" ? u : u * u * (3 - 2 * u));
}

/** The loop a rig's maker named Idle (its clips one after another) as one
 *  clip, or null. */
function ownIdle(model) {
    const clips = model.loops?.Idle;
    if (!clips?.length) return null;
    let at = 0;
    const curves = new Map();
    for (const c of clips) {
        for (const { parameter, keys, interpolation } of c.curves) {
            if (!curves.has(parameter)) curves.set(parameter, { parameter, interpolation, keys: [] });
            curves.get(parameter).keys.push(...keys.map(([t, v]) => [t + at, v]));
        }
        at += c.duration;
    }
    return { duration: at, curves: [...curves.values()] };
}

/** The look-at's degrees, kept for the irises (VRMLookAt's applier). */
class IrisApplier {
    constructor() {
        this.yaw = 0;
        this.pitch = 0;
        // The renderer scales these by the look's eye movement tuning.
        this.rangeMapHorizontalInner = new VRMLookAtRangeMap(GAZE_YAW, 1);
        this.rangeMapHorizontalOuter = new VRMLookAtRangeMap(GAZE_YAW, 1);
        this.rangeMapVerticalDown = new VRMLookAtRangeMap(GAZE_PITCH, 1);
        this.rangeMapVerticalUp = new VRMLookAtRangeMap(GAZE_PITCH, 1);
    }

    applyYawPitch(yaw, pitch) {
        this.yaw = Math.sign(yaw) * this.rangeMapHorizontalOuter.map(Math.abs(yaw));
        this.pitch = Math.sign(pitch) * this.rangeMapVerticalUp.map(Math.abs(pitch));
    }
}

/** The VRM a rigged 2D look loads as. */
class IkiPuppet extends VRM {
    constructor(params, { model, player, card, camera, bust }) {
        super(params);
        this.isBust = bust;      // drawn to the waist, nothing below
        this.isPngLook = true;   // a flat card: no props in its hands (avatar_renderer.js)
        this.isRigLook = true;
        this.model = model;
        this.player = player;
        this.card = card;
        this.camera = camera;
        /** The look's settings, set by the renderer each frame:
         *  (id, default) → value (avatar_renderer.js poseTuning). */
        this.tuning = null;
        this.params = new Map(model.parameters.map((p) => [p.id, p]));
        this.rest = Object.fromEntries(model.parameters.map((p) =>
            [p.id, clamp(p.default ?? 0, p.min, p.max)]));
        this.pose = { ...this.rest };
        this.brush = 0;          // degrees of head movement only the physics sees (touch)
        this.brushTo = 0;
        this.taps = [];
        const read = (id) => (this.pose[id] ?? 0) + (id === "ParamAngleX" ? this.brush : 0);
        const sink = (id, v) => { this.pose[id] = v; };
        this.physics = [
            model.physics?.length && new PhysicsMotion(model.physics, model.parameters, read, sink),
            model.physicsChains?.length && new HairChainMotion(model.physicsChains, model.parameters, model.deformers || [], read, sink),
        ].filter(Boolean);
        this.driven = new Set(this.physics.flatMap((p) => p.drivenParameterIds));
        this.expressions = new Map((model.expressions || []).map((e) => [e.id, e]));
        // Drawn eyes: lower-case name → { id, at (0–1 faded in), blink (0–1
        // out of the way of one), shut, inside (drawn within the own eye) }.
        this.eyeSets = new Map(model.parameters.filter((p) => p.id.startsWith(EYE_SET))
            .map((p) => [p.id.slice(EYE_SET.length).toLowerCase(),
                { id: p.id, at: 0, blink: 0, shut: SHUT_EYES.test(p.id), inside: this._insideEyes(p.id) }]));
        this.motion = null;      // the motion playing: { clip, start, loop, stopAt }
        this.idleClip = ownIdle(model);     // stands on it, unless told otherwise
        this.idleStart = 0;
        this._idleUrl = null;
        this.clock = 0;
        this.talk = 0;           // 0–1 talking, smoothed
        this.idle = new RigIdle();
        this.arms = {};          // side → its drawing, worked out once (_armDrawing)
        this.cardMove = null;    // the whole picture turning (CARD_MOVES): { move, start }
        this.loose = this._looseParts();
        /** What the renderer's idle has this frame: { sig, gaze, speak, busy }
         *  (avatar_renderer.js _applyIdle), busy while a clip moves the body. */
        this.idleInput = null;
        this.clip = 1;           // 0 the drawn idle, 1 the skeleton
        this.face = this._faceShapes();
        this.scene.add(this.face);
        this._e = new THREE.Euler();
        this._q = new THREE.Quaternion();
        this._q2 = new THREE.Quaternion();
        this._v = new THREE.Vector3();
        this._cam = new THREE.Vector3();
        this._restHips = this.humanoid.getNormalizedBoneNode("hips").position.clone();
        this._cardY = card.position.y;
    }

    /** The shapes the face director finds on this look: an object carrying
     *  morph names and weights, as a mesh does, with nothing to draw. */
    _faceShapes() {
        const has = (id) => this.params.has(id);
        const names = [];
        for (const [name, c] of Object.entries(CHANNELS)) {
            if ((c.brows && has("ParamBrowLY")) || (c.lids && has("ParamEyeLOpen")) || (c.form && has("ParamMouthForm"))
                || (c.cheek && has("ParamCheek")) || this.eyeSets.has(c.eyes)) names.push(`iki:${name}`);
        }
        for (const id of this.expressions.keys()) names.push(`expression: ${id}`);
        for (const name of this.eyeSets.keys()) names.push(`eyes: ${name}`);
        const o = new THREE.Object3D();
        o.name = "IkiFace";
        o.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]));
        o.morphTargetInfluences = names.map(() => 0);
        return o;
    }

    /** Whether everything a drawn-eye parameter shows is masked by another
     *  part, so stays within the character's own eye. */
    _insideEyes(id) {
        const shown = this.model.parts.filter((p) => p.bindings?.some((b) => b.parameter === id));
        return shown.length > 0 && shown.every((p) => p.clip?.masks?.length);
    }

    /** Where the drawings are that the rig's physics moves, by themselves or
     *  through a deformer they hang on: hair, ribbons, a coat's hem. */
    _looseParts() {
        const uses = (o) => [...(o.bindings || []), ...(o.warps || []), ...(o.warp2d ? [o.warp2d] : [])]
            .some((b) => this.driven.has(b.parameter) || this.driven.has(b.parameterY));
        const deformers = new Map((this.model.deformers || []).map((d) => [d.id, d]));
        const hangs = (id) => {
            const d = deformers.get(id);
            return !!d && (uses(d) || hangs(d.parent));
        };
        return this.model.parts.filter((p) => uses(p) || hangs(p.deformer))
            .map((p) => ({ x: p.transform.x, y: p.transform.y, w: p.width, h: p.height }));
    }

    /** Standing on the idle made for drawings (rig_idle.js), rather than on
     *  the skeleton's, which still carries gestures and walks. */
    get drawnIdle() {
        return this.idleStyle !== "3d";
    }

    /** The look's choice of idle (pose_tuning `rig_idle`); without one, the
     *  clip it was given, or the calm one. */
    get idleStyle() {
        return this._tuned("rig_idle", "") || (this.idleClip ? "clip" : "calm");
    }

    /** The avatar's 2D idle, a motion file's URL, or null for the rig's own. */
    setIdleFile(url) {
        if (url === this._idleUrl) return;
        this._idleUrl = url;
        this.idleClip = ownIdle(this.model);
        this.idleStart = this.clock;
        if (!url) return;
        loadMotionFile(url).then((clip) => {
            if (this._idleUrl !== url) return;
            this.idleClip = clip;
            this.idleStart = this.clock;
        }).catch((e) => console.warn("[voice] 2D idle not loaded", e));
    }

    /** Where the idle clip has the rig now: { angles (RigIdle's `clip`), rest:
     *  {parameter: value} }, off the parameters' rest. */
    _idleClipNow() {
        const { duration, curves } = this.idleClip;
        const seam = Math.min(IDLE_SEAM_S, duration / 4);
        const loop = duration - seam;
        const since = this.clock - this.idleStart;
        const t = since % loop;
        const fade = Math.min(1, since / IDLE_IN_S);
        const out = { angles: {}, rest: {} };
        for (const c of curves) {
            const id = c.parameter;
            if (!this.params.has(id) || this.driven.has(id) || NOT_IDLE.test(id)) continue;
            // Past the first round, the start fades in over the end.
            let v = curveAt(c, t);
            if (since >= loop && t < seam) v = lerp(curveAt(c, loop + t), v, ease(t / seam));
            v = (v - this.rest[id]) * fade;
            if (IDLE_ANGLES[id]) out.angles[IDLE_ANGLES[id]] = v;
            else out.rest[id] = v;
        }
        return out;
    }

    /** The rig's motions, by name. */
    get motionNames() {
        return Object.keys(this.model.motions || {});
    }

    hasMotion(name) {
        return !!(this.model.motions?.[name] || CARD_MOVES[name]);
    }

    /** Play one of the rig's motions over the pose. Returns something with
     *  isRunning(), like a gesture's action, or null when it has none so
     *  named. */
    playMotion(name) {
        const clip = this.model.motions?.[name]?.[0];
        if (!clip && CARD_MOVES[name]) {
            const c = (this.cardMove = { move: CARD_MOVES[name], start: this.clock });
            return { isRunning: () => this.cardMove === c };
        }
        if (!clip) return null;
        return this._play(clip);
    }

    /** Play a Live2D motion file over the pose, once or (`loop`) until
     *  stopMotion. Returns as playMotion does. */
    async playFile(url, loop = false) {
        return this._play(await loadMotionFile(url), loop);
    }

    _play(clip, loop = false) {
        const m = (this.motion = { clip, start: this.clock, loop, stopAt: Infinity });
        return { isRunning: () => this.motion === m };
    }

    /** Fade the motion playing out. */
    stopMotion() {
        if (this.motion) this.motion.stopAt = Math.min(this.motion.stopAt, this.clock);
    }

    /** Show one of the rig's expressions for `seconds` (Tune model's ▶). */
    previewExpression(id, seconds = 2) {
        this.preview = this.expressions.has(id) ? { id, until: this.clock + seconds } : null;
    }

    update(delta) {
        super.update(delta);
        try {
            // The renderer frames them anew.
            if (this._syncFigure()) this.onFigure?.(this._standing());
            this._drive(Math.min(delta || 0, 0.1));
            this._fitScreen(delta || 0);
            for (const [id, v] of Object.entries(this.pose)) this.player.setParameter(id, v);
            this.player.renderFrame();
            this.card.material.map.needsUpdate = true;
        } catch (e) {
            // A frame of the card never takes the loop down.
            if (!this._warned) console.warn("[voice] iki look", e);
            this._warned = true;
        }
    }

    /** What of the card `cam` sees, in the model's units: { x0, x1, y0, y1 },
     *  or null when that can't be told (the card edge-on, or turning). */
    _seen(cam) {
        if (this.cardMove || !cam.isPerspectiveCamera) return null;
        const card = this.card;
        card.updateWorldMatrix(true, false);
        const eye = card.worldToLocal(cam.getWorldPosition(this._cam));
        const u = this.view.height / card.geometry.parameters.height;
        const out = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
        for (const [cx, cy] of SCREEN_CORNERS) {
            const at = card.worldToLocal(this._v.set(cx, cy, 0.5).unproject(cam));
            const t = eye.z / (eye.z - at.z);
            if (!(t > 0) || !Number.isFinite(t)) return null;
            const x = (eye.x + (at.x - eye.x) * t) * u;
            const y = (eye.y + (at.y - eye.y) * t) * u + this.view.y;
            out.x0 = Math.min(out.x0, x);
            out.x1 = Math.max(out.x1, x);
            out.y0 = Math.min(out.y0, y);
            out.y1 = Math.max(out.y1, y);
        }
        return out;
    }

    /** The drawing the top of the head is on, found once with everything at
     *  rest: the highest point over the middle of the eyes, not an ear or a
     *  stray lock beside it, no higher than anything is drawn. { part, at
     *  (its vertex), over (from there to the top), left, right (vertices
     *  that tell how far it is tilted), angle (at rest) }. */
    _findCrown() {
        const { eyes, model } = this;
        const parts = model.parts.filter((p) => {
            const alpha = (p.color?.[3] ?? 1) * (p.transform.opacity ?? 1);
            return alpha > 0.5 && !p.bindings?.some((b) => b.channel === "opacity");
        });
        let best = null;
        for (const [id, points] of landParts(model, this.rest, parts.map((p) => p.id))) {
            for (let i = 0; i < points.length; i += 2) {
                const y = points[i + 1];
                if (Math.abs(points[i]) < eyes.apart * CROWN_WIDE && y > eyes.y && y > (best?.y ?? -Infinity)) {
                    best = { part: id, at: i, y, points };
                }
            }
        }
        if (!best) return { part: null, y: model.canvas.height / 2 };
        const { points } = best;
        let left = 0, right = 0;
        for (let i = 0; i < points.length; i += 2) {
            if (points[i] < points[left]) left = i;
            if (points[i] > points[right]) right = i;
        }
        const drawn = this.player.getContentBounds?.();
        const top = drawn ? Math.min(best.y, drawn.y + drawn.height / 2) : best.y;
        return { ...best, points: null, over: top - best.y, left, right,
            angle: Math.atan2(points[right + 1] - points[left + 1], points[right] - points[left]) };
    }

    /** As PngPuppet's: the drawn head moves apart from the skeleton's. */
    headTop(position, quaternion) {
        const crown = (this._crown ||= this._findCrown());
        let x = 0, y = crown.y, tilt = 0;
        if (crown.part) {
            const p = landParts(this.model, this.pose, [crown.part]).get(crown.part);
            x = p[crown.at];
            y = p[crown.at + 1] + crown.over;
            tilt = Math.atan2(p[crown.right + 1] - p[crown.left + 1], p[crown.right] - p[crown.left]) - crown.angle;
        }
        const unit = this.card.geometry.parameters.height / this.view.height;
        this.card.updateWorldMatrix(true, false);
        this.card.localToWorld(position.set((x - this.view.x) * unit, (y - this.view.y) * unit, 0));
        this.card.getWorldQuaternion(quaternion).multiply(this._q.setFromAxisAngle(this._v.set(0, 0, 1), tilt));
    }

    /** Draw the part of the figure that is on screen, at the size it shows at:
     *  a close-up gets the textures' full detail even on a full-length
     *  drawing, and a small figure is not shrunk from a large one (which
     *  shimmers). `frame` is standRig's. */
    _fitScreen(dt, cam = this.camera) {
        if (!this.frame || !cam?.isPerspectiveCamera) return;
        const { x: vx, y: vy, width, height } = this.view;
        const all = { x0: vx - width / 2, x1: vx + width / 2, y0: vy - height / 2, y1: vy + height / 2 };
        if (this.isBust) all.y0 = Math.max(all.y0, this.waistY);
        const seen = this._seen(cam);
        const need = { ...all };
        let next = all;
        if (seen) {
            const padX = (seen.x1 - seen.x0) * WINDOW_PAD, padY = (seen.y1 - seen.y0) * WINDOW_PAD;
            need.x0 = clamp(seen.x0, all.x0, all.x1);
            need.x1 = clamp(seen.x1, all.x0, all.x1);
            need.y0 = clamp(seen.y0, all.y0, all.y1);
            need.y1 = clamp(seen.y1, all.y0, all.y1);
            if (need.x1 - need.x0 > 1 && need.y1 - need.y0 > 1) {
                next = {
                    x0: Math.max(all.x0, need.x0 - padX), x1: Math.min(all.x1, need.x1 + padX),
                    y0: Math.max(all.y0, need.y0 - padY), y1: Math.min(all.y1, need.y1 + padY),
                };
            }
        }
        const win = this.window;
        const covers = win.x0 <= need.x0 + 1 && win.x1 >= need.x1 - 1 && win.y0 <= need.y0 + 1 && win.y1 >= need.y1 - 1;
        // The canvas pixels to one of the model's units where it stands.
        const px = seen ? window.innerHeight * (window.devicePixelRatio || 1) / (seen.y1 - seen.y0) : this.drawScale;
        const want = clamp(px, DRAW_MIN, Math.min(DRAW_MAX, MAX_CANVAS / (next.x1 - next.x0), MAX_CANVAS / (next.y1 - next.y0)));
        const off = want / this.drawScale;
        // Held for a moment first, so a zoom redraws once, at its end; but
        // what comes into sight has to be there now.
        this._offFor = off > DRAW_STEP || off < 1 / DRAW_STEP ? (this._offFor || 0) + dt : 0;
        if (covers && this._offFor < 0.25) return;
        this._offFor = 0;
        this.frame(this.window = next, this.drawScale = want);
    }

    /** The figure's lowest and highest point standing at rest, whatever it is
     *  doing now: measured in the middle of a jump or a spin, the camera
     *  would keep that height for good. */
    _standing() {
        const { geometry } = this.card;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        return { bottom: this._cardY + min.y, top: this._cardY + max.y };
    }

    /** Whole figure or waist up, as the look is set (a full-length drawing
     *  only). True when that just changed. */
    _syncFigure() {
        if (!this.tall) return false;
        const waist = this._tuned("rig_figure", "whole") === "waist";
        if (waist === this.isBust) return false;
        this.isBust = waist;
        this.cutAt(waist);
        return true;
    }

    /** Another camera than the renderer's own (a portrait, a snapshot) may
     *  look at more of the figure than was drawn: draw it that, now. */
    _coverFor(cam) {
        if (cam === this.camera || !cam?.isPerspectiveCamera || cam.isArrayCamera) return;
        const before = this.window;
        this._fitScreen(0, cam);
        if (this.window === before) return;
        this.player.renderFrame();
        this.card.material.map.needsUpdate = true;
    }

    _set(id, v) {
        const p = this.params.get(id);
        if (p) this.pose[id] = clamp(v, p.min, p.max);
    }

    _tuned(id, dflt) {
        return this.tuning?.(id, dflt) ?? dflt;
    }

    /** One of the rig's expressions at weight w into the frame's sums. */
    _express(f, id, w) {
        for (const t of this.expressions.get(id)?.parameters || []) {
            const key = t.parameter;
            if (key.startsWith(EYE_SET)) {
                const name = key.slice(EYE_SET.length).toLowerCase();
                f.eyes[name] = Math.max(f.eyes[name] || 0, w);
            } else if (key === "ParamMouthOpenY") {
                f.open = Math.max(f.open, t.value * w);
            } else if (t.blend === "multiply") {
                f.mul[key] = (f.mul[key] ?? 1) * lerp(1, t.value, w);
            } else if (t.blend === "overwrite") {
                f.over[key] = [t.value, Math.max(w, f.over[key]?.[1] || 0)];
            } else {
                f.add[key] = (f.add[key] || 0) + t.value * w;
            }
        }
    }

    _drive(dt) {
        this.clock += dt;
        const val = (name) => this.expressionManager.getValue(name) || 0;
        const f = { add: {}, mul: {}, over: {}, eyes: {}, open: 0 };
        const add = (id, v) => { f.add[id] = (f.add[id] || 0) + v; };
        const lids = (k) => {
            f.mul.ParamEyeLOpen = (f.mul.ParamEyeLOpen ?? 1) * k;
            f.mul.ParamEyeROpen = (f.mul.ParamEyeROpen ?? 1) * k;
        };

        // ── The face: emotions, the director's channels, the look's own ──
        let felt = this.preview ? 1 : 0;       // the most of any feeling showing
        for (const [emotion, ids] of Object.entries(EMOTION_EXPRESSIONS)) {
            const w = Math.min(1, val(emotion) / EMOTION_FULL);
            if (w < 0.01) continue;
            felt = Math.max(felt, w);
            const own = this._tuned(`expression_${emotion}`, "");
            const id = this.expressions.has(own) ? own : ids.find((i) => this.expressions.has(i));
            if (id) this._express(f, id, w);
        }
        if (this.preview) {
            if (this.clock < this.preview.until) this._express(f, this.preview.id, 1);
            else this.preview = null;
        }
        const dict = this.face.morphTargetDictionary;
        for (const name in dict) {
            const w = this.face.morphTargetInfluences[dict[name]];
            if (w < 0.005) continue;
            // The brows stir a little with nothing felt.
            felt = Math.max(felt, name.includes("brow_") ? w - STIR : w);
            const [kind, own] = name.split(": ");
            if (kind === "expression") { this._express(f, own, w); continue; }
            if (kind === "eyes") { f.eyes[own] = Math.max(f.eyes[own] || 0, w); continue; }
            const c = CHANNELS[name.slice(4)];
            if (c.brows) {
                add("ParamBrowLY", c.brows[0] * w);
                add("ParamBrowRY", c.brows[0] * w);
                add("ParamBrowLAngle", c.brows[1] * w);
                add("ParamBrowRAngle", -c.brows[1] * w);
            }
            if (c.lids) lids(1 - c.lids * w);
            if (c.arch) {
                add("ParamEyeLSmile", c.arch * w);
                add("ParamEyeRSmile", c.arch * w);
            }
            if (c.form) add("ParamMouthForm", c.form * w);
            if (c.open) f.open = Math.max(f.open, c.open * w);
            if (c.cheek) add("ParamCheek", c.cheek * w);
            if (c.iris) add("ParamEyeBallForm", c.iris * w);
            if (c.eyes) f.eyes[c.eyes] = Math.max(f.eyes[c.eyes] || 0, w);
        }

        // ── Lids and drawn eyes ──
        const blink = val("blink");
        const shutL = Math.max(blink, val("blinkLeft"));
        const shutR = Math.max(blink, val("blinkRight"));
        // A wink is a smiling close.
        if (Math.abs(shutL - shutR) > 0.2) add(shutL > shutR ? "ParamEyeLSmile" : "ParamEyeRSmile", 1);
        const best = Object.entries(f.eyes).filter(([n, w]) => w >= EYES_ON && this.eyeSets.has(n))
            .sort((a, b) => b[1] - a[1])[0]?.[0];
        const lidsBusy = [...this.eyeSets.values()].some((s) => s.shut && s.at > 0);
        for (const [name, s] of this.eyeSets) {
            // Open ones wait for closed ones to be gone.
            const on = name === best && (s.shut || !lidsBusy);
            s.at = clamp(s.at + (on ? dt : -dt) / (s.shut ? EYES_SHUT_S : EYES_FADE_S), 0, 1);
            const shut = !s.shut && !s.inside && Math.max(shutL, shutR) >= EYES_BLINK;
            s.blink = clamp(s.blink + (shut ? dt : -dt) / EYES_SWAP_S, 0, 1);
            // Closed ones wait for the lids to come down: faded in over an
            // open eye, or slowly over a shut one, there are two of each lid.
            if (s.shut && s.at > 0) lids(1 - ease(s.at / LIDS_FIRST));
        }

        // ── The mouth: speech first, an expression's opening in silence ──
        let open = 0, form = 0, sum = 0;
        for (const [name, [o, spread]] of Object.entries(VISEMES)) {
            const v = val(name);
            open += v * o;
            form += v * spread;
            sum += v;
        }
        this.talk += (Math.min(1, sum * 4) - this.talk) * (1 - Math.exp(-dt / 0.12));
        open = Math.max(Math.min(1, open), f.open * (1 - this.talk));

        // ── The body, off the normalized skeleton ──
        const h = this.humanoid;
        const node = (n) => h.getNormalizedBoneNode(n);
        const turn = (names) => {
            this._q.identity();
            for (const n of names) this._q.multiply(node(n).quaternion);
            return this._e.setFromQuaternion(this._q, "YXZ");
        };
        const t = turn(["spine", "chest", "upperChest"]);
        const torso = { yaw: t.y * DEG, pitch: t.x * DEG, roll: t.z * DEG };
        const n = turn(["spine", "chest", "upperChest", "neck", "head"]);
        const head = { yaw: n.y * DEG, pitch: n.x * DEG, roll: n.z * DEG };
        const hq = this._e.setFromQuaternion(node("hips").quaternion, "YXZ");
        // A turn on the spot goes round: the sine keeps it from snapping.
        const hips = { yaw: Math.sin(hq.y) * 30, pitch: hq.x * DEG, roll: hq.z * DEG };

        // Facing the camera about the vertical only, like a PNG look.
        this.scene.updateMatrixWorld(true);
        const card = this.card;
        let away = 0;
        if (this.camera) {
            card.getWorldPosition(this._v);
            this.camera.getWorldPosition(this._cam);
            const yaw = Math.atan2(this._cam.x - this._v.x, this._cam.z - this._v.z);
            this.scene.getWorldQuaternion(this._q2);
            const facing = this._e.setFromQuaternion(this._q2, "YXZ").y;
            away = Math.sin(facing - yaw) * DEG * VIEW_TURN;
            this._q.setFromEuler(this._e.set(0, yaw, 0));
            card.quaternion.copy(this._q2.invert().multiply(this._q));
        }
        away = clamp(away, -VIEW_TURN_MAX, VIEW_TURN_MAX);
        const at = node("hips").position;
        // A bow or a crouch is in the hips: a bust would sink out of sight
        // with nothing below it to bend.
        const drop = Math.max(at.y - this._restHips.y, this.isBust ? -BUST_DROP : -Infinity);
        card.position.set(at.x - this._restHips.x, this._cardY + drop, at.z - this._restHips.z);

        const kHead = this._tuned("rig_head", 1);
        const kBody = this._tuned("rig_body", 1);
        const next = { ...this.rest };
        // A calm breath (about 14 a minute, the inhale the quicker part)
        // and a slow drift for the hair to answer.
        const phase = (this.clock / 4.3) % 1;
        next.ParamBreath = phase < 0.4 ? 0.5 - 0.5 * Math.cos(Math.PI * phase / 0.4)
            : 0.5 + 0.5 * Math.cos(Math.PI * (phase - 0.4) / 0.6);
        next.ParamAmbientSway = 0.6 * Math.sin(this.clock * 0.53) + 0.4 * Math.sin(this.clock * 0.91 + 1.7);
        // The drawn idle, and the skeleton as far as a clip has the body.
        const feed = this.drawnIdle ? this.idleInput : null;
        this.clip += ((feed && !feed.busy ? 0 : 1) - this.clip) * (1 - Math.exp(-dt / CLIP_S));
        const clip = this.clip;
        const style = this.idleStyle;
        const stand = style === "clip" ? this._idleClipNow() : null;
        const own = this.idle.update(dt, feed?.sig, feed?.gaze || NO_GAZE, feed?.speak || 0, next.ParamBreath,
            style, stand?.angles, felt);
        const still = 1 - clip * (1 - LIVELY_UNDER * this.idle.live);     // of the drawn idle's
        const bone = { yaw: head.yaw + hips.yaw, pitch: head.pitch + hips.pitch };
        for (const part of [head, torso, hips]) for (const axis in part) part[axis] *= clip;
        card.position.lerp(this._v.set(0, this._cardY, 0), 1 - clip);
        const lean = own.shiftX * still * SHIFT_X / this.stands.eyes;
        const taller = own.shiftY * still * SHIFT_Y / this.stands.eyes;
        card.quaternion.multiply(this._q.setFromAxisAngle(this._v.set(0, 0, 1), -lean));
        card.scale.y = 1 + taller;
        // About where they stand, `down` (a minus) from the card's middle.
        card.position.y += this.stands.down * (1 - Math.cos(lean) * (1 + taller));
        this._v.set(-this.stands.down * (1 + taller) * Math.sin(lean), 0, 0).applyQuaternion(card.quaternion);
        card.position.x += this._v.x;
        card.position.z += this._v.z;
        const cm = this.cardMove;
        if (cm) {
            const { keys, axis, hop } = cm.move;
            const at = this.clock - cm.start;
            const end = keys[keys.length - 1][0];
            if (at >= end) {
                this.cardMove = null;
            } else {
                const angle = curveAt({ keys }, at) / DEG;
                this._e.set(axis === "x" ? angle : 0, 0, axis === "z" ? angle : 0, "XYZ");
                card.quaternion.multiply(this._q.setFromEuler(this._e));
                this._e.order = "YXZ";
                card.position.y += hop * 4 * (at / end) * (1 - at / end);
                // About the middle of what shows of them.
                this._v.set(0, this.middle, 0).applyQuaternion(this._q);
                card.position.y += this.middle - this._v.y;
                card.position.x -= this._v.x;
                card.position.z -= this._v.z;
            }
        }
        // Model +Z faces the viewer: a turn to +X is a turn to the viewer's
        // right for both; a nod down is ParamAngleY's minus; a tilt is
        // clockwise-positive on the rig, the other way on the bones.
        next.ParamAngleX = (head.yaw + hips.yaw + own.x * still) * kHead + away;
        next.ParamAngleY = (own.y * still - head.pitch - hips.pitch) * kHead;
        next.ParamAngleZ = (own.z * still - head.roll - hips.roll) * kHead;
        next.ParamBodyAngleX = (torso.yaw + hips.yaw * 0.5 + away * 0.4 + own.bodyX * still) * kBody;
        next.ParamBodyAngleY = (own.bodyY * still - torso.pitch - hips.pitch) * kBody;
        next.ParamBodyAngleZ = (own.bodyZ * still - torso.roll - hips.roll) * kBody;
        // The look-at is measured from the skeleton's head; where the drawn
        // one is turned otherwise, the eyes make up the difference.
        next.ParamEyeBallX = this.lookAt.applier.yaw + own.look * 2 * (1 - clip) - (own.x * still - bone.yaw * (1 - clip)) * kHead / GAZE_YAW;
        next.ParamEyeBallY = -this.lookAt.applier.pitch - (own.y * still + bone.pitch * (1 - clip)) * kHead / GAZE_PITCH;
        for (const [side, L] of [["left", "L"], ["right", "R"]]) {
            this._arm(next, node, side, L, kBody, dt);
            for (const [id, v] of [[`ParamArm${L}`, own[`arm${L}`] * kBody], [`ParamElbow${L}`, own.elbow * kBody],
                [`ParamArmPose${L}`, 0], [`ParamArmFront${L}`, 0]]) {
                if (id in next) next[id] = lerp(v, next[id], clip);
            }
        }
        for (const [id, v] of Object.entries(stand?.rest || {})) next[id] = (next[id] ?? 0) + v * (1 - clip);
        next.ParamMouthOpenY = open;
        next.ParamMouthForm = (next.ParamMouthForm || 0) + form + (feed ? own.mouth : 0);

        // The rig's own motion on top, eased at both ends.
        const m = this.motion;
        if (m) {
            const since = this.clock - m.start;
            const { clip } = m;
            const stopping = (this.clock - m.stopAt) / STOP_S;
            if (stopping >= 1 || (!m.loop && since >= clip.duration)) {
                this.motion = null;
            } else {
                const at = m.loop ? since % clip.duration : since;
                const fade = Math.min(0.2, clip.duration / 4);
                const w = clamp(Math.min(since / Math.max(1e-3, clip.fadeIn ?? fade), 1 - stopping,
                    m.loop ? 1 : (clip.duration - at) / Math.max(1e-3, clip.fadeOut ?? fade)), 0, 1);
                for (const c of clip.curves) {
                    const id = c.parameter;
                    if (!(id in this.rest)) continue;      // a file made on another model
                    // The voice has the mouth while there is one.
                    const share = id === "ParamMouthOpenY" ? w * (1 - this.talk) : w;
                    next[id] = (next[id] ?? 0) + (curveAt(c, at) - this.rest[id]) * share;
                }
            }
        }

        for (const [id, v] of Object.entries(f.add)) next[id] = (next[id] ?? 0) + v;
        for (const [id, k] of Object.entries(f.mul)) next[id] = (next[id] ?? 0) * k;
        for (const [id, [v, w]] of Object.entries(f.over)) next[id] = lerp(next[id] ?? 0, v, w);
        // A heart or a star in the eye is seen whole: only a blink comes down
        // over it, not a smile's lids.
        const wide = Math.max(0, ...[...this.eyeSets.values()].filter((x) => x.inside).map((x) => ease(x.at)));
        const lidOf = (v = 1) => lerp(v, Math.max(v, 1), wide);
        next.ParamEyeLOpen = lidOf(next.ParamEyeLOpen) * (1 - shutL);
        next.ParamEyeROpen = lidOf(next.ParamEyeROpen) * (1 - shutR);
        const { lids: squint = 0, ...tapped } = this._tapped();
        for (const id in tapped) if (id in next) next[id] += tapped[id];
        next.ParamEyeLOpen *= 1 - Math.min(squint, 0.8);
        next.ParamEyeROpen *= 1 - Math.min(squint, 0.8);
        let covered = 0, replaced = 0;
        for (const s of this.eyeSets.values()) {
            next[s.id] = ease(s.shut ? (s.at - LIDS_FIRST) / (1 - LIDS_FIRST) : s.at) * (1 - s.blink);
            if (s.inside) replaced = Math.max(replaced, next[s.id]);
            else covered = Math.max(covered, next[s.id]);
        }
        const under = (over) => 1 - ease((over - EYES_COVER) / (1 - EYES_COVER));
        if ("ParamEyesOwn" in next) next.ParamEyesOwn = under(covered);
        if ("ParamIrisOwn" in next) next.ParamIrisOwn = under(replaced);
        // A heart's two beats and its rest; a slow turn.
        const beat = (this.clock * EYE_BEATS_S) % 1;
        next.ParamEyeBeat = Math.max(bump(beat / 0.28), 0.6 * bump((beat - 0.24) / 0.3));
        next.ParamEyeSpin = ((this.clock * EYE_TURNS_S) % 1) * 360 - 180;
        for (const id in next) if (!this.driven.has(id)) this._set(id, next[id]);

        // Hair and ribbons, on the pose just made.
        this.brush += (this.brushTo - this.brush) * (1 - Math.exp(-dt * BRUSH_RATE));
        this.brushTo = 0;
        for (const p of this.physics) p.update(this.clock * 1000);
    }

    /** Where one arm's joints are in the drawing, for _reach: null on a rig
     *  whose raised forearm only rocks a little (iki's own ±15°) or isn't
     *  drawn. Lengths in the model's units, x outward from the shoulder. */
    _armDrawing(L) {
        const pivot = (id) => this.model.deformers?.find((d) => d.id === id)?.pivot;
        const S = pivot(`armDeformer_${L}`);
        const E = pivot(`armPoseDeformer_${L}`);
        const hand = this.model.parts.find((p) => p.id === `forearm_pose_${L}`);
        const angle = this.params.get(`ParamArmPoseAngle${L}`);
        if (!S || !E || !hand || !angle || angle.max - angle.min < 180) return null;
        const out = Math.sign(S.x) || 1;
        const top = hand.transform.y + hand.height / 2 - E.y;
        return {
            x: (E.x - S.x) * out, y: E.y - S.y, upper: Math.hypot(E.x - S.x, E.y - S.y),
            palm: top * PALM, wide: Math.abs(S.x), front: this.params.has(`ParamArmFront${L}`), up: 0, art: null,
        };
    }

    /** One arm, off the bones. A rig drawn with forearms that go anywhere
     *  gets its hand to where the VRM's is (_reach); any other gets how far
     *  the arm is raised to its side and its elbow bent, in the rig's
     *  ranges, with the raised forearm swapped in while the hand is up. */
    _arm(next, node, side, L, gain, dt) {
        const p = this.params.get(`ParamArm${L}`);
        if (!p) return;
        const out = side === "left" ? 1 : -1;   // the T-pose arm's direction
        this._q.copy(node(`${side}Shoulder`).quaternion).multiply(node(`${side}UpperArm`).quaternion);
        const u = this._v.set(out, 0, 0).applyQuaternion(this._q);
        const upper = { x: u.x * out, y: u.y };
        const raised = Math.atan2(upper.x, -upper.y) * DEG;
        this._q.multiply(node(`${side}LowerArm`).quaternion);
        const f = this._v.set(out, 0, 0).applyQuaternion(this._q);
        const lower = { x: f.x * out, y: f.y };
        const drawing = (this.arms[L] ??= { at: this._armDrawing(L) }).at;
        if (drawing) {
            this._reach(next, L, p, drawing, upper, lower, dt);
            return;
        }
        const up = raised - ARM_HANG;
        next[`ParamArm${L}`] = (p.max < ARM_FULL ? up * p.max / ARM_FULL : up) * gain;
        next[`ParamElbow${L}`] = raised - Math.atan2(lower.x, -lower.y) * DEG;   // + bends toward the body
        if (this.params.has(`ParamArmPose${L}`)) {
            const hand = clamp((lower.y - 0.2) / 0.3, 0, 1);
            next[`ParamArmPose${L}`] = hand;
            next[`ParamArmPoseAngle${L}`] = lower.x * 45;
        }
    }

    /**
     * The drawn hand to where the VRM's hand is, seen from the front.
     *
     * The upper arm takes the bones' direction. The forearm is then aimed
     * from the drawn elbow at the hand's place, and drawn shorter when that
     * is nearer than it is long: an arm coming toward the viewer. So two
     * hands that meet in 3D meet here, whatever the two builds' proportions.
     *
     * `upper` and `lower` are the bones' directions, x outward, y up.
     */
    _reach(next, L, p, at, upper, lower, dt) {
        // A direction pointing at the viewer says little about its angle.
        const flat = Math.min(1, Math.hypot(upper.x, upper.y) / 0.5);
        const raise = clamp((Math.atan2(upper.x, -upper.y) * DEG - ARM_HANG) * flat, p.min, p.max);
        const a = raise / DEG;
        const elbow = { x: at.x * Math.cos(a) - at.y * Math.sin(a), y: at.x * Math.sin(a) + at.y * Math.cos(a) };
        const size = (at.upper + at.palm) / (BONE_UPPER + BONE_LOWER);
        const hx = upper.x * BONE_UPPER + lower.x * BONE_LOWER;
        const hy = upper.y * BONE_UPPER + lower.y * BONE_LOWER;
        // Inward by the shoulders' width, so the middle is the middle.
        const x = hx * (hx < 0 ? at.wide / BONE_WIDE : size) - elbow.x;
        const y = hy * size - elbow.y;
        const aim = Math.atan2(x, y) * DEG;                 // from straight up, + outward
        const off = 180 - Math.abs(aim);                    // from hanging down
        const bent = Math.acos(clamp((upper.x * lower.x + upper.y * lower.y)
            / Math.max(1e-3, Math.hypot(upper.x, upper.y) * Math.hypot(lower.x, lower.y)), -1, 1)) * DEG;
        // Hanging, the sleeve as drawn; lifted past HAND_SHOWS, a forearm
        // with its hand, the palm outward and the back of it inward. Each
        // choice holds a little past where it was made.
        const keeps = at.art ? HAND_KEEPS : 0;
        const shows = (off > HAND_SHOWS - keeps && bent > 20) || raise > CUFF_SHOWS - keeps;
        at.art = !shows ? null : at.front && aim < (at.art === "front" ? HAND_KEEPS : -HAND_KEEPS) ? "front" : "pose";
        const step = dt / HAND_SWAP_S;
        at.pose = clamp((at.pose || 0) + (at.art === "pose" ? step : -step), 0, 1);
        at.turn = clamp((at.turn || 0) + (at.art === "front" ? step : -step), 0, 1);
        next[`ParamArm${L}`] = raise;
        next[`ParamElbow${L}`] = clamp(Math.min(off, 40) * (aim < 0 ? 1 : -0.25), -10, 40);
        next[`ParamArmPose${L}`] = at.pose;
        next[`ParamArmFront${L}`] = at.turn;
        // Its deformer hangs from the upper arm's, whose turn comes off. At
        // rest with no hand showing: the rig's own wave starts from there.
        const seen = at.pose > 0 || at.turn > 0;
        next[`ParamArmPoseAngle${L}`] = seen ? aim + raise : 0;
        next[`ParamForearm${L}`] = seen ? clamp(Math.hypot(x, y) / at.palm, FOREARM_SHORT, 1) : 1;
    }

    /** The pointer brushing past, or tapping them (avatar_renderer.js
     *  _updateCursorTouch). `at` and `vel` are in the scene. Whatever hangs
     *  loose is moved by the rig's own physics, which is told of a head
     *  movement nobody sees (`brush`); a tap moves the head itself. */
    touch(at, vel, tap) {
        const here = this.card.worldToLocal(this._v.copy(at));
        const u = this.view.height / this.card.geometry.parameters.height;     // the model's units to a metre
        const x = here.x * u;
        const y = here.y * u + this.view.y;
        const near = Math.max(0, ...this.loose.map((b) =>
            1 - Math.max(Math.abs(x - b.x) - b.w / 2, Math.abs(y - b.y) - b.h / 2, 0) / BRUSH_NEAR));
        this.brushTo = clamp(vel.x * BRUSH_GAIN, -BRUSH_MAX, BRUSH_MAX) * near;
        if (!tap || Math.abs(x) > this.model.canvas.width / 2) return;
        const kind = y > this.eyes.y - this.eyes.apart * CHIN_BELOW_EYES ? TAPS.head : TAPS.body;
        this.taps = [...this.taps.slice(-7), { kind, side: clamp(x / (this.eyes.apart * 1.2), -1, 1), start: this.clock }];
    }

    /** What the last taps add to the pose now, by parameter. */
    _tapped() {
        const sum = {};
        this.taps = this.taps.filter((t) => this.clock - t.start < t.kind.decay * 6);
        for (const { kind, side, start } of this.taps) {
            const at = this.clock - start;
            const w = at < TAP_ATTACK ? Math.sin(at / TAP_ATTACK * Math.PI / 2) : Math.exp((TAP_ATTACK - at) / kind.decay);
            for (const [id, v] of Object.entries(kind.to)) sum[id] = (sum[id] || 0) + v * w;
            for (const [id, v] of Object.entries(kind.aside)) sum[id] = (sum[id] || 0) + v * side * w;
        }
        for (const id in sum) sum[id] = clamp(sum[id], -TAP_MAX, TAP_MAX);
        return sum;
    }
}

/** Load an iki look (loadPngLook's twin). */
export async function loadIkiLook(url, camera) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Iki look fetch failed (${res.status}): ${url}`);
    const model = loadIkiModel(await res.text());
    return standRig(model, camera, url.split("/").pop(), async (canvas, view) => {
        const player = new RigPlayer(canvas);
        const loaded = await player.load(model);
        if (loaded.failedTextures?.length) console.warn("[voice] iki look textures failed", loaded.failedTextures);
        player.setView(view);
        return player;
    });
}

/** How far one side's arm can get, on a rig whose raised forearm goes anywhere
 *  (IkiPuppet._reach): its shoulder, x outward, and the `length` from there to
 *  the fingertips. Null on any other. */
function armReach(model, side) {
    const pivot = (id) => model.deformers?.find((d) => d.id === id)?.pivot;
    const S = pivot(`armDeformer_${side}`);
    const E = pivot(`armPoseDeformer_${side}`);
    const hand = model.parts.find((p) => p.id === `forearm_pose_${side}`);
    if (!S || !E || !hand || !(model.parameters.find((p) => p.id === `ParamArm${side}`)?.max > 60)) return null;
    return {
        x: Math.abs(S.x), y: S.y,
        length: Math.hypot(E.x - S.x, E.y - S.y) + hand.transform.y + hand.height / 2 - E.y,
    };
}

/**
 * Stand a rig in the scene: the gltf-shaped object the VRM loaders return
 * ({scene, userData: {vrm}, animations}).
 *
 * `model` is an iki model, or what another engine's rig would look like as
 * one: canvas, parameters, expressions, motions, and the irises among its
 * parts. `open(canvas, view)` gives the engine that draws
 * it: { setParameter(id, value), renderFrame(), destroy() }.
 */
export async function standRig(model, camera, name, open) {
    const { width: W, height: H } = model.canvas;

    // The picture's framing, in the model's units (its centre, +y up): the
    // drawing, and room for what moves out of it.
    const full = H / W > FULL_BODY_ASPECT;
    const cut = full ? 0 : BUST_CUT * H;
    const reach = ["L", "R"].map((side) => armReach(model, side)).filter(Boolean);
    const wide = Math.max(W * (0.5 + PAD_X), ...reach.map((a) => a.x + a.length + PAD_ARMS));
    const top = Math.max(H * (0.5 + PAD_TOP), ...reach.map((a) => a.y + a.length + PAD_ARMS));
    const bottom = -H / 2 + cut;
    const view = { x: 0, y: (top + bottom) / 2, width: 2 * wide, height: top - bottom };

    // Drawn off the page: the player sizes its canvas from its layout, which
    // one that is never on the page doesn't have.
    const canvas = document.createElement("canvas");
    let scale = Math.min(1, MAX_CANVAS / Math.max(view.width, view.height));
    let shown = view;       // the part of the view that is drawn (IkiPuppet._fitScreen)
    for (const [key, size] of [["clientWidth", () => shown.width], ["clientHeight", () => shown.height]]) {
        Object.defineProperty(canvas, key, { get: () => Math.round(size() * scale) / (window.devicePixelRatio || 1) });
    }
    const player = await open(canvas, view);
    player.renderFrame();

    // Sized and placed by the eyes, where the skeleton's are.
    const iris = (side) => model.parts.find((p) => p.id === `iris_${side}` || p.id === `eye_${side}`)?.transform;
    const [l, r] = [iris("L"), iris("R")];
    const eyeY = l && r ? (l.y + r.y) / 2 : H * 0.2;
    const apart = l && r ? Math.abs(l.x - r.x) : W * 0.17;
    const unit = full ? EYE_Y / (eyeY + H / 2) : EYE_DISTANCE / apart;

    const map = new THREE.CanvasTexture(canvas);
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    // The canvas is premultiplied: kept so through the filtering, then taken
    // apart in the shader, or every soft edge picks up a dark rim.
    map.premultiplyAlpha = true;
    map.colorSpace = THREE.NoColorSpace;
    const material = new THREE.MeshBasicMaterial({
        map, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide, toneMapped: false,
    });
    // Where on the card the drawn part starts, and its size; and where a
    // figure cut at the waist ends, and how far up it fades.
    const slice = { value: new THREE.Vector4(0, 0, 1, 1) };
    const edge = { value: new THREE.Vector2(-1, 0.5) };
    material.onBeforeCompile = (shader) => {
        shader.uniforms.ikiSlice = slice;
        shader.uniforms.ikiEdge = edge;
        shader.fragmentShader = "uniform vec4 ikiSlice;\nuniform vec2 ikiEdge;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
            vec2 ikiUv = ( vMapUv - ikiSlice.xy ) / ikiSlice.zw;
            if ( ikiUv.x < 0.0 || ikiUv.x > 1.0 || ikiUv.y < 0.0 || ikiUv.y > 1.0 ) discard;
            vec4 iki = texture2D( map, ikiUv );
            iki.rgb /= max( iki.a, 0.001 );
            iki.rgb = mix( pow( ( iki.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), iki.rgb / 12.92, vec3( lessThanEqual( iki.rgb, vec3( 0.04045 ) ) ) );
            iki.a *= smoothstep( ikiEdge.x, ikiEdge.x + ikiEdge.y, vMapUv.y );
            diffuseColor *= iki;`);
    };
    material.customProgramCacheKey = () => "iki";

    const scene = new THREE.Group();
    scene.name = "IkiLook";
    const geometry = new THREE.PlaneGeometry(view.width * unit, view.height * unit);
    const card = new THREE.Mesh(geometry, material);
    card.name = "IkiLook_card";
    // The figure's own top and bottom, not the padding: the renderer frames
    // the model by its box, and a card is centred on its middle.
    card.position.y = EYE_Y + (view.y - eyeY) * unit;
    scene.add(card);
    const waistY = Math.max(bottom, eyeY - Math.min(WAIST_BELOW_EYES * apart, WAIST_MOST * H));
    let lowest = bottom;
    geometry.computeBoundingBox = () => {
        // Asked for by the renderer as it frames a new look: the figure has to
        // be the one its settings want by then.
        vrm._syncFigure();
        geometry.boundingBox = new THREE.Box3(
            new THREE.Vector3(-W / 2 * unit, (lowest - view.y) * unit, 0),
            new THREE.Vector3(W / 2 * unit, (H / 2 - view.y) * unit, 0));
    };

    const { humanoid, expressionManager } = puppetRig(scene);
    const vrm = new IkiPuppet({
        scene,
        humanoid,
        expressionManager,
        lookAt: new VRMLookAt(humanoid, new IrisApplier()),
        meta: { metaVersion: "1", name: name },
    }, { model, player, card, camera, bust: !full });
    vrm.drawScale = scale;
    vrm.view = view;
    vrm.eyes = { y: eyeY, apart };
    vrm.stands = { down: (bottom - view.y) * unit, eyes: (eyeY - bottom) * unit };
    vrm.tall = full;
    vrm.waistY = full ? waistY : bottom;
    vrm.window = { x0: -view.width / 2, x1: view.width / 2, y0: bottom, y1: top };
    vrm.frame = ({ x0, x1, y0, y1 }, to) => {
        scale = to;
        shown = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: x1 - x0, height: y1 - y0 };
        player.setView(shown);
        slice.value.set(x0 / view.width + 0.5, (y0 - bottom) / view.height,
            shown.width / view.width, shown.height / view.height);
        map.dispose();      // a texture keeps the size it was made at
    };
    vrm.cutAt = (waist) => {
        lowest = waist ? vrm.waistY : bottom;
        if (waist) edge.value.set((lowest - bottom) / view.height, BUST_FADE * (top - lowest) / view.height);
        else edge.value.set(-1, 0.5);
        vrm.middle = ((lowest + H / 2) / 2 - view.y) * unit;
        geometry.boundingBox = null;
    };
    vrm.cutAt(!full);
    card.onBeforeRender = (_renderer, _scene, cam) => vrm._coverFor(cam);
    // Unloading disposes the card like any mesh; the player's own WebGL
    // context goes with it (a browser keeps only so many).
    geometry.addEventListener("dispose", () => {
        map.dispose();
        player.destroy();
        canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    scene.updateMatrixWorld(true);
    return { scene, userData: { vrm }, animations: [] };
}
