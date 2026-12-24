// The snow a shaken globe lets out (world.js shakeGlobe): falling through the
// air, on whatever wind the toys make, and settling. On the desktop it piles
// up along the bottom of the screen and on the tops of the user's own
// windows, rides them about, and comes off when one is shut or dragged away
// quickly; in the room it covers the floor. They leave tracks in it either
// way. Then it melts.

import { SNOW_MELT_S } from "./catalog";
import { v3 } from "./physics";

const rand = (a, b) => a + Math.random() * (b - a);

// Snowflakes come down at about a metre a second whatever their size
// (Locatelli & Hobbs 1974, for aggregates), swaying as they go (the sway,
// and the spread, by eye).
const FALL = [0.75, 1.25];         // m/s
const SWAY = 0.25;                 // m/s
// They take on the air's own speed this quickly (by eye).
const AIR_RATE = 3;                // 1/s

// ── the desktop ───────────────────────────────────────────────────────────

// Flakes on their way down at once on a 1920 px wide screen, and how wide
// and deep the heap one makes is (px, by eye: a shake leaves about a
// centimetre or two on a real-size companion's floor).
const DESK_FLAKES = 230;
const BIN = 4;                     // px a column of lying snow is wide
const HEAP = 5;                    // columns either side
const HEAP_H = 1.1;                // px
const DEEPEST = 26;                // px
// Lying snow slumps till no column stands this far over the next (by eye).
const SLOPE = 1.3;                 // px
// A window moved faster than this sheds its snow (by eye).
const SHAKE_OFF = 700;             // px/s

export class DeskSnow {
    constructor(stage) {
        this.st = stage;
        this.flakes = [];
        this.heaps = new Map();    // window id, or "floor" → {x, y, h: Float32Array}
        this.dots = [3, 4.5, 6.5].map((r) => flakeSprite(r));
        this.melt = 0;
        this.lying = false;
    }

    /** Where snow can lie now, in px: the window tops, and the floor. */
    _tops() {
        const st = this.st, k = st.k, H = st.H;
        const tops = st._ledges.map((l) => ({ key: l.win, y: H - l.y * k, x0: l.x0 * k, x1: l.x1 * k, win: st.d.world.window(l.win) }));
        tops.push({ key: "floor", y: H, x0: 0, x1: st.W, win: { x: 0, y: H, width: st.W } });
        return tops.filter((t) => t.win);
    }

    _heap(t) {
        const n = Math.ceil(t.win.width / BIN) + 1;
        let p = this.heaps.get(t.key);
        if (!p) this.heaps.set(t.key, p = { x: t.win.x, y: t.y, h: new Float32Array(n) });
        else if (p.h.length !== n) {
            const h = new Float32Array(n);
            h.set(p.h.subarray(0, n));
            p.h = h;
        }
        return p;
    }

    _flake(x, y) {
        const near = Math.random();
        return { x, y, vx: 0, fall: rand(...FALL), size: near < 0.55 ? 0 : near < 0.88 ? 1 : 2, ph: rand(0, 6.3), w: rand(0.8, 1.8) };
    }

    step(dt) {
        const st = this.st, k = st.k, W = st.W, H = st.H;
        const falling = st.snowT > 0;
        const tops = this._tops();
        // As many a second as keeps the sky full.
        if (falling) {
            const rate = (DESK_FLAKES * W) / 1920 / (H / k);
            for (let n = Math.floor(rate * dt + Math.random()); n > 0; n--) this.flakes.push(this._flake(rand(-0.05 * W, 1.05 * W), rand(-30, -8)));
        }
        this._windows(tops, dt);
        for (const f of this.flakes) {
            const wind = st.windAt(st.fromPx(f.x, f.y));
            const sway = SWAY * Math.sin(st.time * f.w + f.ph);
            f.vx += ((wind ? wind.x : 0) - f.vx) * Math.min(1, AIR_RATE * dt);
            const was = f.y;
            f.x += (f.vx + sway) * k * dt;
            f.y += (f.fall - (wind ? wind.y : 0)) * k * dt;
            for (const t of tops) {
                if (f.x < t.x0 || f.x > t.x1) continue;
                const p = this._heap(t), i = Math.round((f.x - t.win.x) / BIN);
                const top = t.y - (p.h[i] || 0);
                if (was > top + 4 || f.y < top) continue;
                for (let j = -HEAP; j <= HEAP; j++) {
                    if (i + j < 0 || i + j >= p.h.length) continue;
                    const c = 1 - Math.abs(j) / (HEAP + 1);
                    p.h[i + j] = Math.min(DEEPEST, p.h[i + j] + HEAP_H * c * (1 + f.size * 0.35));
                }
                f.done = true;
                break;
            }
            if (f.y > H + 20) f.done = true;
        }
        this.flakes = this.flakes.filter((f) => !f.done);
        this._tracks(tops, dt);
        // Slumping, and once it has stopped, melting: the thin bits first.
        this.melt = falling ? 0 : this.melt + dt;
        const gone = falling ? 0 : (DEEPEST / SNOW_MELT_S) * dt * (this.melt < 4 ? 0 : 1.2);
        let any = false;
        for (const p of this.heaps.values()) {
            const h = p.h;
            for (let i = 1; i < h.length; i++) {
                const d = h[i] - h[i - 1];
                if (d > SLOPE) { const m = (d - SLOPE) * 0.25; h[i] -= m; h[i - 1] += m; }
                else if (d < -SLOPE) { const m = (-d - SLOPE) * 0.25; h[i] += m; h[i - 1] -= m; }
            }
            for (let i = 0; i < h.length; i++) {
                if (gone) h[i] = Math.max(0, h[i] - gone);
                if (h[i] > 0.05) any = true;
            }
        }
        this.lying = any || this.flakes.length > 0;
        if (!this.lying && !falling) this.heaps.clear();
    }

