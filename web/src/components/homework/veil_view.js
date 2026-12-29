// The unveiling game on screen. The picture (or video) is an ordinary element;
// this canvas lies over it with the velvet, which is cut away as veil.js says.
//
// Whatever can hurt right now glows red, with a ring where it touches
// (veil.danger); the rest is dimmed.
import { BODY, OPEN, SPIRIT, THORN, Veil, WISH } from "./veil";
import { light, party } from "./fx";
import { _t } from "../../lib/i18n";

const PEEL = 0.45;               // seconds a cell takes to come off
const SPREAD = 0.011;            // and how much later each cell further away starts
const GOLD = "#ffd98a";
const SIGHT = 21;                // cells the butterfly lights up in the dark mode
const GLINT = [2.6, 0.5];        // there: seconds between glimpses of a spirit, and how long one lasts
const CHARM_COLOR = { moon: "#c7a6ff", star: "#ffc83d", heart: "#ff4a6e", perfume: "#ff9ac6" };
const DANGER = "#ff2f4f";
// The spirits' faces, side by side in their picture, and how much of it is
// round the ball itself.
const CALM = 0, ANGRY = 1, ASLEEP = 2, DIZZY = 3, FACE = 224, ROUND = 1.24;
const GONE_SECONDS = 1.5;        // a caught spirit tumbling out of the picture
const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };

export class VeilView {
    constructor(canvas, { fx, audio, images, portrait, ratio, difficulty, target, lives, mode, on }) {
        Object.assign(this, { canvas, fx, audio, images, ratio, difficulty, target, mode, on });
        this.g = canvas.getContext("2d");
        this.cover = document.createElement("canvas");
        this.mask = document.createElement("canvas");
        this.under = document.createElement("canvas");   // the spirits, to keep them under the velvet
        this.startLives = lives;
        this.portrait = new Image();
        if (portrait) this.portrait.src = portrait;
        this.held = [];
        this.pointer = null;
        this.paused = true;      // until they press Play
        this.time = 0;
        this.fresh();
        this.resize();
    }

    fresh() {
        this.veil = new Veil({ ratio: this.ratio, difficulty: this.difficulty, target: this.target,
            lives: this.startLives, mode: this.mode });
        const { w, h } = this.veil;
        this.mask.width = w;
        this.mask.height = h;
        this.bits = this.mask.getContext("2d").createImageData(w, h);
        // When each cell starts to come off; the open edge is off already.
        this.peel = new Float32Array(w * h).fill(Infinity);
        this.veil.cells.forEach((v, k) => { if (v === OPEN) this.peel[k] = -10; });
        this.peeling = 1;
        this.gone = [];
        this.phase = "play";     // play | won | lost
        this.thread?.stop();
        this.thread = null;
        this._trim();
        this.on("state", this.state());
    }

    state() {
        const v = this.veil;
        return { percent: v.percent, lives: Math.max(0, v.lives), shield: v.shield, time: v.time === null ? null : Math.ceil(v.time) };
    }

