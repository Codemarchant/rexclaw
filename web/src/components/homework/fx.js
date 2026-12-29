// What flies over the homework games: bursts, shards, light, floating words.
// One canvas over the whole game, companion and meters included, so sparks can
// travel from the board to the meter they fill. Positions are CSS pixels of
// that canvas.

const pictures = import.meta.glob("./assets/*.webp", { eager: true, query: "?url", import: "default" });
export const picture = (name) => pictures[`./assets/${name}.webp`];

/** The named pictures, loaded: {name: Image}. */
export async function loadPictures(names) {
    const out = {};
    await Promise.all(names.map(async (name) => {
        const img = new Image();
        img.src = picture(name);
        await img.decode();
        out[name] = img;
    }));
    return out;
}

const REDUCED = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const MAX_PARTICLES = REDUCED ? 60 : 900;
const rand = (a, b) => a + Math.random() * (b - a);

// Soft round lights, drawn once per colour: a gradient per particle per frame
// would be far too slow.
const lights = new Map();
export function light(color) {
    if (!lights.has(color)) {
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const g = c.getContext("2d");
        const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        fill.addColorStop(0, "#fff");
        fill.addColorStop(0.18, color);
        fill.addColorStop(0.5, `${color}55`);
        fill.addColorStop(1, `${color}00`);
        g.fillStyle = fill;
        g.fillRect(0, 0, 64, 64);
        lights.set(color, c);
    }
    return lights.get(color);
}

/** Rays turning around a point, for charged tokens and big moments. */
export function rays(g, x, y, radius, color, turn, alpha = 0.5, count = 8) {
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.rotate(turn);
    const fill = g.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
    fill.addColorStop(0, color);
    fill.addColorStop(1, `${color}00`);
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const w = (Math.PI / count) * (i % 2 ? 0.35 : 0.6);
        g.moveTo(0, 0);
        g.arc(0, 0, radius * (i % 2 ? 0.8 : 1), a - w / 2, a + w / 2);
        g.closePath();
    }
    g.fill();
    g.restore();
}

export class Effects {
    constructor(canvas) {
        this.canvas = canvas;
        this.g = canvas.getContext("2d");
        this.parts = [];
        this.rings = [];
        this.beams = [];
        this.words = [];
        this.flights = [];
        this._shake = 0;
        this._flash = null;
        this.slow = 0;          // seconds of slow motion left
        this.drift = null;      // a picture drifting down in the background
        this._time = 0;
        this.resize();
    }

