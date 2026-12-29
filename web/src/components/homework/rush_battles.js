// Heart Rush's set pieces: the fortress in the middle of every world and the
// boss at its end. Both work on the run in rush.js, which owns all there is.
import { FORTS, SIEGE_SECONDS, WAVES, WORLDS } from "./rush_data";

const LANE = 3.1, FAR = -46;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// -- the fortress -------------------------------------------------------------

const FRONT_ROW = -13;            // where its wall ends up
const FORT_GROWTH = 1.53;

/** Walls, what stands behind them, and the headquarters: a base that shoots
 *  back, with a clock on it. Stars as in the games it comes from: one for half
 *  of it, one for the headquarters, one for all of it. */
export function startSiege(run) {
    const nth = run.info.nth, r = run.rng, tough = run.diff.hp * FORT_GROWTH ** (run.level - 1);
    const put = (kind, x, back) => run.forts.push({ kind, x, back, z: FAR - back, hp: FORTS[kind].hp * tough, max: FORTS[kind].hp * tough,
        r: FORTS[kind].r, next: 1.5 + r() * 2, flash: 0, aim: 0 });
    const hole = Math.floor(r() * 5);
    for (let i = 0; i < 5; i++) if (i !== hole || nth > 1) put("wall", (i - 2) * 1.24, 0);
    // One of each kind of defence by the third world, then more.
    const guns = [["cannon", "mortar"], ["cannon", "tower"], ["cannon", "mortar", "tower"]][nth] || ["cannon", "mortar", "tower", "cannon", "tower"];
    const spots = [[-1.9, 3.4], [1.9, 3.4], [0, 4.6], [-2.1, 7.6], [2.1, 7.6]];
    if (r() < 0.5) spots.forEach((s) => { s[0] = -s[0]; });
    guns.forEach((g, i) => put(g, ...spots[i]));
    put("vault", guns.length > 3 ? 0 : -2.1, guns.length > 3 ? 7.2 : 8);
    if (guns.length < 4) put("vault", 2.1, 8);
    put("hq", 0, 11);
    run.siege = { left: SIEGE_SECONDS, here: false, raid: 0, stars: 0, total: run.forts.filter((f) => f.kind !== "wall").length };
    run.on("siege", { nth });
}

/** How much of it is gone, 0 to 1. Walls do not count. */
export const siegeDone = (run) => 1 - run.forts.filter((f) => f.kind !== "wall" && f.hp > 0).length / Math.max(1, run.siege.total);

export function siegeTick(run, dt) {
    const s = run.siege, r = run.rng;
    if (!s.here) {
        for (const f of run.forts) f.z += run.way * 1.5 * dt;
        const wall = run.forts[0];
        if (wall.z + wall.back < FRONT_ROW) return;
        for (const f of run.forts) f.z = FRONT_ROW - f.back;
        s.here = true;
        run.on("siegeHere");
    }
    s.left -= dt;
    s.raid -= dt;
    const slow = run.slowed > 0 ? 0.5 : 1;
    for (const f of run.forts) {
        const every = FORTS[f.kind].every;
        if (!every || f.hp <= 0 || (f.next -= dt * slow) > 0) continue;
        f.next = every * (0.9 + r() * 0.2);
        // The copies running in are closer, so they are what it shoots at.
        const raider = run.raiders.find((a) => a.hp > 0 && !a.late);
        const angle = raider ? Math.atan2(raider.x - f.x, raider.z - f.z) : run.aim(f);
        if (f.kind === "cannon") run.fire(f, angle, 15, { r: 0.34, share: 0.08, look: "ball" });
        else if (f.kind === "tower") for (const a of [-0.17, 0, 0.17]) run.fire(f, angle + a, 11);
        else if (f.kind === "mortar") run.zone(clamp(run.x, -2.2, 2.2), 0.9, 1.3, { shell: { x: f.x, z: f.z } });
        else {
            for (let i = 0; i < 9 * run.crowd; i++) run._spawn(run.cast[0], (r() * 2 - 1) * 2, 0, { z: f.z + 1 });
        }
        f.aim = 1;
        run.on("fortShot", f);
    }
    raidTick(run, dt);
    const done = siegeDone(run), hq = run.forts.find((f) => f.kind === "hq");
    const stars = (done >= 0.5 ? 1 : 0) + (hq.hp <= 0 ? 1 : 0) + (done >= 1 ? 1 : 0);
    if (stars > s.stars) { s.stars = stars; run.on("stars", { stars }); }
    if (stars < 3 && s.left > 0) return;
    // Those still inside come back; a fortress that held is only passed by.
    run.squad = Math.min(run.room, run.squad + run.raiders.filter((a) => a.hp > 0).length);
    run.raiders = [];
    run.siege = null;
    run.orbs = [];
    run.zones = [];
    for (const e of run.enemies) if (e.hp > 0) run._hurt(e, e.hp + e.shield);
    run._bank(stars * (6 + 3 * run.level));
    run.score += stars * 200 * run.level;
    run.on("siegeOver", { stars, done });
    run.levelDone(stars === 3 ? 2 : 1);
}

