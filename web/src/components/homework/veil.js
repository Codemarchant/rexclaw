// The unveiling game's rules, without any drawing (veil_view.js draws it).
//
// A picture lies under velvet. The butterfly flies freely over what is already
// open and cuts a line wherever it goes into the velvet; coming back out closes
// the cut, and everything no spirit is in comes off for good. Spirits roam
// under the velvet and can only hurt during a cut: by touching it, or the
// butterfly. Thorns roam the open part and can only hurt out there. Dawdling
// costs a life too: a cut that isn't moving burns up from its start. Two
// spirits cut apart: the one with less room is caught. Uncovering the
// companion's portrait has them blow a kiss, which takes off a patch by itself.
// This is the family of Qix (1981, which has the burning line and the splitting
// too), Volfied (1989) and Gals Panic (1990).
//
// The share to uncover, the lives and the mode come from the server
// (homework.py _UNVEIL, UNVEIL_MODES). The numbers here are judgment calls,
// checked with a simulated player.

export const LONG_SIDE = 96;     // cells along the longer side of the picture
const FRAME = 3;                 // cells open from the start, all the way round
// How big things are, in cells from their middle: they are drawn at this size,
// and touch at it (the butterfly only with its body, not its wings).
export const SPIRIT = 4,THORN = 1.9, BODY = 0.6;
export const WISH = 4;           // the companion's portrait
// Speeds in cells a second; `hunt` is how fast a spirit turns towards the
// butterfly during a cut, in radians a second; `clock` and `mend` in seconds.
const LEVEL = {
    easy: { shadow: 14, hunt: 0.5, thorns: 1, thorn: 12, clock: 60, mend: 2.4 },
    normal: { shadow: 19, hunt: 1.1, thorns: 2, thorn: 14, clock: 42, mend: 1.6 },
    hard: { shadow: 24, hunt: 1.7, thorns: 3, thorn: 17, clock: 32, mend: 1.1 },
};
// What each mode changes about a round.
const MODES = {
    jealous: { hunt: 2.2 },
    twins: { spirits: 2, speed: 0.8 },
    mending: { mends: true },
    dark: {},
    clock: { timed: true },
    thorns: { extraThorns: 1, sprout: 15 },   // one more for every 15% uncovered
};
const SPEED = 30;                // the butterfly
const HASTE = 1.5, HASTE_SECONDS = 7;
const SAFE_SECONDS = 1.6;        // after losing a life
const SLEEP_SECONDS = 5;
const NOTICE_SECONDS = 0.2;      // into a cut before the spirits can hurt
const ROUSE_SECONDS = 0.4;       // and before they come after it
const KISS_SECONDS = 0.8;        // on its way
const KISS_RADIUS = 11;
const WISH_SECONDS = 6;          // until the portrait turns up again
const FUSE_WAIT = 0.5;           // seconds a cut may rest before it catches
const FUSE_SPEED = 22;
const MAX_THORNS = 7;
const MEND_RADIUS = 3;
const SECONDS_PER_PERCENT = 0.4; // what a cut is worth on the clock
// Spirits sleep, the butterfly is faster, a shield; and "heart", a life, once.
const CHARMS = ["moon", "star", "perfume"];
const CHARM_EVERY = 20;          // percent uncovered, for another one to be hidden

export const OPEN = 0, VELVET = 1, CUT = 2;

