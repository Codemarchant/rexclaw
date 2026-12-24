// What the companion does with the Christmas toys (catalog.js, the tray's
// December tab): the tree trimmed a bauble a day, the snow globe that snows
// on the room, a present shaken and guessed at, a cracker pulled by the two
// of you, a gingerbread person that won't be eaten. The routines work like
// the rest (brains.js, which sends them here), on either stage's body.

import { _t } from "../../lib/i18n";
import { TOYS, TREE_BAUBLES, GIFTS, baublesUp } from "./catalog";
import { CLIP, GRAB_MS, EAT_REACH_MS, cameBy, fetchToy, frameWith, sized, startNote } from "./brains";
import { add, flatDist, len, norm, scale, sub, v3 } from "./physics";
import { presentsTime } from "../roam_seasons";
import { toySfx } from "./sfx";

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const now = () => performance.now();

// The moments in the clips (as authored, build_roam_motions.py): the bauble
// let go of on its branch, the globe going into its first swing.
const HANG_MS = 1100;
const SWING_MS = 450;
// A bauble's last bit of the way, from their fingers to its branch.
const HANG_FLY_MS = 380;
// A cracker: how long they hold an end out to be taken, how long they pull
// before giving it a yank themselves, and how long the paper crown stays on
// (all by eye).
const INVITE_MS = 9000;
const PULL_MS = 3500;
const CROWN_MS = 90000;
// A gingerbread person's getaway: the hop down, how long it runs before
// it's puffed out, and when they give up on it (by eye).
const HOP_MS = 450;
const PUFFED_MS = 4500;
const CHASE_MS = 11000;

const CROWNS = ["#dc2626", "#16a34a", "#eab308", "#7c3aed", "#2563eb"];

/** The jokes in the crackers: [question, answer]. */
const jokes = () => [
    [_t("How does a kraken win at crackers?"), _t("It pulls four at once.")],
    [_t("Why did the snowman leave the party early?"), _t("He was starting to feel like a puddle.")],
    [_t("What do you call a reindeer who won't ask for directions?"), _t("Lost. Eight times.")],
    [_t("What's a seagull's favourite carol?"), _t("Any with chips in the chorus.")],
    [_t("What happens if you shake a snow globe on a Monday?"), _t("Same Monday, but pretty.")],
];

/** Set down on the floor again, not dropped. */
async function putDown(body, toy, ctx) {
    if (toy.heldBy !== "companion") return;
    const clip = body.play(sized(toy, "pickup"), ctx, { maxMs: 2200 });
    await body.wait(GRAB_MS.pickup, ctx);
    body.letGo(toy, v3());
    await clip.catch(() => {});
}

// ── the tree ──────────────────────────────────────────────────────────────

/** The tree lit up: over to it, today's bauble hung, and a good look. */
export async function trimTree(body, tree, ctx, why) {
    const st = body.stage;
    const n = baublesUp(tree), today = tree.baubles == null && n < TREE_BAUBLES.length;
    const doing = !today ? "You're going over to admire it."
        : n + 1 === TREE_BAUBLES.length ? "You're going over to hang the last bauble on it."
            : `You're going over to hang today's bauble on it: ${n + 1} of ${TREE_BAUBLES.length}.`;
    startNote(body, why, why === "idle" ? `You've wandered over to the Christmas tree. ${doing}` : `${cameBy(tree, why)} ${doing}`, today ? 14000 : 9000);
    const ok = await body.goTo(tree.p, ctx, { gap: tree.radius + 0.42 });
    if (!tree.alive || !tree.on || (!ok && flatDist(tree.p, body.pos()) > 2.5)) return;
    frameWith(body, tree, 1.85);
    body.face(tree.p);
    body.emotion("happy");
    if (today) {
        const b = TREE_BAUBLES[n];
        const spot = () => st.baubleSpot(tree, b);
        const ball = st.add(TOYS.bauble, body.hand("right"), v3(), { tint: b.color });
        try {
            body.hold(ball, "right");
            body.lookAt(spot(), 2000);
            const clip = body.play(CLIP.hangUp, ctx, { maxMs: 2800 });
            await body.wait(HANG_MS, ctx);
            if (!tree.alive) return;
            // Off their fingers and onto its branch.
            ball.heldBy = null;
            ball.holder = null;
            ball.hovering = true;
            const from = { ...ball.p }, t0 = now();
            for (let s = 0; s < 1;) {
                await body.wait(16, ctx);
                s = Math.min(1, (now() - t0) / HANG_FLY_MS);
                const e = s * s * (3 - 2 * s);
                ball.p = add(add(from, scale(sub(spot(), from), e)), v3(0, 0.06 * Math.sin(Math.PI * s), 0));
            }
            tree.baubles = n + 1;
            st.onTrim?.(tree);
            toySfx.tinkle();
            body.fx("sparkle", spot());
            await clip.catch(() => {});
        } finally {
            ball.remove();
        }
        body.say(n + 1 === TREE_BAUBLES.length ? pick([_t("that's the last one!"), _t("all done!")]) : pick([_t("perfect spot"), _t("today's bauble!")]), 1800);
    }
    await body.play(CLIP.peerIn, ctx, { loop: true });
    const glow = add(tree.p, v3(0, 0.75, 0));
    body.lookAt(glow, 2000);
    if (!today) body.say(pick([_t("so pretty…"), _t("it smells like Christmas"), _t("look at it glow")]), 1700);
    const until = now() + rand(5000, 8000);
    while (now() < until && tree.alive && tree.on) {
        await body.wait(1500, ctx);
        body.lookAt(add(glow, v3(0, rand(-0.4, 0.4), 0)), 1500);
    }
    body.rest();
}

