// Roam gags for December (models/roam_director.js): today's door of an
// advent calendar, fairy lights strung along one of the windows, Santa
// stuck down a window's chimney, and the crew come carolling. The one with
// the present under the snow is with the other holidays
// (roam_gags_seasons.js). Same shape as roam_gags.js: methods of the
// director, one table of actions. The drawings are
// models/roam_fx_christmas.js, the song toys/carols.js: the only sound, as
// roam gags are silent.

import { _t } from "../lib/i18n";
import { ROAM, LIB, rand, pick, clamp, headPage, bonePage, everyFrame, floorSpot, ground } from "./roam_gags";
import { adventDay, decemberTime } from "./roam_seasons";
import { toySfx } from "./toys/sfx";
import { CAROL } from "./toys/carols";
import "./roam_fx_christmas";

const TOY_CLIP = (n) => `/assets/vrma/toys/${n}.vrma`;
// The hand is on the knob this far into toys/hang_up.vrma.
const REACH_MS = 850;
// The hand lets go this far into toys/toss_up.vrma.
const TOSS_MS = 300;
// Once a loop, roam/heave.vrma has their weight thrown back (s).
const HEAVE_S = 1.6;

const say = (d, text, ms = 1700) => {
    const h = headPage(d);
    d.fx.say(text, h.x, h.y - d.body * 0.14, ms);
};

// ── the advent calendar ──────────────────────────────────────────────────

const OPENED_KEY = "rx_advent_opened";
const today = () => new Date().toDateString();

/** Today's door hasn't been opened yet. */
function doorWaiting() {
    if (!adventDay()) return false;
    try { return localStorage.getItem(OPENED_KEY) !== today(); } catch (e) { return true; }
}

/** What they say to what's behind each door (roam_fx_christmas.js SCENES). */
const DOOR_LINES = () => [
    _t("the Rexmaw, under the stars!"), _t("Sal's catching snowflakes!"), _t("mince pies and cocoa!"),
    _t("evening, Gerald!"), _t("Rex is counting the snowflakes"), _t("Evie, don't shake it!"),
    _t("the Admiral, on patrol!"), _t("a star is baked!"), _t("room for one more by the fire"),
    _t("a sky whale!"), _t("it's snowing in there too!"), _t("Scupper's first snow!"),
    _t("who put a hat on the Kraken?!"), _t("a cracker! dibs on the crown"), _t("Basil! good hiding spot"),
    _t("sunken candy canes!"), _t("Biscuit's learning a carol"), _t("a candy cane forest!"),
    _t("Encore! Encore!"), _t("Pip, you need a scarf!"), _t("an elephant?! in the snow?!"),
    _t("Barnacle, is that your present?"), _t("wait… did you see that?!"), _t("everyone's here!"),
];

/** Today's door of the advent calendar appears on the wall. They have a
 *  listen, a try of the handle, and open it: a different little scene
 *  behind each of the 24. One door a day. */
async function adventDoor(ctx) {
    if (!this.onFloor) return;
    const { width } = this.world.area;
    // (Asked for after the 24th: that door, once more.)
    const day = adventDay() || 24;
    const h = this.body * 0.86, w = h * 0.8;
    const x = clamp(this.b.x + (this.b.x > width / 2 ? -1 : 1) * this.body, w * 1.2, width - w * 1.2);
    const floorY = this.world.floor().y;
    const door = this.fx.adventDoor(day, x, floorY - this.body * 0.34, h);
    this.onEnd(() => door.fade());
    say(this, day === 24 ? _t("the last door!") : _t("today's door!"));
    await this._wait(500, ctx);
    // Beside the handle, turned to it.
    await this._walkTo(x + w * 0.5 + this.body * 0.17, ctx);
    this._face(-1);
    // A shake of it first: what's in there?
    door.rattle();
    await this._play(TOY_CLIP("shake_ear"), ctx, { maxMs: 1700 });
    const reach = this._play(TOY_CLIP("hang_up"), ctx).catch(() => {});
    await this._wait(REACH_MS, ctx);
    door.open();
    try { localStorage.setItem(OPENED_KEY, today()); } catch (e) { /* private mode */ }
    await this._wait(700, ctx);
    this.fx.stars(x, floorY - this.body * 0.34 - h * 0.6, 8);
    await reach;
    this._check(ctx);
    this._face(-1);
    say(this, DOOR_LINES()[day - 1], 3000);
    await this._play(LIB(pick(["Surprised", "Clapping"])), ctx, { maxMs: 2600 });
    // A good long look at it.
    await this._play(LIB("Relax"), ctx, { maxMs: 4500 });
    this._face(0);
    if (day === 24) {
        const q = headPage(this);
        this.fx.hearts(q.x, q.y - this.body * 0.1);
        say(this, _t("merry Christmas!"), 2200);
        await this._play(LIB("Jump"), ctx);
    }
    await this._wait(2500, ctx);
    door.close();
    await this._wait(1500, ctx);
}

