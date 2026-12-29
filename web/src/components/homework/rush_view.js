// Heart Rush on screen: the skyway, what comes down it, and the companion
// running up it. It is played in the avatar's own scene, so the runner is the
// real avatar; the rest of the squad are live copies of them, one picture of
// the avatar taken each frame and shown on many cards. Without an avatar to
// borrow it draws in a canvas of its own, with their portrait on the cards.
//
// rush.js has the rules, rush_battle_view.js draws what shoots back. The models
// are made by tools/homework/build_rush.py.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { picture } from "./fx";
import { _t } from "../../lib/i18n";
import { FAR, LANE, Rush } from "./rush";
import { FORKS, FORTS, FORK_TEXT, KINDS, WEAPON_TEXT, WORLDS } from "./rush_data";
import { cold } from "./rush_weapons";
import { SILVER } from "./rush_battles";
import { BattleView } from "./rush_battle_view";
import modelsUrl from "./assets/rush.glb?url";

const AIM = "/assets/vrma/roam/aim.vrma";
const MAX_COPIES = 70;            // shown; the count goes on past it
const MAX_CARDS = 125;            // those, the others who joined and the ones running in
const COPY_PX = 384;              // the copies' picture
const PINK = "#ff5fa2", GOLD = "#ffd66b", BLUE = "#4fdcff";
const HIT_COLOR = { bell: "#ffb03a", mail: "#b9b4ff", phone: "#ff5fa2", tv: "#3fd0c0", popup: "#2fd6c3", ad: "#ffe45c", drone: "#57e6ff",
    mug: "#ff8a3d", guard: "#7f9cff", ghost: "#cbb8ff", moth: "#7dffcf", pig: GOLD, block: "#ff7a5a", chat: "#ff4fa3" };
// What each world of rush_data.js looks like: its sky, its road, what stands
// along it, and the light it throws on everything.
const LOOKS = [
    { sky: "rush_sky", deck: "rush_deck", side: "lamp", rim: "#ff8fd0" },
    { sky: "rush_sky2", deck: "rush_deck2", side: "billboard", rim: "#35e8ff" },
    { sky: "rush_sky3", deck: "rush_deck3", side: "cabinet", rim: "#ffb35c" },
    { sky: "rush_sky4", deck: "rush_deck4", side: "obelisk", rim: "#6dffc4" },
];
// Round again, the same skies in another light.
const AGAIN = ["#ffffff", "#ffb8c8", "#b8c4ff", "#ffd9a0"];
const GIFT = { copies: "p_copies", frenzy: "p_rapid", charge: "heart", coins: "coins" };
const FLIES = { mail: 0.35, drone: 0.25, moth: 0.3, chat: 0.35, ghost: 0.12 };
const TROOP_COLOR = { guard: "#5aa2ff", medic: "#6dffb0", bomber: "#ffb04a", sniper: "#c07aff" };
const COPY_COLOR = "#ff9adf";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const UP = new THREE.Vector3(0, 1, 0);

let models = null;
/** {name: {body: geometry, glow: geometry}} */
function loadModels() {
    models ||= new GLTFLoader().loadAsync(modelsUrl).then(({ scene }) => {
        const out = {};
        scene.traverse((o) => {
            if (!o.isMesh) return;
            const name = (o.parent === scene ? o : o.parent).name;
            (out[name] ||= {})[o.material.name] = o.geometry;
        });
        return out;
    }).catch((e) => { models = null; throw e; });
    return models;
}

const loadTexture = async (name) => {
    const t = await new THREE.TextureLoader().loadAsync(picture(name));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
};

/** What the view needs loaded before it is made. */
export async function loadRush() {
    const all = (which) => Promise.all(LOOKS.map((l) => loadTexture(l[which])));
    const [shapes, skies, decks] = await Promise.all([loadModels(), all("sky"), all("deck")]);
    return { shapes, skies, decks };
}

function heartShape() {
    const s = new THREE.Shape();
    s.moveTo(0, -0.5);
    s.bezierCurveTo(-0.2, -0.28, -0.55, -0.05, -0.55, 0.22);
    s.bezierCurveTo(-0.55, 0.5, -0.12, 0.58, 0, 0.27);
    s.bezierCurveTo(0.12, 0.58, 0.55, 0.5, 0.55, 0.22);
    s.bezierCurveTo(0.55, -0.05, 0.2, -0.28, 0, -0.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 4, curveSegments: 10 });
    g.translate(0, 0, -0.08);
    return g;
}

/** A picture that is redrawn when its words change. */
class Sign {
    constructor(w, h, metres, draw) {
        this.c = document.createElement("canvas");
        this.c.width = w;
        this.c.height = h;
        this.tex = new THREE.CanvasTexture(this.c);
        this.tex.colorSpace = THREE.SRGBColorSpace;
        this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(metres, (metres * h) / w),
            new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false }));
        this.draw = draw;
        this.key = null;
    }

    set(key) {
        if (key === this.key) return;
        this.key = key;
        const g = this.c.getContext("2d");
        g.clearRect(0, 0, this.c.width, this.c.height);
        this.draw(g, key, this.c.width, this.c.height);
        this.tex.needsUpdate = true;
    }

    dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