// ── the snow globe ────────────────────────────────────────────────────────

/** Snow in here: face up into it, a flake caught on the tongue. */
async function enjoySnow(body, ctx) {
    body.lookAt(add(body.head(), add(body.facing(), v3(0, 1.6, 0))), 3000);
    body.emotion("happy");
    await body.play(CLIP.stargaze, ctx, { loop: true });
    await body.wait(1400, ctx);
    body.openMouth({ aa: 0.55 }, 1600);
    await body.wait(1900, ctx);
    body.say(pick([_t("got one!"), _t("cold!"), _t("snow day!")]), 1500);
    await body.play(CLIP.spin, ctx, { maxMs: 3200 });
}

/** Theirs to shake: it snows for real. */
export async function shakeGlobe(body, toy, ctx, why) {
    if (why === "shaken") {
        body.emotion("surprised");
        startNote(body, why, "The user just shook the snow globe, and now it's really snowing, right here, all round you. It's settling on everything.");
        body.say(pick([_t("it's snowing!!"), _t("wait, in here?!")]), 1800);
        await enjoySnow(body, ctx);
        body.rest();
        return;
    }
    if (why === "offer") body.take(toy, "both");
    if (toy.heldBy !== "companion" && !(await fetchToy(body, toy, ctx))) return;
    toy.grip = "both";
    startNote(body, why, `${cameBy(toy, why)} You're about to give it a good shake, and then it will really snow, right here.`, 12000);
    body.faceUser();
    body.lookAt(toy.p, 1500);
    await body.play(CLIP.shake, ctx, { loop: true });
    await body.wait(SWING_MS, ctx);
    body.stage.shakeGlobe(toy, "companion");
    await body.wait(1500, ctx);
    body.emotion("surprised");
    await body.play(sized(toy, "hold"), ctx, { loop: true });
    body.say(pick([_t("it's snowing!!"), _t("it works!!")]), 1700);
    await body.wait(1100, ctx);
    await putDown(body, toy, ctx);
    await enjoySnow(body, ctx);
    body.rest();
}

// ── the present ───────────────────────────────────────────────────────────

/** Before Christmas Eve's evening: picked up, shaken by the ear, guessed at
 *  and put back. After it: opened. The user can open it any time (a
 *  click: `gift`, what jumped out). */
