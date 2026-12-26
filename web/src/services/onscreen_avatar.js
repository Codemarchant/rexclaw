// Copyright 2026 Codemarchant
/**
 * You, on screen with your companion: a small avatar sitting on their head,
 * or standing in the scene with them, that moves with your own face. Basic VTubing.
 *
 * It is an actor like a call peer (avatar_renderer.js _makePeerActor), so it
 * loads, idles, blinks and springs as they do, from any look: a VRM, a
 * rigged 2D character or a picture. It is never one of the peers, though:
 * nobody talks through it, looks at it or lays it out. In the scene it is
 * moved as one, though: dragged, turned, resized and walked about.
 *
 * Each frame your tracked face (face_tracking.js, through face_solver.js)
 * goes onto that idling actor: the head's turn on the neck and torso, the
 * look on the eyes, the brows and smile through the face director's
 * channels, and the mouth. While nothing tracks you it goes back to idling,
 * its mouth on your microphone in a call, blended at both ends.
 *
 * Head and face only: arms and body are the idle's.
 */
import * as THREE from "three";
import { rpc } from "../lib/rpc";
import { loadOnscreenPrefs, onOnscreenPrefsChange, saveOnscreenPrefs } from "../lib/onscreen_prefs";
import { FaceSolver, neutralOf } from "./face_solver";
import { faceTracking } from "./face_tracking";
import { lipsync } from "./lipsync_service";
import { applyEyelids, restoreSpringRest, takeSpringRest } from "./vrm_extras";

// Everything here not said otherwise is a design choice, by eye.

// How tall one sits on a head (m, from its seat to the top of its hair):
// about as tall as the head under it.
const SITTING = 0.26;
// How far it sinks into the hair, as a share of that. A flat picture goes
// deeper: its lower edge is cut, and the hair covers it.
const SINK = 0.05;
const SINK_CARD = 0.16;
// Beside them: this far over (avatar_renderer.js CALL_SPACING_X), turned in a little.
const ASIDE = 1.1;
const ASIDE_YAW = 12 * Math.PI / 180;

// A tracked frame older than this is a face lost.
const FRESH_MS = 500;
const TAKE_S = 0.25;       // easing onto the tracking …
const LOSE_S = 0.6;        // … and back to idling
const MOUTH_S = 0.12;      // the mouth from the camera to the microphone

// Your head's turn, shared out: the torso's part of it, and the neck's of
// the rest (idle_motion.js DIRECTOR_NECK_SHARE).
const TORSO_SHARE = 0.25;
const NECK_SHARE = 0.5;
const TORSO = ["spine", "chest", "upperChest"];

// The seat's spring: it lags a turn or a hop under it, overshoots a little
// and settles (frequency Hz, damping ratio).
const SPRING_HZ = 3.2;
const SPRING_DAMP = 0.45;
const SNAP_M = 0.4;        // a scene change, not a step: no swinging across the room
const ASIDE_FOLLOW = 5;    // 1/s

// Sitting cross-legged, radians: the thighs' lift and spread, the shins'
// turn inward and fold.
const SIT = { lift: 1.4, spread: 0.95, twist: 1.35, fold: 2.15, armPitch: 0.55, elbow: 1.0 };
// The seat is this far under the hip joints, in thighs' lengths.
const SEAT_BELOW = 0.2;

// Without a resting face of yours on file, the first calm second is taken.
const NEUTRAL_MS = 1000;

// A model with at least this many of ARKit's 52 shapes is made for tracking
// ("perfect sync"; likeness PERFECT_SYNC_MIN_MATCHES): it gets them as they are.
const PERFECT_SYNC = 26;
const LIDS = /^eye(Blink|Look)/;
const MOUTH = /^(jaw|tongue|mouth(?!Smile|Frown))/;

