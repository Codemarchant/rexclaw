// Heart Rush's special weapons: two lie on the way ahead of something big that
// can already be seen coming, one is picked up and works for some seconds, on
// top of the usual shots. Which is right depends on what comes (WAVES in
// rush_data.js). Works on the run in rush.js, which owns all there is.
import { FORTS, KINDS, WAVES, WEAPONS } from "./rush_data";
import { hurtBoss } from "./rush_battles";

const LANE = 3.1, FAR = -46;

/** Two of them side by side: one that is right for `wave`, one that hardly helps. */
export function pads(run, wave) {
    const [good, poor] = WAVES[wave], one = run.pick(good), other = run.pick(poor);
    const pair = run.rng() < 0.5 ? [one, other] : [other, one];
    pair.forEach((what, i) => run.pads.push({ what, x: i ? LANE / 2 : -LANE / 2, z: FAR, good: what === one, wave }));
    run.on("pads", { wave, pair });
}

export function take(run, what) {
    const seconds = WEAPONS[what].seconds * (1 + 0.3 * run.powers.ammo) * (run.powers.magnet ? 1.5 : 1);
    run.weapon = { what, left: seconds, full: seconds, next: 0 };
    run.on("weapon", { what });
}

/** How far the flames reach, and how wide they are there. */
export const HOSE = 13;
export const hoseWidth = (run, z) => run.radius * 0.7 + 0.35 + (run.front - z) * 0.13;
export const LANCE = 0.55;        // half its width
const COLD = 17;                  // how far off the cold is felt
export const QUIET = 2.6;         // how far ahead shots are stopped

/** Whether the cold has got to it. */
export const cold = (run, e) => run.weapon?.what === "chill" && e.z > -COLD;

export function weaponTick(run, dt) {
    const w = run.weapon;
    if (!w) return;
    w.left -= dt;
    if (w.left <= 0) { run.weapon = null; run.on("weaponOver", w); return; }
    w.next -= dt;
    USE[w.what](run, w, dt);
}

const live = (run) => run.enemies.filter((e) => run.near(e));
/** Everything there is to hit: `test` picks, `by` for each, forts and chests too. */
function hit(run, by, test) {
    for (const e of live(run)) if (test(e)) run._hurt(e, by);
    for (const f of run.forts) if (f.hp > 0 && test(f)) run._hurtFort(f, by);
    for (const c of run.chests) if (c.hp > 0 && run.near(c) && test({ ...c, r: 0.7 })) run._hurtChest(c, by);
    if (run.boss && test(run.boss)) hurtBoss(run, by);
}

const USE = {
    hose(run, w, dt) {
        hit(run, run.dps * 0.75 * dt, (o) => o.z > run.front - HOSE && o.z < run.front + 1 && Math.abs(o.x - run.x) < hoseWidth(run, o.z) + o.r);
        if (w.next <= 0) { w.next = 0.5; run.on("flames"); }
    },
    lance(run, w) {
        if (w.next > 0) return;
        w.next = 0.5;
        hit(run, run.dps * 0.6, (o) => o.z < run.front + 0.5 && Math.abs(o.x - run.x) < LANCE + o.r);
        run.on("lance", { x: run.x, z: run.front });
    },
    cannon(run, w) {
        if (w.next > 0) return;
        // Where most of them stand together.
        const all = [...live(run), ...run.forts.filter((f) => f.hp > 0)].filter((o) => o.z < run.front - 1.5), some = all.filter((_, i) => i % Math.ceil(all.length / 24) === 0);
        let at = run.boss?.here ? run.boss : null, most = 0;
        for (const o of some) {
            const n = all.reduce((sum, p) => sum + (Math.hypot(p.x - o.x, p.z - o.z) < 2.4 ? (FORTS[p.kind]?.every ? 3 : 1) : 0), 0);
            if (n > most) { most = n; at = o; }
        }
        if (!at) return;
        w.next = 0.65;
        const late = 0.4, speed = at.kind in KINDS && !at.slot ? Math.max(run.way, 4.5) + KINDS[at.kind].speed : 0;
        run.stars.push({ x: at.x, z: Math.min(run.front - 1, at.z + speed * late), left: late, reach: 2.3 * run.area, hurt: run.dps * 0.65, bomb: true, party: true, from: run.x });
        run.on("cannon");
    },
    gatling(run, w) {
        if (w.next > 0) return;
        w.next = 0.05;
        const at = run.boss?.here ? run.boss : [...live(run), ...run.forts.filter((f) => f.hp > 0)].reduce((a, b) => (!a || b.hp > a.hp ? b : a), null);
        if (!at) return;
        const side = (w.side = -(w.side || 1)), x = run.x + side * run.radius * 0.6, z = run.front, away = Math.max(1, z - at.z);
        // Straight to it, whatever stands in between.
        run.bolts.push({ x, z, vx: ((at.x - x) / away) * 44, hurt: run.dps * (at === run.boss ? 1.8 : 6) * 0.05, left: 0, share: 0, hit: null, aimed: true, only: at });
        run.on("shot");
    },
    chill(run, w) { if (w.next <= 0) { w.next = 1.4; run.on("cold"); } },
    quiet(run) {
        for (const o of run.orbs) {
            if (o.gone || o.good || o.z < run.front - QUIET || Math.abs(o.x - run.x) > run.radius + 1.1) continue;
            o.gone = true;
            const at = run.nearest(o);
            if (at) {
                run.bolts.push({ x: o.x, z: o.z, vx: ((at.x - o.x) / Math.max(1, o.z - at.z)) * 44, hurt: run.dps * 0.5, left: 2, share: 0, hit: null, aimed: true, back: true });
            }
            run.on("bounced", o);
        }
    },
};

/** What a hit from something running into them comes down to. */
export const soften = (run) => (run.weapon?.what === "quiet" ? 0.4 : 1);