function words(g, text, x, y, size, color, edge) {
    g.font = `900 ${size}px "Trebuchet MS", "Hiragino Maru Gothic ProN", "Yu Gothic UI", system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = size * 0.2;
    g.strokeStyle = edge;
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
}

/** One model many times over, body and glow together. */
class Crowd {
    constructor(parts, materials, max, parent) {
        this.meshes = Object.entries(parts).map(([name, geometry]) => {
            const m = new THREE.InstancedMesh(geometry, materials[name], max);
            m.frustumCulled = false;
            m.count = 0;
            m.setColorAt(0, new THREE.Color(1, 1, 1));
            parent.add(m);
            return m;
        });
        this.max = max;
        this.n = 0;
    }

    begin() { this.n = 0; }

    put(matrix, color) {
        if (this.n >= this.max) return;
        for (const m of this.meshes) { m.setMatrixAt(this.n, matrix); m.setColorAt(this.n, color); }
        this.n += 1;
    }

    end() {
        for (const m of this.meshes) {
            m.count = this.n;
            m.instanceMatrix.needsUpdate = true;
            m.instanceColor.needsUpdate = true;
        }
    }

    dispose() { for (const m of this.meshes) m.dispose(); }
}

// The copies: cards that face the camera, light showing through them.
const COPY_VERTEX = /* glsl */`
    attribute vec3 spot;
    attribute vec3 look;      // size, mirrored (-1), how much of a hologram
    attribute vec3 tint;
    uniform float tall;
    varying vec2 vUv;
    varying vec3 vTint;
    varying float vGhost;
    varying float vSeed;
    void main() {
        vUv = vec2(look.y < 0.0 ? 1.0 - uv.x : uv.x, uv.y);
        vTint = tint;
        vGhost = look.z;
        vSeed = spot.x * 3.7 + spot.z * 1.3;
        vec4 at = viewMatrix * vec4(spot, 1.0);
        at.xy += position.xy * tall * vec2(mix(0.2, 1.0, look.x), look.x);
        gl_Position = projectionMatrix * at;
    }`;
const COPY_FRAGMENT = /* glsl */`
    uniform sampler2D map;
    uniform float time;
    varying vec2 vUv;
    varying vec3 vTint;
    varying float vGhost;
    varying float vSeed;
    void main() {
        vec4 c = texture2D(map, vUv);
        if (c.a < 0.35) discard;
        // Brighter where the figure ends, and lines of light running up it.
        float d = 0.006;
        float edge = 1.0 - min(min(texture2D(map, vUv + vec2(d, 0.0)).a, texture2D(map, vUv - vec2(d, 0.0)).a),
            min(texture2D(map, vUv + vec2(0.0, d)).a, texture2D(map, vUv - vec2(0.0, d)).a));
        float line = 0.5 + 0.5 * sin(vUv.y * 190.0 - time * 14.0 + vSeed);
        vec3 ghost = mix(c.rgb, vTint * (0.12 + dot(c.rgb, vec3(0.42))), 0.4) * (0.78 + 0.12 * line) + vTint * edge * 0.55;
        gl_FragColor = vec4(mix(c.rgb, ghost, vGhost), 1.0);
        #include <colorspace_fragment>
    }`;

class Squad {
    constructor(parent, map) {
        const g = new THREE.InstancedBufferGeometry();
        const plane = new THREE.PlaneGeometry(1, 1);
        g.index = plane.index;
        g.setAttribute("position", plane.attributes.position);
        g.setAttribute("uv", plane.attributes.uv);
        for (const name of ["spot", "look", "tint"]) {
            this[name] = new THREE.InstancedBufferAttribute(new Float32Array(3 * MAX_CARDS), 3);
            g.setAttribute(name, this[name]);
        }
        g.instanceCount = 0;
        this.material = new THREE.ShaderMaterial({ vertexShader: COPY_VERTEX, fragmentShader: COPY_FRAGMENT,
            uniforms: { map: { value: map }, time: { value: 0 }, tall: { value: 2 } } });
        this.mesh = new THREE.Mesh(g, this.material);
        this.mesh.frustumCulled = false;
        parent.add(this.mesh);
    }

    dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}

/** The avatar's scene, lent to the game: everything in it but them and their
 *  lights out of sight until it is given back. */
class AvatarHost {
    constructor(renderer) {
        this.r = renderer;
        this.gl = renderer.renderer;
        this.scene = renderer.scene;
        this.camera = renderer.camera;
        this.hidden = new Set();
    }

    start(shoot, frame) {
        this.before = this.r.getBasePlacement();
        this.running = null;
        this.r.setRoam(true);
        this.r.roamCamera(shoot);
        this.off = this.r.addFrameCallback(frame);
    }

    get figure() { return this.r.vrm?.scene || null; }
    get height() { return clamp((this.r._meshTopY ?? 1.7) - (this.r._meshBottomY ?? 0), 0.6, 2.6); }

    /** The room, props and anyone else, which may also come in later. */
    clear(mine) {
        for (const o of this.scene.children) {
            if (o === mine || o === this.figure || o.isLight || !o.visible) continue;
            o.visible = false;
            this.hidden.add(o);
        }
    }

    place(x, yaw, running, rate) {
        const f = this.figure;
        if (!f) return;
        f.position.x = x;
        f.position.z = 0;
        this.r.roamFace(yaw);
        if (running !== this.running || (running && Math.abs(rate - this.pace) > 0.05)) {
            this.running = running;
            this.pace = rate;
            this.r.roamWalk(running, { rate, upperUrl: running ? AIM : null });
        }
    }

    stop() {
        this.off?.();
        for (const o of this.hidden) o.visible = true;
        this.hidden.clear();
        this.r.roamWalk(false);
        this.r.setRoam(false);
        if (this.before) this.r.setBasePlacement(this.before);
    }

    close() {}
}

/** A canvas of the game's own, for a companion with no avatar to borrow. */
class PlainHost {
    constructor(canvas) {
        this.canvas = canvas;
        this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
        const key = new THREE.DirectionalLight("#ffffff", 1.4);
        key.position.set(0.5, 1.5, 1);
        this.scene.add(new THREE.AmbientLight("#ffffff", 0.7), key);
        this.height = 1.6;
    }

    start(shoot, frame) { this.shoot = shoot; this.frame = frame; }
    stop() {}
    get figure() { return null; }
    clear() {}
    place() {}

    draw() {
        const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        const size = this.gl.getSize(new THREE.Vector2());
        if (size.x !== w || size.y !== h) {
            this.gl.setSize(w, h, false);
            this.camera.aspect = w / Math.max(1, h);
            this.camera.updateProjectionMatrix();
        }
        this.shoot(this.camera, null);
        this.frame();
        this.gl.render(this.scene, this.camera);
    }

    close() { this.gl.dispose(); }
}

export class RushView {
    /** `stage`: the element it all shows in. `avatar`: the avatar renderer, or
     *  null to draw in `canvas` with the portrait at `portraitUrl`. */
    constructor({ stage, avatar, canvas, portraitUrl, fx, audio, images, loaded, options, on }) {
        this.fx = fx;
        this.audio = audio;
        this.tell = on;
        this.options = options;
        this.host = avatar ? new AvatarHost(avatar) : new PlainHost(canvas);
        this.canvas = stage;
        this.images = images;
        this.paused = true;
        this.out = true;          // the avatar is with the Voice view
        this.mood = "run";        // run | pose
        this.clock = 0;
        this.scroll = 0;
        this.pace = 1;
        this.x = 0;
        this.keys = new Set();
        this.copies = [];
        this.dying = [];
        this.gloves = [];
        this.pulses = [];
        this.signs = new Map();
        this.group = new THREE.Group();
        this._build(loaded, portraitUrl);
        this.eye = { at: new THREE.Vector3(0, 4.4, 7), to: new THREE.Vector3(0, 1, -10), wide: 0 };
        this.fresh();
        this._camera(1);
        this.enter();
    }

    /** Take the stage, and leave it as it was found: the avatar goes back to
     *  the Voice view whenever the game is out of sight. */
    enter() {
        if (!this.out) return;
        this.out = false;
        this.host.scene.add(this.group);
        this.host.start((cam, eyes) => this._shoot(cam, eyes), () => this._frame());
    }

    leave() {
        if (this.out) return;
        this.out = true;
        this.keys.clear();
        this.host.scene.remove(this.group);
        this.blaster?.removeFromParent();
        this.armed = null;
        this.host.stop();
    }

    /** A new run, from the first level. */
    fresh() {
        this.rush = new Rush({ ...this.options, on: (event, data) => this._hear(event, data) });
        this.x = 0;
        this.copies = [];
        this.pose(false);
        this._world(this.rush.info);
        this.rush.begin();
    }

    /** Into the world of a level: the old sky fades out over the new one. */
    _world({ world, nth }) {
        if (world === this.world && nth === this.nth) return;
        if (this.world !== undefined) {
            this.skyBefore.material.map = this.sky.material.map;
            this.skyBefore.material.color.copy(this.sky.material.color);
            this.skyBefore.material.opacity = 1;
            this.skyBefore.material.needsUpdate = true;
            this.fx.flash("#ffffff", 0.6);
        }
        this.world = world;
        this.nth = nth;
        this.sky.material.map = this.skies[world];
        this.sky.material.color.set(AGAIN[Math.floor(nth / WORLDS.length) % AGAIN.length]);
        this.floor.material.map = this.deck = this.decks[world];
        this.rim.value.set(LOOKS[world].rim);
        this.track = WORLDS[world].music;
        this.audio.swap(this.track);
    }

    // -- building it ----------------------------------------------------------

    _build({ shapes, skies, decks }, portraitUrl) {
        const g = this.group, own = (this.own = []);
        const keep = (o) => { own.push(o); return o; };
        this.skies = skies;
        this.decks = decks;
        for (const t of [...skies, ...decks]) keep(t);
        this.pmrem = new THREE.PMREMGenerator(this.host.gl);
        this.env = keep(this.pmrem.fromScene(new RoomEnvironment(), 0.04));
        const env = this.env.texture;
        const body = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.1, envMap: env, envMapIntensity: 0.5 }));
        const glow = keep(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
        // The sky's light catches the edge of everything.
        this.rim = { value: new THREE.Color(LOOKS[0].rim) };
        body.onBeforeCompile = (shader) => {
            shader.uniforms.rim = this.rim;
            shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 rim;")
                .replace("#include <opaque_fragment>", `float facing = abs(dot(normal, normalize(vViewPosition)));
                    outgoingLight += rim * pow(1.0 - facing, 3.0) * (0.55 + 0.45 * normal.y) * 0.9;
                    #include <opaque_fragment>`);
        };
        this.materials = { body, glow };
        const crowd = (name, max) => new Crowd(shapes[name], this.materials, max, g);
        this.crowds = Object.fromEntries(Object.keys(KINDS).map((k) => [k, crowd(k, KINDS[k].hp < 3 ? 260 : 90)]));
        const more = { chest: 4, post: 18, rail: 84, glove: 8, crown: 12, coin: 40, helper: 6, rubble: 14 };
        for (const [name, max] of Object.entries(more)) this.crowds[name] = crowd(name, max);
        for (const l of LOOKS) this.crowds[l.side] = crowd(l.side, 12);
        for (const f of Object.keys(FORTS)) this.crowds[f] = crowd(f, 6);
        this.bosses = Object.fromEntries(WORLDS.map(({ boss: k }) => {
            const boss = new THREE.Group();
            for (const [part, geometry] of Object.entries(shapes[`boss_${k}`])) {
                const m = keep(this.materials[part].clone());
                m.onBeforeCompile = this.materials[part].onBeforeCompile;
                boss.add(new THREE.Mesh(geometry, m));
            }
            boss.visible = false;
            g.add(boss);
            return [k, boss];
        }));
        this.blasterShape = shapes.blaster;
        // How tall everything is, for what goes on top of it.
        this.tops = Object.fromEntries(Object.entries(shapes).map(([name, parts]) => [name, Math.max(...Object.values(parts).map((p) => {
            p.computeBoundingBox();
            return p.boundingBox.max.y;
        }))]));

        // Hearts: rockets, the circling ones and the special move's wall.
        const heart = keep(heartShape());
        const pink = keep(new THREE.MeshStandardMaterial({ color: "#ff4f93", emissive: "#ff1f6d", emissiveIntensity: 0.75, roughness: 0.18, envMap: env, envMapIntensity: 1.6 }));
        this.crowds.heart = new Crowd({ body: heart }, { body: pink }, 80, g);
        const bolt = keep(new THREE.CapsuleGeometry(0.075, 0.6, 3, 8).rotateX(Math.PI / 2));
        const shine = keep(new THREE.MeshBasicMaterial({ color: "#ffd3ea", toneMapped: false }));
        this.crowds.bolt = new Crowd({ body: bolt }, { body: shine }, 400, g);
        const halo = keep(new THREE.PlaneGeometry(0.62, 1.7).rotateX(-Math.PI / 2));
        const haloLight = keep(new THREE.MeshBasicMaterial({ map: keep(this._spotTexture("255,95,170")), transparent: true, depthWrite: false,
            blending: THREE.AdditiveBlending, toneMapped: false }));
        this.crowds.halo = new Crowd({ body: halo }, { body: haloLight }, 400, g);
        const shadow = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
        const dark = keep(new THREE.MeshBasicMaterial({ map: keep(this._spotTexture("20,4,40")), transparent: true, depthWrite: false, opacity: 0.75 }));
        this.crowds.shadow = new Crowd({ body: shadow }, { body: dark }, 460, g);

        // The way itself, fading out where things come into sight.
        const long = 58, wide = LANE * 2 + 0.9;
        for (const sky of skies) { sky.wrapS = THREE.MirroredRepeatWrapping; sky.wrapT = THREE.RepeatWrapping; }
        for (const deck of decks) {
            deck.wrapS = deck.wrapT = THREE.RepeatWrapping;
            deck.anisotropy = 8;
            deck.repeat.set(1, long / wide);
        }
        const floor = keep(new THREE.PlaneGeometry(wide, long, 1, 12).rotateX(-Math.PI / 2).translate(0, 0, 8 - long / 2));
        const at = floor.attributes.position, shade = new Float32Array(at.count * 4);
        for (let i = 0; i < at.count; i++) shade.set([1, 1, 1, clamp((at.getZ(i) - FAR + 3) / 12, 0, 1)], i * 4);
        floor.setAttribute("color", new THREE.BufferAttribute(shade, 4));
        this.floor = new THREE.Mesh(floor, keep(new THREE.MeshBasicMaterial({ map: decks[0], vertexColors: true, transparent: true })));
        this.floor.renderOrder = -5;
        g.add(this.floor);
        // Over the side of a fork they did not take.
        this.gone = new THREE.Mesh(keep(new THREE.PlaneGeometry(LANE + 0.3, 1).rotateX(-Math.PI / 2)),
            keep(new THREE.MeshBasicMaterial({ color: "#0b0318", transparent: true, opacity: 0.72, depthWrite: false })));
        this.gone.renderOrder = -4;
        this.gone.visible = false;
        g.add(this.gone);
        const sheet = keep(new THREE.PlaneGeometry(1, 1));
        // The new one is drawn before everything; the old one, being see-through,
        // after the solid things, so it has to mind what stands in front of it.
        [this.sky, this.skyBefore] = [false, true].map((old) => {
            const sky = new THREE.Mesh(sheet, keep(new THREE.MeshBasicMaterial({ map: skies[0], depthWrite: false, depthTest: old, transparent: old, opacity: old ? 0 : 1 })));
            sky.renderOrder = old ? -9 : -10;
            sky.frustumCulled = false;
            g.add(sky);
            return sky;
        });

        // Where a blow is about to land.
        this.marks = Array.from({ length: 10 }, () => {
            const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), keep(new THREE.ShaderMaterial({
                // Over the squad too: it is their feet it is about.
                transparent: true, depthWrite: false, depthTest: false, uniforms: { part: { value: 0 }, time: { value: 0 } },
                vertexShader: "varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
                fragmentShader: `uniform float part; uniform float time; varying vec2 vUv;
                    void main() {
                        float d = length(vUv);
                        float rim = smoothstep(0.84, 0.9, d) * smoothstep(1.0, 0.95, d);
                        float fill = smoothstep(part, part - 0.06, d) * 0.6 + smoothstep(1.0, 0.96, d) * 0.22;
                        float a = max(rim, fill) * (0.8 + 0.2 * sin(time * 22.0));
                        gl_FragColor = vec4(mix(vec3(1.0, 0.05, 0.12), vec3(1.0, 0.75, 0.3), rim), a);
                    }`,
            })));
            m.visible = false;
            m.renderOrder = 5;
            g.add(m);
            return m;
        });

        // The shield, and rings of light over the deck.
        this.bubble = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 32, 20)), keep(new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
            uniforms: { color: { value: new THREE.Color(BLUE) }, strength: { value: 0 } },
            vertexShader: `varying float vEdge; void main() {
                vec4 at = modelViewMatrix * vec4(position, 1.0);
                vEdge = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-at.xyz)));
                gl_Position = projectionMatrix * at; }`,
            fragmentShader: "uniform vec3 color; uniform float strength; varying float vEdge; void main() { gl_FragColor = vec4(color * (0.05 + pow(vEdge, 2.6)) * strength, 1.0); }",
        })));
        this.bubble.renderOrder = 3;
        g.add(this.bubble);
        this.ringShape = keep(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2));
        this.wall = new THREE.Mesh(keep(new THREE.PlaneGeometry(LANE * 2 + 2, 5).translate(0, 2.5, 0)), keep(new THREE.MeshBasicMaterial({
            map: keep(this._wallTexture()), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })));
        this.wall.visible = false;
        g.add(this.wall);

        // The squad.
        let map;
        if (this.host instanceof PlainHost) map = keep(this._portraitTexture(portraitUrl));
        else {
            this.shot = keep(new THREE.WebGLRenderTarget(COPY_PX, COPY_PX, { type: THREE.HalfFloatType, samples: 2 }));
            this.shotCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
            map = this.shot.texture;
        }
        this.squad = new Squad(g, map);
        this.count = new Sign(256, 128, 1.15, (c, text, w, h) => words(c, text, w / 2, h / 2 + 4, 92, "#ffffff", "#8a1458"));
        this.count.mesh.renderOrder = 6;
        this.count.mesh.material.depthTest = false;
        g.add(this.count.mesh);
        this.battle = new BattleView(this, keep);
        this._m = new THREE.Matrix4();
        this._q = new THREE.Quaternion();
        this._e = new THREE.Euler();
        this._p = new THREE.Vector3();
        this._s = new THREE.Vector3();
        this._c = new THREE.Color();
    }

    /** A crowd of one plain shape. */
    flock(geometry, material, max) { return new Crowd({ body: geometry }, { body: material }, max, this.group); }

    /** How far off the ground an enemy is. */
    lift(e) { return FLIES[e.kind] ? FLIES[e.kind] + Math.sin((this.clock * 9 + e.seed) * 0.7) * 0.18 : 0; }

    _canvasTexture(w, h, draw) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        draw(c.getContext("2d"), w, h);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
    }

    _spotTexture(rgb) {
        return this._canvasTexture(64, 64, (g) => {
            const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            fill.addColorStop(0, `rgba(${rgb},0.85)`);
            fill.addColorStop(0.45, `rgba(${rgb},0.35)`);
            fill.addColorStop(1, `rgba(${rgb},0)`);
            g.fillStyle = fill;
            g.fillRect(0, 0, 64, 64);
        });
    }

    _wallTexture() {
        return this._canvasTexture(8, 128, (g, w, h) => {
            const fill = g.createLinearGradient(0, 0, 0, h);
            fill.addColorStop(0, "rgba(255,95,162,0)");
            fill.addColorStop(0.75, "rgba(255,95,162,0.35)");
            fill.addColorStop(1, "rgba(255,225,240,0.95)");
            g.fillStyle = fill;
            g.fillRect(0, 0, w, h);
        });
    }

    /** Their portrait in a round frame, on two little legs of light. */
    _portraitTexture(url) {
        const t = this._canvasTexture(COPY_PX, COPY_PX, () => {});
        const g = t.image.getContext("2d"), s = COPY_PX, r = s * 0.33;
        const draw = (img) => {
            g.clearRect(0, 0, s, s);
            g.fillStyle = "#ff8fc4";
            for (const x of [-1, 1]) { g.beginPath(); g.ellipse(s / 2 + x * r * 0.45, s * 0.86, r * 0.2, r * 0.32, 0, 0, 7); g.fill(); }
            g.beginPath();
            g.arc(s / 2, s * 0.46, r + 12, 0, 7);
            g.fillStyle = "#ffe9a3";
            g.fill();
            g.save();
            g.beginPath();
            g.arc(s / 2, s * 0.46, r, 0, 7);
            g.clip();
            g.fillStyle = "#6a2a5e";
            g.fillRect(0, 0, s, s);
            if (img) {
                const k = (2 * r) / Math.min(img.width, img.height);
                g.drawImage(img, s / 2 - (img.width * k) / 2, s * 0.46 - r, img.width * k, img.height * k);
            } else words(g, "♥", s / 2, s * 0.48, r, "#ff5fa2", "#3b0f2e");
            g.restore();
            t.needsUpdate = true;
        };
        draw(null);
        if (url) {
            const img = new Image();
            img.onload = () => draw(img);
            img.src = url;
        }
        return t;
    }

    // -- steering ---------------------------------------------------------------

    /** Where the pointer is across the way at the runners' feet. */
    point(ev) {
        const box = this.canvas.getBoundingClientRect(), cam = this.host.camera;
        const ray = this._p.set(((ev.clientX - box.left) / box.width) * 2 - 1, 0, 0.5);
        // The deck's row the runners are on, whatever row the pointer is on.
        const feet = new THREE.Vector3(this.rush.x, 0, 0).project(cam);
        ray.y = feet.y;
        ray.unproject(cam).sub(cam.position);
        this.rush.steer(cam.position.x - (cam.position.y / ray.y) * ray.x);
    }

    key(key, down) {
        const k = { ArrowLeft: "l", a: "l", A: "l", ArrowRight: "r", d: "r", D: "r" }[key];
        if (k) {
            if (down) this.keys.add(k); else this.keys.delete(k);
            // Let go, they stop where they are.
            if (!this.keys.size) this.rush.steer(this.rush.x);
            return true;
        }
        if (down && (key === " " || key === "f" || key === "F")) { this.special(); return true; }
        if (down && (key === "ArrowUp" || key === "e" || key === "E")) { this.raid(); return true; }
        if (down && this.rush.state === "cards" && /^[123]$/.test(key)) { this.choose(Number(key) - 1); return true; }
        if (down && this.rush.state === "cards" && (key === "r" || key === "R")) { if (!this.paused) this.rush.swap(); return true; }
        return key === "ArrowDown";
    }

    special() { return !this.paused && this.rush.special(); }
    protect() { return !this.paused && this.rush.protect(); }
    raid() { return !this.paused && this.rush.raid(); }

    choose(i) {
        if (this.paused || !this.rush.choose(i)) return false;
        if (this.rush.state === "run") this.pose(false);
        return true;
    }

    onward() { this.rush.onward(); }

    /** Standing, turned to the camera: between levels, and when it is over. */
    pose(on) { this.mood = on ? "pose" : "run"; }

    // -- what the rules report --------------------------------------------------

    _hear(event, data) {
        const fx = this.fx, sound = this.audio;
        if (event === "shot") {
            if (this.clock - (this.lastShot || 0) > 0.09) {
                this.lastShot = this.clock;
                sound.play("shot", { gain: 0.16, rate: 0.92 + Math.random() * 0.2 });
            }
            this.flash = 1;
            return;
        }
        const at = data && "z" in data ? this.spot(data.x, 0.7, data.z) : null;
        this.battle.hear(event, data, at);
        if (event === "level") {
            this._world(data);
            sound.swap(this.track);
        } else if (event === "kill" || event === "crash") {
            const color = HIT_COLOR[data.kind] || GOLD;
            if (event === "kill") {
                this.dying.push({ ...data, age: 0, vx: (data.x - this.rush.x) * 0.8 + (Math.random() - 0.5) * 4, vy: 5 + Math.random() * 4, vz: -6 - Math.random() * 6 });
                const big = data.elite || KINDS[data.kind].hp >= 9;
                if (at) fx.burst(at.x, at.y, { color, n: big ? 16 : 6, speed: big ? 330 : 210, size: at.k * (big ? 26 : 16) });
                sound.play("pop", { gain: big ? 0.5 : 0.3, rate: (big ? 0.7 : 1) + Math.random() * 0.25 });
            } else if (at) fx.burst(at.x, at.y, { color: "#ff5a5a", n: 16, speed: 300, size: 16 });
        } else if (event === "blast") {
            if (at) fx.ring(at.x, at.y, { color: data.big ? "#ff8a3d" : "#ff9ac6", to: at.k * data.reach * 62, width: 7, life: 0.35 });
            if (data.big) { fx.burst(at.x, at.y, { color: "#ff8a3d", n: 20, speed: 420, size: at.k * 26 }); sound.play("smash", { gain: 0.35, rate: 1.3 }); }
        } else if (event === "arc") {
            const a = this.spot(data.from.x, 0.7, data.from.z), b = this.spot(data.to.x, 0.7, data.to.z);
            fx.beam(a.x, a.y, b.x, b.y, { color: BLUE, width: 9, life: 0.18 });
            sound.play("shield", { gain: 0.1, rate: 2.6 });
        } else if (event === "rocket") {
            sound.play("shot", { gain: 0.3, rate: 0.5 });
        } else if (event === "gateUp") {
            // Every step is seen and heard, higher the further it has come.
            const { gate: g } = data, part = clamp((g.n - Math.min(0, g.from)) / Math.max(1, g.most - Math.min(0, g.from)), 0, 1);
            g.kick = 1;
            const p = this.spot(g.x + (Math.random() - 0.5) * 1.6, 0.9 + Math.random(), g.z);
            fx.burst(p.x, p.y, { color: g.n < 0 ? "#ff8a7a" : BLUE, n: 3, speed: 170, size: 10 });
            if (data.flipped || data.full) {
                const c = this.spot(g.x, 1.4, g.z), color = data.full ? GOLD : BLUE;
                g.kick = 2.2;
                fx.burst(c.x, c.y, { color, n: 26, speed: 420, size: 18 });
                fx.ring(c.x, c.y, { color, to: 150 });
                fx.shake(5);
                sound.play(data.full ? "level_up" : "gate_good", { gain: 0.55, rate: data.full ? 1.2 : 1.35 });
            } else sound.play("pick", { gain: 0.4, rate: 0.7 + part * 1.3 });
        } else if (event === "gate") {
            const up = data.change >= 0, p = this._beside(1), { troop } = data.gate;
            if (!troop) fx.word(up ? `+${data.change}` : `${data.change}`, p.x, p.y, { size: 52, color: up ? BLUE : "#ff6a5a", edge: up ? "#0d2f5c" : "#5c0d0d" });
            else fx.burst(p.x, p.y, { color: TROOP_COLOR[troop], n: 26, speed: 360, size: 18, img: this.images[`t_${troop}`], shards: 0 });
            fx.flash(up ? BLUE : "#ff3a3a", 0.25);
            this._pulse(this.rush.x, 0, up ? BLUE : "#ff5a5a", 3.4, 0.5);
            sound.play(up || troop ? "gate_good" : "gate_bad", { gain: 0.8 });
        } else if (event === "chest") {
            fx.burst(at.x, at.y, { color: GOLD, n: 30, speed: 420, size: 18 });
            fx.ring(at.x, at.y, { color: GOLD, to: 130 });
            sound.play("smash", { gain: 0.8 });
        } else if (event === "lost") {
            // As hard as it hits: a scratch must not rattle the whole screen.
            const part = data.n / Math.max(1, data.n + this.rush.squad);
            fx.shake(clamp(part * 60, 2, 12));
            if (part > 0.05) fx.flash("#ff2f4f", clamp(part * 2, 0.12, 0.35));
            this.battle.often("copy_lost", 0.15, { gain: clamp(part * 6, 0.3, 0.7), rate: 0.9 + Math.random() * 0.2 });
        } else if (event === "blocked" || event === "cover" || event === "shieldUp") {
            this._pulse(this.rush.x, 0, event === "cover" ? GOLD : BLUE, 3, 0.5);
            sound.play("shield", { gain: event === "shieldUp" ? 0.35 : 0.8 });
        } else if (event === "frost") {
            this._pulse(this.rush.x, 0, "#a8ecff", 34, 0.9);
            sound.play("shield", { gain: 0.5, rate: 0.6 });
        } else if (event === "revived") {
            fx.flash(PINK, 0.7);
            this._pulse(this.rush.x, 0, PINK, 8, 0.8);
            sound.play("upgrade");
        } else if (event === "special") {
            fx.slow = 0.7;
            this.push = 1;
            fx.flash(PINK, 0.6);
            fx.shake(12);
            sound.play("special");
        } else if (event === "boss") {
            sound.play("boss_in");
            sound.swap(data.nth % 2 ? "music_boss2" : "music_boss");
        } else if (event === "slam") {
            if (!data.shell) this.gloves.push({ ...data, age: 0 });
            fx.shake(data.caught ? 18 : 10);
            const p = this.spot(data.x, 0.1, -0.6);
            fx.burst(p.x, p.y, { color: "#ffb36b", n: 26, speed: 420, size: 18, up: 160 });
            this._pulse(data.x, -0.6, "#ffb36b", data.r * 2.4, 0.4);
            sound.play("stomp", { gain: 0.9 });
        } else if (event === "phase") {
            fx.flash("#ffffff", 0.5);
            fx.shake(16);
            fx.slow = 0.5;
            fx.burst(at.x, at.y, { color: GOLD, n: 40, speed: 520, size: 22 });
            sound.play("smash");
            sound.play("boss_in", { gain: 0.6, rate: 1.3, delay: 0.5 });
        } else if (event === "bossDown") {
            fx.slow = 1;
            fx.flash("#ffffff", 0.9);
            fx.shake(22);
            for (let i = 0; i < 5; i++) {
                setTimeout(() => {
                    const p = this.spot(data.x + (Math.random() - 0.5) * 3, 0.6 + Math.random() * 3, data.z);
                    fx.burst(p.x, p.y, { color: [PINK, GOLD, BLUE][i % 3], n: 34, speed: 520, size: 22 });
                    fx.ring(p.x, p.y, { color: GOLD, to: 190 });
                }, i * 130);
            }
            this.dying.push({ ...data, kind: `boss_${data.kind}`, boss: true, age: 0, vx: 0, vy: 9, vz: -12 });
            sound.play("boss_down");
            sound.swap(this.track);
        } else if (event === "combo") {
            const p = this._beside(-1);
            fx.word(`×${data.combo}`, p.x, p.y, { size: 58, color: GOLD, life: 1.1 });
            sound.note("chime", Math.min(14, data.combo / 50), { gain: 0.6 });
        } else if (event === "cards" || event === "goal" || event === "over") {
            // In the middle of a level they only hold still where they are.
            if (event === "cards" && data.mid) this.mood = "hold"; else this.pose(true);
            this.keys.clear();
        } else if (event === "chose") {
            sound.play(data.evolved ? "evolve" : "upgrade", { gain: 0.8 });
            const p = this.spot(this.rush.x, 1.2, 0);
            fx.burst(p.x, p.y, { color: GOLD, n: data.evolved ? 90 : 40, speed: data.evolved ? 720 : 460, size: 18 });
            if (data.evolved) { fx.flash(GOLD, 0.6); fx.ring(p.x, p.y, { color: GOLD, to: 420, width: 14, life: 0.8 }); }
        }
        if (event === "over") {
            sound.swap(this.track);
        }
        this.tell(event, data, this.rush);
    }

    /** A place in the scene, in the effects' own pixels; k: how big a metre
     *  there looks next to one at the runners' feet. */
    spot(x, y, z) {
        const cam = this.host.camera, p = new THREE.Vector3(x, y, z).project(cam);
        const near = cam.position.distanceTo(this._p.set(this.x, 0, 0)), far = cam.position.distanceTo(this._p.set(x, y, z));
        return { ...this.fx.at(this.canvas, (p.x + 1) / 2, (1 - p.y) / 2), k: near / Math.max(1, far) };
    }

    /** Next to the squad, clear of their number: 1 towards the middle of the
     *  way, -1 away from it. */
    _beside(way) {
        const side = this.rush.x > 0 ? -way : way;
        return this.spot(this.rush.x + side * (this.rush.radius + 1), 1.2, 0);
    }

    _pulse(x, z, color, to, life) {
        const m = new THREE.Mesh(this.ringShape, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false,
            blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
        m.position.set(x, 0.06, z);
        m.renderOrder = 2;
        this.group.add(m);
        this.pulses.push({ m, to, life, age: 0 });
    }

    // -- every frame --------------------------------------------------------------

    resize() {}

    tick(dt) {
        if (this.out) return;
        const fx = this.fx;
        const slow = dt * fx.pace;
        this.clock += dt;
        if (this.keys.size && !this.paused) {
            const way = (this.keys.has("r") ? 1 : 0) - (this.keys.has("l") ? 1 : 0);
            if (way) this.rush.steer(this.rush.x + way * 1.1); else this.rush.steer(this.rush.x);
        }
        if (!this.paused) this.rush.step(slow);
        const running = this.mood === "run" && !this.paused;
        this.pace = ease(this.pace, this.mood === "run" ? 1 : 0, 5, dt);
        if (this.mood === "run" && !this.paused) this.scroll += this.rush.way * slow;
        const vx = (this.rush.x - this.x) / Math.max(dt, 0.001);
        this.x = this.rush.x;
        this.lean = ease(this.lean || 0, clamp(vx * 0.045, -0.45, 0.45), 9, dt);
        // yaw: 0 faces the camera, PI runs away from it.
        this.host.place(this.x, this.mood === "pose" ? 0.12 : Math.PI + this.lean, this.mood === "run", running ? (1.2 + this.rush.way * 0.14) * fx.pace : 1.2);
        this._camera(dt);
        this._things(slow, dt);
        this.host.draw?.();
    }

    /** Behind them on the run, in front of them for the cards. */
    _camera(dt) {
        const e = this.eye, x = this.x, r = this.rush.radius, aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
        const tall = this.host.height;
        this.push = ease(this.push || 0, 0, 1.6, dt);
        const p = this.push;
        let at, to, wide;
        if (this.mood === "pose") {
            // Off to the left, or up on a narrow page: the cards take the rest.
            const narrow = aspect < 1, side = narrow ? 0 : 0.95;
            at = [x + side + 0.1, tall * 0.78, tall * (narrow ? 3 : 2.2)];
            to = [x + side, tall * (narrow ? 0.12 : 0.52), 0];
            wide = 40;
        } else {
            // From higher up in a siege, to see over the walls; a little for a boss.
            const s = this.rush.siege ? 1 : 0, up = s * 2.1 + (this.rush.boss ? 0.5 : 0);
            at = [x * 0.6 + p * 1.2, 3.5 + r * 0.5 - p * 1.6 + up, 5 + r * 0.55 - p * 1.7 + s * 0.6];
            to = [x * 0.4, 0.55 + p * 0.4, -9 - s * 1.5];
            // Both edges of the way in view at the runners' feet.
            const need = (2 * Math.atan(Math.tan(0.52) / aspect) * 180) / Math.PI;
            wide = clamp(need, 50, 84);
        }
        const rate = this.mood === "pose" ? 3.2 : this.rush.siege ? 3 : 6;
        e.at.set(ease(e.at.x, at[0], rate, dt), ease(e.at.y, at[1], rate, dt), ease(e.at.z, at[2], rate, dt));
        e.to.set(ease(e.to.x, to[0], rate, dt), ease(e.to.y, to[1], rate, dt), ease(e.to.z, to[2], rate, dt));
        e.wide = e.wide ? ease(e.wide, wide, rate, dt) : wide;
    }

    _shoot(cam, eyes) {
        const e = this.eye, [jx, jy] = this.fx.jolt;
        cam.position.set(e.at.x + jx * 0.012, e.at.y + jy * 0.012, e.at.z);
        cam.lookAt(e.to);
        if (Math.abs(cam.fov - e.wide) > 0.01) { cam.fov = e.wide; cam.updateProjectionMatrix(); }
        cam.updateMatrixWorld();
        if (eyes) { if (this.mood === "pose") eyes.position.copy(cam.position); else eyes.position.set(this.x, 1.3, -12); }
        // The sky stands behind it all, its horizon level with the camera. It is
        // drawn first, so it only has to be nearer than the camera's far end.
        const d = 60, h = 2 * d * Math.tan((e.wide * Math.PI) / 360) * 2.1, w = h * (16 / 9);
        this.sky.position.set(cam.position.x * 0.9, cam.position.y - h * 0.045, cam.position.z - d);
        this.sky.scale.set(Math.max(w, h * cam.aspect), h, 1);
        this.skyBefore.position.copy(this.sky.position);
        this.skyBefore.scale.copy(this.sky.scale);
    }

    _put(crowd, x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, sy = s, color = null } = {}) {
        this._q.setFromEuler(this._e.set(rx, ry, rz));
        this._m.compose(this._p.set(x, y, z), this._q, this._s.set(s, sy, s));
        crowd.put(this._m, color || this._white());
    }

    _white(k = 1) { return this._c.setRGB(k, k, k); }

    _shadowAt(x, z, size, k = 1) { this._put(this.crowds.shadow, x, 0.02, z, { s: size * k }); }

    _things(dt, real) {
        const rush = this.rush, c = this.crowds, t = this.clock;
        for (const crowd of Object.values(c)) crowd.begin();
        // The way.
        this.deck.offset.y = (this.scroll / (LANE * 2 + 0.9)) % 1;
        const edge = LANE + 0.42;
        for (let i = 0; i < 27; i++) {
            const z = 7 - i * 2 + (this.scroll % 2);
            const s = clamp((z - FAR) / 7, 0.01, 1);
            for (const side of [-1, 1]) this._put(c.rail, side * edge, 0, z, { s });
        }
        for (let i = 0; i < 5; i++) {
            const z = 6 - i * 12 + (this.scroll % 12), s = clamp((z - FAR) / 7, 0.01, 1);
            const side = c[LOOKS[this.world].side];
            this._put(side, -edge - 0.35, 0, z, { s });
            this._put(side, edge + 0.35, 0, z, { s, ry: Math.PI });
        }
        this.skyBefore.material.opacity = Math.max(0, this.skyBefore.material.opacity - real * 0.8);
        this.skyBefore.visible = this.skyBefore.material.opacity > 0;

        // Enemies.
        for (const e of rush.enemies) {
            const near = clamp((e.z - FAR + 1) / 5, 0, 1);
            if (near <= 0) continue;
            const beat = t * 9 + e.seed, punch = 1 + e.flash * 0.16, s = near * punch * (e.kind === "tv" ? 1.1 : 1) * (e.elite ? 1.6 : 1);
            // Blue in the frost, red once a guard has lost its shield.
            const bare = KINDS[e.kind].act === "shield" && e.shield <= 0;
            const color = e.cracked ? this._c.setRGB(1.9, 1.7 + Math.sin(t * 12) * 0.3, 1.1)
                : e.aims ? this._c.setRGB(2.4, 1.1 + Math.sin(t * 40) * 0.5, 0.7)
                : rush.slowed > 0 || cold(rush, e) ? this._c.setRGB(0.45 + e.flash, 0.8 + e.flash, 1.5 + e.flash)
                : bare ? this._c.setRGB(1.5 + e.flash, 0.75 + e.flash, 0.7 + e.flash) : this._white(1 + e.flash * 1.6);
            if (FLIES[e.kind]) {
                this._put(c[e.kind], e.x, this.lift(e), e.z, { rx: e.wait > 0.95 ? 0.7 : -0.1, rz: Math.sin(beat * 0.6) * (e.kind === "mail" ? 0.25 : 0.1), s, color });
            } else if (e.kind === "block") {
                this._put(c.block, e.x, 0, e.z, { s, color });
            } else {
                const heavy = e.kind === "tv", hop = Math.abs(Math.sin(beat * (heavy ? 0.45 : 0.8)));
                this._put(c[e.kind], e.x, hop * (heavy ? 0.12 : 0.24), e.z, { rz: Math.cos(beat * (heavy ? 0.45 : 0.8)) * (heavy ? 0.07 : 0.13), s, sy: s * (0.9 + hop * 0.14), color });
            }
            this._shadowAt(e.x, e.z, e.r * 3, near);
        }
        // What was beaten goes flying.
        this.dying = this.dying.filter((o) => {
            o.age += dt;
            const left = 1 - o.age / (o.boss ? 0.9 : 0.5);
            const y = o.vy * o.age - 11 * o.age * o.age;
            if (o.boss) {
                const b = this.bosses[o.kind.slice(5)];
                b.visible = left > 0;
                b.position.set(o.x, Math.max(0, y), o.z + o.vz * o.age);
                b.rotation.set(-o.age * 5, 0, o.age * 3);
                b.scale.setScalar(Math.max(0.01, left) * 1.15);
            } else if (left > 0) {
                this._put(c[o.kind], o.x + o.vx * o.age, y, o.z + o.vz * o.age, { rx: -o.age * 9, rz: o.age * o.vx * 2, s: 0.3 + left * 0.75, color: this._white(1.7) });
            }
            return left > 0;
        });

        for (const b of rush.bolts) {
            // They give out where their reach ends.
            this._put(c.bolt, b.x, 1, b.z, { ry: -Math.atan2(b.vx, -36) + Math.PI, s: clamp((b.z + rush.reach) / 6, 0.1, 1) * (b.only ? 0.7 : 1) });
            this._put(c.halo, b.x, 0.98, b.z + 0.25);
        }
        for (const r of rush.rockets) {
            this._put(c.heart, r.x, 1.1 + Math.sin(r.age * 9) * 0.25, r.z, { s: 0.5, ry: Math.atan2(r.vx, r.vz) });
            this._put(c.halo, r.x, 1, r.z);
        }
        if (this.mood === "run") for (const h of rush.orbits()) this._put(c.heart, h.x, 0.8 + Math.sin(t * 5 + h.x) * 0.1, h.z, { s: 0.62, ry: t * 4 });
        this.wall.visible = !!rush.wave;
        if (rush.wave) {
            this.wall.position.set(0, 0, rush.wave.z);
            for (let i = 0; i < 26; i++) {
                const x = -LANE - 0.6 + (i % 13) * 0.62;
                this._put(c.heart, x, 0.8 + Math.floor(i / 13) * 1.4 + Math.sin(t * 12 + i) * 0.3, rush.wave.z + Math.sin(i * 2.4) * 0.7, { s: 0.85, ry: Math.sin(t * 6 + i) * 0.7 });
            }
        }

        this._signs(real);
        this.battle.draw(dt);
        this._boss(dt);
        this._runners(dt, real);

        this.pulses = this.pulses.filter((p) => {
            p.age += real;
            const k = p.age / p.life;
            if (k >= 1) { this.group.remove(p.m); p.m.material.dispose(); return false; }
            p.m.scale.setScalar(0.4 + p.to * (1 - (1 - k) ** 2));
            p.m.material.opacity = 1 - k;
            return true;
        });
        for (const crowd of Object.values(c)) crowd.end();
        this.flash = ease(this.flash || 0, 0, 18, real);
        if (this.muzzle) { this.muzzle.scale.setScalar(0.03 + this.flash * 0.13); this.muzzle.visible = this.mood === "run" && this.flash > 0.05; }
    }

    /** Gates and chests, and what they say. */
    _signs(dt) {
        const rush = this.rush, c = this.crowds, used = new Set();
        for (const g of rush.gates) {
            const s = clamp((g.z - FAR) / 6, 0.01, 1);
            const joins = g.troop && this.images[`t_${g.troop}`];
            const sign = this._sign(g, () => new Sign(512, 384, LANE - 0.3, (x, state, w, h) => {
                const [key, part] = state.split("|"), good = !key.startsWith("−");
                const back = x.createLinearGradient(0, 0, 0, h);
                back.addColorStop(0, good ? "rgba(60,190,255,0.35)" : "rgba(255,60,80,0.35)");
                back.addColorStop(1, good ? "rgba(70,110,255,0.8)" : "rgba(200,10,60,0.8)");
                x.fillStyle = back;
                x.fillRect(0, 0, w, h);
                if (part) {
                    // How far it has been shot up, and that it can be.
                    const full = Number(part) >= 1;
                    x.fillStyle = "rgba(10,2,30,0.55)";
                    x.fillRect(30, h - 66, w - 60, 34);
                    x.fillStyle = full ? GOLD : good ? "#a8f0ff" : "#ff9a8a";
                    x.fillRect(30, h - 66, (w - 60) * clamp(Number(part), 0, 1), 34);
                    if (!full) words(x, "▲", w / 2, 46, 56, "#ffffff", good ? "#17387e" : "#6d0a22");
                }
                x.strokeStyle = Number(part) >= 1 ? GOLD : good ? "#c8f4ff" : "#ffc4c4";
                x.lineWidth = 14;
                x.strokeRect(7, 7, w - 14, h - 14);
                if (joins) {
                    x.drawImage(joins, w / 2 - h * 0.42, g.cost ? 0 : h * 0.08, h * 0.84, h * 0.84);
                    if (g.cost) words(x, `−${g.cost}`, w / 2, h - 62, 100, "#ffd0d0", "#6d0a22");
                } else words(x, key, w / 2, h / 2 + 8, 190, "#ffffff", good ? "#17387e" : "#6d0a22");
            }));
            used.add(g);
            const low = Math.min(0, g.from);
            sign.set(g.troop ? g.troop : g.times ? `×${g.times}`
                : `${g.n > 0 ? `+${g.n}` : `${g.n || "+0"}`.replace("-", "−")}|${((g.n - low) / (g.most - low)).toFixed(2)}`);
            g.kick = ease(g.kick || 0, 0, 11, dt);
            sign.mesh.position.set(g.x, 1.42 * s, g.z);
            sign.mesh.scale.setScalar(s * (1 + g.flash * 0.02 + g.kick * 0.1));
            sign.mesh.material.color.setScalar(1 + Math.min(1, g.kick) * 0.7);
            for (const side of [-1, 1]) this._put(c.post, g.x + side * (LANE / 2 - 0.06), 0, g.z, { s: s * 0.92 });
        }
        this._fork(used);
        for (const p of rush.pads) {
            const s = clamp((p.z - FAR) / 6, 0.01, 1), icon = this.images[`w_${p.what}`];
            const sign = this._sign(p, () => new Sign(512, 512, LANE - 0.2, (x, state, w, h) => {
                const [name, use] = state.split("|"), back = x.createLinearGradient(0, 0, 0, h);
                back.addColorStop(0, "rgba(255,190,60,0.25)");
                back.addColorStop(1, "rgba(120,50,0,0.88)");
                x.fillStyle = back;
                x.beginPath();
                x.roundRect(10, 10, w - 20, h - 20, 60);
                x.fill();
                x.strokeStyle = GOLD;
                x.lineWidth = 14;
                x.stroke();
                if (icon) x.drawImage(icon, w * 0.2, 14, w * 0.6, w * 0.6);
                const fit = (text, most) => { let size = most + 6; do { size -= 6; x.font = `900 ${size}px "Trebuchet MS", "Yu Gothic UI", system-ui, sans-serif`; } while (size > 26 && x.measureText(text).width > w - 60); return size; };
                words(x, name, w / 2, h * 0.71, fit(name, 70), "#ffffff", "#5b2a00");
                words(x, use, w / 2, h * 0.87, fit(use, 54), "#ffe9a3", "#5b2a00");
            }));
            used.add(p);
            sign.set(`${_t(WEAPON_TEXT[p.what][0])}|${_t(WEAPON_TEXT[p.what][1])}`);
            sign.mesh.position.set(p.x, (2.15 + Math.sin(this.clock * 3 + p.x) * 0.08) * s, p.z);
            sign.mesh.scale.setScalar(s);
            this._shadowAt(p.x, p.z, 2.6, s);
        }
        for (const o of rush.chests) {
            const s = clamp((o.z - FAR) / 6, 0.01, 1), jolt = o.flash * 0.1;
            this._put(c.chest, o.x, 0, o.z, { s: s * (1.35 + jolt), rz: Math.sin(this.clock * 40) * jolt * 0.6, color: this._white(1 + o.flash) });
            this._shadowAt(o.x, o.z, 2.2, s);
            const icon = this.images[GIFT[o.gift]];
            const sign = this._sign(o, () => new Sign(256, 256, 1.5, (x, key, w, h) => {
                if (icon) x.drawImage(icon, w * 0.17, 0, w * 0.66, h * 0.66);
                words(x, key, w / 2, h * 0.8, 74, "#ffffff", "#5b2a00");
            }));
            used.add(o);
            sign.set(String(Math.max(1, Math.ceil(o.hp))));
            sign.mesh.position.set(o.x, 2.15 * s + Math.sin(this.clock * 3) * 0.06, o.z);
            sign.mesh.scale.setScalar(s);
        }
        for (const d of rush.drops) {
            const icon = d.what !== "coins" && this.images[d.weapon ? `w_${d.weapon}` : GIFT[d.what]];
            if (!icon) continue;
            const sign = this._sign(d, () => new Sign(128, 128, 1.25, (x, key, w, h) => x.drawImage(icon, 0, 0, w, h)));
            used.add(d);
            sign.set(d.what);
            sign.mesh.position.set(d.x, 0.95 + Math.sin(this.clock * 4 + d.seed) * 0.14, d.z);
            this._shadowAt(d.x, d.z, 1);
        }
        for (const [key, sign] of this.signs) {
            if (used.has(key)) continue;
            this.group.remove(sign.mesh);
            sign.dispose();
            this.signs.delete(key);
        }
    }

    /** Two arches with what is behind them, and the rail that keeps them apart. */
    _fork(used) {
        const f = this.rush.fork;
        this.gone.visible = !!f?.on;
        if (!f) return;
        const from = Math.min(7, f.z);
        for (let z = from; z > Math.max(FAR + 1, f.z - 38); z -= 2) this._put(this.crowds.rail, 0, 0, z, { s: clamp((z - FAR) / 7, 0.01, 1) * 1.15 });
        if (f.on) {
            const to = Math.max(FAR + 4, f.z - 38);
            this.gone.position.set(-f.on * (LANE / 2 + 0.15), 0.03, (from + to) / 2);
            this.gone.scale.set(1, 1, Math.max(0.01, from - to));
        }
        if (f.z > 3) return;
        const s = clamp((f.z - FAR) / 6, 0.01, 1);
        f.sides.forEach((what, i) => {
            const side = i ? 1 : -1, icon = this.images[`s_${what}`], key = f[i] ||= {};
            const sign = this._sign(key, () => new Sign(512, 512, LANE - 0.15, (x, name, w, h) => {
                const back = x.createLinearGradient(0, 0, 0, h);
                back.addColorStop(0, "rgba(90,40,160,0.55)");
                back.addColorStop(1, "rgba(40,8,80,0.92)");
                x.fillStyle = back;
                x.fillRect(0, 0, w, h);
                x.strokeStyle = GOLD;
                x.lineWidth = 14;
                x.strokeRect(7, 7, w - 14, h - 14);
                if (icon) x.drawImage(icon, w * 0.24, 22, w * 0.52, w * 0.52);
                let size = 76;
                do { size -= 6; x.font = `900 ${size}px "Trebuchet MS", "Yu Gothic UI", system-ui, sans-serif`; } while (size > 30 && x.measureText(name).width > w - 60);
                words(x, name, w / 2, h * 0.7, size, "#ffffff", "#2a0a52");
                const { skulls } = FORKS[what];
                words(x, skulls ? "☠".repeat(skulls) : "♥", w / 2, h * 0.88, 62, skulls ? "#ff8f8f" : "#8affc0", "#2a0a52");
            }));
            used.add(key);
            sign.set(_t(FORK_TEXT[what][0]));
            sign.mesh.position.set(side * LANE / 2, 1.75 * s, f.z);
            sign.mesh.scale.setScalar(s);
            for (const p of [0.1, LANE - 0.06]) this._put(this.crowds.post, side * p, 0, f.z, { s: s * 1.15, color: this._c.setRGB(1.5, 1.2, 0.6) });
        });
    }

    _sign(key, make) {
        if (!this.signs.has(key)) {
            const sign = make();
            sign.mesh.renderOrder = 1;
            this.group.add(sign.mesh);
            this.signs.set(key, sign);
        }
        return this.signs.get(key);
    }

    _boss(dt) {
        const rush = this.rush, b = rush.boss, c = this.crowds;
        for (const [kind, o] of Object.entries(this.bosses)) {
            if (!b || b.kind !== kind) { if (!this.dying.some((d) => d.boss && d.kind.endsWith(kind))) o.visible = false; continue; }
            const step = this.clock * (b.z < -13 ? 9 : 3.4), angry = b.phase > 1, reels = b.open > 0;
            o.visible = b.z > FAR + 2;
            o.position.set(b.x, reels ? 0 : Math.abs(Math.sin(step)) * 0.22, b.z);
            o.rotation.set(reels ? -0.2 : 0.05, Math.sin(step * 0.5) * 0.12, reels ? Math.sin(this.clock * 9) * 0.16 : Math.sin(step) * 0.05 + (angry ? Math.sin(this.clock * 45) * 0.02 : 0));
            const silver = b.mirror > 0 && b.mirror <= SILVER, glint = b.mirror > SILVER;
            o.scale.setScalar((b.rage ? 1.28 : 1.15) + b.flash * 0.05);
            const hit = 1 + b.flash * (b.guarded ? 0.15 : reels ? 1.1 : 0.7), red = angry ? 0.25 : 0;
            if (silver || glint) {
                const k = silver ? 1.7 + Math.sin(this.clock * 9) * 0.15 : 1 + Math.abs(Math.sin(this.clock * 20)) * 1.6;
                for (const m of o.children) m.material.color.setRGB(k * 0.42, k * 0.62, k * 1.15);
            } else for (const m of o.children) m.material.color.setRGB(hit + red, hit - red * 0.8, hit - red * 0.8 + (b.guarded ? 0.5 : 0));
            this._shadowAt(b.x, b.z, 5);
        }
        // Its gloves hang beside it, and come down on the marks. The moon has none.
        // Those that come in an order show it first, stay faintly there, and fill up
        // before they come down.
        const FALL = 0.42, FILL = 0.85, lit = (z) => !z.order || z.time > z.shown;
        const slams = rush.zones.filter((z) => !z.ray && lit(z)), falling = slams.filter((z) => !z.shell && z.warn - z.time < FALL);
        if (b && b.kind !== "moon") {
            for (const side of [-1, 1]) {
                if (falling.length > (side > 0 ? 0 : 1)) continue;
                this._put(c.glove, b.x + side * 2.1, 1.9 + Math.sin(this.clock * 3 + side) * 0.25, b.z + 0.6, { s: 1.25, rx: -0.5, ry: side * 0.4 });
            }
        }
        for (const z of falling) this._put(c.glove, z.x, ((z.warn - z.time) / FALL) ** 0.7 * 4.6, -0.6, { s: 1.1 + z.r });
        this.gloves = this.gloves.filter((g) => {
            g.age += dt;
            this._put(c.glove, g.x, Math.max(0, g.age - 0.25) * 16, -0.6, { s: 1.1 + g.r, sy: (1.1 + g.r) * (0.75 + Math.min(0.25, g.age)) });
            return g.age < 0.6;
        });
        this.marks.forEach((m, i) => {
            const z = slams[i];
            m.visible = !!z;
            if (!z) return;
            m.position.set(z.x, 0.05 + i * 0.004, -0.7);
            m.scale.set(z.r, 1, z.r * 1.5);
            m.material.uniforms.part.value = !z.order ? clamp(z.time / z.warn, 0, 1)
                : z.time < z.shown + 0.45 ? 1 : clamp(1 - (z.warn - z.time) / FILL, 0, 1);
            m.material.uniforms.time.value = this.clock;
        });
    }

    /** The companion's copies, finding their places around them. */
    _runners(dt, real) {
        const rush = this.rush, r = rush.radius, tall = this.host.height, alone = this.host instanceof PlainHost;
        const want = Math.min(MAX_COPIES, Math.max(0, rush.squad - 1));
        while (this.copies.length < want) {
            this.copies.push({ x: this.x + (Math.random() - 0.5) * r, z: -0.6 - Math.random() * r, size: 0 });
        }
        for (let i = this.copies.length - 1; i >= want; i--) {
            const o = this.copies.pop(), p = this.spot(o.x, 0.9, o.z);
            this.fx.burst(p.x, p.y, { color: "#ff9adf", n: 9, speed: 240, size: 14 });
        }
        const n = this.copies.length;
        this.copies.forEach((o, i) => {
            let x, z;
            if (this.mood === "pose") {
                // In rows behind them, there for the picture.
                const row = Math.floor(i / 7), across = Math.min(7, n - row * 7);
                x = this.x + ((i % 7) - (across - 1) / 2) * 0.85 + (row % 2) * 0.3;
                z = -1.5 - row * 0.9;
            } else {
                const a = i * 2.39996, far = r * Math.sqrt((i + 0.6) / Math.max(4, n));
                x = this.x + Math.cos(a) * far;
                z = -0.55 - r * 0.62 + Math.sin(a) * far * 0.62;
            }
            const rate = this.mood === "pose" ? 5 : 11;
            o.x = ease(o.x, x, rate, real);
            o.z = ease(o.z, z, rate, real);
            o.size = ease(o.size, 0.94, 9, real);
        });
        const { spot, look, tint } = this.squad;
        let count = 0;
        const card = (x, z, size, mirrored, color, ghost = 1, y = 0) => {
            if (count >= MAX_CARDS) return;
            spot.setXYZ(count, x, tall * 0.5 * size + y, z);
            look.setXYZ(count, size, mirrored ? -1 : 1, ghost);
            this._c.set(color).toArray(tint.array, count * 3);
            if (ghost) this._shadowAt(x, z, 0.95);
            count += 1;
        };
        if (alone) card(this.x, 0, 1.05, false, COPY_COLOR, 0, Math.abs(Math.sin(this.clock * 9)) * 0.1 * this.pace);
        this.copies.forEach((o, i) => card(o.x, o.z, o.size, i % 2, COPY_COLOR));
        // Those who joined run at the sides, each in the colour of what they do.
        const troops = Object.entries(rush.troops).flatMap(([kind, many]) => Array(many).fill(kind));
        troops.forEach((kind, i) => {
            const side = i % 2 ? 1 : -1, back = Math.floor(i / 2);
            if (this.mood === "pose") card(this.x + side * (1.6 + back * 0.6), -1 - back * 0.5, 1, side > 0, TROOP_COLOR[kind]);
            else card(this.x + side * (r + 0.32), 0.1 - back * 0.42, 1, side > 0, TROOP_COLOR[kind]);
        });
        for (const a of rush.raiders) {
            const hop = Math.abs(Math.sin(this.clock * 11 + a.seed));
            card(a.x, a.z, 0.94, a.seed > 3, a.hp > 1 ? "#ffd66b" : "#ff8a5a", 1, a.busy ? hop * 0.12 : hop * 0.25);
        }
        spot.needsUpdate = look.needsUpdate = tint.needsUpdate = true;
        this.squad.mesh.geometry.instanceCount = count;
        this.squad.material.uniforms.time.value = this.clock;
        this.squad.material.uniforms.tall.value = tall * 1.25;
        this._shadowAt(this.x, 0, 1.15);

        const up = rush.shieldReady || rush.cover > 0, bubble = this.bubble;
        bubble.material.uniforms.strength.value = ease(bubble.material.uniforms.strength.value, up && this.mood === "run" ? 0.8 : 0, 8, real);
        bubble.material.uniforms.color.value.set(rush.cover > 0 ? GOLD : BLUE);
        bubble.position.set(this.x, 0.75, -r * 0.6);
        bubble.scale.set(r + 0.75, tall * 0.72, r + 0.85);

        this.count.set(String(rush.squad));
        this.count.mesh.visible = this.mood === "run";
        this.count.mesh.position.set(this.x, tall + 0.5, -0.4 - r);
    }

    // The scene as it is about to be drawn, their pose settled.
    _frame() {
        this.host.clear(this.group);
        const cam = this.host.camera;
        for (const sign of [...this.signs.values(), this.count]) sign.mesh.quaternion.copy(cam.quaternion);
        const f = this.host.figure;
        if (f && this.host.r.vrm !== this.armed) this._arm(f);
        if (!f || !this.shot || !this.squad.mesh.geometry.instanceCount) return;
        // One picture of them from the side the camera is on, for every copy.
        const gl = this.host.gl, tall = this.host.height, half = (tall * 1.25) / 2, shot = this.shotCamera;
        const from = this._p.copy(cam.position).sub(new THREE.Vector3(this.x, tall * 0.5, 0)).normalize().multiplyScalar(8);
        shot.left = shot.bottom = -half;
        shot.right = shot.top = half;
        shot.position.set(this.x, tall * 0.5, 0).add(from);
        shot.up.copy(UP);
        shot.lookAt(this.x, tall * 0.5, 0);
        shot.updateProjectionMatrix();
        shot.updateMatrixWorld();
        const target = gl.getRenderTarget(), clear = gl.getClearAlpha();
        this.group.visible = false;
        gl.setRenderTarget(this.shot);
        gl.setClearAlpha(0);
        gl.clear();
        gl.render(this.host.scene, shot);
        gl.setRenderTarget(target);
        gl.setClearAlpha(clear);
        this.group.visible = true;
    }

    /** The blaster, into their right hand (held as the roam set's toys are). */
    _arm() {
        const vrm = (this.armed = this.host.r.vrm);
        this.blaster?.removeFromParent();
        const hand = vrm?.humanoid?.getRawBoneNode?.("rightHand");
        if (!hand || vrm.isPngLook) return;
        const old = vrm.meta?.metaVersion === "0";
        const blaster = (this.blaster = new THREE.Group());
        for (const [part, geometry] of Object.entries(this.blasterShape)) {
            const m = new THREE.Mesh(geometry, this.materials[part]);
            m.frustumCulled = false;
            blaster.add(m);
        }
        this.muzzle = new THREE.Mesh(this.ownMuzzle ||= new THREE.IcosahedronGeometry(1, 1),
            this.muzzleLight ||= new THREE.MeshBasicMaterial({ color: "#ff9fd0", transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        this.muzzle.position.set(0, 0.52, 0);
        blaster.add(this.muzzle);
        blaster.position.set(old ? 0.05 : -0.05, -0.028, 0);
        blaster.quaternion.set(0.70711, 0, 0, 0.70711);
        if (old) blaster.quaternion.premultiply(new THREE.Quaternion(0, 1, 0, 0));
        hand.add(blaster);
    }

    close() {
        this.leave();
        for (const s of this.signs.values()) s.dispose();
        for (const p of this.pulses) p.m.material.dispose();
        for (const c of Object.values(this.crowds)) c.dispose();
        this.count.dispose();
        this.squad.dispose();
        this.ownMuzzle?.dispose();
        this.muzzleLight?.dispose();
        for (const o of this.own) o.dispose();
        this.pmrem.dispose();
        this.host.close();
    }
}