export async function unwrapOrGuess(body, toy, ctx, why, gift) {
    const st = body.stage;
    if (why === "opened") {
        body.lookAt(toy.p, 1500);
        body.emotion("surprised");
        startNote(body, why, `The user just opened the mystery present, and ${gift.def.note} jumped out of it.`);
        body.say(pick([_t("oh!! look!"), _t("no way!!")]), 1600);
        await body.play(CLIP.surprised, ctx, { maxMs: 1500 });
        body.emotion("happy");
        await body.play(CLIP.clap, ctx, { maxMs: 2200 });
        return;
    }
    if (toy.opened) return;
    if (presentsTime()) {
        startNote(body, why, `${cameBy(toy, why)} It's time for presents, so you're about to unwrap it.`, 5000);
        if (why === "offer") body.take(toy, "both");
        await putDown(body, toy, ctx);
        const ok = await body.goTo(toy.p, ctx, { gap: body.reach * 0.75 });
        if (!ok || !toy.alive || toy.opened || toy.heldBy) return;
        body.face(toy.p);
        const clip = body.play(CLIP.open, ctx, { maxMs: 2400 });
        await body.wait(700, ctx);
        if (!toy.alive || toy.opened) return;
        const got = st.openPresent(toy, "companion");
        body.emotion("surprised");
        await clip.catch(() => {});
        body.fx("hearts", body.head());
        body.say(pick([_t("I love it!!"), _t("just what I wanted!")]), 1800);
        body.emotion("happy");
        body.note(`You unwrapped the present, and ${got.def.note} jumped out.`, { surprise: true });
        await body.play(CLIP.jump, ctx, { maxMs: 2000 });
        return;
    }
    if (why === "offer") body.take(toy, "both");
    if (toy.heldBy !== "companion" && !(await fetchToy(body, toy, ctx))) return;
    toy.guessed = true;
    startNote(body, why, `${cameBy(toy, why)} It isn't time to open presents yet, so you're shaking it by your ear to guess what's in it. It feels and sounds like ${GIFTS[toy.gift]}. Make a guess out loud, but you don't know for sure.`, 9000);
    body.faceUser();
    await body.play(CLIP.shakeEar, ctx, { loop: true });
    for (let i = 0; i < 2; i++) {
        await body.wait(200, ctx);
        toySfx.rattle();
        await body.wait(2200, ctx);
    }
    await body.play(sized(toy, "hold"), ctx, { loop: true });
    body.say(pick([_t("is it… a boat?"), _t("I think it moved"), _t("just a tiny peek…?"), _t("socks. it's socks.")]), 2000);
    await body.wait(2000, ctx);
    await putDown(body, toy, ctx);
    body.rest();
}

// ── the cracker ───────────────────────────────────────────────────────────

/** A cracker takes two: the user holds one end out to them ("offer"), or
 *  they hold theirs out to the user. With nobody on the other end, they
 *  win it all by themselves. */
export async function pullCracker(body, toy, ctx, why) {
    const st = body.stage;
    if (why !== "offer") {
        if (toy.heldBy !== "companion" && !(await fetchToy(body, toy, ctx, "right"))) return;
        startNote(body, why, `${cameBy(toy, why)} It takes two to pull one, so you're holding an end out for the user to grab.`);
        body.faceUser();
        await body.play(sized(toy, "hold"), ctx, { loop: true });
        await body.wait(350, ctx);
        // Held by its end, the rest of it out to their side.
        toy.grip = "right";
        const out = sub(body.hand("right"), body.chest());
        const side = norm({ x: out.x || 0.01, y: 0, z: out.z });
        toy.along = st.dims === 2 ? side : norm(add(scale(side, 0.9), scale(body.facing(), 0.4)));
        toy.inviting = true;
        try {
            body.emotion("happy");
            body.say(pick([_t("grab the other end!"), _t("pull it with me!")]), 2600);
            const until = now() + INVITE_MS;
            while (toy.alive && toy.heldBy === "companion" && now() < until) await body.wait(40, ctx);
        } finally {
            toy.inviting = false;
        }
        if (!toy.alive) return;
    }
    const together = toy.heldBy === "user";
    if (together) {
        if (st.drag) st.drag.offered = true;
        st.takeEnd(toy, () => body.hand("right"));
        const pulling = toy.pulling;
        try {
            if (why === "offer") startNote(body, why, `The user just held ${toy.def.note} out to you and you've grabbed the other end. You're both about to pull.`, 4000);
            body.emotion("happy");
            body.lookAt(toy.p, 1500);
            body.say(pick([_t("ready… pull!"), _t("three, two, one…")]), 1400);
            await body.play(CLIP.tug, ctx, { loop: true });
            const t0 = now();
            let creak = 0;
            while (toy.alive && !pulling.snap && now() - t0 < PULL_MS) {
                if (now() - creak > 420) { creak = now(); toySfx.creak(); }
                await body.wait(40, ctx);
            }
        } finally {
            toy.pulling = null;
            // (Let go of before it went: down it falls, if they were cut
            // short.)
            if (toy.alive && !toy.heldBy) { toy.hovering = false; toy.wake(); }
        }
    } else {
        // An end in each hand.
        toy.grip = "both";
        toy.along = null;
        body.say(_t("fine, I'll pull both ends"), 1800);
        await body.wait(1500, ctx);
        toySfx.creak();
        await body.wait(400, ctx);
    }
    if (!toy.alive) return;
    const p = { ...toy.p };
    if (st.drag?.toy === toy) { st.drag = null; st._endDrag?.(); }
    toy.remove();
    toySfx.bang();
    body.fx("comic", _t("BANG!"), p);
    body.fx("confetti", p);
    body.emotion("surprised");
    await body.play(CLIP.surprised, ctx, { maxMs: 1200 });
    body.wear?.("partyhat", CROWN_MS, pick(CROWNS));
    body.emotion("happy");
    body.faceUser();
    body.say(together ? pick([_t("we did it!"), _t("I get the crown!")]) : _t("I win!"), 1500);
    const [q, a] = pick(jokes());
    body.note(`The cracker went BANG. You've put on the paper crown from inside it, and there's a joke on a slip of paper: "${q}" "${a}" Read it to the user.`, { respond: true });
    await body.wait(1100, ctx);
    const reading = body.play(CLIP.read, ctx, { loop: true });
    await reading;
    body.fx("slip", body.hand("right"), { q, a });
    await body.wait(4600, ctx);
    await body.play(CLIP.clap, ctx, { maxMs: 1800 });
    body.rest();
}