function raidTick(run, dt) {
    // Each fights like one of the squad, harder for being up close.
    const by = (run.dps / Math.max(8, run.squad)) * 1.5;
    for (const a of run.raiders) {
        if (a.late > 0) { a.late = Math.max(0, a.late - dt); continue; }
        if (!a.at || a.at.hp <= 0) {
            a.at = run.forts.filter((f) => f.hp > 0).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
        }
        if (!a.at) break;
        const dx = a.at.x - a.x, dz = a.at.z - a.z, d = Math.hypot(dx, dz) || 1, close = a.at.r + 0.35;
        a.busy = d <= close;
        if (a.busy) run._hurtFort(a.at, by * dt);
        else { a.x += (dx / d) * 8 * dt; a.z += (dz / d) * 8 * dt; }
    }
    run.raiders = run.raiders.filter((a) => a.hp > 0 || run.on("raiderDown", a));
}

// -- the bosses -----------------------------------------------------------------

const BOSS_HP = 1450;             // at the first level, and so much more at each one
const BOSS_GROWTH = 1.38;
// However strong the squad is, it takes this many seconds of all their shots.
const BOSS_SECONDS = 13;
const PHASES = [0.66, 0.33];      // it changes at these shares of its health
const PHASE_SECONDS = 6;          // none of them is over before it has shown what it does
const RAGE = 38;                  // seconds until it has had enough
const REEL = 1.8;

export function startBoss(run) {
    const { nth, world } = run.info, kind = WORLDS[world].boss;
    const hp = Math.max(BOSS_HP * BOSS_GROWTH ** (run.level - 1) * run.diff.boss, run.dps * BOSS_SECONDS * run.diff.boss);
    run.boss = { kind, nth, x: 0, z: FAR, hp, max: hp, r: 1.5, phase: 0, next: 0.5, turn: 0, open: 0, queue: [], flash: 0, time: 0, here: false,
        since: 0, held: 0, mirror: 0, back: 0 };
    run.on("boss", { kind, nth });
}

const minders = (run) => run.enemies.filter((e) => e.kind === "chat" && e.hp > 0);

/** `far`: it reaches even a boss that is still on its way in. */
export function hurtBoss(run, by, far = false) {
    const b = run.boss;
    if (!b || !(b.here || far)) return;
    if (far) by = Math.min(by, b.max * 0.12);       // the special move, however strong
    if (b.mirror > 0 && b.mirror <= SILVER && !far) {
        // What hits the silver comes back.
        b.flash = 0.4;
        if (b.back <= 0) { b.back = 0.26; run.fire({ x: b.x, z: b.z + 1.2 }, run.aim(b), 13, { share: 0.035 }); run.on("mirrored", b); }
        return;
    }
    // Behind its minders next to nothing gets through; reeling, everything counts double.
    b.guarded = b.kind === "phone" && minders(run).length > 0;
    by *= b.guarded ? 0.1 : b.open > 0 ? 2 : 1;
    b.flash = 1;
    run.charge = Math.min(100, run.charge + (by / b.max) * 60);
    // Not past the next line before its time.
    const line = b.phase < PHASES.length ? b.max * PHASES[b.phase] : 0;
    b.hp = b.since < PHASE_SECONDS ? Math.max(line + b.max * 0.004, b.hp - by) : b.hp - by;
    if (b.hp <= 0) {
        run.score += 1000 * (b.nth + 1);
        run._bank(25 + 8 * run.level);
        run.boss = null;
        run.zones = [];
        run.orbs = [];
        for (const e of run.enemies) if (e.hp > 0) run._hurt(e, e.hp + e.shield);
        for (const s of [-1, 0, 1]) run._drop({ x: s, z: b.z }, s ? "coins" : "copies", s ? 5 + run.level : 6 + run.level);
        run.on("bossDown", b);
        return;
    }
    if (b.phase >= PHASES.length || b.hp > b.max * PHASES[b.phase]) return;
    // It reels, drops something and comes back with a new trick.
    b.phase += 1;
    b.since = 0;
    b.open = REEL;
    b.queue = [];
    b.mirror = 0;
    b.next = REEL + 0.2;
    b.turn = 0;
    run.zones = [];
    run.orbs = [];
    run._drop(b, run.rng() < 0.5 ? "copies" : "weapon");
    for (const d of run.drops) if (d.what === "weapon") d.weapon ||= run.pick(WAVES.boss[0]);
    run.on("phase", b);
}