// ── fairy lights ─────────────────────────────────────────────────────────

// The top of the screen, for when no window's edge shows (all maximized,
// or no window list: macOS and Linux).
const SCREEN = "screen";

/** What a string hangs on, as it stands now: a window's box, the screen's
 *  top, or null when the window is gone. */
function hangsOn(d, id) {
    return id === SCREEN ? { x: 0, y: 0, width: d.world.area.width } : d.world.window(id);
}

/** The part of its top edge that shows, or null. (From the very top of the
 *  screen, give or take a rounded pixel: a snapped window's is there.) */
function edgeOf(d, id) {
    if (id === SCREEN) return { x0: 0, x1: d.world.area.width };
    const parts = d.world.ledges(-4).filter((l) => l.win === id);
    return parts.length ? { x0: Math.min(...parts.map((l) => l.x0)), x1: Math.max(...parts.map((l) => l.x1)) } : null;
}

/** Everywhere a string could go, best first: windows with room to stand on
 *  top (`ledge`), nearest first; then the ones too high up or too narrow
 *  for that, front first, done from below; the top of the screen when no
 *  window's edge shows. */
function lightSpots(d) {
    const stand = d.world.ledges(d.body * 0.9).filter((l) => l.x1 - l.x0 > d.body)
        .sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - d.b.x) - Math.abs((b.x0 + b.x1) / 2 - d.b.x));
    const out = [];
    for (const l of [...stand, ...d.world.ledges(-4)]) {
        if (!out.some((s) => s.win === l.win)) out.push({ win: l.win, ledge: stand.includes(l) ? l : null });
    }
    return out.length ? out : [{ win: SCREEN, ledge: null }];
}

/** Fairy lights along a real window's top edge, one hook at a time, then
 *  switched on and admired. They go where the window goes, and are gone
 *  when the gag is over. */
async function fairyLights(ctx) {
    if (!ground(this)) return;
    const spots = lightSpots(this);
    const spot = spots.find((s) => s.ledge && s.ledge.id === this.b.surf.id) || spots[0];
    const { win, ledge } = spot;
    if (ledge?.id !== this.b.surf.id) {
        say(this, _t("this place needs lights!"));
        await this._play(LIB("Thinking"), ctx, { maxMs: 1500 });
    }
    const string = this.fx.fairyLights(clamp(this.body / 300, 0.7, 1.4));
    // How much of it is up so far (shares of the edge).
    const up = { from: 0, to: 0 };
    // Where the window is, every frame.
    const follow = everyFrame(this, () => {
        const w = hangsOn(this, win);
        const edge = w && !w.maximized && edgeOf(this, win);
        string.show(!!edge && !this.world.fullscreen);
        if (!edge) return;
        // Only the part of the edge that isn't behind another window.
        const share = (px) => clamp((px - w.x) / w.width, 0, 1);
        string.set(w.x, w.y, w.width, Math.max(up.from, share(edge.x0 - 14)), Math.min(up.to, share(edge.x1 + 14)));
    });
    this.onEnd(() => { follow(); string.fade(800); });

    const hung = await (ledge ? hangOnTop : hangFromBelow).call(this, spot, up, ctx);
    if (!hung) return;
    up.from = 0;
    up.to = 1;
    this._face(0);
    const h = headPage(this);
    this.fx.stars(h.x, h.y - this.body * 0.05, 8);
    say(this, pick([_t("ta-da!"), _t("much better!"), _t("now it's Christmas!")]), 2000);
    await this._play(LIB(pick(["Clapping", "VRMA_05_spin"])), ctx, { maxMs: 3200 });
    // A good look at them before they come down.
    await this._play(LIB("Relax"), ctx, { maxMs: 4500 });
}

