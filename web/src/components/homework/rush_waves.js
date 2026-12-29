// What comes down the way in Heart Rush, apart from the set pieces of
// rush_battles.js: the shapes swarms come in, the gates, and the forks where
// the way splits in two. Works on the run in rush.js, which owns all there is.
import { FORKS, KINDS, TROOPS, TRAITS, TROOP_MAX, WORLDS } from "./rush_data";
import { pads } from "./rush_weapons";

const LANE = 3.1, FAR = -46;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// -- swarms ---------------------------------------------------------------------

/** The small ones this level can send, and the ones that take some shooting. */
const small = (run) => (run.level === 1 ? "bell" : run.pick(WORLDS[run.info.world].small));
const sturdy = (run) => run.pick(run.cast.filter((k) => KINDS[k].hp >= 5 && KINDS[k].hp < 20)) || "phone";
const many = (run, n) => Math.round(n * run.crowd);

// Each puts its enemies on the way and asks something else of the player.
// `from`: the level it first comes at. `loose`: they don't close in by themselves.
const SHAPES = {
    // A shield in front, and what hides behind it breaks out at the last moment.
    train: { from: 3, go(run) {
        const x = run.between(-1, 1), kind = small(run);
        for (let i = -1; i <= 1; i++) run._spawn("guard", x + i * 1.15);
        for (let i = 0; i < many(run, 16); i++) run._spawn(kind, x + ((i % 5) - 2) * 0.6, 1.6 + Math.floor(i / 5) * 1.05, { rush: -15 });
    } },
    // Down both edges, then in from the sides.
    pincer: { from: 3, go(run) {
        const kind = small(run), n = many(run, 11);
        for (const side of [-1, 1]) for (let i = 0; i < n; i++) run._spawn(kind, side * (2.75 - (i % 2) * 0.5), Math.floor(i / 2) * 1.1, { loose: -13, rush: -13 });
    } },
    // Right across, with one way through.
    wall: { from: 3, go(run) {
        const hole = Math.floor(run.rng() * 5), rows = run.level < 7 ? 2 : 3, front = run.level < 6 ? sturdy(run) : "guard", kind = small(run);
        for (let r = 0; r < rows; r++) {
            for (let i = 0; i < 7; i++) if (i < hole || i > hole + 1) run._spawn(r ? kind : front, (i - 3) * 0.9, r * 1.25, { loose: 9 });
        }
        for (let i = 0; i < many(run, 8); i++) run._spawn(kind, run.between(-2.6, 2.6), 5 + run.rng() * 4);
    } },
    // Marked on the ground, then straight through whatever stands there.
    stampede: { from: 4, go(run) {
        const lanes = run.level > 8 ? [run.between(-2.2, -0.8), run.between(0.8, 2.2)] : [run.between(-2, 2)];
        for (const x of lanes) {
            run.lanes.push({ x, wide: 1.7, left: 3.6 });
            for (let i = 0; i < many(run, 16); i++) run._spawn("mail", x + ((i % 3) - 1) * 0.55, 9 + Math.floor(i / 3) * 1.1, { loose: 9, straight: true, fast: 7 });
        }
        run.on("warn");
    } },
    // No shape at all, just a great many.
    flood: { from: 5, go(run) {
        const kind = small(run);
        for (let i = 0; i < many(run, 40); i++) run._spawn(kind, run.between(-2.75, 2.75), run.rng() * 11);
    } },
    // One beaten makes two: slow, strong shots are the wrong tool.
    burst: { from: 6, go(run) {
        for (let i = 0; i < many(run, 11); i++) run._spawn("popup", ((i % 4) - 1.5) * 1.15, Math.floor(i / 4) * 1.4);
    } },
    // It stays back and calls more, until somebody sees to it.
    caller: { from: 7, go(run) {
        run._spawn("tv", run.between(-1.4, 1.4), 0, { caller: 5, call: small(run), next: 0.4 });
        for (let i = 0; i < many(run, 12); i++) run._spawn(small(run), run.between(-2.6, 2.6), run.rng() * 5);
    } },
    // Two rows of those that shoot, with company running ahead of them.
    battery: { from: 6, go(run) {
        for (let i = 0; i < Math.min(6, 3 + Math.floor(run.level / 5)); i++) run._spawn("drone", ((i % 3) - 1) * 2.1, 3 + Math.floor(i / 3) * 3);
        for (let i = 0; i < many(run, 14); i++) run._spawn(small(run), run.between(-2.6, 2.6), run.rng() * 5);
    } },
    // Few, and each of them takes a lot of shooting.
    giants: { from: 4, go(run) {
        const n = Math.min(4, 1 + Math.floor(run.level / 4));
        for (let i = 0; i < n; i++) run._spawn("tv", n === 1 ? run.between(-1, 1) : -1.9 + (3.8 * i) / (n - 1), i * 1.6);
        for (let i = 0; i < many(run, 8); i++) run._spawn(small(run), run.between(-2.6, 2.6), 3 + run.rng() * 5);
    } },
};