export class Veil {
    constructor({ ratio, difficulty, target, lives, mode }) {
        this.w = ratio >= 1 ? LONG_SIDE : Math.max(40, Math.round(LONG_SIDE * ratio));
        this.h = ratio >= 1 ? Math.max(40, Math.round(LONG_SIDE / ratio)) : LONG_SIDE;
        this.level = LEVEL[difficulty] || LEVEL.normal;
        this.rules = { speed: 1, hunt: 1, spirits: 1, extraThorns: 0, ...(MODES[mode] || MODES.jealous) };
        this.target = target;
        this.maxLives = lives + 1;
        this.lives = lives;
        this.cells = new Uint8Array(this.w * this.h).fill(VELVET);
        for (let y = 0; y < this.h; y++) {
            for (let x = 0; x < this.w; x++) if (this._inFrame(x, y)) this.cells[y * this.w + x] = OPEN;
        }
        this.total = (this.w - FRAME * 2) * (this.h - FRAME * 2);
        this.left = this.total;
        this.fly = { x: Math.floor(this.w / 2), y: this.h - 1, dx: 0, dy: -1, step: 0 };
        this.cut = [];
        this.fuse = 0;           // how much of the cut has burnt, in cells
        this._rest = 0;
        this.asleep = this.haste = this.roused = 0;
        const n = this.rules.spirits;
        this.shadows = Array.from({ length: n }, (_, i) => {
            const a = Math.random() * Math.PI * 2;
            return { look: i, x: this.w * ((i + 1) / (n + 1)), y: this.h * ((i + 1) / (n + 1)), vx: Math.cos(a), vy: Math.sin(a), turn: 1 };
        });
        this.thorns = [];
        for (let i = 0; i < this.level.thorns + this.rules.extraThorns; i++) this._sprout();
        this._sproutAt = this.rules.sprout;
        this.time = this.rules.timed ? this.level.clock : null;
        this._mendIn = this.level.mend;
        this.safe = 0;
        this.shield = false;
        this.charms = [];
        const out = Math.floor(Math.random() * CHARMS.length);
        ["heart", ...CHARMS.filter((_, i) => i !== out)].forEach((kind) => this._hideCharm(kind));
        this._charmAt = CHARM_EVERY;
        this.wish = this._velvetSpot(WISH + FRAME + 1);
        this._wishIn = WISH_SECONDS;
        this.kiss = null;
    }

    /** What can hurt right now: "spirits", "thorns", or nothing. */
    get danger() {
        if (this.safe) return null;
        if (!this.cut.length) return "thorns";
        return this.asleep || this.roused < NOTICE_SECONDS ? null : "spirits";
    }

    get percent() { return Math.floor(((this.total - this.left) / this.total) * 100); }

    _inFrame(x, y) { return x < FRAME || y < FRAME || x >= this.w - FRAME || y >= this.h - FRAME; }

    at(x, y) {
        return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.cells[Math.floor(y) * this.w + Math.floor(x)];
    }

    /** Somewhere in the velvet, that far from the picture's edge and clear of
     *  what is hidden already; null when there is hardly any left. */
    _velvetSpot(margin) {
        const hidden = [...this.charms, ...(this.wish ? [this.wish] : [])];
        for (let i = 0; i < 200; i++) {
            const x = margin + Math.floor(Math.random() * (this.w - margin * 2)), y = margin + Math.floor(Math.random() * (this.h - margin * 2));
            if (this.at(x, y) === VELVET && !hidden.some((o) => Math.hypot(o.x - x, o.y - y) < 9)) return { x, y };
        }
        return null;
    }

    _hideCharm(kind) {
        const spot = this._velvetSpot(7);
        if (spot) this.charms.push({ kind, ...spot });
    }

    /** A new thorn, in the corner furthest from the butterfly and the others. */
    _sprout() {
        const m = 2, corners = [[m, m, 1, 1], [this.w - m, m, -1, 1], [m, this.h - m, 1, -1], [this.w - m, this.h - m, -1, -1]];
        const room = ([x, y]) => Math.min(...[this.fly, ...this.thorns].map((o) => Math.hypot(o.x - x, o.y - y)));
        const [x, y, vx, vy] = corners.reduce((a, b) => (room(b) > room(a) ? b : a));
        this.thorns.push({ x, y, vx, vy });
        return { x, y };
    }

    /** One slice of time, with the way the player is steering ([dx, dy] or
     *  null). Returns what happened: [{type, ...}]. */
    step(dt, steer) {
        const events = [];
        this.safe = Math.max(0, this.safe - dt);
        const length = this.cut.length;
        this._fly(dt, steer, events);
        if (events.some((e) => e.type === "won")) return events;
        this._burn(dt, this.cut.length !== length);
        this.roused = this.cut.length ? this.roused + dt : 0;
        this.asleep = Math.max(0, this.asleep - dt);
        this.haste = Math.max(0, this.haste - dt);
        this._wishes(dt, events);
        if (events.some((e) => e.type === "won")) return events;
        if (!this.asleep) for (const s of this.shadows) this._roam(s, dt);
        this._thorns(dt);
        if (this.rules.mends) this._mend(dt, events);
        if (!this.safe) this._touches(events);
        if (this.time !== null && this.lives > 0) {
            this.time = Math.max(0, this.time - dt);
            if (!this.time) events.push({ type: "lost", by: "time", x: this.fly.x, y: this.fly.y });
        }
        return events;
    }