/** Up on the window: along it from one end to the other, the string paid
 *  out behind them. False when the window went. */
async function hangOnTop({ win, ledge }, up, ctx) {
    if (ledge.id !== this.b.surf.id) {
        // A hop when it's near enough; else a portal there.
        const near = this.hopTargets().find((t) => t.ledge.id === ledge.id);
        if (near) await this._hop(ledge, near.x, ctx);
        else {
            await this._vanish();
            await this._appear(() => this._stand(ledge, (ledge.x0 + ledge.x1) / 2), ctx);
        }
    }
    const now = () => this.world.ledges(this.body * 0.9).find((l) => l.win === win) || ledge;
    const pad = this.body * 0.22;
    const l0 = now(), leftFirst = this.b.x < (l0.x0 + l0.x1) / 2;
    await this._walkTo(leftFirst ? l0.x0 + pad : l0.x1 - pad, ctx, { rate: 1.3 });
    if (!hangsOn(this, win)) return false;
    up.from = up.to = leftFirst ? 0 : 1;
    const paying = everyFrame(this, () => {
        const w = hangsOn(this, win);
        if (!w) return;
        const at = clamp((this.b.x - w.x) / w.width, 0, 1);
        if (leftFirst) up.to = Math.max(up.to, at); else up.from = Math.min(up.from, at);
    });
    this.onEnd(paying);
    const hooks = clamp(Math.round((l0.x1 - l0.x0) / (this.body * 1.3)), 1, 4);
    for (let i = 0; i <= hooks; i++) {
        const l = now(), a = l.x0 + pad, b = l.x1 - pad;
        await this._walkTo(leftFirst ? a + (b - a) * (i / hooks) : b - (b - a) * (i / hooks), ctx);
        this._face(leftFirst ? 1 : -1);
        await this._play(TOY_CLIP("hang_up"), ctx, { maxMs: 1500 });
    }
    paying();
    return true;
}

/** No room up there: along the floor under it, the string tossed up onto
 *  each hook. False when the window went or got covered. */
async function hangFromBelow({ win }, up, ctx) {
    const e0 = edgeOf(this, win);
    if (!e0) return false;
    const leftFirst = this.b.x < (e0.x0 + e0.x1) / 2;
    if (!this.onFloor) {
        await this._vanish();
        await this._appear(() => this._stand(this.world.floor(),
            clamp(leftFirst ? e0.x0 : e0.x1, this.body * 0.3, this.world.area.width - this.body * 0.3)), ctx);
    }
    up.from = up.to = leftFirst ? 0 : 1;
    const hooks = clamp(Math.round((e0.x1 - e0.x0) / (this.body * 1.3)), 1, 4);
    for (let i = 0; i <= hooks; i++) {
        const along = leftFirst ? i / hooks : 1 - i / hooks;
        const under = edgeOf(this, win);
        if (!under) return false;
        await this._walkTo(under.x0 + (under.x1 - under.x0) * along, ctx, { rate: 1.3 });
        this._face(0);
        const toss = this._play(TOY_CLIP("toss_up"), ctx).catch(() => {});
        await this._wait(TOSS_MS, ctx);
        // (Where the hook is by now: the window may have moved.)
        const w = hangsOn(this, win), e = edgeOf(this, win);
        if (!w || !e) return false;
        const hook = { x: e.x0 + (e.x1 - e.x0) * along, y: w.y };
        const hand = bonePage(this, "rightHand") || headPage(this);
        await this.fx.tossBulb(hand, hook, clamp(this.body / 300, 0.7, 1.4));
        this._check(ctx);
        // The string swings up after it.
        const at = clamp((hook.x - w.x) / w.width, 0, 1), was = leftFirst ? up.to : up.from;
        await this._tween(300, (s) => { up[leftFirst ? "to" : "from"] = was + (at - was) * s; });
        await toss;
        this._check(ctx);
    }
    return true;
}

// ── Santa ────────────────────────────────────────────────────────────────

/** Santa takes a window for a chimney and goes in head first. They haul him
 *  out by the boots; he leaves them a present and is off on his sleigh.
 *  (No window near enough to climb: he's stuck in the floor.) */