export function bossTick(run, dt) {
    const b = run.boss, slow = run.slowed > 0 ? 0.6 : 1;
    b.flash = Math.max(0, b.flash - dt * 7);
    b.time += dt;
    b.open = Math.max(0, b.open - dt);
    if (!b.here) {
        b.z = Math.min(-13, b.z + 24 * dt);
        b.here = b.z >= -13;
        if (b.here && b.kind === "phone") callMinders(run);
        return;
    }
    b.since += dt;
    b.held += dt;
    b.back -= dt;
    b.mirror = Math.max(0, b.mirror - dt);
    if (b.held > RAGE - 5 && !b.warned) { b.warned = true; run.on("rageSoon", b); }
    if (b.held > RAGE && !b.rage) { b.rage = true; run.on("rage", b); }
    if (!b.open) b.x = Math.sin(b.time * 0.8) * (b.kind === "calendar" ? 0.5 : 1.5);
    minders(run).forEach((e, i) => {
        const a = b.time * 1.5 + i * Math.PI;
        e.x = clamp(b.x + Math.cos(a) * 2.5, -LANE + 0.4, LANE - 0.4);
        e.z = b.z + 1.8 + Math.sin(a) * 1.1;
        if ((e.next -= dt * slow) <= 0) { e.next = 2.1; run.fire(e, run.aim(e), 11); run.on("orb", e); }
    });
    for (const q of b.queue) q.at -= dt * slow;
    const due = b.queue.filter((q) => q.at <= 0);
    b.queue = b.queue.filter((q) => q.at > 0);
    for (const q of due) q.go();
    if (b.queue.length || (b.next -= dt * slow) > 0) return;
    // Its own trick first, and the others in turn: one more in every phase, and quicker.
    const tricks = TRICKS[b.kind].slice(0, b.phase + 3);
    const rest = tricks[b.turn % tricks.length](run, b);
    b.turn += 1;
    b.next = rest * Math.max(0.45, 0.85 - 0.13 * b.phase - 0.05 * b.nth) * (b.rage ? 0.55 : 1);
    // Somebody always comes along for it.
    if (b.turn % 2 === 0) helpers(run, b, HELPERS[b.kind], 5);
}

function callMinders(run) {
    for (const s of [-1, 1]) run._spawn("chat", s * 2, 0, { z: run.boss.z + 2, next: 1 + (s + 1) / 2 });
    run.on("minders");
}

/** Less warning from the second world on. */
const quick = (run, warn) => (run.info.nth ? warn * 0.85 : warn);
/** Do it `n` times, so far apart. */
const again = (b, n, gap, go) => { for (let i = 0; i < n; i++) b.queue.push({ at: 0.45 + i * gap, go: () => go(i) }); };
const shots = (run, b, angles, speed, more) => {
    for (const a of angles) run.fire({ x: b.x, z: b.z + 1.2 }, a, speed, more);
    run.on("orb", b);
};
const fan = (n, wide) => Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i / (n - 1) - 0.5) * wide));
const helpers = (run, b, kind, n) => {
    for (let i = 0; i < Math.round(n * run.crowd); i++) run._spawn(kind, b.x + (run.rng() * 2 - 1) * 2, 0, { z: b.z - 1 - run.rng() * 2 });
};
/** A row right across, with a way through it where they can get to in time. */
const row = (run, b, speed) => {
    // Always wide enough for all of them.
    const wide = Math.max(1.15, run.radius * 0.8 + 0.4), edge = LANE - wide;
    const hole = clamp(run.x + (run.rng() * 2 - 1) * 2.4, -edge, edge);
    for (let x = -LANE + 0.2; x <= LANE - 0.1; x += 0.52) if (Math.abs(x - hole) > wide) run.fire({ x, z: b.z + 1.2 }, 0, speed, { share: 0.06 });
    run.on("orb", b);
};

// What each of them does: a trick starts something and says how long to wait
// for the next. The first two teach, the later ones mix.
const HELPERS = { clock: "bell", phone: "ad", calendar: "mail", moon: "ad" };
export const SILVER = 2.5;        // seconds