    _fly(dt, steer, events) {
        const f = this.fly;
        if (!steer) { f.step = 0; return; }
        f.step = Math.min(3, f.step + SPEED * (this.haste ? HASTE : 1) * dt);
        while (f.step >= 1) {
            f.step -= 1;
            const x = f.x + steer[0], y = f.y + steer[1];
            const to = this.at(x, y);
            // The picture's edge, and its own cut, just stop it.
            if (to === -1 || to === CUT) { f.step = 0; return; }
            if (to === VELVET && !this.cut.length) events.push({ type: "cut" });
            f.x = x;
            f.y = y;
            [f.dx, f.dy] = steer;
            if (to === VELVET) {
                this.cells[y * this.w + x] = CUT;
                this.cut.push([x, y]);
            } else if (this.cut.length) {
                this._close(events);
                return;
            }
        }
    }

    /** A cut at rest burns up behind the butterfly; moving on holds the fire
     *  where it is. */
    _burn(dt, moved) {
        if (!this.cut.length) { this.fuse = this._rest = 0; return; }
        this._rest = moved ? 0 : this._rest + dt;
        if (this._rest > FUSE_WAIT) this.fuse += FUSE_SPEED * dt;
    }

    /** All the velvet a spirit can get to, and how much that is. */
    _room(s) {
        const { w, h, cells } = this, reach = new Uint8Array(w * h), start = this._nearestVelvet(s), stack = [];
        if (start !== null) { reach[start] = 1; stack.push(start); }
        let size = 0;
        while (stack.length) {
            const k = stack.pop(), x = k % w;
            size += 1;
            for (const n of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) {
                if (n >= 0 && n < w * h && !reach[n] && cells[n] === VELVET) { reach[n] = 1; stack.push(n); }
            }
        }
        return { reach, start, size };
    }

    /** The cut came back out: only the velvet round the spirits stays, and of
     *  spirits cut apart, only round the one with the most room. */
    _close(events) {
        const { cells } = this;
        const rooms = this.shadows.map((s) => this._room(s));
        const stays = rooms.reduce((a, b) => (b.size > a.size ? b : a));
        const caught = this.shadows.filter((_, i) => rooms[i] !== stays && !stays.reach[rooms[i].start]);
        this.shadows = this.shadows.filter((s) => !caught.includes(s));
        const off = [];
        for (let k = 0; k < cells.length; k++) if (cells[k] === CUT || (cells[k] === VELVET && !stays.reach[k])) off.push(k);
        this.cut = [];
        this.fuse = this._rest = 0;
        this.safe = Math.max(this.safe, 0.25);
        for (const s of caught) events.push({ type: "caught", x: s.x, y: s.y, look: s.look });
        this._uncover(off, this.fly, events);
    }

    /** These cells come off, with whatever was hidden in them. */
    _uncover(off, { x, y }, events, kiss = false) {
        const before = this.percent;
        for (const k of off) this.cells[k] = OPEN;
        this.left -= off.length;
        const gain = this.percent - before;
        if (this.time !== null) this.time += gain * SECONDS_PER_PERCENT;
        events.push({ type: "opened", cells: off, x, y, gain, percent: this.percent, kiss });
        const found = this.charms.filter((c) => this.at(c.x, c.y) === OPEN);
        this.charms = this.charms.filter((c) => !found.includes(c));
        for (const c of found) {
            if (c.kind === "moon") this.asleep = SLEEP_SECONDS;
            else if (c.kind === "star") this.haste = HASTE_SECONDS;
            else if (c.kind === "heart") this.lives = Math.min(this.maxLives, this.lives + 1);
            else this.shield = true;
            events.push({ type: "charm", ...c });
        }
        if (this.percent >= this.target) { events.push({ type: "won", left: this.lives }); return; }
        if (this.wish && this.at(this.wish.x, this.wish.y) === OPEN) {
            this.kiss = this._kissSpot();
            events.push({ type: "wish", ...this.wish, to: this.kiss });
            this.wish = null;
            this._wishIn = WISH_SECONDS;
        }
        while (this.percent >= this._charmAt) {
            this._charmAt += CHARM_EVERY;
            this._hideCharm(CHARMS[Math.floor(Math.random() * CHARMS.length)]);
        }
        while (this._sproutAt && this.percent >= this._sproutAt) {
            this._sproutAt += this.rules.sprout;
            if (this.thorns.length < MAX_THORNS) events.push({ type: "sprout", ...this._sprout() });
        }
    }