const VOWELS = ["aa", "ih", "ou", "ee", "oh"];
const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const HALF_TURN = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
const lerp = (a, b, t) => a + (b - a) * t;
const toward = (v, to, dt, s) => (to > v ? Math.min(to, v + dt / s) : Math.max(to, v - dt / s));

/** The top of a VRM's hair over the middle of its head, in its (normalized)
 *  head bone's frame. The head's drawn points now, in 2 cm squares seen from
 *  above: the middle one of the squares' highest, which a parting, an ahoge
 *  or a pair of ears doesn't move. */
function crownOf(vrm) {
    const head = vrm.humanoid?.getNormalizedBoneNode("head");
    if (!head) return null;
    vrm.scene.updateMatrixWorld(true);
    const inv = head.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    const tops = new Map();
    vrm.scene.traverseVisible((o) => {
        const count = o.isMesh && o.geometry?.attributes?.position?.count;
        if (!count) return;
        const step = Math.max(1, Math.floor(count / 15000));
        for (let i = 0; i < count; i += step) {
            o.getVertexPosition(i, v);
            v.applyMatrix4(o.matrixWorld).applyMatrix4(inv);
            if (v.y <= 0 || Math.abs(v.x) > 0.07 || Math.abs(v.z) > 0.07) continue;
            const key = `${Math.round(v.x / 0.02)},${Math.round(v.z / 0.02)}`;
            tops.set(key, Math.max(tops.get(key) || 0, v.y));
        }
    });
    if (!tops.size) return new THREE.Vector3(0, 0.2, 0);
    const heights = [...tops.values()].sort((a, b) => a - b);
    return new THREE.Vector3(0, heights[Math.floor(heights.length / 2)], 0);
}

/** A model's own names for ARKit's shapes, when it has enough of them:
 *  { expressions: {shape: name}, morphs: {shape: name} }, or null. */
function perfectSync(vrm, morphs) {
    const plain = (name) => name.toLowerCase().replace(/[_.\-\s]l$/, "left").replace(/[_.\-\s]r$/, "right")
        .replace(/[_.\-\s]/g, "");
    const expressions = new Map((vrm.expressionManager?.expressions || []).map((e) => [plain(e.expressionName), e.expressionName]));
    const shapes = new Map(Object.keys(morphs).map((m) => [plain(m), m]));
    const find = (from) => (shape) => from.get(shape.toLowerCase());
    return { expression: find(expressions), morph: find(shapes) };
}

export class OnscreenAvatar {
    /** `renderer` is the avatar renderer, whose companion this sits on. */
    constructor(renderer) {
        this.r = renderer;
        this.payload = null;
        this.prefs = loadOnscreenPrefs();
        this.actor = null;
        this._headroom = 0;      // see headroom
        this._hiding = 0;        // how many want it out of the picture (hide)
        this.solver = new FaceSolver();
        this.shown = null;       // the last solved face, held while it fades
        this.weight = 0;         // 0 idling – 1 tracked
        this.camera = 0;         // 0 the microphone's mouth – 1 the camera's
        this.calm = [];          // frames toward a first neutral
        this.mic = null;         // { node, channel, vowels }
        this.micSource = null;   // () → { node, muted }, set by setMicSource
        this._release = null;
        this._posed = [];        // what the bones _turnHead turned were at, this frame
        this._crowns = new WeakMap();   // vrm → its crownOf
        this._spring = null;
        this._p = new THREE.Vector3();
        this._q = new THREE.Quaternion();
        this._q2 = new THREE.Quaternion();
        this._e = new THREE.Euler();
        this._v = new THREE.Vector3();
        onOnscreenPrefsChange((prefs) => {
            const before = this.prefs;
            this.prefs = prefs;
            if (JSON.stringify(before.neutral) !== JSON.stringify(prefs.neutral)) this.calm = [];
            if (before.picked !== prefs.picked) this._refetch();
            if (before.place !== prefs.place) this._leaveSpot();
            this._sync();
            const resized = before.size !== prefs.size;
            if (resized && this.actor?._placed) this.actor.vrm?.scene.scale.setScalar(prefs.size);
            else if (resized || before.place !== prefs.place) this._frame();
        });
    }