const TRICKS = {
    clock: [
        // The lanes light up one after another, then it strikes them in that order,
        // each filling up again just before.
        (run, b) => {
            const n = 2 + b.phase + Math.min(1, b.nth), lanes = [];
            while (lanes.length < n) { const l = Math.floor(run.rng() * 3); if (l !== lanes[lanes.length - 1]) lanes.push(l); }
            lanes.forEach((l, i) => run.zone((l - 1) * 2, 0.9, n * 0.45 + 0.8 + i * 0.95, { shown: i * 0.45, order: i + 1 }));
            run.on("recall", { n });
            return n * 1.4 + 0.6;
        },
        (run, b) => { run.zone(clamp(run.x, -2.1, 2.1), 0.9, quick(run, 1.2)); again(b, 2, 0.5, () => shots(run, b, fan(3, 0.5).map((a) => a + run.aim(b)), 10)); run.on("warn"); return 1.4; },
        (run, b) => { helpers(run, b, "bell", 6); again(b, 1, 0, () => row(run, b, 8)); return 1.6; },
        // The hands go round.
        (run, b) => { again(b, 14, 0.13, (i) => shots(run, b, [-0.62 + i * 0.09, 0.62 - i * 0.09], 9.5)); return 1.5; },
        (run, b) => { again(b, 3, 1.05, () => { run.zone(clamp(run.x, -2.1, 2.1), 0.9, quick(run, 1.15)); run.on("warn"); }); again(b, 1, 0, () => row(run, b, 8)); return 1.6; },
    ],
    phone: [
        // To tell apart: red ones to shoot down, green ones to leave be and catch.
        (run) => {
            const good = new Set([Math.floor(run.rng() * 2), 2 + Math.floor(run.rng() * 3)]);
            for (let i = 0; i < 5; i++) {
                run.fire({ x: -2.4 + i * 1.2, z: -14 - run.rng() * 3 }, 0, 6.5, good.has(i)
                    ? { r: 0.45, hp: 0.5, look: "gift", good: 3 + Math.round(run.squad * 0.04) } : { r: 0.5, share: 0.1, hp: 8, look: "note" });
            }
            run.on("notes");
            return 1.8;
        },
        (run, b) => { again(b, 6, 0.2, () => shots(run, b, [run.aim(b)], 13)); return 1.5; },
        (run, b) => { again(b, 4, 0.35, () => { run.zone(run.rng() * 4.8 - 2.4, 0.75, quick(run, 1.25)); run.on("warn"); }); helpers(run, b, "ad", 5); return 1.6; },
        (run, b) => { if (!minders(run).length) callMinders(run); again(b, 2, 0.8, () => shots(run, b, fan(7, 1.25), 9)); return 1.6; },
    ],
    calendar: [
        // Booked solid, but for one gap and one booking that is cracked already:
        // around or through. The next gap is never where the last one was.
        (run, b) => { again(b, 2 + (b.phase > 1 ? 1 : 0), 1.45, () => wallOfBlocks(run, b)); return 1.6; },
        (run, b) => {
            const free = Math.floor(run.rng() * 3);
            for (let i = 0; i < 3; i++) if (i !== free) run.zone((i - 1) * 2.05, 0.95, 1.35);
            run.on("warn");
            return 1.9;
        },
        (run, b) => { helpers(run, b, "mug", 3); again(b, 3, 0.45, () => shots(run, b, fan(4, 0.8).map((a) => a + run.aim(b)), 10.5)); return 1.7; },
        (run, b) => { wallOfBlocks(run, b); again(b, 2, 0.9, () => row(run, b, 9)); return 1.9; },
    ],
    moon: [
        // Silver for a while: whatever hits it comes back. Step aside, then go on.
        (run, b) => { b.mirror = SILVER + 0.8; run.on("glint", b); again(b, 2, 1.2, () => shots(run, b, fan(3, 0.9), 9)); return 1.6; },
        // Light from above: get out of it, and stay out.
        (run, b) => { ray(run, clamp(run.x, -2.3, 2.3)); again(b, 2, 0.6, () => shots(run, b, fan(5, 1).map((a) => a + 0.12), 8.5)); return 2; },
        (run, b) => { helpers(run, b, "ghost", 3); again(b, 1, 0, () => row(run, b, 8.5)); return 1.8; },
        (run, b) => { const s = run.x > 0 ? 1 : -1; ray(run, s * 2.9, -s * 1.7, 2.6); again(b, 5, 0.4, () => shots(run, b, [run.aim(b)], 11)); return 2.2; },
        (run, b) => { again(b, 18, 0.12, (i) => shots(run, b, [Math.sin(i * 0.55) * 0.65], 9.5)); ray(run, clamp(-run.x, -2.3, 2.3)); return 1.7; },
    ],
};

function ray(run, x, sweep = 0, stay = 1.3) {
    run.zone(x, 0.62, 1.1, { stay, sweep, ray: true });
    run.on("warn");
}

function wallOfBlocks(run, b) {
    const slots = [0, 1, 2, 3, 4], free = run.pick(slots.filter((i) => b.gap === undefined || Math.abs(i - b.gap) > 1));
    const weak = run.pick(slots.filter((i) => i !== free));
    b.gap = free;
    for (const i of slots) {
        if (i === free) continue;
        const o = run._spawn("block", (i - 2) * 1.24, 0, { z: b.z + 1.6, cracked: i === weak });
        if (o.cracked) o.hp *= 0.3; else { o.hp *= 2; o.max *= 2; }
    }
    run.on("orb", b);
}