    /** Where a kiss goes: into the velvet, well away from the spirits. */
    _kissSpot() {
        let best = null;
        for (let i = 0; i < 40; i++) {
            const spot = this._velvetSpot(FRAME);
            if (!spot) break;
            const room = Math.min(...this.shadows.map((s) => Math.hypot(s.x - spot.x, s.y - spot.y)));
            if (!best || room > best.room) best = { ...spot, room, left: KISS_SECONDS };
        }
        return best;
    }

    /** A kiss landing, and the portrait turning up again. */
    _wishes(dt, events) {
        if (this.kiss) {
            this.kiss.left -= dt;
            if (this.kiss.left > 0) return;
            const { x, y } = this.kiss, off = [];
            this.kiss = null;
            this.cells.forEach((v, k) => {
                if (v === VELVET && Math.hypot((k % this.w) - x, Math.floor(k / this.w) - y) <= KISS_RADIUS) off.push(k);
            });
            this._uncover(off, { x, y }, events, true);
        } else if (!this.wish) {
            this._wishIn -= dt;
            if (this._wishIn <= 0) { this.wish = this._velvetSpot(WISH + FRAME + 1); this._wishIn = WISH_SECONDS; }
        }
    }

    /** The velvet grows back a patch at a time along its own edge, never over
     *  the butterfly, a thorn or an unfinished cut. */
    _mend(dt, events) {
        this._mendIn -= dt;
        if (this._mendIn > 0) return;
        this._mendIn = this.level.mend;
        const { w, h, cells } = this;
        const kept = [this.fly, ...this.thorns, ...this.cut.map(([x, y]) => ({ x, y }))];
        for (let i = 0; i < 400; i++) {
            const x = Math.floor(Math.random() * w), y = Math.floor(Math.random() * h);
            if (this.at(x, y) !== OPEN || this._inFrame(x, y)) continue;
            if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.at(x + dx, y + dy) === VELVET)) continue;
            if (kept.some((o) => Math.hypot(o.x - x, o.y - y) < MEND_RADIUS + 3)) continue;
            const grown = [];
            for (let cy = y - MEND_RADIUS; cy <= y + MEND_RADIUS; cy++) {
                for (let cx = x - MEND_RADIUS; cx <= x + MEND_RADIUS; cx++) {
                    if (Math.hypot(cx - x, cy - y) > MEND_RADIUS + 0.3 || this.at(cx, cy) !== OPEN || this._inFrame(cx, cy)) continue;
                    cells[cy * w + cx] = VELVET;
                    grown.push(cy * w + cx);
                }
            }
            this.left += grown.length;
            events.push({ type: "mended", cells: grown, x, y });
            return;
        }
    }

    /** The velvet cell a spirit is in, or the nearest one to it. */
    _nearestVelvet(s) {
        const cx = Math.floor(s.x), cy = Math.floor(s.y);
        for (let r = 0; r < Math.max(this.w, this.h); r++) {
            for (let y = cy - r; y <= cy + r; y++) {
                for (let x = cx - r; x <= cx + r; x++) {
                    if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) === r && this.at(x, y) === VELVET) return y * this.w + x;
                }
            }
        }
        return null;
    }

    _roam(s, dt) {
        // Pushed out of its own velvet by a cut: back to where there is some.
        if (this.at(s.x, s.y) === OPEN) {
            const k = this._nearestVelvet(s);
            if (k === null) return;
            s.x = (k % this.w) + 0.5;
            s.y = Math.floor(k / this.w) + 0.5;
        }
        // Drifts round in curves, changing its mind now and then, and leans
        // towards the butterfly while it is cutting.
        if (Math.random() < dt * 1.4) s.turn = (Math.random() - 0.5) * 5;
        let a = Math.atan2(s.vy, s.vx) + s.turn * dt;
        if (this.roused > ROUSE_SECONDS) {
            const off = Math.atan2(this.fly.y - s.y, this.fly.x - s.x) - a;
            const most = this.level.hunt * this.rules.hunt * dt;
            a += Math.max(-most, Math.min(most, Math.atan2(Math.sin(off), Math.cos(off))));
        }
        s.vx = Math.cos(a);
        s.vy = Math.sin(a);
        for (let go = this.level.shadow * this.rules.speed * dt; go > 0; go -= 0.5) {
            const d = Math.min(0.5, go);
            const blocked = (x, y) => { const v = this.at(x, y); return v === OPEN || v === -1; };
            if (blocked(s.x + s.vx * d, s.y)) { s.vx = -s.vx; s.turn = 0; }
            if (blocked(s.x, s.y + s.vy * d)) { s.vy = -s.vy; s.turn = 0; }
            if (!blocked(s.x + s.vx * d, s.y + s.vy * d)) { s.x += s.vx * d; s.y += s.vy * d; }
        }
    }

    _thorns(dt) {
        for (const t of this.thorns) {
            for (let go = this.level.thorn * dt; go > 0; go -= 0.5) {
                const d = Math.min(0.5, go);
                // Never so close to the picture's edge that it is half out of sight.
                const m = THORN * 0.7;
                const blocked = (x, y) => x < m || y < m || x > this.w - m || y > this.h - m || this.at(x, y) !== OPEN;
                let hit = false;
                if (blocked(t.x + t.vx * d, t.y)) { t.vx = -t.vx; hit = true; }
                if (blocked(t.x, t.y + t.vy * d)) { t.vy = -t.vy; hit = true; }
                // Diagonally into a corner: off to one side of it, or it would
                // run up and down the same diagonal for ever.
                if (!hit && blocked(t.x + t.vx * d, t.y + t.vy * d)) {
                    if (Math.random() < 0.5) t.vx = -t.vx; else t.vy = -t.vy;
                }
                if (!blocked(t.x + t.vx * d, t.y + t.vy * d)) { t.x += t.vx * d; t.y += t.vy * d; }
            }
        }
    }

    _touches(events) {
        const f = this.fly, cut = this.cut;
        const near = (x, y, o, r) => (x + 0.5 - o.x) ** 2 + (y + 0.5 - o.y) ** 2 < r * r;
        // Who did it, and the place it happened, for the player to see.
        let by = null, at = [f.x, f.y];
        if (cut.length) {
            const shadows = this.danger === "spirits" ? this.shadows : [];
            if (shadows.some((s) => near(f.x, f.y, s, SPIRIT + BODY))) by = "shadow";
            else {
                const touched = cut.find(([x, y]) => shadows.some((s) => near(x, y, s, SPIRIT)));
                if (touched) { by = "cut"; at = touched; } else if (this.fuse >= cut.length) by = "fuse";
            }
        } else if (this.thorns.some((t) => near(f.x, f.y, t, THORN + BODY))) by = "thorn";
        if (!by) return;
        const spot = { x: at[0], y: at[1], by };
        this.safe = SAFE_SECONDS;
        this.fuse = this._rest = 0;
        if (this.shield) {
            this.shield = false;
            events.push({ type: "shielded", ...spot });
            return;
        }
        this.lives -= 1;
        // The unfinished cut closes up behind it, back to where it went in.
        if (cut.length) {
            const [x, y] = cut[0];
            for (const [cx, cy] of cut) this.cells[cy * this.w + cx] = VELVET;
            this.cut = [];
            const way = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => this.at(x + dx, y + dy) === OPEN);
            if (way) { f.x = x + way[0]; f.y = y + way[1]; }
        }
        f.step = 0;
        events.push({ type: this.lives > 0 ? "hit" : "lost", lives: this.lives, ...spot });
    }
}