async function santaStuck(ctx) {
    if (!ground(this)) return;
    const { width } = this.world.area;
    const near = this.hopTargets().filter((t) => t.ledge.x1 - t.ledge.x0 > this.body * 1.9);
    const surf = near.length ? pick(near).ledge : this.world.floor();
    const inset = this.body * 0.75;
    const sx = surf.win ? clamp(rand(surf.x0, surf.x1), surf.x0 + inset, surf.x1 - inset) : floorSpot(this, this.body);
    const y = surf.y;
    const H = this.body * 0.92;
    // Upside down with this much of him out of the hole.
    const out = 0.5;
    const stuckY = y - H * out + H / 2;

    this.r.lookAtPoint?.({ x: sx, y: 0 }, 1800);
    await this._wait(900, ctx);
    const santa = this.fx.santa(H);
    this.onEnd(() => santa.fade(400));
    santa.set("is-kick", true);
    const x0 = sx + (sx > width / 2 ? -1 : 1) * width * 0.16;
    await this._tween(850, (s) => {
        const q = s * s;
        if (s > 0.8) santa.stuckAt(y);
        santa.moveTo(x0 + (sx - x0) * s, -H + (stuckY + H) * q, 180 * Math.min(1, s * 1.25));
    });
    this._check(ctx);
    santa.stuckAt(y);
    this.fx.comic(_t("THUNK!"), sx, y - this.body * 0.75, { size: 40 });
    this.fx.puff(sx - this.body * 0.16, y);
    this.fx.puff(sx + this.body * 0.16, y);
    await this._play(LIB("Surprised"), ctx, { maxMs: 1500 });
    this.fx.say(_t("ho ho… help?"), sx, y - H * out - this.body * 0.08, 2000);
    say(this, _t("…Santa?!"), 1600);
    await this._wait(900, ctx);

    // Over to him, on whichever side they come from.
    if (surf.win && this.b.surf?.win !== surf.win) {
        const from = this.hopTargets().find((t) => t.ledge.win === surf.win);
        if (!from) return;
        await this._hop(from.ledge, from.x, ctx);
    }
    const side = this.b.x > sx ? 1 : -1;
    await this._walkTo(sx + side * this.body * 0.36, ctx, { rate: 1.5 });
    this._face(-side);
    await this._play(ROAM("heave"), ctx, { loop: true });
    // Three good pulls, a bit more of him out each time.
    let upBy = 0;
    const t0 = performance.now();
    const tug = everyFrame(this, () => {
        const t = (performance.now() - t0) / 1000;
        const pull = 0.5 - 0.5 * Math.cos((t / HEAVE_S) * Math.PI * 2);
        santa.moveTo(sx + side * this.body * 0.03 * pull, stuckY - this.body * (upBy + 0.03 * pull), 180 + side * 5 * pull);
    });
    this.onEnd(tug);
    for (let i = 0; i < 3; i++) {
        await this._wait(HEAVE_S * 500, ctx);
        const h = headPage(this);
        this.fx.comic(i < 2 ? _t("HNNG!") : _t("HEAVE!"), h.x + side * this.body * 0.2, h.y - this.body * 0.1, { size: 24 + i * 8, color: "#fecaca" });
        upBy += 0.05;
        await this._wait(HEAVE_S * 500, ctx);
    }
    tug();
    // Out he comes, up and over, onto his feet.
    this._rest();
    this.fx.comic(_t("POP"), sx, y - this.body * 0.7, { size: 58 });
    santa.stuckAt(null);
    const px = santa.x, py = santa.y;
    const land = { x: sx - side * this.body * 0.2, y: y - H / 2 };
    await this._tween(900, (s) => santa.moveTo(px + (land.x - px) * s, py + (land.y - py) * s - Math.sin(s * Math.PI) * this.body * 0.9, 180 + side * 180 * Math.min(1, s * 1.15)));
    this._check(ctx);
    santa.set("is-kick", false);
    this.fx.puff(land.x, y);
    this._face(-side);
    this.fx.say(_t("HO HO HO! Thank you!"), land.x, y - H * 1.05, 2200);
    await this._play(LIB("Clapping"), ctx, { maxMs: 2000 });

    // Something for their trouble.
    santa.set("is-wave", true);
    const gift = this.fx.present(sx + side * this.body * 0.02, y, this.body * 0.26);
    this.onEnd(() => gift.remove());
    this.fx.say(_t("for you. No peeking till Christmas!"), land.x, y - H * 1.05, 2400);
    await this._wait(2200, ctx);

    // The sleigh swings by for him and up it goes.
    const W = this.body * 1.7;
    const sleigh = this.fx.sleigh(W);
    this.onEnd(() => sleigh.fade(500));
    const seat = { x: land.x + W * 0.24, y: y - sleigh.h * 0.75 };
    const x1 = -W, y1 = Math.max(sleigh.h, y - this.body * 2.2);
    const dust = everyFrame(this, () => { if (Math.random() < 0.6) this.fx.stardust(sleigh.x - W * 0.45, sleigh.y + sleigh.h * 0.3); });
    this.onEnd(dust);
    await this._tween(1700, (s) => {
        const e = 1 - (1 - s) ** 2;
        sleigh.moveTo(x1 + (seat.x - x1) * e, y1 + (seat.y - y1) * e, 14 * (1 - s));
    });
    this._check(ctx);
    const from = { x: santa.x, y: santa.y };
    await this._tween(420, (s) => santa.moveTo(from.x, from.y - Math.sin(s * Math.PI) * this.body * 0.5 - this.body * 0.12 * s, 0, 1 - 0.4 * s, 1 - 0.4 * s));
    santa.remove();
    sleigh.set("is-boarded", true);
    this.fx.say(_t("merry Christmas!"), sleigh.x - W * 0.2, sleigh.y - sleigh.h * 0.6, 1800);
    const wave = this._play(LIB("Wave"), ctx, { maxMs: 3000 }).catch(() => {});
    await this._tween(2600, (s) => {
        const e = s * s;
        sleigh.moveTo(seat.x + (width + W - seat.x) * e, seat.y - (seat.y + sleigh.h * 1.5) * s ** 1.6, -22 * Math.min(1, s * 2));
    });
    dust();
    sleigh.remove();
    await wave;
    this._check(ctx);

    // No peeking. … Oh, go on.
    say(this, _t("…one peek?"), 1500);
    await this._walkTo(sx + side * this.body * 0.42, ctx);
    this._face(-side);
    await this._play(LIB("Squat"), ctx, { maxMs: 1100 });
    gift.open();
    this._face(0);
    const h = headPage(this);
    this.fx.hearts(h.x, h.y - this.body * 0.1);
    await this._play(LIB("Jump"), ctx);
    await this._wait(1500, ctx);
}