// ── the gingerbread person ────────────────────────────────────────────────

/** At their mouth, it's off: out of their hands, down and away, with them
 *  after it. True once it's back in their hands (and will stay there). */
export async function runaway(body, toy, ctx) {
    const st = body.stage, r = toy.radius;
    body.play(CLIP.eat, ctx, { loop: true });
    await body.wait(EAT_REACH_MS, ctx);
    body.openMouth({ aa: 0.6 }, 700);
    await body.wait(300, ctx);
    if (toy.heldBy !== "companion") return false;
    try {
        toy.heldBy = null;
        toy.holder = null;
        toy.v = v3();
        toy.surf = null;
        toy.hovering = true;
        toySfx.giggle();
        body.emotion("surprised");
        const from = { ...toy.p }, side = Math.random() < 0.5 ? -1 : 1, f = body.facing();
        const dir = st.dims === 2 ? v3(side, 0, 0) : norm(v3(f.x * 0.5 + f.z * side, 0, f.z * 0.5 - f.x * side));
        const to = { ...add(from, scale(dir, 0.6)), y: body.pos().y + r };
        const mine = () => toy.alive && !toy.heldBy;
        const t0 = now();
        for (let s = 0; s < 1 && mine();) {
            await body.wait(16, ctx);
            s = Math.min(1, (now() - t0) / HOP_MS);
            if (mine()) toy.p = add(add(from, scale(sub(to, from), s)), v3(0, 0.22 * Math.sin(Math.PI * s), 0));
        }
        if (!mine()) return false;
        st.footing?.(toy);
        toy.flee = { from: () => body.pos(), home: body.pos(), speed: toy.def.food.runs, dir, t: 0, turn: 0.6, cornered: false };
        body.fx("comic", _t("can't catch me!"), toy.p);
        body.note("The gingerbread person just jumped out of your hands and ran off, giggling. You're chasing it.", { surprise: true });
        body.say(pick([_t("HEY!!"), _t("come back here!")]), 1500);
        await body.play(CLIP.surprised, ctx, { maxMs: 700 });
        const t1 = now();
        let puffed = false;
        while (mine() && now() - t1 < CHASE_MS) {
            if (!puffed && now() - t1 > PUFFED_MS) {
                puffed = true;
                toy.flee.speed *= 0.25;
                body.fx("comic", _t("*puff* *puff*"), toy.p);
            }
            await body.goTo(toy.p, ctx, { gap: body.reach * 0.5, run: true, chase: () => (mine() ? toy.p : null) });
            if (flatDist(body.pos(), toy.p) < body.reach * 0.95) break;
            await body.wait(80, ctx);
        }
        if (!mine()) return false;
        if (len(sub(body.pos(), toy.p)) > body.reach * 1.5) {
            // Clean away. It can have this one.
            toy.refused = true;
            body.say(pick([_t("okay, you win"), _t("…it's faster than me")]), 1800);
            return false;
        }
        toy.flee = null;
        body.face(toy.p);
        body.lookAt(toy.p, 1200);
        const clip = body.play(sized(toy, "pickup"), ctx, { maxMs: 2200 });
        await body.wait(GRAB_MS.pickup, ctx);
        if (!mine()) return false;
        body.hold(toy, "both");
        toy.tame = true;
        body.emotion("happy");
        body.say(_t("gotcha!"), 1300);
        await clip.catch(() => {});
        body.faceUser();
        return true;
    } finally {
        toy.flee = null;
        if (toy.alive && !toy.heldBy) { toy.hovering = false; toy.wake(); }
    }
}
