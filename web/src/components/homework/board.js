// The puzzle board on screen: tokens as moving sprites on a canvas, the drag,
// and one move played out step by step over match3.js's rules. Everything that
// flies off the board goes through fx.js.
import {
    COLS, MAX_SPARK, ROWS, endGift, endMove, findMatches, newBoard, newRun, resolve, slide, useGift, validMoves,
} from "./match3";
import { light, rays } from "./fx";
import { _t } from "../../lib/i18n";

// The board draws in its own units, scaled to the canvas.
const CELL = 100;
const EDGE = 34;
const WIDTH = COLS * CELL + EDGE * 2;
const HEIGHT = ROWS * CELL + EDGE * 2;
export const BOARD_RATIO = WIDTH / HEIGHT;

export const COLOR = {
    heart: "#ff4a6e", star: "#ffc83d", moon: "#c79bff", gem: "#4fdcff", clover: "#5fe07a", broken: "#b04cff",
};
const HINT_AFTER = 9;            // seconds without a touch
const GRAVITY = 3600;
const PRAISE = ["", "", "Sweet!", "Lovely!", "Dazzling!", "Breathtaking!", "Heartstopping!"];

const wait = (seconds) => new Promise((r) => { setTimeout(r, seconds * 1000); });

export class Board {
    /** `on(event, data)` hears what happens; `anchors()` says where on the
     *  effects canvas the meters are. */
    constructor(canvas, { fx, audio, images, target, moves, on, anchors }) {
        Object.assign(this, { canvas, fx, audio, images, target, on, anchors });
        this.g = canvas.getContext("2d");
        this.startMoves = moves;
        this.sprites = new Map();
        this.time = 0;
        this.idle = 0;
        this.cursor = null;      // the keyboard's cell, once a key is used
        this.closed = false;
        this.resize();
        this.fresh();
    }

    fresh() {
        this.board = newBoard();
        this.run = newRun(this.startMoves);
        this.phase = "play";     // play | busy | won | lost
        this.drag = null;
        this.hint = null;
        this.nearly = false;
        this.sprites.clear();
        this._sync(true);
        this.on("run", this.run);
    }