// ── carollers ────────────────────────────────────────────────────────────

/** The crew come carolling: Sal, Rex and the Admiral in scarves, in from
 *  the side in a line, two verses of "Deck the Halls" (toys/carols.js),
 *  and the companion joins in on the fa la las. */
async function carollers(ctx) {
    if (!this.onFloor) return;
    const { width } = this.world.area;
    const floorY = this.world.floor().y;
    // Room for the three of them on the side they come from.
    const side = this.b.x > width / 2 ? -1 : 1;
    const span = this.body * 1.95;
    const room = side < 0 ? this.b.x : width - this.b.x;
    if (room < span) await this._walkTo(side < 0 ? span : width - span, ctx);
    const edge = side < 0 ? -this.body * 0.4 : width + this.body * 0.4;
    const troupe = [["frog", 0.4, 0.66], ["lobster", 0.48, 1.12], ["gull", 0.46, 1.6]].map(([kind, w, off], i) => {
        const c = this.fx.caroller(kind, this.body * w);
        c.kind = kind;
        c.spot = this.b.x + side * this.body * off;
        c.phase = i * 0.35;
        // (Each drawn facing right, but Rex and Sal, who are front on.)
        c.turn = kind === "gull" ? -side : 1;
        return c;
    });
    let leaving = false;
    this.onEnd(() => troupe.forEach((c) => c.fade(400)));
    const place = (c, x, lift = 0, deg = 0, sq = 1) => c.moveTo(x, floorY - c.h / 2 - lift + c.h * (1 - sq) / 2, deg, c.kind === "gull" && leaving ? -c.turn : c.turn, sq);
    const offstage = (c) => edge + c.spot - this.b.x;
    /** Hopping along, in step. */
    const march = (c, a, b, s) => place(c, a + (b - a) * s, Math.abs(Math.sin((s * 6 + c.phase) * Math.PI)) * this.body * 0.07, 4 * Math.sin((s * 6 + c.phase) * Math.PI));

    this._face(side);
    await this._tween(2300, (s) => troupe.forEach((c) => march(c, offstage(c), c.spot, s)));
    this._check(ctx);
    troupe.forEach((c) => place(c, c.spot));
    say(this, _t("carollers!"), 1500);
    await this._play(LIB("VRMA_02_greeting"), ctx, { maxMs: 1800 });

    const hush = toySfx.carol();
    this.onEnd(hush);
    const t0 = performance.now();
    const beatNow = () => (performance.now() - t0) / 1000 / CAROL.beat;
    const COLORS = ["#fde047", "#fca5a5", "#86efac", "#93c5fd"];
    let last = -1;
    const singing = everyFrame(this, () => {
        const b = beatNow(), inVerse = b % CAROL.verseBeats, answer = inVerse >= CAROL.faBeat;
        if (b >= CAROL.verses * CAROL.verseBeats) { singing(); troupe.forEach((c) => { c.set("is-singing", false); place(c, c.spot); }); return; }
        for (const c of troupe) {
            // Down on the beat, leaning one way and then the other; the
            // Admiral has the answers.
            const sings = c.kind !== "gull" || answer;
            const dip = Math.abs(Math.sin((b + c.phase) * Math.PI / 2));
            place(c, c.spot, sings ? dip * this.body * 0.03 : 0, 5 * Math.sin((b * Math.PI) / 2 + c.phase), 1 - 0.05 * (1 - dip));
            c.set("is-singing", sings);
            c.set("is-snip", c.kind === "lobster");
        }
        const beat = Math.floor(b);
        if (beat === last) return;
        last = beat;
        const c = troupe[beat % (answer ? 3 : 2)];
        this.fx.note(c.spot, floorY - c.h * 1.05, pick(COLORS));
        if (answer && beat % CAROL.verseBeats === CAROL.faBeat) say(this, _t("fa la la la la!"), 2400);
        if (answer && beat % 2) { const h = headPage(this); this.fx.note(h.x, h.y - this.body * 0.1, pick(COLORS)); }
    });
    this.onEnd(singing);
    const song = CAROL.seconds * 1000;
    await this._play(LIB("Relax"), ctx, { maxMs: song * 0.24 });
    await this._until(() => beatNow() >= CAROL.faBeat, ctx, song);
    this._face(0);
    await this._play(LIB("Dance"), ctx, { loop: true });
    await this._until(() => beatNow() >= CAROL.verses * CAROL.verseBeats, ctx, song);
    this._rest();

    this._face(side);
    this.fx.say(_t("Merry Christmas, Captain!"), troupe[1].spot, floorY - troupe[1].h * 1.15, 2600);
    await this._play(LIB("Clapping"), ctx, { maxMs: 2600 });
    const hand = bonePage(this, "rightHand") || headPage(this);
    this.fx.hearts(hand.x, hand.y - this.body * 0.1);
    leaving = true;
    const bye = this._play(LIB("Wave"), ctx, { maxMs: 2600 }).catch(() => {});
    await this._tween(2300, (s) => troupe.forEach((c) => march(c, c.spot, offstage(c), s)));
    troupe.forEach((c) => c.remove());
    await bye;
}

export function installChristmasGags(proto) {
    Object.assign(proto, { adventDoor, fairyLights, santaStuck, carollers });
}

export const CHRISTMAS_GAG_ACTIONS = [
    // Once a day, and early on in it.
    { id: "christmas_advent_door", group: "holiday", weight: 40, cooldown: 600, when: (d) => d.onFloor && doorWaiting(), run: adventDoor },
    { id: "christmas_fairy_lights", group: "holiday", weight: 12, cooldown: 420, when: (d) => ground(d) && decemberTime(), run: fairyLights },
    { id: "christmas_santa_stuck", group: "holiday", weight: 7, cooldown: 1200, when: (d) => d.onFloor && decemberTime(), run: santaStuck },
    { id: "christmas_carollers", group: "holiday", weight: 7, cooldown: 1200, when: (d) => d.onFloor && decemberTime(), run: carollers },
];