    resize() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        this.w = this.canvas.clientWidth;
        this.h = this.canvas.clientHeight;
        this.canvas.width = Math.round(this.w * dpr);
        this.canvas.height = Math.round(this.h * dpr);
        this.dpr = dpr;
    }

    /** The middle of an element (or a point in it, 0..1), in here. */
    at(el, fx = 0.5, fy = 0.5) {
        const box = el.getBoundingClientRect(), me = this.canvas.getBoundingClientRect();
        return { x: box.left - me.left + box.width * fx, y: box.top - me.top + box.height * fy };
    }

    _add(p) { if (this.parts.length < MAX_PARTICLES) this.parts.push(p); }

    /** Sparks out of a point; with `img`, shards of that picture as well. */
    burst(x, y, { color = "#ffd66b", n = 14, speed = 260, size = 16, img = null, shards = 6, up = 0 } = {}) {
        for (let i = 0; i < n; i++) {
            const a = rand(0, Math.PI * 2), v = speed * rand(0.25, 1);
            this._add({ kind: "light", color, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, g: 260, drag: 2.4,
                life: rand(0.35, 0.85), age: 0, size: size * rand(0.5, 1.3) });
        }
        for (let i = 0; img && i < shards; i++) {
            const a = rand(0, Math.PI * 2), v = speed * rand(0.4, 1.1), s = rand(0.16, 0.3);
            this._add({ kind: "shard", img, sx: rand(0.15, 0.85 - s), sy: rand(0.15, 0.85 - s), sw: s,
                x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 900, drag: 0.8, rot: rand(0, 6), spin: rand(-12, 12),
                life: rand(0.5, 0.95), age: 0, size: size * rand(0.7, 1.3) });
        }
    }

    ring(x, y, { color = "#ffffff", to = 120, width = 8, life = 0.5 } = {}) {
        this.rings.push({ x, y, color, to, width, life, age: 0 });
    }

    beam(x0, y0, x1, y1, { color = "#ffffff", width = 60, life = 0.45 } = {}) {
        this.beams.push({ x0, y0, x1, y1, color, width, life, age: 0 });
    }

    /** A mote (or a small picture) from one place to another. */
    fly(from, to, { color = "#ffd66b", img = null, size = 18, delay = 0, life = 0.75, onArrive = null } = {}) {
        const side = rand(-1, 1) * 120;
        this.flights.push({ from, to, color, img, size, life: life * rand(0.85, 1.15), age: -delay, side, onArrive });
    }

    word(text, x, y, { size = 34, color = "#ffffff", edge = "#3b0f2e", life = 1, rise = 60, tilt = 0 } = {}) {
        // Kept clear of the sides, going by a rough width for bold type.
        const half = Math.min(this.w / 2, text.length * size * 0.32);
        this.words.push({ text, x: Math.max(half, Math.min(this.w - half, x)), y, size, color, edge, life, rise, tilt, age: 0 });
    }

    shake(amount) { if (!REDUCED) this._shake = Math.max(this._shake, amount); }
    flash(color, strength = 0.5) { if (!REDUCED) this._flash = { color, strength, age: 0 }; }

    /** How far the shaken thing is off its place right now. */
    get jolt() {
        const s = this._shake;
        return s < 0.2 ? [0, 0] : [Math.sin(this._time * 71) * s, Math.cos(this._time * 83) * s];
    }

    /** How fast time runs for the game: slowed for a beat on big moments. */
    get pace() { return this.slow > 0 ? 0.3 : 1; }

    tick(dt) {
        this._time += dt;
        this.slow = Math.max(0, this.slow - dt);
        this._shake *= Math.exp(-dt * 7);
        if (this.drift && !REDUCED && Math.random() < dt * this.drift.rate) {
            const { img, color } = this.drift;
            this._add({ kind: img ? "petal" : "light", img, color, x: rand(0, this.w), y: -20, vx: rand(-20, 30), vy: rand(25, 60),
                g: 0, drag: 0, rot: rand(0, 6), spin: rand(-1.2, 1.2), life: this.h / 40, age: 0, size: rand(8, 20), soft: true });
        }
        const d = dt * this.pace;
        for (const p of this.parts) {
            p.age += d;
            const k = Math.exp(-p.drag * d);
            p.vx *= k;
            p.vy = p.vy * k + p.g * d;
            p.x += p.vx * d;
            p.y += p.vy * d;
            if (p.spin) p.rot += p.spin * d;
        }
        this.parts = this.parts.filter((p) => p.age < p.life && p.y < this.h + 40);
        for (const list of [this.rings, this.beams, this.words, this.flights]) for (const o of list) o.age += d;
        this.rings = this.rings.filter((o) => o.age < o.life);
        this.beams = this.beams.filter((o) => o.age < o.life);
        this.words = this.words.filter((o) => o.age < o.life);
        this.flights = this.flights.filter((f) => {
            if (f.age < f.life) return true;
            this.burst(f.to.x, f.to.y, { color: f.color, n: 5, speed: 110, size: 9 });
            f.onArrive?.();
            return false;
        });
        if (this._flash) { this._flash.age += dt; if (this._flash.age > 0.35) this._flash = null; }
        this._draw();
    }

    _draw() {
        const g = this.g;
        g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        g.clearRect(0, 0, this.w, this.h);
        g.globalCompositeOperation = "lighter";
        for (const b of this.beams) {
            const t = b.age / b.life, w = b.width * (1 - t) * (0.6 + 0.4 * Math.min(1, t * 12));
            const len = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
            g.save();
            g.translate(b.x0, b.y0);
            g.rotate(Math.atan2(b.y1 - b.y0, b.x1 - b.x0));
            g.globalAlpha = 1 - t * t;
            const across = g.createLinearGradient(0, -w / 2, 0, w / 2);
            across.addColorStop(0, `${b.color}00`);
            across.addColorStop(0.35, b.color);
            across.addColorStop(0.5, "#ffffff");
            across.addColorStop(0.65, b.color);
            across.addColorStop(1, `${b.color}00`);
            g.fillStyle = across;
            g.fillRect(0, -w / 2, len, w);
            g.restore();
        }
        for (const r of this.rings) {
            const t = r.age / r.life, out = 1 - (1 - t) ** 3;
            g.globalAlpha = 1 - t;
            g.strokeStyle = r.color;
            g.lineWidth = Math.max(0.5, r.width * (1 - t));
            g.beginPath();
            g.arc(r.x, r.y, r.to * out, 0, Math.PI * 2);
            g.stroke();
        }
        for (const p of this.parts) {
            const t = p.age / p.life;
            const fade = p.soft ? Math.min(1, t * 6, (1 - t) * 6) * 0.7 : 1 - t;
            if (p.kind === "light") {
                g.globalCompositeOperation = "lighter";
                g.globalAlpha = fade;
                const s = p.size * (p.soft ? 1 : 1.6 - t);
                g.drawImage(light(p.color), p.x - s, p.y - s, s * 2, s * 2);
                continue;
            }
            g.globalCompositeOperation = "source-over";
            g.globalAlpha = fade;
            g.save();
            g.translate(p.x, p.y);
            g.rotate(p.rot);
            if (p.kind === "petal") {
                g.scale(1, 0.55 + 0.45 * Math.sin(p.rot * 2));
                g.drawImage(p.img, -p.size / 2, -p.size / 2, p.size, p.size);
            } else {
                const w = p.img.width;
                g.beginPath();
                g.moveTo(-p.size * 0.5, -p.size * 0.3);
                g.lineTo(p.size * 0.55, -p.size * 0.1);
                g.lineTo(-p.size * 0.1, p.size * 0.5);
                g.closePath();
                g.clip();
                g.drawImage(p.img, p.sx * w, p.sy * w, p.sw * w, p.sw * w, -p.size / 2, -p.size / 2, p.size, p.size);
            }
            g.restore();
        }
        g.globalCompositeOperation = "lighter";
        for (const f of this.flights) {
            if (f.age < 0) continue;
            const t = (f.age / f.life) ** 1.6;
            const mx = (f.from.x + f.to.x) / 2 + f.side, my = Math.min(f.from.y, f.to.y) - 40 - Math.abs(f.side) * 0.4;
            const at = (k) => [
                (1 - k) ** 2 * f.from.x + 2 * k * (1 - k) * mx + k * k * f.to.x,
                (1 - k) ** 2 * f.from.y + 2 * k * (1 - k) * my + k * k * f.to.y];
            for (let i = 7; i >= 0; i--) {
                const [x, y] = at(Math.max(0, t - i * 0.022));
                const s = f.size * (1 - i * 0.1);
                g.globalAlpha = (1 - i / 8) * 0.7;
                g.drawImage(light(f.color), x - s, y - s, s * 2, s * 2);
            }
            if (f.img) {
                const [x, y] = at(t);
                g.globalCompositeOperation = "source-over";
                g.globalAlpha = 1;
                g.drawImage(f.img, x - f.size, y - f.size, f.size * 2, f.size * 2);
                g.globalCompositeOperation = "lighter";
            }
        }
        g.globalCompositeOperation = "source-over";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.lineJoin = "round";
        for (const w of this.words) {
            const t = w.age / w.life;
            const pop = t < 0.18 ? 0.4 + (t / 0.18) * 0.75 : t < 0.28 ? 1.15 - ((t - 0.18) / 0.1) * 0.15 : 1;
            g.save();
            g.globalAlpha = Math.min(1, (1 - t) * 3);
            g.translate(w.x, w.y - w.rise * (1 - (1 - t) ** 2));
            g.rotate(w.tilt);
            g.scale(pop, pop);
            g.font = `800 ${w.size}px "Trebuchet MS", "Hiragino Maru Gothic ProN", "Yu Gothic UI", system-ui, sans-serif`;
            g.lineWidth = w.size * 0.24;
            g.strokeStyle = w.edge;
            g.strokeText(w.text, 0, 0);
            const fill = g.createLinearGradient(0, -w.size / 2, 0, w.size / 2);
            fill.addColorStop(0.1, "#ffffff");
            fill.addColorStop(0.75, w.color);
            g.fillStyle = fill;
            g.fillText(w.text, 0, 0);
            g.restore();
        }
        if (this._flash) {
            g.globalCompositeOperation = "lighter";
            g.globalAlpha = this._flash.strength * (1 - this._flash.age / 0.35);
            // Fades out before the canvas ends, or its edges would show.
            const glow = g.createRadialGradient(0, 0, 0, 0, 0, 0.5);
            glow.addColorStop(0, this._flash.color);
            glow.addColorStop(1, `${this._flash.color}00`);
            g.fillStyle = glow;
            g.save();
            g.translate(this.w / 2, this.h / 2);
            g.scale(this.w, this.h);
            g.fillRect(-0.5, -0.5, 1, 1);
            g.restore();
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
    }
}

/** Fireworks over whatever was just won. */
export function party(fx, over, img) {
    const colors = ["#ff5fa2", "#ffd66b", "#4fdcff", "#c79bff", "#5fe07a"];
    fx.flash("#ffd66b", 0.5);
    fx.drift = { ...fx.drift, rate: 14 };
    for (let i = 0; i < 9; i++) {
        setTimeout(() => {
            const p = fx.at(over, 0.12 + Math.random() * 0.76, 0.12 + Math.random() * 0.6);
            const color = colors[i % colors.length];
            fx.burst(p.x, p.y, { color, n: 42, speed: 520, size: 15, img, shards: 6 });
            fx.ring(p.x, p.y, { color, to: 170, width: 9, life: 0.7 });
        }, i * 260);
    }
}