/** The next swarm: never the same shape twice running. */
export function swarm(run) {
    shape(run);
    // Something sturdier with it as the levels go up.
    if (run.level > 4) for (let i = 0; i < (run.level > 8 ? 4 : 2); i++) run._spawn(sturdy(run), run.between(-2.3, 2.3), 4 + i * 2.5);
}

function shape(run) {
    const open = Object.keys(SHAPES).filter((s) => SHAPES[s].from <= run.level && s !== run.shape);
    // The first level has only its bells, however many.
    run.shape = open.length ? run.pick(open) : "flood";
    SHAPES[run.shape].go(run);
}

const WAY = 7, MEET = -33;

/** Two weapons to choose from, and what they are for behind them, in time: each
 *  kind so far back that it gets to where they can shoot it just as a weapon is
 *  taken, however fast it is. */
export function supply(run) {
    const from = run.enemies.length;
    shape(run);
    // Somewhat more than a swarm: this is what the weapon is there for.
    const crowd = run.crowd;
    run.crowd *= 0.5;
    if (run.level > 2 && ["pincer", "flood", "burst"].includes(run.shape)) SHAPES[run.shape].go(run);
    run.crowd = crowd;
    const until = -FAR / (WAY * run.tempo * 1.05), swift = TRAITS[run.trait]?.speed || 1;
    for (const e of run.enemies.slice(from)) e.z += MEET - FAR - (WAY + KINDS[e.kind].speed * swift) * run.tempo * until - (e.fast || 0) * until;
    for (const l of run.lanes) if (l.left >= 3.6) l.left = until + 3;
    pads(run, run.shape);
}

// -- gates ----------------------------------------------------------------------

// What a volley right on a gate does to its number: a share of the squad, so
// that it moves as fast to the eye with ten as with a hundred, and faster while
// it is still below nothing.
const STEP = 0.034, BELOW = 0.9, ABOVE = 0.4;

/** Two gates side by side. */
export function gates(run) {
    const r = run.rng, sq = run.squad, part = (from, to) => Math.max(1, Math.round(sq * run.between(from, to)));
    const open = Object.keys(TROOPS).filter((t) => TROOPS[t].from <= run.level && run.troops[t] < TROOP_MAX);
    const plus = () => ({ n: 2 + part(0.02, 0.1) });
    const minus = (k = 1) => ({ n: -(3 + part(0.16 * k, 0.34 * k)) });
    const troop = () => (open.length ? { troop: run.pick(open), n: 1 } : plus());
    const pair = run.pick(run.level === 1 ? [
        () => [plus(), minus(0.6)],
        () => [{ n: 1 }, { n: 4 }],
    ] : [
        // One is good already and hardly grows; the other could be more.
        () => [plus(), minus()],
        () => [plus(), minus()],
        // Which of the two to save?
        () => [minus(0.8), minus(1.3)],
        () => [troop(), minus()],
        () => [troop(), plus()],
        () => [{ times: sq < 14 ? 1.5 : 1.25 }, minus(0.7)],
        // Somebody good, for a price.
        () => (open.length ? [{ ...troop(), cost: part(0.18, 0.24) }, { n: 1 }] : [plus(), minus()]),
    ])();
    if (r() < 0.5) pair.reverse();
    const id = run.time;
    pair.forEach((g, i) => run.gates.push({ ...g, id, x: i ? LANE / 2 : -LANE / 2, z: FAR, shot: 0, flash: 0,
        // As far as it goes, and where it started from, for the page to show.
        most: Math.max(8, Math.max(0, g.n || 0) + Math.round(sq * 0.3)), from: g.n }));
}

/** One bolt on a gate, `share` of a volley. */
export function shootGate(run, g, share) {
    g.flash = 1;
    if (g.n >= g.most) return;
    g.shot += share * Math.max(1, run.squad * STEP) * (g.n < 0 ? BELOW : ABOVE);
    const by = Math.floor(g.shot);
    if (!by) return;
    g.shot -= by;
    const before = g.n;
    g.n = Math.min(g.most, g.n + by);
    run.on("gateUp", { gate: g, x: g.x, z: g.z, by, flipped: before < 0 && g.n >= 0, full: g.n >= g.most });
}