    /** Give up the spot it was moved to, and any walk it is on. */
    _leaveSpot() {
        const { r, actor } = this;
        this._spring = null;
        if (!actor) return;
        actor._placed = false;
        if (actor._moving) r._stopWalkAnim(actor);
        actor._returnFacingY = null;
        // Alone again, a companion moved to make room goes back home.
        if (this.prefs.place !== "beside" && r._placed && !r._peers.size) r._layoutCallAvatars();
    }

    /** Which avatar it is (the server's onscreen_avatar), or null. */
    setPayload(payload) {
        this.payload = payload?.vrm_url ? payload : null;
        this._sync();
    }

    /** Another was picked in Settings, in this window or any other. */
    async _refetch() {
        try {
            this.setPayload((await rpc("/api/voice/agents", {})).onscreen_avatar);
        } catch (e) {
            console.error("[voice] could not load the on-screen avatar", e);
        }
    }

    /** Out of the picture, and of its framing, until the function returned
     *  is called: for portraits, which are of the companion alone. */
    hide() {
        const update = () => {
            if (this.actor?.vrm) this.actor.vrm.scene.visible = this._visible();
        };
        this._hiding += 1;
        update();
        return () => {
            this._hiding -= 1;
            update();
            if (this._visible()) this._frame();
        };
    }

    /** What it adds over the companion's own top (m, unscaled), for the camera. */
    get headroom() {
        return this._visible() ? this._headroom : 0;
    }

    /** Where the microphone is, asked each frame: () → { node, muted }. */
    setMicSource(get) {
        this.micSource = get;
    }

    /** The actor while it stands beside the companion, for the camera to
     *  take in; null otherwise. */
    get beside() {
        return this.prefs.place === "beside" && this._visible() ? this.actor : null;
    }

    /** Stand it up while it is wanted, take it down when not. */
    async _sync() {
        const payload = this.prefs.on ? this.payload : null;
        if (!payload) { this._drop(); return; }
        this._release ||= faceTracking.use();
        const actor = (this.actor ||= this.r._makePeerActor("onscreen"));
        actor.avatarPayload = payload;
        if (actor._loadedVrmUrl === payload.vrm_url) return;     // here, or on its way
        await this.r._ensureRenderer();
        if (this.actor !== actor || actor.avatarPayload !== payload) return;
        // No idle clip: it would own the bones the tracking moves.
        await this.r._loadPeerModel(actor, payload.vrm_url, null);
    }

    _drop() {
        this._release?.();
        this._release = null;
        this._dropMic();
        const actor = this.actor;
        if (!actor) return;
        this.actor = null;
        actor._loadGeneration++;     // a load in flight disposes itself
        if (actor._lookAtTarget) this.r.scene?.remove(actor._lookAtTarget);
        this.r._disposePeerModel(actor);
        this.weight = 0;
        this.shown = null;
        this._posed = [];
        if (this.r._placed && !this.r._peers.size) this.r._layoutCallAvatars();
        this._frame();
    }

    /** The renderer has just loaded its model. */
    loaded(actor) {
        const { vrm } = actor;
        // Its eyes are yours, not on the camera.
        if (vrm.lookAt) vrm.lookAt.target = null;
        const tuned = vrm.tuning;
        if (tuned) {
            // On a head, a full-length drawing is cut at the waist.
            vrm.tuning = (id, dflt) => (id === "rig_figure" && this.prefs.place === "head" ? "waist" : tuned(id, dflt));
        }
        actor._thigh = null;
        if (!vrm.isPngLook) {
            const at = (name) => vrm.humanoid.getNormalizedBoneNode(name)?.getWorldPosition(new THREE.Vector3());
            const hip = at("leftUpperLeg");
            const knee = at("leftLowerLeg");
            const head = vrm.humanoid.getNormalizedBoneNode("head");
            const top = head.localToWorld(crownOf(vrm)).y - vrm.scene.position.y;
            const thigh = hip.distanceTo(knee);
            actor._thigh = thigh;
            actor._seat = hip.y - vrm.scene.position.y - thigh * SEAT_BELOW;
            actor._top = top;
        }
        actor._springsMade = null;
        actor._springScale = null;
        const names = perfectSync(vrm, actor._face._rigFor().morphs);
        actor._sync = names;
        actor._synced = null;        // told once a frame says which shapes there are
        this._spring = null;
        this._frame();
    }