    /** A window's snow goes where it goes; shut, minimised or whipped away
     *  from under it, the snow comes down. */
    _windows(tops, dt) {
        for (const [key, p] of this.heaps) {
            if (key === "floor") continue;
            const w = this.st.d.world.window(key);
            const moved = w ? Math.hypot(w.x - p.x, w.y - p.y) : 0;
            if (w && moved < SHAKE_OFF * Math.max(dt, 1 / 120)) { p.x = w.x; p.y = w.y; continue; }
            let n = 0;
            for (let i = 0; i < p.h.length && n < 90; i += 2) {
                if (p.h[i] < 0.6 || Math.random() > p.h[i] / 8) continue;
                const f = this._flake(p.x + i * BIN + rand(-4, 4), p.y - rand(0, p.h[i]));
                f.fall *= 2.2;
                this.flakes.push(f);
                n++;
            }
            if (w) { p.x = w.x; p.y = w.y; p.h.fill(0); } else this.heaps.delete(key);
        }
    }

    /** Trodden down where they stand and walk, and under a toy. */
    _tracks(tops, dt) {
        const st = this.st, k = st.k, b = st.d.b;
        const press = (x, y, r) => {
            for (const t of tops) {
                const p = this.heaps.get(t.key);
                if (!p || Math.abs(y - t.y) > 6 || x < t.x0 || x > t.x1) continue;
                const i0 = Math.max(0, Math.floor((x - r - t.win.x) / BIN)), i1 = Math.min(p.h.length - 1, Math.ceil((x + r - t.win.x) / BIN));
                for (let i = i0; i <= i1; i++) p.h[i] += (Math.min(p.h[i], 2) - p.h[i]) * Math.min(1, dt * 7);
            }
        };
        if (st.body() && b.mode === "ground") press(b.x, b.y, st.d.body * 0.085);
        for (const t of st.toys) {
            if (t.alive && !t.heldBy && (t.grounded || t.resting)) press(t.p.x * k, st.H - (t.p.y - t.radius) * k, t.radius * k * 0.7);
        }
    }

    draw(g) {
        for (const f of this.flakes) {
            const s = this.dots[f.size];
            g.drawImage(s, f.x - s.width / 2, f.y - s.height / 2);
        }
        for (const t of this._tops()) {
            const p = this.heaps.get(t.key);
            if (!p) continue;
            const i0 = Math.max(0, Math.ceil((t.x0 - t.win.x) / BIN)), i1 = Math.min(p.h.length - 1, Math.floor((t.x1 - t.win.x) / BIN));
            if (i1 - i0 < 3) continue;
            // Rounded off toward a window's ends.
            const end = t.key === "floor" ? 1 : 5;
            const h = (i) => p.h[i] * Math.min(1, (i - i0 + 1) / end, (i1 - i + 1) / end);
            const base = t.y + (t.key === "floor" ? 0 : 1.5);
            const x = (i) => t.win.x + i * BIN;
            const top = new Path2D(), body = new Path2D();
            body.moveTo(x(i0), base);
            let deepest = 0;
            for (let i = i0; i <= i1; i++) {
                const y = base - h(i);
                deepest = Math.max(deepest, h(i));
                body.lineTo(x(i), y);
                if (i === i0) top.moveTo(x(i), y); else top.lineTo(x(i), y);
            }
            if (deepest < 0.4) continue;
            body.lineTo(x(i1), base);
            body.closePath();
            const grad = g.createLinearGradient(0, base - deepest, 0, base);
            grad.addColorStop(0, "#ffffff");
            grad.addColorStop(1, "#d3e2f2");
            g.fillStyle = grad;
            g.fill(body);
            // (An edge to it, for a white window behind.)
            g.strokeStyle = "rgba(100,130,170,.38)";
            g.lineWidth = 1;
            g.stroke(top);
        }
    }
}