// -- forks ----------------------------------------------------------------------

const LONG = 38;

/** The way splits: two signs far off, then a rail down the middle and only the
 *  side they are on. The other one is gone once they are in. */
export function startFork(run) {
    const open = Object.keys(FORKS).filter((f) => FORKS[f].from <= run.level);
    let a, b;
    // Never two that ask for the same nerve, nor the pair they just had.
    do { a = run.pick(open); b = run.pick(open); } while (FORKS[a].skulls === FORKS[b].skulls || [a, b].sort().join() === run.forked);
    run.forked = [a, b].sort().join();
    run.fork = { z: FAR, sides: [a, b], on: 0, slams: [], elite: null };
    [a, b].forEach((what, i) => FILL[what](run, i ? 1 : -1));
    run.on("fork", run.fork);
}

/** What waits on a side, asleep until they turn in there. */
const FILL = {
    nest(run, side) {
        const kind = small(run);
        for (let i = 0; i < many(run, 28); i++) run._spawn(kind, side * (0.75 + (i % 4) * 0.62), 13 + Math.floor(i / 4) * 1.5, { asleep: side });
        run.chests.push({ ...chest(run, 0.8), x: side * 1.6, z: FAR - 12, gift: "copies", n: 7 + Math.round(run.squad * 0.14), asleep: side });
    },
    rest(run, side) {
        const few = run.squad < run.best * 0.4;
        run.drops.push({ x: side * 1.55, z: FAR - 22, what: "copies", n: (3 + Math.floor(run.level / 2)) * (few ? 2 : 1), seed: 0, asleep: side });
    },
    throne(run, side) {
        run.fork.elite = run._spawn(sturdy(run), side * 1.6, 20, { elite: true, asleep: side });
        for (let i = 0; i < many(run, 7); i++) run._spawn(small(run), side * run.between(0.8, 2.5), 16 + run.rng() * 9, { asleep: side });
    },
    armoury(run, side) {
        run.chests.push({ ...chest(run, 2.6), x: side * 1.55, z: FAR - 24, gift: "frenzy", n: 10, toll: 0.12, asleep: side });
    },
    spikes(run, side) {
        for (let i = 0; i < 4; i++) {
            const x = side * (i % 2 ? 2.35 : 0.95);
            run.fork.slams.push({ at: 0.35 + i * 1.05, x });
            for (const s of [0, 1.1]) run.drops.push({ x: side * (i % 2 ? 0.95 : 2.35), z: FAR - 9 - i * 7.4 - s, what: "coins", n: 4 + run.level, seed: i, asleep: side });
        }
    },
};

export const chest = (run, tough = 1) => {
    const hp = 24 * run.toughness * tough;
    return { x: run.between(-2, 2), z: FAR, hp, max: hp, gift: run.pick(["copies", "frenzy", "charge", "coins"]), n: 4 + Math.round(run.squad * 0.08), flash: 0 };
};

export function forkTick(run, dt) {
    const f = run.fork;
    f.z += run.way * dt;
    if (!f.on) {
        if (f.z < -2) return;
        // In: from here on there is only this side.
        f.on = run.x < 0 ? -1 : 1;
        const mine = (o) => !o.asleep || o.asleep === f.on;
        for (const list of ["enemies", "chests", "drops"]) {
            run[list] = run[list].filter(mine);
            for (const o of run[list]) if (o.asleep) { o.asleep = 0; o.lane = f.on; }
        }
        f.what = f.sides[f.on < 0 ? 0 : 1];
        f.time = 0;
        run.on("forked", f);
    }
    f.time += dt * run.tempo;
    if (f.what === "spikes") for (const s of f.slams) if (!s.done && f.time > s.at) { s.done = true; run.zone(s.x, 0.62, 1 / run.tempo, { share: 0.16 }); }
    if (f.elite && f.what === "throne" && f.elite.hp <= 0 && !f.paid) {
        f.paid = true;
        run.rare = true;
        run.bonus = true;
    }
    if (f.z < LONG) return;
    for (const list of ["enemies", "chests", "drops"]) for (const o of run[list]) o.lane = 0;
    run.fork = null;
}

/** How far across they can go: on one side of the rail while they are in. */
export const lane = (run) => {
    const on = run.fork?.on, edge = LANE - 0.35;
    return on ? (on < 0 ? [-edge, -0.75] : [0.75, edge]) : [-edge, edge];
};

/** Where something may be: on its own side of the rail. */
export const keep = (o, x) => (o.lane ? o.lane * clamp(x * o.lane, 0.5, LANE - 0.3) : clamp(x, -LANE + 0.3, LANE - 0.3));
