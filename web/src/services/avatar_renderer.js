
/**
 * Avatar renderer service.
 *
 * Singleton three.js WebGLRenderer + scene + active VRM model. Both the systray
 * mini canvas and the full-screen client action share this single instance to
 * avoid hitting Chrome's 16-WebGL-context cap.
 *
 * Three.js gotchas worth flagging (from prior project memory):
 * - NEVER use lookAt() then mutate rotation.z/.x — corrupts the rotation matrix.
 *   We use manual rotation.set(0, atan2(dx,dz), 0) for the head tracker.
 * - Floating animations: use position.y = baseY + sin(t) — never +=.
 */

// three.js + VRM libs are bundled by Vite (npm deps) — previously they were
// fetched at runtime from esm.sh, which broke the avatar in browsers that
// block third-party scripts (Brave shields, strict tracking protection).
// Bundling also makes the avatar work fully offline.
import * as THREE_NS from "three";
import {
    AMBIENCE_OPTIONS, EFFECTS_PRESET_OPTIONS, loadRenderPrefs, onRenderPrefsChange, saveRenderPrefs,
} from "../lib/render_prefs";
import {
    VRMLoaderPlugin,
    VRMUtils,
    VRMExpressionPresetName,
    VRMSpringBoneCollider,
    VRMSpringBoneColliderShapeSphere,
} from "@pixiv/three-vrm";
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from "@pixiv/three-vrm-animation";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
    EMOTION_DECAY_MS,
    UPPER_BODY_GESTURE_URLS,
    emotionDecayEnabled,
    emotionSettleTarget,
} from "../models/avatar_catalog";
import { GAZE_AMP, IdleMotion, IDLE_EVENTS } from "./idle_motion";
import { IdlePose } from "./idle_pose";
import { FaceMotion } from "./face_motion";
import { FootIk } from "./neural_motion/foot_ik";
import { handCorrections, toAvatar, toModel } from "./neural_motion/hand_retarget";
import { LookPost } from "./look_post";
import { ArtStyle } from "./art_style";
import { MoodMarks } from "./mood_marks";
import { Ambience, MOOD_AMBIENCE } from "./ambience";
import { ToolProps } from "./tool_props";
import { PortalStage, backgroundKey } from "./background_portal";
import { RoomNavMesh } from "./room_navmesh";
import { FaceViewer } from "./face_viewer";
import { OnscreenAvatar } from "./onscreen_avatar";
import { applyEyelids, restoreSpringRest, startVrmExtras, takeSpringRest } from "./vrm_extras";
import { isMotionFile } from "./motion_file";
import { isIkiLook, isRigMotion, loadIkiLook, rigGestureUrl, rigMotionNames } from "./iki_puppet";
import { isPngLook, loadPngLook } from "./png_puppet";

// Kept async + memoized so the renderer code below stays identical to the
// CDN-loading version it was ported from.
async function loadLibs() {
    return {
        THREE: THREE_NS,
        VRMLoaderPlugin,
        VRMUtils,
        VRMExpressionPresetName,
        VRMSpringBoneCollider,
        VRMSpringBoneColliderShapeSphere,
        VRMAnimationLoaderPlugin,
        createVRMAnimationClip,
        GLTFLoader,
        OrbitControls,
    };
}

// Camera framing — auto-fit to the loaded VRM's actual world-space bounding
// box (captured in loadVRM). The "head" bone in VRM lives at the chin/neck
// pivot, not the top of the skull, so models with tall hair / hats / horns /
// accessories that extend well above the head bone were getting clipped by
// the fixed-distance approach. Now we compute the framed region from the
// mesh bounds and solve for the distance that makes it fit at the chosen
// FOV — works for any avatar size or proportion. See _cameraPreset().
const FACE_FALLBACK_HEAD_Y = 1.35;  // typical adult VRM head Y, used pre-load
const FACE_FOV = 20;
const FULL_FOV = 35;
// Roam mode (the mascot wandering the desktop, models/roam_director.js): a
// fixed full-body shot in a small host the page slides around the screen.
// Through the face shot's long lens the perspective stays flat, so the
// character reads as standing on the screen's surface wherever it is.
// The fractions are of the host's height and set its framing by eye: the
// body fills 62% (headroom for jumps and raised arms), feet 4% up.
const ROAM_FOV = FACE_FOV;
const ROAM_BODY_FRAC = 0.62;
const ROAM_FOOT_FRAC = 0.04;
// A fitted hat's brim sits this share of the way from the head bone up to
// the top of the hair: about the hairline, over the eyes (by eye).
const ROAM_CROWN_BAND = 0.62;
// Bones a carried thing overrides in the walk loop (roamWalk upperUrl).
const ROAM_ARM_BONES = ["Shoulder", "UpperArm", "LowerArm", "Hand", "ThumbMetacarpal", "ThumbProximal",
    "ThumbDistal", "IndexProximal", "IndexIntermediate", "IndexDistal", "MiddleProximal",
    "MiddleIntermediate", "MiddleDistal", "RingProximal", "RingIntermediate", "RingDistal",
    "LittleProximal", "LittleIntermediate", "LittleDistal"].flatMap((b) => [`left${b}`, `right${b}`]);
// Padding factors expand the framed region so subjects don't kiss the
// viewport edges. ~20% margin for face shot reads as portrait composition;
// 10% for full body keeps feet+top with a touch of breathing room.
const FACE_FRAME_PADDING = 1.20;
const FULL_FRAME_PADDING = 1.10;
// Some avatars read wider than the height-driven face solve accounts for —
// Sal's silhouette especially — so their face shot clips at the sides of
// narrow hosts (the mascot window above all). Zoom their face preset out a
// touch. Word-match on the avatar name so user copies ("Sal Copy") inherit
// it.
const WIDE_FACE_AVATAR_RE = /\bSal\b/;
const WIDE_FACE_EXTRA_PADDING = 1.25;
// Lower bound for the face shot region — extends frame this far below the
// head bone so the upper chest is visible (otherwise framing reads as a
// floating disembodied head).
const FACE_LOWER_OFFSET = 0.18;
// Hard floors so degenerate/tiny models don't end up with the camera
// inside the mesh. Picked from the previous fixed values for continuity.
const FACE_MIN_DISTANCE = 1.2;
const FULL_MIN_DISTANCE = 2.5;
// The face tuning close-up (setCloseUp): this much height in frame around
// the eyes, brow to chin with a margin (design value), and how near the
// orbit may then zoom in.
const CLOSE_UP_HEIGHT = 0.3;
const CLOSE_UP_MIN_DISTANCE = 0.3;

// Background presets for the avatar canvas. Keys MUST match the
// `preset_style` Selection on rexclaw.voice.avatar.background
// (models/voice_avatar_background.py). Presets (gradients/solids) apply to
// BOTH mini and full hosts — they scale fine. Image backgrounds are
// full-only because at 200px mini they read as unrecognisable noise; see
// _applyBackgroundToActiveHost.
//
// Vignettes place their bright spot at `50% 35%` — pro-headshot convention
// puts the key-light behind the subject's head, and the avatar's head sits
// in the upper third of the 80vh full canvas. Centering the ellipse there
// reads as a soft studio rim-light instead of a flat-lit cyclorama.
const BACKGROUND_PRESETS = {
    gradient_indigo: "linear-gradient(135deg, #1e293b 0%, #312e81 100%)",
    gradient_slate: "linear-gradient(135deg, #475569 0%, #1e293b 100%)",
    gradient_studio: "linear-gradient(180deg, #f8fafc 0%, #cbd5e1 100%)",
    vignette_charcoal: "radial-gradient(ellipse 80% 90% at 50% 35%, #3b424f 0%, #1c2230 55%, #0a0d14 100%)",
    vignette_studio: "radial-gradient(ellipse 80% 90% at 50% 35%, #f1f5f9 0%, #cbd5e1 60%, #94a3b8 100%)",
    vignette_navy: "radial-gradient(ellipse 80% 90% at 50% 35%, #1e3a8a 0%, #1e293b 55%, #0a0f24 100%)",
    solid_dark: "#0f172a",
    solid_light: "#f5f5f5",
    // Pure black for hologram devices (Pepper's-ghost pyramids, LED fans,
    // transparent-LCD boxes): black pixels are invisible there, so the
    // character floats. solid_dark's navy would show as a faint glow.
    solid_black: "#000000",
};

// Animation constants.
//
// The idle's SIGNALS — breath, postural sway, head follow-through, gaze,
// blink and the resting mouth — all come from services/idle_motion.js, which
// documents the physiology behind each one. What is left here is the part
// this file owns: the static rest POSE (arms out of T-pose, relaxed hands,
// knee bend) and how the signals are mapped onto bones.
//
// - Look-at: at the camera. "Cursor follow" breaks eye contact, so it stays off
//   everywhere except the mascot overlay (opt-in, via setCursorFollow) — there
//   the cursor IS the user's attention, and tracking it reads as attentiveness.
// - Procedural idle runs whenever no VRMA clip is loaded, so the avatar is
//   never stuck in T-pose. Amplitudes are deliberately small: a relaxed
//   standing person, not a swaying drunk.
const IDLE_SHOULDER_DOWN = 1.15;        // ~66deg, brings arms down from T-pose
// Resting elbow flex. A hanging arm is NOT straight — this was 0.15 rad
// (8.6 deg), which read as a mannequin's arm. No study reports the elbow
// of a person standing relaxed, so it is measured off the authored
// reference idles: their six arms sit at 7–16° in two of them and 29–35°
// in the third, median 15°. (It was 24° — the third's stylisation — while
// the arms hung off the torso.)
const IDLE_ELBOW_BEND = 0.26;
// The body-relative upper-arm pose below (this pitch, IDLE_SHOULDER_DOWN)
// is only the starting point now: idle_pose.js hangArm replaces it with a hang set
// against gravity once the torso is posed. Same sign both sides — fore/aft
// is not a mirrored axis.
const IDLE_ARM_REST_PITCH = -0.15;

// Relaxed hand pose. VRM normalized fingers curl on rotation.z with sign
// flipped for left vs right; thumbs curl on rotation.y. These values are
// roughly the "loose grip on nothing" pose of a human at rest — flat hands
// read as mannequin-stiff.
const IDLE_FINGER_CURL_PROXIMAL = 0.18;
const IDLE_FINGER_CURL_INTERMEDIATE = 0.36;
const IDLE_FINGER_CURL_DISTAL = 0.30;
const IDLE_THUMB_OPPOSE = 0.28;          // thumb out from palm
const IDLE_THUMB_CURL = 0.10;
// The thumb coming across to the index in a rub: the reference's thumb
// turns in by 19–26° at its two base joints, so +0.45 rad of curl, with
// half its opposition given up to get there.
const IDLE_THUMB_ACROSS_CURL = 0.45;
const IDLE_THUMB_ACROSS_OPPOSE = 0.5;
// A full fist on top of the rest curl (the engine's `fist`, 0..1 per
// joint), measured off the reference squeeze at its peak: the middle
// joints close +78–90°, and the knuckles least at the index, more toward
// the little finger (+12° index, +31 middle, +23 ring, +37–62 little) —
// a loose idle fist, not a clenched one. The end joint follows the middle
// one by the hand's own coupling, 0.77 of it at the index, 0.75 middle
// and ring, 0.57 little (Mentzel et al. 2011), which lands the index on
// the reference's +62°. Per finger: index, middle, ring, little.
const IDLE_FIST_PROXIMAL = [0.21, 0.54, 0.40, 0.85];
const IDLE_FIST_INTERMEDIATE = 1.45;
const IDLE_FIST_DISTAL = [0.77, 0.75, 0.75, 0.57].map((k) => k * 1.45);

// Speaking-state amplifiers. Multiplied INTO the idle amplitudes when the
// avatar is "speaking" (audio intensity > ~0.1). Tuned to look animated but
// not jittery — exceeding ~2x starts looking caffeinated.
const SPEAK_BODY_GAIN = 1.6;
const SPEAK_INTENSITY_ATTACK = 0.25;    // smoothing factor when ramping up
const SPEAK_INTENSITY_RELEASE = 0.05;   // slower when ramping down (no whiplash on interrupt)

// Mascot cursor follow (opt-in, mascot overlay only — see the look-at note).
// The gaze leaves the camera and rides the desktop cursor: the shell's cursor
// feed (window-relative px) maps to NDC over the active canvas, a ray through
// that point gives a world target just in front of the camera, and the
// look-at eases toward it. Eyes are clamped by the VRM's own lookAt range
// maps; the head adds a clamped share of the deflection in _applyIdle so a
// far-off cursor reads as attention instead of side-eye. A cursor that stops
// moving releases the gaze back to eye contact.
const CURSOR_FOLLOW_DEPTH = 0.8;        // target distance in front of the camera
const CURSOR_FOLLOW_RATE = 7;           // gaze ease, k = 1 - exp(-RATE * dt)
const CURSOR_FOLLOW_IDLE_S = 4;         // cursor still this long → eye contact
const CURSOR_FOLLOW_NDC_MAX = 2.5;      // clamp for cursors far outside the window
const CURSOR_FOLLOW_HEAD_SHARE = 0.5;   // fraction of the deflection the head takes
const CURSOR_FOLLOW_HEAD_YAW = 0.22;    // head clamp, radians
const CURSOR_FOLLOW_HEAD_PITCH = 0.12;

// Cursor touch physics (all surfaces, opt-out via render prefs). The mouse
// becomes a spring-bone collider — hair, skirts, sleeves and the bust are
// the VRM's own spring chains, so hovering physically pushes them aside —
// plus a "wind" from cursor speed that ruffles chains near the cursor even
// without contact, and a radial impulse on click. Collider and wind follow
// the cursor projected onto a camera-facing plane through the character.
// Spring bones are coarser than mesh cloth (bone chains) but need no
// physics engine. Tunables live on one object so they can be
// tweaked from the console (`__voiceRenderer._touchTuning`).
//
// Sizing follows what the avatars themselves author (VRoid exports): the
// hand colliders a VRM ships for its own hair are 0.027 m, hit radii are
// 0.01-0.02 m, and the bust chains carry NO collider groups at all — two
// stiff joints with heavy skin weights distort the mesh when pushed, so
// VRoid never lets them collide. Same conclusion as VRChat's PhysBone
// guidance ("radius only as large as the part it must cover", limit the
// angle rather than collide when rotation is the problem). So: a
// finger-sized sphere that grows in over a beat instead of popping into
// the hair, no collision on the bust (wind and taps still reach it, scaled
// down, for the jiggle), gentle wind.
const TOUCH_TUNING = {
    radius: 0.035,        // collider sphere radius (m) — a fingertip, not a fist
    radiusRamp: 0.25,     // seconds for the sphere to grow to full size after landing on the avatar
    planeOffset: 0.06,    // cursor plane pushed toward the camera from the body axis (m)
    ndcMax: 1.15,         // samples further outside the canvas than this drop the collider
    followRate: 28,       // collider ease toward the projected cursor, k = 1 - exp(-rate * dt)
    velSmoothRate: 12,    // cursor velocity smoothing
    windGain: 0.12,       // cursor speed (m/s) → gravity power added to nearby joints
    windMax: 0.3,         // clamp on that power
    windRadius: 0.35,     // gaussian falloff distance from the cursor (m)
    windAttack: 10,       // wind rise rate
    windRelease: 4,       // wind decay rate when the cursor slows / leaves
    tapPower: 0.9,        // click impulse peak gravity power
    tapRadius: 0.28,      // joints closer than this to the click point get pushed (m)
    tapDuration: 0.16,    // impulse envelope (s), linear fade
    bustScale: 0.35,      // wind / tap strength on bust chains (never collided, see above)
};
const TOUCH_NO_COLLIDE_RE = /bust/i;   // spring chains the cursor sphere passes through
// A toy's breeze (models/toys: a fan, a hair dryer), as gravity power per
// m/s of air, capped; each strand flutters ±30 % on its own phase. By eye:
// a fan's 1 m/s clearly streams VRoid hair, a hair dryer at the head tops
// out. Clothing gets a lower cap and only sways: its pull stays within
// TOY_WIND_SWAY of straight down.
const TOY_WIND_GAIN = 0.6;
const TOY_WIND_MAX = 2.0;
const TOY_WIND_MAX_BODY = 0.8;
const TOY_WIND_SWAY = 30 * Math.PI / 180;
const TOY_WIND_FLUTTER = 0.3;

// Lighting presets. Each is a key light (the only shadow caster), an
// optional low fill, a hemisphere sky/ground pair, a flat ambient and an
// optional coloured RIM. Positions are offsets from the base avatar (metres;
// +Z is toward the default camera), so the rig follows a character that
// walks around a scene. `shadow` also turns on the soft contact shadow under
// the avatar (a shadow-catcher plane when no 3D room is loaded; rooms
// receive it on their own floors).
//
// Two MToon facts shape the numbers. (1) Toon shading is a step, not a
// cosine: every light that clears the shade threshold adds its FULL
// intensity to the lit colour, so the front-facing lights (key + fill +
// ambient + hemi) must sum to roughly what "default" has always used
// (~1.9 white) or the texture clips to a flat blob. (2) A backlight is NOT a
// rim on a toon shader — with no fresnel it floods half the silhouette
// side. The rim is therefore MToon's own view-dependent parametric rim,
// written into the avatar's materials (see _applyAvatarLook), the same
// mechanism VRoid Studio's rim-light setting and VMagicMirror's rim effect
// use. Colour choices follow per-time-of-day rigs: a white key with a cyan
// or amber accent.
const LIGHTING_PRESETS = {
    default: {
        ambient: { color: 0xffffff, intensity: 0.7 },
        key: { color: 0xffffff, intensity: 1.2, pos: [0.5, 1.5, 1] },
        fill: null, hemi: null, rim: null, shadow: false,
    },
    // Front-light budgets below all land near default's 1.9 (see above).
    studio: {
        ambient: { color: 0xffffff, intensity: 0.45 },
        key: { color: 0xffffff, intensity: 1.1, pos: [0.9, 2.2, 1.6] },
        fill: { color: 0xffe9d6, intensity: 0.2, pos: [-1.6, 1.0, 1.4] },
        hemi: { sky: 0xdfe8ff, ground: 0x5a544e, intensity: 0.25 },
        rim: { color: 0xffffff, strength: 0.2 },
        shadow: true,
    },
    sunny: {
        ambient: { color: 0xfff4e0, intensity: 0.35 },
        key: { color: 0xfff1d6, intensity: 1.2, pos: [1.3, 2.6, 1.1] },
        fill: { color: 0xd8e8ff, intensity: 0.15, pos: [-1.5, 1.2, 1.5] },
        hemi: { sky: 0xbcd8ff, ground: 0xa89372, intensity: 0.3 },
        rim: { color: 0xffd08a, strength: 0.3 },
        shadow: true,
    },
    golden: {
        ambient: { color: 0xffd9b0, intensity: 0.35 },
        key: { color: 0xffb56e, intensity: 1.15, pos: [1.9, 1.0, 1.3] },
        fill: { color: 0x8fa8d8, intensity: 0.2, pos: [-1.8, 1.2, 1.2] },
        hemi: { sky: 0xffcf9e, ground: 0x4a3324, intensity: 0.3 },
        rim: { color: 0xffe2b8, strength: 0.45 },
        shadow: true,
    },
    night: {
        ambient: { color: 0x2a3560, intensity: 0.4 },
        key: { color: 0x9fb4ff, intensity: 0.7, pos: [0.8, 2.2, 1.4] },
        fill: { color: 0xff5fd6, intensity: 0.15, pos: [1.7, 0.8, 1.3] },
        hemi: { sky: 0x3a4a8a, ground: 0x0c0c14, intensity: 0.25 },
        rim: { color: 0x3fd0ff, strength: 0.7 },
        shadow: true,
    },
    flat: {
        ambient: { color: 0xffffff, intensity: 0.95 },
        key: { color: 0xffffff, intensity: 0.7, pos: [0, 1.5, 2] },
        fill: null, hemi: null, rim: null, shadow: false,
    },
    // Soft daylight through cloud: dim, high, colourless key; no rim.
    overcast: {
        ambient: { color: 0xe8ecf2, intensity: 0.7 },
        key: { color: 0xf4f6fa, intensity: 0.8, pos: [0.3, 3.0, 0.8] },
        fill: { color: 0xdfe6f0, intensity: 0.15, pos: [-1.5, 1.2, 1.3] },
        hemi: { sky: 0xd8e0ea, ground: 0x8a8f96, intensity: 0.3 },
        rim: null,
        shadow: true,
    },
    // Cool silver key from steep above, deep blue shade, pale rim.
    moonlight: {
        ambient: { color: 0x1e2a48, intensity: 0.45 },
        key: { color: 0xb8c8ff, intensity: 0.8, pos: [0.6, 2.8, 0.9] },
        fill: { color: 0x6a7fb0, intensity: 0.15, pos: [-1.5, 1.0, 1.3] },
        hemi: { sky: 0x2c3d6e, ground: 0x05060c, intensity: 0.3 },
        rim: { color: 0xdfe8ff, strength: 0.5 },
        shadow: true,
    },
    // Low warm key from the front-side, ember fill, dark warm shade.
    candlelight: {
        ambient: { color: 0x3a2412, intensity: 0.5 },
        key: { color: 0xffb060, intensity: 1.0, pos: [0.9, 0.7, 1.3] },
        fill: { color: 0xff8040, intensity: 0.2, pos: [-1.2, 0.4, 1.0] },
        hemi: { sky: 0x6b3d1e, ground: 0x120806, intensity: 0.25 },
        rim: { color: 0xffc890, strength: 0.35 },
        shadow: true,
    },
    // Stage: one hard white key from high above, everything else black.
    spotlight: {
        ambient: { color: 0x101014, intensity: 0.35 },
        key: { color: 0xffffff, intensity: 1.5, pos: [0.2, 3.2, 1.2] },
        fill: null, hemi: null,
        rim: { color: 0xffffff, strength: 0.3 },
        shadow: true,
    },
    // Backlit: soft front, the rim does the work — silhouette glow.
    backlit: {
        ambient: { color: 0xffffff, intensity: 0.55 },
        key: { color: 0xffffff, intensity: 0.85, pos: [0.5, 1.8, 1.4] },
        fill: null,
        hemi: { sky: 0xcfd8ff, ground: 0x555555, intensity: 0.25 },
        rim: { color: 0xfff4dc, strength: 0.9 },
        shadow: true,
    },
};
// Parametric rim shape. VRoid exports ship NO rim (black, fresnel 100) and
// get their hair sheen from a matcap instead, so a rim that is too wide or
// too bright reads as "shine" on every hair card. Steep falloff, half the
// strength on hair materials, and the matcap half modulated by the scene
// light (rimLightingMix) so it sits in the shading rather than glowing on
// top.
const RIM_FRESNEL_POWER = 6;
const RIM_LIGHTING_MIX = 0.5;
const RIM_HAIR_SCALE = 0.5;
const RIM_HAIR_RE = /hair/i;
// A rim that follows the light. MToon's parametric rim is view-only —
// colour × (1 − N·V)^power — so it lights every edge alike whatever the
// lights do: an even halo round the whole silhouette. Patched into the
// avatar's MToon shader, each direct light (key, fill, a toy lamp) adds the
// rim only on the edges turned to it — its colour × N·L, the light-direction
// mask Unity Toon Shader's rim offers (LightDirection_Mask) — and ambient
// and sky add none, so the rim dims with the lights too. At the light's own
// intensity (MToon's lighting mix divides it by π): a golden-hour edge
// facing the key lands at 0.39 against the old rim's 0.37 all round. Only
// while a preset's rim is on (rxRimDirectional); authored rims stay as they
// were made.
const RIM_SHAPE_LINE = "vec3 rim = parametricRimColorFactor * pow( saturate( 1.0 - dot( viewDir, normal ) + parametricRimLiftFactor ), parametricRimFresnelPowerFactor );";
const RIM_PATCH = [
    ["uniform float parametricRimLiftFactor;",
        "uniform float parametricRimLiftFactor;\nuniform bool rxRimDirectional;\nvec3 rxRimLight = vec3( 0.0 );"],
    // Both RE_Direct_MToon variants (three before/after r157).
    ["irradiance *= dotNL;",
        "irradiance *= dotNL;\n    rxRimLight += directLight.color * max( dotNL, 0.0 );"],
    [RIM_SHAPE_LINE, `${RIM_SHAPE_LINE}\n  rim *= rxRimDirectional ? rxRimLight : rimMix;`],
    // The matcap keeps MToon's mix; the rim above is weighted already.
    ["rim += matcapFactor * matcap;", "rim += rimMix * matcapFactor * matcap;"],
    ["col += rimMix * rim;", "col += rim;"],
];
// A toy lamp taking over the key light (setToyKeyLight) eases in and out
// at the room dim's pace (_updateLightRig: a step a frame).
const TOY_KEY_STEP = 0.02;
const SHADOW_CATCHER_OPACITY = 0.32;
const SHADOW_MAP_SIZE = 2048;

// Effects presets — the post-processing half of the look prefs. Every
// number comes from a published reference and means what it means there
// (the bloom is a port of Unity URP's, so URP values transfer as-is; see
// services/look_post.js); each preset says whether its source is a
// shipped product, a professional course or a tutorial. Kept out on
// purpose: ambient occlusion (Warudo's docs advise against it for anime
// models — it reads as dirt on toon shading) and filmic tone mapping
// (ACES washes out anime colour design).
//
//   bloom      URP Bloom volume values (look_post.js)
//   aperture   f-number for the Portrait backdrop blur (see _updatePortraitBlur)
//   para       { color, reach }: corner tint, multiplied over the frame
//   vignette   Unreal vignette intensity (see ueVignette)
//   grain      { scale, opacity }: Perlin noise on Overlay
// aperture, para, vignette and grain are CSS on the full-screen host only
// (they have to cover the CSS backdrop too, and on the mascot they would
// paint over the desktop). `off` costs nothing: no post pass, no overlay.
//
// VMagicMirror's shipped bloom defaults (MIT, URP 17.3): bloom on,
// intensity 50 → 0.5 and threshold 100 → 1.0 (WPF LightSetting.cs),
// scatter 0.35 and 6 max iterations (MainViewerProfile.asset) — a VRM
// desktop mascot's own bloom, the closest shipped analogue to rexclaw's.
const VMM_BLOOM = { threshold: 1.0, intensity: 0.5, scatter: 0.35, maxIterations: 6 };
const EFFECTS_PRESETS = {
    off: {},
    bloom: { bloom: VMM_BLOOM },
    // Para from Celsys's professional compositing course (CoreRETAS lesson
    // 2, 1280×720): R −60, G −60, B 0 through a mask on the top-left and
    // bottom-right corners. Done as a multiply by (195, 195, 255) — what a
    // cellophane filter physically does; the lesson's mask is hand-drawn,
    // so fading out at half the diagonal is an estimate. With the
    // VMagicMirror bloom.
    anime: { bloom: VMM_BLOOM, para: { color: "rgb(195, 195, 255)", reach: 50 } },
    // iPhone Portrait mode's default simulated aperture, f/4.5 (Depth
    // Control, iPhone XS onwards).
    portrait: { aperture: 4.5 },
    // Unreal Engine's default vignette (FPostProcessSettings intensity
    // 0.4), film grain from a CLIP STUDIO tutorial (oekaki28: Perlin noise
    // scale 5, Overlay 25%), and the VMagicMirror bloom.
    cinematic: { bloom: VMM_BLOOM, vignette: 0.4, grain: { scale: 5, opacity: 0.25 } },
};

/** Unreal's vignette as a CSS gradient: the cosine-fourth natural falloff
 *  of ComputeVignetteMask, m = 1 / (1 + |I·p|²)², on VignetteSpace
 *  coordinates — a circle whatever the aspect, corners at |p| = √2
 *  (PostProcessCommon.ush) — so at fraction t of the centre-to-corner
 *  distance m = 1 / (1 + 2(I·t)²)². Unreal multiplies linear light; the
 *  overlay darkens in sRGB, so its alpha is 1 − m^(1/2.2). */
function ueVignette(intensity) {
    const stops = [];
    for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const m = 1 / (1 + 2 * (intensity * t) ** 2) ** 2;
        stops.push(`rgba(0, 0, 0, ${(1 - m ** (1 / 2.2)).toFixed(4)}) ${t * 100}%`);
    }
    return `radial-gradient(circle farthest-corner at 50% 50%, ${stops.join(", ")})`;
}

/** Grain tile: desaturated fractal (Perlin) noise with `scale` px features. */
function grainTile(scale) {
    return `url("data:image/svg+xml,${encodeURIComponent(
        "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'>"
        + `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${1 / scale}' numOctaves='2' stitchTiles='stitch'/>`
        + "<feColorMatrix type='saturate' values='0'/></filter>"
        + "<rect width='100%' height='100%' filter='url(#n)'/></svg>")}")`;
}
// Offsets the grain tile jumps between (~12 a second), so it lives like
// film instead of sitting on the screen like dust.
const GRAIN_JUMPS = [[0, 0], [-43, 21], [27, -38], [-15, -64], [58, 12], [-71, 47], [36, 69], [-8, 33], [0, 0]];

// Smooth start/stop easing for emotion cross-fades (ported from airi's
// expression.ts). Reads more natural than a flat linear ramp.
function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// VRoid Studio's face mesh: its 57 shapes, always in this order (every
// named VRoid export checked agrees), and the slots of the expressions
// every VRoid face binds, which identify one whose names were lost.
const VROID_FACE_SHAPES = [
    "Fcl_ALL_Neutral", "Fcl_ALL_Angry", "Fcl_ALL_Fun", "Fcl_ALL_Joy", "Fcl_ALL_Sorrow",
    "Fcl_ALL_Surprised", "Fcl_BRW_Angry", "Fcl_BRW_Fun", "Fcl_BRW_Joy", "Fcl_BRW_Sorrow",
    "Fcl_BRW_Surprised", "Fcl_EYE_Natural", "Fcl_EYE_Angry", "Fcl_EYE_Close", "Fcl_EYE_Close_R",
    "Fcl_EYE_Close_L", "Fcl_EYE_Fun", "Fcl_EYE_Joy", "Fcl_EYE_Joy_R", "Fcl_EYE_Joy_L",
    "Fcl_EYE_Sorrow", "Fcl_EYE_Surprised", "Fcl_EYE_Spread", "Fcl_EYE_Iris_Hide",
    "Fcl_EYE_Highlight_Hide", "Fcl_MTH_Close", "Fcl_MTH_Up", "Fcl_MTH_Down", "Fcl_MTH_Angry",
    "Fcl_MTH_Small", "Fcl_MTH_Large", "Fcl_MTH_Neutral", "Fcl_MTH_Fun", "Fcl_MTH_Joy",
    "Fcl_MTH_Sorrow", "Fcl_MTH_Surprised", "Fcl_MTH_SkinFung", "Fcl_MTH_SkinFung_R",
    "Fcl_MTH_SkinFung_L", "Fcl_MTH_A", "Fcl_MTH_I", "Fcl_MTH_U", "Fcl_MTH_E", "Fcl_MTH_O",
    "Fcl_HA_Hide", "Fcl_HA_Fung1", "Fcl_HA_Fung1_Low", "Fcl_HA_Fung1_Up", "Fcl_HA_Fung2",
    "Fcl_HA_Fung2_Low", "Fcl_HA_Fung2_Up", "Fcl_HA_Fung3", "Fcl_HA_Fung3_Up", "Fcl_HA_Fung3_Low",
    "Fcl_HA_Short", "Fcl_HA_Short_Up", "Fcl_HA_Short_Low",
];
const VROID_FACE_SLOTS = { blink: 13, blink_l: 15, blink_r: 14, a: 39, i: 40, u: 41, e: 42, o: 43,
    angry: 1, fun: 2, joy: 3, sorrow: 4 };

// Morph target names three.js's glTF loader misses, which the face
// director needs: it finds shapes by name (Fcl_BRW_Surprised, …), and a
// face known by index alone has none of them. Two ways a model ends up so:
// its exporter wrote the names on each primitive (older UniVRM:
// primitives[i].extras.targetNames) and the loader reads only the mesh's;
// or a re-export replaced them with numbers ("0", "1", …). The second is
// only named when it is plainly a VRoid face — 57 shapes, and the model's
// own blink / vowel / emotion expressions bound to VRoid's slots.
function nameMorphTargets(gltf) {
    const json = gltf.parser?.json;
    const assoc = gltf.parser?.associations;
    if (!json || !assoc) return;
    const groups = json.extensions?.VRM?.blendShapeMaster?.blendShapeGroups || [];
    const vroidFace = (mesh) => Object.entries(VROID_FACE_SLOTS).every(([preset, slot]) =>
        groups.find((g) => g.presetName === preset)?.binds?.some((b) => b.mesh === mesh && b.index === slot));
    const named = (list) => Array.isArray(list) && list.some((n) => !/^\d+$/.test(String(n)));
    gltf.scene.traverse((o) => {
        if (!o.morphTargetInfluences || !o.morphTargetDictionary) return;
        const a = assoc.get(o);
        const def = a && json.meshes?.[a.meshes];
        if (!def || named(def.extras?.targetNames)) return;
        let names = def.primitives?.[a.primitives ?? 0]?.extras?.targetNames;
        if (!named(names)) {
            if (o.morphTargetInfluences.length !== VROID_FACE_SHAPES.length || !vroidFace(a.meshes)) return;
            names = VROID_FACE_SHAPES;
        }
        if (names.length !== o.morphTargetInfluences.length) return;
        names.forEach((n, i) => { if (!(n in o.morphTargetDictionary)) o.morphTargetDictionary[n] = i; });
    });
}

// lilToon material settings that SoulFlame VRM Exporter and Mochiya Avatar
// Tools write next to each material's MToon fallback; three-liltoon renders
// them.
const LILTOON_EXTENSION = "MOCHIYA_materials_liltoon";

// enableLilToon wraps every renderer.render with its pass preparation, so
// each lilToon model holds a lease on it until its materials are disposed
// (VRMUtils.deepDispose on unload); the wrapper goes once none is left.
function leaseLilToonRendering(root, { LilToonMaterial, enableLilToon }, renderer) {
    const live = new Set();
    root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) if (m instanceof LilToonMaterial) live.add(m);
    });
    if (!live.size) return;
    const release = enableLilToon(renderer);
    for (const m of live) {
        const onDispose = () => {
            m.removeEventListener("dispose", onDispose);
            live.delete(m);
            if (!live.size) release();
        };
        m.addEventListener("dispose", onDispose);
    }
}

// A shape's normal changes, where the file leaves them out of a mesh part
// whose other shapes have them. Exporters write them for only some shapes
// and parts (Shinano's see-through face layer has none), and GLTFLoader
// then reuses the base normals — "no change" — so a blush or tear layer a
// shape slides out of the head is lit with the normals it had hidden
// there, 26–48° off, and lilToon's toon shadow greys it. Unity computes
// these from the mesh on import; so does this. Only the change in surface
// direction is added, so an artist's custom face normals stay; a part with
// no shape normals at all is left as the file has it.
function fillMorphNormals(root, THREE) {
    root.traverse((o) => {
        const g = o.isMesh ? o.geometry : null;
        const base = g?.attributes.normal;
        const normals = g?.morphAttributes.normal;
        if (!base || !g.index || !normals?.includes(base) || g.morphTargetsRelative === false) return;
        const pos = g.attributes.position, idx = g.index.array, n = pos.count;
        const P = new Float32Array(n * 3);
        for (let v = 0; v < n; v++) { P[v * 3] = pos.getX(v); P[v * 3 + 1] = pos.getY(v); P[v * 3 + 2] = pos.getZ(v); }
        // Triangles around each vertex (CSR), built once per part.
        const start = new Uint32Array(n + 1);
        for (let k = 0; k < idx.length; k++) start[idx[k] + 1]++;
        for (let v = 0; v < n; v++) start[v + 1] += start[v];
        const tris = new Uint32Array(idx.length), next = start.slice(0, n);
        for (let k = 0; k < idx.length; k++) tris[next[idx[k]]++] = k - (k % 3);
        // Area-weighted normal of the triangles around v, positions Q, into N at v.
        const normalAt = (Q, v, N) => {
            let x = 0, y = 0, z = 0;
            for (let s = start[v]; s < start[v + 1]; s++) {
                const f = tris[s], i = idx[f] * 3, j = idx[f + 1] * 3, k = idx[f + 2] * 3;
                const ux = Q[j] - Q[i], uy = Q[j + 1] - Q[i + 1], uz = Q[j + 2] - Q[i + 2];
                const wx = Q[k] - Q[i], wy = Q[k + 1] - Q[i + 1], wz = Q[k + 2] - Q[i + 2];
                x += uy * wz - uz * wy; y += uz * wx - ux * wz; z += ux * wy - uy * wx;
            }
            const l = Math.hypot(x, y, z) || 1;
            N[v * 3] = x / l; N[v * 3 + 1] = y / l; N[v * 3 + 2] = z / l;
        };
        let rest = null;
        g.morphAttributes.position.forEach((delta, t) => {
            if (normals[t] !== base) return;
            if (!rest) { rest = new Float32Array(n * 3); for (let v = 0; v < n; v++) normalAt(P, v, rest); }
            const Q = P.slice(), moved = [];
            for (let v = 0; v < n; v++) {
                const dx = delta.getX(v), dy = delta.getY(v), dz = delta.getZ(v);
                if (!(dx || dy || dz)) continue;
                Q[v * 3] += dx; Q[v * 3 + 1] += dy; Q[v * 3 + 2] += dz;
                moved.push(v);
            }
            // The moved vertices and their neighbours, whose triangles moved.
            const touched = new Set();
            for (const v of moved) {
                for (let s = start[v]; s < start[v + 1]; s++) {
                    touched.add(idx[tris[s]]); touched.add(idx[tris[s] + 1]); touched.add(idx[tris[s] + 2]);
                }
            }
            const out = new Float32Array(n * 3);
            for (const v of touched) {
                normalAt(Q, v, out);
                out[v * 3] -= rest[v * 3]; out[v * 3 + 1] -= rest[v * 3 + 1]; out[v * 3 + 2] -= rest[v * 3 + 2];
            }
            normals[t] = new THREE.BufferAttribute(out, 3);
        });
    });
}

// The JSON chunk of a binary glTF (.vrm / .glb), or null for anything else.
function glbJson(buffer) {
    if (buffer.byteLength < 20) return null;
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(16, true) !== 0x4e4f534a) return null;  // "glTF", "JSON"
    try {
        return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, view.getUint32(12, true))));
    } catch (e) {
        return null;
    }
}

// Emotion definitions. `cap` is the peak weight for the primary expression —
// kept below 1.0 because full-weight VRoid expressions read as "too raw" /
// over-smiley. `secondary` couples a subtle mouth shape into the emotion so
// faces aren't eyes-only (e.g. a happy face parts the lips slightly). The
// secondary viseme is MAX-blended against live lipsync so speech still wins.
// `blendDuration` is the cross-fade time in seconds. Modelled on airi's
// emotionStates, mapped to the emotions our setEmotion() accepts.
const EMOTION_STATES = {
    neutral:   { name: null,        cap: 0,    blendDuration: 0.6,  secondary: null },
    happy:     { name: "happy",     cap: 0.75, blendDuration: 0.4,  secondary: { aa: 0.2 } },
    sad:       { name: "sad",       cap: 0.7,  blendDuration: 0.4,  secondary: { oh: 0.15 } },
    angry:     { name: "angry",     cap: 0.7,  blendDuration: 0.3,  secondary: { ee: 0.3 } },
    surprised: { name: "surprised", cap: 0.8,  blendDuration: 0.15, secondary: { oh: 0.4 } },
    relaxed:   { name: "relaxed",   cap: 0.7,  blendDuration: 0.5,  secondary: null },
};

// Locomotion. The walk loop is the bundled VRMA below — baked in by design,
// no per-avatar config. Movement is kinematic "treadmill + slide":
// the walk clip plays in place (hips X/Z stripped at load) while the
// controller translates vrm.scene.position and turns toward the travel
// direction. A scene that carries a navigation mesh (room_navmesh.js) holds
// the walk to it and routes it round the furniture; any other scene is open
// ground, and a furnished one will clip through its props.
const WALK_VRMA_URL = "/assets/vrma/walking.vrma";
const MOVE_SPEED = 1.4;               // m/s — casual walk
const MOVE_TURN_SPEED = 6.0;          // rad/s toward the travel direction
// Turning to face you where they stand, at the end of a walk of their own
// (_applyReturnFacing): up to 180°/s, gathering and losing speed at
// 360°/s², so a quarter turn takes 1 s and a half turn 1.5 s. An estimate:
// 1.5 s is the quickest of the paces turning studies set their subjects
// for a half turn (1.5, 2 and 3 s); no measured natural pace was found.
const RETURN_TURN_SPEED = Math.PI;        // rad/s
const RETURN_TURN_ACCEL = 2 * Math.PI;    // rad/s²
const MOVE_ARRIVAL_THRESHOLD = 0.12;  // m — walkTo() stop distance
// Keep the avatar inside the playable area. The grid playground's sky shell
// sits at r=80 and the camera far plane at 100 — past ~35 m the floor's light
// pool is gone and there's nothing to walk to anyway.
const MOVE_BOUNDS_RADIUS = 35;
// Camera-mode fly speed: unclamped free-look, so pitched faster than a
// walking companion — surveying a whole scene at MOVE_SPEED would drag.
const CAMERA_FLY_SPEED = 4.5;
// First person (movement mode "avatar"): you walk the scene as your own
// avatar (Settings → Your avatar) at MOVE_SPEED, the camera at its eyes.
// Look is a drag at OrbitControls' rate (2π per canvas height, as the
// Ctrl + right-drag turn already uses), pitch held just inside ±90° — Unity
// Starter Assets' FirstPersonController clamps at ±90° (TopClamp 90,
// BottomClamp -90); exactly 90° would leave lookAt no forward to turn from.
// The near plane comes in from the scene's 0.1 m so looking down at your
// own chest doesn't cut it open; the far plane stays put.
const FP_PITCH_MAX = Math.PI / 2 - 0.02;
const FP_NEAR = 0.02;
// three-vrm's own defaults for VRMFirstPerson.setup (9 and 10): the camera
// sees the first-person-only layer (your avatar without its head) and not
// the third-person-only one (with it). The XR camera inherits the mask.
const FP_FIRST_PERSON_LAYER = 9;
const FP_THIRD_PERSON_LAYER = 10;
const WALK_FADE_IN = 0.25;           // s — idle/gesture → walk crossfade
const WALK_FADE_OUT = 0.35;           // s — walk → idle settle
// Camera follow smoothing: per-frame lerp factor 1 - exp(-RATE·dt). 5 settles
// in ~0.6 s — a soft trailing dolly rather than a rigid lock.
const CAM_FOLLOW_RATE = 5;

// Staging: the companion moving about on its own (move_around tool, see
// stageMove). Numbers trace to a source; what could not be sourced says so.
// Its own walks are a stroll, not the purposeful MOVE_SPEED: 1.25 m/s is the
// patrol speed of Epic's Behavior Tree Quick Start NPC, inside the preferred
// human walking range (1.10-1.65 m/s).
const STAGE_SPEED = 1.25;
// People reach walking speed by about their third step and stop in about two
// (gait-initiation studies); at ~0.55 s a step that is ~1.0 m/s² up. Stopping
// is Reynolds' "arrival": speed ramps down linearly inside a slowing radius,
// here ~1 m = those two steps.
const STAGE_ACCEL = 1.0;              // m/s²
const STAGE_SLOW_RADIUS = 1.0;        // m
const STAGE_MIN_SPEED = 0.25;         // m/s — floor of the ramp, so it arrives (unsourced)
// "Close" is how near a virtual human may come before people back away:
// 0.51 m mean minimum frontal distance in Bailenson et al. 2003 (immersive
// VR), Hall's intimate/personal boundary being 0.46 m. That is a headset
// figure; on a screen apparent closeness also depends on the lens, so it is
// taken as the look of 0.5 m through the full-body lens (FULL_FOV) and the
// distance is scaled to keep that look under whatever FOV is live.
const STAGE_CLOSE_DISTANCE = 0.5;     // m at FULL_FOV
const STAGE_CLOSE_OFF_CENTRE = 0.10;  // of the frame width, to one side (Jonathan's call, by eye)
// A pause between the legs of a wander: Wait 4 s ± 1 (same Quick Start NPC).
const STAGE_PAUSE_MIN = 3.0;          // s
const STAGE_PAUSE_MAX = 5.0;          // s
// Wander and pace stay inside the central 80% of the frame — Cinemachine's
// composer hard-limit rect (0.8 x 0.8 of the screen).
const STAGE_FRAME_LIMIT = 0.8;
const STAGE_BODY_HALF_WIDTH = 0.25;   // m — shoulders, kept inside that rect (unsourced)
const STAGE_WALK_TIMEOUT_MS = 20000;  // a leg that never arrives stops counting
// Follow-the-camera: re-walk only once the companion has drifted out of the
// composer's dead zone (0.2 of the frame width, Cinemachine default size) and
// the camera has been still for the recentering wait (1 s, same source).
const FOLLOW_DEAD_ZONE = 0.2;
const FOLLOW_SETTLE_S = 1.0;

// Auto-follow camera (movement mode "auto"): a small rule-driven director.
// Home is a wide shot from the front, with the room in it; the closer
// shots are visits. The weights are the share of screen time each shot
// size had in a reference 3D companion stream with a self-directing camera
// (12 minutes, sampled every 2 s: whole body about 0.6, waist-up 0.3,
// close-up 0.1). `yaw` is the concert camera's off-axis angle per shot
// size (stageCut), which also owns the plain full shot (weight 0: the
// director's whole-body shot is the wide one); the director draws its own
// bearing, see AUTO_OFF_AXIS.
const AUTO_SHOTS = [
    { id: "face",  weight: 0.1, yaw: 0 },
    { id: "waist", weight: 0.3, yaw: 20 * Math.PI / 180 },
    { id: "full",  weight: 0,   yaw: 35 * Math.PI / 180 },
    { id: "wide",  weight: 0.6, yaw: 20 * Math.PI / 180, blend: 1, wide: true },
];
// The wide shot is the full shot from further out and a little above,
// measured off standing frames of the same reference: in its room streams
// the character is 0.65, 0.67 and 0.72 of the frame tall on three frames
// (0.64 the median of 25 thumbnails), in its cave stream about 0.8; 0.72
// is the middle of those (0.65 read a little far off — Jonathan). The
// spare frame is split a quarter over the head to a tenth under the feet,
// which puts the centre of the frame AUTO_WIDE_AIM of the way up the body
// (the chest); and the camera is level with the top of the head (shelves
// at that height show edge-on). The full shot fills 1 / FULL_FRAME_PADDING
// of the frame, which gives the distance.
const AUTO_WIDE_FILL = 0.72;
const AUTO_WIDE_AIM = (0.5 - (1 - AUTO_WIDE_FILL) * (0.10 / 0.35)) / AUTO_WIDE_FILL;
// Every held shot in that sample sat within about 20° of the character's
// front (by eye, off the frames). The wider shots stand up to that far to
// either side, drawn afresh for each shot; the face shot is square on.
const AUTO_OFF_AXIS = 20 * Math.PI / 180;
const AUTO_WAIST_BLEND = 0.5;         // waist-up = halfway from the face shot to the full one (unsourced)
// Manga Diary photo framings (framePhoto) — design values, tuned by eye.
const PHOTO_FACE_RISE = 0.06;         // m, head bone (skull base) → centre of the face
const PHOTO_FACE_RADIUS = 0.11;       // m, face "radius" for layout (chin to brow ≈ 0.2 m)
const PHOTO_CLOSEUP_DIST = 0.62;      // × the face view's distance
const PHOTO_WIDE_DIST = 1.5;          // × the full view's distance
const PHOTO_THREE_QUARTER = 28 * Math.PI / 180;
const PHOTO_LOW_RISE = 0.45;          // × distance below the target (~24° up)
const PHOTO_HIGH_RISE = 0.5;          // × distance above it (~27° down)
const PHOTO_DUTCH = 11 * Math.PI / 180;
const PHOTO_MIN_CAMERA_Y = 0.12;      // m, keep the lens above the floor
// Timing. A change of shot wants a motive (Rui/Gupta/Grudin/He 2004,
// "Automating lecture capture and broadcast") — here the companion
// finishing a line, or starting to walk — and no shot is shorter than a
// minimum. Their 5 s minimum (and 10 s limit on a wide shot) is for a
// lecture cut between cameras; on one companion talking it reads as the
// camera pumping in and out. The same reference stream held its shots
// 20-90 s, about 45 s on average, the wide ones longest, so 20 s is the
// minimum here and a wide shot has no limit. At each cue past the minimum
// the shot is drawn by weight from ALL of them, the current one included:
// drawing it again means staying, which is what makes the shares of screen
// time equal the weights and the holds uneven (20 s / (1 - weight) on
// average: about 50 s wide, 29 s waist-up, 22 s face).
const AUTO_MIN_SHOT_S = 20;
const AUTO_SPEECH_END_S = 0.6;        // silence that counts as the end of a line (unsourced)
// Movement is Cinemachine's defaults: shots blend EaseInOut over 2 s, and the
// held shot trails the companion with 1 s position damping, where damping is
// the time to close 99% of the gap: k = 1 - exp(-4.605 dt / T).
const AUTO_BLEND_S = 2.0;
const AUTO_POS_DAMPING_S = 1.0;
// Karaoke groove (_applyPerformance): which body part moves on which beat
// level is sourced there; the sizes are design values (no study reports
// them) — a 2 cm knee bounce, 2 cm / 1.7° sway, 2.3° torso turn, 4° nod.
const GROOVE_BOUNCE_M = 0.02;
const GROOVE_SWAY_M = 0.02;
const GROOVE_SWAY_ROLL = 0.03;
const GROOVE_TWIST = 0.04;
const GROOVE_NOD = 0.07;
const STAGE_DRIFT_MAX = 0.25;         // rad a stage shot may drift (design)
const STAGE_CLOSEUP_BLEND = 0.18;     // stage close-up: 18% of the way from face to full (design)
// Gesture zoom-out (face view only, setting gesture_zoom_out): the face view
// frames the collarbone up, so a deliberate gesture pulls the camera out for
// as long as it plays. Out is quick — Cinemachine's 0.5 s blend for a
// state-driven cut; a 2 s ease would still be on its way when a clap is over
// — and back in is the gentle default 2 s. Once out it stays at least 3 s,
// the low end of a minimum shot in Rui et al., so a short clip does not
// yo-yo the camera and a run of gestures plays out in one shot.
const GESTURE_ZOOM_OUT_S = 0.5;
const GESTURE_ZOOM_BACK_S = 2.0;
const GESTURE_ZOOM_MIN_S = 3.0;

// Swinging round to the front of wherever the companion now faces: 2 s,
// Cinemachine's axis-recentering time (its default for bringing an orbit
// back behind/in front of a target's heading).
const AUTO_TURN_DAMPING_S = 2.0;

// Parsed walking.vrma, shared across avatar swaps (module-level: the FILE is
// avatar-independent; the AnimationClip built from it is not — see
// _ensureWalkAction, which re-binds per VRM).
let walkVrmaPromise = null;

// ── Motion library (idle fidget clips) ─────────────────────────────────
// Driven by models/motion_director.js. A library is a set of VRMA clips with
// metadata (tags, safe cut points — see tools/motion/). The director plays
// them as LAYER CLIPS: one-shot fidgets over whatever idle is running, with
// the same crossfade shape as gestures. They are `auto` in the
// isGestureBusy sense — a tool gesture, emotion, combo or walk always
// pre-empts them, never the other way round. Parsed VRMA files are
// avatar-independent and cached module-level like the walk clip; the
// AnimationClips built from them are per-VRM (see _libraryClipCache,
// cleared on every VRM swap).
const LIBRARY_FPS = 30;
const LAYER_FADE_IN = 0.3;            // s — idle → fidget
const libraryVrmaPromises = new Map();  // url → Promise<VRMAnimation|null>

// ── Return to idle ─────────────────────────────────────────────────────
// How a one-shot clip (gesture, fidget, stopped loop) hands the body back.
// A three.js crossfade is the wrong tool here: fading a clamped action out
// blends toward the pose the bones had when the clip was BOUND (its saved
// "original state", effectively the rest pose), and the live idle only
// takes over once the fade ends — a drift toward rest followed by a jerk
// into the idle. Instead the clip is released outright and every frame
// blends between the pose it left behind and whatever the idle is
// producing right now, with the held pose's share decaying by a short
// half-life. Both sides are re-read per frame, so the result is a true
// crossfade onto live motion and never depends on mixer timing.
const RETURN_HALFLIFE = 0.32;   // s — held pose halves every 0.32 s (gone by ~2 s)
const RETURN_MAX_S = 2.2;

// Humanoid bones the procedural idle does NOT pose. It now owns nearly the
// whole rig — hips, spine, chest, upperChest, shoulders, arms, hands, head,
// legs, feet and fingers — because breath needs the ribcage, the arm drag
// chain runs down to the wrists, and the ankles have to counter the hips to
// keep the feet on the floor. Only the neck and toes are left. Nothing
// writes those, so
// whatever last touched them sticks — after a VRMA clip ends they keep its
// final rotation and the avatar stays half-way into the gesture, shoulders
// and hands frozen. _applyIdle zeroes them every frame instead: in a VRM's
// normalized rig the rest pose IS identity, so zero is the correct
// baseline, and the return blend (above) then eases the clip's pose out of
// them like any other bone. Eyes and jaw are left alone — lookAt and the
// expression manager own those.
const IDLE_NEUTRAL_BONES = ["neck", "leftToes", "rightToes"];

// ── Multi-agent call layout ─────────────────────────────────────────────
// When peer avatars join (multi-agent calls), all characters are spread
// horizontally with this spacing, each turned slightly toward the group
// centre so the composition reads as people standing together, not a
// police lineup. The camera preset widens automatically to fit the row.
const CALL_SPACING_X = 1.1;          // metres between adjacent characters
const CALL_INWARD_YAW = 12 * Math.PI / 180;
// Ctrl + drag a character (_bindCtrlDrag): the wheel resizes them down to
// this, never through zero.
const GRAB_SCALE_MIN = 0.1;
const CALL_FRAME_SIDE_MARGIN = 0.6;  // metres of breathing room past the outermost head

/** How far the orbit camera may pull back: 10 m, or further when the shot
 *  itself starts further out (a wide row, or characters made bigger with
 *  Ctrl + drag) — the controls would otherwise drag it in on update. */
function orbitMaxDistance(preset) {
    const [px, py, pz] = preset.position;
    const [tx, ty, tz] = preset.target;
    return Math.max(10.0, Math.hypot(px - tx, py - ty, pz - tz));
}

// ── WebXR constants ─────────────────────────────────────────────────────
const XR_DOLLY_DISTANCE = 0.8;   // metres in front of the avatar for the VR camera rig
const XR_VR_BG = 0x0e1015;       // solid backdrop for immersive-vr (no passthrough)
// Humanoid bones the proximity touch-detector samples.
const XR_TOUCH_BONES = [
    "head", "neck", "upperChest", "chest", "spine", "hips",
    "leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand",
    "rightShoulder", "rightUpperArm", "rightLowerArm", "rightHand",
    "leftUpperLeg", "leftLowerLeg", "leftFoot",
    "rightUpperLeg", "rightLowerLeg", "rightFoot",
];

class AvatarRenderer {
    constructor() {
        this.libs = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.mixer = null;
        this.idleClipAction = null;
        this._idleVrmaData = null;       // raw idle VRMA — retargetable onto a spawned combo partner at teardown
        // Motion library (see the constants block above). `_layerAction` is
        // the one-shot fidget clip riding on top of the idle.
        this._motionClips = [];
        this._layerAction = null;
        this._libraryClipCache = new Map();
        this._returnBlend = null;        // in-flight clip→idle return (see constants)
        this.vrm = null;
        this._vrmLoadGeneration = 0;     // monotonic — newest loadVRM wins; older results are disposed silently
        this.clock = null;
        this.activeCanvas = null;
        this.rafHandle = null;

        this._lookAtTarget = null;       // THREE.Object3D
        this._headBaseY = 0;             // local head bone Y (for breath anim)
        this._headWorldY = null;         // world head Y (for camera framing)
        this._hipsBasePos = null;        // rest hips translation (clips move it)
        this._meshTopY = null;           // top of VRM bounding box (hair / accessories)
        this._meshBottomY = null;        // bottom of VRM bounding box (feet)
        // Idle physiology (breath, posture, gaze, blink, resting mouth) —
        // one engine per actor, ticked from _applyIdle. See idle_motion.js.
        this._idle = new IdleMotion();
        this._currentVowels = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
        this._currentEmotion = "neutral";
        this._emotionTransitionProgress = 1; // 0..1; 1 = settled
        this._emotionTransitionStart = null; // {exprName: weight} captured on transition start
        this._emotionDecayTimer = null;      // pending settle-toward-neutral (see setEmotion)
        // Face director's face and head (face_motion.js), base avatar only.
        this._face = new FaceMotion(this, EMOTION_STATES);
        this._faceTuningPreview = null;   // the tuning dialog's live values (faceTuning)
        this._poseTuningPreview = null;   // …and its body values (poseTuning)
        this._faceMapPreview = null;      // the tuning dialog's face_map draft (faceMap)
        this._closeUp = null;             // the tuning dialog's view: "face" | "head" | "full" (setCloseUp); null while it's closed
        this._rawSpeakingIntensity = 0;   // set by setSpeakingIntensity()
        this._speakingIntensity = 0;      // smoothed for animation
        this._fullBody = false;           // false = face shot, true = full-body + orbit
        this._perf = null;                // a karaoke performance owns the body (beginPerformance)
        this._stageCam = null;            // its concert camera (stageCut)
        this._orbitControls = null;       // OrbitControls when fullBody mode active
        this._room = null;                // optional GLB environment behind the avatar (see loadRoom)
        this._loadedRoomUrl = null;       // url of the currently-loaded room — idempotency for repeated applies
        this._roomLoadGeneration = 0;     // monotonic — newest loadRoom/clearRoom wins; superseded in-flight loads self-dispose
        this._sceneDefaultPlacement = null; // {x, z, yaw} authored spawn for the current scene, or null (no scene / none set)
        this._bgVideoEl = null;           // looping <video> backdrop for 'imagine_video' backgrounds
        this._bgVideoUrl = null;          // its url — idempotency for repeated applies/reparents
        this._mascotBackdrop = false;     // desktop mascot paints its background (setMascotBackdrop) instead of floating see-through

        // Locomotion state (see the MOVE_* constants above).
        this._moveMode = false;           // manual (WASD) input enabled by the full view toggle
        // 'walk' (WASD drives the actor, which stays facing however it
        // stopped — see _stopWalkAnim), 'auto' (the same walking, with the
        // camera directed for you — see _updateAutoCamera), or 'camera'
        // (WASD flies the camera + orbit target instead; companions are
        // untouched). Only meaningful while _moveMode is on.
        // 'avatar' is first person as yourself: WASD walks your own avatar
        // with the camera at its eyes (_updateFirstPerson).
        this._moveKind = "walk";
        // Your own avatar (Settings → Your avatar), stood up while you walk
        // as yourself (first person, movement mode "avatar"). An actor
        // like a call peer's (_makePeerActor), but never in _peers: nobody
        // lays it out, looks at it or talks through it.
        this._selfPayload = null;         // its avatar payload (setSelfAvatar)
        this._self = null;                // the actor, while one is wanted
        this._fp = null;                  // first-person look: { x, z, yaw, pitch }
        // You on screen beside them, moved by your own face.
        this._onscreen = new OnscreenAvatar(this);
        // Companions turn head and shoulders to you when you're close
        // (face_viewer.js) — the Movement panel's switch / the VR panel's.
        this._faceViewerOn = false;
        this._faceViewer = null;          // FaceViewer, built with three
        this._autoCam = null;             // auto-follow director state, built lazily
        // Staging: the companion's own movement (move_around tool) — see
        // stageMove. While one is in play the follow camera stands still,
        // so the move reads as the companion moving, not the room sliding.
        this._staging = null;             // { close, walk: {resolve, startedAt} | null }
        this._followCam = false;          // keep walking to the spot in front of the camera
        this._gestureZoomOut = true;      // config.gesture_zoom_out (setGestureZoomOut)
        this._gestureZoom = null;         // a pull-out in progress — see _updateGestureZoom
        this._moveActorId = "base";       // which character WASD drives: "base" or a peer id (number keys)
        this._moveInput = { x: 0, z: 0 }; // camera-relative manual direction (x = strafe right, z = forward)
        this._moveTarget = null;          // THREE.Vector3 — walkTo() destination, or null
        this._moveRoute = null;           // the way there across the scene's navigation mesh: corners, then the destination
        this._roomNav = null;             // the current scene's navigation mesh (room_navmesh.js), or null
        this._roomMixer = null;           // plays the current scene's own animations
        // Callbacks a caller (VoiceView) registers for scene/placement
        // persistence — this class does no networking itself. See
        // addRoomLoadedCallback / addBasePlacementSettledCallback.
        this._roomLoadedCallbacks = new Set();
        this._placementSettledCallbacks = new Set();
        this._placed = false;             // the base was Ctrl-dragged this call (_layoutCallAvatars keeps it)
        this._grab = null;                // the Ctrl-drag in progress: { actor, obj, pointerId, offset, turn } (_bindCtrlDrag)
        this._moving = false;             // walk clip + slide currently active
        this._walkAction = null;          // looping walk action, bound to the current VRM's mixer
        this._baseQuat = null;            // vrm.scene orientation as normalised at load (see _setMoveYaw)
        this._moveYaw = 0;                // world yaw locomotion has applied on top of _baseQuat
        this._returnFacingY = null;       // target yaw for the ease-back-to-camera after stopping
        this._camFollowPos = null;        // THREE.Vector3 — smoothed avatar XZ the camera rig is anchored to

        // Peer avatars (multi-agent calls) — peerId → actor object holding
        // its own vrm/mixer/facial-animation state. Unlike the transient
        // combo partner below, peers are persistent call participants with
        // full blink/lipsync/emotion/gesture animation. The facial/idle
        // helpers (_applyIdle/_applyBlink/_applyVowels/_applyEmotion/…) are
        // parameterized over an "actor" — the base avatar's actor is `this`
        // (all the fields already live here), and each peer object carries
        // the same field names.
        this._peers = new Map();
        // Connection ids removePeer has seen — see setPeerAvatar.
        this._removedPeers = new Set();

        // Combo (two-character) gesture state — see playComboGesture.
        this._comboPartner = null;        // { vrm, mixer, action } — SPAWNED second VRM while a combo runs
        this._comboLivePeer = null;       // { peer, action, restore } — live call peer borrowed as the combo partner
        this._comboGeneration = 0;        // monotonic — newest playComboGesture wins; bumped on unload so in-flight loads self-cancel
        this._comboBaseRestore = null;    // { position, quaternion } — base avatar transform to restore on combo end
        this._comboAutoFullBody = false;  // combo auto-enabled full-body framing; undo on unload
        this._gestureAuto = false;        // current base gesture was auto-played by set_emotion (not a deliberate play_gesture)
        this._comboPendingKey = null;     // 'combo:<enum>' of a combo still downloading — counts as running for isComboRunning

        // Hardcoded vowel weight multipliers, calibrated for VRoid Studio's
        // standard viseme blendshapes. Used by _applyVowels to scale lipsync.
        this.expressionMap = { aa: 1.0, ih: 0.7, ou: 0.7, ee: 0.6, oh: 0.8 };

        // ── WebXR / VR state ────────────────────────────────────────────
        this._xrActive = false;           // true while an immersive session is presenting
        this._xrMode = null;              // "immersive-vr" | "immersive-ar"
        this._xrEnvMode = "skybox";       // "passthrough" (AR) | "skybox" — toggled in-session
        this._xrListenersWired = false;   // renderer.xr session listeners attached once
        // Viewer placement + recenter use the WebXR-native reference-space
        // offset (getOffsetReferenceSpace) — no dolly Group. See recenterXR().
        this._xrBaseRefSpace = null;      // base XRReferenceSpace captured at session start (for reset)
        this._xrPendingRecenter = false;  // place the viewer in front on the first XR frame
        this._savedSceneBackground = undefined;
        this._xrFrameCallbacks = new Set(); // per-XR-frame consumers (controllers, touch detection)
        this._xrSessionListeners = new Set(); // VR add-ons notified on session start/end (vr_manager)
        this._preVRMUpdateCallbacks = new Set(); // run after animation poses bones, before vrm.update (ragdoll write-back)
        this._frameCallbacks = new Set();   // flat-mode, once everything is posed, before the draw (the toys)
        // Up on a toy-box mount (models/toys/mounts.js): { note, rate, frame,
        // ahead } while the base companion rides, else null. Their walks
        // then play no walk clip (they stay sat) and go at `rate` × their
        // own pace; a staged walk keeps `frame` × the usual distance from
        // the camera, and `ahead` metres more when it comes close.
        this.riding = null;
        this._xrHandColliderGroup = null; // runtime spring-bone collider group for the VR hands (see attachSpringBoneColliders)
        // Look prefs (lib/render_prefs.js): lighting rig + cursor touch physics.
        this._lights = null;              // { ambient, key, rim, fill, hemi } built in _buildLightRig
        this._lightingPreset = "default"; // LIGHTING_PRESETS key in effect
        this._shadowCatcher = null;       // ShadowMaterial plane under the avatar (shadow presets, no room)
        this._effectsPreset = "off";      // EFFECTS_PRESETS key in effect
        this._look = null;                // LookPost glow pass, only while the preset uses one
        this._portraitBlur = null;        // backdrop blur (px) written by the Portrait preset
        this._lookFxEl = null;            // CSS effects overlay on the full-screen host
        this._art = null;                 // ArtStyle repaint (services/art_style.js), while a style shows or fades
        this._artPref = "off";            // the user's Look → Art style pick
        this._artBackdropCache = null;    // { key, backdrop } — the full host's CSS backdrop as a texture source
        this._moodMarks = null;           // MoodMarks sprites, while the pref is on
        this._ambience = null;            // Ambience particles (services/ambience.js), once any is picked
        this._ambiencePref = "off";       // the user's Look → Ambience pick
        this._toolProps = null;           // tool-motion props + orb (services/tool_props.js), once one is used
        this._moodAmbience = false;       // a deliberate emotion briefly plays its ambience (MOOD_AMBIENCE)
        this._effectsTuning = EFFECTS_PRESETS; // console: edit a preset, then setEffectsPreset(id) again
        this._touchEnabled = true;
        this._touch = null;               // cursor collider state, built lazily by _ensureTouch
        this._touchTuning = TOUCH_TUNING;
        this._touchBase = new WeakMap();  // joint → its authored gravity, restored when the wind dies
        this._headWorldScratch = null;    // reused Vector3 for getHeadWorldPosition
        this._eyeScratch = null;          // reused Vector3 for the XR eye-contact base
    }

    /** Lazily build the renderer/scene/camera, exactly once.
     *
     *  MUST be concurrency-safe: more than one caller can race the cold init.
     *  loadVRM, loadRoom (via configureFromAvatar → _applyBackgroundToActiveHost)
     *  and mount all call this, and _hydrateAvatar fires configureFromAvatar
     *  immediately before loadVRM — so on first paint two callers hit this with
     *  `this.renderer` still null. Without memoisation each would `new
     *  THREE.WebGLRenderer()` and overwrite this.scene/this.renderer, leaving
     *  the avatar added to an orphaned scene the render loop never draws (blank
     *  canvas, and the singleton stays wedged across agent switches). The
     *  in-flight promise makes every concurrent caller await the same init. */
    _ensureRenderer() {
        if (this.renderer) return Promise.resolve();
        if (!this._ensureRendererPromise) {
            this._ensureRendererPromise = this._initRenderer();
        }
        return this._ensureRendererPromise;
    }

    async _initRenderer() {
        this.libs = await loadLibs();
        const { THREE } = this.libs;

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setPixelRatio(window.devicePixelRatio || 1);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this._bindCtrlDrag(this.renderer.domElement);
        this._bindFirstPersonLook(this.renderer.domElement);

        this.scene = new THREE.Scene();
        this._buildLightRig();
        // Look prefs apply now and follow edits from any window (the mascot
        // settings window and the full view write the same localStorage key).
        const prefs = loadRenderPrefs();
        this.setLightingPreset(prefs.lighting);
        this.setEffectsPreset(prefs.effects);
        this.setArtStyle(prefs.art);
        this.setMoodMarks(prefs.moodMarks);
        this.setTouchPhysics(prefs.touch);
        this.setAmbience(prefs.ambience);
        this.setMoodAmbience(prefs.moodAmbience);
        onRenderPrefsChange((p) => {
            this.setLightingPreset(p.lighting);
            this.setEffectsPreset(p.effects);
            this.setArtStyle(p.art);
            this.setMoodMarks(p.moodMarks);
            this.setTouchPhysics(p.touch);
            this.setAmbience(p.ambience);
            this.setMoodAmbience(p.moodAmbience);
        });

        this.camera = new THREE.PerspectiveCamera(FACE_FOV, 1, 0.1, 100);

        // Look-at target: a small empty positioned at the camera by default.
        this._lookAtTarget = new THREE.Object3D();
        this.scene.add(this._lookAtTarget);

        // Apply face preset using the fallback head Y. Once a VRM loads,
        // _captureHeadWorldY re-applies with the model's actual head height.
        this._applyCameraPreset();

        this.clock = new THREE.Timer();

        // mount() may have run before this lazy init completed (the AvatarCanvas
        // host is attached on Owl's child-first mount, while loadVRM kicks off
        // from the parent's onMounted). _reparent / _resize were no-ops back
        // then because this.renderer was null — finish the attach now so the
        // canvas isn't left floating, invisible, in the document.
        if (this.activeCanvas) {
            this._reparent(this.activeCanvas);
            this._resize(this.activeCanvas);
        }
    }

    async loadVRM(url) {
        if (this._loadedVrmUrl === url && this.vrm) {
            return;  // already loaded — idempotent
        }
        const generation = ++this._vrmLoadGeneration;
        // Track the in-flight load so concurrent loadVRMA() calls (the side
        // panel hydration fires both fire-and-forget) can await us instead
        // of bailing on `!this.vrm` mid-swap and leaving the new avatar
        // without its idle clip.
        this._loadingVrmPromise = this._doLoadVRM(url, generation);
        try {
            await this._loadingVrmPromise;
        } finally {
            if (this._vrmLoadGeneration === generation) {
                this._loadingVrmPromise = null;
            }
        }
    }

    /** GLTFLoader with the Draco / meshopt / KTX2 decoders that models
     *  optimised by gltf-transform and similar tools need. The Draco and
     *  Basis decoders locate their own files (import.meta.url), which Vite
     *  bundles, so nothing is downloaded. */
    _gltfLoader() {
        const { GLTFLoader } = this.libs;
        this._draco ??= new DRACOLoader();
        this._ktx2 ??= new KTX2Loader().detectSupport(this.renderer);
        return new GLTFLoader()
            .setDRACOLoader(this._draco)
            .setKTX2Loader(this._ktx2)
            .setMeshoptDecoder(MeshoptDecoder);
    }

    /** Loads a VRM — the base avatar, a peer or a combo partner. A file
     *  carrying lilToon materials also gets three-liltoon, imported only then
     *  (its shader port is 2 MB). Its render passes wrap every
     *  renderer.render while such an avatar is loaded (leaseLilToonRendering);
     *  a scene without one never pays for them. */
    async _loadVrmGltf(url) {
        // A PNG look: an image on a card, rigged as a minimal VRM (png_puppet.js).
        if (isPngLook(url)) return loadPngLook(url, this.camera);
        // An iki look: a rigged 2D character on a card, likewise (iki_puppet.js).
        if (isIkiLook(url)) return loadIkiLook(url, this.camera);
        const { THREE, VRMLoaderPlugin, VRMAnimationLoaderPlugin } = this.libs;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`VRM fetch failed (${res.status}): ${url}`);
        const buffer = await res.arrayBuffer();
        let lilToon = null;
        let core = null;
        if (glbJson(buffer)?.extensionsUsed?.includes(LILTOON_EXTENSION)) {
            lilToon = await import("@mochiya/three-liltoon/vrm");
            core = await import("@mochiya/three-liltoon");
        }
        const loader = this._gltfLoader();
        loader.register((parser) => (lilToon
            ? lilToon.enableLilToonVRM(new VRMLoaderPlugin(parser))
            : new VRMLoaderPlugin(parser)));
        loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
        const gltf = await loader.parseAsync(buffer, THREE.LoaderUtils.extractUrlBase(url));
        if (core) leaseLilToonRendering(gltf.scene, core, this.renderer);
        fillMorphNormals(gltf.scene, THREE);
        nameMorphTargets(gltf);
        return gltf;
    }

    async _doLoadVRM(url, generation) {
        await this._ensureRenderer();
        const { THREE, VRMUtils } = this.libs;

        // Track what URL we're targeting so a rapid second loadVRM(sameUrl)
        // dedupes via the idempotency check at the top of loadVRM.
        this._loadedVrmUrl = url;

        const gltf = await this._loadVrmGltf(url);

        // A newer loadVRM() started while we were awaiting. Dispose our
        // freshly-loaded gltf and bail without touching the live scene —
        // otherwise rapid agent-dropdown switching stacks avatars (each
        // late-arriving load would add itself on top of the current one).
        if (this._vrmLoadGeneration !== generation) {
            try { VRMUtils.deepDispose(gltf.scene); } catch (e) { /* non-fatal */ }
            return;
        }

        // We're the latest. NOW tear down the previous VRM (deferred until
        // here so the old avatar stays rendered during the load — no blank
        // canvas mid-swap). Cached gesture clips were built via
        // createVRMAnimationClip(vrma, oldVrm) which bakes track names
        // against that vrm's per-instance "Normalized_*" helper hierarchy —
        // replaying them on a new model produces a flood of `No target node
        // found for track: Normalized_Hips...` warnings and, worse,
        // _gestureAction.isRunning() stays true on the dead action so
        // _applyIdle bails and the new avatar is stuck in T-pose.
        if (this.vrm) {
            this._placed = false;   // back in the row (as a peer's outfit swap)
            this.scene.remove(this.vrm.scene);
            VRMUtils.deepDispose(this.vrm.scene);
            this.vrm = null;
        }
        if (this.mixer) {
            try { this.mixer.stopAllAction(); } catch (e) { /* non-fatal */ }
            this.mixer = null;
        }
        this.idleClipAction = null;
        this._gestureAction = null;
        this._currentGestureUrl = null;
        if (this._gestureClips) this._gestureClips.clear();
        this._layerAction = null;
        this._libraryClipCache.clear();
        this._releaseQueue = null;   // bone nodes are about to be disposed
        this._returnBlend = null;
        // Partner belongs to the outgoing scene composition — drop it with
        // no exit fade (the base VRM it was staged around is being disposed).
        // Clear the restore snapshot first: it captured the OLD model's
        // transform and must not be applied to the incoming one.
        this._comboBaseRestore = null;
        this._unloadComboPartner({ immediate: true });
        this._walkAction = null;          // was bound to the disposed model's mixer
        this._moving = false;
        this._moveTarget = null;
        this._returnFacingY = null;
        this._camFollowPos = null;        // new model spawns at the origin — re-anchor

        const vrm = gltf.userData.vrm;
        if (!vrm) {
            throw new Error("Loaded GLTF did not contain a VRM model.");
        }
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        vrm.scene.traverse((obj) => {
            if (obj.isMesh) obj.frustumCulled = false;
        });
        this._applyAvatarLook(vrm.scene);
        // Orient the model to face our +Z camera. Instead of hardcoding a
        // per-metaVersion flip (VRM 0.x ships facing +Z, VRM 1.0 facing -Z —
        // but non-standard Blender exports don't always honour that), derive
        // the rotation from the VRM's own declared front direction: rotate so
        // lookAt.faceFront maps onto +Z (toward the camera). For spec-compliant
        // models this reproduces the old metaVersion flip exactly; for odd
        // exports it self-corrects. Ported from moeru-ai/airi's core.ts.
        // NOTE: orientation is hard to unit-check — verify visually in the app
        // that every avatar still faces forward; the `else` branch preserves
        // the previous behaviour if a VRM has no lookAt module.
        const vrmMetaVersion = vrm.meta?.metaVersion;
        const faceFront = vrm.lookAt?.faceFront;
        if (faceFront) {
            const front = faceFront.clone().normalize();
            const q = new THREE.Quaternion().setFromUnitVectors(front, new THREE.Vector3(0, 0, 1));
            vrm.scene.quaternion.premultiply(q);
        } else {
            vrm.scene.rotation.y = vrmMetaVersion === "1" ? 0 : Math.PI;
        }
        vrm.scene.updateMatrixWorld(true);
        // Orientation as normalised above, kept as a QUATERNION. Locomotion
        // composes its travel yaw on top of this (R_y(yaw) ∘ base — see
        // _setMoveYaw) rather than writing rotation.y: the faceFront
        // premultiply can sync the euler to the (±π, ~0, ±π) representation
        // of a 180° turn, and a naive rotation.y write on top of hidden
        // x/z = π yields a MIRRORED yaw (R(π, θ, π) ≡ R_y(π − θ)) — A/D
        // walked the wrong way round while W/S looked fine (sin 0 = sin π).
        this._baseQuat = vrm.scene.quaternion.clone();
        this._moveYaw = 0;
        console.log(`[voice] VRM loaded: metaVersion=${vrmMetaVersion}, faceFront=${faceFront ? faceFront.toArray().map((n) => n.toFixed(2)).join(",") : "n/a"}`);

        this.scene.add(vrm.scene);
        this.vrm = vrm;
        this._armSign = undefined;  // reset — re-detected on first _applyIdle tick
        this._fingerCurl = undefined;  // re-detected per VRM (1.0 rigs may curl on a non-Z axis)
        // The body measurements are this model's: its arm hang, body scan
        // and hand-on-hip spot. Kept across a swap, every later outfit hung
        // its arms at the first model's angle.
        this._armHang = undefined;
        this._bodyScan = undefined;
        this._hipSpots = undefined;
        this._idleOn = undefined;   // the new look's idle event switches, told on its first idle frame
        if (vrm.isRigLook) {
            vrm.tuning = (id, dflt) => this.poseTuning(id, this, dflt);
            // Whole figure or waist up, switched while on screen.
            vrm.onFigure = ({ bottom, top }) => {
                this._meshBottomY = bottom;
                this._meshTopY = top;
                this._applyCameraPreset();
            };
        }
        this.mixer = new THREE.AnimationMixer(vrm.scene);

        // Wire look-at if the VRM has a lookAt module.
        if (vrm.lookAt && this._lookAtTarget) {
            vrm.lookAt.target = this._lookAtTarget;
        }

        // Capture geometry for camera framing:
        // - head bone local Y → breath animation
        // - head bone world Y → reference point for face-shot lower bound
        // - mesh world bounding box → top of hair/accessories + foot floor;
        //   this is what `_cameraPreset` actually fits the camera to. Models
        //   with tall hair, horns, hats or other extensions above the head
        //   bone were being clipped when we framed only by head bone Y.
        // VRMs vary in stature, so framing must follow the actual height.
        try {
            // World matrix wasn't recomputed yet this frame — force it so
            // getWorldPosition + bounding box reflect the y-flip rotation.
            vrm.scene.updateMatrixWorld(true);
            const head = vrm.humanoid?.getNormalizedBoneNode?.("head");
            if (head) {
                this._headBaseY = head.position.y;
                const worldPos = new THREE.Vector3();
                head.getWorldPosition(worldPos);
                this._headWorldY = worldPos.y;
            }
            // Eye line, for framing a close-up (_updateStaging). Eye bones
            // are optional in VRM; the head bone stands in for a model
            // without them.
            const eye = vrm.humanoid?.getNormalizedBoneNode?.("leftEye");
            this._eyeWorldY = eye ? eye.getWorldPosition(new THREE.Vector3()).y : (this._headWorldY ?? null);
            // Rest hips translation. VRMA clips animate it (they carry root
            // motion), and nothing else ever writes it — without restoring
            // this each idle frame the character keeps whatever offset the
            // last clip ended on and drifts a little further with every
            // gesture. See _applyIdle.
            const hipsNode = vrm.humanoid?.getNormalizedBoneNode?.("hips");
            this._hipsBasePos = hipsNode ? hipsNode.position.clone() : null;
            // Captured once, in rest pose, before procedural idle starts —
            // otherwise breath/sway would jitter the camera each frame.
            const box = new THREE.Box3().setFromObject(vrm.scene);
            if (isFinite(box.min.y) && isFinite(box.max.y)) {
                this._meshBottomY = box.min.y;
                this._meshTopY = box.max.y;
            }
        } catch (e) { /* non-fatal */ }

        // Re-aim camera now that we know how tall this VRM is.
        this._applyCameraPreset();

        // Settle spring bones (hair / cloth / accessories) into the model's
        // final orientation + rest pose so they don't visibly lurch to catch
        // up on the first few frames after an avatar / outfit swap.
        try { vrm.springBoneManager?.reset(); } catch (e) { /* non-fatal */ }
        this._vrmExtras = startVrmExtras(gltf, vrm, this.mixer, THREE);
        // VR-session hand colliders survive an avatar swap: the new spring
        // bone manager needs the shared group re-registered.
        this._applySpringCollidersToVRM(vrm);

        // Fresh physiology for the new body — otherwise the incoming model
        // inherits the outgoing one's half-completed weight transfer and
        // starts by settling out of a pose it never held.
        this._idle.reset();
        this._buildVisemeMap(this);
    }

    /**
     * After a VRM loads, discover which expression names it actually exposes
     * for each canonical viseme (aa/ih/ou/ee/oh).
     *
     * VRM 1.0 uses lowercase presets; VRM 0.x uses uppercase A/I/U/E/O.
     * @pixiv/three-vrm v3 normalises most 0.x names automatically, but
     * custom exports from Blender sometimes omit the preset mapping entirely
     * and only include the raw blendshape names. We probe all known aliases
     * and record the first one that resolves so _applyVowels can use it.
     */
    _buildVisemeMap(actor) {
        actor._visemeMap = null;
        const exp = actor.vrm?.expressionManager;
        if (!exp) return;

        // Aliases to probe per canonical vowel, in preference order.
        const ALIASES = {
            aa: ["aa", "A", "viseme_aa", "Fcl_MTH_A", "mouth_a"],
            ih: ["ih", "I", "viseme_ih", "Fcl_MTH_I", "mouth_i"],
            ou: ["ou", "U", "viseme_ou", "Fcl_MTH_U", "mouth_u"],
            ee: ["ee", "E", "viseme_ee", "Fcl_MTH_E", "mouth_e"],
            oh: ["oh", "O", "viseme_oh", "Fcl_MTH_O", "mouth_o"],
        };

        const map = {};
        for (const [canonical, aliases] of Object.entries(ALIASES)) {
            for (const alias of aliases) {
                // getExpression returns undefined/null when unknown.
                if (exp.getExpression?.(alias)) {
                    map[canonical] = alias;
                    break;
                }
            }
        }
        actor._visemeMap = map;

        const found = Object.entries(map).map(([k, v]) => `${k}→${v}`).join(", ");
        const missing = Object.keys(ALIASES).filter((k) => !map[k]);
        console.log("[voice] viseme map:", found || "(none)");
        if (missing.length) {
            console.warn("[voice] missing viseme expressions in this VRM:", missing.join(", "),
                "— mouth will not animate for those vowels.");
        }
    }

    async loadVRMA(url) {
        if (!url) return;
        // Side panel / full view fire loadVRM and loadVRMA concurrently when
        // hydrating after an avatar swap; without this wait we'd see `!vrm`
        // mid-swap and bail, leaving the new model with no canned idle.
        if (this._loadingVrmPromise) {
            try { await this._loadingVrmPromise; } catch (e) { /* */ }
        }
        if (!this.vrm || !this.mixer) return;
        const { GLTFLoader, VRMAnimationLoaderPlugin, createVRMAnimationClip } = this.libs;
        const loader = new GLTFLoader();
        loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
        const gltf = await loader.loadAsync(url);
        const vrma = gltf.userData.vrmAnimations?.[0];
        if (!vrma) return;
        const clip = createVRMAnimationClip(vrma, this.vrm);
        clip.rexclawExpressions = this._vrmaExpressionNames(vrma);
        // Keep the raw VRMA too — it retargets onto any humanoid, so the
        // combo teardown can give a spawned partner this same idle to blend
        // into (see _unloadComboPartner's T-pose note).
        this._idleVrmaData = vrma;
        if (this.idleClipAction) {
            this.idleClipAction.stop();
        }
        this.idleClipAction = this.mixer.clipAction(clip);
        this.idleClipAction.play();
    }

    /** Play a VRMA gesture clip that overrides idle. Crossfades on entry and
     *  exit so transitions don't snap. Cached by URL so re-triggering the same
     *  gesture doesn't reload the file.
     *
     *  With `{ loop: true }` the clip repeats continuously instead of playing
     *  once and fading back to idle — useful for sustained body-language loops
     *  (e.g. a swaying dance, a breathing-heavy stance). The loop owns the body
     *  until another gesture/emotion replaces it or the VRM is reloaded
     *  (outfit/agent swap). Default (`loop: false`) is the original one-shot. */
    /** `keepTravel`: a one-shot clip that walks the hips somewhere (generated
     *  motions do; the built-in gestures stay on the spot) leaves the avatar
     *  standing where the clip ended instead of easing back to where it
     *  started — see _commitTravel. Only honoured inside a 3D scene. */
    async playGesture(url, { loop = false, auto = false, keepTravel = false, toy = false } = {}) {
        // Asked for right after changing into the look it belongs to.
        if (isRigMotion(url) && this._loadingVrmPromise) {
            try { await this._loadingVrmPromise; } catch (e) { /* logged by setOutfit's caller */ }
        }
        if (!this.vrm || !this.mixer || !url) return;
        // A spin or a flip is the whole drawing's on a rig.
        if (this.vrm?.isRigLook) url = rigGestureUrl(url);
        if (isRigMotion(url)) return this._playRigMotion(this, url, loop);
        if (!auto) this.vrm.stopMotion?.();
        // Busy with a toy (toyBusy, set by models/toys/scene_stage.js): the
        // toy routine's clips own the body; anything else would cut it off
        // mid-sip. The face still follows setEmotion.
        if (this.toyBusy && !toy) return;
        // Locomotion owns the body while walking — drop body gestures rather
        // than fight the walk clip for bones (face/emotion blendshapes still
        // apply; they're expressionManager-level).
        if (this._moving) return;
        // A karaoke performance dances the body; gestures wait for it.
        if (this._perf) return;
        // Any new gesture replaces a running (or still-loading) combo — the
        // partner fades out and the base avatar returns to its spot. No-op
        // when no combo is active.
        this._unloadComboPartner();
        // Lazy cache of loaded gesture clips keyed by URL.
        if (!this._gestureClips) this._gestureClips = new Map();
        // If the same gesture is already running, restart it from the beginning
        // rather than ignoring (user clicks "wave" twice → wave twice).
        if (this._gestureAction && this._currentGestureUrl === url) {
            this._gestureAction.reset().fadeIn(0.2).play();
            return loop ? undefined : this._gestureAction;
        }
        let clip = this._gestureClips.get(url);
        if (!clip) {
            try {
                const { GLTFLoader, VRMAnimationLoaderPlugin, createVRMAnimationClip, THREE } = this.libs;
                const loader = new GLTFLoader();
                loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
                const gltf = await loader.loadAsync(url);
                const vrma = gltf.userData.vrmAnimations?.[0];
                if (!vrma) return;
                clip = createVRMAnimationClip(vrma, this.vrm);
                clip.rexclawExpressions = this._vrmaExpressionNames(vrma);
                this._gestureClips.set(url, clip);
            } catch (e) {
                console.error("[voice] gesture load failed", url, e);
                return;
            }
        }
        const { THREE } = this.libs;

        // Crossfade timings. fadeOut is intentionally longer than fadeIn so the
        // settle back to idle is the most generous part of the transition —
        // that's where the previous "snap back" was most jarring.
        const FADE_IN = 0.25;
        const FADE_OUT = 0.5;

        // Stop any in-flight gesture so we don't blend two clips simultaneously.
        if (this._gestureAction) {
            this._gestureAction.fadeOut(0.15);
            const old = this._gestureAction;
            setTimeout(() => { try { old.stop(); } catch (e) { /* */ } }, 200);
        }
        // A deliberate gesture pre-empts any library fidget / word gesture.
        this._stopLayerClip({ resumeIdle: false });

        // Fade the idle out so the gesture isn't fighting it for bone
        // weight. With both at full weight the mixer blends additively
        // ("wave + sway") and the gesture-end transition is sharper because
        // idle is already at full strength when the gesture's weight drops.
        this._fadeIdleOut(this, FADE_IN);

        const action = this.mixer.clipAction(clip);

        // Looping gesture: repeat until something else replaces it. LoopRepeat
        // keeps action.isRunning() true, so _applyIdle stays suppressed and the
        // loop owns the body; the idle clip we faded out above stays out. No
        // "finished" handler — it never fires for a repeating action.
        if (loop) {
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.clampWhenFinished = false;
            action.reset().fadeIn(FADE_IN).play();
            this._gestureAction = action;
            this._currentGestureUrl = url;
            this._gestureAuto = auto;
            return;
        }

        action.setLoop(THREE.LoopOnce, 1);
        // Hold the last frame until the "finished" event releases the clip —
        // the release reads that held pose as the start of the return.
        action.clampWhenFinished = true;
        action.__rxKeepTravel = !!keepTravel;
        action.reset().fadeIn(FADE_IN).play();
        this._gestureAction = action;
        this._currentGestureUrl = url;
        this._gestureAuto = auto;

        // On finish, hand the body straight back to the idle with an
        // inertialized return (see RETURN_HALFLIFE) — no crossfade. The
        // "finished" event fires INSIDE mixer.update(), so the release is
        // queued and performed once the mixer has finished the frame:
        // stopping an action / restoring its bindings mid-update corrupts
        // that frame's blend.
        const onFinished = (ev) => {
            if (ev.action !== action) return;
            this.mixer.removeEventListener("finished", onFinished);
            if (this._gestureAction !== action) return;
            this._gestureAction = null;
            this._currentGestureUrl = null;
            this._queueRelease(this, action);
        };
        this.mixer.addEventListener("finished", onFinished);
        // The one-shot's action, so a caller can wait for it: isRunning()
        // turns false when it finishes or something replaces it.
        return action;
    }

    /** Stop the current gesture — including a looping one, which never ends on
     *  its own — and ease back to idle. Mirrors the one-shot finish crossfade:
     *  keep `_gestureAction` set (and `isRunning()`) through the fade so
     *  procedural idle stays suppressed mid-crossfade, then stop+clear it.
     *  No-op when nothing is playing. */
    stopGesture({ toy = false } = {}) {
        if (this.toyBusy && !toy) return;
        // Combos ride _gestureAction for the base clip, so the fade below
        // covers them too — this additionally retires the partner character
        // and cancels a combo still downloading. No-op when none is active.
        this._unloadComboPartner();
        this._fadeOutBaseGesture();
        this.vrm?.stopMotion?.();
    }

    /** models/tool_motion.js: a tool motion is running on the base avatar (or that peer's),
     *  from its intro to its end, so the neural body motion stays out between its clips too. */
    holdForToolMotion(on, peerId = null) {
        const actor = peerId ? this._peers.get(peerId) : this;
        if (actor) actor._toolMotion = !!on;
    }

    /** True while a DELIBERATE gesture owns the base avatar's body — a
     *  play_gesture clip still running, or any combo. The emotion
     *  auto-gesture (set_emotion) checks this so a "happy" never cuts a
     *  wave or a two-character dance short; auto-played clips themselves
     *  don't count, so emotions still replace each other freely. */
    isGestureBusy() {
        if (this._perf || this.toyBusy) return true;
        if (this._comboPartner || this._comboLivePeer) return true;
        const action = this._gestureAction;
        return !!(action && !this._gestureAuto && action.isRunning());
    }

    /** Fade the base avatar's running gesture (solo clip or combo half)
     *  back to idle. _unloadComboPartner deliberately leaves this action
     *  alone (playGesture/playComboGesture replace it themselves), so every
     *  path that ENDS a combo from the peer side must call this too —
     *  otherwise the base keeps performing its half alone. */
    _fadeOutBaseGesture() {
        const action = this._gestureAction;
        if (!action) return;
        this._gestureAction = null;
        this._currentGestureUrl = null;
        this._queueRelease(this, action);
    }

    // ------------------------------------------------------------------
    // Karaoke performance — models/stage.js drives it
    // ------------------------------------------------------------------

    /** Hand the base avatar's body to a performance. `perf` is
     *  { prepare(delta) → called before the mixer each frame (sets its
     *  dance clips' times and weights, the vowels); bodyWeight: how much
     *  of the body the dance clips hold, 0..1; groove(): the beat phase
     *  for the groove layer, or null; dispose(): drop its clips }. */
    beginPerformance(perf) {
        if (!this.vrm || !this.mixer || !perf) return false;
        if (this._perf) this.endPerformance();
        this._unloadComboPartner();
        this._fadeOutBaseGesture();
        this._stopLayerClip({ resumeIdle: false });
        this._perf = perf;
        return true;
    }

    /** Give the body back: ease from the last danced pose into the idle
     *  (the same inertialized return a gesture gets), drop the clips, and
     *  put the camera back. */
    endPerformance() {
        const perf = this._perf;
        if (!perf) return;
        this._snapshotPose(this);
        this._perf = null;
        try { perf.dispose?.(); } catch (e) { /* non-fatal */ }
        const idle = this.idleClipAction;
        if (idle) {
            try {
                idle.enabled = true;
                idle.stopFading();
                idle.setEffectiveWeight(1);
                idle.play();
            } catch (e) { /* */ }
        }
        this._endStageCamera();
    }

    isPerforming() {
        return !!this._perf;
    }

    _preparePerformance(delta) {
        const perf = this._perf;
        // A baked idle shares the mixer with the dances: it gives way as
        // they take the body (weights sum to one). Without one the mixer
        // holds only the dances, at full weight, and _applyPerformance
        // blends them over the procedural idle.
        const idle = this.idleClipAction;
        try { perf.prepare(delta, { normalize: !idle }); } catch (e) { console.error("[stage] prepare failed", e); }
        if (idle) {
            idle.enabled = true;
            idle.stopFading();
            idle.setEffectiveWeight(Math.max(0, 1 - (perf.bodyWeight || 0)));
            if (!idle.isRunning()) idle.play();
        }
    }

    /** The mixer's dance pose, kept when the procedural idle is about to
     *  write over a dance that holds only part of the body (a crossfade
     *  between a dance and the groove). */
    _capturePerformancePose() {
        const w = this._perf.bodyWeight || 0;
        if (w <= 0.001 || w >= 0.999 || this.idleClipAction) return null;
        const h = this.vrm?.humanoid;
        if (!h) return null;
        const pose = (this._perfPose ||= new Map());
        for (const name of Object.keys(h.humanBones || {})) {
            const node = h.getNormalizedBoneNode?.(name);
            if (!node) continue;
            const q = pose.get(node) || new this.libs.THREE.Quaternion();
            pose.set(node, q.copy(node.quaternion));
        }
        const hips = h.getNormalizedBoneNode?.("hips");
        this._perfHipsPos = hips ? (this._perfHipsPos || new this.libs.THREE.Vector3()).copy(hips.position) : null;
        return pose;
    }

    /** After the idle: blend a partial dance back over it, then lay the
     *  groove on top where no dance holds the body.
     *
     *  Groove (Burger et al. 2014, "Hunting for the beat in the body";
     *  Toiviainen, Luck & Thompson 2010; a swing-dance point-light study):
     *  the vertical bounce locks to the beat and comes from the knees, at
     *  the bottom of the bounce on the beat (a weak but reported tendency);
     *  the sideways sway and torso rotation lock to the bar, the sway
     *  turning midway between beats; and the head trails the body by a
     *  quarter cycle, as expert dancers' do (Sato, Nunome & Ikegami 2015).
     *  No study reports amplitudes, so GROOVE_* are design values. */
    _applyPerformance(delta, dancePose) {
        const perf = this._perf;
        const h = this.vrm?.humanoid;
        if (!h) return;
        const w = perf.bodyWeight || 0;
        if (dancePose) {
            for (const [node, q] of dancePose) node.quaternion.slerp(q, w);
            const hips = h.getNormalizedBoneNode?.("hips");
            if (hips && this._perfHipsPos) hips.position.lerp(this._perfHipsPos, w);
        }
        if (perf.stayInPlace && this._hipsBasePos) {
            // Keep the dance's height (bounces, crouches), drop its travel.
            const hips = h.getNormalizedBoneNode?.("hips");
            if (hips) {
                hips.position.x = this._hipsBasePos.x;
                hips.position.z = this._hipsBasePos.z;
            }
        }
        const g = perf.groove?.();
        const amount = (g?.amount ?? 1) * (1 - w);
        if (!g || amount <= 0.001) return;
        const { THREE } = this.libs;
        const fz = this.vrm.meta?.metaVersion === "0" ? -1 : 1;   // the rig's forward: +Z (1.0) or −Z (0.x)
        const TAU = Math.PI * 2;
        const beatsPerBar = g.beatsPerBar || 4;
        const barPhase = ((g.beatInBar || 0) + g.beatPhase) / beatsPerBar;
        // Bounce: lowest on the beat.
        const down = 0.5 + 0.5 * Math.cos(TAU * g.beatPhase);
        const drop = GROOVE_BOUNCE_M * down * amount;
        // Sway across the bar, turning midway between beats.
        const sway = Math.sin(TAU * (barPhase - 0.5 / beatsPerBar));
        const twist = Math.sin(TAU * barPhase * 2);           // torso rotation over two beats
        // Head a quarter cycle behind the bounce.
        const nod = 0.5 + 0.5 * Math.cos(TAU * (g.beatPhase - 0.25));
        const rot = (name, axis, angle) => {
            const node = h.getNormalizedBoneNode?.(name);
            if (!node || !angle) return;
            const q = (this._grooveQ ||= new THREE.Quaternion());
            node.quaternion.multiply(q.setFromAxisAngle(axis, angle));
        };
        const X = (this._axX ||= new THREE.Vector3(1, 0, 0));
        const Y = (this._axY ||= new THREE.Vector3(0, 1, 0));
        const Z = (this._axZ ||= new THREE.Vector3(0, 0, 1));
        const hips = h.getNormalizedBoneNode?.("hips");
        if (hips) {
            hips.position.y -= drop;
            hips.position.x += fz * GROOVE_SWAY_M * sway * amount;
        }
        // Knees bend to make the drop, feet stay flat: thigh forward α,
        // shin back 2α, foot forward α, with the leg's two halves ≈ equal.
        const thigh = h.getNormalizedBoneNode?.("leftUpperLeg");
        const shin = h.getNormalizedBoneNode?.("leftLowerLeg");
        const legLen = thigh && shin ? Math.max(0.3, Math.abs(shin.position.y) * 2) : 0.8;
        const alpha = Math.acos(Math.max(0.5, 1 - drop / legLen));
        for (const side of ["left", "right"]) {
            rot(`${side}UpperLeg`, X, -fz * alpha);
            rot(`${side}LowerLeg`, X, 2 * fz * alpha);
            rot(`${side}Foot`, X, -fz * alpha);
        }
        rot("hips", Z, GROOVE_SWAY_ROLL * sway * amount);
        rot("spine", Z, -GROOVE_SWAY_ROLL * 0.8 * sway * amount);   // keeps the head over the feet
        rot("spine", Y, GROOVE_TWIST * twist * amount);
        rot("neck", X, fz * GROOVE_NOD * 0.4 * nod * amount);
        rot("head", X, fz * GROOVE_NOD * 0.6 * nod * amount);
    }

    // ------------------------------------------------------------------
    // Stage camera — cuts between the auto-follow shots on the music
    // ------------------------------------------------------------------

    /** Cut to a shot: "face", "waist" or "full". `drift` slowly orbits
     *  within the shot (rad/s) so a held shot stays alive. */
    stageCut(shot, { side = 1, drift = 0 } = {}) {
        if (!this.vrm || !this.camera || !this.libs || this._xrActive) return;
        let def = AUTO_SHOTS.find((s) => s.id === shot) || AUTO_SHOTS[2];
        // The face view's shot is collarbone-up; a singer dancing needs a
        // little more room over the head (design).
        if (def.id === "face") def = { ...def, blend: STAGE_CLOSEUP_BLEND };
        if (!this._stageCam) this._stageCam = { restore: this._cameraOrbit(), orbitWasOn: !!this._orbitControls };
        Object.assign(this._stageCam, { shot: def, side, drift, t: 0 });
        this._disableOrbit();
    }

    _updateStageCamera(delta) {
        const sc = this._stageCam;
        if (!sc.shot || !this.vrm) return;
        sc.t += delta;
        const o = this._autoShotOrbit(sc.shot, sc.side);
        // Drift toward the front, never more than ~14° within one shot.
        o.az -= Math.min(STAGE_DRIFT_MAX, sc.drift * sc.t) * sc.side;
        // The shots are framed on the standing pose; a dance moves the
        // head about (steps, dips, leans). Follow it — fully in a close-up,
        // less the wider the shot — with 0.35 s damping so the camera rides
        // the dance instead of shaking with every bounce (design values).
        const head = this.getHeadWorldPosition();
        if (head && this._headWorldY != null) {
            const ground = this._actorGround(this);
            const k = sc.shot.id === "face" ? 1 : sc.shot.id === "waist" ? 0.6 : 0.3;
            const want = (this._stageFollowWant ||= new this.libs.THREE.Vector3())
                .set(head.x - ground.x, head.y - this._headWorldY, head.z - ground.z).multiplyScalar(k);
            sc.follow ||= want.clone();
            sc.follow.lerp(want, 1 - Math.exp(-delta / 0.35));
            o.target.add(sc.follow);
        }
        this._applyOrbit(o);
    }

    _endStageCamera() {
        const sc = this._stageCam;
        if (!sc) return;
        this._stageCam = null;
        if (this._xrActive) return;
        this._applyCameraPreset();
        if (this._fullBody) this._enableOrbit();
    }

    /** Ask for a clip to be released to the idle at the next safe point —
     *  after the mixer has applied the current frame (see _renderFrame).
     *  Never release inside a mixer callback or between mixer.update and
     *  the pose writers: the released clip's bindings restore their saved
     *  state on stop(), which must not land mid-blend. */
    _queueRelease(actor, action) {
        (actor._releaseQueue ||= []).push(action);
    }

    _flushReleases(actor) {
        const queue = actor._releaseQueue;
        if (!queue || !queue.length) return;
        actor._releaseQueue = [];
        for (const action of queue) this._releaseToIdle(actor, action);
    }

    /** Release a one-shot / stopped clip and hand the body back to the idle
     *  with an inertialized return: snapshot the pose the clip leaves the
     *  bones in, stop it, put the idle back at full weight (the avatar's
     *  VRMA idle resumes where it paused; procedural idle simply writes
     *  again next frame), and let _applyReturnBlend ease out of that
     *  snapshot into the live idle. */
    _releaseToIdle(actor, action) {
        this._snapshotPose(actor);
        // Carried onto the blend so the follow camera can keep telling a
        // clip that travelled from one that swayed on the spot while it
        // eases out (_clipOwnsBody).
        if (actor._returnBlend) actor._returnBlend.keepTravel = !!action.__rxKeepTravel;
        if (action.__rxKeepTravel) this._commitTravel(actor);
        try { action.stop(); } catch (e) { /* */ }
        // Drop it from the mixer's caches. Trimmed library clips are built
        // per play (AnimationUtils.subclip makes a new clip with a new uuid),
        // so without this the mixer retains an action and a full set of
        // per-bone bindings for every gesture ever played - hundreds over a
        // talkative call, none of them ever reachable again.
        if (action.__rxDisposable) {
            try {
                actor.mixer.uncacheAction(action.getClip(), action.getRoot());
                actor.mixer.uncacheClip(action.getClip());
            } catch (e) { /* already gone */ }
        }
        const idle = actor.idleClipAction;
        if (idle) {
            try {
                idle.enabled = true;
                idle.stopFading();
                idle.setEffectiveWeight(1);
                idle.play();
            } catch (e) { /* */ }
        }
    }

    /** Arm the return blend: remember the pose the clip leaves the bones
     *  in, so _applyReturnBlend can ease out of it. */
    _snapshotPose(actor) {
        const h = actor.vrm?.humanoid;
        if (!h) return;
        const snap = new Map();
        for (const name of Object.keys(h.humanBones || {})) {
            const node = h.getNormalizedBoneNode?.(name);
            if (node) snap.set(node, node.quaternion.clone());
        }
        const hips = h.getNormalizedBoneNode?.("hips");
        actor._returnBlend = {
            snap, hips,
            hipsPos: hips ? hips.position.clone() : null,
            t: 0,
        };
    }

    /** Keep the ground a clip covered (playGesture's keepTravel). A clip
     *  moves the avatar by translating the HIPS inside a rig whose root
     *  (vrm.scene) never moved, so the return blend would ease the hips —
     *  and the whole body with them — back to the rest offset: the avatar
     *  walks three metres across the room and then slides home. Instead, fold the
     *  hips' horizontal offset into the root, the way locomotion places the
     *  avatar, and take it out of the snapshot so the blend has nothing left
     *  to slide. Both happen on the release frame, so the body does not move
     *  on screen. Height is left to the blend (a clip that ends mid-crouch
     *  still stands up), and so is facing: they turn back the way they faced.
     *  Only inside a 3D scene — against a flat backdrop there is no "there"
     *  to have walked to, and only the base avatar (peers release through a
     *  plain crossfade, see playPeerGesture). */
    _commitTravel(actor) {
        const st = actor._returnBlend;
        const base = actor._hipsBasePos;
        if (actor !== this || !this._room || !st?.hips || !st.hipsPos || !base || !this.libs) return;
        const { THREE } = this.libs;
        const d = new THREE.Vector3(st.hipsPos.x - base.x, 0, st.hipsPos.z - base.z);
        if (d.lengthSq() < 0.0004) return;   // under 2 cm: a gesture on the spot
        // Hips-local offset → world: the parent chain carries the root's
        // facing (_setMoveYaw ∘ _baseQuat) and any model scale.
        const parent = st.hips.parent;
        if (!parent) return;
        parent.updateWorldMatrix(true, false);
        d.multiply(parent.getWorldScale(new THREE.Vector3()))
            .applyQuaternion(parent.getWorldQuaternion(new THREE.Quaternion()));
        const pos = actor.vrm.scene.position;
        pos.x += d.x;
        pos.z += d.z;
        this._clampToWalkable(pos);
        st.hipsPos.x = base.x;
        st.hipsPos.z = base.z;
        // Deliberately NOT _notifyBasePlacementSettled: that persists the
        // spot per companion + scene, which is the user's call (they walked
        // the avatar there). A generated clip can end anywhere, furniture included
        // — it holds for this session and the saved placement stands.
    }

    /** Per frame, after the idle has posed the bones: on the first frame
     *  measure offset = snapshot ⊗ idle⁻¹ per bone; every frame after,
     *  premultiply a slerp(identity, offset, w) with w decaying by
     *  RETURN_HALFLIFE, so the pose is continuous at release and settles
     *  into whatever the idle is doing right now. */
    /** Polled once per frame: () => {weight, bones, parts, keepHead} or null
     *  (services/neural_motion). Bones are VRM names -> [x,y,z,w], T-pose
     *  relative, in VRM 1.0 axes. */
    /** `peerId` null = the base avatar, else a group-call peer's slot; a
     *  null `fn` removes it. */
    setNeuralMotionProvider(fn, root, peerId = null) {
        this._neuralProviders ||= new Map();
        if (fn) this._neuralProviders.set(peerId, { pose: fn, root });
        else this._neuralProviders.delete(peerId);
    }

    _neuralProviderOf(actor) {
        return this._neuralProviders?.get(actor === this ? null : actor.id) || null;
    }

    /** The pose under the neural layer, in VRM 1.0 axes. The provider polls
     *  this first thing in the frame, before anything is laid over it.
     *  False while that avatar has no model to read. */
    neuralBasePose(bones, out, peerId = null, handRest = null) {
        const actor = this._toolActor(peerId);
        const humanoid = actor?.vrm?.humanoid;
        if (!humanoid) return false;
        const flip = (actor._armSign ?? 1) === 1;
        const fixes = this._neuralHandFixes(actor, handRest);
        const q = this._neuralBaseQuat || (this._neuralBaseQuat = new this.libs.THREE.Quaternion());
        bones.forEach((name, i) => {
            const node = humanoid.getNormalizedBoneNode(name);
            // Under the turn toward the viewer (face_viewer.js), which is
            // laid over whatever this layer outputs: told it starts turned,
            // the model would carry the turn and get it a second time.
            const b = node && (this._faceViewer?.preLayer(actor, name) || node.quaternion);
            if (node) q.set(flip ? -b.x : b.x, b.y, flip ? -b.z : b.z, b.w);
            else q.identity();
            // Fingers back into the model's own rest hand (the inverse of _applyNeuralMotion's).
            const fix = fixes?.get(name);
            if (fix) toModel(q, fix);
            out[i * 4] = q.x;
            out[i * 4 + 1] = q.y;
            out[i * 4 + 2] = q.z;
            out[i * 4 + 3] = q.w;
        });
        return true;
    }

    /** Finger rest corrections for a model that names its rest hand, per
     *  avatar (see neural_motion/hand_retarget.js); null otherwise. */
    _neuralHandFixes(actor, handRest) {
        if (!handRest) return null;
        if (actor._handFixRest !== handRest || actor._handFixVrm !== actor.vrm) {
            actor._handFixRest = handRest;
            actor._handFixVrm = actor.vrm;
            actor._handFixes = handCorrections(this.libs.THREE, actor.vrm?.humanoid, (actor._armSign ?? 1) === 1, handRest);
        }
        return actor._handFixes;
    }

    /** Arms the idle has mid-gesture (a hand on the hip): "left", "right".
     *  Called as a line starts, so it also ends that gesture for good. */
    neuralTakeArms(peerId = null) {
        const idle = this._toolActor(peerId)?._idle;
        const sig = idle?.sig;
        idle?.holdHip();
        return [sig?.hipL > 0.02 && "left", sig?.hipR > 0.02 && "right"].filter(Boolean);
    }

    /** Shuffling: where the character ended up stays, idle included, so the
     *  hips carry the offset every frame rather than the pose gliding home. */
    _applyNeuralRoot(actor, delta, flip, gate = 1) {
        const THREE = this.libs.THREE;
        const hips = actor.vrm?.humanoid?.getNormalizedBoneNode("hips");
        const anchor = actor._neuralAnchor || (actor._neuralAnchor = { pos: new THREE.Vector3(), yaw: 0, q: new THREE.Quaternion() });
        const root = this._neuralProviderOf(actor)?.root?.();
        const sign = flip ? -1 : 1;
        const ease = 1 - Math.exp(-NEURAL_ANCHOR_RATE * delta);
        // A root that isn't three finite numbers counts as home; while
        // something else owns the body (`gate` easing to 0) it heads home.
        const [x, z, yaw] = root && [root[0], root[1], root[2]].every(Number.isFinite)
            ? [root[0] * gate, root[1] * gate, root[2] * gate] : [0, 0, 0];
        anchor.pos.x += (sign * x - anchor.pos.x) * ease;
        anchor.pos.z += (sign * z - anchor.pos.z) * ease;
        // The short way round: a yaw whole turns away (a stale or wound-up root) is the
        // same facing, never a spin.
        anchor.yaw += Math.atan2(Math.sin(yaw - anchor.yaw), Math.cos(yaw - anchor.yaw)) * ease;
        anchor.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, anchor.yaw);
        if (!hips) return anchor;
        hips.position.add(anchor.pos);
        hips.quaternion.premultiply(anchor.q);
        return anchor;
    }

    /** Slerp the posed bones toward the neural pose. After the idle and the
     *  mixer, so it overrides by weight instead of fighting them, and before
     *  the face. Anything authored beats it: a clip, a walk, a performance
     *  or roaming owns the body, while the weight keeps easing underneath. */
    _applyNeuralMotion(actor, delta) {
        // A drawn rig standing on its own idle (rig_idle.js) has no use for it.
        if (actor.vrm?.isRigLook && actor.vrm.drawnIdle) return;
        const provider = this._neuralProviderOf(actor);
        if (!provider && !actor._neuralAnchor) return;
        const pose = provider?.pose();
        // Fades rather than cuts: a clip starting right after a line would
        // otherwise drop the whole pose in one frame.
        // A tool motion owns the body for its whole run, the seams between its clips included,
        // and a toy routine for its own. So does a walk of their own
        // (stageMove), first step to last: the pauses between the legs of a
        // pace are part of it, not a few seconds of body language cut off
        // again by the next leg.
        const st = actor === this ? this._staging : null;
        const busy = actor._gestureAction?.isRunning() || actor._layerAction?.isRunning()
            || actor._moving || st?.walk || st?.queue.length || actor._perf || actor._roam
            || actor.toyBusy || actor._toolMotion;
        // Coming back it rides the clip's own return curve (RETURN_HALFLIFE):
        // at the yield rate it was at full weight while the held pose was
        // still easing out underneath, which read as a snap.
        const gateRate = busy ? NEURAL_YIELD_RATE : Math.LN2 / RETURN_HALFLIFE;
        actor._neuralGate = (actor._neuralGate ?? 1) + ((busy ? 0 : 1) - (actor._neuralGate ?? 1))
            * (1 - Math.exp(-gateRate * delta));
        // The root and the idle's hip hold yield with the pose: ahead of the
        // gate they kept moving the hips under a walk or a toy's clip
        // whenever the companion spoke.
        if (pose && actor._neuralGate >= 0.002) actor._idle?.holdHip();
        const anchor = this._applyNeuralRoot(actor, delta, (actor._armSign ?? 1) === 1, actor._neuralGate);
        if (!pose) {
            actor._neuralFootIk?.reset();
            return;
        }
        const weight = pose.weight * actor._neuralGate;
        if (weight < 0.002) {
            actor._neuralFootIk?.reset();
            return;
        }
        const humanoid = actor.vrm?.humanoid;
        if (!humanoid) return;
        const THREE = this.libs.THREE;
        const target = this._neuralQuat || (this._neuralQuat = new THREE.Quaternion());
        const extra = this._neuralExtra || (this._neuralExtra = new THREE.Quaternion());
        // VRoid-style rigs are yawed 180° from VRM 1.0 axes in normalized
        // space; conjugating by that yaw negates x and z.
        const flip = (actor._armSign ?? 1) === 1;
        const read = (q, arr) => (flip ? q.set(-arr[0], arr[1], -arr[2], arr[3])
                                       : q.set(arr[0], arr[1], arr[2], arr[3]));
        const fixes = this._neuralHandFixes(actor, pose.handRest);
        const missingUpperChest = !humanoid.getNormalizedBoneNode("upperChest");
        for (const [name, arr] of pose.bones) {
            const part = neuralPartOf(name);
            if (!pose.parts.has(part) || (pose.keepHead && part === "head")) continue;
            const bone = humanoid.getNormalizedBoneNode(name);
            if (!bone) continue;
            const fix = fixes?.get(name);
            if (fix) {
                // A finger from the model's rest hand into this avatar's, then the rig's axes.
                toAvatar(target.set(arr[0], arr[1], arr[2], arr[3]), fix);
                if (flip) target.set(-target.x, target.y, -target.z, target.w);
            } else {
                read(target, arr);
            }
            if (name === "chest" && missingUpperChest && pose.bones.has("upperChest")) {
                target.multiply(read(extra, pose.bones.get("upperChest")));
            }
            if (name === "hips") target.premultiply(anchor.q);
            bone.quaternion.slerp(target, weight);
        }
        if (!pose.parts.has("legs") || !actor._hipsBasePos) return;
        // The legs need the pelvis under them, and feet that stay put.
        const hips = humanoid.getNormalizedBoneNode("hips");
        const sign = flip ? -1 : 1;
        const spot = this._neuralHips || (this._neuralHips = new THREE.Vector3());
        spot.set(sign * pose.hips[0], pose.hips[1], sign * pose.hips[2]).add(actor._hipsBasePos).add(anchor.pos);
        hips.position.lerp(spot, weight);
        if (!pose.feet || !pose.parts.has("footik")) return;
        if (actor._neuralFootIk?.vrm !== actor.vrm) {
            actor._neuralFootIk = new FootIk(THREE, actor.vrm, actor._hipsBasePos.y, flip ? -1 : 1);
            actor._neuralFootIk.vrm = actor.vrm;
        }
        actor._neuralFootIk.update(delta, weight, pose.feet);
    }

    _applyReturnBlend(actor, delta) {
        const st = actor._returnBlend;
        if (!st) return;
        // Weight 1 on the release frame, decaying by RETURN_HALFLIFE.
        const w = Math.exp(-st.t * Math.LN2 / RETURN_HALFLIFE);
        if (st.t > RETURN_MAX_S || w < 0.02) {
            actor._returnBlend = null;
            return;
        }
        for (const [node, q] of st.snap) {
            // Toward the held pose by w — so w=1 IS the held pose and w=0 is
            // whatever the idle just wrote. Both sides are re-read every
            // frame, so nothing depends on when the mixer last ran.
            node.quaternion.slerp(q, w);
        }
        if (st.hips && st.hipsPos) st.hips.position.lerp(st.hipsPos, w);
        st.t += delta;
    }

    // ------------------------------------------------------------------
    // Motion library: idle fidget clips (see constants block)
    // ------------------------------------------------------------------

    /** Fade the actor's idle VRMA out of the blend (no-op with procedural
     *  idle, which _applyIdle suspends on its own while a clip runs). */
    _fadeIdleOut(actor, dur) {
        // A new clip is taking the body — any in-flight return to idle is
        // over (it would fight the incoming clip for the same bones).
        actor._returnBlend = null;
        if (actor.idleClipAction) {
            try { actor.idleClipAction.fadeOut(dur); } catch (e) { /* */ }
        }
    }

    /** Bring the idle VRMA back after a gesture / fidget / walk. */
    _fadeIdleIn(actor, dur) {
        if (actor.idleClipAction) {
            try { actor.idleClipAction.reset().fadeIn(dur).play(); } catch (e) { /* */ }
        }
    }

    /** Install (or clear) the director's clip library. Entries carry an
     *  absolute `url` plus the manifest metadata. */
    setMotionLibrary(entries) {
        this._motionClips = Array.isArray(entries) ? entries.filter((e) => e && e.url) : [];
        if (!this._motionClips.length) {
            this._stopLayerClip({ resumeIdle: true });
            for (const peer of this._peers.values()) this._stopLayerClip({ resumeIdle: true }, peer);
        }
    }

    isLayerClipRunning(actor = this) {
        return !!(actor._layerAction && actor._layerAction.isRunning());
    }

    /** Parsed VRMA for a library url — module-level cache, avatar-independent. */
    _loadLibraryVrma(url) {
        let p = libraryVrmaPromises.get(url);
        if (!p) {
            const { GLTFLoader, VRMAnimationLoaderPlugin } = this.libs;
            const loader = new GLTFLoader();
            loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
            p = loader.loadAsync(url)
                .then((gltf) => gltf.userData.vrmAnimations?.[0] || null)
                .catch((e) => {
                    libraryVrmaPromises.delete(url);   // allow a retry
                    console.error("[voice] motion clip load failed", url, e);
                    return null;
                });
            libraryVrmaPromises.set(url, p);
        }
        return p;
    }

    /** AnimationClip for a library entry, bound to the actor's current VRM. */
    async _loadLibraryClip(actor, entry) {
        const cached = actor._libraryClipCache.get(entry.url);
        if (cached) return cached;
        const vrmAtCall = actor.vrm;
        const vrma = await this._loadLibraryVrma(entry.url);
        if (!vrma || actor.vrm !== vrmAtCall || !actor.vrm) return null;
        const { createVRMAnimationClip } = this.libs;
        const clip = createVRMAnimationClip(vrma, actor.vrm);
        clip.rexclawExpressions = this._vrmaExpressionNames(vrma);
        actor._libraryClipCache.set(entry.url, clip);
        return clip;
    }

    /** Play a library clip as a one-shot layer over the idle (fidget or
     *  speech gesture). The clip ends at `cut` (seconds) when given, else at
     *  its annotated `recovery` point (where the motion has settled — the
     *  tail after it is a static hold), else at its end; the return to idle
     *  is inertialized like a gesture's. Yields to a tool gesture, a combo
     *  or locomotion; returns false when it did not play. */
    async playLibraryClip(entry, opts = {}) {
        return this._playLibraryClip(this, entry, opts);
    }

    /** playLibraryClip on a peer (its motion director's fidgets and speech
     *  gestures). */
    async playPeerLibraryClip(peerId, entry, opts = {}) {
        const peer = this._peers.get(peerId);
        return peer ? this._playLibraryClip(peer, entry, opts) : false;
    }

    isPeerLayerClipRunning(peerId) {
        const peer = this._peers.get(peerId);
        return !!peer && this.isLayerClipRunning(peer);
    }

    stopPeerLayerClip(peerId) {
        const peer = this._peers.get(peerId);
        if (peer) this._stopLayerClip({ resumeIdle: true }, peer);
    }

    async _playLibraryClip(actor, entry, { cut = null, trimLeadIn = false } = {}) {
        if (!actor.vrm || !actor.mixer || !entry?.url) return false;
        const combo = actor === this ? this._comboPartner || this._comboLivePeer
            : this._comboLivePeer?.peer === actor;
        const busy = () => actor._moving || combo
            || (actor._gestureAction && actor._gestureAction.isRunning());
        if (busy()) return false;
        const vrmAtCall = actor.vrm;
        const full = await this._loadLibraryClip(actor, entry);
        if (!full || actor.vrm !== vrmAtCall || !actor.mixer || busy()) return false;
        const { THREE } = this.libs;
        let clip = full;
        let end = cut && cut > 0.5 ? cut : null;
        if (!end && entry.recovery > 0.5 && entry.recovery < full.duration - 0.1) end = entry.recovery;
        // trimLeadIn drops the clip's dead run-up (its annotated `startup`),
        // so the gesture's stroke lands sooner. Speech gestures ask for it:
        // the pick round-trips while the line is already being spoken, and
        // this buys back part of that lag. Fidgets don't — nothing is
        // waiting on them, and the run-up is what makes them look unhurried.
        let start = 0;
        if (trimLeadIn && entry.startup > 0.05) {
            start = Math.min(entry.startup, (end || full.duration) - 0.5);
        }
        if (start > 0.02 || (end && end < full.duration - 0.05)) {
            // The library's own rate when it declares one — subclip works in
            // frames, so trimming at the wrong rate moves every cut point.
            const fps = entry.fps > 0 ? entry.fps : LIBRARY_FPS;
            const from = Math.round(Math.max(0, start) * fps);
            const to = Math.round((end || full.duration) * fps);
            if (to - from >= 2) {
                clip = THREE.AnimationUtils.subclip(full, `${full.name}|${from}-${to}`, from, to, fps);
            }
        }
        // Replace a running layer clip without bouncing through the idle.
        this._stopLayerClip({ resumeIdle: false }, actor);
        const mixer = actor.mixer;
        const action = mixer.clipAction(clip);
        // Only the trimmed copy is throwaway — `full` is the cached clip
        // _loadLibraryClip hands back for every future play of this entry, so
        // it must survive. See the uncache in _releaseToIdle.
        action.__rxDisposable = clip !== full;
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;   // hold the last frame until released
        this._fadeIdleOut(actor, LAYER_FADE_IN);
        action.reset().fadeIn(LAYER_FADE_IN).play();
        actor._layerAction = action;
        const onFinished = (ev) => {
            if (ev.action !== action) return;
            mixer.removeEventListener("finished", onFinished);
            if (actor._layerAction !== action) return;
            actor._layerAction = null;
            this._queueRelease(actor, action);   // after the mixer's frame, see _flushReleases
        };
        mixer.addEventListener("finished", onFinished);
        return true;
    }

    /** End the running layer clip now (no-op when none). With `resumeIdle`
     *  it hands back to the idle via the inertialized return; without, the
     *  caller (gesture, walk, combo) is taking the body itself and the clip
     *  just fades under it. */
    /** End the running fidget / speech gesture and ease back to idle.
     *  No-op when none is playing. Used on barge-in. */
    stopLayerClip() {
        this._stopLayerClip({ resumeIdle: true });
    }

    _stopLayerClip({ resumeIdle }, actor = this) {
        const action = actor._layerAction;
        if (!action) return;
        actor._layerAction = null;
        if (resumeIdle) {
            this._queueRelease(actor, action);
            return;
        }
        try { action.fadeOut(0.15); } catch (e) { /* */ }
        setTimeout(() => { try { action.stop(); } catch (e) { /* */ } }, 200);
    }

    // ------------------------------------------------------------------
    // Combo (two-character) gestures
    // ------------------------------------------------------------------

    /** Play a two-character combo gesture: the base avatar plays
     *  `combo.vrma_url` while a second VRM (`combo.partner_vrm_url`) is
     *  loaded into the scene playing `combo.partner_vrma_url` at the same
     *  time. Placement fields (offsets in metres, yaw in degrees) position
     *  both characters so independently-authored clips line up — dancing
     *  together, hugging, etc.
     *
     *  Both mixers tick with the same delta in _animate, so the clips stay
     *  in sync for free. With `loop` both repeat until another gesture /
     *  'idle' / set_emotion replaces them; one-shot combos end when the BASE
     *  clip finishes. Either way the partner is then disposed and the base
     *  avatar returns to where it stood (see _unloadComboPartner).
     *
     *  Partner VRMs are intentionally NOT cached: clips bake track names
     *  against a specific VRM instance and the model is disposed on unload —
     *  the browser HTTP cache makes replays cheap without holding tens of MB
     *  of geometry between plays. */
    async playComboGesture(combo) {
        if (!this.vrm || !this.mixer || this.toyBusy) return false;
        if (!combo?.vrma_url || !combo?.partner_vrm_url || !combo?.partner_vrma_url) return false;
        // Already performing (or still loading) THIS combo: nothing to
        // restage. Starting is idempotent on purpose — two companions
        // "joining" each other's dance otherwise ping-pong: each start
        // re-notifies the partner, who starts it again, forever.
        const key = this._comboKey(combo);
        if (this.isComboRunning(combo)) return false;
        this._comboPendingKey = key;
        // Locomotion owns the body while walking — same rule as playGesture.
        if (this._moving) return;
        const { THREE, GLTFLoader, VRMUtils, VRMAnimationLoaderPlugin,
                createVRMAnimationClip } = this.libs;

        const generation = ++this._comboGeneration;
        const vrmAtCall = this.vrm;

        // If the combo's partner character is ALREADY standing in the call
        // as a live peer avatar, borrow that model for the combo instead of
        // spawning a duplicate copy of the same character.
        const livePeer = this._findLiveComboPartner(combo);

        let partnerGltf = null;
        let baseVrma = null;
        let partnerVrma = null;
        try {
            const loadClip = async (url) => {
                const loader = new GLTFLoader();
                loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
                const gltf = await loader.loadAsync(url);
                return gltf.userData.vrmAnimations?.[0] || null;
            };
            if (livePeer) {
                [baseVrma, partnerVrma] = await Promise.all([
                    loadClip(combo.vrma_url),
                    loadClip(combo.partner_vrma_url),
                ]);
            } else {
                [partnerGltf, baseVrma, partnerVrma] = await Promise.all([
                    this._loadVrmGltf(combo.partner_vrm_url),
                    loadClip(combo.vrma_url),
                    loadClip(combo.partner_vrma_url),
                ]);
            }
        } catch (e) {
            console.error("[voice] combo gesture load failed", combo.gesture_enum, e);
            return;
        }

        if (this._comboPendingKey === key) this._comboPendingKey = null;
        const partnerVrm = livePeer ? livePeer.vrm : partnerGltf?.userData?.vrm;
        // Superseded while downloading — a newer combo started, something
        // unloaded us (another gesture / 'idle' bumps _comboGeneration via
        // _unloadComboPartner), the base VRM was swapped, or the live peer
        // left the call / swapped outfits mid-download. Dispose any freshly
        // loaded partner and bail without touching the scene.
        if (generation !== this._comboGeneration || this.vrm !== vrmAtCall
            || !partnerVrm || !baseVrma || !partnerVrma
            || (livePeer && (!this._peers.has(livePeer.id) || livePeer.vrm !== partnerVrm))) {
            if (partnerGltf) {
                try { VRMUtils.deepDispose(partnerGltf.scene); } catch (e) { /* non-fatal */ }
            }
            return;
        }

        // Replace whatever combo/gesture is running before staging the pair.
        this._unloadComboPartner({ immediate: true, keepGeneration: true });

        // Placement rotation from the combo's config (degrees → radians).
        // Euler order YXZ premultiplied over the face-the-camera base reads
        // as: yaw turns the character on the spot, pitch tips it forward /
        // backward (90 = lying on its back), roll tilts it sideways —
        // identity when all three are 0, so plain standing combos are
        // untouched.
        const DEG = Math.PI / 180;
        const comboRotation = (yaw, pitch, roll) => new THREE.Quaternion().setFromEuler(
            new THREE.Euler((pitch || 0) * DEG, (yaw || 0) * DEG, (roll || 0) * DEG, "YXZ"));

        let partnerMixer;
        if (livePeer) {
            // ── Live peer as partner ─────────────────────────────────────
            // Snapshot its call-layout pose so _unloadComboPartner can put
            // it back where it stood, then apply the combo placement. Its
            // facial pipeline (lipsync/blink/emotion) keeps running — only
            // the body animation is taken over by the combo clip.
            this._comboLivePeer = {
                peer: livePeer,
                action: null,   // filled below once the action exists
                restore: {
                    position: partnerVrm.scene.position.clone(),
                    quaternion: partnerVrm.scene.quaternion.clone(),
                    scale: partnerVrm.scene.scale.clone(),
                },
            };
            partnerVrm.scene.quaternion.copy(livePeer._baseQuat || partnerVrm.scene.quaternion)
                .premultiply(comboRotation(combo.partner_yaw, combo.partner_pitch, combo.partner_roll));
            partnerVrm.scene.position.set(
                combo.partner_offset_x || 0,
                combo.partner_offset_y || 0,
                combo.partner_offset_z || 0,
            );
            const liveScale = combo.partner_scale || 1;
            if (liveScale !== 1) partnerVrm.scene.scale.setScalar(liveScale);
            partnerVrm.scene.updateMatrixWorld(true);
            try { partnerVrm.springBoneManager?.reset(); } catch (e) { /* non-fatal */ }
            // The peers render loop already ticks this mixer every frame —
            // _comboPartner stays null so it isn't double-ticked.
            partnerMixer = livePeer.mixer;
        } else {
            // ── Spawned partner setup — mirrors parts of _doLoadVRM ──────
            VRMUtils.removeUnnecessaryVertices(partnerGltf.scene);
            VRMUtils.combineSkeletons(partnerGltf.scene);
            partnerVrm.scene.traverse((obj) => {
                if (obj.isMesh) obj.frustumCulled = false;
            });
            this._applyAvatarLook(partnerVrm.scene);
            // Normalise facing exactly like the base avatar (VRM 0.x vs 1.0),
            // then compose the configured rotation + placement on top.
            const faceFront = partnerVrm.lookAt?.faceFront;
            if (faceFront) {
                const front = faceFront.clone().normalize();
                const q = new THREE.Quaternion().setFromUnitVectors(front, new THREE.Vector3(0, 0, 1));
                partnerVrm.scene.quaternion.premultiply(q);
            } else {
                partnerVrm.scene.rotation.y = partnerVrm.meta?.metaVersion === "1" ? 0 : Math.PI;
            }
            partnerVrm.scene.quaternion.premultiply(
                comboRotation(combo.partner_yaw, combo.partner_pitch, combo.partner_roll));
            partnerVrm.scene.position.set(
                combo.partner_offset_x || 0,
                combo.partner_offset_y || 0,
                combo.partner_offset_z || 0,
            );
            const partnerScale = combo.partner_scale || 1;
            if (partnerScale !== 1) partnerVrm.scene.scale.setScalar(partnerScale);
            partnerVrm.scene.updateMatrixWorld(true);
            try { partnerVrm.springBoneManager?.reset(); } catch (e) { /* non-fatal */ }
            this.scene.add(partnerVrm.scene);
            partnerMixer = new THREE.AnimationMixer(partnerVrm.scene);
        }

        // ── Base placement — restored by _unloadComboPartner ─────────────
        this._comboBaseRestore = {
            position: this.vrm.scene.position.clone(),
            quaternion: this.vrm.scene.quaternion.clone(),
        };
        this.vrm.scene.position.set(
            combo.base_offset_x || 0,
            combo.base_offset_y || 0,
            combo.base_offset_z || 0,
        );
        // Compose the config rotation over the load-time orientation the same
        // way locomotion does (R ∘ _baseQuat) — see the mirrored-yaw note in
        // _doLoadVRM.
        this.vrm.scene.quaternion.copy(this._baseQuat).premultiply(
            comboRotation(combo.base_yaw, combo.base_pitch, combo.base_roll));
        this.vrm.scene.updateMatrixWorld(true);

        // Two characters need the wide shot; restore the face-shot on unload
        // only if we were the ones who switched. HMDs own the camera in XR.
        if (!this._fullBody && !this._xrActive) {
            this._comboAutoFullBody = true;
            this.setFullBodyMode(true);
        } else if (livePeer && !this._xrActive) {
            // Already full-body (the usual group-call state): nothing above
            // re-framed, so do it here — centre on the pair at their combo
            // spots and re-anchor the follow camera, exactly as the spawned
            // branch does via _applyCameraPreset after registering the
            // partner. Without this the follow cam pans with the base's
            // move to its offset and the shot sits off-centre.
            this._applyCameraPreset();
        }

        // ── Actions — mirrors playGesture's crossfade choreography ───────
        const FADE_IN = 0.25;
        const FADE_OUT = 0.5;
        if (this._gestureAction) {
            const old = this._gestureAction;
            old.fadeOut(0.15);
            setTimeout(() => { try { old.stop(); } catch (e) { /* */ } }, 200);
        }
        this._stopLayerClip({ resumeIdle: false });
        this._fadeIdleOut(this, FADE_IN);
        if (livePeer) {
            // The combo clip takes over the peer's body: retire any running
            // peer gesture and fade its idle out, exactly like the base side.
            if (livePeer._gestureAction) {
                const oldPeer = livePeer._gestureAction;
                oldPeer.fadeOut(0.15);
                setTimeout(() => { try { oldPeer.stop(); } catch (e) { /* */ } }, 200);
            }
            if (livePeer.idleClipAction) {
                livePeer.idleClipAction.fadeOut(FADE_IN);
            }
        }
        const baseAction = this.mixer.clipAction(createVRMAnimationClip(baseVrma, this.vrm));
        const partnerAction = partnerMixer.clipAction(createVRMAnimationClip(partnerVrma, partnerVrm));
        for (const action of [baseAction, partnerAction]) {
            if (combo.loop) {
                action.setLoop(THREE.LoopRepeat, Infinity);
                action.clampWhenFinished = false;
            } else {
                action.setLoop(THREE.LoopOnce, 1);
                action.clampWhenFinished = true;  // hold last pose so fadeOut has a source
            }
            action.reset().fadeIn(FADE_IN).play();
        }
        // The base action doubles as _gestureAction so every existing rule —
        // procedural-idle suppression, stopGesture's 'idle' sentinel, the
        // replace-on-new-gesture path — applies to combos unmodified. The
        // synthetic URL key can't collide with a solo replay of the same file.
        this._gestureAction = baseAction;
        this._gestureAuto = false;
        this._currentGestureUrl = `combo:${combo.gesture_enum || combo.vrma_url}`;
        if (livePeer) {
            // Registering the action as the peer's gesture keeps its
            // procedural idle suppressed for the duration; _comboPartner
            // stays null so the peers render loop remains the only ticker.
            livePeer._gestureAction = partnerAction;
            livePeer._gestureAuto = false;
            livePeer._currentGestureUrl = this._currentGestureUrl;
            this._comboLivePeer.action = partnerAction;
            this._comboPartner = null;
        } else {
            this._comboPartner = { vrm: partnerVrm, mixer: partnerMixer, action: partnerAction };
            // A partner staged mid-VR-session gets the hand colliders too,
            // like every other character.
            this._applySpringCollidersToVRM(partnerVrm);
            // Re-frame now that the partner is registered: the earlier
            // full-body switch ran before _comboPartner was set, so its
            // preset framed the base alone — with a wide partner_offset (or a
            // base_offset shifting the pair) the partner could sit outside
            // the shot. _cameraPreset counts the combo partner like a peer.
            if (!this._xrActive) this._applyCameraPreset();
        }

        if (combo.loop) return;  // loops end only by replacement — no finish event

        const onFinished = (ev) => {
            if (ev.action !== baseAction) return;
            this.mixer.removeEventListener("finished", onFinished);
            baseAction.fadeOut(FADE_OUT);
            this._fadeIdleIn(this, FADE_OUT);
            setTimeout(() => {
                if (this._gestureAction === baseAction) {
                    try { baseAction.stop(); } catch (e) { /* */ }
                    this._gestureAction = null;
                    this._currentGestureUrl = null;
                }
            }, FADE_OUT * 1000);
            this._unloadComboPartner();
        };
        this.mixer.addEventListener("finished", onFinished);
    }

    /** Find a live call peer whose avatar IS the combo's partner character
     *  (matched by avatar id when the combo references a stored avatar,
     *  falling back to the VRM url for file-upload partners). Returns the
     *  peer actor, or null → the combo spawns its own copy as before. */
    _comboKey(combo) {
        return `combo:${combo.gesture_enum || combo.vrma_url}`;
    }

    /** True while this exact combo is on screen or still downloading. */
    isComboRunning(combo) {
        if (!combo) return false;
        const key = this._comboKey(combo);
        if (this._comboPendingKey === key) return true;
        return !!((this._comboPartner || this._comboLivePeer) && this._currentGestureUrl === key);
    }

    _findLiveComboPartner(combo) {
        for (const peer of this._peers.values()) {
            if (!peer.vrm || !peer.mixer) continue;
            const payload = peer.avatarPayload || {};
            if (combo.partner_avatar_id && Number(payload.id) === Number(combo.partner_avatar_id)) {
                return peer;
            }
            if (combo.partner_vrm_url
                && (peer._loadedVrmUrl === combo.partner_vrm_url
                    || payload.vrm_url === combo.partner_vrm_url)) {
                return peer;
            }
        }
        return null;
    }

    /** Tear down combo state: cancel any in-flight combo load, fade out and
     *  dispose the partner VRM (or hand a borrowed live peer back to its
     *  call-layout spot), put the base avatar back where it stood, and
     *  undo the auto full-body switch. Safe to call when no combo is active —
     *  playGesture/stopGesture call it unconditionally.
     *
     *  `immediate` skips the exit fade (used when the whole scene is being
     *  torn down anyway, e.g. _doLoadVRM). `keepGeneration` is for
     *  playComboGesture's own replace path, which has already claimed the
     *  latest generation and must not invalidate itself. */
    _unloadComboPartner({ immediate = false, keepGeneration = false } = {}) {
        if (!keepGeneration) {
            this._comboGeneration++;
            this._comboPendingKey = null;
        }
        // Base restore + camera revert are DEFERRED to the partner's dispose
        // in the fade path: snapping the base home and re-framing while the
        // partner is still fading out reads as the characters sliding
        // sideways before vanishing. One coherent cut at dispose instead.
        const restoreBase = () => {
            if (this._comboBaseRestore && this.vrm) {
                this.vrm.scene.position.copy(this._comboBaseRestore.position);
                this.vrm.scene.quaternion.copy(this._comboBaseRestore.quaternion);
                this.vrm.scene.updateMatrixWorld(true);
            }
            this._comboBaseRestore = null;
            if (this._comboAutoFullBody) {
                this._comboAutoFullBody = false;
                if (this._fullBody) this.setFullBodyMode(false);
            }
        };
        // Borrowed live peer: put it back where it stood in the call layout
        // and ease its own idle back in. It is NOT disposed — it's a call
        // participant, not a prop. Restore is immediate here — the peer
        // stays on screen, so there's no fade window to glitch through.
        const liveCombo = this._comboLivePeer;
        if (liveCombo) {
            restoreBase();
            this._comboLivePeer = null;
            const { peer, action, restore } = liveCombo;
            if (this._peers.has(peer.id) && peer.vrm) {
                peer.vrm.scene.position.copy(restore.position);
                peer.vrm.scene.quaternion.copy(restore.quaternion);
                peer.vrm.scene.scale.copy(restore.scale);
                peer.vrm.scene.updateMatrixWorld(true);
                try { peer.vrm.springBoneManager?.reset(); } catch (e) { /* non-fatal */ }
                if (action) {
                    if (immediate) {
                        try { action.stop(); } catch (e) { /* non-fatal */ }
                        if (peer._gestureAction === action) {
                            peer._gestureAction = null;
                            peer._currentGestureUrl = null;
                        }
                        if (peer.idleClipAction) {
                            try { peer.idleClipAction.reset().play(); } catch (e) { /* non-fatal */ }
                        }
                    } else {
                        try { action.fadeOut(0.5); } catch (e) { /* non-fatal */ }
                        if (peer.idleClipAction) {
                            try { peer.idleClipAction.reset().fadeIn(0.5).play(); } catch (e) { /* non-fatal */ }
                        }
                        setTimeout(() => {
                            if (peer._gestureAction === action) {
                                try { action.stop(); } catch (e) { /* non-fatal */ }
                                peer._gestureAction = null;
                                peer._currentGestureUrl = null;
                            }
                        }, 600);
                    }
                }
            }
            // Both back in the call layout — re-frame on it (the spawned
            // branch does the same at dispose). Also re-anchors the follow
            // camera so the base's jump home doesn't drag the shot along.
            if (!this._xrActive) this._applyCameraPreset();
        }
        const partner = this._comboPartner;
        if (!partner) {
            restoreBase();
            return;
        }
        const dispose = () => {
            // Identity check: a newer combo may have replaced us while the
            // exit fade ran — never clobber its partner (or its freshly
            // captured base placement) from a stale timeout.
            if (this._comboPartner === partner) {
                this._comboPartner = null;
                restoreBase();
                // Re-tighten the framing now the second character is gone.
                // (restoreBase's auto-full-body revert may have re-applied a
                // preset already; this covers the manual-full-body case.)
                if (!this._xrActive) this._applyCameraPreset();
            }
            try { partner.mixer.stopAllAction(); } catch (e) { /* non-fatal */ }
            try { this.scene.remove(partner.vrm.scene); } catch (e) { /* non-fatal */ }
            try { this.libs.VRMUtils.deepDispose(partner.vrm.scene); } catch (e) { /* non-fatal */ }
        };
        if (immediate) {
            dispose();
            return;
        }
        // Keep _comboPartner set through the fade — _animate ticks its mixer,
        // which is what actually animates the fadeOut — then dispose. The
        // fading flag makes _cameraPreset stop counting the partner, so any
        // mid-fade re-frame won't chase a character that's on its way out.
        partner.fading = true;
        // Crossfade the partner into the stock idle rather than just fading
        // its action out: with nothing else on the mixer a fadeOut blends the
        // skeleton back to its bind pose, which reads as a T-pose flash
        // before the dispose cut. The base avatar's idle VRMA retargets onto
        // the partner's humanoid, so both characters settle the same way.
        try {
            const makeClip = this.libs?.createVRMAnimationClip;
            if (this._idleVrmaData && makeClip) {
                partner.mixer.clipAction(makeClip(this._idleVrmaData, partner.vrm))
                    .reset().fadeIn(0.5).play();
                partner.action.fadeOut(0.5);
            }
            // No idle VRMA available: leave the action clamped on its final
            // pose until dispose — a held pose beats a T-pose blend.
        } catch (e) { /* non-fatal */ }
        setTimeout(dispose, 600);
    }

    // ------------------------------------------------------------------
    // Peer avatars (multi-agent calls)
    // ------------------------------------------------------------------
    //
    // A peer is a persistent second (third, …) character standing beside
    // the base avatar, each driven by its own agent connection: its own
    // lipsync feed, emotions, gestures and outfit. Structurally a peer is
    // an "actor" object carrying the same animation-state field names as
    // the renderer itself, so every parameterized helper
    // (_applyIdle/_applyBlink/_applyVowels/_applyEmotion/…) runs unchanged
    // on either. Unlike the combo partner (a transient animation prop),
    // peers live until removePeer().

    _makePeerActor(peerId) {
        const peer = {
            id: peerId,
            vrm: null,
            mixer: null,
            idleClipAction: null,
            avatarPayload: null,
            _baseQuat: null,             // facing-normalised orientation (layout composes yaw on top)
            _loadGeneration: 0,          // newest load wins; superseded loads self-dispose
            _loadedVrmUrl: null,
            _gestureAction: null,
            _currentGestureUrl: null,
            _gestureClips: new Map(),
            // Locomotion state — peers are walkable too (number keys in
            // walk mode select which character WASD drives).
            _moving: false,
            _walkAction: null,
            _moveYaw: 0,
            _returnFacingY: null,
            _armSign: undefined,
            _fingerCurl: undefined,
            _currentVowels: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
            _currentEmotion: "neutral",
            _emotionTransitionProgress: 1,
            _emotionTransitionStart: null,
            _emotionDecayTimer: null,
            _rawSpeakingIntensity: 0,
            _speakingIntensity: 0,
            _headBaseY: 0,
            _idle: new IdleMotion(),
            _visemeMap: null,
            // Fidgets and speech gestures (playPeerLibraryClip).
            _layerAction: null,
            _libraryClipCache: new Map(),
            // Its own look-at point: the face director's glance is per face.
            _lookAtTarget: null,
            _moodMarks: null,
        };
        peer._face = new FaceMotion(this._peerFaceHost(peer), EMOTION_STATES);
        return peer;
    }

    /** A peer's own mood-mark sprites, made on first use while the pref is
     *  on (the base avatar's exist exactly then), else null. */
    _peerMoodMarks(peer) {
        if (!this._moodMarks) return null;
        return (peer._moodMarks ||= new MoodMarks(this.libs.THREE, this.scene));
    }

    /** What FaceMotion reads off its avatar, for a peer: the actor's own
     *  state (through the prototype, so always current) and the renderer's
     *  per-avatar helpers bound to it. FaceMotion only reads its host. */
    _peerFaceHost(peer) {
        const host = Object.create(peer, {
            libs: { get: () => this.libs },
            _moodMarks: { get: () => this._peerMoodMarks(peer) },
        });
        host.setEmotion = (name, opts) => this.setPeerEmotion(peer.id, name, opts);
        host.faceTuning = (id) => this.faceTuning(id, peer);
        host.faceMap = () => this.faceMap(peer);
        host.eyeRange = () => this.eyeRange(peer);
        host._clipExpressions = () => this._clipExpressions(peer);
        return host;
    }

    /** Load (or swap) a peer's avatar from its server payload and stand it
     *  beside the base avatar. Idempotent per (peerId, vrm_url). */
    async setPeerAvatar(peerId, avatarPayload) {
        if (!peerId || !avatarPayload?.vrm_url) return;
        // A leg that was already removed never gets an avatar, however late
        // its payload arrives (see _removedPeers).
        if (this._removedPeers.has(peerId)) return;
        // Registered BEFORE the first await, not after it. removePeer only
        // acts on a peer it can find, so while this method sat waiting for
        // the renderer the peer did not exist yet and a removal in that
        // window was a silent no-op — then this line ran and stood an
        // avatar up that nothing would ever take down again, because the
        // connection was already gone from voice_service. Removing an agent
        // quickly on a resuming call hit it every time.
        let peer = this._peers.get(peerId);
        if (!peer) {
            peer = this._makePeerActor(peerId);
            this._peers.set(peerId, peer);
        }
        await this._ensureRenderer();
        if (this._peers.get(peerId) !== peer) return;   // removed while waiting
        peer.avatarPayload = avatarPayload;
        await (peer._modelLoad = this._loadPeerModel(peer, avatarPayload.vrm_url, avatarPayload.vrma_idle_url || null));
    }

    /** Swap a peer's outfit (same character, different VRM). */
    async setPeerOutfit(peerId, vrmUrl, vrmaIdleUrl = null) {
        const peer = this._peers.get(peerId);
        if (!peer || !vrmUrl) return;
        await (peer._modelLoad = this._loadPeerModel(peer, vrmUrl, vrmaIdleUrl || peer.avatarPayload?.vrma_idle_url || null));
    }

    async _loadPeerModel(peer, vrmUrl, idleUrl) {
        if (peer._loadedVrmUrl === vrmUrl && peer.vrm) return;  // idempotent
        const generation = ++peer._loadGeneration;
        peer._loadedVrmUrl = vrmUrl;
        const { THREE, GLTFLoader, VRMUtils, VRMAnimationLoaderPlugin,
                createVRMAnimationClip } = this.libs;

        let gltf;
        try {
            gltf = await this._loadVrmGltf(vrmUrl);
        } catch (e) {
            console.error("[voice] peer VRM load failed", vrmUrl, e);
            if (peer._loadGeneration === generation) peer._loadedVrmUrl = null;
            return;
        }
        // Superseded while downloading (newer load / removePeer / your own
        // avatar no longer wanted) — discard.
        if (peer._loadGeneration !== generation || !this._actorLive(peer)) {
            try { VRMUtils.deepDispose(gltf.scene); } catch (e) { /* non-fatal */ }
            return;
        }
        const vrm = gltf.userData.vrm;
        if (!vrm) {
            console.error("[voice] peer GLTF did not contain a VRM model");
            return;
        }
        // Tear down the previous model only now (deferred so the old avatar
        // stays rendered during the download — no blank slot mid-swap).
        this._disposePeerModel(peer);

        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        vrm.scene.traverse((obj) => {
            if (obj.isMesh) obj.frustumCulled = false;
        });
        this._applyAvatarLook(vrm.scene);
        // Normalise facing exactly like the base avatar (VRM 0.x vs 1.0).
        const faceFront = vrm.lookAt?.faceFront;
        if (faceFront) {
            const front = faceFront.clone().normalize();
            const q = new THREE.Quaternion().setFromUnitVectors(front, new THREE.Vector3(0, 0, 1));
            vrm.scene.quaternion.premultiply(q);
        } else {
            vrm.scene.rotation.y = vrm.meta?.metaVersion === "1" ? 0 : Math.PI;
        }
        vrm.scene.updateMatrixWorld(true);
        peer._baseQuat = vrm.scene.quaternion.clone();

        this.scene.add(vrm.scene);
        peer.vrm = vrm;
        peer.mixer = new THREE.AnimationMixer(vrm.scene);
        // Fresh per-model animation state — the detectors re-run on the new rig.
        peer._armSign = undefined;
        peer._fingerCurl = undefined;
        peer._armHang = undefined;
        peer._bodyScan = undefined;
        peer._hipSpots = undefined;
        peer._idleOn = undefined;
        if (peer.vrm?.isRigLook) peer.vrm.tuning = (id, dflt) => this.poseTuning(id, peer, dflt);
        peer._gestureAction = null;
        peer._currentGestureUrl = null;
        peer._gestureClips.clear();
        peer._layerAction = null;
        peer._libraryClipCache.clear();

        // Peers make eye contact with the camera too: their own target sits
        // on the base avatar's point plus their own glance (_applyEyeSaccade).
        if (vrm.lookAt && this._lookAtTarget) {
            if (!peer._lookAtTarget) {
                peer._lookAtTarget = new THREE.Object3D();
                peer._lookAtTarget.position.copy(this._lookAtTarget.position);
                this.scene.add(peer._lookAtTarget);
            }
            vrm.lookAt.target = peer._lookAtTarget;
        }
        try {
            const head = vrm.humanoid?.getNormalizedBoneNode?.("head");
            if (head) peer._headBaseY = head.position.y;
            // Rest hips translation — same reason as the base avatar's.
            const hipsNode = vrm.humanoid?.getNormalizedBoneNode?.("hips");
            peer._hipsBasePos = hipsNode ? hipsNode.position.clone() : null;
        } catch (e) { /* non-fatal */ }
        try { vrm.springBoneManager?.reset(); } catch (e) { /* non-fatal */ }
        peer._vrmExtras = startVrmExtras(gltf, vrm, peer.mixer, THREE);
        this._applySpringCollidersToVRM(vrm);

        peer._idle.reset();
        this._buildVisemeMap(peer);

        // Idle VRMA (optional).
        if (idleUrl) {
            try {
                const idleLoader = new GLTFLoader();
                idleLoader.register((parser) => new VRMAnimationLoaderPlugin(parser));
                const idleGltf = await idleLoader.loadAsync(idleUrl);
                const vrma = idleGltf.userData.vrmAnimations?.[0];
                if (vrma && peer._loadGeneration === generation && peer.vrm === vrm) {
                    const peerIdleClip = createVRMAnimationClip(vrma, vrm);
                    peerIdleClip.rexclawExpressions = this._vrmaExpressionNames(vrma);
                    peer.idleClipAction = peer.mixer.clipAction(peerIdleClip);
                    peer.idleClipAction.play();
                }
            } catch (e) {
                console.warn("[voice] peer idle VRMA load failed", idleUrl, e);
            }
        }

        if (!this._actorLive(peer) || peer.vrm !== vrm) return;   // went during the idle's download
        if (peer === this._self) {
            this._setupSelf(peer);
            console.log("[voice] your avatar loaded:", vrmUrl);
            return;
        }
        if (peer === this._onscreen.actor) {
            this._onscreen.loaded(peer);
            console.log("[voice] on-screen avatar loaded:", vrmUrl);
            return;
        }
        this._layoutCallAvatars();
        console.log(`[voice] peer avatar loaded (${peer.id}):`, vrmUrl);
    }

    /** Still wanted: a call peer still in the call, or your own avatar. */
    _actorLive(actor) {
        return actor === this._self || actor === this._onscreen.actor || this._peers.get(actor.id) === actor;
    }

    _disposePeerModel(peer) {
        if (!peer.vrm) return;
        peer._placed = false;   // an outfit swap's new model takes the peer's place in the row
        // If this peer is currently borrowed as a combo partner, retire the
        // whole combo first — otherwise the base avatar keeps performing a
        // two-character clip alone in combo placement. Covers both peer
        // removal and mid-combo outfit swaps (both route through here).
        if (this._comboLivePeer?.peer === peer) {
            this._unloadComboPartner({ immediate: true });
            this._fadeOutBaseGesture();
        }
        const { VRMUtils } = this.libs || {};
        try { peer.mixer?.stopAllAction(); } catch (e) { /* non-fatal */ }
        try {
            this.scene.remove(peer.vrm.scene);
            VRMUtils?.deepDispose?.(peer.vrm.scene);
        } catch (e) { /* non-fatal */ }
        peer.vrm = null;
        peer.mixer = null;
        peer.idleClipAction = null;
        peer._gestureAction = null;
        peer._currentGestureUrl = null;
        peer._gestureClips.clear();
        // Bound to the disposed model's mixer — rebuilt on the next walk.
        peer._walkAction = null;
        peer._moving = false;
        peer._returnFacingY = null;
    }

    /** Remove a peer from the scene (agent left the call). Restores the
     *  solo layout when the last peer leaves. */
    removePeer(peerId) {
        // Remembered whether or not there is a peer to remove, so a payload
        // still in flight cannot stand one up afterwards (setPeerAvatar).
        // Connection ids are minted per connection and never reused, so
        // these only ever accumulate; a handful is plenty of history.
        this._removedPeers.add(peerId);
        while (this._removedPeers.size > 32) {
            this._removedPeers.delete(this._removedPeers.values().next().value);
        }
        const peer = this._peers.get(peerId);
        if (!peer) return;
        peer._loadGeneration++;   // cancel any in-flight load
        if (peer._emotionDecayTimer) clearTimeout(peer._emotionDecayTimer);
        peer._face.setOn(false);
        peer._moodMarks?.dispose();
        peer._moodMarks = null;
        if (peer._lookAtTarget) this.scene?.remove(peer._lookAtTarget);
        this._disposePeerModel(peer);
        this._peers.delete(peerId);
        this._layoutCallAvatars();
    }

    get peerCount() {
        return this._peers.size;
    }

    setPeerVowels(peerId, vowels) {
        const peer = this._peers.get(peerId);
        if (peer) peer._currentVowels = vowels;
    }

    setPeerSpeakingIntensity(peerId, value) {
        const peer = this._peers.get(peerId);
        if (peer) peer._rawSpeakingIntensity = Math.max(0, Math.min(1, value || 0));
        // Anyone in the call talking holds the toys' idle play off too.
        if (peer && peer._rawSpeakingIntensity > 0.1) this.lastSpeechAt = Date.now();
    }

    setPeerEmotion(peerId, name, { settle = false, marks = true } = {}) {
        const peer = this._peers.get(peerId);
        if (!peer || !EMOTION_STATES[name]) return;
        // Mood marks as on the base avatar (setEmotion): every deliberate
        // change, not the automatic settle (nor a toy's moment: `marks`).
        if (!settle && marks) this._peerMoodMarks(peer)?.show(name);
        peer._currentEmotion = name;
        peer._emotionTransitionProgress = 0;
        peer._emotionTransitionStart = null;
        // Same decay policy as the base avatar's setEmotion, scoped to the
        // peer and keyed off the peer's own avatar config.
        if (peer._emotionDecayTimer) {
            clearTimeout(peer._emotionDecayTimer);
            peer._emotionDecayTimer = null;
        }
        const settleTo = emotionSettleTarget(name, peer.avatarPayload?.name);
        if (settleTo && emotionDecayEnabled(peer.avatarPayload)) {
            peer._emotionDecayTimer = setTimeout(() => {
                peer._emotionDecayTimer = null;
                this.setPeerEmotion(peerId, settleTo, { settle: true });
            }, EMOTION_DECAY_MS);
        }
    }

    /** Play a VRMA gesture on a peer. Mirrors playGesture's crossfade
     *  choreography, scoped to the peer's mixer/idle action. Combos are
     *  base-avatar-only (the dispatcher falls back to the solo clip). */
    async playPeerGesture(peerId, url, { loop = false, auto = false, toy = false } = {}) {
        const peer = this._peers.get(peerId);
        if (isRigMotion(url)) {
            try { await peer?._modelLoad; } catch (e) { /* logged by setPeerOutfit's caller */ }
        }
        if (!peer?.vrm || !peer.mixer || !url) return;
        // Busy with a toy, as the base avatar's playGesture.
        if (peer.toyBusy && !toy) return;
        // A spin or a flip is the whole drawing's on a rig.
        if (peer.vrm?.isRigLook) url = rigGestureUrl(url);
        if (isRigMotion(url)) return this._playRigMotion(peer, url, loop);
        if (!auto) peer.vrm.stopMotion?.();
        // This peer may currently be borrowed as a combo partner — a fresh
        // gesture on it retires the whole combo first (both characters),
        // mirroring how a new base gesture replaces a running combo.
        if (this._comboLivePeer?.peer === peer) {
            this._unloadComboPartner();
            this._fadeOutBaseGesture();
        }
        const { THREE, GLTFLoader, VRMAnimationLoaderPlugin, createVRMAnimationClip } = this.libs;
        if (peer._gestureAction && peer._currentGestureUrl === url) {
            peer._gestureAction.reset().fadeIn(0.2).play();
            return loop ? undefined : peer._gestureAction;
        }
        let clip = peer._gestureClips.get(url);
        if (!clip) {
            try {
                const loader = new GLTFLoader();
                loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
                const gltf = await loader.loadAsync(url);
                const vrma = gltf.userData.vrmAnimations?.[0];
                if (!vrma || !peer.vrm) return;
                clip = createVRMAnimationClip(vrma, peer.vrm);
                clip.rexclawExpressions = this._vrmaExpressionNames(vrma);
                peer._gestureClips.set(url, clip);
            } catch (e) {
                console.error("[voice] peer gesture load failed", url, e);
                return;
            }
        }
        const FADE_IN = 0.25;
        const FADE_OUT = 0.5;
        if (peer._gestureAction) {
            const old = peer._gestureAction;
            old.fadeOut(0.15);
            setTimeout(() => { try { old.stop(); } catch (e) { /* */ } }, 200);
        }
        // A deliberate gesture takes the body from a fidget / speech gesture.
        this._stopLayerClip({ resumeIdle: false }, peer);
        if (peer.idleClipAction) {
            peer.idleClipAction.fadeOut(FADE_IN);
        }
        const action = peer.mixer.clipAction(clip);
        if (loop) {
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.clampWhenFinished = false;
            action.reset().fadeIn(FADE_IN).play();
            peer._gestureAction = action;
            peer._currentGestureUrl = url;
            peer._gestureAuto = auto;
            return;
        }
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;   // hold last pose so fadeOut has a source
        action.reset().fadeIn(FADE_IN).play();
        peer._gestureAction = action;
        peer._currentGestureUrl = url;
        peer._gestureAuto = auto;
        const onFinished = (ev) => {
            if (ev.action !== action) return;
            peer.mixer.removeEventListener("finished", onFinished);
            action.fadeOut(FADE_OUT);
            if (peer.idleClipAction) {
                peer.idleClipAction.reset().fadeIn(FADE_OUT).play();
            }
            setTimeout(() => {
                if (peer._gestureAction === action) {
                    try { action.stop(); } catch (e) { /* */ }
                    peer._gestureAction = null;
                    peer._currentGestureUrl = null;
                }
            }, FADE_OUT * 1000);
        };
        peer.mixer.addEventListener("finished", onFinished);
        return action;   // as playGesture: lets a caller wait for the one-shot
    }

    // ── Tool motions (models/tool_motion.js) ─────────────────────────
    // `peerId` null = the base avatar, otherwise a group-call peer slot.

    _toolActor(peerId) {
        return peerId == null ? this : this._peers.get(peerId) || null;
    }

    /** The gesture clip the actor is playing now (null when none). */
    gestureUrl(peerId = null) {
        return this._toolActor(peerId)?._currentGestureUrl || null;
    }

    /** Load a gesture clip into the actor's cache without playing it, so a
     *  later playGesture / playPeerGesture starts on the frame it is asked. */
    async preloadGesture(url, peerId = null) {
        const actor = this._toolActor(peerId);
        if (!actor?.vrm || !url) return;
        actor._gestureClips ||= new Map();
        if (actor._gestureClips.has(url)) return;
        const { GLTFLoader, VRMAnimationLoaderPlugin, createVRMAnimationClip } = this.libs;
        const vrm = actor.vrm;
        try {
            const loader = new GLTFLoader();
            loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
            const gltf = await loader.loadAsync(url);
            const vrma = gltf.userData.vrmAnimations?.[0];
            if (!vrma || actor.vrm !== vrm || actor._gestureClips.has(url)) return;
            const clip = createVRMAnimationClip(vrma, vrm);
            clip.rexclawExpressions = this._vrmaExpressionNames(vrma);
            actor._gestureClips.set(url, clip);
        } catch (e) {
            console.warn("[tool-motion] clip preload failed", url, e);
        }
    }

    _ensureToolProps() {
        return (this._toolProps ||= new ToolProps(this.libs, this.scene));
    }

    preloadToolProp(url) {
        if (this.libs) this._ensureToolProps().preload(url);
    }

    /** A prop in the actor's hand (hidden until show()), or null. A PNG
     *  look has no visible hands to hold one. */
    async attachToolProp(url, spec, peerId = null) {
        const actor = this._toolActor(peerId);
        if (!actor?.vrm || !this.libs || actor.vrm.isPngLook) return null;
        return this._ensureToolProps().attach(actor.vrm, url, spec);
    }

    /** The orb of light between the actor's hands, or null. */
    startToolOrb(peerId = null) {
        const actor = this._toolActor(peerId);
        if (!actor?.vrm || !this.libs || actor.vrm.isPngLook) return null;
        return this._ensureToolProps().orb(actor.vrm);
    }

    /** Stop a peer's gesture (incl. loops) and ease back to its idle. */
    /** Peer-slot twin of isGestureBusy. */
    isPeerGestureBusy(peerId) {
        const peer = this._peers.get(peerId);
        if (!peer) return false;
        if (peer.toyBusy) return true;
        if (this._comboLivePeer?.peer === peer) return true;
        const action = peer._gestureAction;
        return !!(action && !peer._gestureAuto && action.isRunning());
    }

    stopPeerGesture(peerId, { toy = false } = {}) {
        const peer = this._peers.get(peerId);
        if (!peer || (peer.toyBusy && !toy)) return;
        // Borrowed as a combo partner: 'idle' retires the whole combo (both
        // characters return to their spots) — same as stopGesture on base.
        if (this._comboLivePeer?.peer === peer) {
            this._unloadComboPartner();
            this._fadeOutBaseGesture();
            return;
        }
        peer.vrm?.stopMotion?.();
        const action = peer._gestureAction;
        if (!action) return;
        const FADE_OUT = 0.5;
        try { action.fadeOut(FADE_OUT); } catch (e) { /* */ }
        if (peer.idleClipAction) {
            try { peer.idleClipAction.reset().fadeIn(FADE_OUT).play(); } catch (e) { /* */ }
        }
        setTimeout(() => {
            if (peer._gestureAction === action) {
                try { action.stop(); } catch (e) { /* */ }
                peer._gestureAction = null;
                peer._currentGestureUrl = null;
            }
        }, FADE_OUT * 1000);
    }

    /** Arrange base + peers in a horizontal row, each turned slightly
     *  toward the group centre, then re-frame the camera. Solo layout
     *  (base at origin, facing camera) is restored when no peers remain.
     *  A character the user moved (`_placed`, see _bindCtrlDrag) keeps
     *  where they put it while the call is a group; going solo puts the
     *  base back at its own size, which the camera framing assumes. */
    _layoutCallAvatars() {
        const peers = [...this._peers.values()].filter((p) => p.vrm);
        const n = 1 + peers.length;
        if (n === 1) {
            this._placed = false;
            if (this.vrm) {
                this.vrm.scene.scale.setScalar(1);
                this.vrm.scene.position.set(0, 0, 0);
                this._setMoveYaw(this, 0);
                this.vrm.scene.updateMatrixWorld(true);
            }
            this._applyCameraPreset();
            return;
        }
        const { THREE } = this.libs;
        const xFor = (i) => (i - (n - 1) / 2) * CALL_SPACING_X;
        // Facing +Z (camera) is yaw 0; a character at x turns toward the
        // group centre by -sign(x) * inward yaw.
        const yawFor = (x) => (Math.abs(x) < 1e-6 ? 0 : -Math.sign(x) * CALL_INWARD_YAW);

        if (this.vrm && !this._placed) {
            const x = xFor(0);
            this.vrm.scene.position.set(x, 0, 0);
            this._setMoveYaw(this, yawFor(x));
            this.vrm.scene.updateMatrixWorld(true);
        }
        peers.forEach((peer, idx) => {
            if (peer._placed) return;
            const x = xFor(idx + 1);
            peer.vrm.scene.position.set(x, 0, 0);
            // Track the layout yaw so a later manual walk turn interpolates
            // from the pose the peer is actually standing in.
            peer._moveYaw = yawFor(x);
            if (peer._baseQuat) {
                const yawQuat = new THREE.Quaternion().setFromAxisAngle(
                    new THREE.Vector3(0, 1, 0), yawFor(x));
                peer.vrm.scene.quaternion.copy(yawQuat).multiply(peer._baseQuat);
            }
            peer.vrm.scene.updateMatrixWorld(true);
            try { peer.vrm.springBoneManager?.reset(); } catch (e) { /* non-fatal */ }
        });
        this._applyCameraPreset();
    }

    // ------------------------------------------------------------------
    // Ctrl / Shift (Cmd on a Mac) + drag (group calls, or with you in the
    // scene: onscreen_avatar.js): grab a character and
    // put them anywhere, or turn them with the right button; the wheel,
    // while held, resizes them
    // ------------------------------------------------------------------

    /** Listeners on the renderer's canvas, bound once at init. They run in
     *  the capture phase, before OrbitControls' and the host's own (pats,
     *  the mascot's window drag and menu), and a grab keeps the gesture
     *  from them. The left button moves the character in the plane facing
     *  the camera through the point grabbed, so it follows the cursor up,
     *  down and sideways; the right button turns it about the vertical.
     *  Where they are put lasts for the call. */
    _bindCtrlDrag(canvas) {
        const { THREE } = this.libs;
        const plane = new THREE.Plane();
        const point = new THREE.Vector3();
        const swallow = (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); };
        const held = (ev) => this._grab && ev.pointerId === this._grab.pointerId;
        // The right-click menu a grab's press or release would open (on
        // press on macOS/Linux, on release on Windows; Ctrl + click is a
        // right-click on a Mac) is eaten once.
        let eatMenu = false;
        const end = (ev) => {
            if (!held(ev)) return;
            swallow(ev);
            try { canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* non-fatal */ }
            canvas.style.cursor = "";
            this._grab = null;
        };
        canvas.addEventListener("pointerdown", (ev) => {
            eatMenu = false;
            if (!(ev.ctrlKey || ev.metaKey || ev.shiftKey) || (ev.button !== 0 && ev.button !== 2)
                || !(this._peers.size || this._onscreen.beside) || this._xrActive) return;
            const hit = this._actorAt(ev);
            if (!hit) return;
            swallow(ev);
            eatMenu = true;
            hit.actor._returnFacingY = null;   // a walk's ease back to the camera would undo a turn
            const obj = hit.actor.vrm.scene;
            plane.setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(point), hit.point);
            this._grab = { actor: hit.actor, obj, pointerId: ev.pointerId,
                offset: obj.position.clone().sub(hit.point),
                turn: ev.button === 2 ? { x: ev.clientX, yaw: hit.actor._moveYaw || 0 } : null };
            try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* non-fatal */ }
            canvas.style.cursor = "grabbing";
        }, { capture: true });
        canvas.addEventListener("pointermove", (ev) => {
            if (!held(ev)) return;
            swallow(ev);
            if (this._grab.actor.vrm?.scene !== this._grab.obj) return end(ev);   // the model went
            const turn = this._grab.turn;
            if (turn) {
                // OrbitControls' rotate rate (2π per canvas height dragged), so
                // turning a character feels like turning the camera.
                const yaw = turn.yaw + (2 * Math.PI * (ev.clientX - turn.x)) / (canvas.clientHeight || 1);
                this._setMoveYaw(this._grab.actor, yaw);
                this._grab.actor._placed = true;
            } else if (this._pointerRay(ev).ray.intersectPlane(plane, point)) {
                this._grab.obj.position.copy(point).add(this._grab.offset);
                this._grab.actor._placed = true;
            }
        }, { capture: true });
        canvas.addEventListener("pointerup", end, { capture: true });
        canvas.addEventListener("pointercancel", end, { capture: true });
        canvas.addEventListener("contextmenu", (ev) => {
            if (!eatMenu) return;
            eatMenu = false;
            swallow(ev);
        }, { capture: true });
        canvas.addEventListener("wheel", (ev) => {
            if (!this._grab || this._grab.actor.vrm?.scene !== this._grab.obj) return;
            swallow(ev);
            // OrbitControls' own wheel step (_getZoomScale), so sizing feels
            // like zooming; it scales about the grabbed point, which stays
            // under the cursor (about the feet while turning — the point
            // grabbed has turned away).
            const step = Math.pow(0.95, Math.abs(ev.deltaY * 0.01));
            const s = this._grab.obj.scale.x;
            const k = Math.max(GRAB_SCALE_MIN, ev.deltaY < 0 ? s / step : s * step) / s;
            this._grab.obj.scale.setScalar(s * k);
            if (!this._grab.turn) {
                this._grab.obj.position.sub(this._grab.offset);
                this._grab.offset.multiplyScalar(k);
                this._grab.obj.position.add(this._grab.offset);
            }
            this._grab.actor._placed = true;
        }, { capture: true, passive: false });
    }

    /** A raycaster through a client-space point on the canvas. */
    _pointerRay(ev) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        const { THREE } = this.libs;
        const ndc = new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1,
            -(((ev.clientY - rect.top) / rect.height) * 2 - 1));
        const ray = (this._grabRaycaster ||= new THREE.Raycaster());
        ray.setFromCamera(ndc, this.camera);
        return ray;
    }

    /** The character under a client-space point, by its mesh:
     *  { actor, point } or null. */
    _actorAt(ev) {
        const ray = this._pointerRay(ev);
        let best = null;
        for (const actor of [this, ...this._peers.values(), this._onscreen.beside]) {
            if (!actor?.vrm) continue;
            const hit = ray.intersectObject(actor.vrm.scene, true)[0];
            if (hit && (!best || hit.distance < best.distance)) best = { actor, point: hit.point, distance: hit.distance };
        }
        return best;
    }

    // ------------------------------------------------------------------
    // Locomotion (see MOVE_* constants at the top of the file)
    // ------------------------------------------------------------------

    /** Enable/disable manual (WASD) movement. Disabling releases held input
     *  and settles the avatar to a stop. Driven by the full view's toggle. */
    setMoveMode(enabled) {
        const wasFp = this._fpActive();
        this._moveMode = !!enabled;
        if (!enabled) {
            this._moveInput.x = 0;
            this._moveInput.z = 0;
            this.stopMoving();
            // Next walk session starts predictably on the main avatar.
            this._moveActorId = "base";
        }
        this._fpSwitched(wasFp);
    }

    /** Switch what WASD input does without a full on/off toggle — see the
     *  _moveKind field comment for the three behaviours. Settling any actor
     *  mid-walk first so switching into camera mode never leaves a
     *  companion frozen mid-stride (camera mode drives no actor at all).
     *  Switching INTO an actor-driving mode (walk / auto) resets the
     *  camera framing back to its default preset — camera mode can fly it
     *  arbitrarily far away, and coming back to "normal" walking shouldn't
     *  leave you stuck controlling a companion you can't see. */
    setMoveKind(kind) {
        if (kind === "walk-no-snap") kind = "walk";   // retired: walk no longer snaps back
        if (kind !== "walk" && kind !== "camera" && kind !== "auto" && kind !== "avatar") return;
        if (kind === this._moveKind) return;
        const wasFp = this._fpActive();
        // Camera mode hands the camera over as it stands — with nothing of a
        // close-up lift or a staged move left acting on it. So does first
        // person, which then takes it to your eyes (_fpSwitched).
        if (kind === "camera" || kind === "avatar") {
            this.stopMoving(); this._dropLift(); if (this._staging) this._staging.queue = [];
        } else if (!wasFp) this._applyCameraPreset();
        this._moveKind = kind;
        // The director starts from whatever is on screen and takes its
        // first shot at the next cue — never a jump on the mode switch.
        this._autoCam = null;
        this._fpSwitched(wasFp);
    }

    // ------------------------------------------------------------------
    // Walking as yourself: first person (movement mode "avatar"). Your
    // avatar is Settings → Your avatar.
    // ------------------------------------------------------------------

    /** Your own avatar's payload (the server's user_avatar), or null for
     *  none — first person then walks a bodiless camera at eye height. */
    setSelfAvatar(payload) {
        this._selfPayload = payload?.vrm_url ? payload : null;
        this._syncSelf();
    }

    /** You on screen beside them (onscreen_avatar.js): the avatar's payload
     *  (the server's onscreen_avatar), or null. Shown while its own switch
     *  is on (lib/onscreen_prefs.js). */
    setOnscreenAvatar(payload) {
        this._onscreen.setPayload(payload);
    }

    /** Leave you out of the picture until the function returned is called. */
    hideOnscreenAvatar() {
        return this._onscreen.hide();
    }

    /** The call's microphone for its mouth: () → { node, muted }. */
    setOnscreenMic(get) {
        this._onscreen.setMicSource(get);
    }

    _fpActive() {
        return !!(this._moveMode && this._moveKind === "avatar" && !this._xrActive && !this._roam);
    }

    /** First person just started or ended (`wasFp` = before the change):
     *  hand the camera to your eyes, or back to the usual framing. */
    _fpSwitched(wasFp) {
        const now = this._fpActive();
        if (now && !wasFp) {
            this._disableOrbit();
            // You stand where the camera stood, looking where it looked.
            if (this.camera && this.libs) {
                const dir = this.camera.getWorldDirection(new this.libs.THREE.Vector3());
                this._fp = {
                    x: this.camera.position.x, z: this.camera.position.z,
                    yaw: Math.atan2(dir.x, dir.z),
                    pitch: Math.max(-FP_PITCH_MAX, Math.min(FP_PITCH_MAX, Math.asin(Math.max(-1, Math.min(1, dir.y))))),
                };
                this.camera.near = FP_NEAR;
                this.camera.updateProjectionMatrix();
            }
        } else if (!now && wasFp) {
            this._fp = null;
            if (this.camera) {
                this.camera.near = 0.1;
                this.camera.updateProjectionMatrix();
                if (!this._xrActive) {
                    this._applyCameraPreset();
                    if (this._fullBody) this._enableOrbit();
                }
            }
        }
        this._syncSelf();
    }

    /** Stand your avatar up while it is wanted (and set), take it down
     *  when not. Safe to call any time: a load in flight is superseded by
     *  the next call's outcome. */
    async _syncSelf() {
        const payload = this._fpActive() ? this._selfPayload : null;
        if (!payload) { this._dropSelf(); return; }
        if (this._self && this._self.avatarPayload?.vrm_url !== payload.vrm_url) this._dropSelf();
        if (!this._self) this._self = this._makePeerActor("self");
        const self = this._self;
        if (self._loadedVrmUrl === payload.vrm_url) return;   // loaded, or on its way
        self.avatarPayload = payload;
        await this._ensureRenderer();
        if (this._self !== self) return;
        await this._loadPeerModel(self, payload.vrm_url, payload.vrma_idle_url || null);
    }

    _dropSelf() {
        const self = this._self;
        if (!self) return;
        this._self = null;
        self._loadGeneration++;   // a load in flight disposes itself
        this._disposePeerModel(self);
        if (this.camera) {
            this.camera.layers.disable(FP_FIRST_PERSON_LAYER);
            this.camera.layers.enable(FP_THIRD_PERSON_LAYER);
        }
    }

    /** Your avatar just loaded: its head is drawn only for other views
     *  (VRM first-person annotations — three-vrm splits each "auto" mesh
     *  into a headless copy for the first-person layer), it stands where
     *  you are, and walks only when you do. */
    _setupSelf(self) {
        const { THREE } = this.libs;
        try {
            self.vrm.firstPerson?.setup({
                firstPersonOnlyLayer: FP_FIRST_PERSON_LAYER,
                thirdPersonOnlyLayer: FP_THIRD_PERSON_LAYER,
            });
        } catch (e) { console.warn("[voice] first-person setup failed", e); }
        this.camera.layers.enable(FP_FIRST_PERSON_LAYER);
        this.camera.layers.disable(FP_THIRD_PERSON_LAYER);
        // Where its eyes are at rest, measured once while it still faces +Z:
        // their height above its feet (the camera holds that height, so the
        // view doesn't bob with the walk or the idle sway) and how far they
        // sit in front of the head bone. The eye bones' midpoint where the
        // rig has them; the look-at offset otherwise, which usually has no
        // forward part — the camera then sits over the neck.
        self.vrm.scene.updateMatrixWorld(true);
        const h = self.vrm.humanoid;
        const l = h?.getNormalizedBoneNode("leftEye");
        const r = h?.getNormalizedBoneNode("rightEye");
        const eye = l && r
            ? l.getWorldPosition(new THREE.Vector3()).add(r.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5)
            : self.vrm.lookAt?.getLookAtWorldPosition?.(new THREE.Vector3())
              || this.getHeadWorldPosition(new THREE.Vector3(), self);
        self._eyeHeight = eye ? eye.y - self.vrm.scene.position.y : null;
        // The eyes' rest spot in front of its feet: first person's camera
        // rides on that, not on the posed head, which sways side to side
        // with every step of the walk.
        self._eyeAhead = eye ? eye.z - self.vrm.scene.position.z : 0;
        self._walkManual = true;   // never turns itself to face the camera (_stopWalkAnim)
        // No eye contact to make with yourself.
        if (self.vrm.lookAt) self.vrm.lookAt.target = null;
        this._placeSelf(0);
    }

    /** Your avatar onto first person's spot, its body easing round to the
     *  way you face (MOVE_TURN_SPEED, as a walking companion turns);
     *  `delta` 0 snaps it. */
    _placeSelf(delta) {
        const self = this._self;
        const spot = self?.vrm && this._fp;
        if (!spot) return;
        self.vrm.scene.position.x = spot.x;
        self.vrm.scene.position.z = spot.z;
        let diff = spot.yaw - (self._moveYaw || 0);
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const step = MOVE_TURN_SPEED * delta;
        this._setMoveYaw(self, !delta || Math.abs(diff) <= step ? spot.yaw : self._moveYaw + Math.sign(diff) * step);
    }

    /** First-person steering, per frame: WASD relative to where you look,
     *  your avatar walking while you do (backwards when that's all you
     *  press). */
    _updateFirstPerson(delta) {
        const fp = this._fp;
        if (!fp) return;
        const ix = this._moveInput.x;
        const iz = this._moveInput.z;
        const moving = !!(ix || iz);
        if (moving) {
            const fx = Math.sin(fp.yaw), fz = Math.cos(fp.yaw);
            // Right of the facing, as _cameraRelativeMoveDir takes it.
            let dx = fx * iz - fz * ix;
            let dz = fz * iz + fx * ix;
            const len = Math.hypot(dx, dz) || 1;
            fp.x += (dx / len) * MOVE_SPEED * delta;
            fp.z += (dz / len) * MOVE_SPEED * delta;
            this._clampToWalkable(fp);
        }
        this._walkSelf(moving, iz < 0 && !ix ? -1 : 1);
        this._placeSelf(delta);
    }

    /** Start/stop your avatar's walk cycle; `rate` -1 plays it backwards. */
    _walkSelf(moving, rate = 1) {
        const self = this._self;
        if (!self?.vrm) return;
        if (moving && !self._moving) this._startWalkAnim(self);
        else if (!moving && self._moving) this._stopWalkAnim(self);
        if (moving) self._walkAction?.setEffectiveTimeScale(rate);
    }

    /** The first-person camera, after the frame's posing: at your eyes,
     *  looking along fp.yaw/pitch. */
    _updateFirstPersonCamera() {
        const fp = this._fp;
        if (!fp || !this.camera) return;
        const self = this._self?.vrm ? this._self : null;
        const eyeH = self?._eyeHeight ?? this._eyeWorldY ?? FACE_FALLBACK_HEAD_Y;
        // At the eyes' rest spot over where you stand, turned with the body
        // — never the posed head, whose walk sway would shuffle the view.
        const ahead = self?._eyeAhead || 0;
        const yaw = self ? self._moveYaw || 0 : fp.yaw;
        const x = fp.x + Math.sin(yaw) * ahead;
        const z = fp.z + Math.cos(yaw) * ahead;
        const y = (self ? self.vrm.scene.position.y : 0) + eyeH;
        this.camera.position.set(x, y, z);
        const cp = Math.cos(fp.pitch);
        this.camera.lookAt(x + Math.sin(fp.yaw) * cp, y + Math.sin(fp.pitch), z + Math.cos(fp.yaw) * cp);
        if (this._lookAtTarget) this._lookAtTarget.position.set(x, y, z);
    }

    /** First-person look: drag anywhere on the canvas (mouse, pen or a
     *  finger). Ctrl/Shift drags stay _bindCtrlDrag's. */
    _bindFirstPersonLook(canvas) {
        let drag = null;
        canvas.addEventListener("pointerdown", (ev) => {
            if (!this._fpActive() || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
            drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
            try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* non-fatal */ }
        });
        canvas.addEventListener("pointermove", (ev) => {
            if (!drag || ev.pointerId !== drag.id || !this._fp) return;
            const k = (2 * Math.PI) / (canvas.clientHeight || 1);
            this._fp.yaw -= (ev.clientX - drag.x) * k;
            this._fp.pitch = Math.max(-FP_PITCH_MAX, Math.min(FP_PITCH_MAX, this._fp.pitch - (ev.clientY - drag.y) * k));
            drag.x = ev.clientX;
            drag.y = ev.clientY;
        });
        const end = (ev) => {
            if (!drag || ev.pointerId !== drag.id) return;
            try { canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* non-fatal */ }
            drag = null;
        };
        canvas.addEventListener("pointerup", end);
        canvas.addEventListener("pointercancel", end);
    }

    /** Head and shoulders turn to you when you're close (face_viewer.js). */
    setFaceViewer(on) {
        this._faceViewerOn = !!on;
    }

    get faceViewer() { return this._faceViewerOn; }

    /** Per frame, after all of an actor's posing: the turn toward you. In
     *  the flat view only while movement mode is on (the switch lives on
     *  its panel); anything that must stay exactly as authored — a dance,
     *  roaming, a tool motion or a toy's routine, a two-character combo —
     *  eases it out. */
    _applyFaceViewerLayer(actor, delta) {
        if (!this._faceViewer) {
            if (!this._faceViewerOn) return;
            this._faceViewer = new FaceViewer(this.libs.THREE);
        }
        const busy = actor._perf || (actor === this && this._perf) || actor._roam || this._roam
            || actor.toyBusy || actor._toolMotion || (actor === this && this._comboPartner);
        const on = this._faceViewerOn && (this._xrActive || this._moveMode) && !busy;
        let viewer = null;
        if (on) {
            viewer = (this._fvViewer ||= new this.libs.THREE.Vector3());
            if (this._xrActive) this.renderer.xr.getCamera().getWorldPosition(viewer);
            else viewer.copy(this.camera.position);
        }
        this._faceViewer.apply(actor, viewer, delta, on);
    }

    /** Current position + facing of the base companion — for placement
     *  persistence. This class does no saving itself; see
     *  addBasePlacementSettledCallback / addRoomLoadedCallback. */
    getBasePlacement() {
        if (!this.vrm) return null;
        const p = this.vrm.scene.position;
        return { x: p.x, z: p.z, yaw: this._moveYaw || 0 };
    }

    /** Instantly place the base companion (no walk animation) — used to
     *  restore a saved placement once a scene has loaded. The camera is
     *  re-framed on the new spot: by then loadRoom has already framed the
     *  scene's DEFAULT spawn, and merely re-anchoring the follow camera (as
     *  this used to) left it looking at that empty spot with the companion
     *  standing somewhere off screen, until something else happened to
     *  re-apply the framing. */
    setBasePlacement({ x, z, yaw } = {}) {
        if (!this.vrm) return;
        this.vrm.scene.position.x = x || 0;
        this.vrm.scene.position.z = z || 0;
        this._setMoveYaw(this, yaw || 0);
        this._camFollowPos = null;   // (also for XR, where the preset is skipped)
        this._applyCameraPreset();
    }

    /** Register a callback fired with {x, z, yaw} whenever manual WASD
     *  walking settles the BASE companion to a stop ('walk' or 'auto' —
     *  camera mode drives no actor so never fires this).
     *  Returns an unsubscribe fn. */
    addBasePlacementSettledCallback(cb) {
        this._placementSettledCallbacks.add(cb);
        return () => this._placementSettledCallbacks.delete(cb);
    }

    /** Snap the base companion back to this scene's authored default spawn
     *  (or the origin, if the background sets none) — discarding wherever
     *  it was hand-placed — and persist that as the new saved placement via
     *  the same settled-placement callback a manual walk stop uses, so the
     *  reset sticks on the next visit too. Also resets the camera framing
     *  back to its default preset, the same as entering the scene fresh. */
    resetBaseToDefaultPlacement() {
        if (!this.vrm) return;
        const d = this._sceneDefaultPlacement;
        this.setBasePlacement({ x: d?.x || 0, z: d?.z || 0, yaw: d?.yaw || 0 });
        this._applyCameraPreset();
        this._notifyBasePlacementSettled();
    }

    /** Update the CURRENT scene's authored default in place (VoiceView calls
     *  this right after persisting a "set as default" to the server) — so a
     *  later "reset to default" this same session picks up the new value
     *  without needing the scene to reload. */
    setSceneDefaultPlacement(placement) {
        this._sceneDefaultPlacement = placement || null;
    }

    /** Current camera position — the other half of the position stats
     *  readout (scene authoring: judging room offset/scale against a fixed
     *  camera vantage). Not persisted anywhere; read-only. */
    getCameraPosition() {
        if (!this.camera) return null;
        const p = this.camera.position;
        return { x: p.x, y: p.y, z: p.z };
    }

    /** The actor manual walk input currently steers: the base avatar, a
     *  live peer or you in the scene ("onscreen"). Number keys in walk mode switch the selection
     *  (setMoveActor). Falls back to the base avatar if the selected peer
     *  left the call. */
    _moveActor() {
        if (this._moveActorId && this._moveActorId !== "base") {
            const other = this._otherActor(this._moveActorId);
            if (other) return other;
            this._moveActorId = "base";
        }
        return this;
    }

    /** A character in the scene besides the base avatar, by its id. */
    _otherActor(id) {
        const actor = id === "onscreen" ? this._onscreen.beside : this._peers.get(id);
        return actor?.vrm ? actor : null;
    }

    /** Select which character walk input drives: "base", a peer id or
     *  "onscreen" (you, while you stand in the scene).
     *  Releases the previous actor (its walk animation settles to idle)
     *  and re-anchors the follow camera on the new one. Returns true when
     *  the selection is valid. */
    setMoveActor(actorId) {
        const current = this._moveActor();
        let next;
        if (!actorId || actorId === "base") {
            this._moveActorId = "base";
            next = this;
        } else {
            next = this._otherActor(actorId);
            if (!next) return false;
            this._moveActorId = actorId;
        }
        if (current !== next) {
            this._moveTarget = null;
            if (current._moving) this._stopWalkAnim(current);
            // Snap the camera onto the NEW actor, centred: keep the
            // camera's current offset vector from its look-target (same
            // viewing angle + zoom) but place the target on the actor.
            // Translating by the follow-anchor delta (previous approach)
            // preserved the group-framing offset — the rig looks at the
            // ROW's midpoint, not at any one character — so the selected
            // character ended up at the edge of frame instead of centred.
            if (next.vrm && this.camera && this.libs) {
                const np = next.vrm.scene.position;
                if (this._orbitControls) {
                    const t = this._orbitControls.target;
                    const ox = this.camera.position.x - t.x;
                    const oz = this.camera.position.z - t.z;
                    t.x = np.x;
                    t.z = np.z;
                    this.camera.position.x = np.x + ox;
                    this.camera.position.z = np.z + oz;
                    this._orbitControls.update?.();
                } else {
                    const anchor = this._camFollowPos
                        || (current.vrm ? current.vrm.scene.position : np);
                    this.camera.position.x += np.x - anchor.x;
                    this.camera.position.z += np.z - anchor.z;
                }
                this._camFollowPos = new this.libs.THREE.Vector3(np.x, 0, np.z);
            } else {
                this._camFollowPos = null;
            }
        }
        return true;
    }

    /** Manual movement direction, camera-relative: x = strafe right, z =
     *  forward (away from the camera). (0,0) = no input. Fed on key change by
     *  the full view's WASD handler; consumed per-frame in _updateMovement. */
    setMoveInput(x, z) {
        this._moveInput.x = Math.max(-1, Math.min(1, x || 0));
        this._moveInput.z = Math.max(-1, Math.min(1, z || 0));
    }

    /** Walk the SELECTED actor to a world-space XZ position: turn toward
     *  it, advance, settle to idle on arrival. The foundation the future
     *  semantic move tool (approach / step_back / anchors) will compose on. */
    walkTo(x, z) {
        const actor = this._moveActor();
        if (!actor.vrm || !this.libs) return;
        const { THREE } = this.libs;
        this._moveTarget = this._clampToWalkable(new THREE.Vector3(x, 0, z));
        // Where the scene maps its floor, the way round its furniture.
        const here = actor.vrm.scene.position;
        this._moveRoute = this._roomNav?.route(here.x, here.z, this._moveTarget.x, this._moveTarget.z) || null;
        if (this._moveRoute) this._moveTarget = this._moveRoute[this._moveRoute.length - 1];
    }

    /** Keep a floor position (anything with x and z) where feet may go: on
     *  the scene's navigation mesh when it carries one, else inside the
     *  playable area, preserving direction. */
    _clampToWalkable(pos) {
        if (this._roomNav) return this._roomNav.clamp(pos);
        const r = Math.hypot(pos.x, pos.z);
        if (r > MOVE_BOUNDS_RADIUS) {
            pos.x *= MOVE_BOUNDS_RADIUS / r;
            pos.z *= MOVE_BOUNDS_RADIUS / r;
        }
        return pos;
    }

    /** Characters currently in the scene, for VR placement: the base avatar
     *  plus live peers. Each entry exposes the scene root so callers can read
     *  world positions without reaching into renderer internals. */
    listActors() {
        const out = [];
        if (this.vrm) out.push({ id: "base", node: this.vrm.scene });
        for (const [id, peer] of this._peers) {
            if (peer.vrm) out.push({ id, node: peer.vrm.scene });
        }
        return out;
    }

    /** Walk a specific character to a world XZ spot (VR move mode: point at
     *  the floor, pull the trigger). Selects the actor then reuses walkTo's
     *  turn-advance-settle locomotion. Returns false for unknown actors. */
    walkActorTo(actorId, x, z) {
        if (!this.setMoveActor(actorId)) return false;
        this.walkTo(x, z);
        return true;
    }

    /** Rotate a character in place by dYaw radians (VR move mode thumbstick).
     *  Composes onto the locomotion yaw so a later walk turns from the pose
     *  she's actually standing in. */
    turnActor(actorId, dYaw) {
        const actor = (!actorId || actorId === "base") ? this : this._peers.get(actorId);
        if (!actor?.vrm || !dYaw) return;
        this._setMoveYaw(actor, actor._moveYaw + dYaw);
    }

    /** Stop any walking (manual or walkTo) and ease back to idle — every
     *  actor, not just the selected one, so a mid-walk selection switch
     *  can't strand a character in its walk cycle. */
    stopMoving() {
        this._moveTarget = null;
        if (this._moving) this._stopWalkAnim(this);
        for (const peer of this._peers.values()) {
            if (peer._moving) this._stopWalkAnim(peer);
        }
        const you = this._onscreen.actor;
        if (you?._moving) this._stopWalkAnim(you);
    }

    /** Lazily build the looping walk action for an actor's CURRENT vrm. The
     *  parsed walking.vrma is cached module-wide (avatar-independent), but
     *  the AnimationClip is baked against a specific model's normalized
     *  bones, so it's rebuilt after every avatar/outfit swap. */
    async _ensureWalkAction(actor) {
        if (actor._walkAction) return actor._walkAction;
        if (!actor.vrm || !actor.mixer) return null;
        const vrmAtCall = actor.vrm;
        try {
            const { GLTFLoader, VRMAnimationLoaderPlugin, createVRMAnimationClip, THREE } = this.libs;
            if (!walkVrmaPromise) {
                const loader = new GLTFLoader();
                loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
                walkVrmaPromise = loader.loadAsync(WALK_VRMA_URL)
                    .then((gltf) => gltf.userData.vrmAnimations?.[0] || null)
                    .catch((e) => {
                        walkVrmaPromise = null;  // allow a retry on next walk
                        throw e;
                    });
            }
            const vrma = await walkVrmaPromise;
            // Avatar swapped while the file downloaded — the caller's mixer is
            // gone; the next walk on the new model will rebuild.
            if (!vrma || actor.vrm !== vrmAtCall || !actor.mixer) return null;
            const clip = createVRMAnimationClip(vrma, actor.vrm);
            this._stripWalkRootMotion(actor, clip);
            const action = actor.mixer.clipAction(clip);
            action.setLoop(THREE.LoopRepeat, Infinity);
            actor._walkAction = action;
            return action;
        } catch (e) {
            console.error("[voice] walk clip load failed", WALK_VRMA_URL, e);
            return null;
        }
    }

    /** Zero the hips-position X/Z tracks so the walk cycle runs in place —
     *  the movement controller owns world translation. Mixamo-converted walk
     *  clips usually advance the hips each cycle; unstripped, the avatar
     *  lurches forward and snaps back every loop. Y is kept (vertical bob). */
    _stripWalkRootMotion(actor, clip) {
        const hipsName = actor.vrm.humanoid?.getNormalizedBoneNode?.("hips")?.name;
        if (!hipsName) return;
        for (const track of clip.tracks) {
            if (track.name !== `${hipsName}.position`) continue;
            for (let i = 0; i < track.values.length; i += 3) {
                track.values[i] = 0;
                track.values[i + 2] = 0;
            }
        }
    }

    /** Crossfade an actor into the walk loop. Async because the first walk
     *  lazily loads walking.vrma — `_moving` is set synchronously so
     *  per-frame callers don't re-enter while the file downloads. */
    async _startWalkAnim(actor) {
        if (actor._moving) return;
        actor._moving = true;
        actor._returnFacingY = null;
        // Riding: the animal does the walking; they keep their seat.
        if (actor === this && this.riding) return;
        // Movement owns the body: ease out any in-flight gesture first
        // (for the base this also retires a running combo).
        if (actor === this) this.stopGesture({ toy: true });
        else this.stopPeerGesture(actor.id);
        const action = await this._ensureWalkAction(actor);
        if (!action) return;             // load failed — slide without the clip
        if (!actor._moving) return;      // stopped while the clip downloaded
        this._stopLayerClip({ resumeIdle: false }, actor);
        this._fadeIdleOut(actor, WALK_FADE_IN);
        action.reset().fadeIn(WALK_FADE_IN).play();
    }

    /** Crossfade walk → idle and queue the ease-back-to-camera facing. Same
     *  fade-then-stop pattern as gestures (a faded-out action still counts as
     *  isRunning, which would wedge the procedural-idle guard). */
    _stopWalkAnim(actor) {
        actor._moving = false;
        // (Riding, no walk clip was playing and the riding pose stays.)
        const riding = actor === this && this.riding;
        const action = riding ? null : actor._walkAction;
        if (action) {
            action.fadeOut(WALK_FADE_OUT);
            setTimeout(() => {
                if (!actor._moving) { try { action.stop(); } catch (e) { /* */ } }
            }, WALK_FADE_OUT * 1000);
        }
        if (!riding) this._fadeIdleIn(actor, WALK_FADE_OUT);
        // A companion that walked somewhere on its own (walkTo: the VR
        // pointer, the move_around tool) turns to face you when it stops —
        // not frozen mid-stride aimed at a wall. Eased per-frame in
        // _applyReturnFacing. In XR "you" is the headset, not the flat
        // camera. Never after the user steered it by hand (WASD): a
        // hand-placed companion stays facing however it was left, so it can
        // be posed — turning it back around is one more key press away.
        if (actor.vrm && !actor._walkManual) {
            const p = actor.vrm.scene.position;
            let cx = null, cz = null;
            if (this._xrActive && this.renderer?.xr?.getCamera && this.libs) {
                const v = (this._facingScratch ||= new this.libs.THREE.Vector3());
                this.renderer.xr.getCamera().getWorldPosition(v);
                cx = v.x; cz = v.z;
            } else if (this.camera) {
                cx = this.camera.position.x; cz = this.camera.position.z;
            }
            if (cx !== null) {
                actor._returnFacingY = Math.atan2(cx - p.x, cz - p.z);
                actor._returnGentle = true;
            }
        }
    }

    /** Camera-relative direction from manual WASD input (x = strafe right, z
     *  = forward, away from the camera), normalized — or null with no input
     *  or no meaningful camera facing. Shared by actor-driven walk and the
     *  decoupled camera-fly mode; only what consumes the vector differs. */
    _cameraRelativeMoveDir() {
        if (!this._moveInput.x && !this._moveInput.z) return null;
        if (!this.camera || !this.libs) return null;
        const { THREE } = this.libs;
        const fwd = new THREE.Vector3();
        this.camera.getWorldDirection(fwd);
        fwd.y = 0;
        if (fwd.lengthSq() < 1e-6) return null;
        fwd.normalize();
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
        const dir = new THREE.Vector3()
            .addScaledVector(fwd, this._moveInput.z)
            .addScaledVector(right, this._moveInput.x);
        return dir.lengthSq() > 1e-6 ? dir.normalize() : null;
    }

    /** Camera-mode locomotion: WASD flies the camera (and the orbit target,
     *  if attached) directly — composing a shot without moving any actor,
     *  so companions stay exactly where they were left. */
    _updateCameraFly(delta) {
        const dir = this._cameraRelativeMoveDir();
        if (!dir || !this.camera) return;
        this._dropLift();   // the user is flying the camera: it is theirs
        dir.multiplyScalar(CAMERA_FLY_SPEED * delta);
        this.camera.position.add(dir);
        if (this._orbitControls) {
            this._orbitControls.target.add(dir);
            this._orbitControls.update?.();
        }
    }

    /** Notify placement-persistence listeners with the BASE companion's
     *  current spot, the instant manual walking stops. Only ever the base —
     *  peers are laid out by _layoutCallAvatars, not hand-placed. */
    _notifyBasePlacementSettled() {
        if (!this.vrm || !this._placementSettledCallbacks.size) return;
        const p = this.vrm.scene.position;
        const placement = { x: p.x, z: p.z, yaw: this._moveYaw || 0 };
        for (const cb of this._placementSettledCallbacks) {
            try { cb(placement); } catch (e) { /* non-fatal */ }
        }
    }

    /** Per-frame locomotion. Manual input wins over a walkTo target. Steering
     *  is kinematic: rotate toward the travel direction at
     *  MOVE_TURN_SPEED while advancing at MOVE_SPEED — the walk clip plays in
     *  place; THIS is what moves the avatar. In camera mode the keys fly the
     *  camera instead (_updateCameraFly) and steer no actor — but a walkTo
     *  target still plays out, which is what lets a companion follow the
     *  camera around (stageMove "follow_camera"). */
    _updateMovement(delta) {
        if (this._roam) { this._updateRoam(delta); return; }
        // Flying the camera, or walking yourself: either way the keys
        // steer no companion (their own walks still play out below).
        const flying = this._moveMode && (this._moveKind === "camera" || this._moveKind === "avatar");
        if (this._fpActive()) this._updateFirstPerson(delta);
        else if (flying && this._moveKind === "camera") this._updateCameraFly(delta);
        const actor = this._moveActor();
        if (!actor.vrm || !this.libs) return;
        const { THREE } = this.libs;
        let dir = null;
        let targetDist = Infinity;

        if (!flying && this._moveMode && (this._moveInput.x || this._moveInput.z)) {
            dir = this._cameraRelativeMoveDir();
            this._moveTarget = null;  // live input overrides a queued walkTo
            actor._walkManual = true;   // see _stopWalkAnim
            if (actor === this) { this._staging = null; this._followCam = false; }   // the user took over
        } else if (this._moveTarget) {
            actor._walkManual = false;
            // Along a route (walkTo), head for its next corner; the distance
            // left is the whole way round.
            const here = actor.vrm.scene.position;
            const route = this._moveRoute;
            while (route?.length > 1
                && Math.hypot(route[0].x - here.x, route[0].z - here.z) < MOVE_ARRIVAL_THRESHOLD) route.shift();
            const d = new THREE.Vector3().subVectors(route?.[0] || this._moveTarget, here);
            d.y = 0;
            targetDist = d.length();
            for (let i = 1; i < (route?.length || 0); i++) targetDist += route[i].distanceTo(route[i - 1]);
            if (targetDist < MOVE_ARRIVAL_THRESHOLD) {
                this.stopMoving();
                return;
            }
            dir = d.normalize();
        }

        if (!dir) {
            if (actor._moving) {
                this._stopWalkAnim(actor);  // keys released mid-walk
                if (actor === this) this._notifyBasePlacementSettled();
            }
            this._applyReturnFacing(actor, delta);
            return;
        }

        if (!actor._moving) this._startWalkAnim(actor);
        actor._returnFacingY = null;

        // Turn the shortest way toward the travel direction, then advance.
        // Yaw is composed onto the base quaternion (_setMoveYaw) — never
        // written through rotation.y; see the _baseQuat note in _doLoadVRM.
        const targetYaw = Math.atan2(dir.x, dir.z);
        let diff = targetYaw - actor._moveYaw;
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        const turnStep = MOVE_TURN_SPEED * delta;
        this._setMoveYaw(actor, Math.abs(diff) <= turnStep
            ? targetYaw
            : actor._moveYaw + Math.sign(diff) * turnStep);

        // The companion's own walks (stageMove) stroll: ease up to speed,
        // and slow into the stop (Reynolds arrival). The walk clip's rate
        // follows the ground speed so the feet keep pace with the floor.
        // Hand-steered walking stays at the flat MOVE_SPEED.
        // On a mount, both go at the animal's pace.
        const mount = actor === this && this.riding ? this.riding.rate || 1 : 1;
        let speed = MOVE_SPEED * mount;
        const leg = actor === this && this._moveTarget ? this._staging?.walk : null;
        if (leg) {
            // A toy's run (toyWalkTo `rate`) scales the stroll.
            const rate = (leg.rate || 1) * mount;
            const cap = Math.max(STAGE_MIN_SPEED,
                STAGE_SPEED * rate * Math.min(1, targetDist / STAGE_SLOW_RADIUS));
            leg.speed = Math.min(cap, (leg.speed || 0) + STAGE_ACCEL * rate * delta);
            speed = leg.speed;
        }
        actor._walkAction?.setEffectiveTimeScale(speed / MOVE_SPEED);

        const pos = actor.vrm.scene.position;
        const aim = this._moveTarget && (this._moveRoute?.[0] || this._moveTarget);
        const before = aim ? Math.hypot(aim.x - pos.x, aim.z - pos.z) : 0;
        pos.addScaledVector(dir, speed * delta);
        this._clampToWalkable(pos);
        // A walk the scene's edge stops from getting any nearer has gone as
        // far as it can.
        if (aim && this._roomNav && delta > 0 && Math.hypot(aim.x - pos.x, aim.z - pos.z) >= before) this.stopMoving();
    }

    /** After stopping, ease the actor around to face the camera again —
     *  gentler than travel turns so it reads as a casual turn, not a snap.
     *  The turn that ends a walk of their own (`_returnGentle`) is a
     *  person turning where they stand: it gathers speed and slows into
     *  the stop (see RETURN_TURN_*), where the others go round at a flat
     *  rate — a toy re-aims its turn every frame. */
    _applyReturnFacing(actor, delta) {
        if (actor._returnFacingY == null || !actor.vrm) { actor._returnRate = 0; return; }
        let diff = actor._returnFacingY - actor._moveYaw;
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        let step = MOVE_TURN_SPEED * 0.6 * delta;
        if (actor._returnGentle) {
            const arrive = Math.sqrt(2 * RETURN_TURN_ACCEL * Math.abs(diff));
            actor._returnRate = Math.min(RETURN_TURN_SPEED, arrive,
                (actor._returnRate || 0) + RETURN_TURN_ACCEL * delta);
            step = actor._returnRate * delta;
        }
        if (Math.abs(diff) <= step) {
            this._setMoveYaw(actor, actor._returnFacingY);
            actor._returnFacingY = null;
            actor._returnRate = 0;
        } else {
            this._setMoveYaw(actor, actor._moveYaw + Math.sign(diff) * step);
        }
    }

    /** Point an actor at a world yaw by composing R_y(yaw) onto its
     *  load-time base orientation: quaternion = R_y(yaw) ∘ _baseQuat. The
     *  base may be a euler-hostile 180° flip ((±π, ~0, ±π) representation),
     *  so rotation.y is never written directly — quaternion composition is
     *  representation-proof. yaw 0 = facing +Z (toward the default camera). */
    _setMoveYaw(actor, yaw) {
        actor._moveYaw = yaw;
        if (!actor.vrm || !actor._baseQuat || !this.libs) return;
        const { THREE } = this.libs;
        if (!this._yawQuat) {
            this._yawQuat = new THREE.Quaternion();
            this._yawAxis = new THREE.Vector3(0, 1, 0);
        }
        this._yawQuat.setFromAxisAngle(this._yawAxis, yaw);
        actor.vrm.scene.quaternion.copy(this._yawQuat).multiply(actor._baseQuat);
    }

    /** Trailing camera dolly: translate the camera AND the orbit target by
     *  the avatar's smoothed XZ displacement. Pure translation — height, zoom
     *  and orbit angle are untouched, so face-shot and full-body framings
     *  both keep their composition while following. Cheap no-op when the
     *  avatar isn't moving. */
    _updateFollowCamera(delta) {
        const actor = this._moveActor();
        if (!actor.vrm || !this.camera || !this.libs) return;
        const { THREE } = this.libs;
        // The body, not the root: a clip that walks the avatar somewhere is
        // followed while it happens (see _actorGround).
        const p = this._actorGround(actor);
        // Two cases where the dolly stands still and merely keeps its anchor
        // current, so it never lurches when it takes over again: the
        // companion is moving on its own (staging — the move has to read as
        // the companion crossing the room, not the room sliding past), the
        // user is dragging them (_bindCtrlDrag — same reason, and a camera
        // chasing the drag would pull the cursor's spot out from under it),
        // or the auto-follow director is placing the camera itself.
        const st = this._staging;
        const staged = st && (st.walk || st.queue.length || st.close || this._followCam);
        if (!this._camFollowPos || staged || this._grab || this._autoCamDriving()) {
            // (Re-)anchor without moving the camera — also set by VRM load
            // and _applyCameraPreset, which place the camera absolutely.
            this._camFollowPos = new THREE.Vector3(p.x, 0, p.z);
            return;
        }
        const k = 1 - Math.exp(-CAM_FOLLOW_RATE * delta);
        const dx = (p.x - this._camFollowPos.x) * k;
        const dz = (p.z - this._camFollowPos.z) * k;
        if (Math.abs(dx) < 1e-5 && Math.abs(dz) < 1e-5) return;
        this.camera.position.x += dx;
        this.camera.position.z += dz;
        if (this._orbitControls) {
            this._orbitControls.target.x += dx;
            this._orbitControls.target.z += dz;
        }
        this._camFollowPos.x += dx;
        this._camFollowPos.z += dz;
    }

    // ------------------------------------------------------------------
    // Staging: the companion moving about on its own (move_around tool)
    // ------------------------------------------------------------------

    /** True while a clip (a gesture, a library clip, or the blend out of
     *  one) may be carrying the body away from its root: only then do the
     *  hips say more about where the avatar is than the root does. Never
     *  while walking — the walk clip is stripped to run in place. */
    _clipOwnsBody(actor) {
        if (actor._moving) return false;
        // Only a clip that will actually KEEP the ground it covers, which is
        // the same test _commitTravel applies on release (__rxKeepTravel —
        // generated motions travel, the built-in gestures stay on the spot).
        // Without it every gesture qualified, and any clip that shifts the
        // hips horizontally without going anywhere — a squat pushes them
        // back, a bow, a lean — read to the follow camera as the avatar
        // walking. The camera dollied after it, which on screen is not one
        // avatar moving but the whole room sliding: in a group call both
        // companions appear stuck together, shuffling in step.
        // Library clips (_layerAction) are the same case as the built-ins:
        // _releaseToIdle only commits travel for a flagged action, and
        // nothing flags those, so the rig always puts the avatar back where
        // it started. A squat played from the motion library is exactly
        // that clip.
        const running = (actor._gestureAction?.isRunning() && actor._gestureAction)
            || (actor._layerAction?.isRunning() && actor._layerAction);
        if (running) return !!running.__rxKeepTravel;
        return !!actor._returnBlend?.keepTravel;
    }

    /** Where the avatar's body actually is on the floor. A clip that walks
     *  somewhere moves the HIPS inside a rig whose root stays put until the
     *  clip ends (_commitTravel), so a camera that watches the root sees
     *  nothing happen for the whole walk. This is the root plus the hips'
     *  horizontal travel. The two agree again the moment the travel is
     *  committed (the root jumps by exactly what the hips give back), so a
     *  camera following this never sees that hand-over. */
    _actorGround(actor) {
        const p = actor.vrm.scene.position;
        const base = actor._hipsBasePos;
        const hips = this._clipOwnsBody(actor) && base
            ? actor.vrm.humanoid?.getNormalizedBoneNode?.("hips") : null;
        if (!hips?.parent || !this.libs) return { x: p.x, z: p.z };
        const { THREE } = this.libs;
        const d = new THREE.Vector3(hips.position.x - base.x, 0, hips.position.z - base.z);
        if (d.lengthSq() < 1e-6) return { x: p.x, z: p.z };
        d.multiply(hips.parent.getWorldScale(new THREE.Vector3()))
            .applyQuaternion(hips.parent.getWorldQuaternion(new THREE.Quaternion()));
        return { x: p.x + d.x, z: p.z + d.z };
    }

    /** Which way the avatar faces, as a world yaw (0 = +Z): the root's yaw,
     *  and deliberately nothing else. A clip turns the HIPS — a spin takes
     *  them full circle, a backflip pitches them past vertical so their
     *  "forward" flips over — and a camera that read its bearing off them
     *  was thrown about by every such gesture. Whatever turn a clip makes
     *  is also gone when it ends (the body blends back to the root's
     *  facing), so there is nothing there for a camera to settle on. */
    _actorFacing(actor) {
        return actor._moveYaw || 0;
    }

    /** Where the camera stands on the floor and which way it looks along it
     *  — everything staging does is relative to the viewer, not the room. */
    _cameraGround() {
        const { THREE } = this.libs;
        const cam = this.camera.position;
        const fwd = new THREE.Vector3();
        if (this._orbitControls) fwd.subVectors(this._orbitControls.target, cam);
        else this.camera.getWorldDirection(fwd);
        fwd.y = 0;
        if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);   // looking straight down
        return { x: cam.x, z: cam.z, fwd: fwd.normalize() };
    }

    /** The camera a move is staged FOR: where it stands, which way it looks,
     *  its lens, and how far off it normally holds the companion ("the usual
     *  spot" is that far in front of it). Normally the live camera under the
     *  view's own face/full framing. Under the auto-follow director it is
     *  the wide shot the director has gone to for the move (_autoStageWide)
     *  — never whatever close-up happened to be live when the tool fired,
     *  in which there is no room to walk anywhere. */
    _stageView() {
        if (this._autoCamOn() && this._autoCam?.stage) return this._autoCam.stage;
        const preset = this._cameraPreset();
        return {
            ...this._cameraGround(),
            fov: this.camera?.fov || FULL_FOV,
            // (Up on a mount they're a taller subject: their usual spot is
            // that much further back, mounts.js `frame`.)
            normal: Math.hypot(preset.position[0] - preset.target[0], preset.position[2] - preset.target[2]) * (this.riding?.frame || 1),
        };
    }

    _stageNormalDistance() {
        return this._stageView().normal;
    }

    /** See STAGE_CLOSE_DISTANCE: 0.5 m as the full-body lens shows it. */
    _stageCloseDistance() {
        const half = (deg) => Math.tan((deg * Math.PI) / 360);
        // (A mount's head is `ahead` of its rider: that stays out of the lens.)
        return STAGE_CLOSE_DISTANCE * half(FULL_FOV) / half(this._stageView().fov) + (this.riding?.ahead || 0);
    }

    /** Half the visible width at `depth` in front of the camera, less the
     *  frame margin and the companion's own shoulders — how far to either
     *  side of the camera's axis it can stand and still be in shot. */
    _stageLateralRoom(depth) {
        const halfTanH = Math.tan((this._stageView().fov * Math.PI) / 360) * (this.camera?.aspect || 1);
        return depth * halfTanH * STAGE_FRAME_LIMIT - STAGE_BODY_HALF_WIDTH;
    }

    /** A floor point `depth` in front of the camera and `lateral` to its right. */
    _stagePoint(depth, lateral = 0) {
        const g = this._stageView();
        // Right of the camera's forward on the floor: (fwd.z, -fwd.x) is left
        // in three's right-handed XZ, so right is its negation.
        return { x: g.x + g.fwd.x * depth - g.fwd.z * lateral, z: g.z + g.fwd.z * depth + g.fwd.x * lateral };
    }

    /** The companion's own movement, by intent — never coordinates (the
     *  model has no map of the room; every project that lets an LLM move a
     *  character ends up here: Jai World, Convai, neural-avatar-pipeline).
     *  Answers at once with how long the walk takes: people talk while they
     *  walk, so the reply is not held for the arrival.
     *
     *    come_close     walk up to the camera, a touch off centre
     *    step_back      back to the usual spot in front of the camera
     *    wander         one stroll to somewhere else in shot
     *    pace           a few legs to and fro, then back to the usual spot
     *    follow_camera  keep returning to the usual spot as the camera moves
     *    stay           stop walking, stop following
     *    face_user      turn to the camera
     *
     *  Base avatar only, flat view only: a group call lays its characters out
     *  in a row that a walk would break, and in VR the viewer places them. */
    stageMove(action) {
        if (!this.vrm || !this.camera || !this.libs) return { ok: false, error: "There is no avatar on screen to move." };
        if (this._xrActive) return { ok: false, error: "Not available in VR." };
        if (this._peers.size) return { ok: false, error: "Not available during a group call." };
        const moves = ["come_close", "step_back", "wander", "pace", "follow_camera", "stay", "face_user"];
        if (!moves.includes(action)) return { ok: false, error: `Unknown action: ${action}` };
        const auto = this._autoCamOn();
        if (action === "follow_camera" && auto) {
            return { ok: false, error: "The camera is already following you around by itself right now." };
        }
        // Under the auto-follow director a walk is staged for its wide shot:
        // go there first, so the room is measured in the framing the move
        // will actually be seen in.
        const walks = action !== "stay" && action !== "face_user";
        if (auto && walks) this._autoStageWide(action === "come_close" || !!this._staging?.close);
        const normal = this._stageNormalDistance();
        if ((action === "wander" || action === "pace") && this._stageLateralRoom(normal) < 0.3) {
            return { ok: false, error: "There is no room to walk about in this close-up view; it needs the full-body view." };
        }
        // Only now: a refused move must leave nothing behind (the staging
        // record is what holds the follow camera still and lifts its aim).
        const st = (this._staging ||= { close: false, walk: null, queue: [], pauseUntil: 0, yOffset: 0, baseY: null });
        const p = this.vrm.scene.position;

        if (action === "stay" || action === "face_user") {
            if (action === "stay") this._followCam = false;
            st.queue = [];
            st.walk = null;
            this._moveTarget = null;
            if (this._moving) this._stopWalkAnim(this);
            else { this._faceCamera(this); this._returnGentle = true; }
            return { ok: true, action };
        }
        if (action === "follow_camera") {
            this._followCam = true;
            st.queue = [this._stagePoint(normal)];
            st.close = false;
            return this._stageGo(st, action);
        }
        // Any other move ends a follow, the way every such system does it.
        this._followCam = false;
        if (action === "come_close") {
            // A touch off centre, not square-on in mid-frame — measured in
            // FRAME, because at this range the frame is barely a face wide.
            // (A 20° off-axis stop, from the HRI finding that people dislike
            // a robot's frontal approach, came out at ~30% of the frame and
            // read as a face shoved to one side.) It stays on the side of the
            // axis it is already on; a coin toss when it is dead ahead.
            const g = this._stageView();
            const d = this._stageCloseDistance();
            const side = (p.x - g.x) * -g.fwd.z + (p.z - g.z) * g.fwd.x;
            const sign = Math.abs(side) > 0.05 ? Math.sign(side) : (Math.random() < 0.5 ? -1 : 1);
            const frameWidth = 2 * d * Math.tan((g.fov * Math.PI) / 360) * (this.camera?.aspect || 1);
            st.queue = [this._stagePoint(d, sign * STAGE_CLOSE_OFF_CENTRE * frameWidth)];
            st.close = true;
            return this._stageGo(st, action);
        }
        if (action === "step_back") {
            st.queue = [this._stagePoint(normal)];
            st.close = false;
            return this._stageGo(st, action);
        }
        if (action === "wander" || action === "pace") {
            const legs = [];
            if (action === "wander") {
                legs.push(this._stageRandomSpot(normal, p));
            } else {
                // To one side, across to the other, and home: a pace.
                const room = this._stageLateralRoom(normal);
                const first = Math.random() < 0.5 ? -1 : 1;
                legs.push(this._stagePoint(normal, first * room), this._stagePoint(normal, -first * room),
                    this._stagePoint(normal));
            }
            st.queue = legs;
            st.close = false;
            return this._stageGo(st, action);
        }
        return { ok: false, error: `Unknown action: ${action}` };
    }

    /** Somewhere else in shot, at least a couple of steps from `from`. Depth
     *  stays within a quarter of the usual distance (unsourced — enough to
     *  read as depth without leaving the framing). */
    _stageRandomSpot(normal, from) {
        let best = null;
        for (let i = 0; i < 8; i++) {
            const depth = normal * (0.75 + Math.random() * 0.5);
            const room = Math.max(0, this._stageLateralRoom(depth));
            const spot = this._stagePoint(depth, (Math.random() * 2 - 1) * room);
            const far = Math.hypot(spot.x - from.x, spot.z - from.z);
            if (!best || far > best.far) best = { ...spot, far };
            if (far >= 1.0) break;
        }
        return best;
    }

    /** Start the first queued leg and answer the tool call. */
    _stageGo(st, action) {
        const p = this.vrm.scene.position;
        let metres = 0, x = p.x, z = p.z;
        for (const leg of st.queue) { metres += Math.hypot(leg.x - x, leg.z - z); x = leg.x; z = leg.z; }
        const pauses = Math.max(0, st.queue.length - 1) * (STAGE_PAUSE_MIN + STAGE_PAUSE_MAX) / 2;
        st.walk = null;
        st.pauseUntil = 0;
        this._stageNextLeg(st);
        return { ok: true, action, seconds: Math.round(metres / STAGE_SPEED + pauses + 1) };
    }

    _stageNextLeg(st) {
        const leg = st.queue.shift();
        if (!leg) return;
        this._moveActorId = "base";
        st.walk = { startedAt: performance.now(), speed: 0 };
        this.walkTo(leg.x, leg.z);
    }

    /** Toys (models/toys/scene_stage.js): walk the companion to a floor spot
     *  as one staged leg, at `rate` × the stroll — the camera holds still
     *  while they cross to it, as for move_around. False where they can't
     *  walk about (VR, roaming, a group call, a song). */
    /** Whether toyWalkTo can walk them anywhere now (not in a group call's
     *  row, a song, VR or roaming). */
    get toyCanWalk() { return !!this.vrm && !this._xrActive && !this._roam && !this._peers.size && !this._perf; }

    /** Whether toy routines are on hold: VR (no frame callbacks run there to
     *  play them out) or a Manga Diary photoshoot (it poses the body). */
    get toyPaused() { return this._xrActive || !!this._photoShoot; }

    toyWalkTo(x, z, rate = 1) {
        if (!this.toyCanWalk) return false;
        const st = (this._staging ||= { close: false, walk: null, queue: [], pauseUntil: 0, yOffset: 0, baseY: null });
        this._followCam = false;
        st.queue = [];
        st.close = false;
        st.pauseUntil = 0;
        this._moveActorId = "base";
        // (Re-aimed mid-walk, they keep the pace they're at: starting again
        // from a standstill each time would never let them get going.)
        const pace = this._moving && st.walk ? st.walk.speed || 0 : 0;
        st.walk = { startedAt: performance.now(), speed: pace, rate };
        this.walkTo(x, z);
        return true;
    }

    /** Still on the way somewhere (toyWalkTo, walkTo). */
    get toyWalking() { return !!(this._moving || this._moveTarget); }

    /** Turn to a floor point where they stand (eased, as after a walk). */
    toyFace(x, z) {
        if (!this.vrm) return;
        const p = this.vrm.scene.position;
        if (Math.hypot(x - p.x, z - p.z) < 0.05) return;
        this._returnFacingY = Math.atan2(x - p.x, z - p.z);
        this._returnGentle = false;
    }

    toyFaceCamera() { this._faceCamera(this); }

    /** The flat view's camera and what it orbits round (null without orbit). */
    toyCamera() {
        if (!this.camera || !this._orbitControls) return null;
        return { position: this.camera.position, target: this._orbitControls.target, fov: this.camera.fov, aspect: this.camera.aspect };
    }

    /** The view's own framing again, round where the companion stands now
     *  (after a toy stage widened the shot). */
    toyReframe() {
        if (!this._xrActive && !this._roam) this._applyCameraPreset();
    }

    /** Move the orbit camera (a toy stage widening the shot). */
    setToyCamera(position, target) {
        if (!this._orbitControls) return;
        this.camera.position.copy(position);
        this._orbitControls.target.copy(target);
        this._camFollowPos = null;
    }

    /** Turn an actor to the camera where it stands (same ease the end of a
     *  walk uses). */
    _faceCamera(actor) {
        if (!actor.vrm || !this.camera) return;
        const p = actor.vrm.scene.position;
        actor._returnFacingY = Math.atan2(this.camera.position.x - p.x, this.camera.position.z - p.z);
        actor._returnGentle = false;
    }

    /** Per frame: run the leg queue, keep a follow going, and lift the
     *  camera's gaze to the face as the companion comes close. */
    _updateStaging(delta) {
        const st = this._staging;
        if (!st || !this.vrm || !this.camera || this._xrActive) return;
        const nowMs = performance.now();
        if (st.walk && !this._moveTarget && !this._moving) {
            // Arrived (or stopped short). Pause before the next leg.
            st.walk = null;
            st.pauseUntil = nowMs + 1000 * (STAGE_PAUSE_MIN + Math.random() * (STAGE_PAUSE_MAX - STAGE_PAUSE_MIN));
        } else if (st.walk && nowMs - st.walk.startedAt > STAGE_WALK_TIMEOUT_MS) {
            st.walk = null;
            st.queue = [];
            this.stopMoving();
        }
        if (!st.walk && st.queue.length && nowMs >= st.pauseUntil) this._stageNextLeg(st);

        const p = this.vrm.scene.position;
        if (this._followCam && !st.walk && !st.queue.length) {
            // Camera still for the recentering wait, companion out of the
            // dead zone: walk back to the usual spot.
            const cam = this.camera.position;
            const moved = st.lastCam && Math.hypot(cam.x - st.lastCam.x, cam.z - st.lastCam.z) > 0.01;
            st.lastCam = { x: cam.x, z: cam.z };
            st.camStillFor = moved ? 0 : (st.camStillFor || 0) + delta;
            const normal = this._stageNormalDistance();
            const spot = this._stagePoint(normal);
            const halfTanH = Math.tan((this.camera.fov * Math.PI) / 360) * (this.camera.aspect || 1);
            const deadZone = FOLLOW_DEAD_ZONE * 2 * normal * halfTanH;
            if (st.camStillFor >= FOLLOW_SETTLE_S && Math.hypot(spot.x - p.x, spot.z - p.z) > deadZone) {
                st.queue = [spot];
            }
        }

        // Raise the focus when close (DanceXR's "Raise Focus When Close"): a
        // full-body camera looks at the waist, which is the wrong thing to
        // be looking at from half a metre. Camera and orbit target rise
        // together, so the orbit distance — and its limits — are untouched.
        // Only ever for a come_close (and its unwinding): the lift is
        // measured against where the camera looked when it STARTED, never
        // against where it looks now — re-reading the live height every
        // frame turned this into a spring that dragged the camera back
        // whenever the user moved it up or down.
        if (!this._orbitControls) return;
        if (!st.close && Math.abs(st.yOffset) < 1e-4) { st.yOffset = 0; st.baseY = null; st.near = 0; return; }
        const driving = this._autoCamDriving();
        if (st.baseY == null) {
            st.baseY = (driving && this._autoCam.hold ? this._autoCam.hold.target.y : this._orbitControls.target.y) - st.yOffset;
        }
        const g = this._stageView();
        const dist = Math.hypot(p.x - g.x, p.z - g.z);
        const normal = g.normal;
        const close = this._stageCloseDistance();
        const nearness = st.close && normal > close
            ? Math.max(0, Math.min(1, (normal - dist) / (normal - close))) : 0;
        // Up close the frame is about a face tall, so the aim follows the
        // headroom rule rather than the face shot's centre (which is lower,
        // on the collarbone, and would crop the forehead): eyes a third of
        // the way down the frame, i.e. a sixth of its height above centre.
        const visible = 2 * close * Math.tan((g.fov * Math.PI) / 360);
        const eyeY = this._eyeWorldY ?? this._headWorldY ?? FACE_FALLBACK_HEAD_Y;
        const faceY = eyeY - visible / 6;
        const goal = (faceY - st.baseY) * nearness;
        const step = (goal - st.yOffset) * (1 - Math.exp(-4.605 * delta / 0.5));   // 0.5 s: Cinemachine aim damping
        st.yOffset += step;
        // How much of the lift is in, 0-1: the director's wide shot looks
        // down from above, and levels out by this much as they come up to
        // the lens (a face half a metre off is not in a downward view).
        const span = faceY - st.baseY;
        st.near = span > 1e-3 ? Math.max(0, Math.min(1, st.yOffset / span)) : 0;
        // Under the director the lift rides on the shot it writes each frame
        // (_updateAutoCamera adds yOffset); otherwise nudge the live camera.
        if (!driving && Math.abs(step) > 1e-5) {
            this.camera.position.y += step;
            this._orbitControls.target.y += step;
        }
    }

    /** The user moved the camera themselves (flew it, dragged it): it is
     *  theirs now. Forget the close-up lift instead of easing it back out
     *  from under them, and let the follow camera resume from here. */
    _dropLift() {
        const st = this._staging;
        if (!st) return;
        st.yOffset = 0;
        st.baseY = null;
        st.near = 0;
        st.close = false;
    }

    // ------------------------------------------------------------------
    // Auto-follow camera (movement mode "auto") — see the AUTO_* constants
    // ------------------------------------------------------------------

    /** True while the director, not the follow dolly or the user, is the
     *  one placing the camera. */
    _autoCamDriving() {
        return !!(this._autoCam?.shot && !this._autoCam.user);
    }

    _autoCamOn() {
        return !!(this._moveMode && this._moveKind === "auto" && !this._xrActive
            && !this._peers.size && this.vrm && this.camera && this.libs);
    }

    _autoCamState() {
        return (this._autoCam ||= { shot: null, bearing: 0, held: 0, blend: null, user: false, spoke: false, silentFor: 0 });
    }

    /** One of the director's shots: square on to the companion, turned by
     *  the bearing drawn for the shot it is on (see AUTO_OFF_AXIS). */
    _autoOrbit(shot) {
        const o = this._autoShotOrbit(shot, 0);
        o.az += this._autoCamState().bearing;
        return o;
    }

    /** A staged move (stageMove) under the director: go to the wide shot,
     *  and return the view the move is laid out for (see _stageView). The
     *  camera goes along with a walk about the room, as it does with one
     *  steered by hand. Only a walk up to the lens (`hold`) is staged
     *  against a camera standing still — one that kept its distance would
     *  never let them arrive — and that camera stays as it is for whatever
     *  follows on from it (step_back after come_close): re-framing around a
     *  companion who is up at the lens would make "back to the usual spot"
     *  mean "stay where you are". */
    _autoStageWide(hold) {
        const ac = this._autoCamState();
        if (ac.hold && ac.stage) return ac.stage;
        const wide = AUTO_SHOTS.find((s) => s.id === "wide");
        const o = this._autoOrbit(wide);
        // Mid-walk they face the way they are going, not the camera: it
        // keeps the bearing it has (as in _updateAutoCamera).
        if (this._moving) o.az = this._cameraOrbit().az;
        if (hold || ac.shot !== wide || ac.user) {
            if (ac.shot !== wide) { ac.shot = wide; ac.held = 0; }
            ac.user = false;
            ac.orbit = null;
            ac.blend = { t: 0, from: this._cameraOrbit() };
        }
        if (hold) ac.hold = o;
        const sx = Math.sin(o.az), sz = Math.cos(o.az);
        ac.stage = {
            x: o.target.x + sx * o.dist, z: o.target.z + sz * o.dist,
            fwd: { x: -sx, z: -sz }, fov: o.fov, normal: o.dist,
        };
        return ac.stage;
    }

    /** A shot as an ORBIT around the companion: what it looks at, from which
     *  compass bearing (`az`, 0 = from +Z), how far out, how far above the
     *  look-at point, and the lens. Kept in this form so the camera moves
     *  between shots by swinging AROUND the companion — interpolating two
     *  camera positions in a straight line cuts across the circle, through
     *  the companion when the swing is wide.
     *
     *  The bearing is measured from the way the companion FACES, not from
     *  the room: a face shot is square on to the face wherever they have
     *  turned, and the wider shots sit their angle (`side` = left or right)
     *  off that. Waist-up has no measured framing of its own, so it is taken
     *  between the two presets that do. */
    _autoShotOrbit(shot, side) {
        const { THREE } = this.libs;
        const face = this._cameraPreset("face");
        const full = this._cameraPreset("full");
        const t = shot.blend ?? (shot.id === "face" ? 0 : shot.id === "full" ? 1 : AUTO_WAIST_BLEND);
        const mix = (a, b) => a + (b - a) * t;
        const target = new THREE.Vector3(...face.target.map((v, i) => mix(v, full.target[i])));
        const dist = mix(Math.hypot(face.position[0] - face.target[0], face.position[2] - face.target[2]),
            Math.hypot(full.position[0] - full.target[0], full.position[2] - full.target[2]));
        const o = {
            target, dist,
            az: this._actorFacing(this) + shot.yaw * side,
            rise: mix(face.position[1] - face.target[1], full.position[1] - full.target[1]),
            fov: mix(face.fov, full.fov),
        };
        if (shot.wide) {
            // Further out, aimed at the chest from the height of the top of
            // the head (see AUTO_WIDE_FILL).
            o.dist /= FULL_FRAME_PADDING * AUTO_WIDE_FILL;
            o.target.y += (AUTO_WIDE_AIM - 0.5) * full.span;
            o.rise = (1 - AUTO_WIDE_AIM) * full.span;
        }
        return o;
    }

    /** The orbit the camera is on right now, whoever put it there. */
    _cameraOrbit() {
        const { THREE } = this.libs;
        const target = this._orbitControls ? this._orbitControls.target.clone()
            : this.camera.position.clone().add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(2));
        const off = this.camera.position.clone().sub(target);
        return { target, az: Math.atan2(off.x, off.z), dist: Math.hypot(off.x, off.z), rise: off.y, fov: this.camera.fov };
    }

    _updateAutoCamera(delta) {
        if (!this._autoCamOn()) { this._autoCam = null; return; }
        const ac = this._autoCamState();
        ac.held += delta;

        // A staged move keeps the wide shot (_autoStageWide) until it is
        // over: nothing walking, nothing queued, nobody up at the lens. The
        // wide shot's clock starts again from there, so it lingers a moment
        // on where they ended up before going back in. A camera that was
        // held still for it eases to wherever they now stand as a new shot
        // would, rather than catching up at the follow's pace.
        const st = this._staging;
        const staged = !!(st && (st.walk || st.queue.length));
        if ((ac.hold || ac.stage) && !(staged || st?.close)) {
            if (ac.hold) {
                ac.orbit = null;
                ac.blend = { t: 0, from: this._cameraOrbit() };
            }
            ac.hold = null;
            ac.stage = null;
            ac.held = 0;
        }

        // Cues. A change of shot wants a motive (Rui et al.): the companion
        // finishing a line, setting off somewhere, or starting a gesture —
        // body language wants the body in frame. Nothing changes during a
        // staged move, the pauses between its legs included.
        if (this._rawSpeakingIntensity > 0.02) { ac.spoke = true; ac.silentFor = 0; }
        else ac.silentFor += delta;
        const lineEnded = ac.spoke && ac.silentFor >= AUTO_SPEECH_END_S;
        if (lineEnded) ac.spoke = false;
        // On the move = walking, or a clip that has carried the body more
        // than a body's width from where it started.
        const ground = this._actorGround(this);
        const root = this.vrm.scene.position;
        const travelling = this._moving
            || Math.hypot(ground.x - root.x, ground.z - root.z) > 2 * STAGE_BODY_HALF_WIDTH;
        // A deliberate gesture (play_gesture, generate_gesture, a manual
        // trigger) — not the little clip an emotion plays on its own.
        const performing = travelling || staged || this.isGestureBusy();
        // Setting off is a cue of its own: it takes the camera back from
        // the user (any drag, zoom or click on the scene hands it over, and
        // the next change of shot can be a long way off), or they would
        // walk out of a camera left standing. Once, as they set off: taking
        // hold of it again mid-walk keeps it.
        const onTheMove = travelling || staged;
        const setOff = onTheMove && !ac.onTheMove;
        ac.onTheMove = onTheMove;
        const wide = AUTO_SHOTS.find((s) => s.id === "wide");
        let next = null;
        if (ac.hold) {
            next = null;
        } else if (!ac.shot || (performing && ac.shot !== wide) || (setOff && ac.user)) {
            // Switching the mode on opens on the home shot; a gesture or a
            // walk goes back out to it.
            next = wide;
        } else if (lineEnded && ac.held >= AUTO_MIN_SHOT_S && !performing) {
            // Drawn by weight from all the shots (see AUTO_MIN_SHOT_S). The
            // one already on stays as it is, its clock starting again —
            // unless the user has the camera, which a cue takes back.
            const pool = AUTO_SHOTS.filter((s) => s.weight > 0);
            let roll = Math.random() * pool.reduce((sum, s) => sum + s.weight, 0);
            const pick = pool.find((s) => (roll -= s.weight) <= 0) || wide;
            if (pick !== ac.shot || ac.user) next = pick;
            else ac.held = 0;
        }
        if (next) {
            ac.shot = next;
            ac.bearing = next.yaw ? (Math.random() * 2 - 1) * AUTO_OFF_AXIS : 0;
            ac.held = 0;
            ac.user = false;   // a new shot takes the camera back from the user
            ac.orbit = null;
            ac.blend = { t: 0, from: this._cameraOrbit() };
        }
        if (!this._autoCamDriving()) { ac.idle = true; return; }
        if (ac.idle) {
            // Taking the camera back (they stepped away from the lens):
            // blend from wherever it was left, never a jump.
            ac.idle = false;
            if (!ac.blend) {
                ac.orbit = null;
                ac.blend = { t: 0, from: this._cameraOrbit() };
            }
        }

        // The held shot trails the companion: where they stand with 1 s
        // damping, and round to the front of wherever they now FACE over
        // 2 s. Except while they are WALKING: steered with the keys, those
        // are camera-relative, so a camera that swung round mid-stride would
        // bend the walk into a circle; walking on their own they face the
        // way they go, turning about at every leg of a pace, and a camera
        // chasing that would whirl. Same while a clip owns the body (a
        // gesture, and the blend back out of it): the camera keeps its
        // bearing and only follows where the body goes. It comes round to
        // the face once they are standing again. A walk up to the lens
        // holds its whole shot still instead (ac.hold).
        const goal = ac.hold || this._autoOrbit(ac.shot);
        // The shot is on the BODY, not on the spot it stands on. The
        // framings are measured standing upright; wherever the head has
        // gone from there (a sway, a lean, a shift of weight, a bow) takes
        // the aim with it, through the same 1 s damping as the rest of the
        // follow, which lets a slow sway through and smooths a walk's bob
        // away. This is what keeps a held shot alive: on the reference
        // stream the background of a wide shot drifts about 0.7% of the
        // frame's width and 1.25% of its height, every couple of seconds,
        // with the character standing still — her own idle movement, coming
        // through a camera that is aimed at her and not at the floor.
        const headAt = !ac.hold && this._headWorldY != null && this.getHeadWorldPosition();
        if (headAt) {
            const sc = this.vrm.scene;
            goal.target.x += headAt.x - ground.x;
            goal.target.y += headAt.y - (sc.position.y + this._headWorldY * sc.scale.y);
            goal.target.z += headAt.z - ground.z;
        }
        // And while they turn where they stand (_applyReturnFacing). At the
        // end of a walk of their own that turn is TO the camera: chasing
        // their facing meanwhile swung the camera out to the front of where
        // they had been heading and back again as they came round. The
        // camera is what they are turning to, so where it stands becomes
        // the shot's bearing and nothing is left to swing to afterwards.
        const turning = this._returnFacingY != null;
        if (turning && this._returnGentle && ac.orbit && !ac.hold) {
            ac.bearing = Math.atan2(Math.sin(ac.orbit.az - this._returnFacingY), Math.cos(ac.orbit.az - this._returnFacingY));
        }
        const steering = (this._moving || turning || this._clipOwnsBody(this)) && !ac.hold;   // a held shot's bearing is fixed anyway
        const turn = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;   // shortest way round
        if (!ac.orbit) {
            ac.orbit = { ...goal, target: goal.target.clone() };
            if (steering) ac.orbit.az = ac.blend ? ac.blend.from.az : this._cameraOrbit().az;
        } else {
            const k = 1 - Math.exp(-4.605 * delta / AUTO_POS_DAMPING_S);
            ac.orbit.target.lerp(goal.target, k);
            ac.orbit.dist += (goal.dist - ac.orbit.dist) * k;
            ac.orbit.rise += (goal.rise - ac.orbit.rise) * k;
            ac.orbit.fov = goal.fov;
            if (!steering) ac.orbit.az = turn(ac.orbit.az, goal.az, 1 - Math.exp(-4.605 * delta / AUTO_TURN_DAMPING_S));
        }
        // A new shot is blended into over 2 s, EaseInOut, along the orbit.
        let o = ac.orbit;
        if (ac.blend) {
            ac.blend.t = Math.min(1, ac.blend.t + delta / AUTO_BLEND_S);
            const s = ac.blend.t * ac.blend.t * (3 - 2 * ac.blend.t);
            const f = ac.blend.from;
            o = {
                target: f.target.clone().lerp(o.target, s),
                az: turn(f.az, o.az, s),
                dist: f.dist + (o.dist - f.dist) * s,
                rise: f.rise + (o.rise - f.rise) * s,
                fov: f.fov + (o.fov - f.fov) * s,
            };
            if (ac.blend.t >= 1) ac.blend = null;
        }
        // The close-up lift (_updateStaging) rides on top of the shot: camera
        // and look-at rise together as the companion comes up to the lens,
        // and a shot from above comes down level with the face.
        const lookAt = o.target.clone();
        lookAt.y += this._staging?.yOffset || 0;
        const rise = o.rise * (1 - (this._staging?.near || 0));
        this.camera.position.set(
            lookAt.x + Math.sin(o.az) * o.dist, lookAt.y + rise, lookAt.z + Math.cos(o.az) * o.dist);
        if (Math.abs(this.camera.fov - o.fov) > 1e-3) {
            this.camera.fov = o.fov;
            this.camera.updateProjectionMatrix();
        }
        if (this._orbitControls) this._orbitControls.target.copy(lookAt);
        else this.camera.lookAt(lookAt);
    }

    // ------------------------------------------------------------------
    // Gesture zoom-out (face view) — see the GESTURE_ZOOM_* constants
    // ------------------------------------------------------------------

    setGestureZoomOut(enabled) {
        this._gestureZoomOut = !!enabled;
    }

    /** Put the camera on an orbit (see _autoShotOrbit for the form). */
    _applyOrbit(o) {
        this.camera.position.set(
            o.target.x + Math.sin(o.az) * o.dist, o.target.y + o.rise, o.target.z + Math.cos(o.az) * o.dist);
        if (Math.abs(this.camera.fov - o.fov) > 1e-3) {
            this.camera.fov = o.fov;
            this.camera.updateProjectionMatrix();
        }
        if (this._orbitControls) this._orbitControls.target.copy(o.target);
        else this.camera.lookAt(o.target);
    }

    /** Between two orbits, eased (EaseInOut) and the short way round. */
    _mixOrbit(a, b, t) {
        const s = t * t * (3 - 2 * t);
        return {
            target: a.target.clone().lerp(b.target, s),
            az: a.az + Math.atan2(Math.sin(b.az - a.az), Math.cos(b.az - a.az)) * s,
            dist: a.dist + (b.dist - a.dist) * s,
            rise: a.rise + (b.rise - a.rise) * s,
            fov: a.fov + (b.fov - a.fov) * s,
        };
    }

    /** Face view only: while a deliberate gesture plays (play_gesture,
     *  generate_gesture, a manual trigger, the clip set_emotion plays — not
     *  fidgets or speech gestures, which the face view shows well enough),
     *  pull out to where the gesture can be seen —
     *  waist-up for the hand gestures, full body for the rest — and ease
     *  back to the framing it started from, wherever the user had put it.
     *  Straight back along the same bearing, no swing. Taking hold of the
     *  camera while it is out keeps it: nothing is eased back from under a
     *  drag. The full-body view, walk mode, group calls, combos and VR all
     *  frame the body already, so none of this applies there. */
    _updateGestureZoom(delta) {
        const gz = this._gestureZoom;
        const eligible = this._gestureZoomOut && !this._fullBody && !this._moveMode && !this._xrActive
            && !this._peers.size && !this._comboPartner && !this._comboLivePeer
            && this.vrm && this.camera && this.libs;
        if (!eligible || gz?.user) { this._gestureZoom = null; return; }
        // Any base clip, the set_emotion one included: isGestureBusy leaves
        // that out (it is `auto`, so emotions replace each other), but it
        // is still the companion's choice and worth seeing. Fidgets and
        // speech gestures are layer clips, never _gestureAction.
        const busy = !!this._gestureAction?.isRunning();
        if (!gz && !busy) return;
        const ground = this._actorGround(this);
        if (!gz) {
            const from = this._cameraOrbit();
            this._gestureZoom = { phase: "out", t: 0, age: 0, home: from, homeGround: ground, from, shotId: null };
            return;
        }
        gz.age += delta;
        // How far out: read while a gesture is actually playing and kept
        // after it ends — the hold must not change size when the clip stops.
        // A full-body gesture following a hand one widens the shot; it never
        // narrows mid-shot.
        if (busy) {
            const want = UPPER_BODY_GESTURE_URLS.has(this._currentGestureUrl) ? "waist" : "full";
            if (!gz.shotId || want === "full") gz.shotId = want;
        }
        // Home is the framing to go back to — carried along with the body,
        // so a gesture that travelled ends framed the way it started.
        const home = { ...gz.home, target: gz.home.target.clone() };
        home.target.x += ground.x - gz.homeGround.x;
        home.target.z += ground.z - gz.homeGround.z;
        // Same bearing as home: straight out, not round.
        const out = { ...this._autoShotOrbit({ id: gz.shotId || "full", yaw: 0 }, 1), az: gz.home.az };
        if (gz.phase === "out") {
            gz.t = Math.min(1, gz.t + delta / GESTURE_ZOOM_OUT_S);
            this._applyOrbit(this._mixOrbit(gz.from, out, gz.t));
            if (gz.t >= 1) gz.phase = "held";
        } else if (gz.phase === "held") {
            this._applyOrbit(out);
            if (!busy && gz.age >= GESTURE_ZOOM_MIN_S) { gz.phase = "back"; gz.t = 0; gz.from = out; }
        } else if (busy) {
            // Another gesture while easing back in: out again from here.
            gz.phase = "out";
            gz.t = 0;
            gz.from = this._cameraOrbit();
        } else {
            gz.t = Math.min(1, gz.t + delta / GESTURE_ZOOM_BACK_S);
            this._applyOrbit(this._mixOrbit(gz.from, home, gz.t));
            if (gz.t >= 1) this._gestureZoom = null;
        }
    }

    /** Settle the base companion for a background change — either direction
     *  (leaving a scene, or entering a genuinely new one): a group call's
     *  row layout offsets the base by design, so home-resetting it there
     *  would stack it onto a peer; re-assert the row instead (idempotent
     *  when nobody walked). Solo, just go home. Shared by
     *  _applyBackgroundToActiveHost (leaving) and loadRoom (entering). */
    _settleAvatarForBackgroundChange() {
        const inCallLayout = [...(this._peers?.values() || [])].some((p) => p.vrm);
        if (inCallLayout) {
            this._moveTarget = null;
            this._moveInput.x = 0;
            this._moveInput.z = 0;
            this._returnFacingY = null;
            if (this._moving) this._stopWalkAnim(this);
            this._layoutCallAvatars();
        } else {
            this._resetAvatarHome();
        }
    }

    /** Return the avatar (and framing) to its spawn — the current scene's
     *  authored default placement (_sceneDefaultPlacement), or the origin
     *  when there's no scene / none was set. Used when the scene background
     *  is switched away (a flat backdrop has no "place", so a wandered-off
     *  avatar would otherwise be standing somewhere arbitrary relative to
     *  the freshly reset camera) and when entering a fresh scene. */
    _resetAvatarHome() {
        if (!this.vrm) return;
        this._moveTarget = null;
        this._moveInput.x = 0;
        this._moveInput.z = 0;
        this._returnFacingY = null;
        if (this._moving) this._stopWalkAnim(this);
        this._returnFacingY = null;  // _stopWalkAnim queues one — home needs none
        const d = this._sceneDefaultPlacement;
        this.vrm.scene.position.set(d?.x || 0, 0, d?.z || 0);
        this._setMoveYaw(this, d?.yaw || 0);  // yaw 0 = facing the default camera
        this._applyCameraPreset();
    }

    /** Dispose the current VRM and leave the canvas empty. Used when switching
     *  to an agent that has no avatar configured — without this, the previously
     *  loaded model would linger on screen. */
    clearVRM() {
        // Bump generation so any in-flight loadVRM resolves into the stale
        // branch and discards itself — otherwise a load that started just
        // before the user picked an avatarless agent would still arrive and
        // re-populate the canvas after this clear.
        this._vrmLoadGeneration++;
        if (!this.vrm) {
            this._loadedVrmUrl = null;
            return;
        }
        const { VRMUtils } = this.libs || {};
        try {
            this.scene.remove(this.vrm.scene);
            VRMUtils?.deepDispose?.(this.vrm.scene);
        } catch (e) { /* non-fatal */ }
        this.vrm = null;
        if (this.mixer) {
            try { this.mixer.stopAllAction(); } catch (e) { /* non-fatal */ }
            this.mixer = null;
        }
        this.idleClipAction = null;
        this._gestureAction = null;
        this._currentGestureUrl = null;
        if (this._gestureClips) this._gestureClips.clear();
        this._layerAction = null;
        this._libraryClipCache.clear();
        this._releaseQueue = null;   // bone nodes are about to be disposed
        this._returnBlend = null;
        // The base VRM is gone — its restore snapshot is meaningless and the
        // partner has nothing to play against. Drop both without a fade.
        this._comboBaseRestore = null;
        this._unloadComboPartner({ immediate: true });
        this._walkAction = null;
        this._moving = false;
        this._moveTarget = null;
        this._returnFacingY = null;
        this._camFollowPos = null;
        this._baseQuat = null;
        this._moveYaw = 0;
        this._placed = false;   // as for a peer (_disposePeerModel): back in the row
        this._loadedVrmUrl = null;
        this._headBaseY = 0;
        this._headWorldY = null;
        this._hipsBasePos = null;
        this._meshTopY = null;
        this._meshBottomY = null;
        this.resetExpression();
    }

    /** Swap the visible outfit. Disposes the current VRM and loads `vrmUrl`
     *  in place; same character, different clothes. Re-applies the idle VRMA
     *  afterwards because loadVRM rebuilds the mixer and the previous
     *  idleClipAction is bound to the disposed model. */
    async setOutfit(vrmUrl, vrmaIdleUrl = null) {
        if (!vrmUrl) return;
        await this.loadVRM(vrmUrl);
        if (vrmaIdleUrl) {
            try { await this.loadVRMA(vrmaIdleUrl); } catch (e) { /* non-fatal */ }
        }
    }

    /** Load a GLB environment ("room") into the shared scene, behind the
     *  avatar. This is a true 3D scene object — distinct from, and complementary
     *  to, the CSS background system (setBackground / BACKGROUND_PRESETS):
     *  because our WebGLRenderer is `alpha: true`, the CSS background still
     *  shows through wherever the room geometry doesn't cover, so a room can be
     *  layered over a gradient/vignette host style. Rooms also carry into VR
     *  unchanged once that lands — they live in the same scene graph as the
     *  avatar and (future) XR dolly.
     *
     *  Arbitrary GLBs vary wildly in authored scale/origin, so transform is
     *  caller-supplied. One room at a time — loading a new one disposes the
     *  previous.
     *
     *  Driven by the background system: a `rexclaw.voice.avatar.background` of
     *  type 'scene' routes here from _applyBackgroundToActiveHost (full host
     *  only). Also reachable manually via the window.__voiceRenderer debug
     *  handle, e.g.:
     *    window.__voiceRenderer?.loadRoom("/assets/.../scene.glb",
     *                                     { position: [0,0,-1], scale: 1 })
     *
     *  Idempotent on `url`: the background applier re-runs on every host
     *  reparent/resize, so a no-op fast path avoids reloading the same GLB.
     *  The url is staked optimistically before the await so two near-
     *  simultaneous applies don't both fetch and stack two rooms.
     *
     *  @param {string} url
     *  @param {{position?: number[], rotation?: number[], scale?: number|number[],
     *           avatarDefault?: {x: number, z: number, yaw: number}}} [opts]
     */
    async loadRoom(url, { position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, avatarDefault = null } = {}) {
        if (!url) return;
        // The authored spawn rides along even on the idempotent fast path
        // (a resize/reparent re-applying the SAME scene) — a background save
        // changing just the default shouldn't need a scene reload to take.
        this._sceneDefaultPlacement = avatarDefault;
        if (this._loadedRoomUrl === url && this._room) return;  // already loaded — idempotent
        // Stake a generation up front. clearRoom() and any newer loadRoom() bump
        // it, so if the background/agent changes while this (often multi-MB) GLB
        // is still downloading, we detect the supersede after each await and bail
        // WITHOUT adding the stale room. Mirrors loadVRM's _vrmLoadGeneration —
        // before this, a load that finished after a clearRoom would re-add its
        // room and "stick", which is why switching background/agent didn't clear.
        const generation = ++this._roomLoadGeneration;
        this._loadedRoomUrl = url;
        await this._ensureRenderer();
        if (this._roomLoadGeneration !== generation) return;  // superseded during init
        // Dispose any existing room first so swaps don't stack environments.
        // _disposeRoom (not clearRoom) so we don't bump our own generation.
        this._disposeRoom();
        let gltf;
        try {
            gltf = await this._gltfLoader().loadAsync(url);
        } catch (e) {
            console.error("[voice] room load failed", url, e);
            if (this._roomLoadGeneration === generation) this._loadedRoomUrl = null;
            return;
        }
        const { THREE, VRMUtils } = this.libs;
        if (this._roomLoadGeneration !== generation) {
            // A clearRoom()/newer loadRoom() landed while we downloaded — drop
            // this result on the floor instead of resurrecting a cleared room.
            try { VRMUtils?.deepDispose?.(gltf.scene); } catch (e) { /* non-fatal */ }
            return;
        }
        const model = gltf.scene;
        model.name = "room";
        model.position.set(...position);
        model.rotation.set(...rotation);
        const [sx, sy, sz] = Array.isArray(scale) ? scale : [scale, scale, scale];
        model.scale.set(sx, sy, sz);

        // Max out anisotropic filtering on the room's textures. glTF samplers
        // can't request anisotropy, and the trilinear default over-blurs any
        // texture seen at a grazing angle — a grid/tile FLOOR is the worst
        // case, washing out into fog a few metres ahead of the avatar. Aniso
        // keeps ground detail crisp into the distance (it's what Mixamo's own
        // viewer does). Cheap on every GPU from the last decade.
        const maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() || 1;
        const TEXTURE_SLOTS = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"];
        model.traverse((child) => {
            if (!child.isMesh) return;
            // The avatar casts/receives via its own setup; the room only
            // receives so it grounds the character without self-shadow cost.
            child.castShadow = false;
            child.receiveShadow = true;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) {
                if (!m) continue;
                for (const slot of TEXTURE_SLOTS) {
                    const tex = m[slot];
                    if (tex && tex.anisotropy !== maxAniso) {
                        tex.anisotropy = maxAniso;
                        tex.needsUpdate = true;
                    }
                }
            }
        });

        this.scene.add(model);
        this._room = model;
        // The scene's own motion (a swaying lantern, a turning fan): every
        // animation in the file, looping.
        if (gltf.animations?.length) {
            this._roomMixer = new THREE.AnimationMixer(model);
            for (const clip of gltf.animations) this._roomMixer.clipAction(clip).play();
        }
        model.updateMatrixWorld(true);
        this._roomNav = RoomNavMesh.fromScene(model, THREE);
        console.log("[voice] room loaded:", url);

        // A genuinely NEW scene (not a same-url reparent/resize no-op, which
        // returns before this point): settle the companion first — a scene
        // switch shouldn't carry over wherever it wandered off to in the
        // PREVIOUS one — then let listeners restore a saved placement for
        // THIS scene, if any. A no-op mid-combo, same as the leave-scene
        // side: an active combo owns everyone's placement.
        if (!this._comboPartner && !this._comboLivePeer) this._settleAvatarForBackgroundChange();
        for (const cb of this._roomLoadedCallbacks) {
            try { cb(url); } catch (e) { /* non-fatal */ }
        }
    }

    /** Register a callback fired with the scene url whenever loadRoom
     *  finishes loading a genuinely new room (the base companion has
     *  already been reset to the default spawn by the time this fires).
     *  VoiceView uses it to look up and apply a saved placement. Returns an
     *  unsubscribe fn. */
    addRoomLoadedCallback(cb) {
        this._roomLoadedCallbacks.add(cb);
        return () => this._roomLoadedCallbacks.delete(cb);
    }

    /** Clear the current GLB room AND cancel any in-flight load. Bumping the
     *  generation is what makes "switch background/agent away from a scene"
     *  actually stick: a loadRoom() still downloading sees the new generation
     *  after its await and discards its result instead of re-adding the room.
     *  No-op (beyond the bump) when nothing is loaded. Independent of the avatar
     *  lifecycle — a scene only clears when a caller explicitly switches away. */
    clearRoom() {
        this._roomLoadGeneration++;  // supersede any in-flight loadRoom()
        this._loadedRoomUrl = null;
        this._disposeRoom();
    }

    /** Tear down the live room object only — no generation bump. Used both by
     *  clearRoom and by loadRoom's internal swap (which must NOT cancel its own
     *  generation). */
    _disposeRoom() {
        if (!this._room) return;
        const { VRMUtils } = this.libs || {};
        try {
            this.scene.remove(this._room);
            // deepDispose walks geometries/materials/textures — works on any
            // Object3D, not just VRM scenes, so we reuse it for the room.
            VRMUtils?.deepDispose?.(this._room);
        } catch (e) { /* non-fatal */ }
        this._room = null;
        this._roomNav = null;
        this._roomMixer = null;
    }

    configureFromAvatar(avatarPayload) {
        // Stash so _reparent can re-apply the background when the canvas
        // swaps hosts (mini ↔ full) without us needing to plumb the avatar
        // payload through every callsite. Background selection itself is
        // driven by setBackground() — callers pass the resolved
        // active_background from /voice/session/start (or null to fall back
        // to the avatar's default background).
        const prevAvatarId = this._currentAvatarPayload?.id ?? null;
        const nextAvatarId = avatarPayload?.id ?? null;
        this._currentAvatarPayload = avatarPayload || null;
        if (this._currentBackground === undefined || prevAvatarId !== nextAvatarId) {
            // First configure, or the user picked a different avatar — snap
            // to the new avatar's marked-default background so we don't carry
            // the previous avatar's scene (curated or Imagine) onto the new
            // character. voice_service.start() calls setBackground() right
            // after this with the server-resolved active_background, so
            // session boot still wins.
            this._currentBackground = this._resolveDefaultBackground();
        }
        this._applyBackgroundToActiveHost();
    }

    /** Set the active background and repaint. Accepts a payload shaped like
     *  rexclaw.voice.avatar.background.to_payload() or
     *  rexclaw.voice.imagine.image.to_payload() (both have
     *  {type, preset_style, image_url}). Pass null to clear.
     *
     *  Called from:
     *    - session-boot wiring after /voice/session/start returns
     *      `active_background`.
     *    - the fullscreen background picker.
     *    - the tool dispatcher's change_background post-result hook.
     */
    setBackground(bg) {
        if (this._bgPortal?.intercepts(bg)) return;
        const prev = this._currentBackground;
        this._currentBackground = bg || null;
        // A background with default look picks (lighting preset, effects
        // preset, ambience layer) selects them on the way in (through the
        // shared pref, so every window and the Look dropdowns follow); the
        // user can still change them afterwards. Only on a genuine switch —
        // re-applies of the same background (host reparents, hydration)
        // must not undo a manual pick.
        if (bg && backgroundKey(bg) !== backgroundKey(prev)) {
            const picks = {};
            if (bg.lighting && LIGHTING_PRESETS[bg.lighting]) picks.lighting = bg.lighting;
            if (bg.effects && EFFECTS_PRESET_OPTIONS.some(([id]) => id === bg.effects)) picks.effects = bg.effects;
            if (bg.ambience && AMBIENCE_OPTIONS.some(([id]) => id === bg.ambience)) picks.ambience = bg.ambience;
            if (Object.keys(picks).length) saveRenderPrefs(picks);
            // Its music, in a call (models/background_music.js).
            if (bg.music) window.dispatchEvent(new CustomEvent("rexclaw:background-switched", { detail: bg }));
        }
        this._applyBackgroundToActiveHost();
    }

    // ── Background portal ─────────────────────────────────────────────
    // change_background's arrival (PortalStage, services/background_portal.js).

    prepareBackgroundPortal(bg, peerId = null) {
        return (this._bgPortal ||= new PortalStage(this)).prepare(bg, peerId);
    }

    backgroundPortalReady() {
        return !!this._bgPortal?.ready;
    }

    chargeBackgroundPortal() {
        return this._bgPortal?.charge() || null;
    }

    openBackgroundPortal() {
        this._bgPortal?.open();
    }

    /** Backwards-compat helper: pick the avatar payload's default background
     *  when setBackground hasn't been called yet. */
    _resolveDefaultBackground() {
        const payload = this._currentAvatarPayload;
        if (!payload || !Array.isArray(payload.backgrounds) || !payload.backgrounds.length) {
            return null;
        }
        const defaultId = payload.default_background_id;
        if (defaultId) {
            const found = payload.backgrounds.find((b) => b && b.id === defaultId);
            if (found) return found;
        }
        return payload.backgrounds[0] || null;
    }

    /** Apply the active background to the active host. Two distinct mechanisms,
     *  picked by background type:
     *    - 'image'/'imagine'/'static' → a CSS backdrop painted on the canvas
     *      host element (presets scale to any size; image URLs are full-only).
     *    - 'scene' → a GLB loaded *into* the three.js scene via loadRoom. The
     *      CSS backdrop is left transparent so the SCSS default shows through
     *      any gaps; like image backgrounds it's full-only (a 3D room at 200px
     *      isn't worth the draw cost), so the mini host tears the room down.
     *
     *  Runs on every host reparent/resize, so it must converge to the right
     *  state from any prior one: a non-scene background (or null) always
     *  clearRoom()s, and loadRoom is idempotent on url. */
    _applyBackgroundToActiveHost() {
        const host = this.activeCanvas;
        if (!host) return;
        // Desktop mascot overlay: the window itself is transparent, so by
        // default the host never paints a backdrop of any kind (the --mascot
        // modifier also suppresses the SCSS default gradient), and 3D rooms /
        // video backdrops tear down like on a mini host. With the backdrop
        // switched on (is-backdrop, which the SCSS turns into the default
        // gradient) it paints exactly like the full-screen host.
        const mascot = host.classList?.contains("o_voice_avatar_canvas--mascot");
        if (mascot) host.classList.toggle("is-backdrop", this._mascotBackdrop);
        if (mascot && !this._mascotBackdrop) {
            host.style.background = "";
            host.style.backgroundImage = "";
            this._removeBackgroundVideo();
            this.clearRoom();
            return;
        }
        const isFull = this._hostPaintsBackdrop(host);
        // Clear inline styles first so the SCSS default can take over for
        // anything we don't override below (e.g. mini hosts in image mode).
        host.style.background = "";
        host.style.backgroundImage = "";
        host.style.backgroundSize = "";
        host.style.backgroundPosition = "";
        host.style.backgroundRepeat = "";
        const bg = this._currentBackground;

        // Scene (3D GLB) backgrounds are mutually exclusive with a loaded room;
        // any non-scene state (including null) tears the room down so switching
        // away from a scene reverts cleanly.
        if (bg && bg.type === "scene") {
            this._removeBackgroundVideo();
            if (isFull && bg.scene_url) {
                // rotation_y arrives in degrees (the record's human-facing
                // unit); three wants radians. Offsets/scale pass through.
                this.loadRoom(bg.scene_url, {
                    position: bg.scene_offset || [0, 0, 0],
                    rotation: [0, (bg.scene_rotation_y || 0) * Math.PI / 180, 0],
                    scale: bg.scene_scale ?? 1,
                    avatarDefault: {
                        x: bg.default_pos_x || 0,
                        z: bg.default_pos_z || 0,
                        yaw: (bg.default_yaw || 0) * Math.PI / 180,
                    },
                }).catch((e) => console.error("[voice] scene background load failed", e));
            } else {
                // Mini host (or missing url) — no 3D room here.
                this.clearRoom();
            }
            return;  // scene leaves the CSS backdrop transparent
        }
        this.clearRoom();
        this._sceneDefaultPlacement = null;  // no scene, no authored spawn to fall back on
        // Leaving a 3D scene: the avatar may have walked off-origin. A flat
        // backdrop has no notion of "place", so bring her home and re-frame.
        // Cheap no-op in the common case (already at the origin, not moving).
        // Two states where off-origin is INTENTIONAL, not walk drift:
        //   - an active combo owns everyone's placement — leave it alone;
        //   - a group call's row layout offsets the base by design — snapping
        //     it home would stack it onto a peer, so re-assert the row
        //     instead (idempotent when nobody walked).
        if (this._comboPartner || this._comboLivePeer) {
            // mid-combo placements are the combo's business
        } else if (this.vrm && (this._moving || this.vrm.scene.position.lengthSq() > 1e-6)) {
            this._settleAvatarForBackgroundChange();
        }

        // 'imagine_video' (change_background with animated=true) and 'video'
        // (uploaded in the avatar pack) — a muted looping <video> layered
        // between the host's CSS backdrop and the WebGL canvas. Full-only
        // like image backgrounds; the mini host keeps its default.
        if (bg && (bg.type === "imagine_video" || bg.type === "video") && bg.video_url) {
            if (isFull) {
                this._ensureBackgroundVideo(host, bg.video_url);
            } else {
                this._removeBackgroundVideo();
            }
            return;
        }
        this._removeBackgroundVideo();

        if (!bg) return;
        // 'image' (uploaded by admin) and 'imagine' (generated by Grok Imagine)
        // both paint as URL backgrounds — the only practical difference is
        // origin, and the renderer doesn't need to care.
        if ((bg.type === "image" || bg.type === "imagine") && bg.image_url) {
            if (!isFull) return;  // mini keeps the SCSS gradient default
            host.style.backgroundImage = `url(${JSON.stringify(bg.image_url)})`;
            host.style.backgroundSize = "cover";
            host.style.backgroundPosition = "center";
            host.style.backgroundRepeat = "no-repeat";
        } else if (bg.type === "static" && bg.preset_style && BACKGROUND_PRESETS[bg.preset_style]) {
            host.style.background = BACKGROUND_PRESETS[bg.preset_style];
        }
    }

    /** Whether `host` paints the full backdrop treatment (image / scene /
     *  video backgrounds, the effects overlay, the Portrait blur): the
     *  full-screen host always, the desktop mascot only with its backdrop
     *  on. Mini hosts never do. */
    _hostPaintsBackdrop(host) {
        const cl = host?.classList;
        if (!cl) return false;
        return cl.contains("o_voice_avatar_canvas--full")
            || (this._mascotBackdrop && cl.contains("o_voice_avatar_canvas--mascot"));
    }

    /** Desktop mascot: paint the active background behind the character
     *  (true) or leave the window see-through (false, the default). On, the
     *  mascot host behaves like the full-screen one for backgrounds and the
     *  effects overlay. Safe before the lazy init — the flag is read on
     *  every host (re)apply. */
    setMascotBackdrop(on) {
        on = !!on;
        if (this._mascotBackdrop === on) return;
        this._mascotBackdrop = on;
        if (!this.activeCanvas || !this.renderer) return;
        this._applyBackgroundToActiveHost();
        this._applyLookToActiveHost();
    }

    /** Mount (or move) the looping backdrop <video> into `host`, behind the
     *  WebGL canvas. Idempotent on (url, host) — the background applier
     *  re-runs on every reparent/resize and must not restart the loop.
     *  Muted on purpose: an animated backdrop's soundtrack would fight the
     *  voice pipeline.
     *
     *  Layering: the video sits at z-index -1 and the host has
     *  `isolation: isolate` (avatar_canvas.scss), which makes the host a
     *  stacking context — the video paints above the host's own CSS
     *  background but below EVERYTHING else (canvas, overlay controls),
     *  with no z-index surgery on other elements. Do not "fix" stacking by
     *  raising the canvas instead: that buries the fullscreen overlay UI. */
    _ensureBackgroundVideo(host, url) {
        if (this._bgVideoEl && this._bgVideoUrl === url) {
            if (this._bgVideoEl.parentElement !== host) {
                host.insertBefore(this._bgVideoEl, host.firstChild);
            }
            return;
        }
        this._removeBackgroundVideo();
        // The portal's already-playing element, so the loop doesn't restart
        // at the hand-over.
        const prepared = this._bgPortal?.video;
        const el = prepared?.dataset.url === url ? prepared : this._makeBackgroundVideo(url);
        host.insertBefore(el, host.firstChild);
        el.play().catch((e) => console.warn("[voice] background video autoplay blocked", e));
        this._bgVideoEl = el;
        this._bgVideoUrl = url;
    }

    _makeBackgroundVideo(url) {
        const el = document.createElement("video");
        el.dataset.url = url;
        el.muted = true;
        el.loop = true;
        el.autoplay = true;
        el.playsInline = true;
        el.preload = "auto";
        el.src = url;
        el.style.position = "absolute";
        el.style.inset = "0";
        el.style.width = "100%";
        el.style.height = "100%";
        el.style.objectFit = "cover";
        el.style.zIndex = "-1";
        el.style.pointerEvents = "none";
        el.setAttribute("aria-hidden", "true");
        return el;
    }

    /** Snapshot the live scene (avatar, outfit, pose, peers) as a PNG data
     *  URL, downscaled to `maxSize` on the long edge. Renders one frame
     *  synchronously first: the WebGL context has preserveDrawingBuffer off
     *  (the default), so the drawing buffer is only readable immediately
     *  after an explicit render. Powers the take_selfie tool.
     *
     *  `includeBackground` composites the current 2D backdrop (animated
     *  video frame or image background) under the WebGL frame; without it
     *  the background stays transparent. Note a GLB room ('scene'
     *  backgrounds) lives IN the WebGL scene, so it appears either way.
     *
     *  The Look → Art style paints the shot as it paints the screen (with
     *  the backdrop only when it is asked for); `art: false` takes the
     *  plain render instead — for likeness references and portraits, which
     *  leave you on screen (onscreen_avatar.js) out as well. */
    async captureSnapshot({ art = true, ...options } = {}) {
        if (!this.renderer || !this.scene || !this.camera) return null;
        const show = art ? null : this.hideOnscreenAvatar();
        try {
            return await this._takeSnapshot({ art, ...options });
        } finally {
            show?.();
        }
    }

    async _takeSnapshot({ maxSize = 1024, includeBackground = false, art }) {
        const draw = () => this._draw({ art, backdrop: includeBackground });
        draw();
        const src = this.renderer.domElement;
        if (!src.width || !src.height) return null;
        const scale = Math.min(1, maxSize / Math.max(src.width, src.height));
        const w = Math.max(1, Math.round(src.width * scale));
        const h = Math.max(1, Math.round(src.height * scale));
        const out = document.createElement("canvas");
        out.width = w;
        out.height = h;
        const ctx = out.getContext("2d");
        if (includeBackground) {
            await this._drawBackdropOnto(ctx, w, h);
            // The awaited image load may have let the render loop overwrite
            // the drawing buffer — render again right before reading it.
            draw();
        }
        ctx.drawImage(src, 0, 0, w, h);
        this._draw();   // back to the on-screen look before the canvas is presented
        return out.toDataURL("image/png");
    }

    // ------------------------------------------------------------------
    // Photo camera — the Manga Diary photoshoot (lib/manga_shoot.js)
    // ------------------------------------------------------------------

    /** Take the camera for a photoshoot. Rides the stage-camera hold: while
     *  _stageCam exists every camera system (follow, auto, gesture zoom,
     *  orbit) stands down, and with no `shot` the stage camera itself stays
     *  where framePhoto() put it. False when there is nothing to shoot. */
    beginPhotoShoot() {
        if (!this.vrm || !this.camera || !this.libs || this._xrActive || this._perf) return false;
        if (!this._stageCam) this._stageCam = { restore: this._cameraOrbit(), orbitWasOn: !!this._orbitControls };
        this._stageCam.shot = null;
        this._disableOrbit();
        // The shoot poses the body itself: a toy routine lets go of it
        // (toyHalt, set by models/toys/scene_stage.js), and none starts
        // till it's over (toyPaused).
        this._photoShoot = true;
        this.toyHalt?.();
        return true;
    }

    endPhotoShoot() {
        this._photoShoot = false;
        if (this._stageCam && !this._stageCam.shot) this._endStageCamera();
    }

    /** Frame one still. `shot` closeup | bust | waist | full | wide builds on
     *  the auto-follow shots (bust = the face view's framing); `angle` front
     *  | left | right | low | high | dutch. Angle sizes are design values. */
    framePhoto(shot, angle) {
        if (!this._stageCam || this._stageCam.shot || !this.vrm) return;
        const blend = { waist: AUTO_WAIST_BLEND, full: 1, wide: 1 }[shot] ?? 0;
        const side = angle === "left" ? -1 : 1;
        const o = this._autoShotOrbit({ id: "photo", yaw: 0, blend }, side);
        // A two-shot faces the pair, not the companion's inward turn (the
        // group layout angles each character toward the middle).
        if (this._peers.size) o.az -= this._actorFacing(this);
        if (shot === "closeup") {
            const head = this.getHeadWorldPosition();
            if (head) o.target.set(head.x, head.y + PHOTO_FACE_RISE, head.z);
            o.dist *= PHOTO_CLOSEUP_DIST;
        } else if (shot === "wide") {
            o.dist *= PHOTO_WIDE_DIST;
        }
        if (angle === "left" || angle === "right") o.az += side * PHOTO_THREE_QUARTER;
        if (angle === "low") o.rise -= o.dist * PHOTO_LOW_RISE;
        if (angle === "high") o.rise += o.dist * PHOTO_HIGH_RISE;
        // A low angle on a wide shot would put the lens under the floor.
        o.rise = Math.max(o.rise, PHOTO_MIN_CAMERA_Y - o.target.y);
        this._applyOrbit(o);
        if (angle === "dutch") this.camera.rotateZ(PHOTO_DUTCH * side);
        this.camera.updateMatrixWorld();
    }

    /** Where the face sits in the current frame: centre as fractions of the
     *  canvas width/height and a face radius as a fraction of its height.
     *  The base avatar's, or with `peerId` that peer's. Null when the face
     *  is behind the camera. */
    photoFacePoint(peerId = null) {
        const actor = peerId ? this._peers.get(peerId) : this;
        const bone = actor?.vrm?.humanoid?.getNormalizedBoneNode?.("head");
        const head = bone && this.libs ? bone.getWorldPosition(new this.libs.THREE.Vector3()) : null;
        if (!head || !this.camera || !this.renderer) return null;
        const { THREE } = this.libs;
        this.camera.updateMatrixWorld();
        const c = new THREE.Vector3(head.x, head.y + PHOTO_FACE_RISE, head.z);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
        const top = c.clone().addScaledVector(up, PHOTO_FACE_RADIUS);
        c.project(this.camera);
        top.project(this.camera);
        if (c.z > 1) return null;
        const { width: w, height: h } = this.renderer.domElement;
        const cx = (c.x + 1) / 2 * w;
        const cy = (1 - c.y) / 2 * h;
        const ty = (1 - top.y) / 2 * h;
        const tx = (top.x + 1) / 2 * w;
        return { x: cx / w, y: cy / h, r: Math.hypot(tx - cx, ty - cy) / h };
    }

    /** One photoshoot frame as separate layers: `figure`, the WebGL frame
     *  (transparent around the avatar unless a GLB room is the background —
     *  then `room` is true and the room is in it), and `backdrop`, the 2D
     *  image/video background or null when there is none worth drawing
     *  (the static studio presets — the page draws its own). `peerFaces`
     *  maps each of `peerIds` to where that peer's face landed. */
    async capturePhoto({ maxSize = 1400, peerIds = [] } = {}) {
        if (!this.renderer || !this.scene || !this.camera) return null;
        const src = this.renderer.domElement;
        if (!src.width || !src.height) return null;
        const scale = Math.min(1, maxSize / Math.max(src.width, src.height));
        const w = Math.max(1, Math.round(src.width * scale));
        const h = Math.max(1, Math.round(src.height * scale));
        const bg = this._currentBackground;
        let backdrop = null;
        if ((bg?.type === "image" || bg?.type === "imagine") && bg.image_url || this._bgVideoEl) {
            backdrop = document.createElement("canvas");
            backdrop.width = w;
            backdrop.height = h;
            await this._drawBackdropOnto(backdrop.getContext("2d"), w, h);
        }
        const figure = document.createElement("canvas");
        figure.width = w;
        figure.height = h;
        // Render right before the read — the drawing buffer isn't preserved
        // (see captureSnapshot). Plain, without the art style: the page
        // inks the photo itself and composites the backdrop separately.
        this._draw({ art: false });
        figure.getContext("2d").drawImage(src, 0, 0, w, h);
        this._draw();
        return { figure, backdrop, face: this.photoFacePoint(), room: bg?.type === "scene",
                 peerFaces: Object.fromEntries(peerIds.map((id) => [id, this.photoFacePoint(id)])) };
    }

    /** Hit-test the rendered avatar at host-relative CSS coordinates.
     *  Renders one frame and reads back a small alpha block around the point
     *  (the drawing buffer isn't preserved, so sampling must immediately
     *  follow an explicit render — same constraint as captureSnapshot).
     *
     *  Returns { exact, fuzzy }:
     *    exact — an opaque pixel sits within ~1px of the point;
     *    fuzzy — any opaque pixel within radiusCss (damps flicker when the
     *            cursor skims the model's edge).
     *  Cheap enough for the mascot's ~15 Hz ghost-mode poll: one readPixels
     *  of a ~50px square. */
    sampleAlphaRegion(clientX, clientY, radiusCss = 24, threshold = 10) {
        const host = this.activeCanvas;
        const none = { exact: false, fuzzy: false };
        if (!this.renderer || !this.scene || !this.camera || !host) return none;
        const canvas = this.renderer.domElement;
        const gl = this.renderer.getContext();
        if (!gl || !canvas.width || !canvas.height) return none;
        const sx = canvas.width / (host.clientWidth || 1);
        const cx = Math.round(clientX * sx);
        const cy = Math.round(clientY * (canvas.height / (host.clientHeight || 1)));
        const r = Math.max(2, Math.round(radiusCss * sx));
        const x0 = Math.max(0, cx - r);
        const y0 = Math.max(0, cy - r);
        const x1 = Math.min(canvas.width - 1, cx + r);
        const y1 = Math.min(canvas.height - 1, cy + r);
        const w = x1 - x0 + 1;
        const h = y1 - y0 + 1;
        if (w <= 0 || h <= 0) return none;
        this._draw();
        const buf = new Uint8Array(w * h * 4);
        // readPixels is bottom-left origin; client coords are top-left.
        gl.readPixels(x0, canvas.height - y0 - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        let exact = false;
        let fuzzy = false;
        const r2 = r * r;
        for (let py = 0; py < h && !exact; py++) {
            for (let px = 0; px < w; px++) {
                if (buf[(py * w + px) * 4 + 3] < threshold) continue;
                const dx = x0 + px - cx;
                const dy = y0 + (h - 1 - py) - cy;   // un-flip the row
                if (dx * dx + dy * dy <= r2) fuzzy = true;
                if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) { exact = true; break; }
            }
        }
        if (exact) fuzzy = true;
        return { exact, fuzzy };
    }

    /** Paint the current 2D backdrop onto a snapshot canvas: the animated
     *  <video> frame if one is mounted, else the image/imagine background,
     *  else an approximation of the SCSS default studio gradient (static
     *  presets are CSS gradients we don't replicate individually). */
    async _drawBackdropOnto(ctx, w, h) {
        const video = this._bgVideoEl;
        if (video && video.readyState >= 2 && video.videoWidth) {
            this._drawCover(ctx, video, video.videoWidth, video.videoHeight, w, h);
            return;
        }
        const bg = this._currentBackground;
        if (bg && (bg.type === "image" || bg.type === "imagine") && bg.image_url) {
            const img = new Image();
            img.src = bg.image_url;
            await new Promise((resolve) => {
                img.onload = resolve;
                img.onerror = resolve;
                setTimeout(resolve, 3000);
            });
            if (img.complete && img.naturalWidth) {
                this._drawCover(ctx, img, img.naturalWidth, img.naturalHeight, w, h);
                return;
            }
        }
        const grad = ctx.createRadialGradient(
            w * 0.5, h * 0.35, 0,
            w * 0.5, h * 0.35, Math.max(w, h) * 0.9,
        );
        grad.addColorStop(0, "#3b424f");
        grad.addColorStop(0.55, "#1c2230");
        grad.addColorStop(1, "#0a0d14");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
    }

    /** drawImage with CSS background-size:cover semantics. */
    _drawCover(ctx, source, sw, sh, w, h) {
        if (!sw || !sh) return;
        const s = Math.max(w / sw, h / sh);
        const dw = sw * s;
        const dh = sh * s;
        ctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }

    /** Tear down the backdrop video and release its decoder. No-op when
     *  nothing is mounted. */
    _removeBackgroundVideo() {
        const el = this._bgVideoEl;
        if (!el) return;
        try {
            el.pause();
            el.removeAttribute("src");
            el.load();
            el.remove();
        } catch (e) { /* non-fatal */ }
        this._bgVideoEl = null;
        this._bgVideoUrl = null;
    }

    mount(canvas) {
        if (!this._hostStack) this._hostStack = [];
        // Track host order so unmounts can fall back to the next-most-recent.
        const idx = this._hostStack.indexOf(canvas);
        if (idx !== -1) this._hostStack.splice(idx, 1);
        this._hostStack.push(canvas);
        this.activeCanvas = canvas;
        this._reparent(canvas);
        this._resize(canvas);
        // Don't start a second driver while XR owns the loop via setAnimationLoop.
        if (!this.rafHandle && !this._xrActive) {
            this._loop();
        }
    }

    unmount(canvas) {
        if (!this._hostStack) this._hostStack = [];
        const idx = this._hostStack.indexOf(canvas);
        if (idx !== -1) this._hostStack.splice(idx, 1);
        if (this.activeCanvas === canvas) {
            // Pop back to the next-most-recent mounted host so the canvas
            // doesn't end up orphaned (full view stays alive when side panel
            // closes; side panel stays alive when navigating to a new action).
            const fallback = this._hostStack[this._hostStack.length - 1] || null;
            this.activeCanvas = fallback;
            if (fallback) {
                this._reparent(fallback);
                this._resize(fallback);
                // The pending rAF may belong to a dying window (PiP close) —
                // reschedule on the new host's window so the loop can't strand.
                this._cancelRaf();
                if (!this._xrActive) this._loop();
            } else {
                this._cancelRaf();
            }
        }
    }

    _reparent(canvas) {
        // The renderer owns its own canvas; we transplant ours into the host element.
        if (!this.renderer) return;
        const ourCanvas = this.renderer.domElement;
        if (ourCanvas.parentElement !== canvas) {
            canvas.appendChild(ourCanvas);
        }
        // The active host just changed (or we just attached for the first
        // time after lazy renderer init) — re-paint the avatar background
        // onto whichever host is now active. _applyBackgroundToActiveHost
        // handles the mini-vs-full distinction internally.
        this._applyBackgroundToActiveHost();
        this._applyLookToActiveHost();
        // OrbitControls is bound to the canvas DOM element for pointer input.
        // When the canvas reparents (e.g. side panel mini ↔ full view), the old
        // bindings become useless — dispose and rebind to the new host. Also
        // the cold-start attach: a setFullBodyMode() that ran before the lazy
        // renderer init (mascot restoring a persisted full-body pref) recorded
        // the flag but couldn't attach controls yet — without this, drag/zoom
        // stayed dead until the user toggled face view and back.
        if (this._fullBody && !this._xrActive) {
            this._disableOrbit();
            this._enableOrbit();
        }
    }

    _resize(host) {
        if (!this.renderer || !host) return;
        // Pixel ratio of the window the host lives in, re-read every frame
        // (a compare — no work unless it changed): moving the mascot to a
        // monitor with different scaling, a browser zoom, or a PiP window on
        // another screen all change it, and a stale ratio renders soft (or
        // wastes pixels). setPixelRatio resizes the drawing buffer itself.
        const dpr = (host.ownerDocument?.defaultView || window).devicePixelRatio || 1;
        if (this.renderer.getPixelRatio() !== dpr) this.renderer.setPixelRatio(dpr);
        const w = host.clientWidth || 200;
        const h = host.clientHeight || 200;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / Math.max(h, 1);
        this.camera.updateProjectionMatrix();
    }

    setVowels(vowels) {
        this._currentVowels = vowels;
    }

    /** 0..1 indicating how strongly the avatar is currently "speaking". The
     *  render loop smooths this into actual gesture amplitude — fast attack
     *  (look alive immediately) + slow release (no whiplash on interrupt). */
    setSpeakingIntensity(value) {
        this._rawSpeakingIntensity = Math.max(0, Math.min(1, value || 0));
        // When they were last audibly talking (the toys hold off idle play
        // round it); past the same 0.1 that counts as speaking above.
        if (this._rawSpeakingIntensity > 0.1) this.lastSpeechAt = Date.now();
    }

    /** Reset all transient expression state to a clean neutral baseline.
     *  Called when the user switches *agent* (different character, fresh
     *  personality) — not on outfit swap, because outfit changes don't
     *  imply the conversation's emotional state should drop. Without this,
     *  `_currentEmotion` (set by the LLM via setEmotion) lingered across
     *  agent swaps and `_applyEmotion` kept blending the previous agent's
     *  last face onto the new model. Also clears speaking intensity and
     *  vowel weights so we don't carry mid-syllable lipsync into a fresh
     *  character. _loggedExpressionInventory is reset so the new VRM logs
     *  its own expression catalog on the first explicit emotion call. */
    resetExpression() {
        this._currentEmotion = "neutral";
        this._ambience?.clearBurst();
        if (this._emotionDecayTimer) {
            clearTimeout(this._emotionDecayTimer);
            this._emotionDecayTimer = null;
        }
        // progress=1 with a null start snaps the next _applyEmotion tick
        // straight to the neutral (all-zero) targets — a clean face for the
        // incoming character rather than inheriting the previous emotion.
        this._emotionTransitionProgress = 1;
        this._emotionTransitionStart = null;
        this._lastExplicitEmotionAt = null;
        this._currentVowels = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
        this._rawSpeakingIntensity = 0;
        this._speakingIntensity = 0;
        this._loggedExpressionInventory = false;
        this._face.clear({ snap: true });
    }

    /** Toggle between face-shot (default) and full-body mode. Full-body mode
     *  zooms out, raises FOV, and attaches OrbitControls so the user can drag
     *  to rotate, scroll to zoom, and pan with right-click/two-finger drag. */
    // ── Roam (the mascot wandering the desktop) ─────────────────────────
    // The page moves the host element around the screen and decides what
    // the character does (models/roam_director.js); the renderer keeps one
    // fixed full-body shot of them inside it (ROAM_*), walks them in place
    // and turns them, and reports where bones land in the host so the page
    // can pin a pose to something on the screen.

    /** Enter or leave roam framing. Leaving hands the camera back to the
     *  view's own face / full-body preset. */
    setRoam(on) {
        if (on) {
            if (this._roam) return;
            this.stopMoving();
            this._disableOrbit();
            this._staging = null;
            this._followCam = false;
            this._autoCam = null;
            this._gestureZoom = null;
            this._roam = { walking: false, rate: 1, upperUrl: null, yaw: this._moveYaw || 0, shot: "full" };
            this._applyRoamCamera();
            return;
        }
        if (!this._roam) return;
        this._roam = null;
        if (this._moving) this._stopWalkAnim(this);
        this._returnFacingY = 0;   // eased back round to the camera
        if (this._xrActive) return;
        this._applyCameraPreset();
        if (this._fullBody) this._enableOrbit();
    }

    get isRoaming() { return !!this._roam; }

    /** Walk in place (the page slides the host) at `rate` × the walk
     *  clip's own pace, or stop. `upperUrl`: a VRMA whose arms replace the
     *  walk's (carrying something), the legs and body still walking. */
    roamWalk(on, { rate = 1, upperUrl = null } = {}) {
        const r = this._roam;
        if (!r) return;
        r.walking = !!on;
        r.rate = rate;
        if (!on) {
            if (this._moving) this._stopWalkAnim(this);
            this._returnFacingY = null;
            return;
        }
        if (upperUrl !== r.upperUrl && this._moving) this._stopWalkAnim(this);
        r.upperUrl = upperUrl;
        if (!this._moving) this._startRoamWalk();
        else this._walkAction?.setEffectiveTimeScale(rate);
    }

    /** Turn to `yaw` (0 = facing the viewer, + turns towards screen right)
     *  at the walk's turning speed. */
    roamFace(yaw) {
        if (this._roam) this._roam.yaw = yaw;
    }

    /** A camera of the page's own in place of the roam shot: called every
     *  frame with the camera and what the eyes look at, to place both. */
    roamCamera(shoot) {
        if (this._roam) this._roam.shoot = shoot;
    }

    async _startRoamWalk() {
        const r = this._roam;
        if (!r || r.starting) return;
        r.starting = true;
        try {
            // _startWalkAnim plays the actor's _walkAction: the plain loop,
            // or the walk-with-these-arms one for this walk.
            const carry = this._roamCarry;
            if (!r.upperUrl) {
                if (carry && this._walkAction === carry.action) this._walkAction = carry.plain;
            } else {
                const action = await this._roamCarryAction(r.upperUrl);
                if (this._roam !== r || !r.walking) return;
                if (action) this._walkAction = action;
            }
            await this._startWalkAnim(this);
            this._walkAction?.setEffectiveTimeScale(r.rate);
        } finally {
            r.starting = false;
        }
    }

    /** The walk loop with another clip's arms, cached per mixer + clip. */
    async _roamCarryAction(url) {
        const prev = this._roamCarry;
        if (prev && this._walkAction === prev.action) this._walkAction = prev.plain;
        const plain = await this._ensureWalkAction(this);
        if (!plain || !this.vrm || !this.mixer) return null;
        const c = this._roamCarry;
        if (c && c.mixer === this.mixer && c.url === url && c.plain === plain) return c.action;
        const vrm = this.vrm;
        let upper;
        try {
            const { GLTFLoader, VRMAnimationLoaderPlugin, createVRMAnimationClip } = this.libs;
            const loader = new GLTFLoader();
            loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
            const gltf = await loader.loadAsync(url);
            const vrma = gltf.userData.vrmAnimations?.[0];
            if (!vrma || this.vrm !== vrm) return null;
            upper = createVRMAnimationClip(vrma, vrm);
        } catch (e) {
            console.error("[roam] carry clip load failed", url, e);
            return null;
        }
        const { THREE } = this.libs;
        const arms = new Set(ROAM_ARM_BONES
            .map((b) => vrm.humanoid?.getNormalizedBoneNode?.(b)?.name).filter(Boolean));
        const ownsArm = (t) => arms.has(t.name.slice(0, t.name.lastIndexOf(".")));
        const walk = plain.getClip();
        const tracks = [...walk.tracks.filter((t) => !ownsArm(t)), ...upper.tracks.filter(ownsArm)];
        const action = this.mixer.clipAction(new THREE.AnimationClip(`roam-carry|${url}`, walk.duration, tracks));
        action.setLoop(THREE.LoopRepeat, Infinity);
        this._roamCarry = { mixer: this.mixer, url, action, plain };
        return action;
    }

    /** Per frame while roaming (from _updateMovement): keep the walk going
     *  across a model swap, ease the turn. */
    _updateRoam(delta) {
        const r = this._roam;
        if (!this.vrm) return;
        if (r.walking && !this._moving && !r.starting) this._startRoamWalk();
        if (!r.walking && this._moving) this._stopWalkAnim(this);
        this._returnFacingY = null;
        let diff = r.yaw - (this._moveYaw || 0);
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        const step = MOVE_TURN_SPEED * delta;
        this._setMoveYaw(this, Math.abs(diff) <= step ? r.yaw : this._moveYaw + Math.sign(diff) * step);
    }

    /** The roam shot: ROAM_FOV, the standing body ROAM_BODY_FRAC of the
     *  host's height, feet ROAM_FOOT_FRAC above its bottom, centred on
     *  where the avatar stands. The "face" shot (a jump scare) fills the
     *  host with the head instead. */
    _roamFrame() {
        const headY = this._headWorldY ?? FACE_FALLBACK_HEAD_Y;
        const top = this._meshTopY ?? (headY + 0.2);
        const bottom = this._meshBottomY ?? 0;
        const p = this.vrm?.scene.position || { x: 0, z: 0 };
        if (this._roam?.shot === "face") {
            // Chin to crown, a little cropped: right up against the glass.
            const span = Math.max(0.15, top - (headY - 0.08)) * 0.85;
            const distance = span / (2 * Math.tan((ROAM_FOV * Math.PI) / 360));
            return { span, distance, x: p.x, z: p.z, centreY: headY + 0.07, body: top - bottom };
        }
        // world height the host shows
        const span = Math.max(0.3, top - bottom) / (this._roam?.bodyFrac || ROAM_BODY_FRAC);
        const distance = span / (2 * Math.tan((ROAM_FOV * Math.PI) / 360));
        const centreY = bottom - ROAM_FOOT_FRAC * span + span / 2;
        return { span, distance, x: p.x, z: p.z, centreY, body: top - bottom };
    }

    /** "full" (the roam shot) or "face" (the head filling the host). */
    setRoamShot(shot) {
        if (this._roam) this._roam.shot = shot === "face" ? "face" : "full";
    }

    /** The standing body's share of the host's height (ROAM_BODY_FRAC by
     *  default; less leaves room overhead, for balloons). */
    setRoamBodyFrac(frac) {
        if (this._roam) this._roam.bodyFrac = frac || ROAM_BODY_FRAC;
    }

    /** A prop from the roam set (assets/vrma/roam/props.json) on the
     *  avatar: hidden until show(); pointPx(name) is where its named point
     *  (a muzzle, a nozzle) is drawn, in host px. */
    async roamProp(id) {
        this._roamPropSpecs ||= fetch("/assets/vrma/roam/props.json").then((r) => r.json()).catch(() => ({}));
        const spec = (await this._roamPropSpecs)[id];
        if (!spec || !this.vrm || !this.libs) return null;
        const h = await this._ensureToolProps().attach(this.vrm, `/assets/vrma/roam/${spec.file}`, spec);
        if (!h) return null;
        if (spec.fit?.kind === "crown") this._fitCrown(h, spec.fit);
        h.pointPx = (name) => {
            const node = h.obj.getObjectByName(`${id}_${name}`);
            const host = this.activeCanvas;
            if (!node || !host || !this.camera) return null;
            const v = node.getWorldPosition(new this.libs.THREE.Vector3()).project(this.camera);
            return { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight };
        };
        return h;
    }

    /** Sit a hat (props.json `fit: {kind: "crown"}`, made for the authoring
     *  avatar's head) on this avatar's own hair. The head's vertices as
     *  posed now, in the head bone's frame, give the top of the hair and,
     *  ROAM_CROWN_BAND of the way up to it, the hair's girth; the brim goes
     *  round that girth (its 90th percentile, so a ponytail sticking out
     *  doesn't count), the crown up past the top. */
    _fitCrown(h, fit) {
        const { THREE } = this.libs;
        const head = h.obj.parent;
        if (!head || !this.vrm?.scene) return;
        this.vrm.scene.updateMatrixWorld(true);
        const inv = head.matrixWorld.clone().invert();
        const v = new THREE.Vector3();
        const pts = [];
        this.vrm.scene.traverse((o) => {
            if (!o.isMesh || !o.geometry?.attributes?.position) return;
            for (let p = o; p; p = p.parent) if (p === h.obj) return;
            const n = o.geometry.attributes.position.count;
            const step = Math.max(1, Math.floor(n / 15000));
            for (let i = 0; i < n; i += step) {
                o.getVertexPosition(i, v);
                v.applyMatrix4(o.matrixWorld).applyMatrix4(inv);
                if (v.y > 0 && Math.abs(v.x) < 0.3 && Math.abs(v.z) < 0.3) pts.push(v.clone());
            }
        });
        if (pts.length < 50) return;
        let top = 0;
        for (const p of pts) top = Math.max(top, p.y);
        const band = top * ROAM_CROWN_BAND;
        let ring = pts.filter((p) => Math.abs(p.y - band) < 0.012);
        if (ring.length < 12) ring = pts.filter((p) => Math.abs(p.y - band) < 0.03);
        if (ring.length < 6) return;
        const cx = ring.reduce((s, p) => s + p.x, 0) / ring.length, cz = ring.reduce((s, p) => s + p.z, 0) / ring.length;
        const radii = ring.map((p) => Math.hypot(p.x - cx, p.z - cz)).sort((a, b) => a - b);
        const r = radii[Math.floor(radii.length * 0.9)];
        const k = THREE.MathUtils.clamp((r * 1.04) / fit.radius, 0.6, 2.2);
        const ky = THREE.MathUtils.clamp(((top - band) * 1.12) / fit.height, 0.6, 2.6);
        h.fit = { x: k, y: ky, z: k };
        // Parts that keep their own shape (cat ears): the crown's stretch
        // taken back off them.
        for (const name of fit.uniform || []) h.obj.getObjectByName(name)?.scale.set(1, k / ky, 1);
        // The brim's centre (the prop's own point, turned as the prop is)
        // onto the ring's.
        const brim = new THREE.Vector3(...fit.brim).applyQuaternion(h.obj.quaternion);
        h.obj.position.set(cx - brim.x * k, band - brim.y * ky, cz - brim.z * k);
    }

    /** The eyes' size (1: as made): their bones scaled, so eyes skinned to
     *  them bulge (a cartoon double take). No eye bones, no change. A model
     *  made in centimetres has its eye bones at 100, not 1. */
    roamEyeScale(k) {
        for (const name of ["leftEye", "rightEye"]) {
            const bone = this.vrm?.humanoid?.getRawBoneNode?.(name);
            if (!bone) continue;
            const made = (bone.userData.rxMadeScale ||= bone.scale.clone());
            bone.scale.copy(made).multiplyScalar(k);
        }
    }

    /** This frame of the avatar as a 2D canvas the host's CSS size (the
     *  WebGL buffer is read right after drawing, in the same task), into
     *  `into` when given (a clone takes one every frame). */
    roamSnapshot(into = null) {
        const host = this.activeCanvas;
        if (!this.renderer || !host) return null;
        this._draw();
        const src = this.renderer.domElement;
        const c = into || document.createElement("canvas");
        if (c.width !== host.clientWidth) c.width = host.clientWidth;
        if (c.height !== host.clientHeight) c.height = host.clientHeight;
        const g = c.getContext("2d");
        g.clearRect(0, 0, c.width, c.height);
        g.drawImage(src, 0, 0, c.width, c.height);
        return c;
    }

    /** The roam shot as the scene sees it (world m): what the camera looks
     *  at (x, centreY, z) from `distance` away, `span` m of height showing
     *  through `fov`, the feet at `bottom`, the standing body `body` tall.
     *  For effects drawn in the avatar's own scene (models/roam_splats.js). */
    roamShot() {
        if (!this._roam) return null;
        return { ...this._roamFrame(), fov: ROAM_FOV, bottom: this._meshBottomY ?? 0, headY: this._headWorldY ?? FACE_FALLBACK_HEAD_Y };
    }

    _applyRoamCamera() {
        if (!this.camera || this._xrActive) return;
        if (this._roam?.shoot) { this._roam.shoot(this.camera, this._lookAtTarget); return; }
        const f = this._roamFrame();
        this.camera.position.set(f.x, f.centreY, f.z + f.distance);
        if (this.camera.fov !== ROAM_FOV) {
            this.camera.fov = ROAM_FOV;
            this.camera.updateProjectionMatrix();
        }
        this.camera.lookAt(f.x, f.centreY, f.z);
        if (this._lookAtTarget) this._lookAtTarget.position.copy(this.camera.position);
    }

    /** Scale and anchor of the roam shot in host CSS px: px per metre, the
     *  standing feet's spot, the standing body's height. */
    roamMetrics() {
        const host = this.activeCanvas;
        if (!this._roam || !host) return null;
        const h = host.clientHeight || 1;
        const f = this._roamFrame();
        return {
            pxPerM: h / f.span,
            footX: (host.clientWidth || 1) / 2,
            footY: h * (1 - ROAM_FOOT_FRAC),
            bodyPx: (f.body * h) / f.span,
        };
    }

    /** Where a humanoid bone is drawn, in host CSS px (null without one). */
    roamBonePx(name) {
        const host = this.activeCanvas;
        const node = this.vrm?.humanoid?.getRawBoneNode?.(name);
        if (!host || !node || !this.camera || !this.libs) return null;
        const v = node.getWorldPosition(this._roamScratch ||= new this.libs.THREE.Vector3());
        v.project(this.camera);
        return { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight };
    }

    setFullBodyMode(enabled) {
        this._fullBody = !!enabled;
        if (!this.camera || !this.libs) return;
        // Ignored while in XR (the HMD owns the camera); the desired flag is
        // still recorded so exitXR can restore orbit framing on return.
        if (this._xrActive) return;
        // Roaming keeps its own shot; leaving it applies the flag.
        if (this._roam) return;
        this._applyCameraPreset();
        if (this._fullBody) {
            this._enableOrbit();
        } else {
            this._disableOrbit();
        }
        // A fresh shot always has them facing it, wherever they were turned
        // (to a toy, a goal) when the view changed.
        this._faceCamera(this);
    }

    /** Returns the active camera framing, auto-fitted to the loaded VRM's
     *  bounding box. Falls back to head-bone Y + reasonable defaults until
     *  loadVRM populates `_meshTopY` / `_meshBottomY`. Single source of
     *  truth for face/full presets — `_applyCameraPreset` and `_enableOrbit`
     *  both read from here.
     *
     *  Strategy: pick a vertical region we want visible (face-shot = upper
     *  chest → top of mesh; full-body = feet → top of mesh), pad it, then
     *  solve for the camera distance that makes that region fill the FOV.
     *  This automatically handles tall hair, hats, horns, and other things
     *  that extend above the head bone — they're part of the mesh box.
     *
     *  `shot` overrides the view's own face/full toggle — the auto-follow
     *  director asks for "face" or "full" by name (see _autoShotOrbit). */
    _cameraPreset(shot = null) {
        // The tuning dialog frames its own view whatever the one behind it.
        const wantFull = shot ? shot === "full" : this._closeUp ? this._closeUp === "full" : this._fullBody;
        // The heights were captured at load, standing on the floor at the
        // model's own size; a group call's Ctrl + drag (_bindCtrlDrag) can
        // raise and resize a character since, so they are carried along.
        const lift = (actor, y) => {
            const sc = actor?.vrm?.scene;
            return sc ? sc.position.y + y * sc.scale.y : y;
        };
        const baseScale = this.vrm?.scene.scale.y ?? 1;
        const capturedHeadY = this._headWorldY ?? FACE_FALLBACK_HEAD_Y;
        const headY = lift(this, capturedHeadY);
        // Sensible fallbacks if the VRM hasn't loaded yet or the bounding
        // box capture failed — keeps the pre-load camera roughly framed.
        const capturedTopY = (this._meshTopY ?? (capturedHeadY + 0.20))
            + (this._closeUp ? 0 : this._onscreen.headroom);     // you, on their head
        const capturedBottomY = this._meshBottomY ?? 0;
        const baseTopY = lift(this, capturedTopY);   // the face shot's: the base alone
        let meshTopY = baseTopY;                      // the full shot's: everyone in it
        let meshBottomY = lift(this, capturedBottomY);
        // Frame around wherever the avatar currently STANDS — with locomotion
        // it's no longer pinned to the origin, and a preset re-apply (face ↔
        // full toggle) must not snap the camera back to an empty spawn point.
        // (The captured Y heights stay valid: walking never changes Y.)
        // "Stands" means the body: mid-clip that can be away from the root.
        const ground = this.vrm ? this._actorGround(this) : { x: 0, z: 0 };
        let ax = ground.x;
        let az = ground.z;

        // Group calls: frame the whole row of characters. Centre on the
        // group midpoint and remember the half-width so the distance solve
        // below can widen the shot until everyone fits horizontally. A
        // spawned combo partner counts as a character too — otherwise the
        // shot stays centred on the base avatar and the partner can end up
        // outside the frame.
        let halfWidth = 0;
        const comboPartnerVrm =
            this._comboPartner?.vrm && !this._comboPartner.fading ? this._comboPartner.vrm : null;
        if (comboPartnerVrm && !this._peers.size) {
            // Solo combo: placement offsets are authored in world space
            // around the scene centre — anchor the shot there instead of
            // following the base, so a base x of 0 sits dead centre and a
            // negative x reads as "left of centre" exactly as typed. Widen
            // symmetrically until both characters fit.
            const xs = [ax, comboPartnerVrm.scene.position.x];
            if (this._onscreen.beside) xs.push(this._onscreen.beside.vrm.scene.position.x);
            az = Math.max(az, comboPartnerVrm.scene.position.z);
            ax = 0;
            halfWidth = Math.max(...xs.map(Math.abs)) + CALL_FRAME_SIDE_MARGIN;
        } else if (this._peers.size || this._onscreen.beside) {
            // Each character's side margin and height (the base's captured
            // stature — peers aren't measured) go with their own size.
            const lefts = [ax - CALL_FRAME_SIDE_MARGIN * baseScale];
            const rights = [ax + CALL_FRAME_SIDE_MARGIN * baseScale];
            const zs = [az];
            const add = (actor, scene) => {
                const m = CALL_FRAME_SIDE_MARGIN * scene.scale.x;
                lefts.push(scene.position.x - m);
                rights.push(scene.position.x + m);
                zs.push(scene.position.z);
                meshTopY = Math.max(meshTopY, lift(actor, capturedTopY));
                meshBottomY = Math.min(meshBottomY, lift(actor, capturedBottomY));
            };
            for (const peer of this._peers.values()) {
                if (peer.vrm) add(peer, peer.vrm.scene);
            }
            if (comboPartnerVrm) add(this._comboPartner, comboPartnerVrm.scene);
            if (this._onscreen.beside) add(this._onscreen.beside, this._onscreen.beside.vrm.scene);
            const minX = Math.min(...lefts);
            const maxX = Math.max(...rights);
            ax = (minX + maxX) / 2;
            az = Math.max(...zs);
            halfWidth = (maxX - minX) / 2;
        }

        // Horizontal fit: hFOV derives from vFOV via the aspect ratio; the
        // distance must be at least halfWidth / tan(hFOV/2) or the outer
        // characters clip at the viewport edges.
        const fitWidth = (fov, distance) => {
            if (!halfWidth) return distance;
            const aspect = this.camera?.aspect || 1;
            const halfTanH = Math.tan((fov * Math.PI) / 360) * aspect;
            if (halfTanH <= 1e-4) return distance;
            return Math.max(distance, halfWidth / halfTanH);
        };

        if (wantFull) {
            const center = (meshTopY + meshBottomY) / 2;
            const height = (meshTopY - meshBottomY) * FULL_FRAME_PADDING;
            const distance = fitWidth(FULL_FOV, Math.max(
                // An iki bust is all there is of them: near enough to fill the view.
                this.vrm?.isBust && !this._peers.size ? FACE_MIN_DISTANCE : FULL_MIN_DISTANCE,
                height / (2 * Math.tan((FULL_FOV * Math.PI) / 360)),
            ));
            return {
                position: [ax, center, az + distance],
                target: [ax, center, az],
                fov: FULL_FOV,
                span: meshTopY - meshBottomY,   // feet to the top of the head
            };
        }

        // Close-up for face tuning: the face alone, centred just under the
        // eyes (the eye bone where the rig has one).
        if (this._closeUp === "face") {
            const eye = this.vrm?.humanoid?.getRawBoneNode?.("leftEye");
            const eyeY = eye ? eye.getWorldPosition(new this.libs.THREE.Vector3()).y : headY + 0.06;
            const y = eyeY - 0.03;
            const distance = CLOSE_UP_HEIGHT / (2 * Math.tan((FACE_FOV * Math.PI) / 360));
            return { position: [ax, y, az + distance], target: [ax, y, az], fov: FACE_FOV };
        }

        // Face shot: from a bit below the head bone (so upper chest is
        // visible, not a floating head) up to the top of the mesh. Measures
        // around the head go with the base's size.
        const frameBottom = headY - FACE_LOWER_OFFSET * baseScale;
        // Guard against pathological VRMs where the bounding box happens to
        // sit below the head bone (no hair geometry, etc.) — give the head
        // at least some breathing room above the bone.
        const frameTop = Math.max(baseTopY, headY + FACE_LOWER_OFFSET * baseScale);
        const center = (frameTop + frameBottom) / 2;
        let facePadding = FACE_FRAME_PADDING;
        if (WIDE_FACE_AVATAR_RE.test(this._currentAvatarPayload?.name || "")) {
            facePadding *= WIDE_FACE_EXTRA_PADDING;
        }
        const height = (frameTop - frameBottom) * facePadding;
        const distance = fitWidth(FACE_FOV, Math.max(
            FACE_MIN_DISTANCE * baseScale,
            height / (2 * Math.tan((FACE_FOV * Math.PI) / 360)),
        ));
        return {
            position: [ax, center, az + distance],
            target: [ax, center, az],
            fov: FACE_FOV,
        };
    }

    _applyCameraPreset() {
        if (!this.camera) return;
        // In XR the HMD drives the camera pose; absolute world placement here
        // would fight the dolly rig. exitXR() re-runs this to restore framing.
        if (this._xrActive) return;
        const preset = this._cameraPreset();
        this.camera.position.set(...preset.position);
        this.camera.fov = preset.fov;
        this.camera.updateProjectionMatrix();
        this.camera.lookAt(...preset.target);
        if (this._lookAtTarget) {
            this._lookAtTarget.position.set(...preset.position);
        }
        if (this._orbitControls) {
            this._orbitControls.target.set(...preset.target);
            this._orbitControls.maxDistance = orbitMaxDistance(preset);
            this._orbitControls.update();
        }
        // The camera was just placed absolutely (already avatar-relative via
        // _cameraPreset) — drop the follow anchor so _updateFollowCamera
        // re-anchors at the avatar's current spot instead of re-applying the
        // displacement on top.
        this._camFollowPos = null;
        // The framing is fresh: whatever staging had done to it (the lift
        // for a close-up) is gone with the old one. A running follow keeps
        // going from the new framing.
        this._staging = this._followCam
            ? { close: false, walk: null, queue: [], pauseUntil: 0, yOffset: 0 } : null;
        if (this._autoCam) { this._autoCam.orbit = null; this._autoCam.blend = null; }
        this._gestureZoom = null;   // a pull-out has no framing left to return to
    }

    _enableOrbit() {
        // First person looks by its own drag (_bindFirstPersonLook).
        if (this._orbitControls || !this.activeCanvas || this._roam || this._fpActive()) return;
        const { OrbitControls } = this.libs;
        if (!OrbitControls) return;
        // OrbitControls binds to the renderer's DOM element for input. We pass
        // the canvas element (which is renderer.domElement, parented to the host).
        const controls = new OrbitControls(this.camera, this.renderer.domElement);
        const preset = this._cameraPreset();
        controls.target.set(...preset.target);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.minDistance = this._closeUp ? CLOSE_UP_MIN_DISTANCE : 1.2;
        controls.maxDistance = orbitMaxDistance(preset);
        // Don't let user flip below the floor or look straight up.
        controls.minPolarAngle = Math.PI * 0.1;
        controls.maxPolarAngle = Math.PI * 0.85;
        controls.update();
        // One step of the camera per rendered frame. OrbitControls also runs
        // its update() from inside every mouse move of a drag, and each
        // update is one step of the damping — so how far the camera turned
        // in a frame depended on how many mouse events happened to land in
        // it, which is uneven whenever frames are: a drag that judders, worst
        // seen while walking. During a drag or a wheel turn the input only
        // adds up, and the frame loop (_renderFrame) takes the step.
        const step = controls.update.bind(controls);
        let inputting = false;
        controls.update = (deltaTime) => (inputting && !this._orbitFrameStep ? false : step(deltaTime));
        controls.addEventListener("end", () => { inputting = false; });
        // Any drag or wheel hands the camera to the user: the auto-follow
        // director stands aside until its next shot (see _updateAutoCamera).
        controls.addEventListener("start", () => {
            inputting = true;
            if (this._autoCam) this._autoCam.user = true;
            if (this._gestureZoom) this._gestureZoom.user = true;
            this._dropLift();
        });
        this._orbitControls = controls;
    }

    _disableOrbit() {
        if (!this._orbitControls) return;
        try {
            this._orbitControls.dispose();
        } catch (e) { /* non-fatal */ }
        this._orbitControls = null;
    }

    setEmotion(name, { explicit = true, settle = false, marks = true } = {}) {
        if (!EMOTION_STATES[name]) return;
        // Mood marks pop for every deliberate change — the LLM's set_emotion
        // or the manual buttons (those pass explicit: false; `explicit` only
        // means LLM-driven) — but not for the automatic settle below, nor
        // for a face that only goes with play (`marks: false`, the toys).
        if (!settle && marks) this._moodMarks?.show(name);
        this._currentEmotion = name;
        if (!settle && marks) this._playMoodAmbience(name);
        // Decay: settle back toward neutral after the reaction beat unless
        // the avatar's config opts out. Every call cancels the previous
        // pending settle, so a happy → angry transition isn't clobbered back
        // to neutral seconds later; the settle emotions themselves map to a
        // null target, so the chain always terminates.
        if (this._emotionDecayTimer) {
            clearTimeout(this._emotionDecayTimer);
            this._emotionDecayTimer = null;
        }
        const settleTo = emotionSettleTarget(name, this._currentAvatarPayload?.name);
        if (settleTo && emotionDecayEnabled(this._currentAvatarPayload)) {
            this._emotionDecayTimer = setTimeout(() => {
                this._emotionDecayTimer = null;
                this.setEmotion(settleTo, { explicit: false, settle: true });
            }, EMOTION_DECAY_MS);
        }
        // Track when an explicit (LLM-driven) emotion was last set. The voice
        // service's transcript-based fallback heuristic checks this — recent
        // explicit calls suppress heuristic overrides so the LLM stays in charge.
        if (explicit) this._lastExplicitEmotionAt = Date.now();
        // Restart the eased cross-fade. start=null → _applyEmotion captures the
        // currently-displayed weights on its next tick so the blend runs from
        // the real face (not a snap to 0, which #590 in airi flagged).
        this._emotionTransitionProgress = 0;
        this._emotionTransitionStart = null;
        // Diagnostic: log the available expressions on first emotion change so
        // we can see what the loaded VRM actually supports. Some VRMs are
        // missing certain presets entirely (e.g. weak/missing 'surprised'),
        // which explains why two emotions can look identical.
        if (!this._loggedExpressionInventory && this.vrm?.expressionManager) {
            try {
                const exp = this.vrm.expressionManager;
                const inventory = {};
                for (const key of Object.keys(EMOTION_STATES)) {
                    const exprName = EMOTION_STATES[key].name;
                    if (!exprName) continue;
                    const e = exp.getExpression?.(exprName);
                    inventory[exprName] = e ? { found: true, isBinary: !!e.isBinary } : { found: false };
                }
                console.log("[voice] avatar expression inventory:", inventory);
                this._loggedExpressionInventory = true;
            } catch (e) { /* non-fatal */ }
        }
    }

    setReplayMode(replayMode) {
        // When replaying, lipsync will zero the vowels itself, so this is mostly a hint.
        this._replayMode = !!replayMode;
    }

    /** Blink. The timing, the biphasic shape and the couplings (bursts,
     *  double blinks, gaze-evoked blinks, a higher rate while speaking) all
     *  live in the idle engine — this just writes the value it produced. */
    _applyBlink(actor) {
        if (!actor.vrm?.expressionManager) return;
        // A gesture clip that choreographs its own blinks owns the eyelids
        // while it plays; auto-blink resumes when it ends.
        const ge = this._clipExpressions(actor);
        if (ge && (ge.has("blink") || ge.has("blinkLeft") || ge.has("blinkRight"))) return;
        const em = actor.vrm.expressionManager;
        // Blink is a SCHEDULE, not a level, and that makes it the one channel
        // an ambient clip owns outright rather than contributing to.
        //
        // Max-blending two blink generators does not blend anything: it
        // yields the union of two schedules with the ramps clipped off by
        // whichever source is higher. Measured against a 42 s authored idle,
        // its 6 blinks plus our 9 came out as 14 closures — and because our
        // procedural blink peaks at 1.0 against the clip's 0.92, ours sat on
        // top of every one of its blinks and replaced a slow, held,
        // hand-authored close with our snap. The result blinks too often, at
        // the wrong speed, and holds too long where the two overlap.
        //
        // So a clip that carries blink keeps it, and auto-blink stands down
        // until the clip ends. Levels (visemes, emotion) still contribute —
        // see _ambientExpressions.
        if (this._ambientExpressions(actor)?.has("blink")) return;
        // The face director's eye shapes leave less lid to close, for a
        // blink and for its wink (the VRM's own one-eye blinks).
        const face = actor._face;
        const room = face?.blink ?? 1;
        em.setValue("blink", (actor._idle?.sig.blink || 0) * room);
        if (face) {
            em.setValue("blinkLeft", (face.wink?.blinkLeft || 0) * room);
            em.setValue("blinkRight", (face.wink?.blinkRight || 0) * room);
        }
    }

    /** The head's share of the breath: a small vertical rise on the inhale.
     *  The torso's share (chest, spine, shoulders) is posed in _applyIdle,
     *  from the same breath phase, so the two always agree. */
    _applyBreath(actor) {
        if (!actor.vrm) return;
        try {
            const head = actor.vrm.humanoid?.getNormalizedBoneNode?.("head");
            if (head && actor._headBaseY) {
                // baseY + delta — never += to avoid drift accumulation.
                head.position.y = actor._headBaseY + (actor._idle?.sig.headY || 0);
            }
        } catch (e) { /* non-fatal */ }
    }

    /** Resting mouth. A silent mouth held on one shape is most of why an
     *  idle avatar reads as embalmed: real lips drift, part fractionally at
     *  the top of an inhale, press and purse every few seconds, and swallow
     *  about once a minute. The engine produces those as tiny viseme values.
     *
     *  Runs LAST in the facial chain and MAX-blends, so live lipsync and an
     *  emotion's mouth shape both win outright — and the engine already
     *  gates itself to zero the moment speech has anything to say. */
    _applyIdleMouth(actor) {
        const exp = actor.vrm?.expressionManager;
        const mouth = actor._idle?.sig.mouth;
        if (!exp || !mouth) return;
        const ge = this._clipExpressions(actor);
        for (const canonical of ["aa", "ih", "ou"]) {
            const v = mouth[canonical] || 0;
            if (v < 0.001) continue;
            if (ge?.has(canonical)) continue;   // gesture clip owns this channel
            const name = actor._visemeMap?.[canonical] ?? canonical;
            const cur = exp.getValue?.(name) || 0;
            exp.setValue(name, Math.max(cur, v * (this.expressionMap[canonical] ?? 1)));
        }
    }

    /** Procedural idle pose + speaking gestures. Drops arms from T-pose and
     *  poses the body from the idle engine's signals (breath, weight
     *  transfer, head follow-through — see idle_motion.js). When
     *  `_speakingIntensity > 0` the body gain rises and a head nod/tilt is
     *  layered in so the avatar visibly "talks with her body". The POSING is
     *  skipped entirely if a VRMA mixer action is playing, so user-supplied
     *  animation clips win — but the engine keeps ticking either way, so
     *  blink, gaze and breath run under a gesture and the idle never resumes
     *  from a stale phase.
     */
    _applyIdle(actor, delta) {
        if (!actor.vrm?.humanoid) return;
        // Smooth raw intensity into animation-driving intensity. Done before
        // the clip guards below so the eased value keeps tracking while a
        // clip owns the body (no jump when procedural idle resumes).
        const target = actor._rawSpeakingIntensity;
        const a = target > actor._speakingIntensity ? SPEAK_INTENSITY_ATTACK : SPEAK_INTENSITY_RELEASE;
        actor._speakingIntensity = actor._speakingIntensity * (1 - a) + target * a;
        const speak = actor._speakingIntensity;
        // Whether the procedural pose will actually reach the bones this
        // frame. The engine ticks either way — the face and gaze signals are
        // consumed outside this method — but it only STARTS a discrete
        // event (a weight transfer, an arm adjustment) while the body is
        // visible, so nothing is half over by the time a clip hands back.
        const dancing = actor === this && this._perf && this._perf.bodyWeight > 0.999;
        const posing = !(actor.idleClipAction?.isRunning()
            || actor._layerAction?.isRunning()
            || actor._gestureAction?.isRunning()
            || actor._moving
            || dancing);
        // The look can switch idle events off (pose_tuning[id] false, see
        // IDLE_EVENTS) — told to the engine when one changes, the tuning
        // dialog's tickboxes included.
        const idleOn = (actor._idleOn ||= {});
        for (const { id } of IDLE_EVENTS) {
            const on = this.poseTuning(id, actor, true) !== false;
            if (idleOn[id] !== on) {
                idleOn[id] = on;
                actor._idle?.setEventAllowed(id, on);
            }
        }
        actor._idle?.update(delta, speak, posing);
        // A hand moment's smile goes to the face director (see MOMENT_*).
        for (const cue of actor._idle?.takeCues?.() || []) {
            if (cue.kind === "smile") (actor === this ? this._face : actor._face)?.idleSmile?.(cue);
        }
        const sig = actor._idle?.sig;
        if (!sig) return;
        // A drawn rig has an idle of its own (rig_idle.js), and takes the
        // bones only for what is more than standing there.
        if (actor.vrm.isRigLook) {
            actor.vrm.setIdleFile(this._rigIdleUrl(actor));
            actor.vrm.idleInput = {
                sig, speak: actor._rawSpeakingIntensity,
                gaze: { x: sig.gazeX / GAZE_AMP, y: sig.gazeY / GAZE_AMP },
                busy: !!(actor._gestureAction?.isRunning() || actor._moving || dancing
                    || actor._returnBlend || actor.toyBusy || actor._toolMotion),
            };
        }

        // A baked idle clip owns the bones — but it may not animate hips
        // TRANSLATION, and a library clip that carried root motion leaves its
        // final offset sitting there. The procedural path restores this below;
        // avatars with a vrma_idle never reach that line, so they drift a
        // little further with every clip. Restore here too, once no clip is
        // actually moving the body.
        if (actor.idleClipAction && actor.idleClipAction.isRunning()) {
            const layerBusy = actor._layerAction?.isRunning() || actor._gestureAction?.isRunning()
                || (actor === this && this._perf);
            if (!layerBusy && actor._hipsBasePos) {
                actor.vrm.humanoid?.getNormalizedBoneNode?.("hips")
                    ?.position.copy(actor._hipsBasePos);
            }
            return;
        }
        // A fidget clip from the motion library owns the bones.
        if (actor._layerAction && actor._layerAction.isRunning()) return;
        // A one-shot gesture is animating — let it own the bones; procedural
        // idle would fight it and produce a weird blend.
        if (actor._gestureAction && actor._gestureAction.isRunning()) return;
        // Walking — the walk clip owns the bones (procedural idle would
        // overwrite the mixer output every frame; see _loop's update order).
        if (actor._moving) return;
        // A dance at full weight owns them too (a partial one is blended
        // over this pose in _applyPerformance).
        if (dancing) return;
        // Body gain ranges 1.0 (idle) → SPEAK_BODY_GAIN (peak speaking).
        const bodyGain = 1 + (SPEAK_BODY_GAIN - 1) * speak;

        try {
            const h = actor.vrm.humanoid;
            const get = (name) => h.getNormalizedBoneNode?.(name);

            // Baseline: bones this function does not pose are returned to
            // the normalized rest (identity) — see IDLE_NEUTRAL_BONES.
            for (const name of IDLE_NEUTRAL_BONES) {
                const bone = get(name);
                if (bone) bone.rotation.set(0, 0, 0);
            }

            const hips = get("hips");
            if (hips && actor._hipsBasePos) hips.position.copy(actor._hipsBasePos);
            if (hips) {
                // .set() so x/y/z are written atomically — partial writes can
                // corrupt the quaternion under non-default Euler order.
                hips.rotation.set(0, sig.hipYaw * bodyGain, sig.hipRoll);
            }

            // Atomic .set() on every bone below, not `.rotation.z = …`: a
            // partial write leaves the other two axes holding whatever a
            // finished clip put there.
            const spine = get("spine");
            if (spine) {
                spine.rotation.set(
                    sig.spinePitch, sig.spineYaw * bodyGain, sig.spineRoll * bodyGain,
                );
            }
            // Ribcage: the breath's visible half, plus the contrapposto
            // counter-tilt (the shoulders drop toward the RAISED hip, which
            // is what makes a weight shift read as a weight shift rather
            // than a lean). upperChest is optional in VRM; when a model has
            // it, the two share the movement so neither has to overdo it.
            const chest = get("chest");
            const upperChest = get("upperChest");
            const chestShare = upperChest ? 0.6 : 1;
            if (chest) {
                chest.rotation.set(
                    sig.chestPitch * chestShare, 0, sig.chestRoll * chestShare,
                );
            }
            if (upperChest) {
                upperChest.rotation.set(
                    sig.chestPitch * 0.4, 0, sig.chestRoll * 0.4,
                );
            }
            const ls = get("leftUpperArm");
            const rs = get("rightUpperArm");
            // Auto-detect arm orientation once per VRM load.
            // We can't rely on world-space X position because both standard and
            // non-standard models place the left shoulder at ~+0.1 X. Instead,
            // empirically test whether a small positive rotation.z raises or
            // lowers the elbow — that directly tells us the sign we need.
            if (actor._armSign === undefined && ls) {
                const le = get("leftLowerArm");
                if (le) {
                    const _V3 = this.libs.THREE.Vector3;
                    const _before = new _V3();
                    const _after  = new _V3();
                    le.getWorldPosition(_before);
                    const _savedZ = ls.rotation.z;
                    ls.rotation.z = _savedZ + 0.5;          // small positive test
                    ls.updateWorldMatrix(true, true);        // propagate to children
                    le.getWorldPosition(_after);
                    ls.rotation.z = _savedZ;                 // restore T-pose
                    ls.updateWorldMatrix(true, true);
                    // Positive rotation raised the elbow → we must negate to lower it.
                    actor._armSign = _after.y > _before.y ? -1 : 1;
                } else {
                    actor._armSign = 1;  // safe default for standard VRM
                }
            }
            const _as = actor._armSign ?? 1;
            // Shoulders: the breath's lift. It is directional, so it goes
            // through the detected arm sign (+_as lowers the arm, so −_as
            // raises the shoulder) and mirrors for the right. Without that,
            // a rig with the opposite convention would shrug DOWN on every
            // inhale.
            const lShoulder = get("leftShoulder");
            const rShoulder = get("rightShoulder");
            if (lShoulder) lShoulder.rotation.set(0, 0, -_as * sig.shoulderLift);
            if (rShoulder) rShoulder.rotation.set(0, 0, _as * sig.shoulderLift);

            // The upper arms, body-relative: a fallback for a rig hangArm
            // can't pose (it replaces these once the torso is final).
            if (ls) ls.rotation.set(IDLE_ARM_REST_PITCH + sig.armPitchL * bodyGain, 0, _as * IDLE_SHOULDER_DOWN);
            if (rs) rs.rotation.set(IDLE_ARM_REST_PITCH + sig.armPitchR * bodyGain, 0, -_as * IDLE_SHOULDER_DOWN);

            // The elbow's bend takes the arm settle's flex on top of the
            // rest bend (y is the bend axis on this rig; x is the forearm's
            // roll, which carries the settle's twist via sig.elbow*).
            const lElbow = get("leftLowerArm");
            const rElbow = get("rightLowerArm");
            if (lElbow) lElbow.rotation.set(sig.elbowL * bodyGain, -(IDLE_ELBOW_BEND + sig.flexL), 0);
            if (rElbow) rElbow.rotation.set(sig.elbowR * bodyGain,  IDLE_ELBOW_BEND + sig.flexR, 0);

            // Wrists: the settle's and a rub's FLEXION, which bends the hand
            // toward the palm — the same axis the fingers curl on, so it
            // rides the detected curl axis below.
            const lWrist = get("leftHand");
            const rWrist = get("rightHand");
            if (lWrist) lWrist.rotation.set(0, 0, 0);
            if (rWrist) rWrist.rotation.set(0, 0, 0);
            const curl = actor._fingerCurl;
            if (curl) {
                const ax = curl.axis;
                if (lWrist) lWrist.rotation[ax] += curl.sign * sig.wristL;
                if (rWrist) rWrist.rotation[ax] += (ax === "y" ? curl.sign : -curl.sign) * sig.wristR;
            }

            // Auto-detect the finger-curl axis. VRM 0.x rigs conventionally
            // curl fingers via rotation.z (Blender bone-roll convention), but
            // VRM 1.0 relaxed the spec so individual exporters may use a
            // different local axis (e.g. .x). When the axis is wrong, the
            // existing _applyRelaxedHand call is a no-op and the fingers
            // extend straight from the wrist instead of softly curling.
            //
            // Test by applying curl to the left index chain on each axis/sign
            // and picking the one that brings the fingertip closest to the
            // wrist — that's the curl direction by definition. Cached per
            // VRM load and reused for every finger / both hands.
            const lIdxP = get("leftIndexProximal");
            const lIdxI = get("leftIndexIntermediate");
            const lIdxD = get("leftIndexDistal");
            if (actor._fingerCurl === undefined && lIdxP && lIdxI && lIdxD && ls) {
                const _V3 = this.libs.THREE.Vector3;
                const _hp = new _V3();   // hand world pos
                const _tp = new _V3();   // fingertip world pos
                const _hips = new _V3(); // hips world pos (body midline reference)
                const lHandForCurl = get("leftHand");
                const hipsBone = get("hips");
                if (hipsBone) hipsBone.getWorldPosition(_hips);
                else _hips.set(0, 0, 0);
                const _savedShZ = ls.rotation.z;
                ls.rotation.z = _as * IDLE_SHOULDER_DOWN;
                const segs = [lIdxP, lIdxI, lIdxD];
                const savedRot = segs.map(b => b.rotation.clone());
                for (const b of segs) b.rotation.set(0, 0, 0);
                ls.updateWorldMatrix(true, true);
                lHandForCurl.getWorldPosition(_hp);
                lIdxD.getWorldPosition(_tp);
                const baseDist = _tp.distanceTo(_hp);
                // Horizontal distance from hips (ignore Y so the down-pointing
                // arm length doesn't dominate). The curl should pull the
                // fingertip toward the body's midline in this XZ plane.
                const baseInward = Math.hypot(_tp.x - _hips.x, _tp.z - _hips.z);
                const AXES = ['x', 'y', 'z'];
                const SIGNS = [1, -1];
                // Score each candidate by (distance-to-wrist reduction) +
                // (inward movement toward hips in XZ). Pure distance-to-wrist
                // was ambiguous — multiple axes/signs shorten that, and we'd
                // pick the one that curls outward or backward. Tying it to
                // the hips position is rotation.y-agnostic, so the same
                // heuristic works for VRM 0.x (loaded with rotation.y=π)
                // and VRM 1.0 (rotation.y=0) without per-version branches.
                let bestAxis = null, bestSign = 0, bestScore = 0;
                let bestDelta = 0, bestInward = 0;
                for (const axis of AXES) {
                    for (const sign of SIGNS) {
                        for (const b of segs) {
                            b.rotation.set(0, 0, 0);
                            b.rotation[axis] = sign * 0.6;
                        }
                        ls.updateWorldMatrix(true, true);
                        lIdxD.getWorldPosition(_tp);
                        const delta = baseDist - _tp.distanceTo(_hp);
                        const inward = baseInward - Math.hypot(_tp.x - _hips.x, _tp.z - _hips.z);
                        // Require a real curl AND fingertip movement toward
                        // the body's midline (inward). Outward / backward
                        // curls get filtered out at this gate.
                        if (delta <= 0.005 || inward <= 0) continue;
                        const score = delta + inward;
                        if (score > bestScore) {
                            bestScore = score;
                            bestAxis = axis;
                            bestSign = sign;
                            bestDelta = delta;
                            bestInward = inward;
                        }
                    }
                }
                for (let i = 0; i < segs.length; i++) segs[i].rotation.copy(savedRot[i]);
                ls.rotation.z = _savedShZ;
                ls.updateWorldMatrix(true, true);
                actor._fingerCurl = bestAxis
                    ? { axis: bestAxis, sign: bestSign }
                    : null;
                console.log(
                    `[voice] finger curl detection: ` + (bestAxis
                        ? `axis=${bestAxis} sign=${bestSign > 0 ? '+' : '-'} (Δdist=${bestDelta.toFixed(3)}m, Δinward=${bestInward.toFixed(3)}m)`
                        : "no inward curl axis found — leaving fingers straight")
                );
            }

            // Lower body — contrapposto's other half. The engine works out
            // which leg is engaged and which is free, so the whole chain
            // (hip pitch, turnout, knee, ankle) arrives here already
            // consistent; the ankle values in particular are computed as the
            // exact negation of the hip + knee pitches, which is what keeps
            // the soles flat on the floor. Locked legs were a big part of
            // the old "stiff" read, and feet tilted a couple of degrees off
            // the floor were most of the rest.
            // The pitches go through the rig's facing: a knee bends toward
            // the back of the leg, which is +x on a +Z-facing (VRM 1.0) rig
            // and −x on a −Z-facing (VRM 0.x) one — the same flip the
            // dance groove makes. Without it a 0.x knee hyperextends.
            const fz = actor.vrm.meta?.metaVersion === "0" ? -1 : 1;
            const lUpperLeg = get("leftUpperLeg");
            const rUpperLeg = get("rightUpperLeg");
            const lLowerLeg = get("leftLowerLeg");
            const rLowerLeg = get("rightLowerLeg");
            if (lUpperLeg) lUpperLeg.rotation.set(fz * sig.hipPitchL, sig.hipYawL, 0);
            if (rUpperLeg) rUpperLeg.rotation.set(fz * sig.hipPitchR, sig.hipYawR, 0);
            if (lLowerLeg) lLowerLeg.rotation.set(fz * sig.kneeL, 0, 0);
            if (rLowerLeg) rLowerLeg.rotation.set(fz * sig.kneeR, 0, 0);
            // The exact negation of the hip and knee pitches, so the soles
            // sit flat. This is the NEUTRAL stance; plantFeet (idle_pose.js)
            // reads the ankles off it and then solves the legs back onto
            // those spots under the frame's weight shift.
            const lFoot = get("leftFoot");
            const rFoot = get("rightFoot");
            if (lFoot) lFoot.rotation.set(fz * sig.footPitchL, 0, 0);
            if (rFoot) rFoot.rotation.set(fz * sig.footPitchR, 0, 0);
            const limbs = (this._limbs ||= new IdlePose(this.libs.THREE));
            limbs.plantFeet(actor, get, sig, fz);
            // With the torso final, hang the upper arms off gravity (this
            // replaces the body-relative angles set above for them), wider
            // or closer by the look's own arm spread.
            const spread = this.poseTuning("arm_spread", actor);
            limbs.hangArm(actor, get, "left", sig.armPitchL, fz, spread);
            limbs.hangArm(actor, get, "right", sig.armPitchR, fz, spread);

            // Relaxed hand pose. Flat T-pose hands read as mannequin; a soft
            // curl across all four fingers + an opposed thumb is the "loose
            // grip on nothing" rest pose humans default to. Skipped if a
            // gesture is animating (we already bailed at the top of this fn).
            // The engine's hand fidgets (squeeze, thumb rub, ripple) ride
            // on top of it.
            this._applyRelaxedHand(actor, "left", sig.fingersL);
            this._applyRelaxedHand(actor, "right", sig.fingersR);
            // Now and then a hand goes to the hip (the engine's hipL/hipR,
            // 0..1 on the way there and back): an IK pose blended over this
            // one, after the pelvis has moved so the hand rides with it. A
            // side the pose can't be worked out for on this model is handed
            // back: the engine drops the event and the side.
            if (sig.hipL > 0.001 && !limbs.handOnHip(actor, get, "left", sig.hipL, fz)) actor._idle?.blockHip(0);
            if (sig.hipR > 0.001 && !limbs.handOnHip(actor, get, "right", sig.hipR, fz)) actor._idle?.blockHip(1);

            const head = get("head");
            if (head) {
                // The head is spring-driven in the engine: it chases a target
                // built from the torso's motion, its own slow drift, the gaze
                // aversions and the swallow dip, and therefore LAGS and
                // slightly overshoots the body — follow-through for free,
                // which no amount of adding sines to a head ever produces.
                // The speaking nod and tilt are already folded in there.
                head.rotation.set(sig.headPitch, sig.headYaw, sig.headRoll);
                // A director nod bends the neck as well as the head — the
                // engine has already split it (DIRECTOR_NECK_SHARE); this
                // is zero, and the neck stays at rest, without one.
                const neck = get("neck");
                if (neck) neck.rotation.set(sig.neckPitch, sig.neckYaw, sig.neckRoll);
                // Mascot cursor follow: the head carries a clamped share of
                // the gaze deflection. Measured as yaw/pitch DELTAS between
                // the cursor gaze point and the camera as seen from the head,
                // in head-parent space — deltas around local Y/X compose the
                // same way whatever the rig's rest facing, so no faceFront
                // cases. Primary actor only; peers keep plain eye contact.
                const cf = actor === this ? this._cursorFollow : null;
                if (cf && cf.blend > 0.005 && this._cursorGazePoint && head.parent && this.camera) {
                    const THREE = this.libs.THREE;
                    this._headTgtScratch ||= new THREE.Vector3();
                    this._headCamScratch ||= new THREE.Vector3();
                    const t = head.parent.worldToLocal(this._headTgtScratch.copy(this._cursorGazePoint));
                    const c = head.parent.worldToLocal(this._headCamScratch.copy(this.camera.position));
                    const p = head.position;
                    const yawTo = (v) => Math.atan2(v.x - p.x, v.z - p.z);
                    const pitchTo = (v) => Math.atan2(v.y - p.y, Math.hypot(v.x - p.x, v.z - p.z));
                    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
                    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
                    head.rotation.y += clamp(
                        wrap(yawTo(t) - yawTo(c)) * CURSOR_FOLLOW_HEAD_SHARE,
                        CURSOR_FOLLOW_HEAD_YAW,
                    ) * cf.blend;
                    // Pitch sign depends on the rig's local facing (yaw
                    // around Y doesn't): with forward +Z, positive rotation.x
                    // pitches the face DOWN, with forward -Z it pitches UP.
                    // Which way the rig faces here = which side of the head
                    // the camera sits on in this same space.
                    const pitchSign = c.z > p.z ? -1 : 1;
                    head.rotation.x += clamp(
                        pitchSign * wrap(pitchTo(t) - pitchTo(c)) * CURSOR_FOLLOW_HEAD_SHARE,
                        CURSOR_FOLLOW_HEAD_PITCH,
                    ) * cf.blend;
                }
            }
        } catch (e) {
            // Non-fatal — the frame keeps what it posed so far — but not
            // silent: a throw here skips the rest of the pose every frame
            // (a hand never reaching the hip while the weight still
            // shifts), so the first one per model is reported.
            if (actor._idleError !== actor.vrm) {
                actor._idleError = actor.vrm;
                console.warn("[voice] idle pose error (the rest of the pose is skipped):", e);
            }
        }
    }

    /** Apply a relaxed-curl pose to one hand. VRM 0.x rigs conventionally
     *  curl fingers via rotation.z; some VRM 1.0 rigs use a different local
     *  axis. _fingerCurl is auto-detected in _applyIdle on first tick and
     *  stores `{axis, sign}` for the left hand; the right hand mirrors. The
     *  thumb opposition is handled separately because the thumb has its own
     *  axes (the existing y/z dual rotation is a reasonable default and
     *  worth refining only if thumbs look off after the finger fix lands).
     *  Bones missing from a particular VRM are silently skipped.
     *
     *  `fx` is the engine's hand fidget for this hand (idle_motion.js):
     *  `curl` [index, middle, ring, little] deepens each finger's resting
     *  curl by that fraction, `fist` [knuckle, middle, end] closes those
     *  joints of every finger that far toward a full fist (IDLE_FIST_*),
     *  `hook` adds a bend at the index's middle
     *  joint (the finger the thumb rubs against), `thumb` 0..1 brings the
     *  thumb across toward it. */
    _applyRelaxedHand(actor, side, fx = null) {
        const h = actor.vrm?.humanoid;
        if (!h) return;
        const sideSign = side === "left" ? 1 : -1;
        // Detected curl axis/sign is for the LEFT hand; right hand flips
        // sign for x/z axes (body mirror) and keeps it for y (longitudinal).
        const curl = actor._fingerCurl;
        const axis = curl?.axis ?? "z";
        const baseSign = curl?.sign ?? 1;
        const mirrorSign = axis === "y" ? baseSign : baseSign * sideSign;
        const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
        const segments = [
            ["Proximal", IDLE_FINGER_CURL_PROXIMAL],
            ["Intermediate", IDLE_FINGER_CURL_INTERMEDIATE],
            ["Distal", IDLE_FINGER_CURL_DISTAL],
        ];
        const fingers = ["index", "middle", "ring", "little"];
        for (let f = 0; f < fingers.length; f++) {
            const grip = 1 + (fx?.curl[f] ?? 0);
            const fist = fx?.fist;
            const closed = {
                Proximal: IDLE_FIST_PROXIMAL[f] * (fist?.[0] ?? 0),
                Intermediate: IDLE_FIST_INTERMEDIATE * (fist?.[1] ?? 0),
                Distal: IDLE_FIST_DISTAL[f] * (fist?.[2] ?? 0),
            };
            for (const [seg, curlAmt] of segments) {
                const bone = h.getNormalizedBoneNode?.(`${side}${cap(fingers[f])}${seg}`);
                if (bone) {
                    const hook = f === 0 && seg === "Intermediate" ? (fx?.hook ?? 0) : 0;
                    bone.rotation.set(0, 0, 0);
                    bone.rotation[axis] = mirrorSign * (curlAmt * grip + closed[seg] + hook);
                }
            }
        }
        // The thumb, on three-vrm's names for it — metacarpal, proximal,
        // distal (a VRM 0.x thumbProximal arrives as the metacarpal). This
        // looked for proximal/intermediate/distal: there is no "thumb
        // intermediate", so the opposition landed on the thumb's two finger
        // joints, and its base — where opposition actually happens — was
        // never set, keeping whatever a clip last left there. Opposition
        // at the base; the gentle curl at the two joints (everyday thumb
        // posture is 4–5° at each, Ingram et al. 2008). A rub brings it
        // across by leaving its opposition and curling in.
        const t = fx?.thumb ?? 0;
        const base = h.getNormalizedBoneNode?.(`${side}ThumbMetacarpal`);
        if (base) base.rotation.set(0, sideSign * IDLE_THUMB_OPPOSE * (1 - IDLE_THUMB_ACROSS_OPPOSE * t), 0);
        for (const seg of ["Proximal", "Distal"]) {
            const bone = h.getNormalizedBoneNode?.(`${side}Thumb${seg}`);
            if (bone) bone.rotation.set(0, 0, sideSign * (IDLE_THUMB_CURL + IDLE_THUMB_ACROSS_CURL * t));
        }
    }

    /** Expression names (VRM preset/custom) animated by a VRMA. Stamped onto
     *  gesture clips so the facial pipeline can yield those channels to the
     *  clip while it plays. */
    _vrmaExpressionNames(vrma) {
        const names = new Set();
        try {
            for (const key of vrma?.expressionTracks?.preset?.keys?.() ?? []) names.add(key);
            for (const key of vrma?.expressionTracks?.custom?.keys?.() ?? []) names.add(key);
        } catch (e) { /* older three-vrm-animation — no expression info */ }
        return names;
    }

    /** Expression names a DELIBERATE clip owns right now, or null.
     *
     *  Two kinds of clip animate the face, and they must be treated
     *  differently:
     *
     *  A gesture or a library fidget is a short, chosen moment — a wink, a
     *  blown kiss. While one plays it OWNS the channels it animates and the
     *  procedural writers stand down, or the choreography never reaches the
     *  screen (they run after the mixer and would overwrite it every frame).
     *  Those are the clips this returns.
     *
     *  The idle is not that. It runs continuously, for the whole session, so
     *  ownership there means the live systems are vetoed permanently — an
     *  idle with any `happy` in it would block set_emotion forever, and one
     *  with any mouth shape would silence the resting mouth for good. An
     *  ambient loop must CONTRIBUTE, not own: the writers below MAX against
     *  whatever the mixer already wrote, so the clip's face and the live
     *  face both show and neither can suppress the other.
     *
     *  (The first version of this suppressed for idles too, and was then
     *  worked around by filtering weak channels out of the clip at
     *  conversion time — fixing the data to suit a rule that was wrong.) */
    _clipExpressions(actor) {
        let names = null;
        for (const action of [actor._gestureAction, actor._layerAction]) {
            if (!action?.isRunning?.()) continue;
            const set = action.getClip?.()?.rexclawExpressions;
            if (!set?.size) continue;
            if (!names) names = new Set(set);
            else for (const n of set) names.add(n);
        }
        return names;
    }

    /** Expression names the AMBIENT clip (the idle) is writing this frame,
     *  or null. These are the only channels the writers below may MAX
     *  against, and the restriction is not cosmetic: for any channel no clip
     *  animates, expressionManager.getValue() returns the value WE wrote last
     *  frame, so maxing everything would ratchet — emotions could never fade
     *  out and the mouth could never close. */
    _ambientExpressions(actor) {
        const action = actor.idleClipAction;
        if (!action?.isRunning?.()) return null;
        const set = action.getClip?.()?.rexclawExpressions;
        return set?.size ? set : null;
    }

    _applyVowels(actor) {
        const exp = actor.vrm?.expressionManager;
        if (!exp) return;
        const m = this.expressionMap;
        const vm = actor._visemeMap;
        // Live speech always wins the mouth; in silence, a gesture clip that
        // animates a viseme keeps it (otherwise we'd zero it every frame).
        // An idle clip's mouth is not owned — it is MAX-blended below, so
        // lipsync still opens the mouth over the top of it.
        const ge = this._clipExpressions(actor);
        const amb = this._ambientExpressions(actor);
        const speaking = ["aa", "ih", "ou", "ee", "oh"]
            .some((v) => (actor._currentVowels[v] || 0) > 0.01);
        // A toy's bite or catch (toyMouth), while they aren't talking.
        const toy = !speaking && actor._toyMouth && performance.now() < actor._toyMouth.until
            ? actor._toyMouth.v : null;
        for (const canonical of ["aa", "ih", "ou", "ee", "oh"]) {
            if (ge && !speaking && !toy && ge.has(canonical)) continue;
            // Use the discovered alias if available, fall back to canonical name.
            const exprName = vm?.[canonical] ?? canonical;
            let live = (actor._currentVowels[canonical] || 0) * (m[canonical] ?? 1);
            if (toy?.[canonical]) live = Math.max(live, toy[canonical]);
            exp.setValue(exprName, amb?.has(canonical)
                ? Math.max(exp.getValue?.(exprName) || 0, live)
                : live);
        }
    }

    _applyEmotion(actor, delta) {
        const exp = actor.vrm?.expressionManager;
        if (!exp) return;
        const state = EMOTION_STATES[actor._currentEmotion] || EMOTION_STATES.neutral;

        // Target weight for every primary emotion expression: its cap when it's
        // the active emotion, 0 otherwise. Tracking all of them (not just the
        // active one) gives correct cross-fades — the outgoing emotion eases
        // down while the incoming one eases up.
        const targets = {};
        for (const key of Object.keys(EMOTION_STATES)) {
            const exprName = EMOTION_STATES[key].name;
            if (exprName) targets[exprName] = 0;
        }
        // The base avatar's look may tune its own expressions down or up.
        if (state.name) {
            targets[state.name] = Math.min(1, state.cap
                * this.faceTuning(`emotion:${actor._currentEmotion}`, actor));
        }

        // Capture the starting weights once per transition so the ease runs
        // from whatever was actually on the face.
        if (!actor._emotionTransitionStart) {
            actor._emotionTransitionStart = {};
            for (const exprName of Object.keys(targets)) {
                actor._emotionTransitionStart[exprName] = exp.getValue?.(exprName) || 0;
            }
        }

        const dur = state.blendDuration || 0.4;
        actor._emotionTransitionProgress = Math.min(
            1, actor._emotionTransitionProgress + (delta || 0) / Math.max(dur, 0.001),
        );
        const t = easeInOutCubic(actor._emotionTransitionProgress);

        // Emotion channels a running gesture clip animates belong to the
        // clip (the mixer wrote them this frame, before us).
        const ge = this._clipExpressions(actor);
        const amb = this._ambientExpressions(actor);
        for (const exprName of Object.keys(targets)) {
            if (ge?.has(exprName)) continue;
            const start = actor._emotionTransitionStart[exprName] ?? 0;
            // The face director's whole-expression fallback (an avatar whose
            // expressions it couldn't split, face_motion.js) — MAX, so a
            // manual emotion still shows.
            const ours = Math.max(start + (targets[exprName] - start) * t,
                actor._face?.presets?.[exprName] || 0);
            // Ours always reaches its target — emotion is semantic and an
            // ambient loop must never veto it — but the clip's own ambient
            // expression still reads through whenever we are neutral.
            exp.setValue(exprName, amb?.has(exprName)
                ? Math.max(exp.getValue?.(exprName) || 0, ours)
                : ours);
        }
        // Expressions the director drives that are NOT emotion states — a
        // blush the model's author rigged under its own name. The loop above
        // only walks the emotion targets, so without this they would be
        // written by nobody, and never put back to 0 either.
        for (const [exprName, v] of Object.entries(actor._face?.presets || {})) {
            if (exprName in targets || ge?.has(exprName)) continue;
            exp.setValue(exprName, v);
            (actor._faceExtraExprs ||= new Set()).add(exprName);
        }
        for (const exprName of actor._faceExtraExprs || []) {
            if (!(exprName in (actor._face?.presets || {})) && !ge?.has(exprName)) {
                exp.setValue(exprName, 0);
            }
        }

        // Secondary mouth-shape coupling. MAX against the current value —
        // _applyVowels already wrote live lipsync this frame, so speech wins;
        // in silence the emotion's subtle mouth shape shows through. Resolve
        // through the discovered viseme map so it targets the same expression
        // the lipsync path uses on this VRM.
        if (state.secondary) {
            for (const [vis, weight] of Object.entries(state.secondary)) {
                if (ge?.has(vis)) continue; // gesture clip owns this mouth channel
                const visName = actor._visemeMap?.[vis] ?? vis;
                const cur = exp.getValue?.(visName) || 0;
                exp.setValue(visName, Math.max(cur, weight * t));
            }
        }
    }

    // ------------------------------------------------------------------
    // Face director — face_motion.js does the work; these are its entry
    // points for models/face_director.js
    // ------------------------------------------------------------------

    setFaceDirector(on) {
        this._face.setOn(on);
    }

    setFaceReaction(face, opts) {
        this._face.react(face, opts);
    }

    setFaceTurnEnd(endMs) {
        this._face.turnEnd(endMs);
    }

    setFaceListening(on) {
        this._face.listening(on);
    }

    // The same four for a peer's face (its own motion director drives it).

    setPeerFaceDirector(peerId, on) {
        this._peers.get(peerId)?._face.setOn(on);
    }

    setPeerFaceReaction(peerId, face, opts) {
        this._peers.get(peerId)?._face.react(face, opts);
    }

    setPeerFaceTurnEnd(peerId, endMs) {
        this._peers.get(peerId)?._face.turnEnd(endMs);
    }

    setPeerFaceListening(peerId, on) {
        this._peers.get(peerId)?._face.listening(on);
    }

    /** The avatar payload's entry for the look (main or outfit) whose VRM
     *  `actor` has on screen, or undefined. */
    _lookFor(actor = this) {
        const payload = actor === this ? this._currentAvatarPayload : actor.avatarPayload;
        return payload?.outfits?.find((o) => o.vrm_url === actor._loadedVrmUrl);
    }

    /** The loaded look's strength for a face channel or an own-emotion
     *  expression (`emotion:<state>`) — face_motion.js FACE_TUNING. The
     *  tuning dialog's live values win while it is open; otherwise the
     *  avatar payload's entry for the VRM on screen. 1 = as rigged. */
    faceTuning(id, actor = this) {
        const t = (actor === this && this._faceTuningPreview) || this._lookFor(actor)?.face_tuning;
        const v = t?.[id];
        return Number.isFinite(v) && v >= 0 ? v : 1;
    }

    /** The tuning dialog: its values while it is open, null to go back to
     *  the saved ones. */
    setFaceTuningPreview(tuning) {
        this._faceTuningPreview = tuning || null;
    }

    /** The loaded look's body tuning (pose_tuning) — `arm_spread`, degrees
     *  added to the procedural idle's measured arm hang (0 = as measured),
     *  and per idle event (IDLE_EVENTS: `weight_shift`, `hand_on_hip`)
     *  false to switch it off. The tuning dialog's live values win while
     *  it is open; `dflt` when the look doesn't set it. */
    poseTuning(id, actor = this, dflt = 0) {
        const t = (actor === this && this._poseTuningPreview) || this._lookFor(actor)?.pose_tuning;
        const v = t?.[id];
        return Number.isFinite(v) || typeof v === "boolean" || typeof v === "string" ? v : dflt;
    }

    /** Whether this companion has an iki look on, whose own motions can play. */
    hasRigMotion(url, peerId = null) {
        const vrm = (peerId === null ? this : this._peers.get(peerId))?.vrm;
        return !!vrm?.isRigLook && (isMotionFile(url) || rigMotionNames(url).some((name) => vrm.hasMotion(name)));
    }

    /** One of an iki look's own motions, or a motion file for one, asked for
     *  by its gesture URL: it plays on the rig, over whatever the body is
     *  doing. Nothing to wait for on one that loops. */
    async _playRigMotion(actor, url, loop) {
        const vrm = actor?.vrm;
        if (!vrm?.isRigLook) return undefined;
        if (isMotionFile(url)) {
            try {
                const playing = await vrm.playFile(url, loop);
                return loop ? undefined : playing;
            } catch (e) {
                console.error("[voice] 2D gesture load failed", url, e);
                return undefined;
            }
        }
        const name = rigMotionNames(url).find((n) => vrm.hasMotion(n));
        return (name && vrm.playMotion(name)) || undefined;
    }

    /** The 2D idle file (motion3.json) the actor's avatar has, or null. */
    _rigIdleUrl(actor) {
        if (actor === this && this._poseTuningPreview) return this._rigIdlePreview;
        const payload = actor === this ? this._currentAvatarPayload : actor.avatarPayload;
        return (this._lookFor(actor) && payload.motion_idle_url) || null;
    }

    /** The tuning dialog's body values and its avatar's 2D idle file, null to
     *  go back to the saved ones. */
    setPoseTuningPreview(tuning, rigIdleUrl = null) {
        this._poseTuningPreview = tuning || null;
        this._rigIdlePreview = rigIdleUrl;
    }

    /** The tuning dialog's ▶ for a procedural idle event (IDLE_EVENTS):
     *  play it now, or as soon as the body is free (the engine waits a
     *  moment rather than cut into a fidget). */
    playIdleEvent(kind) {
        if (!this._idle || !IDLE_EVENTS.some((e) => e.id === kind)) return;
        const I = this._idle;
        // Say why when it can't play, rather than doing nothing.
        const why = [];
        if (this._idleOn?.[kind] === false) why.push("it is off for this look");
        else if (kind === "hand_on_hip" && I._hipBlocked?.every(Boolean)) why.push("it can't be worked out on this model");
        if (this.idleClipAction?.isRunning()) why.push("the avatar's own idle animation has the body");
        if (this._layerAction?.isRunning()) why.push("a motion-library clip is playing");
        if (this._gestureAction?.isRunning()) why.push("a gesture is playing");
        if (this._moving) why.push("the avatar is walking");
        // Left pending, it would fire unasked the moment the body is free.
        if (why.length) {
            console.log(`[voice] ${kind} can't play now: ${why.join("; ")}`);
            return;
        }
        I.playEvent(kind);
    }

    /** The look's own face shapes (face_map: { channels, feelings }), the
     *  tuning dialog's draft while it is open, or null to auto-detect. The
     *  same object while nothing changes, so the face caches by it. */
    faceMap(actor = this) {
        if (actor === this && this._faceMapPreview) return this._faceMapPreview;
        const m = this._lookFor(actor)?.face_map;
        return m && (m.channels || m.feelings) ? m : null;
    }

    /** The tuning dialog's face_map draft, null to go back to the saved one. */
    setFaceMapPreview(map) {
        this._faceMapPreview = map || null;
    }

    /** The loaded model's morph names, for picking a channel's shapes. */
    faceMorphNames() {
        return this.vrm ? this._face.morphNames() : [];
    }

    /** What rexclaw finds for a channel on the loaded model by itself. */
    faceAutoSource(id) {
        return this.vrm ? this._face.autoSource(id) : null;
    }

    faceTuningSizes() {
        return this.vrm ? this._face.tuningSizes() : {};
    }

    faceTuningShapes() {
        return this.vrm ? this._face.tuningShapes() : [];
    }

    /** The tuning channels `fn` plays (a face reaction or a preview). */
    recordFaceChannels(fn) {
        return this._face.record(fn);
    }

    /** The face tuning view: true = the face fills the frame, false = head
     *  and shoulders, null = the dialog is closed (back to the normal shot). */
    setCloseUp(view) {
        // true / false are the old face close-up / head and shoulders.
        this._closeUp = view == null ? null : view === true ? "face" : view === false ? "head" : view;
        // The dialog's camera is the user's to move: orbit (drag to turn,
        // wheel to zoom) whatever the view behind it, re-aimed at each new
        // framing. Back to the view's own once the dialog closes.
        this._disableOrbit();
        this._applyCameraPreset();
        if (this._closeUp || this._fullBody) this._enableOrbit();
    }

    /** The look-at's four range maps (inner/outer/down/up): how far, in
     *  degrees, the model's author lets the eyes turn. [] without a look-at. */
    _eyeRangeMaps(actor = this) {
        const a = actor.vrm?.lookAt?.applier;
        return a ? [a.rangeMapHorizontalInner, a.rangeMapHorizontalOuter,
            a.rangeMapVerticalDown, a.rangeMapVerticalUp].filter(Boolean) : [];
    }

    /** The look's eye movement tuning (`gaze`), on the author's ranges. VRM
     *  eyes are usually flat, turned about a pivot near the face surface:
     *  one model allows 1° and another 12°, and at 12° the iris sinks into
     *  the socket and looks like it shrinks. */
    _applyEyeRange(actor = this) {
        const k = this.faceTuning("gaze", actor);
        for (const m of this._eyeRangeMaps(actor)) {
            m._rxAuthored ??= m.outputScale;
            m.outputScale = m._rxAuthored * k;
        }
    }

    /** The widest turn the author allows, in degrees, or null. */
    eyeRange(actor = this) {
        const maps = this._eyeRangeMaps(actor);
        return maps.length ? Math.max(...maps.map((m) => m._rxAuthored ?? m.outputScale)) : null;
    }

    previewFaceChannel(id) {
        if (this.vrm) this._face.previewChannel(id);
    }

    /** Mascot cursor follow: feed one window-relative cursor sample (CSS px),
     *  or null to disengage. State only — the easing/blending happens in
     *  _applyEyeSaccade, and _applyIdle reads the resulting gaze point for
     *  the head share. Null eases the blend out before dropping the state,
     *  so toggling off glides back to eye contact instead of snapping. */
    setCursorFollow(point) {
        // A spot being pointed at (lookAtPoint) outranks the cursor feed
        // until its hold ends.
        if (this._cursorFollow?.holdUntil > performance.now()) return;
        if (!point) {
            if (this._cursorFollow) this._cursorFollow.off = true;
            return;
        }
        const canvas = this.activeCanvas;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const clampN = (v) =>
            Math.max(-CURSOR_FOLLOW_NDC_MAX, Math.min(CURSOR_FOLLOW_NDC_MAX, v));
        const ndcX = clampN(((point.x - rect.left) / rect.width) * 2 - 1);
        const ndcY = clampN(-(((point.y - rect.top) / rect.height) * 2 - 1));
        let cf = this._cursorFollow;
        if (!cf) {
            cf = this._cursorFollow = {
                ndcX, ndcY, sx: ndcX, sy: ndcY, blend: 0, off: false,
                lastX: point.x, lastY: point.y, movedAt: performance.now(),
            };
        }
        cf.off = false;
        cf.ndcX = ndcX;
        cf.ndcY = ndcY;
        // The ~30 Hz feed repeats identical positions — only real movement
        // counts as "recently moved" (a still cursor releases the gaze).
        if (Math.abs(point.x - cf.lastX) >= 1 || Math.abs(point.y - cf.lastY) >= 1) {
            cf.movedAt = performance.now();
            cf.lastX = point.x;
            cf.lastY = point.y;
        }
    }

    /** point_at_screen: look toward a window-relative point (CSS px, may lie
     *  outside the window) for `ms`, through the cursor-follow gaze — eyes
     *  plus a share of the head. Once the hold ends the gaze settles back
     *  as it does when the cursor stops moving. */
    lookAtPoint(point, ms) {
        if (this._cursorFollow) this._cursorFollow.holdUntil = 0;
        this.setCursorFollow(point);
        if (this._cursorFollow) this._cursorFollow.holdUntil = performance.now() + ms;
    }

    /** Idle eye saccades. Nudges the look-at target away from the
     *  eye-contact point (the camera) by the offset the idle engine
     *  produced, so the gaze re-fixates with quick darts instead of staring
     *  glassily. The engine draws the fixation intervals from a
     *  biologically-weighted table and the SIZES from a separate
     *  distribution — mostly micro-corrections that preserve eye contact,
     *  occasionally a glance, and a few times a minute a held aversion that
     *  also turns the head and often triggers a blink. Unbroken eye contact
     *  is one of the strongest uncanny signals there is, so the rare big
     *  ones matter more than their frequency suggests.
     *
     *  Also home of the mascot cursor-follow blend, which moves the fixation
     *  point itself (the saccade jitter rides on top wherever the gaze is).
     *  The eyes are driven by vrm.update(delta) in the loop, which reads
     *  this target. Runs every frame regardless of idle/gesture state. */
    _applyEyeSaccade(delta) {
        if (!this.vrm?.lookAt || !this._lookAtTarget || !this.camera) return;
        const sig = this._idle?.sig;
        // Gaze sits on the eye-contact point plus the saccade offset. In XR
        // `this.camera` is a dolly child whose .position is local (~origin) —
        // the real viewpoint is the HMD, so read its world position instead so
        // the avatar makes eye contact as the user moves their head.
        let cam = this.camera.position;
        if (this._xrActive && this.renderer?.xr) {
            const xrCam = this.renderer.xr.getCamera?.();
            if (xrCam) {
                this._eyeScratch ||= new this.libs.THREE.Vector3();
                cam = xrCam.getWorldPosition(this._eyeScratch);
            }
        }
        // Mascot cursor follow: blend the eye-contact point toward a point
        // CURSOR_FOLLOW_DEPTH in front of the camera along the cursor's ray.
        // Both the blend (engage / idle-release / toggle-off) and the NDC
        // ease exponentially so the 30 Hz feed reads as a glide, not steps.
        // _cursorGazePoint doubles as _applyIdle's head-share input.
        let gx = cam.x, gy = cam.y, gz = cam.z;
        const cf = this._cursorFollow;
        if (cf && !this._xrActive) {
            const THREE = this.libs.THREE;
            const k = 1 - Math.exp(-CURSOR_FOLLOW_RATE * (delta || 0.016));
            const now = performance.now();
            const engaged = !cf.off
                && (now < (cf.holdUntil || 0) || (now - cf.movedAt) / 1000 < CURSOR_FOLLOW_IDLE_S);
            cf.blend += ((engaged ? 1 : 0) - cf.blend) * k;
            cf.sx += (cf.ndcX - cf.sx) * k;
            cf.sy += (cf.ndcY - cf.sy) * k;
            if (cf.blend < 0.005) {
                // Fully back on eye contact; a toggle-off can now drop state.
                if (cf.off) { this._cursorFollow = null; this._cursorGazePoint = null; }
            } else {
                this._cursorRaycaster ||= new THREE.Raycaster();
                this._cursorNdcScratch ||= new THREE.Vector2();
                this._cursorGazePoint ||= new THREE.Vector3();
                this._cursorNdcScratch.set(cf.sx, cf.sy);
                this._cursorRaycaster.setFromCamera(this._cursorNdcScratch, this.camera);
                const ray = this._cursorRaycaster.ray;
                this._cursorGazePoint.copy(ray.direction)
                    .multiplyScalar(CURSOR_FOLLOW_DEPTH).add(ray.origin);
                gx += (this._cursorGazePoint.x - gx) * cf.blend;
                gy += (this._cursorGazePoint.y - gy) * cf.blend;
                gz += (this._cursorGazePoint.z - gz) * cf.blend;
            }
        }
        // The face director's glance rides on top, like the saccades. Each
        // peer looks at the same point with its own face's glance.
        const fg = this._face?.gaze;
        const x = gx + (sig?.gazeX || 0);
        const y = gy + (sig?.gazeY || 0);
        this._lookAtTarget.position.set(x + (fg?.x || 0), y + (fg?.y || 0), gz);
        for (const peer of this._peers.values()) {
            const pg = peer._face?.gaze;
            peer._lookAtTarget?.position.set(x + (pg?.x || 0), y + (pg?.y || 0), gz);
        }
    }

    _loop() {
        // XR owns the loop via renderer.setAnimationLoop while a session is
        // presenting — don't double-drive (and don't reschedule rAF).
        if (this._xrActive) { this.rafHandle = null; return; }
        // Schedule on the window that owns the active host: when the canvas
        // lives in a document picture-in-picture window, the MAIN window's
        // rAF stops as soon as its tab is hidden — which would freeze the
        // avatar in the very window the user popped out to keep watching.
        const win = this.activeCanvas?.ownerDocument?.defaultView || window;
        this._rafWindow = win;
        this.rafHandle = win.requestAnimationFrame(() => this._loop());
        this._renderFrame();
    }

    /** Cancel the pending rAF on whichever window scheduled it. The owning
     *  window may be a closing PiP window — swallow the throw. */
    _cancelRaf() {
        if (!this.rafHandle) return;
        try { (this._rafWindow || window).cancelAnimationFrame(this.rafHandle); } catch (e) { /* window gone */ }
        this.rafHandle = null;
    }

    /** One rendered frame. Driven by requestAnimationFrame in flat mode and by
     *  renderer.setAnimationLoop (HMD-paced) while an XR session is active. */
    _renderFrame() {
        if (!this.renderer) return;
        if (this._xrActive) {
            // The headset owns the framebuffer + projection — never _resize in
            // XR (it would fight the XR layer), and OrbitControls is disabled.
        } else {
            if (!this.activeCanvas) return;
            this._resize(this.activeCanvas);
            // OrbitControls with damping needs per-frame update() to interpolate.
            if (this._orbitControls) {
                this._orbitFrameStep = true;   // the one step a frame (see _enableOrbit)
                try { this._orbitControls.update(); } catch (e) { /* non-fatal */ }
                this._orbitFrameStep = false;
            }
        }

        this.clock.update();
        const delta = this.clock.getDelta();
        const now = this.clock.getElapsed();

        // Steering first so the mixer + camera see this frame's position.
        // Locomotion runs in XR too (walkTo-driven placement from the VR move
        // mode); only the follow-camera below stays flat-mode-only.
        this._updateMovement(delta);
        // A performance sets its dance clips' times and weights from the
        // music clock before the mixer poses the bones with them.
        if (this._perf) this._preparePerformance(delta);
        // Spring joints whose rest the file's idle loops animate: back to
        // their loaded pose before the mixer (see vrm_extras.js).
        if (this.vrm) restoreSpringRest(this._vrmExtras);
        if (this.mixer) this.mixer.update(delta);
        this._roomMixer?.update(delta);
        // Clip releases queued during that update (finished events, stop
        // requests) happen here: the bones hold the clip's final frame, and
        // the idle takes over cleanly on the next update.
        this._flushReleases(this);
        // Cursor collider + wind, and the light rig / contact shadow that
        // track the base avatar — before any vrm.update so this frame's
        // spring-bone step sees the new collider position and gravity.
        this._updateCursorTouch(delta);
        this._updateLightRig();
        // Combo partner ticks with the same delta as the base mixer, so the
        // two clips stay in sync; vrm.update drives its spring bones (hair /
        // clothes) — the partner gets no blink/lipsync/gaze, only animation.
        if (this._comboPartner) {
            this._comboPartner.mixer.update(delta);
            try { this._comboPartner.vrm.update(delta); } catch (e) { /* non-fatal */ }
        }
        if (this.vrm) {
            // Order matters: idle bones first (sets base pose), then mixer if any
            // overrides them, then face-level adjustments on top.
            const dancePose = this._perf ? this._capturePerformancePose() : null;
            this._applyIdle(this, delta);
            this._applyReturnBlend(this, delta);
            if (this._perf) this._applyPerformance(delta, dancePose);
            this._applyNeuralMotion(this, delta);
            this._applyFaceViewerLayer(this, delta);
            this._face.update(delta);
            this._applyBlink(this);
            this._applyBreath(this);
            this._applyEyeSaccade(delta);
            this._applyEyeRange();
            this._applyVowels(this);
            this._applyEmotion(this, delta);
            // Last on the face: the resting mouth only fills what lipsync
            // and emotion left silent (it MAX-blends, and zeroes itself the
            // moment there is speech).
            this._applyIdleMouth(this);
            // Physics/ragdoll write-back: after animation has posed the
            // normalized bones, before vrm.update copies them to the raw rig.
            for (const cb of this._preVRMUpdateCallbacks) {
                try { cb(delta, now); } catch (e) { /* non-fatal */ }
            }
            takeSpringRest(this._vrmExtras);
            applyEyelids(this.vrm, this._vrmExtras);
            try {
                this.vrm.expressionManager?.update?.();
                this.vrm.update(delta);
            } catch (e) { /* non-fatal */ }
            this._face.applyBound();
        }
        // Peer avatars (multi-agent calls): full facial + idle animation,
        // same pipeline as the base avatar, driven per-actor.
        if (this._peers.size) {
            for (const peer of this._peers.values()) {
                if (!peer.vrm) continue;
                restoreSpringRest(peer._vrmExtras);
                if (peer.mixer) peer.mixer.update(delta);
                this._flushReleases(peer);
                this._applyIdle(peer, delta);
                this._applyReturnBlend(peer, delta);
                this._applyNeuralMotion(peer, delta);
                this._applyFaceViewerLayer(peer, delta);
                peer._face.update(delta);
                this._applyBlink(peer);
                this._applyBreath(peer);
                this._applyEyeRange(peer);
                this._applyVowels(peer);
                this._applyEmotion(peer, delta);
                this._applyIdleMouth(peer);
                takeSpringRest(peer._vrmExtras);
                applyEyelids(peer.vrm, peer._vrmExtras);
                try {
                    peer.vrm.expressionManager?.update?.();
                    peer.vrm.update(delta);
                } catch (e) { /* non-fatal */ }
                peer._face.applyBound();
            }
        }
        // Your own avatar: just a body — walk cycle or idle, springs.
        const self = this._self;
        if (self?.vrm) {
            restoreSpringRest(self._vrmExtras);
            self.mixer?.update(delta);
            this._flushReleases(self);
            this._applyIdle(self, delta);
            this._applyReturnBlend(self, delta);
            takeSpringRest(self._vrmExtras);
            try { self.vrm.update(delta); } catch (e) { /* non-fatal */ }
        }
        // You beside them: after them all, sitting on a posed head.
        this._onscreen.update(delta);
        if (!this._xrActive && this._fpActive() && !this._stageCam) {
            // Walking as yourself: the camera is your eyes.
            this._updateFirstPersonCamera();
            this._updateStaging(delta);
        } else if (!this._xrActive && this._roam) {
            // Roaming: the one fixed shot, the page moves the host.
            this._applyRoamCamera();
        } else if (!this._xrActive && this._stageCam) {
            // A performance's concert camera owns the view while it runs.
            this._updateStageCamera(delta);
        } else if (!this._xrActive) {
            // After movement so the follow-cam tracks the freshly advanced position.
            this._updateFollowCamera(delta);
            this._updateStaging(delta);
            this._updateAutoCamera(delta);
            this._updateGestureZoom(delta);
        } else {
            // Place the viewer in front of the avatar on the first frame the
            // reference space is available (it can be null at sessionstart).
            if (this._xrPendingRecenter && this.renderer.xr.getReferenceSpace?.()) {
                this._xrPendingRecenter = false;
                this.recenterXR();
            }
            // XR per-frame consumers (controllers, proximity touch) run AFTER
            // vrm.update so bone world matrices reflect this frame's pose.
            for (const cb of this._xrFrameCallbacks) {
                try { cb(delta, now); } catch (e) { /* non-fatal */ }
            }
        }

        const markCam = this._xrActive ? this.renderer.xr.getCamera() : this.camera;
        this._moodMarks?.update(delta, this.getHeadWorldPosition(), markCam);
        for (const peer of this._peers.values()) {
            peer._moodMarks?.update(delta, this.getHeadWorldPosition(undefined, peer), markCam);
        }
        if (this._ambience?.active) {
            // Camera + head for screen-anchored systems (the focus lines).
            const view = (this._ambienceView ||= { camera: null, head: null });
            view.camera = this._xrActive ? this.renderer.xr.getCamera() : this.camera;
            view.head = this.getHeadWorldPosition(this._ambienceHead ||= new this.libs.THREE.Vector3());
            this._ambience.update(delta, this.vrm?.scene.position || null,
                this.renderer.getDrawingBufferSize(this._sizeScratch ||= new this.libs.THREE.Vector2()).y, view);
        }
        if (this._toolProps?.active) {
            this._toolProps.update(delta,
                this.renderer.getDrawingBufferSize(this._sizeScratch ||= new this.libs.THREE.Vector2()).y);
        }
        if (this._bgPortal?.active) this._bgPortal.update(delta);
        if (!this._xrActive) {
            for (const cb of this._frameCallbacks) {
                try { cb(delta, now); } catch (e) { console.error("[voice] frame callback failed", e); }
            }
            this._updatePortraitBlur();
        }
        this._draw();
    }

    // ── WebXR ───────────────────────────────────────────────────────────

    /** Resolve true if the browser/headset can present an immersive VR session.
     *  Gates the "Enter VR" affordance in the UI. */
    static async isXRSupported() {
        if (typeof navigator === "undefined" || !navigator.xr) return false;
        try { return await navigator.xr.isSessionSupported("immersive-vr"); }
        catch (e) { return false; }
    }

    /** Enter an immersive session. mode is "immersive-vr" (skybox backdrop) or
     *  "immersive-ar" (passthrough — the companion appears in the real room).
     *  AR silently falls back to VR where unsupported. MUST be called from a
     *  user gesture (WebXR requirement). The heavy lifting (dolly rig, loop
     *  switch, environment) happens in _onXRSessionStart once the session is
     *  actually granted. */
    async enterXR(mode = "immersive-vr") {
        await this._ensureRenderer();
        if (!navigator.xr) throw new Error("WebXR is not available in this browser.");
        let useMode = mode;
        if (mode === "immersive-ar") {
            const arOk = await navigator.xr.isSessionSupported("immersive-ar").catch(() => false);
            if (!arOk) useMode = "immersive-vr";
        }
        this.renderer.xr.enabled = true;
        this.renderer.xr.setReferenceSpaceType("local-floor");
        if (!this._xrListenersWired) {
            this.renderer.xr.addEventListener("sessionstart", () => this._onXRSessionStart());
            this.renderer.xr.addEventListener("sessionend", () => this._onXRSessionEnd());
            this._xrListenersWired = true;
        }
        const session = await navigator.xr.requestSession(useMode, {
            // plane-detection feeds real-room colliders (ragdoll vs actual
            // furniture) where the browser supports it — Quest browser does,
            // Pico 4's does not yet; unsupported optional features are
            // silently ignored per the WebXR spec.
            optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking",
                "plane-detection", "mesh-detection"],
        });
        this._xrMode = useMode;
        await this.renderer.xr.setSession(session);
        return useMode;
    }

    /** Recenter the view (DeoVR-style "reset view"): re-place the viewer so the
     *  CURRENT head pose ends up standing `distance` in front of the avatar,
     *  facing her — without reloading. Uses the WebXR-native reference-space
     *  offset (getOffsetReferenceSpace / setReferenceSpace), the robust standard
     *  approach; full-pose so it also works lying on your back. */
    recenterXR({ distance = XR_DOLLY_DISTANCE } = {}) {
        if (!this._xrActive || !this.renderer?.xr || !this.libs) return;
        if (typeof XRRigidTransform === "undefined") return;
        // Passthrough/AR sessions must stay gravity- and floor-aligned: the
        // real room is visible, so any vertical offset or tilt in the
        // reference space visibly detaches the virtual content (and the
        // physics floor at y=0) from the physical floor. Full-pose recenter
        // (below) is only for immersive-vr, where it enables lying-back use.
        if (this._xrMode === "immersive-ar") return this._recenterXRYawOnly(distance);
        const xr = this.renderer.xr;
        const refSpace = xr.getReferenceSpace?.();
        const xrCam = xr.getCamera?.();
        if (!refSpace || !xrCam) return;
        const { THREE } = this.libs;

        // Target head pose T: standing `distance` in front of the avatar at her
        // eye height, looking straight at her. Avatar faces +Z, so "in front" is
        // +Z. A full pose (position + orientation), so mapping the live head
        // onto it reorients everything — it works lying on your back too.
        const ax = this.vrm?.scene?.position?.x || 0;
        const az = this.vrm?.scene?.position?.z || 0;
        const head = this.getHeadWorldPosition(this._rcHead ||= new THREE.Vector3());
        const hy = head ? head.y : (this._headWorldY ?? FACE_FALLBACK_HEAD_Y);
        const eye = (this._rcEye ||= new THREE.Vector3()).set(ax, hy, az + distance);
        const tgt = (this._rcTgt ||= new THREE.Vector3()).set(ax, hy, az);
        const up = (this._rcUp ||= new THREE.Vector3()).set(0, 1, 0);
        const one = (this._rcOne ||= new THREE.Vector3()).set(1, 1, 1);
        const lookM = (this._rcLook ||= new THREE.Matrix4()).lookAt(eye, tgt, up);
        const tQuat = (this._rcTQ ||= new THREE.Quaternion()).setFromRotationMatrix(lookM);
        const T = (this._rcT ||= new THREE.Matrix4()).compose(eye, tQuat, one);

        // Live head pose C in current scene coords (== the current reference
        // space frame, since three renders the scene in reference-space coords).
        const cPos = xrCam.getWorldPosition(this._rcP ||= new THREE.Vector3());
        const cQuat = xrCam.getWorldQuaternion(this._rcQ ||= new THREE.Quaternion());
        const C = (this._rcC ||= new THREE.Matrix4()).compose(cPos, cQuat, one);

        // originOffset = C · T⁻¹, so the new viewer pose = offset⁻¹ · C = T.
        // This is the WebXR-native recenter (getOffsetReferenceSpace) — robust,
        // and it never "flings" the camera the way ad-hoc dolly math does.
        const Tinv = (this._rcTinv ||= new THREE.Matrix4()).copy(T).invert();
        const offset = (this._rcOff ||= new THREE.Matrix4()).copy(C).multiply(Tinv);
        const oPos = (this._rcOPos ||= new THREE.Vector3());
        const oQuat = (this._rcOQuat ||= new THREE.Quaternion());
        offset.decompose(oPos, oQuat, this._rcOScale ||= new THREE.Vector3());

        try {
            const xform = new XRRigidTransform(
                { x: oPos.x, y: oPos.y, z: oPos.z, w: 1 },
                { x: oQuat.x, y: oQuat.y, z: oQuat.z, w: oQuat.w },
            );
            xr.setReferenceSpace(refSpace.getOffsetReferenceSpace(xform));
        } catch (e) {
            console.error("[voice] recenter failed", e);
        }
    }

    /** Floor-preserving recenter for AR/passthrough sessions: the offset is
     *  built from the head's YAW and horizontal position only, with the
     *  target eye kept at the CURRENT physical head height — so it contains
     *  no vertical translation and no pitch/roll. local-floor's y=0 stays
     *  glued to the real floor, which passthrough alignment and the ragdoll
     *  floor both depend on. Same offset math as the full-pose version, with
     *  C and T reduced to gravity-aligned poses. */
    _recenterXRYawOnly(distance) {
        const xr = this.renderer.xr;
        const refSpace = xr.getReferenceSpace?.();
        const xrCam = xr.getCamera?.();
        if (!refSpace || !xrCam) return;
        const { THREE } = this.libs;
        const ax = this.vrm?.scene?.position?.x || 0;
        const az = this.vrm?.scene?.position?.z || 0;

        // Live head pose reduced to yaw + position.
        const cPos = xrCam.getWorldPosition(this._rcP ||= new THREE.Vector3());
        const cQuat = xrCam.getWorldQuaternion(this._rcQ ||= new THREE.Quaternion());
        const fwd = (this._rcFwd ||= new THREE.Vector3()).set(0, 0, -1).applyQuaternion(cQuat);
        fwd.y = 0;
        const yaw = fwd.lengthSq() > 1e-6 ? Math.atan2(-fwd.x, -fwd.z) : 0;
        const up = (this._rcUp ||= new THREE.Vector3()).set(0, 1, 0);
        const one = (this._rcOne ||= new THREE.Vector3()).set(1, 1, 1);
        const cYawQ = (this._rcTQ ||= new THREE.Quaternion()).setFromAxisAngle(up, yaw);
        const C = (this._rcC ||= new THREE.Matrix4()).compose(cPos, cYawQ, one);

        // Target: standing `distance` in front of the avatar (+Z side) at the
        // SAME physical eye height, facing her — facing -Z is yaw 0.
        const eye = (this._rcEye ||= new THREE.Vector3()).set(ax, cPos.y, az + distance);
        const tQuat = (this._rcTQ2 ||= new THREE.Quaternion()).identity();
        const T = (this._rcT ||= new THREE.Matrix4()).compose(eye, tQuat, one);

        const Tinv = (this._rcTinv ||= new THREE.Matrix4()).copy(T).invert();
        const offset = (this._rcOff ||= new THREE.Matrix4()).copy(C).multiply(Tinv);
        const oPos = (this._rcOPos ||= new THREE.Vector3());
        const oQuat = (this._rcOQuat ||= new THREE.Quaternion());
        offset.decompose(oPos, oQuat, this._rcOScale ||= new THREE.Vector3());
        try {
            const xform = new XRRigidTransform(
                { x: oPos.x, y: oPos.y, z: oPos.z, w: 1 },
                { x: oQuat.x, y: oQuat.y, z: oQuat.z, w: oQuat.w },
            );
            xr.setReferenceSpace(refSpace.getOffsetReferenceSpace(xform));
        } catch (e) {
            console.error("[voice] recenter (yaw-only) failed", e);
        }
    }

    /** Switch the XR backdrop within the active session. "passthrough" clears
     *  the scene so the headset's real-world feed shows; "skybox" paints an
     *  opaque backdrop that occludes passthrough for a contained VR look.
     *  In an immersive-ar session this toggles the AR↔VR feel with NO session
     *  restart (an immersive-vr session can only ever show the skybox). */
    setXREnvironment(envMode) {
        if (!this._xrActive) return;
        this._xrEnvMode = envMode === "passthrough" ? "passthrough" : "skybox";
        this._applyXREnvironment();
    }

    /** Flip passthrough ↔ skybox. Returns the new mode (or null if not in XR). */
    toggleXREnvironment() {
        if (!this._xrActive) return null;
        if (this._xrMode !== "immersive-ar") {
            // No passthrough available in a VR session — stay on skybox.
            this.setXREnvironment("skybox");
            return "skybox";
        }
        const next = this._xrEnvMode === "passthrough" ? "skybox" : "passthrough";
        this.setXREnvironment(next);
        return next;
    }

    _applyXREnvironment() {
        const room = this._room;
        if (this._xrEnvMode === "passthrough") {
            // Real-world passthrough: hide any GLB scene so it doesn't clip
            // with the headset's camera feed.
            this.scene.background = null;
            this.renderer.setClearAlpha?.(0);
            if (room) room.visible = false;
        } else {
            // Virtual world: show the GLB scene if one is loaded (it IS the
            // environment) with an opaque clear behind any gaps; otherwise
            // paint a solid skybox so it isn't an empty void.
            if (room) {
                room.visible = true;
                this.scene.background = null;
                this.renderer.setClearColor?.(XR_VR_BG, 1);
            } else {
                this.scene.background = new this.libs.THREE.Color(XR_VR_BG);
                this.renderer.setClearAlpha?.(1);
            }
        }
    }

    /** Leave the active immersive session. session.end() dispatches "sessionend",
     *  which routes to _onXRSessionEnd for teardown. */
    async exitXR() {
        const session = this.renderer?.xr?.getSession?.();
        if (session) {
            try { await session.end(); } catch (e) { /* _onXRSessionEnd still runs */ }
        } else if (this._xrActive) {
            this._onXRSessionEnd();
        }
    }

    _onXRSessionStart() {
        if (this._xrActive) return;
        this._xrActive = true;
        // Stop the flat rAF loop — the headset drives frames from here on.
        this._cancelRaf();
        this._disableOrbit();
        // Capture the base reference space (may be null until the first frame)
        // and defer initial placement to the first XR frame, when the viewer
        // pose is available. No dolly — placement is a reference-space offset.
        this._xrBaseRefSpace = this.renderer.xr.getReferenceSpace?.() || null;
        this._xrPendingRecenter = true;
        // Environment start state. A GLB scene background is itself the world,
        // so start in "virtual" (scene visible, passthrough off) — otherwise the
        // GLB geometry clips with passthrough. With no scene, an AR session
        // starts in passthrough (the companion in your real room).
        this._savedSceneBackground = this.scene.background;
        const hasScene = !!this._room || this._currentBackground?.type === "scene";
        this._xrEnvMode = (this._xrMode === "immersive-ar" && !hasScene) ? "passthrough" : "skybox";
        this._applyXREnvironment();
        // First person's body isn't wanted in the headset.
        this._syncSelf();
        this.renderer.setAnimationLoop(() => this._renderFrame());
        // Notify VR add-ons (renderer is the WebGLRenderer; controllers parent
        // to ctx.scene — their poses already include the reference-space offset).
        const ctx = {
            renderer: this.renderer,
            scene: this.scene,
            camera: this.camera,
            THREE: this.libs.THREE,
            mode: this._xrMode,
        };
        for (const l of this._xrSessionListeners) {
            try { l.onStart?.(ctx); } catch (e) { /* non-fatal */ }
        }
    }

    _onXRSessionEnd() {
        if (!this._xrActive) return;
        this.renderer.setAnimationLoop(null);
        // Let VR add-ons dispose their controllers/meshes BEFORE the dolly
        // (their parent) is torn down.
        for (const l of this._xrSessionListeners) {
            try { l.onEnd?.(); } catch (e) { /* non-fatal */ }
        }
        // Drop any recenter offset so the next session starts from a clean origin.
        if (this._xrBaseRefSpace) {
            try { this.renderer.xr.setReferenceSpace(this._xrBaseRefSpace); } catch (e) { /* non-fatal */ }
        }
        this._xrBaseRefSpace = null;
        this._xrPendingRecenter = false;
        if (this._savedSceneBackground !== undefined) {
            this.scene.background = this._savedSceneBackground;
            this._savedSceneBackground = undefined;
        }
        // Un-hide the GLB scene (passthrough mode may have hidden it) so the
        // flat view shows it again.
        if (this._room) this._room.visible = true;
        // alpha:true renderer composites over the CSS host background in flat mode.
        this.renderer.setClearAlpha?.(0);
        this._xrActive = false;
        this._xrMode = null;
        this._syncSelf();   // back to first person's body, if that's the mode
        // Re-frame the flat camera and resume the rAF loop.
        this._applyCameraPreset();
        if (this._fullBody) this._enableOrbit();
        if (!this.rafHandle) this._loop();
    }

    /** World-space position of the VRM head bone, for positioning a spatial
     *  audio PannerNode at the avatar's mouth. Returns a (reused) Vector3 or
     *  null if no VRM is loaded. Valid after the per-frame vrm.update(). */
    getHeadWorldPosition(out, actor = this) {
        const head = actor.vrm?.humanoid?.getNormalizedBoneNode?.("head");
        if (!head || !this.libs) return null;
        const v = out || (this._headWorldScratch ||= new this.libs.THREE.Vector3());
        return head.getWorldPosition(v);
    }

    /** HMD listener pose for spatial audio: world position + forward/up unit
     *  vectors of the XR camera, as plain numbers (keeps three out of
     *  voice_service). Null outside an XR session. */
    getXRListenerPose() {
        const xrCam = this.renderer?.xr?.getCamera?.();
        if (!xrCam || !this.libs) return null;
        const { THREE } = this.libs;
        const p = (this._lp ||= new THREE.Vector3());
        const q = (this._lq ||= new THREE.Quaternion());
        const f = (this._lf ||= new THREE.Vector3());
        const u = (this._lu ||= new THREE.Vector3());
        xrCam.getWorldPosition(p);
        xrCam.getWorldQuaternion(q);
        f.set(0, 0, -1).applyQuaternion(q);
        u.set(0, 1, 0).applyQuaternion(q);
        return {
            px: p.x, py: p.y, pz: p.z,
            fx: f.x, fy: f.y, fz: f.z,
            ux: u.x, uy: u.y, uz: u.z,
        };
    }

    /** Humanoid bone nodes the proximity touch-detector tests hands against.
     *  Re-call after every avatar swap (the humanoid is rebuilt by loadVRM). */
    getHumanoidBones() {
        const h = this.vrm?.humanoid;
        if (!h) return [];
        const out = [];
        for (const name of XR_TOUCH_BONES) {
            const node = h.getNormalizedBoneNode?.(name);
            if (node) out.push({ name, node });
        }
        return out;
    }

    // ── Lighting presets ─────────────────────────────────────────────────
    // See LIGHTING_PRESETS. One rig is built once; presets only retune it.

    _buildLightRig() {
        const { THREE } = this.libs;
        const ambient = new THREE.AmbientLight(0xffffff, 0.7);
        const key = new THREE.DirectionalLight(0xffffff, 1.2);
        key.position.set(0.5, 1.5, 1);
        key.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
        // Ortho shadow frustum sized to one standing character; the light is
        // re-aimed at the avatar every frame (_updateLightRig) so this box
        // never has to cover a whole room.
        const cam = key.shadow.camera;
        cam.near = 0.1; cam.far = 12;
        cam.left = -1.8; cam.right = 1.8; cam.top = 2.2; cam.bottom = -1.8;
        key.shadow.bias = -0.0004;
        key.shadow.normalBias = 0.02;
        const fill = new THREE.DirectionalLight(0xffffff, 0);
        fill.visible = false;
        const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0);
        hemi.visible = false;
        // Directional lights aim at their .target — added to the scene so
        // their world matrices update when we move them with the avatar.
        this.scene.add(ambient, key, key.target, fill, fill.target, hemi);

        // Contact shadow on flat / transparent backdrops: a shadow-only plane
        // at the avatar's feet (the mascot's transparent window included).
        // Hidden while a 3D room is loaded, whose own floor receives the
        // shadow instead.
        const catcher = new THREE.Mesh(
            new THREE.PlaneGeometry(8, 8),
            new THREE.ShadowMaterial({ opacity: SHADOW_CATCHER_OPACITY, transparent: true, depthWrite: false }),
        );
        catcher.name = "shadow-catcher";
        catcher.rotation.x = -Math.PI / 2;
        catcher.receiveShadow = true;
        catcher.visible = false;
        this.scene.add(catcher);

        this._lights = { ambient, key, fill, hemi };
        this._shadowCatcher = catcher;
    }

    /** Switch the light rig to a LIGHTING_PRESETS entry (unknown → default).
     *  Safe before the renderer exists — the id is remembered and applied
     *  by _initRenderer. */
    setLightingPreset(id) {
        const preset = LIGHTING_PRESETS[id] || LIGHTING_PRESETS.default;
        this._lightingPreset = LIGHTING_PRESETS[id] ? id : "default";
        if (!this._lights || !this.renderer) return;
        const { THREE } = this.libs;
        const { ambient, key, fill, hemi } = this._lights;
        const setDir = (light, spec) => {
            if (!spec) { light.visible = false; light.intensity = 0; return; }
            light.visible = true;
            light.color.set(spec.color);
            light.intensity = spec.intensity;
        };
        ambient.color.set(preset.ambient.color);
        ambient.intensity = preset.ambient.intensity;
        setDir(key, preset.key);
        setDir(fill, preset.fill);
        if (preset.hemi) {
            hemi.visible = true;
            hemi.color.set(preset.hemi.sky);
            hemi.groundColor.set(preset.hemi.ground);
            hemi.intensity = preset.hemi.intensity;
        } else {
            hemi.visible = false;
            hemi.intensity = 0;
        }
        this._setShadows(!!preset.shadow || this._toyKeyCasts());
        this._applyLightLevels(preset);
        for (const vrm of this._allVrms()) this._applyAvatarLook(vrm.scene);
        this._updateLightRig();
    }

    /** The key light's shadow on or off — the preset's, or a toy lamp's
     *  while one is the key (setToyKeyLight). */
    _setShadows(on) {
        const { THREE } = this.libs;
        this._lights.key.castShadow = on;
        if (this.renderer.shadowMap.enabled === on) return;
        this.renderer.shadowMap.enabled = on;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        // Shader programs bake in whether shadow maps are sampled —
        // force a recompile so the toggle shows without a reload.
        this.scene.traverse((obj) => {
            if (!obj.isMesh) return;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) if (m) m.needsUpdate = true;
        });
    }

    /** Patch an MToon material's rim to follow the lights (RIM_PATCH), once;
     *  false when this three-vrm's shader no longer matches. */
    _directionalRim(m) {
        if (m.uniforms.rxRimDirectional) return true;
        let src = m.fragmentShader;
        for (const [from, to] of RIM_PATCH) {
            if (!src.includes(from)) {
                if (!this._rimPatchWarned) console.warn("[avatar] MToon shader changed; the rim stays view-only:", from);
                this._rimPatchWarned = true;
                return false;
            }
            src = src.replaceAll(from, to);
        }
        m.fragmentShader = src;
        m.uniforms.rxRimDirectional = { value: false };
        m.needsUpdate = true;
        return true;
    }

    /** Per-avatar half of a preset: meshes cast and receive the key light's
     *  shadow (rooms only receive — see loadRoom; only visible on shadow
     *  presets), and MToon materials get the preset's parametric rim,
     *  following the lights (RIM_PATCH) — or their authored rim back when
     *  the preset has none. Every texture also
     *  gets the GPU's maximum anisotropic filtering, as room textures do
     *  (see loadRoom), so hair cards and clothing seen at an angle stay
     *  crisp — a no-op after the first run. Runs at load and on every
     *  preset switch. */
    _applyAvatarLook(root) {
        const preset = LIGHTING_PRESETS[this._lightingPreset] || LIGHTING_PRESETS.default;
        const rim = preset.rim;
        const saved = this._rimOriginals ||= new WeakMap();
        const maxAniso = this.renderer?.capabilities.getMaxAnisotropy?.() || 1;
        root?.traverse?.((obj) => {
            if (!obj.isMesh) return;
            obj.castShadow = true;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
                if (!m) continue;
                // MToon keeps its textures in uniforms; standard materials
                // as plain properties.
                const values = [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u?.value)];
                for (const tex of values) {
                    if (tex?.isTexture && tex.anisotropy !== maxAniso) {
                        tex.anisotropy = maxAniso;
                        tex.needsUpdate = true;
                    }
                }
                if (!m.isMToonMaterial) continue;
                let orig = saved.get(m);
                if (!orig) {
                    orig = {
                        color: m.parametricRimColorFactor.clone(),
                        power: m.parametricRimFresnelPowerFactor,
                        lift: m.parametricRimLiftFactor,
                        mix: m.rimLightingMixFactor,
                    };
                    saved.set(m, orig);
                }
                if (rim) {
                    const scale = RIM_HAIR_RE.test(m.name || "") ? RIM_HAIR_SCALE : 1;
                    m.parametricRimColorFactor.set(rim.color).multiplyScalar(rim.strength * scale);
                    m.parametricRimFresnelPowerFactor = RIM_FRESNEL_POWER;
                    m.parametricRimLiftFactor = 0;
                    m.rimLightingMixFactor = RIM_LIGHTING_MIX;
                } else {
                    m.parametricRimColorFactor.copy(orig.color);
                    m.parametricRimFresnelPowerFactor = orig.power;
                    m.parametricRimLiftFactor = orig.lift;
                    m.rimLightingMixFactor = orig.mix;
                }
                if (this._directionalRim(m)) m.uniforms.rxRimDirectional.value = !!rim;
            }
        });
    }

    /** Per frame: keep the rig (and its shadow frustum) centred on the base
     *  avatar, and park the contact shadow under its feet. */
    _updateLightRig() {
        const lights = this._lights;
        if (!lights) return;
        const preset = LIGHTING_PRESETS[this._lightingPreset] || LIGHTING_PRESETS.default;
        const anchor = this.vrm?.scene?.position;
        const ax = anchor?.x || 0, az = anchor?.z || 0;
        const aim = (light, spec) => {
            if (!spec) return;
            light.position.set(ax + spec.pos[0], spec.pos[1], az + spec.pos[2]);
            light.target.position.set(ax, 0.9, az);
        };
        aim(lights.key, preset.key);
        aim(lights.fill, preset.fill);
        // Lamps on: the room's light eases down (setToyDim), a step a frame.
        const want = this._toyDim ?? 1, now = this._toyDimNow ?? 1;
        if (want !== now) {
            this._toyDimNow = Math.abs(want - now) < 0.02 ? want : now + Math.sign(want - now) * 0.02;
            this._applyLightLevels(preset);
        }
        this._aimToyKey(preset);
        const catcher = this._shadowCatcher;
        if (catcher) {
            catcher.visible = lights.key.castShadow && !!this.vrm && !this._room && !this._xrActive;
            if (catcher.visible) {
                catcher.position.set(ax, (this._meshBottomY ?? 0) + 0.002, az);
            }
        }
    }

    // ── Effects presets ──────────────────────────────────────────────────
    // See EFFECTS_PRESETS. The glow pass (LookPost) only exists while the
    // preset uses one; the CSS half lives on the full-screen host.

    /** Switch post-processing to an EFFECTS_PRESETS entry (unknown → off).
     *  Safe before the renderer exists — the id is remembered and applied
     *  by _initRenderer. */
    setEffectsPreset(id) {
        this._effectsPreset = EFFECTS_PRESETS[id] ? id : "off";
        if (!this.renderer) return;
        const preset = EFFECTS_PRESETS[this._effectsPreset];
        if (preset.bloom) {
            this._look ||= new LookPost(this.libs.THREE, this.renderer);
            this._look.configure(preset.bloom);
        } else if (this._look) {
            this._look.dispose();
            this._look = null;
        }
        this._applyLookToActiveHost();
    }

    /** Draw the frame onto the canvas — through the glow pass while one is
     *  on, then the art style while one is on. Every flat-mode render goes
     *  through here (the loop, selfies, the mascot's alpha hit-test) so the
     *  canvas never flips between looks; XR renders straight to the headset.
     *  `art: false` draws the plain frame (the Manga photoshoot inks its own
     *  and needs the figure apart from the backdrop), `backdrop: false`
     *  paints the characters alone (a transparent selfie). Callers passing
     *  either draw once more with no options after reading the canvas. */
    _draw({ art = true, backdrop = true } = {}) {
        if (this._art && art && !this._xrActive) {
            const drawn = this._art.render(this.scene, this.camera, {
                look: this._look, backdrop: backdrop ? this._artBackdrop() : null,
            });
            if (drawn) return;
            if (!this._art.active) {   // faded all the way out
                this._art.dispose();
                this._art = null;
            }
        }
        if (this._look && !this._xrActive) this._look.render(this.scene, this.camera);
        else this.renderer.render(this.scene, this.camera);
    }

    // ── Art style ────────────────────────────────────────────────────────
    // The whole frame repainted in a medium (services/art_style.js). On the
    // full-screen host the backdrop is painted too — the CSS layer under the
    // canvas is handed to the art pass as a texture and the painting comes
    // out opaque over it. Everywhere else (the see-through mascot, mini
    // hosts) only the characters are painted and the canvas keeps its alpha.

    /** Look → Art style: an ART_STYLES id or 'off'. The pass only exists
     *  while a style shows or is fading out; before the renderer exists the
     *  id is remembered and applied by _initRenderer. */
    setArtStyle(id) {
        this._artPref = id || "off";
        if (!this.renderer) return;
        if (this._artPref !== "off") this._art ||= new ArtStyle(this.libs.THREE, this.renderer);
        this._art?.set(this._artPref);
    }

    /** What the art pass paints under the characters: the backdrop video's
     *  current frame, or the host's CSS background (image, gradient or
     *  colour) — full-screen host only, null elsewhere. */
    _artBackdrop() {
        const host = this.activeCanvas;
        if (!host?.classList?.contains("o_voice_avatar_canvas--full")) return null;
        const video = this._bgVideoEl;
        if (video && video.readyState >= 2 && video.videoWidth) {
            return { source: video, width: video.videoWidth, height: video.videoHeight, key: video.src };
        }
        return this._artCssBackdrop(host);
    }

    /** The host's CSS background as a texture source, cached on its inline
     *  style, classes and size. An image background loads as an <img>;
     *  anything else (the gradient presets, the SCSS default, solid colours)
     *  is rasterised through an SVG foreignObject at the host's CSS size —
     *  the browser draws its own gradient, so nothing is approximated.
     *  Loading is async: until it lands, the background colour stands in. */
    _artCssBackdrop(host) {
        const w = host.clientWidth || 1, h = host.clientHeight || 1;
        const key = `${host.className}|${host.style.cssText}|${w}x${h}`;
        const cache = this._artBackdropCache;
        if (cache?.key === key) return cache.backdrop;
        const style = host.ownerDocument.defaultView.getComputedStyle(host);
        const color = style.backgroundColor;
        const image = style.backgroundImage;
        const entry = { key, backdrop: { color, key } };
        this._artBackdropCache = entry;
        const url = /^url\("?(.*?)"?\)$/.exec(image || "")?.[1];
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
            if (this._artBackdropCache !== entry) return;
            if (url) {
                entry.backdrop = { source: img, width: img.naturalWidth, height: img.naturalHeight, color, key };
                return;
            }
            // Draw the SVG onto a canvas so the texture upload reads plain
            // pixels (and a taint shows up here, not inside WebGL).
            const canvas = host.ownerDocument.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            try {
                canvas.getContext("2d").drawImage(img, 0, 0, w, h);
                canvas.getContext("2d").getImageData(0, 0, 1, 1);
                entry.backdrop = { source: canvas, width: w, height: h, color, key };
            } catch (e) { /* tainted — keep the colour */ }
        };
        if (url) {
            img.src = url;
        } else if (image && image !== "none") {
            const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
            img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
                `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`
                + `<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" `
                + `style="width:${w}px;height:${h}px;background-color:${esc(color)};background-image:${esc(image)}"/>`
                + "</foreignObject></svg>");
        }
        return entry.backdrop;
    }

    /** Host-dependent half of the effects preset. The glow spills past the
     *  avatar everywhere but the see-through mascot, where a halo over the
     *  desktop reads as a smudge and would widen the ghost-mode hit area.
     *  The CSS overlay (para tint, vignette, grain) covers backdrop and
     *  avatar alike, on hosts that paint a backdrop only (the full-screen
     *  view, the mascot with its backdrop on); it is positioned, so it
     *  paints above the (static) canvas, and the host's stacking context
     *  keeps it below the view's controls. The Portrait blur is re-derived
     *  for the new host on the next frame. Runs on preset switches and on
     *  every reparent. */
    _applyLookToActiveHost() {
        const host = this.activeCanvas;
        this._look?.setSpill(!host?.classList?.contains("o_voice_avatar_canvas--mascot") || this._mascotBackdrop);
        this._portraitBlur = null;
        this._lookFxEl?.remove();
        this._lookFxEl = null;
        const preset = EFFECTS_PRESETS[this._effectsPreset] || EFFECTS_PRESETS.off;
        const layers = [];
        if (preset.para) {
            const { color, reach } = preset.para;
            const corner = (at) => `radial-gradient(circle farthest-corner at ${at}, ${color} 0%, transparent ${reach}%)`;
            layers.push({ background: `${corner("0% 0%")}, ${corner("100% 100%")}`, mixBlendMode: "multiply" });
        }
        if (preset.vignette) layers.push({ background: ueVignette(preset.vignette) });
        if (preset.grain) {
            layers.push({
                inset: "-100px", backgroundImage: grainTile(preset.grain.scale),
                mixBlendMode: "overlay", opacity: String(preset.grain.opacity),
            });
        }
        if (!layers.length || !this._hostPaintsBackdrop(host)) return;
        const doc = host.ownerDocument;
        const fx = doc.createElement("div");
        fx.setAttribute("aria-hidden", "true");
        Object.assign(fx.style, { position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden" });
        for (const layer of layers) {
            const el = doc.createElement("div");
            Object.assign(el.style, { position: "absolute", inset: "0" }, layer);
            fx.appendChild(el);
        }
        if (preset.grain) {
            fx.lastChild.animate?.(
                GRAIN_JUMPS.map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)`, easing: "steps(1, end)" })),
                { duration: 700, iterations: Infinity },
            );
        }
        host.appendChild(fx);
        this._lookFxEl = fx;
    }

    /** Portrait preset, per frame: blur the backdrop — a CSS layer under
     *  the transparent canvas, so backdrop-filter on the canvas blurs it
     *  while the avatar stays sharp — by the defocus a distant background
     *  gets through the live camera. Thin lens, full-frame equivalent: the
     *  focal length comes from the vertical FOV on a 24 mm sensor height,
     *  focus is on the head, the background at infinity, so the blur disc
     *  is c = f² / (N (s − f)). CSS blur() takes a Gaussian sigma, and a
     *  uniform disc of diameter D has sigma D/4 per axis. At f/4.5 the face
     *  view comes out near a 3%-of-frame-height disc, full body near 0.5%.
     *  Backdrop-painting hosts only (see _hostPaintsBackdrop); the style is
     *  written only when it changes. */
    _updatePortraitBlur() {
        const aperture = EFFECTS_PRESETS[this._effectsPreset]?.aperture;
        const host = this.activeCanvas;
        const head = aperture && this._hostPaintsBackdrop(host)
            ? this.getHeadWorldPosition() : null;
        let sigma = 0;
        if (head) {
            const sensor = 24;
            const f = sensor / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
            const s = Math.max(this.camera.position.distanceTo(head) * 1000, f * 1.01);
            const discPx = (f * f) / (aperture * (s - f)) / sensor * host.clientHeight;
            sigma = Math.round(discPx) / 4;   // D/4, in quarter-pixel steps
        }
        if (sigma === this._portraitBlur) return;
        this._portraitBlur = sigma;
        const css = sigma > 0 ? `blur(${sigma}px)` : "";
        const canvas = this.renderer.domElement;
        canvas.style.backdropFilter = css;
        canvas.style.webkitBackdropFilter = css;
    }

    // ── Mood marks ───────────────────────────────────────────────────────
    // Manga emotion marks beside the head (services/mood_marks.js).

    /** The mood-marks look pref. The sprite system only exists while it is
     *  on; before the renderer exists this is a no-op and _initRenderer
     *  applies the stored pref. */
    setMoodMarks(on) {
        if (!this.scene) return;
        if (on) {
            this._moodMarks ||= new MoodMarks(this.libs.THREE, this.scene);
        } else if (this._moodMarks) {
            this._moodMarks.dispose();
            this._moodMarks = null;
            for (const peer of this._peers.values()) {
                peer._moodMarks?.dispose();
                peer._moodMarks = null;
            }
        }
    }

    // ── Ambience ─────────────────────────────────────────────────────────
    // Weather / atmosphere particles (services/ambience.js) behind the Look →
    // Ambience pref, plus the mood-reactive switch: a deliberate emotion
    // plays its ambience over the user's choice for as long as the face
    // holds it, then fades back. Both no-op before the renderer exists;
    // _initRenderer applies the stored prefs.

    /** Look → Ambience: 'off' | 'rain' | 'snow' | 'petals' | 'fireflies' | 'embers' | 'focus'.
     *  A changed pick also ends a mood burst still playing, so the choice
     *  shows at once. (The prefs event re-sends every look pref on any
     *  edit, hence the change check.) */
    setAmbience(id) {
        id = id || "off";
        const changed = id !== this._ambiencePref;
        this._ambiencePref = id;
        if (!this.scene) return;
        if (id !== "off") this._ambience ||= new Ambience(this.libs.THREE, this.scene);
        if (changed) this._ambience?.clearBurst();
        this._ambience?.set(id);
    }

    setMoodAmbience(on) {
        this._moodAmbience = !!on;
        if (!on) this._ambience?.clearBurst();
    }

    /** Mood-reactive: a deliberate emotion (never the automatic settle)
     *  plays its ambience at full strength for the face's reaction beat,
     *  EMOTION_DECAY_MS, then fades back to the user's pick. Lazy like
     *  setAmbience: the layer only exists once something asks for it. */
    _playMoodAmbience(name) {
        const id = this._moodAmbience && this.scene ? MOOD_AMBIENCE[name] : null;
        if (!id) return;
        this._ambience ||= new Ambience(this.libs.THREE, this.scene);
        this._ambience.burst(id, EMOTION_DECAY_MS / 1000);
    }

    // ── Cursor touch physics ─────────────────────────────────────────────
    // See TOUCH_TUNING. The cursor is projected onto a plane through the
    // avatar's hips facing the camera (nudged toward the camera so the
    // sphere reaches the front of the hair / skirt), a sphere collider eases
    // to that point, and the cursor's in-plane velocity becomes a decaying
    // "wind" written into the gravity of nearby spring joints. A click adds
    // a short radial impulse around the projected point.

    setTouchPhysics(enabled) {
        this._touchEnabled = !!enabled;
        if (!enabled && this._touch) {
            this._touch.hasCursor = false;
            this._touch.pendingTap = false;
        }
    }

    /** Feed one cursor sample (window-relative CSS px) — null when the
     *  cursor leaves the avatar surface. State only; the physics runs in
     *  _updateCursorTouch each frame. */
    touchCursor(point) {
        if (!point) {
            if (this._touch) this._touch.hasCursor = false;
            return;
        }
        if (!this._touchEnabled || this._xrActive) return;
        const canvas = this.activeCanvas;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const ndcX = ((point.x - rect.left) / rect.width) * 2 - 1;
        const ndcY = -(((point.y - rect.top) / rect.height) * 2 - 1);
        const t = this._ensureTouch();
        if (!t) return;
        const max = this._touchTuning.ndcMax;
        if (Math.abs(ndcX) > max || Math.abs(ndcY) > max) {
            t.hasCursor = false;
            return;
        }
        // First sample after a gap: the collider teleports to the cursor
        // instead of sweeping in from wherever it was parked.
        if (!t.hasCursor) t.snap = true;
        t.hasCursor = true;
        t.ndcX = ndcX;
        t.ndcY = ndcY;
    }

    /** A click on the avatar: radial impulse at the projected point. */
    touchTap(point) {
        this.touchCursor(point);
        const t = this._touch;
        if (t?.hasCursor) t.pendingTap = true;
    }

    _ensureTouch() {
        if (this._touch) return this._touch;
        const { THREE, VRMSpringBoneCollider, VRMSpringBoneColliderShapeSphere } = this.libs || {};
        if (!THREE || !VRMSpringBoneCollider || !this.scene) return null;
        const host = new THREE.Object3D();
        host.name = "cursor-touch";
        host.position.set(0, -100, 0);   // parked well below anything
        const collider = new VRMSpringBoneCollider(
            new VRMSpringBoneColliderShapeSphere({ radius: this._touchTuning.radius }),
        );
        host.add(collider);
        this.scene.add(host);
        this._touch = {
            host, collider,
            group: {
                colliders: [collider], name: "cursor",
                skip: (joint) => TOUCH_NO_COLLIDE_RE.test(joint.bone.name),
            },
            hasCursor: false, snap: true, ndcX: 0, ndcY: 0, ramp: 0,
            target: new THREE.Vector3(), prev: new THREE.Vector3(),
            vel: new THREE.Vector3(), wind: new THREE.Vector3(),
            pendingTap: false, tapPos: new THREE.Vector3(), tapT: Infinity,
            forcing: false,
        };
        for (const vrm of this._allVrms()) this._applySpringCollidersToVRM(vrm);
        return this._touch;
    }

    _allVrms() {
        const out = [];
        if (this.vrm) out.push(this.vrm);
        for (const peer of this._peers.values()) if (peer.vrm) out.push(peer.vrm);
        if (this._comboPartner?.vrm) out.push(this._comboPartner.vrm);
        return out;
    }

    _updateCursorTouch(delta) {
        const t = this._touch;
        if (!(delta > 0)) return;
        // A toy's breeze works without the cursor collider (touch physics
        // may be off).
        if (!t) {
            if (this._toyWind || this._toyForcing) this._applySpringForces(null, false, false, delta);
            return;
        }
        const { THREE } = this.libs;
        const tune = this._touchTuning;
        const s = this._touchScratch ||= {
            anchor: new THREE.Vector3(), normal: new THREE.Vector3(), hit: new THREE.Vector3(),
            plane: new THREE.Plane(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(),
            jointPos: new THREE.Vector3(), g: new THREE.Vector3(), tmp: new THREE.Vector3(),
        };
        const vrm = this.vrm;
        const live = t.hasCursor && this._touchEnabled && !this._xrActive && vrm && this.camera;
        let engaged = false;
        if (live) {
            const hips = vrm.humanoid?.getNormalizedBoneNode?.("hips");
            if (hips) hips.getWorldPosition(s.anchor); else s.anchor.copy(vrm.scene.position);
            s.normal.subVectors(this.camera.position, s.anchor);
            s.normal.y = 0;   // vertical plane: hair at the top and hem at the bottom sit at the same depth
            if (s.normal.lengthSq() > 1e-6) {
                s.normal.normalize();
                s.hit.copy(s.anchor).addScaledVector(s.normal, tune.planeOffset);
                s.plane.setFromNormalAndCoplanarPoint(s.normal, s.hit);
                s.ndc.set(t.ndcX, t.ndcY);
                s.ray.setFromCamera(s.ndc, this.camera);
                if (s.ray.ray.intersectPlane(s.plane, s.hit)) {
                    t.target.copy(s.hit);
                    if (t.snap) {
                        t.host.position.copy(t.target);
                        t.prev.copy(t.target);
                        t.vel.set(0, 0, 0);
                        t.snap = false;
                        t.ramp = 0;
                    } else {
                        t.host.position.lerp(t.target, 1 - Math.exp(-tune.followRate * delta));
                    }
                    engaged = true;
                }
            }
        }
        if (!engaged) {
            t.host.position.set(0, -100, 0);
            t.snap = true;
            t.ramp = 0;
            t.vel.set(0, 0, 0);
            t.pendingTap = false;
        }
        // The sphere grows in after landing so hair it appears inside is
        // eased aside instead of popping.
        t.ramp = Math.min(1, t.ramp + delta / Math.max(tune.radiusRamp, 1e-3));
        t.collider.shape.radius = tune.radius * t.ramp;
        // Fresh world matrix now: the spring-bone manager only refreshes the
        // collider itself, against whatever parent matrix it finds.
        t.host.updateMatrixWorld(true);

        // Cursor velocity (smoothed) → wind. Rises fast, dies slower, so a
        // quick sweep leaves a gust that settles over a fraction of a second.
        if (engaged) {
            s.tmp.subVectors(t.host.position, t.prev).divideScalar(delta);
            t.vel.lerp(s.tmp, 1 - Math.exp(-tune.velSmoothRate * delta));
        }
        t.prev.copy(t.host.position);
        // A drawing has no spring bones: the rig answers by itself.
        if (engaged) vrm.touch?.(t.host.position, t.vel, t.pendingTap);
        s.g.copy(t.vel).multiplyScalar(tune.windGain);
        const mag = s.g.length();
        if (mag > tune.windMax) s.g.multiplyScalar(tune.windMax / mag);
        const rising = s.g.lengthSq() > t.wind.lengthSq();
        t.wind.lerp(s.g, 1 - Math.exp(-(rising ? tune.windAttack : tune.windRelease) * delta));
        if (t.wind.lengthSq() < 1e-6) t.wind.set(0, 0, 0);

        if (t.pendingTap && engaged) {
            t.tapPos.copy(t.target);
            t.tapT = 0;
            t.pendingTap = false;
        }
        const tapActive = t.tapT < tune.tapDuration;
        if (tapActive) t.tapT += delta;
        const windActive = t.wind.lengthSq() > 0;
        if (!windActive && !tapActive && !this._toyWind) {
            if (t.forcing || this._toyForcing) {
                this._restoreTouchGravity();
                t.forcing = false;
                this._toyForcing = false;
            }
            return;
        }
        t.forcing = true;
        this._applySpringForces(t, windActive, tapActive, delta);
    }

    /** Every spring joint's gravity this frame: its own, plus the cursor's
     *  wind and tap (`t`, the touch state, when there is one), plus the
     *  toys' breeze (_toyWind). */
    _applySpringForces(t, windActive, tapActive, delta) {
        const { THREE } = this.libs;
        const tune = this._touchTuning;
        const s = this._touchScratch ||= {
            anchor: new THREE.Vector3(), normal: new THREE.Vector3(), hit: new THREE.Vector3(),
            plane: new THREE.Plane(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(),
            jointPos: new THREE.Vector3(), g: new THREE.Vector3(), tmp: new THREE.Vector3(),
        };
        const toyWind = this._toyWind;
        if (!toyWind && !windActive && !tapActive) {
            if (this._toyForcing) { this._restoreTouchGravity(); this._toyForcing = false; }
            return;
        }
        this._toyForcing = !!toyWind;
        this._toyWindT = (this._toyWindT || 0) + delta;
        const windR2 = tune.windRadius * tune.windRadius;
        for (const v of this._allVrms()) {
            const mgr = v.springBoneManager;
            if (!mgr) continue;
            const head = toyWind ? v.humanoid?.getRawBoneNode?.("head") : null;
            let i = 0;
            for (const joint of mgr.joints) {
                i++;
                let base = this._touchBase.get(joint);
                if (!base) {
                    base = {
                        dir: joint.settings.gravityDir.clone(),
                        power: joint.settings.gravityPower,
                        scale: TOUCH_NO_COLLIDE_RE.test(joint.bone.name) ? tune.bustScale : 1,
                    };
                    this._touchBase.set(joint, base);
                }
                s.jointPos.setFromMatrixPosition(joint.bone.matrixWorld);
                s.g.copy(base.dir).multiplyScalar(base.power);
                if (windActive && t) {
                    const d2 = s.jointPos.distanceToSquared(t.host.position);
                    const w = Math.exp(-d2 / windR2) * base.scale;
                    if (w > 0.01) s.g.addScaledVector(t.wind, w);
                }
                if (tapActive && t) {
                    s.tmp.subVectors(s.jointPos, t.tapPos);
                    const d = s.tmp.length();
                    if (d < tune.tapRadius && d > 1e-4) {
                        const env = 1 - t.tapT / tune.tapDuration;
                        s.g.addScaledVector(s.tmp.divideScalar(d),
                            tune.tapPower * env * (1 - d / tune.tapRadius) * base.scale);
                    }
                }
                // A toy's breeze (a fan, a hair dryer) on every chain. Hair
                // takes it as it comes; anything else (a skirt, a coat's
                // tails, ribbons; the chest scaled down as for the cursor)
                // only sways: never blown upward, and pulled no further off
                // hanging straight down than TOY_WIND_SWAY.
                if (toyWind && head) {
                    const w = toyWind(s.jointPos);
                    if (w) {
                        const hair = this._isHairJoint(joint, head);
                        s.tmp.set(w.x, hair ? w.y : Math.min(0, w.y), w.z);
                        const sp = s.tmp.length();
                        if (sp > 0.05) {
                            // Strands don't all lift at once: each flutters on
                            // its own phase.
                            const flutter = 1 + TOY_WIND_FLUTTER * Math.sin(this._toyWindT * 11 + i * 1.7);
                            const power = Math.min(hair ? TOY_WIND_MAX : TOY_WIND_MAX_BODY, sp * TOY_WIND_GAIN) * flutter
                                * (hair ? 1 : base.scale);
                            s.g.addScaledVector(s.tmp, power / sp);
                            if (!hair) {
                                const side = Math.hypot(s.g.x, s.g.z);
                                const down = Math.max(-s.g.y, side / Math.tan(TOY_WIND_SWAY));
                                s.g.y = -down;
                            }
                        }
                    }
                }
                const p = s.g.length();
                if (p > 1e-6) {
                    joint.settings.gravityPower = p;
                    joint.settings.gravityDir.copy(s.g).divideScalar(p);
                } else {
                    joint.settings.gravityPower = 0;
                    joint.settings.gravityDir.copy(base.dir);
                }
            }
        }
    }

    /** True for a spring joint hanging off the head (hair, ears, a hat's
     *  ribbons), cached per joint. */
    _isHairJoint(joint, head) {
        const cache = (this._hairJoints ||= new WeakMap());
        let v = cache.get(joint);
        if (v === undefined) {
            v = false;
            for (let o = joint.bone; o; o = o.parent) if (o === head) { v = true; break; }
            cache.set(joint, v);
        }
        return v;
    }

    /** A breeze from the toys (models/toys): fn(worldPos) → {x, y, z} m/s,
     *  or null; null clears it. */
    setToyWind(fn) {
        this._toyWind = fn || null;
    }

    /** The toys (models/toys): the mouth held in a vowel shape for `ms` (a
     *  bite, a lick, a catch), e.g. {aa: 0.8}; speech still wins it. */
    toyMouth(shape, ms, peerId = null) {
        const actor = peerId == null ? this : this._peers.get(peerId);
        if (actor) actor._toyMouth = { v: shape, until: performance.now() + ms };
    }

    /** The toys' lamps (models/toys): the room's own light (the preset's
     *  ambient, key, fill and sky) at `k` of itself, eased there over about
     *  half a second; 1 is the preset as it is. */
    setToyDim(k) {
        this._toyDim = Math.max(0, Math.min(1, k ?? 1));
    }

    /** The toys' lamp lighting them most (a THREE light), or null: while
     *  it's on, the key light comes from it, in its colour, and — `shadow`
     *  (false for a big soft room light) — casts the shadow even on a preset
     *  without one: the lamp is the room's main light. The key keeps the
     *  room's (dimmed) intensity; the lamp's own light adds on top as
     *  before. Read every frame (_aimToyKey), so a lamp carried about takes
     *  the light with it. */
    setToyKeyLight(light, { shadow = true } = {}) {
        this._toyKey = light || null;
        // The last lamp's say holds while the key eases back.
        if (light) this._toyKeyShadow = shadow;
    }

    /** Whether a toy lamp as the key light (setToyKeyLight) casts. */
    _toyKeyCasts() {
        return (this._toyKeyW || 0) > 0 && this._toyKeyShadow !== false;
    }

    /** Per frame: the key from between the preset's spot and the toy lamp's
     *  direction (eased in and out, TOY_KEY_STEP), its colour likewise; the
     *  shadow on while a casting lamp has any of it. */
    _aimToyKey(preset) {
        const { THREE } = this.libs;
        const { key } = this._lights;
        const src = this._toyKey;
        const w0 = this._toyKeyW || 0;
        const w = src ? Math.min(1, w0 + TOY_KEY_STEP) : Math.max(0, w0 - TOY_KEY_STEP);
        this._toyKeyW = w;
        if (!preset.key) return;
        // Every frame: the key can pass from a lamp to the ceiling light.
        this._setShadows(!!preset.shadow || this._toyKeyCasts());
        if (w === 0) {
            if (w0 > 0) key.color.set(preset.key.color);
            return;
        }
        // The lamp's last place and colour stay for the ease out.
        const lampPos = (this._toyKeyPos ||= new THREE.Vector3());
        const lampColor = (this._toyKeyColor ||= new THREE.Color());
        if (src) { src.getWorldPosition(lampPos); lampColor.copy(src.color); }
        const target = key.target.position;
        const fromPreset = (this._toyKeyA ||= new THREE.Vector3()).subVectors(key.position, target);
        const dist = fromPreset.length();
        fromPreset.divideScalar(dist || 1);
        const toLamp = (this._toyKeyB ||= new THREE.Vector3()).subVectors(lampPos, target).normalize();
        fromPreset.lerp(toLamp, w);
        if (fromPreset.lengthSq() < 1e-6) fromPreset.copy(toLamp);
        key.position.copy(target).addScaledVector(fromPreset.normalize(), dist);
        key.color.set(preset.key.color).lerp(lampColor, w);
    }

    /** The preset's intensities scaled by the lamps' dim (setToyDim). */
    _applyLightLevels(preset) {
        const { ambient, key, fill, hemi } = this._lights;
        const k = this._toyDimNow ?? 1;
        ambient.intensity = preset.ambient.intensity * k;
        if (preset.key) key.intensity = preset.key.intensity * k;
        if (preset.fill) fill.intensity = preset.fill.intensity * k;
        if (preset.hemi) hemi.intensity = preset.hemi.intensity * k;
    }

    /** Put every joint's authored gravity back once the wind has died. */
    _restoreTouchGravity() {
        for (const v of this._allVrms()) {
            const mgr = v.springBoneManager;
            if (!mgr) continue;
            for (const joint of mgr.joints) {
                const base = this._touchBase.get(joint);
                if (!base) continue;
                joint.settings.gravityDir.copy(base.dir);
                joint.settings.gravityPower = base.power;
            }
        }
    }

    // ── Spring-bone hand colliders (VR touch physics) ───────────────────
    // The VR hands become real colliders for the avatar's spring bones
    // (hair / chest / clothing), so touching physically displaces them —
    // the FastSpringBone interaction feel, no physics engine required.

    /** Create sphere colliders parented to the given host objects (VR hand
     *  groups) and register them with every loaded VRM's spring bone manager.
     *  hosts: [{ object, radius?, offset? {x,y,z} }]. Call on XR session
     *  start; detachSpringBoneColliders() on session end. */
    attachSpringBoneColliders(hosts) {
        const { THREE, VRMSpringBoneCollider, VRMSpringBoneColliderShapeSphere } = this.libs || {};
        if (!VRMSpringBoneCollider || !hosts?.length) return;
        this.detachSpringBoneColliders();
        const colliders = hosts.map(({ object, radius = 0.07, offset }) => {
            const shape = new VRMSpringBoneColliderShapeSphere({
                radius,
                offset: offset ? new THREE.Vector3(offset.x, offset.y, offset.z) : undefined,
            });
            const collider = new VRMSpringBoneCollider(shape);
            object.add(collider);
            return collider;
        });
        this._xrHandColliderGroup = { colliders, name: "xr-hands" };
        if (this.vrm) this._applySpringCollidersToVRM(this.vrm);
        for (const peer of this._peers.values()) {
            if (peer.vrm) this._applySpringCollidersToVRM(peer.vrm);
        }
        if (this._comboPartner?.vrm) this._applySpringCollidersToVRM(this._comboPartner.vrm);
    }

    /** Register the active hand-collider group with one VRM's spring bone
     *  joints. Re-adding a joint marks the manager's dependency sort dirty so
     *  the new collider is picked up. Safe no-op when no group is active. */
    _applySpringCollidersToVRM(vrm) {
        const mgr = vrm?.springBoneManager;
        if (!mgr) return;
        // Both runtime groups ride the same registration: the VR hands and
        // the cursor collider (see _ensureTouch).
        for (const group of [this._xrHandColliderGroup, this._touch?.group]) {
            if (!group) continue;
            try {
                for (const joint of mgr.joints) {
                    if (group.skip?.(joint)) continue;
                    if (!joint.colliderGroups.includes(group)) {
                        joint.colliderGroups.push(group);
                        mgr.addJoint(joint);
                    }
                }
            } catch (e) { /* non-fatal — touch physics is a bonus, never break loading */ }
        }
    }

    /** Undo attachSpringBoneColliders: unregister the group from every VRM
     *  and remove the collider objects from their hosts. */
    detachSpringBoneColliders() {
        const group = this._xrHandColliderGroup;
        if (!group) return;
        this._xrHandColliderGroup = null;
        const vrms = [this.vrm, ...[...this._peers.values()].map((p) => p.vrm), this._comboPartner?.vrm];
        for (const vrm of vrms) {
            const mgr = vrm?.springBoneManager;
            if (!mgr) continue;
            try {
                for (const joint of mgr.joints) {
                    const i = joint.colliderGroups.indexOf(group);
                    if (i >= 0) {
                        joint.colliderGroups.splice(i, 1);
                        mgr.addJoint(joint);   // re-dirty the dependency sort
                    }
                }
            } catch (e) { /* non-fatal */ }
        }
        for (const c of group.colliders) c.parent?.remove(c);
    }

    /** Register a callback that runs each frame AFTER animation has posed the
     *  normalized bones but BEFORE vrm.update() copies them to the raw rig —
     *  the only window where a physics write-back (ragdoll) can override the
     *  pose. Returns an unsubscribe fn. */
    addPreVRMUpdateCallback(cb) {
        this._preVRMUpdateCallbacks.add(cb);
        return () => this._preVRMUpdateCallbacks.delete(cb);
    }

    /** Register a per-frame callback in the flat view, run once the avatar is
     *  posed and updated, just before the frame is drawn (the toys move and
     *  follow the hands there). Returns an unsubscribe fn. */
    addFrameCallback(cb) {
        this._frameCallbacks.add(cb);
        return () => this._frameCallbacks.delete(cb);
    }

    /** Register a per-XR-frame callback (controllers, touch detection). Runs
     *  after vrm.update each frame. Returns an unsubscribe fn. */
    addXRFrameCallback(cb) {
        this._xrFrameCallbacks.add(cb);
        return () => this._xrFrameCallbacks.delete(cb);
    }

    removeXRFrameCallback(cb) {
        this._xrFrameCallbacks.delete(cb);
    }

    /** Register a VR add-on (vr_manager) notified when an immersive session
     *  starts/ends. onStart(ctx) receives { renderer (WebGLRenderer), scene,
     *  camera, THREE, mode }; parent controllers to ctx.scene. onEnd() runs on
     *  session end. Returns an unsubscribe fn. */
    addXRSessionListener(listener) {
        this._xrSessionListeners.add(listener);
        return () => this._xrSessionListeners.delete(listener);
    }

    get isInXR() {
        return this._xrActive;
    }

    /** Current XR backdrop mode ("passthrough" | "skybox") — read by the
     *  world-space panel to label its environment button, incl. after the
     *  hardware A/X toggle. */
    get xrEnvMode() {
        return this._xrEnvMode;
    }

    /** Instance passthrough to the static support check, convenient for UI
     *  components that hold the service instance rather than the class. */
    checkXRSupport() {
        return AvatarRenderer.isXRSupported();
    }

    /** Resolve true if the browser/headset can present an immersive AR
     *  (passthrough / mixed-reality) session — Pico 4 and Quest browsers
     *  report this; desktop browsers generally don't. */
    static async isARSupported() {
        if (typeof navigator === "undefined" || !navigator.xr) return false;
        try { return await navigator.xr.isSessionSupported("immersive-ar"); }
        catch (e) { return false; }
    }

    checkARSupport() {
        return AvatarRenderer.isARSupported();
    }
}

const NEURAL_YIELD_RATE = 8;      // per second: how fast it gives way to a clip
const NEURAL_ANCHOR_RATE = 8;     // per second: follows the root, or goes home when off

// The body part a VRM bone belongs to, for neural motion's part switches.
function neuralPartOf(bone) {
    if (bone === "spine" || bone === "chest" || bone === "upperChest") return "torso";
    if (bone === "neck" || bone === "head") return "head";
    if (/Thumb|Index|Middle|Ring|Little/.test(bone)) return "hands";
    if (/Shoulder|Arm|Hand/.test(bone)) return "arms";
    return "legs";
}

// Singleton — every surface (canvas hosts, voice service, tool dispatcher)
// shares one renderer to stay under Chrome's WebGL context cap. The window
// handle is a debug escape hatch (loadRoom()/clearRoom() etc.).
export const avatarRenderer = new AvatarRenderer();
if (typeof window !== "undefined") {
    window.__voiceRenderer = avatarRenderer;
}