/** A soft white flake, a little blue round the edge so it shows against a
 *  white window too. */
function flakeSprite(r) {
    const c = document.createElement("canvas");
    c.width = c.height = Math.ceil(r * 2 + 4);
    const g = c.getContext("2d"), m = c.width / 2;
    const grad = g.createRadialGradient(m, m, 0, m, m, r);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.5, "rgba(255,255,255,.95)");
    grad.addColorStop(0.72, "rgba(176,200,228,.55)");
    grad.addColorStop(1, "rgba(148,176,210,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    return c;
}

// ── the room ──────────────────────────────────────────────────────────────

// Flakes in the air at once, over this much floor, from this high up; their
// size; and the snow on the floor: a picture of it this many pixels across,
// a landed flake's patch, redrawn this often (all by eye).
const ROOM_FLAKES = 1100;
const ROOM_R = 3.4;                // m
const ROOM_H = 3.4;                // m
const FLAKE_SIZE = [0.014, 0.034]; // m
const COVER_PX = 768;
const PATCH = [0.07, 0.15];        // m
const COVER_S = 0.1;
// A footprint, and how far a foot lifts before it leaves the next one.
const FOOT = [0.055, 0.12];        // m
const FOOT_DOWN = 0.14;            // m, a foot bone (the ankle) this low is on the floor
const STEP = 0.16;                 // m

const VERTEX = /* glsl */`
    attribute float size;
    attribute float alpha;
    uniform float scale;
    varying float vAlpha;
    void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(size * scale * projectionMatrix[1][1] / -mv.z, 1.5, 48.0);
        gl_Position = projectionMatrix * mv;
        vAlpha = alpha;
    }`;
const FRAGMENT = /* glsl */`
    uniform vec3 tint;
    varying float vAlpha;
    void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = vAlpha * (1.0 - smoothstep(0.35, 1.0, d));
        if (a < 0.01) discard;
        gl_FragColor = vec4(tint, a);
        #include <colorspace_fragment>
    }`;