    _visible() {
        const r = this.r;
        return !!(this.actor?.vrm && r.vrm && !r._roam && !r._closeUp && !r._photoShoot && !this._hiding);
    }

    /** Whether it is a flat picture, turned to the camera by itself. */
    get _card() {
        return !!this.actor.vrm.isPngLook;
    }

    /** Its lowest and highest point (m, at its own size). */
    _extent() {
        const { actor } = this;
        const { vrm } = actor;
        if (!this._card) return { bottom: actor._seat, top: actor._top };
        if (vrm.isRigLook) {
            vrm._syncFigure();
            return vrm._standing();
        }
        return { bottom: 0, top: 1.6 };
    }

    /** Make room for it in the camera's own framing. */
    _frame() {
        const r = this.r;
        this._headroom = 0;
        if (this.prefs.place === "head" && this.actor?.vrm && r.vrm) {
            // Over the hair it sits on, which may be under the ears' tips.
            r.vrm.scene.updateMatrixWorld(true);
            const { position } = this._crownAt();
            const scale = r.vrm.scene.scale.y || 1;
            const top = (position.y - r.vrm.scene.position.y) / scale + SITTING * this.prefs.size;
            this._headroom = Math.max(0, top - (r._meshTopY ?? top));
        }
        this._framedFor = r.vrm;
        this._framedRow = this._row().length;
        if (this.beside) {
            // There already when the camera takes the row in.
            this._spring = null;
            this._standBeside(0);
        }
        // Only the standing shot: not one somebody or something is directing.
        if (!r.vrm || r._xrActive || r._roam || r._closeUp || r._moveMode || r._perf || r._stageCam) return;
        r._applyCameraPreset();
    }

    /** The top of the companion's head in the scene now, and the way it faces. */
    _crownAt() {
        const { vrm } = this.r;
        const position = this._p;
        const quaternion = this._q;
        if (vrm.headTop) {
            vrm.headTop(position, quaternion);
        } else {
            if (!this._crowns.has(vrm)) this._crowns.set(vrm, crownOf(vrm));
            const head = vrm.humanoid.getNormalizedBoneNode("head");
            head.updateWorldMatrix(true, false);
            head.localToWorld(position.copy(this._crowns.get(vrm)));
            head.getWorldQuaternion(quaternion);
            if (vrm.meta?.metaVersion === "0") quaternion.multiply(HALF_TURN);
        }
        return { position, quaternion };
    }