    resize() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        this.scale = this.canvas.clientWidth / WIDTH;
        this.canvas.width = Math.round(this.canvas.clientWidth * dpr);
        this.canvas.height = Math.round(this.canvas.clientHeight * dpr);
        this._plate = this._drawPlate(this.canvas.width / WIDTH);
    }

    /** A cell's middle on the effects canvas. */
    spot(r, c) {
        return this.fx.at(this.canvas, (EDGE + (c + 0.5) * CELL) / WIDTH, (EDGE + (r + 0.5) * CELL) / HEIGHT);
    }

    /** Sprites go where the board says. New ones come in from above. */
    _sync(all = false) {
        const seen = new Set();
        for (let c = 0; c < COLS; c++) {
            let coming = 0;
            for (let r = ROWS - 1; r >= 0; r--) {
                const t = this.board[r][c];
                seen.add(t.id);
                const x = (c + 0.5) * CELL, y = (r + 0.5) * CELL;
                let s = this.sprites.get(t.id);
                if (!s) {
                    const inPlace = t.power && !all;   // a power token appears where the match was
                    coming += 1;
                    s = { x, y: inPlace ? y : -CELL * (coming - 0.4) - (all ? (ROWS - r) * 26 + c * 18 : 0), vy: 0, squash: 0,
                        size: inPlace ? 0.1 : 1, lift: 0, wobble: Math.random() * 6 };
                    this.sprites.set(t.id, s);
                }
                Object.assign(s, { kind: t.kind, power: t.power, tx: x, ty: y });
            }
        }
        for (const id of this.sprites.keys()) if (!seen.has(id)) this.sprites.delete(id);
    }

    // ---- Input ---------------------------------------------------------------

    _cell(ev) {
        const box = this.canvas.getBoundingClientRect();
        const x = ((ev.clientX - box.left) / box.width) * WIDTH - EDGE;
        const y = ((ev.clientY - box.top) / box.height) * HEIGHT - EDGE;
        const clamp = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v / CELL)));
        return { r: clamp(y, ROWS), c: clamp(x, COLS), x, y };
    }

    down(ev) {
        this.touched();
        if (this.phase !== "play") return;
        const { r, c, x, y } = this._cell(ev);
        this.cursor = null;
        this._lift(r, c);
        Object.assign(this.drag, { x0: x, y0: y, x, y });
    }

    _lift(r, c) {
        this.drag = { from: [r, c], to: [r, c], id: this.board[r][c].id };
        this.audio.play("pick", { gain: 0.8 });
    }

    move(ev) {
        if (!this.drag || this.drag.keys) return;
        const { r, c, x, y } = this._cell(ev);
        Object.assign(this.drag, { x, y });
        const [r0, c0] = this.drag.from;
        // Whichever way the pointer has gone furthest, with a little stickiness
        // so it doesn't flip between the two around the diagonal.
        const dx = Math.abs(x - this.drag.x0), dy = Math.abs(y - this.drag.y0);
        const row = this.drag.row === undefined ? dx >= dy : this.drag.row ? dx * 1.35 >= dy : dx > dy * 1.35;
        if (Math.max(dx, dy) > CELL * 0.2) this.drag.row = row;
        this._slideTo(row ? [r0, c] : [r, c0]);
    }

    _slideTo(to) {
        const d = this.drag;
        if (to[0] === d.to[0] && to[1] === d.to[1]) return;
        d.to = to;
        const moved = to[0] !== d.from[0] || to[1] !== d.from[1];
        const shown = moved ? slide(this.board, d.from, to) : this.board;
        const found = moved ? findMatches(shown) : [];
        d.shown = shown;
        const lit = new Set(found.flatMap((m) => m.cells.map(([r, c]) => shown[r][c].id)));
        if (lit.size && !(d.lit?.size)) this.audio.play("heart", { gain: 0.18, rate: 1.9 });
        else this.audio.play("slide", { gain: 0.35, rate: 0.95 + Math.random() * 0.1 });
        d.lit = lit;
        shown.forEach((row, r) => row.forEach((t, c) => {
            const s = this.sprites.get(t.id);
            s.tx = (c + 0.5) * CELL;
            s.ty = (r + 0.5) * CELL;
        }));
    }

    up() {
        const d = this.drag;
        if (!d) return;
        this.drag = null;
        if (d.lit?.size) this._play(d.shown, d.id);
        else this._sync();
    }

    cancel() {
        if (this.drag) { this.drag = null; this._sync(); }
    }

    /** Arrows walk the board; Enter or space picks a token up, arrows slide it
     *  and Enter lets go. True when the key was the board's. */
    key(key) {
        const way = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key];
        const act = key === "Enter" || key === " ";
        if (!way && !act && !(key === "Escape" && this.drag)) return false;
        this.touched();
        if (this.phase !== "play") return true;
        if (!this.cursor) { this.cursor = [3, 3]; return true; }
        if (key === "Escape") { this.cancel(); return true; }
        const step = ([r, c]) => [Math.min(ROWS - 1, Math.max(0, r + way[0])), Math.min(COLS - 1, Math.max(0, c + way[1]))];
        if (act) {
            if (this.drag) { this.cursor = this.drag.to; this.up(); } else { this._lift(...this.cursor); this.drag.keys = true; }
        } else if (this.drag) {
            // Off the line it started on: back to the start first.
            const next = step(this.drag.to), [r0, c0] = this.drag.from;
            this._slideTo(next[0] === r0 || next[1] === c0 ? next : step([r0, c0]));
        } else this.cursor = step(this.cursor);
        return true;
    }

    touched() {
        this.idle = 0;
        this.hint = null;
    }

    // ---- A move --------------------------------------------------------------

    async _play(board, movedId, { free = false } = {}) {
        this.phase = "busy";
        this.board = board;
        const before = this.run;
        this.run = free ? { ...before, triple: false } : { ...before, moves: before.moves - 1 };
        this._sync();
        this.on("run", this.run);
        await wait(0.1);
        let chain = 0;
        for (let out = resolve(this.board, this.run, 0, movedId); out; out = resolve(this.board, this.run, chain)) {
            if (this.closed) return;
            this._show(out.step);
            this.run = out.run;
            this.on("run", this.run);
            this.on("step", { ...out.step, run: this.run });
            const big = out.step.blasts.length > 0;
            await wait(big ? 0.42 : 0.24);
            if (this.closed) return;
            this.board = out.board;
            this._sync();
            for (const m of out.step.made) this._charged(m);
            for (const m of out.step.mended) this._mended(m);
            await wait(big ? 0.55 : 0.42);
            chain += 1;
        }
        if (this.closed) return;
        this.run = free ? endGift(this.run, before) : endMove(this.run);
        this.on("run", this.run);
        this.on("moved", { chain, run: this.run });
        this._settle();
    }

    _settle() {
        const { score, moves } = this.run;
        if (score >= this.target || moves <= 0) {
            this.phase = score >= this.target ? "won" : "lost";
            this.on(this.phase, this.run);
            return;
        }
        if (!this.nearly && score >= this.target * 0.85) {
            this.nearly = true;
            this.on("nearly", this.run);
        }
        if (!validMoves(this.board).length) {
            // Nothing left to line up: new tokens, no charge.
            this.board = newBoard();
            this.sprites.clear();
            this._sync(true);
        }
        this.phase = "play";
        this.idle = 0;
    }

    /** Everything one step sets off on screen and in the speakers. */
    _show(step) {
        const { fx, audio, images } = this;
        const { chain, gain, cleared, blasts, granted } = step;
        const at = this.anchors();
        const unit = CELL * this.scale;
        let x = 0, y = 0;
        const matched = cleared.filter((t) => t.by === "match");
        for (const t of matched) { const p = this.spot(t.r, t.c); x += p.x / matched.length; y += p.y / matched.length; }

        const purse = { heart: at.spark, star: at.moves, moon: at.moonlight };
        for (const t of cleared) {
            const p = this.spot(t.r, t.c);
            const big = t.by !== "match";
            fx.burst(p.x, p.y, { color: COLOR[t.kind], n: big ? 9 : 12, speed: (big ? 340 : 240) * (1 + chain * 0.12), size: unit * 0.16,
                img: images[t.kind], shards: big ? 4 : 5 });
            fx.ring(p.x, p.y, { color: COLOR[t.kind], to: unit * 0.75, width: unit * 0.07, life: 0.4 });
            const goal = t.kind === "broken" ? null : purse[t.kind] || at.score;
            if (goal && t.by === "match") fx.fly(p, goal, { color: COLOR[t.kind], size: unit * 0.17, delay: 0.05 + Math.random() * 0.12 });
            const s = this.sprites.get(t.id);
            if (s) s.dying = 0.22;
        }
        for (const b of blasts) {
            const p = this.spot(b.r, b.c);
            const box = { a: this.spot(0, 0), b: this.spot(ROWS - 1, COLS - 1) };
            if (b.power === "beam") {
                fx.beam(box.a.x - unit / 2, p.y, box.b.x + unit / 2, p.y, { color: COLOR[b.kind], width: unit * 1.1 });
                fx.beam(p.x, box.a.y - unit / 2, p.x, box.b.y + unit / 2, { color: COLOR[b.kind], width: unit * 1.1 });
                fx.shake(9);
                audio.play("beam", { gain: 0.8 });
            } else {
                for (const t of cleared) {
                    if (t.by !== "nova" || t.kind !== b.kind) continue;
                    const q = this.spot(t.r, t.c);
                    fx.beam(p.x, p.y, q.x, q.y, { color: COLOR[b.kind], width: unit * 0.4, life: 0.5 });
                }
                fx.ring(p.x, p.y, { color: "#ffffff", to: unit * 5, width: unit * 0.35, life: 0.8 });
                fx.ring(p.x, p.y, { color: COLOR[b.kind], to: unit * 3.6, width: unit * 0.6, life: 0.7 });
                fx.burst(p.x, p.y, { color: "#ffffff", n: 40, speed: 620, size: unit * 0.2 });
                fx.flash(COLOR[b.kind], 0.4);
                fx.shake(20);
                fx.slow = 0.22;
                audio.play("nova");
            }
        }
        if (chain >= 2) fx.shake(3 + chain * 2.2);

        // The chain climbs a scale, one step per link.
        const kinds = new Set(matched.map((t) => t.kind));
        if (kinds.size > (kinds.has("broken") ? 1 : 0)) audio.note("chime", chain, { gain: 0.75 });
        if (kinds.has("heart")) audio.play("heart", { gain: 0.5, delay: 0.03 });
        if (kinds.has("star")) audio.play("star", { gain: 0.45, delay: 0.05 });
        if (kinds.has("broken")) { audio.play("break", { gain: 0.9 }); fx.shake(7); }

        if (gain.points) {
            const size = Math.min(76, 26 + Math.sqrt(Math.abs(gain.points)) * 1.1) * Math.min(1, unit / 56);
            fx.word(`${gain.points > 0 ? "+" : ""}${gain.points}`, x, y, {
                size, color: gain.points < 0 ? "#c77dff" : this.run.fever ? "#ff5fa2" : COLOR[matched[0].kind] });
        }
        if (gain.moves) fx.word(_t("moves +%s", gain.moves), x, y + unit * 0.55, { size: unit * 0.36, color: COLOR.star, rise: 40 });
        if (chain >= 1) {
            const middle = this.fx.at(this.canvas, 0.5, 0.3);
            const praise = PRAISE[Math.min(chain + 1, PRAISE.length - 1)];
            fx.word(praise ? `${_t(praise)} ×${chain + 1}` : `×${chain + 1}`, middle.x, middle.y, {
                size: Math.min(unit * 1.15, unit * (0.5 + chain * 0.13)), color: "#ff8ac0", life: 1.1, rise: 34,
                tilt: (Math.random() - 0.5) * 0.14 });
        }
        if (granted) {
            const from = this.fx.at(this.canvas, 0.5, 0.5);
            for (let i = 0; i < 14; i++) fx.fly(from, at.companion, { color: "#ff9ac6", size: unit * 0.2, delay: i * 0.035 });
            fx.fly(from, at.companion, { color: COLOR[granted.kind], img: images[granted.kind], size: unit * 0.34, life: 0.95 });
            fx.word(`+${granted.points}`, at.companion.x, at.companion.y, { size: unit * 0.6, color: "#ffd66b" });
            audio.play("wish", { delay: 0.35, gain: 0.8 });
        }
        if (step.feverStarted) {
            const middle = this.fx.at(this.canvas, 0.5, 0.45);
            fx.flash("#ff3d8b", 0.55);
            fx.word(_t("Fever!"), middle.x, middle.y, { size: unit * 1.5, color: "#ff5fa2", life: 1.6, rise: 20 });
            fx.burst(middle.x, middle.y, { color: "#ff5fa2", n: 60, speed: 700, size: unit * 0.22, img: images.heart, shards: 16 });
            audio.play("fever", { gain: 0.7 });
        }
    }

    _charged({ r, c, kind, power }) {
        const p = this.spot(r, c), unit = CELL * this.scale;
        this.fx.ring(p.x, p.y, { color: COLOR[kind], to: unit * 1.5, width: unit * 0.16, life: 0.55 });
        this.fx.burst(p.x, p.y, { color: "#ffffff", n: power === "nova" ? 26 : 14, speed: 200, size: unit * 0.13 });
        this.audio.play("claim", { gain: 0.6, rate: power === "nova" ? 1.25 : 1 });
    }

    _mended({ r, c }) {
        const p = this.spot(r, c), unit = CELL * this.scale;
        this.fx.burst(p.x, p.y, { color: COLOR.clover, n: 16, speed: 150, size: unit * 0.15 });
        this.fx.burst(p.x, p.y, { color: COLOR.heart, n: 10, speed: 120, size: unit * 0.13 });
    }

    /** One of the gifts. False when it can't be used now. */
    async gift(name) {
        if (this.phase !== "play") return false;
        const out = useGift(this.board, this.run, name);
        if (!out) return false;
        this.cancel();
        this.touched();
        const { fx, images } = this, unit = CELL * this.scale;
        const middle = fx.at(this.canvas, 0.5, 0.5);
        const before = this.board;
        this.audio.play("gift");
        fx.fly(this.anchors().gifts, middle, { img: images[name], size: unit * 0.7, life: 0.5, color: "#ffd66b" });
        this.phase = "busy";
        this.run = out.run;
        this.on("run", this.run);
        this.on("gift", { name });
        await wait(0.5);
        if (this.closed) return true;
        fx.burst(middle.x, middle.y, { color: "#ffb3d6", n: 36, speed: 460, size: unit * 0.2, img: images[name], shards: 8 });
        fx.ring(middle.x, middle.y, { color: "#ffd9ec", to: unit * 5, width: unit * 0.3, life: 0.8 });
        if (name === "perfume") { this.phase = "play"; return true; }
        this.board = out.board;
        this._sync();
        if (name === "rose") {
            before.forEach((row, r) => row.forEach((t, c) => { if (t.kind === "broken") this._mended({ r, c }); }));
        }
        await wait(0.35);
        if (this.closed) return true;
        if (findMatches(this.board).length) await this._play(this.board, null, { free: true });
        else this._settle();
        return true;
    }

    // ---- Drawing -------------------------------------------------------------

    _drawPlate(k) {
        const plate = document.createElement("canvas");
        plate.width = this.canvas.width || 1;
        plate.height = this.canvas.height || 1;
        const g = plate.getContext("2d");
        g.scale(k, k);
        const box = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
        // Dark glass in a gold rim.
        box(6, 6, WIDTH - 12, HEIGHT - 12, 40);
        const glass = g.createLinearGradient(0, 0, WIDTH * 0.4, HEIGHT);
        glass.addColorStop(0, "rgba(74, 24, 78, 0.86)");
        glass.addColorStop(0.5, "rgba(35, 12, 50, 0.9)");
        glass.addColorStop(1, "rgba(62, 18, 66, 0.88)");
        g.fillStyle = glass;
        g.fill();
        const gold = g.createLinearGradient(0, 0, WIDTH, HEIGHT);
        for (const [at, c] of [[0, "#fff0b8"], [0.18, "#d79a3c"], [0.42, "#ffe9a3"], [0.62, "#a86a20"], [0.82, "#ffdf8a"], [1, "#c98a2e"]]) {
            gold.addColorStop(at, c);
        }
        g.lineWidth = 11;
        g.strokeStyle = "rgba(20, 5, 20, 0.65)";
        g.stroke();
        g.lineWidth = 7;
        g.strokeStyle = gold;
        g.stroke();
        box(EDGE - 9, EDGE - 9, WIDTH - EDGE * 2 + 18, HEIGHT - EDGE * 2 + 18, 24);
        g.lineWidth = 2;
        g.stroke();
        // The wells the tokens sit in.
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                const x = EDGE + c * CELL, y = EDGE + r * CELL;
                box(x + 4, y + 4, CELL - 8, CELL - 8, 20);
                const well = g.createLinearGradient(0, y, 0, y + CELL);
                const lit = (r + c) % 2 ? 0.05 : 0.1;
                well.addColorStop(0, "rgba(10, 2, 20, 0.45)");
                well.addColorStop(1, `rgba(255, 205, 240, ${lit})`);
                g.fillStyle = well;
                g.fill();
                g.lineWidth = 1.5;
                g.strokeStyle = "rgba(255, 220, 245, 0.09)";
                g.stroke();
            }
        }
        return plate;
    }

    tick(dt) {
        const d = Math.min(0.04, dt) * this.fx.pace;
        this.time += d;
        if (this.phase === "play" && !this.drag) this.idle += d;
        if (this.idle > HINT_AFTER && !this.hint) {
            const moves = validMoves(this.board);
            const [from] = moves[Math.floor(Math.random() * moves.length)] || [];
            if (from) this.hint = { id: this.board[from[0]][from[1]].id, from: this.time };
        }
        for (const s of this.sprites.values()) {
            if (s.dying) continue;
            s.x += (s.tx - s.x) * (1 - Math.exp(-d * 24));
            if (s.y < s.ty - 1 && !this.drag) {
                // Falls, and lands with a little squash.
                s.vy += GRAVITY * d;
                s.y += s.vy * d;
                if (s.y >= s.ty) { s.squash = Math.min(1, s.vy / 1500); s.y = s.ty; s.vy = 0; }
            } else {
                s.vy = 0;
                s.y += (s.ty - s.y) * (1 - Math.exp(-d * 24));
            }
            s.squash *= Math.exp(-d * 9);
            s.size += (1 - s.size) * (1 - Math.exp(-d * 11));
        }
        this._draw(d);
    }

    _draw(d) {
        const g = this.g, k = this.canvas.width / WIDTH;
        const [jx, jy] = this.fx.jolt;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, this.canvas.width, this.canvas.height);
        g.drawImage(this._plate, jx * k, jy * k);
        const heat = this.run.fever ? 0.5 + 0.2 * Math.sin(this.time * 9) : (this.run.spark / MAX_SPARK) * 0.22;
        if (heat > 0.02) {
            // The rim warms up with the spark.
            g.setTransform(k, 0, 0, k, jx * k, jy * k);
            g.globalCompositeOperation = "lighter";
            g.globalAlpha = heat;
            g.strokeStyle = "#ff2f7d";
            g.lineWidth = this.run.fever ? 22 : 14;
            g.beginPath();
            g.roundRect(10, 10, WIDTH - 20, HEIGHT - 20, 38);
            g.stroke();
            g.globalAlpha = 1;
            g.globalCompositeOperation = "source-over";
        }
        g.setTransform(k, 0, 0, k, (EDGE + jx) * k, (EDGE + jy) * k);
        g.save();
        g.beginPath();
        g.rect(-8, -8, COLS * CELL + 16, ROWS * CELL + 16);
        g.clip();
        const held = this.drag?.id;
        if (this.drag && !this.drag.lit?.size) this._rails(g);
        for (const [id, s] of this.sprites) if (id !== held) this._token(g, id, s, d);
        if (held && this.sprites.has(held)) this._token(g, held, this.sprites.get(held), d, true);
        g.restore();
        if (this.cursor && this.phase === "play") {
            const [r, c] = this.drag ? this.drag.to : this.cursor;
            g.strokeStyle = this.drag ? "#ffd66b" : "#ffffff";
            g.lineWidth = 5;
            g.beginPath();
            g.roundRect(c * CELL + 5, r * CELL + 5, CELL - 10, CELL - 10, 20);
            g.stroke();
        }
    }

    /** Where the held token can go. */
    _rails(g) {
        const [r, c] = this.drag.from;
        g.fillStyle = "rgba(255, 220, 245, 0.09)";
        g.beginPath();
        g.roundRect(4, r * CELL + 4, COLS * CELL - 8, CELL - 8, 20);
        g.roundRect(c * CELL + 4, 4, CELL - 8, ROWS * CELL - 8, 20);
        g.fill();
    }

    _token(g, id, s, d, held = false) {
        let { x, y } = s, size = CELL * 0.86 * s.size, alpha = 1;
        if (s.dying) {
            s.dying = Math.max(0.0001, s.dying - d);
            const t = 1 - s.dying / 0.22;
            size *= 1 + t * 0.45;
            alpha = Math.max(0, 1 - t * 1.3);
            if (alpha <= 0) return;
        }
        if (held) { size *= 1.16; y -= 6; }
        const lit = this.drag?.lit?.has(id);
        if (lit) size *= 1.05 + 0.05 * Math.sin(this.time * 14);
        g.globalAlpha = alpha;
        if (lit || held) {
            g.globalCompositeOperation = "lighter";
            g.drawImage(light(COLOR[s.kind]), x - CELL * 0.72, y - CELL * 0.72, CELL * 1.44, CELL * 1.44);
            g.globalCompositeOperation = "source-over";
        }
        if (s.power) {
            const pulse = 0.55 + 0.25 * Math.sin(this.time * 5 + s.wobble);
            rays(g, x, y, CELL * (s.power === "nova" ? 0.8 : 0.66), s.power === "nova" ? "#ffffff" : COLOR[s.kind],
                this.time * (s.power === "nova" ? 1.6 : 0.9), pulse, s.power === "nova" ? 14 : 8);
        }
        g.save();
        g.translate(x, y);
        // A soft shadow sits the token in its well.
        g.fillStyle = "rgba(8, 0, 16, 0.32)";
        g.beginPath();
        g.ellipse(0, size * 0.43, size * 0.34, size * 0.1, 0, 0, Math.PI * 2);
        g.fill();
        g.scale(1 + s.squash * 0.16, 1 - s.squash * 0.2);
        if (s.squash > 0.02) g.translate(0, s.squash * size * 0.1);
        if (this.hint?.id === id) g.rotate(Math.sin((this.time - this.hint.from) * 11) * 0.13 * Math.max(0, Math.sin((this.time - this.hint.from) * 1.6)));
        g.drawImage(this.images[s.kind], -size / 2, -size / 2, size, size);
        if (s.power) {
            // A white core and sparks in orbit say it is loaded.
            g.globalCompositeOperation = "lighter";
            g.globalAlpha = 0.28 + 0.2 * Math.sin(this.time * 6 + s.wobble);
            g.drawImage(this.images[s.kind], -size / 2, -size / 2, size, size);
            g.globalAlpha = 0.95;
            const n = s.power === "nova" ? 5 : 3;
            for (let i = 0; i < n; i++) {
                const a = this.time * 3.2 + (i / n) * Math.PI * 2;
                const px = Math.cos(a) * CELL * 0.42, py = Math.sin(a) * CELL * (s.power === "nova" ? 0.42 : 0.16);
                g.drawImage(light(s.power === "nova" ? "#ffffff" : COLOR[s.kind]), px - 13, py - 13, 26, 26);
            }
            g.globalCompositeOperation = "source-over";
        }
        g.restore();
        g.globalAlpha = 1;
    }

    close() { this.closed = true; }
}