export class RoomSnow {
    constructor(stage) {
        this.st = stage;
        const { THREE } = stage;
        this.home = { ...stage.home };
        this.lying = false;
        this.clear = 1;            // the cover's fade, 1 to 0 as it melts
        this.settled = 0;
        this.flakes = Array.from({ length: ROOM_FLAKES }, () => ({ on: false }));
        const geo = new THREE.BufferGeometry();
        for (const [name, n] of [["position", 3], ["size", 1], ["alpha", 1]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(ROOM_FLAKES * n), n));
        this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
            uniforms: { scale: { value: 1 }, tint: { value: new THREE.Color("#ffffff") } },
            vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
        }));
        this.points.frustumCulled = false;
        // The floor's cover: a flat picture, lit and shadowed like the floor.
        this.canvas = document.createElement("canvas");
        this.canvas.width = this.canvas.height = COVER_PX;
        this.g = this.canvas.getContext("2d");
        this.map = new THREE.CanvasTexture(this.canvas);
        this.map.colorSpace = THREE.SRGBColorSpace;
        this.cover = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_R * 2, ROOM_R * 2), new THREE.MeshStandardMaterial({
            map: this.map, transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        }));
        this.cover.rotation.x = -Math.PI / 2;
        this.cover.position.set(this.home.x, stage.ground + 0.006, this.home.z);
        this.cover.receiveShadow = true;
        this.cover.renderOrder = 1;
        stage.root.add(this.cover, this.points);
        this.patch = patchSprite();
        this.feet = {};
        this._due = 0;
    }

    dispose() {
        this.cover.removeFromParent();
        this.points.removeFromParent();
        this.cover.geometry.dispose();
        this.cover.material.dispose();
        this.map.dispose();
        this.points.geometry.dispose();
        this.points.material.dispose();
    }

    /** A floor point in the cover's px. */
    _px(x, z) {
        const s = COVER_PX / (ROOM_R * 2);
        return [(x - this.home.x + ROOM_R) * s, (z - this.home.z + ROOM_R) * s, s];
    }

    step(dt) {
        const st = this.st, ground = st.ground;
        const falling = st.snowT > 0;
        const pos = this.points.geometry.attributes.position, size = this.points.geometry.attributes.size, alpha = this.points.geometry.attributes.alpha;
        // A second or two for the sky to fill.
        let start = falling ? Math.ceil((ROOM_FLAKES / (ROOM_H / FALL[0])) * dt) : 0, up = 0;
        this.flakes.forEach((f, i) => {
            if (!f.on) {
                if (!start) { alpha.setX(i, 0); return; }
                start--;
                // Thinner toward the edge.
                const a = rand(0, Math.PI * 2), r = ROOM_R * 0.97 * Math.random() ** 0.62;
                Object.assign(f, {
                    on: true, p: v3(this.home.x + Math.cos(a) * r, ground + ROOM_H, this.home.z + Math.sin(a) * r), v: v3(),
                    fall: rand(...FALL), size: rand(...FLAKE_SIZE), ph: rand(0, 6.3), w: rand(0.8, 1.8),
                });
            }
            up++;
            const wind = st.windAt(f.p), k = Math.min(1, AIR_RATE * dt);
            for (const c of ["x", "y", "z"]) f.v[c] += ((wind ? wind[c] : 0) - f.v[c]) * k;
            f.p.x += (f.v.x + SWAY * Math.sin(st.time * f.w + f.ph)) * dt;
            f.p.z += (f.v.z + SWAY * Math.cos(st.time * f.w * 0.8 + f.ph)) * dt;
            f.p.y += (f.v.y - f.fall) * dt;
            if (f.p.y <= ground) {
                f.on = false;
                this._land(f);
            }
            pos.setXYZ(i, f.p.x, f.p.y, f.p.z);
            size.setX(i, f.size);
            alpha.setX(i, f.on ? 0.95 * Math.min(1, (ground + ROOM_H - f.p.y) * 3) : 0);
        });
        pos.needsUpdate = size.needsUpdate = alpha.needsUpdate = true;
        this.points.visible = up > 0;
        this.points.material.uniforms.scale.value = st.r.renderer.getDrawingBufferSize(new st.THREE.Vector2()).y;
        // White in daylight, dimmer with the room's lights down (by eye).
        this.points.material.uniforms.tint.value.set("#ffffff").multiplyScalar(0.5 + 0.5 * (st._dim ?? 1));
        this._tracks();
        // Melting: the whole of it fading away.
        this.clear = falling ? Math.min(1, this.clear + dt) : Math.max(0, this.clear - dt / SNOW_MELT_S);
        this.cover.material.opacity = Math.min(1, this.clear * 1.6);
        if ((this._due -= dt) <= 0 && this._dirty) {
            this._due = COVER_S;
            this._dirty = false;
            this.map.needsUpdate = true;
        }
        this.lying = up > 0 || this.clear > 0;
    }

    _land(f) {
        const [x, y, s] = this._px(f.p.x, f.p.z);
        const r = rand(...PATCH) * s;
        this.g.globalAlpha = 0.5;
        this.g.drawImage(this.patch, x - r, y - r, r * 2, r * 2);
        this.g.globalAlpha = 1;
        this._dirty = true;
    }

    /** Their footprints, and the track a rolling toy leaves. */
    _tracks() {
        const st = this.st;
        for (const side of ["left", "right"]) {
            const p = st.r.vrm ? st.bodyApi._bone([`${side}Foot`]) : null;
            if (!p || p.y - st.ground > FOOT_DOWN) continue;
            const last = this.feet[side];
            if (last && Math.hypot(p.x - last.x, p.z - last.z) < STEP) continue;
            this.feet[side] = p;
            // The ankle's toward the heel: the print a little ahead of it.
            const f = st.body().facing;
            this._print(p.x + f.x * 0.05, p.z + f.z * 0.05, FOOT, Math.atan2(f.x, f.z), 0.75);
        }
        for (const t of st.toys) {
            if (!t.alive || t.heldBy || !t.grounded || t.resting || t.def.pet) continue;
            this._print(t.p.x, t.p.z, [t.radius * 0.55, t.radius * 0.55], 0, 0.3);
        }
    }

    _print(x, z, [w, l], yaw, strength) {
        const [px, py, s] = this._px(x, z);
        const g = this.g;
        g.save();
        g.globalCompositeOperation = "destination-out";
        g.globalAlpha = strength;
        g.translate(px, py);
        g.rotate(-yaw);
        g.drawImage(this.patch, -w * s * 1.3, -l * s * 1.3, w * s * 2.6, l * s * 2.6);
        g.restore();
        this._dirty = true;
    }
}

/** A soft white patch: a landed flake's, and (rubbed out) a footprint's. */
function patchSprite() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.45, "rgba(255,255,255,.8)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return c;
}