    /** One frame, after the companions have been posed. */
    update(delta) {
        const { r, actor } = this;
        const vrm = actor?.vrm;
        if (!vrm) return;
        vrm.scene.visible = this._visible();
        if (!vrm.scene.visible) { this._spring = null; return; }
        if (this._framedFor !== r.vrm || (this.beside && this._framedRow !== this._row().length)) {
            this._frame();       // another companion or outfit, or one more in the row
        }
        const dt = Math.min(delta || 0, 0.1);

        const face = this._track(dt);
        const w = this.weight * this.weight * (3 - 2 * this.weight);
        const mouth = this._mouth(face, dt);

        // The mixer only writes what changed since its last frame: a bone
        // the walk holds still would keep last frame's turn, and add to it.
        for (const [bone, was] of this._posed) bone.quaternion.copy(was);
        this._posed = [];
        restoreSpringRest(actor._vrmExtras);
        actor.mixer?.update(delta);
        r._flushReleases(actor);
        for (const v of VOWELS) actor._currentVowels[v] = mouth[v];
        actor._rawSpeakingIntensity = Math.max(mouth.aa, mouth.oh, mouth.ee);
        r._applyIdle(actor, delta);
        r._applyReturnBlend(actor, delta);
        // The rig's drawn idle gives way to the skeleton, which has your head.
        if (vrm.isRigLook && w > 0.5) vrm.idleInput = null;
        if (this.prefs.place === "head" && !this._card) this._sit();
        if (face) this._turnHead(face.head, w);
        this._setFace(face, w);
        actor._face.update(delta);
        r._applyBlink(actor);
        if (face) this._setLids(face.lids, w);
        r._applyEyeRange(actor);
        r._applyVowels(actor);
        r._applyEmotion(actor, delta);
        r._applyIdleMouth(actor);
        takeSpringRest(actor._vrmExtras);
        applyEyelids(vrm, actor._vrmExtras);
        if (vrm.lookAt) {
            vrm.lookAt.yaw = (face?.gaze.yaw || 0) * w;
            vrm.lookAt.pitch = (face?.gaze.pitch || 0) * w;
        }
        const tilt = this._place(dt);
        try {
            vrm.expressionManager?.update?.();
            vrm.update(delta);
        } catch (e) { /* non-fatal */ }
        actor._face.applyBound();
        if (this._card) this._tiltCard(tilt);
    }

    /** The tracked face to show, or null while there has been none; `weight`
     *  eases toward having one. */
    _track(dt) {
        const frame = faceTracking.fresh(FRESH_MS);
        const seen = !!frame?.face;
        if (seen) {
            if (!this.weight) this.solver.reset();
            if (!this.prefs.neutral) this._firstNeutral(frame);
            this.shown = this.solver.solve(frame, this.prefs, dt);
        }
        this.weight = toward(this.weight, seen ? 1 : 0, dt, seen ? TAKE_S : LOSE_S);
        return this.weight > 0 ? this.shown : null;
    }

    _firstNeutral(frame) {
        const now = performance.now();
        if (this.calm.length && now - this.calm[this.calm.length - 1].at > FRESH_MS) this.calm = [];
        this.calm.push({ at: now, frame });
        if (now - this.calm[0].at < NEUTRAL_MS) return;
        const neutral = neutralOf(this.calm.map((c) => c.frame));
        this.calm = [];
        saveOnscreenPrefs({ neutral });
    }

    /** The five vowels: the camera's where it has the mouth, else the
     *  microphone's. */
    _mouth(face, dt) {
        const pick = this.prefs.mouth;
        const camera = pick !== "mic" && !!face && this.weight > 0.5;
        this.camera = toward(this.camera, camera ? 1 : 0, dt, MOUTH_S);
        const mic = pick === "camera" ? null : this._micVowels();
        const out = {};
        // A model with the mouth's own shapes is given those (_setFace).
        const own = this.actor._synced?.mouth;
        for (const v of VOWELS) {
            out[v] = lerp(mic?.[v] || 0, own ? 0 : face?.vowels[v] || 0, this.camera);
        }
        return out;
    }

    /** The microphone's vowels in a call, or null outside one or muted. */
    _micVowels() {
        const { node = null, muted = true } = this.micSource?.() || {};
        if (this.mic?.node !== node) {
            this._dropMic();
            if (node) {
                const channel = lipsync.createChannel();
                const mic = (this.mic = { node, channel, vowels: null });
                channel.addListener((vowels) => { mic.vowels = vowels; });
                channel.attach(node);
            }
        }
        return muted ? null : this.mic?.vowels;
    }

    _dropMic() {
        if (this.mic) lipsync.removeChannel(this.mic.channel);
        this.mic = null;
    }