    resize() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        this.canvas.width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
        this.canvas.height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
        this.cover.width = this.under.width = this.canvas.width;
        this.cover.height = this.under.height = this.canvas.height;
        this.peeling = Math.max(this.peeling, 0.05);   // drawn again at the new size
    }

    get unit() { return this.canvas.width / this.veil.w; }

    /** A cell on the effects canvas. */
    spot(x, y) { return this.fx.at(this.canvas, (x + 0.5) / this.veil.w, (y + 0.5) / this.veil.h); }

    // ---- Steering ------------------------------------------------------------

    key(name, down) {
        const way = KEYS[name.length === 1 ? name.toLowerCase() : name];
        if (!way) return false;
        this.held = this.held.filter((k) => k !== way);
        if (down) { this.held.push(way); this.pointer = null; }
        return true;
    }

    point(ev) {
        if (!ev) { this.pointer = null; return; }
        const box = this.canvas.getBoundingClientRect();
        this.pointer = {
            x: Math.min(this.veil.w - 1, Math.max(0, Math.floor(((ev.clientX - box.left) / box.width) * this.veil.w))),
            y: Math.min(this.veil.h - 1, Math.max(0, Math.floor(((ev.clientY - box.top) / box.height) * this.veil.h))),
        };
    }

    _steer() {
        if (this.held.length) return this.held[this.held.length - 1];
        if (!this.pointer) return null;
        // One axis at a time towards the pointer, sticking with the one it is
        // on unless the other is clearly the way to go: no staircases.
        const f = this.veil.fly, dx = this.pointer.x - f.x, dy = this.pointer.y - f.y;
        if (!dx && !dy) return null;
        const onX = f.dx !== 0;
        const goX = onX ? (dx !== 0 && Math.abs(dy) < Math.abs(dx) * 3 + 4) || !dy : !dy || Math.abs(dx) > Math.abs(dy) * 3 + 4;
        return goX ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
    }

    // ---- What happens --------------------------------------------------------

    _happened(e) {
        const { fx, audio, veil } = this;
        const unit = this.canvas.clientWidth / veil.w;
        if (e.type === "cut") {
            this.thread = audio.play("draw", { loop: true, gain: 0.35 });
            // They have noticed.
            for (const s of veil.asleep ? [] : veil.shadows) {
                const q = this.spot(s.x, s.y - SPIRIT - 1);
                fx.word("!", q.x, q.y, { size: 34, color: "#ffffff", edge: "#c2143a", life: 0.7, rise: 14 });
            }
            return;
        }
        if (e.type === "mended" || e.type === "sprout") {
            const q = this.spot(e.x, e.y);
            if (e.type === "mended") {
                for (const k of e.cells) this.peel[k] = Infinity;
                this.peeling = Math.max(this.peeling, 0.1);
                this._trim();
                fx.burst(q.x, q.y, { color: "#c79bff", n: 9, speed: 90, size: 11 });
                audio.play("slide", { gain: 0.35, rate: 0.7 });
            } else {
                fx.burst(q.x, q.y, { color: "#ff3dd0", n: 22, speed: 240, size: 13 });
                fx.ring(q.x, q.y, { color: "#ff3dd0", to: 90, width: 9 });
                audio.play("break", { gain: 0.5, rate: 0.8 });
            }
            this.on(e.type, this.state());
            return;
        }
        if (!veil.cut.length || e.type === "won") { this.thread?.stop(); this.thread = null; }
        const p = this.spot(e.x ?? 0, e.y ?? 0);
        if (e.type === "caught") {
            this._throw(e);
            fx.burst(p.x, p.y, { color: "#d9a0ff", n: 40, speed: 420, size: 16 });
            fx.ring(p.x, p.y, { color: "#ffffff", to: unit * 22, width: 14, life: 0.6 });
            fx.word(_t("Caught!"), p.x, p.y - 30, { size: 46, color: "#ffd66b", life: 1.5 });
            fx.shake(12);
            audio.play("fever", { gain: 0.8 });
            this.on("caught", this.state());
            return;
        }
        if (e.type === "wish") {
            fx.burst(p.x, p.y, { color: "#ff9ac6", n: 24, speed: 260, size: 14, img: this.images.heart, shards: 5 });
            if (e.to) {
                const to = this.spot(e.to.x, e.to.y);
                for (let i = 0; i < 6; i++) fx.fly(p, to, { color: "#ff7ab0", img: this.images.heart, size: 34 - i * 4, delay: i * 0.05, life: 0.65 });
            }
            fx.word(_t("Mwah!"), p.x, p.y - 20, { size: 40, color: "#ff9ac6", life: 1.3 });
            audio.play("wish", { gain: 0.8 });
            this.on("wish", this.state());
            return;
        }
        if (e.type === "opened") {
            for (const k of e.cells) {
                const x = k % veil.w, y = Math.floor(k / veil.w);
                this.peel[k] = this.time + Math.hypot(x - e.x, y - e.y) * SPREAD;
            }
            this.peeling = 2;
            this._trim();
            // Light along what came off, more of it the bigger the piece.
            for (let i = 0; i < Math.min(70, 8 + e.cells.length / 14); i++) {
                const k = e.cells[Math.floor(Math.random() * e.cells.length)];
                const q = this.spot(k % veil.w, Math.floor(k / veil.w));
                fx.burst(q.x, q.y, { color: i % 3 ? GOLD : "#ff9ac6", n: 2, speed: 90, size: 11 });
            }
            if (e.kiss) {
                fx.burst(p.x, p.y, { color: "#ff7ab0", n: 34, speed: 340, size: 16, img: this.images.heart, shards: 10 });
                fx.ring(p.x, p.y, { color: "#ff9ac6", to: unit * 13, width: 12, life: 0.6 });
                audio.play("heart", { gain: 0.8 });
            }
            audio.play("claim", { gain: 0.7, rate: 1.15 - Math.min(0.35, e.gain / 60) });
            if (e.gain >= 3) {
                fx.word(`+${e.gain}%`, p.x, p.y, { size: Math.min(82, 26 + e.gain * 1.7), color: "#ffd66b", rise: 50 });
                audio.note("chime", Math.min(9, Math.floor(e.gain / 3)), { gain: 0.6 });
            }
            if (e.gain >= 10) {
                fx.shake(5 + e.gain / 3);
                fx.flash("#ffb3d6", 0.25);
                audio.play("unveil", { gain: 0.5 });
            }
            this.on("opened", { gain: e.gain, kiss: e.kiss, ...this.state() });
        } else if (e.type === "charm") {
            const q = this.spot(e.x, e.y);
            fx.burst(q.x, q.y, { color: CHARM_COLOR[e.kind], n: 26, speed: 260, size: 15, img: this.images[e.kind], shards: 6 });
            fx.word({ moon: _t("It sleeps!"), star: _t("Faster!"), heart: _t("A life!"), perfume: _t("Shielded!") }[e.kind], q.x, q.y,
                { size: 30, color: CHARM_COLOR[e.kind], life: 1.4 });
            audio.play({ moon: "star", star: "upgrade", heart: "heart", perfume: "gift" }[e.kind], { gain: 0.8, delay: 0.12 });
            this.on("charm", { kind: e.kind, ...this.state() });
        } else if (e.type === "won") {
            this.phase = "won";
            for (let k = 0; k < this.peel.length; k++) {
                if (this.peel[k] !== Infinity) continue;
                this.peel[k] = this.time + 0.3 + Math.hypot((k % veil.w) - veil.fly.x, Math.floor(k / veil.w) - veil.fly.y) * SPREAD * 1.6;
            }
            this.peeling = 5;
            this.edge = null;
            for (const spirit of veil.shadows) {
                const s = this.spot(spirit.x, spirit.y);
                this._throw(spirit);
                fx.burst(s.x, s.y, { color: "#b04cff", n: 60, speed: 480, size: 18 });
                fx.ring(s.x, s.y, { color: "#d9a0ff", to: unit * 30, width: 20, life: 0.9 });
            }
            fx.shake(16);
            party(fx, this.canvas, this.images.heart);
            this.on("won", this.state());
        } else {
            const hurt = e.type !== "shielded";
            fx.burst(p.x, p.y, { color: hurt ? "#ff3d6e" : "#ff9ac6", n: 34, speed: 380, size: 15, img: hurt ? this.images.butterfly : null, shards: 5 });
            fx.ring(p.x, p.y, { color: hurt ? "#ff3d6e" : "#ffffff", to: 130, width: 12, life: 0.5 });
            const why = { cut: _t("It touched your cut!"), shadow: _t("It got you!"), thorn: _t("Thorns!"), fuse: _t("Too slow!"), time: "" }[e.by];
            if (hurt && why) fx.word(why, p.x, p.y - 34, { size: 32, color: "#ffffff", edge: "#c2143a", life: 1.6, rise: 30 });
            if (hurt) { fx.shake(15); fx.flash("#ff1f4f", 0.35); fx.slow = 0.35; }
            audio.play("hit", { gain: hurt ? 0.9 : 0.4, rate: hurt ? 1 : 1.5 });
            if (e.type === "lost") this.phase = "lost";
            this.pointer = null;
            this.on(e.type, { by: e.by, ...this.state() });
        }
    }

    tick(dt) {
        const d = dt * this.fx.pace;
        this.time += d;
        if (this.phase === "play" && !this.paused) {
            const second = this.state().time;
            // Small slices, so nothing jumps over a line in a slow frame.
            for (let left = Math.min(0.1, d); left > 0 && this.phase === "play"; left -= 0.017) {
                for (const e of this.veil.step(Math.min(0.017, left), this._steer())) this._happened(e);
            }
            const now = this.state();
            if (this.phase === "play" && now.time !== second) {
                if (now.time <= 10) this.audio.play("pick", { gain: 0.6, rate: 1.3 });
                this.on("state", now);
            }
        }
        this._draw(d);
    }

    // ---- Drawing -------------------------------------------------------------

    /** The gold trim: every border between velvet and open. */
    _trim() {
        const { w, h, cells } = this.veil;
        const path = new Path2D();
        const velvet = (x, y) => x >= 0 && y >= 0 && x < w && y < h && cells[y * w + x] !== OPEN;
        // Whole runs at a time, or every cell's joint shows.
        for (let y = 1; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (velvet(x, y) === velvet(x, y - 1)) continue;
                const from = x;
                while (x < w && velvet(x, y) !== velvet(x, y - 1)) x++;
                path.moveTo(from, y);
                path.lineTo(x, y);
            }
        }
        for (let x = 1; x < w; x++) {
            for (let y = 0; y < h; y++) {
                if (velvet(x, y) === velvet(x - 1, y)) continue;
                const from = y;
                while (y < h && velvet(x, y) !== velvet(x - 1, y)) y++;
                path.moveTo(x, from);
                path.lineTo(x, y);
            }
        }
        this.edge = path;
    }

    _drawCover() {
        const { w, h } = this.veil, data = this.bits.data;
        for (let k = 0; k < this.peel.length; k++) {
            data[k * 4 + 3] = Math.max(0, Math.min(1, (this.time - this.peel[k]) / PEEL)) * 255;
        }
        this.mask.getContext("2d").putImageData(this.bits, 0, 0);
        const g = this.cover.getContext("2d"), W = this.cover.width, H = this.cover.height;
        g.globalCompositeOperation = "source-over";
        g.clearRect(0, 0, W, H);
        const cloth = this.images.velvet, k = Math.max(W, H) / cloth.width;
        g.drawImage(cloth, 0, 0, cloth.width * k, cloth.width * k);
        const shade = g.createRadialGradient(W * 0.4, H * 0.3, 0, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.6);
        shade.addColorStop(0, "rgba(255, 170, 225, 0.16)");
        shade.addColorStop(1, "rgba(20, 0, 30, 0.5)");
        g.fillStyle = shade;
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = "destination-out";
        g.imageSmoothingEnabled = true;
        g.drawImage(this.mask, 0, 0, w, h, 0, 0, W, H);
    }

    _draw(d) {
        const g = this.g, { veil, images, unit: u } = this;
        if (this.peeling > 0) { this.peeling -= d; this._drawCover(); }
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, this.canvas.width, this.canvas.height);
        const [jx, jy] = this.fx.jolt;
        g.translate(jx, jy);
        g.drawImage(this.cover, 0, 0);
        if (this.phase !== "won") this._drawUnder(g, u);
        if (this.edge) {
            g.save();
            g.scale(u, u);
            g.lineCap = "round";
            g.strokeStyle = "rgba(30, 4, 30, 0.55)";
            g.lineWidth = 0.95;
            g.stroke(this.edge);
            g.strokeStyle = "#c98a2e";
            g.lineWidth = 0.5;
            g.stroke(this.edge);
            g.strokeStyle = "#ffeebb";
            g.lineWidth = 0.18;
            g.stroke(this.edge);
            g.restore();
        }
        const at = (x, y) => [(x + 0.5) * u, (y + 0.5) * u];
        if (this.phase !== "won") {
            for (const c of veil.charms) {
                const [x, y] = at(c.x, c.y), s = u * 5.2;
                g.globalCompositeOperation = "lighter";
                g.globalAlpha = 0.45 + 0.25 * Math.sin(this.time * 3 + c.x);
                g.drawImage(light(CHARM_COLOR[c.kind]), x - s, y - s, s * 2, s * 2);
                g.globalCompositeOperation = "source-over";
                g.globalAlpha = 0.8;
                g.drawImage(images[c.kind], x - s / 2, y - s / 2, s, s);
            }
            g.globalAlpha = 1;
            if (veil.wish) this._drawWish(g, u, ...at(veil.wish.x, veil.wish.y));
            const hurts = veil.danger === "thorns";
            for (const t of veil.thorns) {
                const x = t.x * u, y = t.y * u, s = u * THORN * 2.3;
                g.save();
                if (hurts) this._redden(g, x, y, u * THORN);
                g.globalAlpha = hurts ? 1 : 0.4;
                g.translate(x, y);
                g.rotate(this.time * 4);
                g.drawImage(images.thorn, -s / 2, -s / 2, s, s);
                g.restore();
            }
            if (this.mode === "dark") this._drawDark(g, u, at);
            this._drawCut(g, u, at);
        }
        if (this.phase !== "lost") this._drawFly(g, u, at);
        this.gone = this.gone.filter((s) => (s.age += d) < GONE_SECONDS);
        for (const s of this.gone) {
            g.globalAlpha = Math.min(1, (GONE_SECONDS - s.age) * 3);
            this._face(g, s.look, DIZZY, (s.x + s.vx * s.age) * u, (s.y - 34 * s.age + 60 * s.age ** 2) * u, u * SPIRIT, s.age * s.spin, 1 + s.age * 0.4);
        }
        g.globalAlpha = 1;
    }

    /** Out of the picture it goes, dizzy. */
    _throw({ x, y, look }) {
        const side = x < this.veil.w / 2 ? 1 : -1;
        this.gone.push({ x, y, look, age: 0, vx: side * (8 + Math.random() * 10), spin: side * 5 });
    }

    /** What can hurt right now, `r` across from its middle. */
    _redden(g, x, y, r) {
        const beat = 0.5 + 0.5 * Math.sin(this.time * 11);
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.7 + 0.3 * beat;
        g.drawImage(light(DANGER), x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        g.strokeStyle = DANGER;
        g.lineWidth = r * (0.14 + 0.08 * beat);
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.stroke();
        g.restore();
    }

    _face(g, look, face, x, y, r, turn = 0, scale = 1, squash = 1) {
        const s = r * 2 * ROUND * scale;
        g.save();
        g.translate(x, y);
        g.rotate(turn);
        g.scale(squash, 2 - squash);
        g.drawImage(look ? this.images.imp2 : this.images.imp, face * FACE, 0, FACE, FACE, -s / 2, -s / 2, s, s);
        g.restore();
    }

    /** The spirits, no further than the velvet they are under. */
    _drawUnder(g, u) {
        const c = this.under.getContext("2d");
        c.globalCompositeOperation = "source-over";
        c.clearRect(0, 0, this.under.width, this.under.height);
        for (const s of this.veil.shadows) this._drawSpirit(c, u, s);
        c.globalCompositeOperation = "destination-in";
        c.drawImage(this.cover, 0, 0);
        g.drawImage(this.under, 0, 0);
    }

    _drawWish(g, u, x, y) {
        const r = u * WISH * (1 + 0.05 * Math.sin(this.time * 4)), img = this.portrait;
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.6;
        g.drawImage(light("#ff7ab0"), x - r * 2, y - r * 2, r * 4, r * 4);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fillStyle = "#5a1840";
        g.fill();
        g.save();
        g.clip();
        if (img.complete && img.naturalWidth) {
            const k = (r * 2) / Math.min(img.naturalWidth, img.naturalHeight);
            g.drawImage(img, x - (img.naturalWidth * k) / 2, y - r, img.naturalWidth * k, img.naturalHeight * k);
        }
        g.restore();
        g.strokeStyle = "#ffd98a";
        g.lineWidth = u * 0.5;
        g.stroke();
        g.drawImage(this.images.heart, x + r * 0.35, y + r * 0.3, r, r);
        g.restore();
    }

    /** Night over the velvet and everything on it, but for the butterfly's
     *  own light; now and then a spirit gives itself away. What has been
     *  uncovered stays in full sight. */
    _drawDark(g, u, at) {
        const [x, y] = at(this.veil.fly.x, this.veil.fly.y);
        const night = g.createRadialGradient(x, y, u * SIGHT * 0.45, x, y, u * SIGHT);
        night.addColorStop(0, "rgba(8, 0, 18, 0)");
        night.addColorStop(1, "rgba(8, 0, 18, 0.95)");
        g.save();
        g.globalCompositeOperation = "source-atop";
        g.fillStyle = night;
        g.fillRect(-40, -40, this.canvas.width + 80, this.canvas.height + 80);
        g.restore();
        const [every, lasts] = GLINT, t = this.time % every;
        if (t < lasts) for (const s of this.veil.shadows) this._drawSpirit(g, u, s, Math.sin((t / lasts) * Math.PI) * 0.7);
    }

    _drawCut(g, u, at) {
        const { cut: whole, fly, fuse } = this.veil;
        const cut = whole.slice(Math.min(whole.length - 1, Math.floor(fuse)));
        if (!cut.length) return;
        g.save();
        g.lineJoin = "round";
        g.lineCap = "round";
        g.beginPath();
        cut.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](...at(x, y)));
        g.lineTo(...at(fly.x, fly.y));
        g.globalCompositeOperation = "lighter";
        for (const [width, color, alpha] of [[2.6, "#ff3d8b", 0.35], [1.3, "#ff9ac6", 0.7], [0.5, "#ffffff", 1]]) {
            g.lineWidth = u * width * (1 + 0.12 * Math.sin(this.time * 22));
            g.strokeStyle = color;
            g.globalAlpha = alpha;
            g.stroke();
        }
        if (fuse > 0) {
            const [x, y] = at(...cut[0]), s = u * (4 + Math.sin(this.time * 40));
            g.globalAlpha = 1;
            g.drawImage(light("#ff8a3d"), x - s, y - s, s * 2, s * 2);
            const p = this.spot(...cut[0]);
            this.fx.burst(p.x, p.y, { color: "#ff8a3d", n: 1, speed: 120, size: 9 });
        }
        g.restore();
    }

    _drawSpirit(g, u, s, alpha = 1) {
        const { asleep, cut, danger } = this.veil, x = s.x * u, y = s.y * u;
        const face = asleep ? ASLEEP : cut.length ? ANGRY : CALM;
        if (danger === "spirits" && alpha === 1) this._redden(g, x, y, u * SPIRIT);
        g.globalAlpha = (face === ANGRY ? 1 : 0.75) * alpha;
        // Rolls along, and breathes in its sleep.
        this._face(g, s.look, face, x, y, u * SPIRIT, asleep ? 0 : 0.18 * Math.sin(this.time * 5 + s.look * 2), 1,
            1 + (asleep ? 0.03 : 0.05) * Math.sin(this.time * (asleep ? 2 : 10)));
        g.globalAlpha = 1;
        if (asleep) {
            g.fillStyle = "#e7d2ff";
            g.font = `700 ${u * 2.6}px system-ui, sans-serif`;
            for (let i = 0; i < 3; i++) {
                const t = (this.time * 0.6 + i / 3) % 1;
                g.globalAlpha = 1 - t;
                g.fillText("z", x + u * (3 + t * 4), y - u * (3 + t * 6));
            }
            g.globalAlpha = 1;
        }
    }

    _drawFly(g, u, at) {
        const { fly, safe, shield, cut, haste } = this.veil;
        const [x, y] = at(fly.x, fly.y), size = u * 6.4;
        // Glides between cells instead of hopping.
        const s = this._fly ||= { x, y, turn: 0 };
        s.x += (x - s.x) * 0.45;
        s.y += (y - s.y) * 0.45;
        const want = Math.atan2(fly.dx, -fly.dy);
        s.turn += Math.atan2(Math.sin(want - s.turn), Math.cos(want - s.turn)) * 0.2;
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.75;
        g.drawImage(light(cut.length ? "#ff5fa2" : "#ffd66b"), s.x - size, s.y - size, size * 2, size * 2);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = safe > 0.3 ? 0.45 + 0.4 * Math.sin(this.time * 24) : 1;
        g.translate(s.x, s.y);
        if (shield) {
            g.strokeStyle = "#ffc4de";
            g.lineWidth = u * 0.4;
            g.beginPath();
            g.arc(0, 0, size * (0.62 + 0.04 * Math.sin(this.time * 6)), 0, Math.PI * 2);
            g.stroke();
        }
        g.rotate(s.turn);
        g.scale(0.55 + 0.45 * Math.abs(Math.sin(this.time * 13)), 1);
        g.drawImage(this.images.butterfly, -size / 2, -size / 2, size, size);
        g.restore();
        // Only its body can be touched.
        g.save();
        g.beginPath();
        g.arc(s.x, s.y, u * BODY, 0, Math.PI * 2);
        g.fillStyle = "#ffffff";
        g.shadowColor = "#ff2f7d";
        g.shadowBlur = u * 1.2;
        g.fill();
        g.restore();
        if (this.phase === "play" && Math.random() < (haste ? 0.9 : 0.35)) {
            const p = this.spot(fly.x, fly.y);
            this.fx.burst(p.x, p.y, { color: haste ? "#fff27a" : cut.length ? "#ff9ac6" : GOLD, n: haste ? 2 : 1, speed: 40, size: haste ? 12 : 8 });
        }
    }

    close() { this.thread?.stop(); }
}
