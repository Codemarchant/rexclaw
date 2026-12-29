// What Heart Rush draws and plays besides the run itself: everything that shoots
// back, the fortress, what falls from the sky, and what lies about to be picked
// up. rush_view.js has the scene and calls this every frame.
import * as THREE from "three";
import { FAR } from "./rush";
import { SILVER } from "./rush_battles";
import { FORTS, GUARD_SHIELD, KINDS } from "./rush_data";
import { HOSE, LANCE, QUIET, hoseWidth } from "./rush_weapons";

const GOLD = "#ffd66b", PINK = "#ff5fa2", BLUE = "#4fdcff";
// Theirs never look like ours: pink is what the squad shoots.
const ORB = "#ff7a1f", ORB_HALO = "#ff4a1f", NOTE = "#ff3b5f", GIFT = "#4dff9a", IRON = "#5b5470", MOON = "#fff0a8";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const flat = (o) => ({ transparent: true, depthWrite: false, toneMapped: false, ...o });

export class BattleView {
    constructor(view, keep) {
        this.view = view;
        const add = (name, geometry, material, max) => { view.crowds[name] = view.flock(keep(geometry), keep(material), max); };
        const shine = { blending: THREE.AdditiveBlending };
        add("orb", new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ toneMapped: false }), 320);
        add("orbHalo", new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial(flat({ map: keep(view._spotTexture("255,255,255")), ...shine })), 300);
        // Flat on the way: where something is about to go, or a light falls.
        add("strip", new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(flat({ opacity: 0.5, ...shine })), 24);
        add("bar", new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, transparent: true }), 160);
        for (const m of view.crowds.bar.meshes) m.renderOrder = 4;
        const tube = () => new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0);
        add("ray", tube(), new THREE.MeshBasicMaterial(flat({ opacity: 0.55, side: THREE.DoubleSide, ...shine })), 12);
        this.m = new THREE.Matrix4();
        this.q = new THREE.Quaternion();
        this.e = new THREE.Euler();
        this.p = new THREE.Vector3();
        this.s = new THREE.Vector3();
        this.c = new THREE.Color();
        this.last = {};
        this.lances = [];
    }

    /** One of a crowd, stretched any way. */
    put(name, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0, k = 1) {
        this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(sx, sy, sz));
        this.view.crowds[name].put(this.m, this.c.set(color).multiplyScalar(k));
    }

    /** A sound that comes too often to be played every time. */
    often(name, gap, options) {
        const now = this.view.clock;
        if (now - (this.last[name] ?? -9) < gap) return;
        this.last[name] = now;
        this.view.audio.play(name, options);
    }

    hear(event, data, at) {
        const v = this.view, { fx, audio } = v, some = (from, to) => from + Math.random() * (to - from);
        if (event === "orb") this.often("orb", 0.12, { gain: 0.35, rate: some(0.9, 1.15) });
        else if (event === "orbPop") { if (at) fx.burst(at.x, at.y, { color: ORB, n: 5, speed: 180, size: 11 }); }
        else if (event === "pads") audio.play("horn", { gain: 0.3, rate: 1.9 });
        else if (event === "weapon") {
            v._pulse(v.rush.x, 0, GOLD, 7, 0.6);
            fx.flash(GOLD, 0.35);
            audio.play("upgrade", { gain: 0.8, rate: 1.25 });
        } else if (event === "weaponOver") audio.play("shield", { gain: 0.35, rate: 0.55 });
        else if (event === "flames") this.often("beam", 0.4, { gain: 0.25, rate: some(0.9, 1.05) });
        else if (event === "lance") { this.lances.push({ x: data.x, z: data.z, age: 0 }); audio.play("laser", { gain: 0.35, rate: some(1.2, 1.3) }); fx.shake(3); }
        else if (event === "cannon") audio.play("cannon", { gain: 0.4, rate: some(1.1, 1.25) });
        else if (event === "cold") { v._pulse(v.rush.x, 0, "#a8ecff", 20, 0.8); this.often("shield", 0.5, { gain: 0.25, rate: 0.6 }); }
        else if (event === "bounced") { if (at) fx.ring(at.x, at.y, { color: BLUE, to: 60, width: 6, life: 0.25 }); this.often("shield", 0.08, { gain: 0.5, rate: some(1.5, 1.8) }); }
        else if (event === "orbHit") { if (at) fx.burst(at.x, at.y, { color: "#ff6a3d", n: 14, speed: 320, size: 16 }); }
        else if (event === "fortShot") {
            const gun = data.kind === "cannon" || data.kind === "mortar";
            if (gun) this.often("cannon", 0.15, { gain: data.kind === "mortar" ? 0.55 : 0.45, rate: data.kind === "mortar" ? 0.8 : some(0.95, 1.1) });
            else this.often("orb", 0.12, { gain: 0.4 });
            if (at && gun) fx.burst(at.x, at.y, { color: "#ffd9a0", n: 7, speed: 200, size: 13 });
        } else if (event === "fortDown") {
            const big = data.kind === "hq";
            fx.shake(big ? 20 : data.kind === "wall" ? 3 : 9);
            fx.burst(at.x, at.y, { color: big ? GOLD : "#ffb36b", n: big ? 70 : 22, speed: big ? 620 : 380, size: 20 });
            fx.ring(at.x, at.y, { color: GOLD, to: big ? 260 : 110 });
            v._pulse(data.x, data.z, "#ffb36b", big ? 7 : 3, 0.5);
            audio.play("crumble", { gain: data.kind === "wall" ? 0.35 : 0.75, rate: data.kind === "wall" ? 1.35 : 1 });
        } else if (event === "siege") { audio.play("horn", { gain: 0.8 }); audio.swap("music_siege"); }
        else if (event === "siegeOver") audio.swap(v.track);
        else if (event === "stars") audio.play("level_up", { gain: 0.7, rate: 0.9 + data.stars * 0.1 });
        else if (event === "raid") {
            v.copies.length = Math.min(v.copies.length, Math.max(0, v.rush.squad - 1));
            v._pulse(v.rush.x, -1, PINK, 6, 0.5);
            audio.play("horn", { gain: 0.6, rate: 1.35 });
        } else if (event === "raiderDown") { if (at) fx.burst(at.x, at.y, { color: "#ff9adf", n: 8, speed: 220, size: 12 }); }
        else if (event === "horde") { audio.play("alarm", { gain: 0.6 }); fx.flash("#ff2f4f", 0.35); }
        else if (event === "hordeOver") { v._pulse(v.rush.x, 0, GOLD, 40, 0.9); audio.play("smash", { gain: 0.8 }); fx.shake(12); }
        else if (event === "thunder" || event === "snipe") {
            const to = event === "snipe" ? v.spot(data.to.x, 0.8, data.to.z) : at;
            const from = event === "snipe" ? v.spot(data.from.x, 1, data.from.z) : v.spot(data.x + some(-1, 1), 9, data.z);
            fx.beam(from.x, from.y, to.x, to.y, { color: event === "snipe" ? "#d3a6ff" : "#a8f0ff", width: event === "snipe" ? 5 : 13, life: 0.2 });
            fx.burst(to.x, to.y, { color: event === "snipe" ? "#d3a6ff" : BLUE, n: 7, speed: 260, size: 13 });
            this.often(event === "snipe" ? "laser" : "thunder", 0.25, { gain: event === "snipe" ? 0.2 : 0.35, rate: event === "snipe" ? 1.7 : some(0.95, 1.1) });
        } else if (event === "star") {
            if (data.party) for (const color of [PINK, GOLD, BLUE]) fx.burst(at.x, at.y, { color, n: 9, speed: 460, size: at.k * 20 });
            fx.burst(at.x, at.y, { color: data.bomb ? "#ffb04a" : PINK, n: 14, speed: 360, size: at.k * 22 });
            fx.ring(at.x, at.y, { color: data.bomb ? "#ffb04a" : "#ff9ac6", to: at.k * data.reach * 62, width: 8, life: 0.35 });
            this.often("meteor", 0.13, { gain: data.bomb ? 0.22 : 0.35, rate: some(0.9, 1.2) });
        } else if (event === "beam") audio.play("laser", { gain: 0.45 });
        else if (event === "ray") { audio.play("laser", { gain: 0.5, rate: 0.6 }); fx.shake(8); }
        else if (event === "warn") this.often("alarm", 0.6, { gain: 0.16, rate: 1.7 });
        else if (event === "glint") audio.play("star", { gain: 0.6, rate: 0.7 });
        else if (event === "mirrored") this.often("shield", 0.15, { gain: 0.45, rate: 1.9 });
        else if (event === "called") { v._pulse(data.x, data.z, "#ff5a5a", 5, 0.6); this.often("alarm", 0.4, { gain: 0.25, rate: 1.4 }); }
        else if (event === "rageSoon") audio.play("alarm", { gain: 0.5 });
        else if (event === "rage") { fx.flash("#ff1f3a", 0.6); fx.shake(18); audio.play("boss_in", { gain: 0.9, rate: 0.8 }); }
        else if (event === "fork") audio.play("horn", { gain: 0.35, rate: 1.6 });
        else if (event === "forked") { fx.shake(8); audio.play("smash", { gain: 0.35, rate: 0.8 }); }
        else if (event === "elite") audio.play("boss_in", { gain: 0.3, rate: 1.7 });
        else if (event === "shieldBroken") { fx.burst(at.x, at.y, { color: "#7f9cff", n: 14, speed: 320, size: 15 }); audio.play("shield", { gain: 0.35, rate: 1.7 }); }
        else if (event === "mend") v._pulse(data.x, data.z, "#7dffcf", 4, 0.6);
        else if (event === "held") { v._pulse(v.rush.x, 0, "#5aa2ff", 3, 0.4); this.often("shield", 0.2, { gain: 0.5, rate: 0.8 }); }
        else if (event === "healed") { const p = v._beside(-1); fx.word("+1", p.x, p.y, { size: 34, color: "#6dffb0", edge: "#0c4a2c" }); }
        else if (event === "took") {
            const p = v.spot(data.x, 0.8, Math.max(data.z, -4));
            fx.burst(p.x, p.y, { color: data.what === "coins" ? GOLD : BLUE, n: data.what === "coins" ? 7 : 22, speed: 280, size: 14 });
            if (data.what === "coins") this.often("coin", 0.07, { gain: 0.4, rate: some(0.95, 1.15) });
            else audio.play("gate_good", { gain: 0.8, rate: 1.15 });
        } else if (event === "rank") { fx.flash(GOLD, 0.3); v._pulse(v.rush.x, 0, GOLD, 6, 0.6); audio.play("level_up", { gain: 0.7 }); }
    }

    draw(dt) {
        const v = this.view, { rush, crowds: c, clock: t } = v, tilt = v.eye.at.y > 0 ? -0.35 : 0;
        const bar = (x, y, z, wide, part, color, thick = 1) => {
            this.put("bar", x, y, z, wide + 0.08, 0.12 * thick + 0.08, 1, "#2a0d33", tilt);
            this.put("bar", x - (wide * (1 - part)) / 2, y, z + 0.02, Math.max(0.01, wide * part), 0.12 * thick, 1, color, tilt);
        };
        for (const o of rush.orbs) {
            const y = 0.75, note = o.look === "note", ball = o.look === "ball";
            const color = o.good ? GIFT : note ? NOTE : ball ? IRON : ORB;
            // A white edge, so that none is lost among the coins and the bells.
            this.put("orb", o.x, y - o.r * 0.35, o.z - o.r * 1.2, o.r * 1.3, o.r * 1.3, o.r * 1.3, "#ffffff");
            this.put("orb", o.x, y, o.z, o.r, o.r, o.r, color, 0, 0, 0, note ? 1 + Math.sin(t * 20) * 0.2 : 1);
            this.put("orbHalo", o.x, y, o.z - 0.05, o.r, o.r, 1, o.good ? GIFT : note ? NOTE : ORB_HALO, tilt, 0, 0, ball ? 0.8 : 1);
            v._shadowAt(o.x, o.z, o.r * 4);
        }
        this._weapon(dt);
        for (const e of rush.enemies) {
            const near = clamp((e.z - FAR + 1) / 5, 0, 1), top = (v.tops[e.kind] || 1) * (e.elite ? 1.6 : 1) + (v.lift(e) || 0);
            if (e.elite && near) {
                v._put(c.crown, e.x, top * near, e.z, { s: near * 1.3, ry: t * 1.5 });
                bar(e.x, top + 0.75, e.z, 1.5, clamp(e.hp / e.max, 0, 1), GOLD);
            } else if ((e.kind === "tv" || KINDS[e.kind].act === "shield") && (e.hp < e.max || e.shield < e.max * GUARD_SHIELD)) {
                // The ones that take a lot of shooting show that it helps: first the
                // shield goes, then the rest.
                const held = e.shield > 0;
                bar(e.x, top + 0.2, e.z, e.kind === "tv" ? 1.3 : 0.95, clamp(held ? e.shield / (e.max * GUARD_SHIELD) : e.hp / e.max, 0, 1), held ? "#8fd0ff" : "#ff7a4f", 1.8);
            } else if (KINDS[e.kind].act === "guardian") bar(e.x, top + 0.25, e.z, 1.1, clamp(e.hp / e.max, 0, 1), "#ff8ac0");
            if (e.aims) {
                // It is about to shoot, and at whom.
                const a = rush.aim(e), long = Math.hypot(rush.x - e.x, e.z);
                this.put("strip", e.x + Math.sin(a) * long / 2, 0.05, e.z + Math.cos(a) * long / 2, 0.16, 1, long, "#ff5a2f", 0, a, 0, 0.8);
            }
            // The way it is about to come.
            if (e.kind === "ghost" && e.wait > 0 && e.wait < 0.95) this.put("strip", e.x, 0.05, e.z / 2 + 1, 0.85, 1, -e.z + 2, "#ff3a4f", 0, 0, 0, 0.5 + e.wait * 0.7);
        }
        for (const l of rush.lanes) this.put("strip", l.x, 0.05, FAR / 2 + 3, l.wide, 1, -FAR + 4, "#ff2f45", 0, 0, 0, 0.55 + Math.sin(t * 20) * 0.3);
        for (const f of rush.forts) {
            const s = clamp((f.z - FAR) / 7, 0.01, 1);
            f.aim = Math.max(0, f.aim - dt * 5);
            if (f.hp <= 0) { if (f.kind !== "wall") v._put(c.rubble, f.x, 0, f.z, { s: f.kind === "hq" ? 1.7 : 1 }); continue; }
            const turn = f.kind === "cannon" ? rush.aim(f) : 0;
            v._put(c[f.kind], f.x, 0, f.z, { s: s * (1 + f.flash * 0.04 + f.aim * 0.07), sy: s * (1 - f.aim * 0.1), ry: turn, color: v._white(1 + f.flash * 0.9) });
            v._shadowAt(f.x, f.z, f.r * 3.4, s);
            if (f.hp < f.max) bar(f.x, (v.tops[f.kind] || 1.5) + 0.3, f.z, f.kind === "hq" ? 2.4 : 1.1, f.hp / f.max, FORTS[f.kind].every ? "#ff7a4f" : "#8fe36b");
        }
        for (const s of rush.stars) {
            const fly = s.party ? 0.4 : 0.7, x = s.bomb ? s.from + (s.x - s.from) * clamp(1 - s.left / fly, 0, 1) : s.x + s.left * 3;
            v._put(c.heart, x, 0.4 + s.left * (s.bomb ? 5 : 16), s.bomb ? s.z * clamp(1 - s.left / fly, 0, 1) : s.z - s.left * 5, { s: s.party ? 0.8 : s.bomb ? 0.45 : 0.95, ry: t * 9, rx: t * 5 });
            if (!s.bomb) v._shadowAt(s.x, s.z, 2 - clamp(s.left, 0, 1));
        }
        for (const d of rush.drops) if (d.what === "coins") {
            v._put(c.coin, d.x, 0.55 + Math.sin(t * 4 + d.seed) * 0.12, d.z, { s: 1.25, ry: t * 4 + d.seed });
            v._shadowAt(d.x, d.z, 0.8);
        }
        if (v.mood !== "pose") for (const h of rush.helpers()) v._put(c.helper, h.x, 1.55 + Math.sin(t * 5 + h.x) * 0.1, h.z, { s: rush.has("buddy") ? 1.15 : 0.9, ry: Math.PI });
        if (rush.beam > 0) {
            const wide = rush.beamWidth * (0.85 + Math.sin(t * 50) * 0.1) * Math.min(1, rush.beam * 6);
            for (const [k, color] of [[1, PINK], [0.45, "#fff0fa"]]) this.put("ray", rush.x, 1, rush.front, wide * k, -FAR + rush.front, wide * k, color, -Math.PI / 2);
        }
        for (const z of rush.zones) {
            if (z.order && !z.rung && z.time > z.shown) { z.rung = true; v.audio.note("chime", z.order * 2, { gain: 0.6 }); }
            if (z.shell) {
                // On its way over the wall, for as long as the mark warns.
                const k = clamp(z.time / z.warn, 0, 1);
                this.put("orb", z.shell.x + (z.x - z.shell.x) * k, 1 + Math.sin(k * Math.PI) * 7, z.shell.z + (-0.7 - z.shell.z) * k, 0.36, 0.36, 0.36, IRON);
            } else if (z.ray) {
                const lit = z.time >= z.warn, k = lit ? 1 : 0.25 + 0.25 * Math.sin(t * 24);
                this.put("strip", z.x, 0.04, FAR / 2 + 3, z.r * 2, 1, -FAR + 4, lit ? MOON : "#ff4a4f", 0, 0, 0, k);
                if (lit) this.put("ray", z.x, 0, -0.7, z.r, 16, z.r, MOON, 0, 0, 0, 0.4 + Math.sin(t * 30) * 0.06);
            }
        }
        const b = rush.boss;
        if (b?.mirror > 0 && b.mirror <= SILVER) for (let i = 0; i < 6; i++) {
            // A ring of cold light: not now.
            const a = t * 4 + (i * Math.PI) / 3;
            this.put("orb", b.x + Math.cos(a) * 1.9, 1.7 + Math.sin(a) * 1.5, b.z + 1.2, 0.16, 0.16, 0.16, "#ffffff");
            this.put("orbHalo", b.x + Math.cos(a) * 1.9, 1.7 + Math.sin(a) * 1.5, b.z + 1.2, 0.45, 0.45, 1, "#7fb8ff", tilt);
        }
        if (b?.open > 0) for (let i = 0; i < 4; i++) {
            // Seeing stars: this is the moment to give it everything.
            const a = t * 5 + (i * Math.PI) / 2;
            v._put(c.coin, b.x + Math.cos(a) * 1.3, (v.tops[`boss_${b.kind}`] || 3) * 1.15 + 0.3, b.z + Math.sin(a) * 1.3, { s: 0.9, ry: t * 6 });
        }
    }

    /** The special weapon they hold, at work. */
    _weapon(dt) {
        const v = this.view, { rush, clock: t } = v, w = rush.weapon, x = rush.x, z = rush.front;
        this.lances = this.lances.filter((l) => (l.age += dt) < 0.22);
        for (const l of this.lances) {
            const k = 1 - l.age / 0.22, long = rush.reach + l.z;
            for (const [wide, color] of [[LANCE, PINK], [LANCE * 0.4, "#ffffff"]]) this.put("ray", l.x, 0.9, l.z, wide * k, long, wide * k, color, -Math.PI / 2);
        }
        if (!w || v.mood !== "run") return;
        if (w.what === "hose") {
            // Sparks that grow as they fly, each on its own way.
            for (let i = 0; i < 64; i++) {
                const k = (t * 1.9 + i * 0.618) % 1, side = Math.sin(i * 12.9) * 0.9, at = z - k * HOSE, big = 0.12 + k * 0.26;
                this.put("orbHalo", x + side * hoseWidth(rush, at), 0.85 + Math.sin(i * 7.7 + t * 6) * 0.35 * k, at, big, big, 1,
                    k < 0.12 ? "#ffc4de" : i % 3 ? PINK : "#c04bff", 0, 0, 0, 0.5 * (1 - k * k));
            }
        } else if (w.what === "quiet") {
            // An arc of moonlight ahead of them.
            const wide = rush.radius + 1.1;
            for (let i = 0; i < 17; i++) {
                const a = (i / 16 - 0.5) * 2.6, beat = 0.75 + Math.sin(t * 7 + i) * 0.2;
                this.put("orbHalo", x + Math.sin(a) * wide, 0.9, z - Math.cos(a) * (QUIET - 1.2), 0.42, 0.55, 1, i % 4 ? "#5f8bff" : "#fff0a8", 0, 0, 0, beat);
            }
        } else if (w.what === "chill") {
            for (let i = 0; i < 26; i++) {
                const k = (t * 0.5 + i * 0.618) % 1;
                this.put("orbHalo", Math.sin(i * 12.9 + t * 0.6) * 2.9, 0.4 + ((i * 0.37) % 1) * 1.6, z - k * 19, 0.2, 0.2, 1, i % 2 ? "#dff8ff" : "#7fd8ff", 0, 0, 0, 0.8 * Math.sin(k * Math.PI));
            }
            this.put("strip", 0, 0.045, z - 9.5, 6.2, 1, 19, "#6fd0ff", 0, 0, 0, 0.35);
        }
    }
}