    /** Bones a VRM 0.x has facing the other way take a pitch and a roll the
     *  other way round. */
    _turned(pitch, yaw, roll) {
        const f = this.actor.vrm.meta?.metaVersion === "0" ? -1 : 1;
        return this._q.setFromEuler(this._e.set(f * pitch, yaw, f * roll, "YXZ"));
    }

    /** Your head's turn on theirs, in place of the idle's as far as `w`. */
    _turnHead({ yaw, pitch, roll }, w) {
        const get = (name) => this.actor.vrm.humanoid.getNormalizedBoneNode(name);
        this._posed = [...TORSO, "neck", "head"].map(get).filter(Boolean).map((bone) => [bone, bone.quaternion.clone()]);
        const torso = TORSO.map(get).filter(Boolean);
        const share = torso.length ? TORSO_SHARE : 0;
        for (const bone of torso) {
            const k = share * w / torso.length;
            bone.quaternion.multiply(this._turned(pitch * k, yaw * k, roll * k));
        }
        const neck = get("neck");
        const rest = 1 - share;
        const atNeck = neck ? rest * NECK_SHARE : 0;
        neck?.quaternion.slerp(this._turned(pitch * atNeck, yaw * atNeck, roll * atNeck), w);
        const atHead = rest - atNeck;
        get("head")?.quaternion.slerp(this._turned(pitch * atHead, yaw * atHead, roll * atHead), w);
    }

    /** Your brows, eyes and smile: ARKit's own shapes on a model that has
     *  them, the director's channels on any other. */
    _setFace(face, w) {
        const { actor } = this;
        const out = { channels: {}, shapes: {} };
        actor._face.tracked = out;
        if (!face) {
            // What it was given by name last is given back.
            if (actor._synced) {
                for (const name of actor._synced.expressions.values()) actor.vrm.expressionManager.setValue(name, 0);
            }
            return;
        }
        const own = (actor._synced ??= this._matchShapes(Object.keys(face.shapes)));
        if (!own) {
            for (const [name, v] of Object.entries(face.channels)) out.channels[name] = v * w;
            return;
        }
        for (const [shape, v] of Object.entries(face.shapes)) {
            if (LIDS.test(shape)) continue;
            const k = MOUTH.test(shape) ? this.camera : w;
            const name = own.expressions.get(shape);
            if (name) actor.vrm.expressionManager.setValue(name, v * k);
            else if (own.morphs.has(shape)) out.shapes[own.morphs.get(shape)] = v * k;
        }
    }

    /** The model's names for the shapes tracked: { expressions, morphs
     *  (Maps by ARKit's name), mouth }, or false on a model without them. */
    _matchShapes(shapes) {
        const { expression, morph } = this.actor._sync;
        const expressions = new Map();
        const morphs = new Map();
        for (const shape of shapes) {
            if (expression(shape)) expressions.set(shape, expression(shape));
            else if (morph(shape)) morphs.set(shape, morph(shape));
        }
        if (expressions.size + morphs.size < PERFECT_SYNC) return false;
        return { expressions, morphs, mouth: expressions.has("jawOpen") || morphs.has("jawOpen") };
    }

    /** Your lids over the idle's blinks. A VRM adds the one-eyed shapes to
     *  the blink; a rig takes the larger. */
    _setLids({ left, right }, w) {
        const { vrm } = this.actor;
        const em = vrm.expressionManager;
        if (!em) return;
        const both = Math.min(left, right);
        em.setValue("blink", lerp(em.getValue("blink") || 0, both, w));
        em.setValue("blinkLeft", (vrm.isRigLook ? left : left - both) * w);
        em.setValue("blinkRight", (vrm.isRigLook ? right : right - both) * w);
    }

    /** Cross-legged, hands in the lap, whatever the idle does with its feet. */
    _sit() {
        const { actor } = this;
        const h = actor.vrm.humanoid;
        const get = (name) => h.getNormalizedBoneNode(name);
        const f = actor.vrm.meta?.metaVersion === "0" ? -1 : 1;
        const about = (axis, angle) => this._q2.setFromAxisAngle(axis, angle);
        const hips = get("hips");
        if (actor._hipsBasePos) hips.position.copy(actor._hipsBasePos);
        hips.rotation.set(0, 0, 0);
        for (const [side, out] of [["left", 1], ["right", -1]]) {
            const thigh = get(`${side}UpperLeg`);
            const shin = get(`${side}LowerLeg`);
            if (!thigh || !shin) continue;
            thigh.quaternion.setFromAxisAngle(UP, out * SIT.spread)
                .multiply(about(this._v.set(1, 0, 0), -f * SIT.lift))
                .multiply(about(UP, out * SIT.twist));
            shin.rotation.set(f * SIT.fold, 0, 0);
            get(`${side}Foot`)?.rotation.set(0, 0, 0);
            actor._limbs?.hangArm(actor, get, side, SIT.armPitch, f, 0);
            get(`${side}LowerArm`)?.rotation.set(0, -out * SIT.elbow, 0);
        }
    }

    /** Put it on their head, or beside them. Returns a card's tilt (rad),
     *  which it takes once it has turned to the camera (_tiltCard). */
    _place(dt) {
        const { scene } = this.actor.vrm;
        if (this.prefs.place === "beside") { this._standBeside(dt); return 0; }
        const { r } = this;
        const card = this._card;
        const { position, quaternion } = this._crownAt();
        const s = (this._spring ||= {
            at: position.clone(), vel: new THREE.Vector3(),
            up: UP.clone().applyQuaternion(quaternion), upVel: new THREE.Vector3(),
        });
        if (s.at.distanceTo(position) > SNAP_M) {
            s.at.copy(position);
            s.vel.set(0, 0, 0);
        }
        // Small steps: a slow frame must not throw it off.
        const up = this._v.copy(UP).applyQuaternion(quaternion);
        const steps = Math.max(1, Math.ceil(dt / 0.01));
        const h = dt / steps;
        const k = (2 * Math.PI * SPRING_HZ) ** 2;
        const c = 2 * SPRING_DAMP * 2 * Math.PI * SPRING_HZ;
        for (let i = 0; i < steps; i++) {
            for (const ax of ["x", "y", "z"]) {
                s.vel[ax] += (k * (position[ax] - s.at[ax]) - c * s.vel[ax]) * h;
                s.at[ax] += s.vel[ax] * h;
                s.upVel[ax] += (k * (up[ax] - s.up[ax]) - c * s.upVel[ax]) * h;
                s.up[ax] += s.upVel[ax] * h;
            }
        }
        // The seat itself never leaves the hair: only the top swings, and a
        // drop under it lifts it off for a moment.
        const { bottom, top } = this._extent();
        const scale = SITTING * this.prefs.size / (top - bottom) * (r.vrm.scene.scale.y || 1);
        const sink = (card ? SINK_CARD : SINK) * SITTING * this.prefs.size;
        const seat = position.clone().addScaledVector(up, -sink);
        seat.y += Math.max(0, s.at.y - position.y);
        // The lag of the point it sits on leans it back, as a passenger is.
        const lean = s.up.clone().addScaledVector(s.at.clone().sub(position).setY(0), 2).normalize();
        scene.scale.setScalar(scale);
        // Its facing is the head's; its up is the spring's.
        const facing = FORWARD.clone().applyQuaternion(quaternion).setY(0);
        const yaw = Math.atan2(facing.x, facing.z);
        if (card) {
            scene.quaternion.identity();
            scene.position.copy(seat);
            scene.position.y -= bottom * scale;
            this._seatAt = seat;
            const cam = r.camera.getWorldPosition(new THREE.Vector3()).sub(seat);
            const right = new THREE.Vector3(cam.z, 0, -cam.x).normalize();
            // Behind another drawing, so the hair covers its lower edge.
            if (r.vrm.isPngLook) scene.position.addScaledVector(cam.setY(0).normalize(), -0.02);
            scene.traverse((o) => { o.renderOrder = r.vrm.isPngLook ? -1 : 0; });
            return -Math.atan2(lean.dot(right), lean.y);
        }
        scene.quaternion.setFromUnitVectors(UP, lean)
            .multiply(this._q2.setFromAxisAngle(UP, yaw))
            .multiply(this.actor._baseQuat);
        scene.position.set(0, -bottom * scale, 0).applyQuaternion(scene.quaternion).add(seat);
        scene.updateMatrixWorld(true);
        this._scaleSprings(scale);
        return 0;
    }

    /** Its hair and clothes at the size it is shown at. three-vrm shortens
     *  the springs' bones with the model but leaves the rest of them in the
     *  scene's metres: around a small one, the head and body that hair is
     *  kept out of would stay as big as life, and throw it outwards. */
    _scaleSprings(scale) {
        const { actor } = this;
        const manager = actor.vrm.springBoneManager;
        if (!manager || actor._springScale === scale) return;
        actor._springScale = scale;
        const made = (actor._springsMade ||= {
            joints: [...manager.joints].map(({ settings }) => ({ settings, ...settings })),
            shapes: [],
        });
        if (!made.shapes.length) {
            // Its own only: the pointer's collider is everybody's.
            actor.vrm.scene.traverse(({ shape }) => {
                if (shape?.radius) made.shapes.push({ shape, radius: shape.radius });
            });
        }
        for (const { settings, hitRadius, stiffness, gravityPower } of made.joints) {
            settings.hitRadius = hitRadius * scale;
            settings.stiffness = stiffness * scale;
            settings.gravityPower = gravityPower * scale;
        }
        for (const { shape, radius } of made.shapes) shape.radius = radius * scale;
        manager.reset();
    }

    /** Lean a flat picture about its seat, in its own plane. */
    _tiltCard(tilt) {
        const { scene, card } = this.actor.vrm;
        if (this.prefs.place !== "head" || !tilt) return;
        const turn = this._q2.setFromAxisAngle(this._v.copy(FORWARD).applyQuaternion(card.quaternion), tilt);
        const pivot = this._p.set(0, this._extent().bottom, 0);
        card.position.sub(pivot).applyQuaternion(turn).add(pivot);
        card.quaternion.premultiply(turn);
        scene.updateMatrixWorld(true);
    }

    /** The companions on the floor. */
    _row() {
        return [this.r, ...this.r._peers.values()].filter((a) => a.vrm).map((a) => a.vrm.scene);
    }

    /** On the floor at the end of the row, following it, until it is moved:
     *  dragged, resized or walked, it stays where it was left, as a companion
     *  in a group call does. */
    _standBeside(dt) {
        const { r, actor } = this;
        const { scene } = actor.vrm;
        if (actor._moving) actor._placed = true;
        if (actor._placed) {
            scene.updateMatrixWorld(true);
            this._scaleSprings(scene.scale.x);
            return;
        }
        const row = this._row();
        const last = row.reduce((a, b) => (b.position.x > a.position.x ? b : a));
        // One companion: beside them as they face. A row: along it.
        const yaw = row.length === 1 ? r._moveYaw || 0 : 0;
        const to = this._p.set(ASIDE * (last.scale.x + this.prefs.size) / 2, 0, 0).applyAxisAngle(UP, yaw).add(last.position);
        const near = this._spring?.at && this._spring.at.distanceTo(to) < SNAP_M * 4;
        this._spring = { at: near ? this._spring.at.lerp(to, 1 - Math.exp(-dt * ASIDE_FOLLOW)) : to.clone() };
        scene.position.copy(this._spring.at);
        scene.scale.setScalar(this.prefs.size);
        r._setMoveYaw(actor, yaw - ASIDE_YAW);
        scene.updateMatrixWorld(true);
        this._scaleSprings(this.prefs.size);
    }
}
