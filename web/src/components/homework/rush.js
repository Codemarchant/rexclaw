// The rules of Heart Rush, without any drawing: a companion and light copies of
// them run up a skyway, shooting straight ahead, while the player steers. Gates
// change how many they are and who joins them, hearts from what they beat add
// up to powers, and every fifth level ends in a boss. Reaching the goal level
// wins the homework; the run goes on from there for as long as it lasts.
//
// Metres and seconds; the way runs towards -z, the runners stand at z = 0 and
// everything else comes to them. rush_data.js has the tables, rush_waves.js the
// swarms, gates and forks, rush_battles.js the sieges and the bosses, and
// rush_view.js draws it.
import { ACTIVES, ACTIVE_FULL, ACTIVE_SLOTS, DIFFICULTY, EVOLVED, FORTS, GUARD_SHIELD, KINDS, PASSIVES, PASSIVE_SLOTS, POWERS, RARES,
    TRAITS, TRAITS_FROM, TROOPS, TROOP_MAX, WORLDS, levelInfo, tempo, toughness } from "./rush_data";
import { bossTick, hurtBoss, siegeTick, startBoss, startSiege } from "./rush_battles";
import { chest, forkTick, gates, keep, lane, shootGate, startFork, supply, swarm } from "./rush_waves";
import { cold, pads, soften, take, weaponTick } from "./rush_weapons";

export const LANE = 3.1;          // half the way's width
export const FAR = -46;           // where things come into sight
// As far as their shots get, before the power for more of it. What comes is seen
// long before it can be shot at: with shots up to the horizon it all died there,
// out of harm's way.
const REACH = 28, FARTHER = 3;
// What shoots at them: so many at a time, however many there are, and never
// without a sign of it first.
const SHOOTERS = 3, AIM_SECONDS = 0.55;
export const RUN = 7;             // how fast the way goes by
const STEER = 13;                 // the fastest they move sideways
const BOLT = 44;                  // a shot's speed
const MAX_SQUAD = 150;
const COMBO_SECONDS = 1.6;
const GRACE = 0.9;                // nothing touches them just after a choice
const HORDE_SECONDS = 24;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// How many come at once, and in what order: across, behind each other.
const PACKS = { bell: 24, mail: 16, phone: 6, tv: 1, popup: 8, drone: 3, mug: 6, guard: 4, ghost: 5, moth: 2 };

export class Rush {
    constructor({ difficulty = "normal", goal = 5, favourite = null, rng = Math.random, on = () => {} } = {}) {
        this.rng = rng;
        this.on = on;
        this.goal = goal;
        this.favourite = favourite;
        this.diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
        this.powers = Object.fromEntries(Object.keys(POWERS).map((p) => [p, 0]));
        this.state = "run";     // run | cards | goal | over
        this.mid = false;       // the cards came in the middle of a level
        this.beaten = false;    // the goal has been reached
        this.time = 0;
        this.level = 1;
        this.score = 0;
        this.kills = 0;
        this.coins = 0;         // for other cards, in this run
        this.swaps = 0;         // times they changed the cards since the last level
        this.trait = null;      // what this level's enemies have about them (TRAITS)
        this.coming = null;     // and the next one's
        this.rare = false;      // the next cards have a rare one among them
        this.bonus = false;     // a power won on the way
        this.squad = 8;
        this.best = this.squad;
        this.troops = { guard: 0, medic: 0, bomber: 0, sniper: 0 };
        this.soak = 0;          // hits the guards can still take
        this.x = 0;
        this.want = 0;
        this.way = RUN;         // slower in a boss fight, still in a siege
        this.charge = 0;        // the special move, 0 to 100
        this.hearts = 0;        // towards the next power
        this.rank = 0;          // powers won that way
        this.picks = 0;         // choices waiting
        this.combo = 0;
        this.comboLeft = 0;
        this.wave = null;       // the special move rolling up the way
        this.beam = 0;          // seconds of heart beam left
        this.frenzy = 0;        // seconds of double fire
        this.weapon = null;     // the special weapon they hold: {what, left, full}
        this.slowed = 0;        // seconds the enemies crawl
        this.cover = 0;         // seconds nothing can touch them
        this.coverUsed = false;
        this.timers = { fire: 0, rocket: 1, frost: 4, shield: 0, orbit: 0, buddy: 0, meteor: 2, beam: 3, thunder: 1, medic: 7, bomber: 2, sniper: 1 };
        this._clear();
        if (favourite in ACTIVES || favourite in PASSIVES) this.powers[favourite] = 1;
    }

    /** Off they go. Apart from the constructor, so that whoever listens has it. */
    begin() { this._startLevel(); }

    _clear() {
        for (const list of ["enemies", "bolts", "rockets", "stars", "orbs", "gates", "chests", "drops", "zones", "forts", "raiders", "lanes", "pads"]) this[list] = [];
        this.boss = null;
        this.siege = null;
        this.horde = null;
        this.fork = null;
    }

    // -- what the player and the companion can do ---------------------------

    /** Where to run, across the way. They stand still while a choice is open. */
    steer(x) { if (this.state === "run") this.want = clamp(x, -LANE + 0.35, LANE - 0.35); }

    get specialReady() { return this.charge >= 100 && !this.wave && this.state === "run"; }

    /** The companion's special move: a wall of hearts up the whole way. */
    special() {
        if (!this.specialReady) return false;
        this.charge = 0;
        this.wave = { z: 0, power: this.dps * 3 };
        this.zones = [];
        this.on("special");
        return true;
    }

    /** Nothing gets through for a few seconds; the companion's to give, once a level. */
    protect() {
        if (this.state !== "run" || this.coverUsed) return false;
        this.coverUsed = true;
        this.cover = 5;
        this.on("cover");
        return true;
    }

    get raidReady() { return this.state === "run" && !!this.siege?.here && this.siege.raid <= 0 && this.squad >= 5; }

    /** In a siege: a third of the copies run in, and the fortress shoots at them instead. */
    raid() {
        if (!this.raidReady) return false;
        const n = Math.min(24, Math.ceil(this.squad / 3));
        this.squad -= n;
        this.siege.raid = 9;
        for (let i = 0; i < n; i++) {
            this.raiders.push({ x: this.x + (this.rng() * 2 - 1) * this.radius, z: this.front - this.rng(), hp: 2, at: null, seed: this.rng() * 6, late: i * 0.04 });
        }
        this.on("raid", { n });
        return true;
    }

    /** One of the powers on offer. */
    choose(i) {
        const power = this.state === "cards" ? this.offer[i] : null;
        if (!power) return false;
        const theirs = i === this.theirs;
        this._gain(power);
        if (theirs) this._add(3);
        this.on("chose", { power, theirs, level: this.powers[power], evolved: this.powers[power] === EVOLVED && power in ACTIVES });
        this.picks -= 1;
        if (this.picks > 0) { this._deal(this.mid); return true; }
        this.state = "run";
        this.want = this.x;
        this.cover = Math.max(this.cover, GRACE);
        if (!this.mid) { this.level += 1; this._startLevel(); }
        return true;
    }

    get swapPrice() { return 20 * (this.swaps + 1); }

    /** Three other cards, for coins. */
    swap() {
        if (this.state !== "cards" || this.coins < this.swapPrice) return false;
        this.coins -= this.swapPrice;
        this.swaps += 1;
        this._deal(this.mid);
        return true;
    }

    get morePrice() { return 60 + 15 * this.level; }

    /** One more card than they had coming, once between two levels. */
    more() {
        if (this.state !== "cards" || this.moreUsed || this.coins < this.morePrice) return false;
        this.coins -= this.morePrice;
        this.moreUsed = true;
        this.picks += 1;
        this.on("more");
        return true;
    }

    /** Past the goal: on with the same run. */
    onward() { if (this.state === "goal") this._deal(false); }

    // -- numbers ------------------------------------------------------------

    /** How wide they run. */
    get radius() { return Math.min(1.7, 0.3 + 0.15 * Math.sqrt(this.squad)); }
    /** The foremost of them. */
    get front() { return -(0.45 + this.radius * 1.3); }
    get rate() { return 5.5 * (1 + 0.18 * this.powers.rapid) * (this.frenzy > 0 ? 2 : 1); }
    get volley() { return this.squad ** 0.9 * 0.42 * (1 + 0.25 * this.powers.power) * (this.powers.glass ? 1.6 : 1) * (this.powers.lone ? 2.5 : 1); }
    /** As many as they can be. */
    get room() { return this.powers.lone ? 40 : MAX_SQUAD; }
    get dps() { return this.rate * this.volley; }
    get area() { return 1 + 0.18 * this.powers.reach; }
    get multiplier() { return 1 + Math.min(4, Math.floor(this.combo / 20) * 0.5); }
    get shieldReady() { return this.powers.shield > 0 && this.timers.shield <= 0; }
    get info() { return levelInfo(this.level); }
    get heartsNeeded() { return 90 + 34 * this.rank; }
    has(power) { return this.powers[power] >= EVOLVED; }

    pick(list) { return list[Math.floor(this.rng() * list.length)]; }
    between(a, b) { return a + (b - a) * this.rng(); }
    /** Close enough to be hit, and not on the far side of a fork. */
    near(o) { return o.hp > 0 && !o.asleep && o.z > -this.reach; }
    get reach() { return REACH + FARTHER * this.powers.range; }

    // -- levels -------------------------------------------------------------

    _startLevel() {
        const level = this.level, { kind } = this.info;
        this._clear();
        this.wave = null;
        this.trait = this.coming;
        this.coming = null;
        this.swaps = 0;
        this.moreUsed = false;
        this.ranked = false;
        const trait = TRAITS[this.trait] || {};
        // The first two levels are there to find your feet in, however hard it is.
        const ease = level < 3 ? [0.62, 0.85][level - 1] : 1;
        this.toughness = this.diff.hp * toughness(level) ** this.diff.bend * (trait.hp || 1);
        this.hurt = this.diff.hurt * (1 + 0.06 * (level - 1));
        this.crowd = this.diff.count * ease * Math.min(2.4, 1 + 0.14 * Math.max(0, level - 2)) * (trait.count || 1);
        this.tempo = tempo(level);
        this.coverUsed = false;
        this.timers.shield = 0;
        if (this.powers.recruit) this._add(3 * this.powers.recruit);
        const steps = {
            run: level === 1 ? ["crowd", "gates", "crowd", "chest", "crowd", "gates", "supply"]
                : ["crowd", "swarm", "gates", "elite", "supply", "fork", "chest", "swarm", "gates", "elite", "supply", "crowd"],
            horde: level === 2 ? ["gates", "crowd", "gates", "arms", "horde"] : ["gates", "supply", "crowd", "gates", "arms", "horde"],
            siege: ["crowd", "gates", "supply", "fork", "swarm", "gates", "arms", "siege"],
            boss: ["gates", "supply", "chest", "fork", "swarm", "gates", "crowd", "arms", "boss"],
        }[kind];
        if (kind === "run" && level > 2 && this.rng() < 0.6) steps.splice(7, 0, "pig");
        // (The fortress and the boss come faster than the weapons ahead of them.)
        const gap = { crowd: level < 3 ? 3 : 2.1, swarm: 2.6, gates: 1.6, chest: 1.2, elite: 2, pig: 1, fork: 7.5, supply: 5.2, arms: kind === "horde" ? 0.8 : 4 };
        let at = 0.3;
        this.plan = steps.map((what) => {
            const step = { at, what };
            at += gap[what] || 0;
            return step;
        });
        this.clock = 0;
        this.crowds = 0;
        this.on("level", { level, kind, ...this.info });
    }

    _run({ what }) {
        if (what === "crowd") this._crowd();
        else if (what === "swarm") swarm(this);
        else if (what === "supply") supply(this);
        else if (what === "arms") pads(this, this.info.kind);
        else if (what === "gates") gates(this);
        else if (what === "fork") startFork(this);
        else if (what === "chest") this.chests.push(chest(this));
        else if (what === "elite") this._elite();
        else if (what === "pig") this._spawn("pig", 0);
        else if (what === "horde") { this.horde = { left: HORDE_SECONDS, next: 0, extra: 5 }; this.on("horde"); }
        else if (what === "siege") startSiege(this);
        else startBoss(this);
    }

    /** Which kinds this level can send: the first world adds one a level. */
    get cast() {
        const { nth, world, stage } = this.info, { kinds } = WORLDS[world];
        return nth === 0 ? kinds.slice(0, stage + 1) : kinds;
    }

    _spawn(kind, x, back = 0, more = {}) {
        const k = KINDS[kind], hp = k.hp * this.toughness * (more.elite ? 9 : 1);
        const e = { kind, x: clamp(x, -LANE + 0.3, LANE - 0.3), z: FAR - back, hp, max: hp, r: k.r * (more.elite ? 1.7 : 1),
            shield: k.act === "shield" ? hp * GUARD_SHIELD : 0, seed: this.rng() * 10, flash: 0, side: x, time: 0, next: 1.2 + this.rng(), shots: 0, ...more };
        this.enemies.push(e);
        return e;
    }

    _crowd() {
        const cast = this.cast, r = this.rng, { nth, stage, world } = this.info;
        const fresh = WORLDS[world].kinds.filter((k) => !WORLDS[(world || 1) - 1].kinds.includes(k));
        this.crowds += 1;
        // The new ones come alone the first time, and in company after that.
        if (nth === 0 && this.crowds === 1) { this._pack(cast[cast.length - 1], 1); return; }
        if (nth < WORLDS.length && nth > 0 && stage === 0 && this.crowds <= fresh.length) { this._pack(fresh[this.crowds - 1], 0.8); return; }
        const some = () => cast[Math.floor(r() * cast.length)], main = some();
        if (nth === 0 && stage < 2) { this._pack(main, 1); return; }
        this._pack(main, 0.75);
        this._pack(some(), 0.5, 4);
    }

    /** One kind, the way it comes. */
    _pack(kind, share, back = 0) {
        const r = this.rng, n = Math.max(1, Math.round(PACKS[kind] * this.crowd * share * (kind === "tv" ? 0.7 : 1)));
        const act = KINDS[kind].act, side = r() < 0.5 ? -1 : 1, rows = r() < 0.4;
        for (let i = 0; i < n; i++) {
            if (act === "weave") this._spawn(kind, (i % 2 ? 1 : -1) * (0.7 + r() * 1.5), back + Math.floor(i / 2) * 1.7);
            else if (kind === "bell") {
                if (rows) this._spawn(kind, side * (-2.4 + (i % 4) * 1.15), back + Math.floor(i / 4) * 1.3);
                else this._spawn(kind, (r() * 2 - 1) * 2.7, back + r() * 8);
            } else if (kind === "tv") this._spawn(kind, (r() * 2 - 1) * 1.9, back + i * 3);
            else this._spawn(kind, n === 1 ? (r() * 2 - 1) * 2 : -2.4 + (4.8 * (i % 4 + 0.5)) / Math.min(4, n) + r() * 0.3, back + Math.floor(i / 4) * 2 + r());
        }
        // Few of a kind bring small ones along.
        if (n < 7) for (let i = 0; i < 9 * this.crowd * share; i++) this._spawn(this.info.world === 1 ? "ad" : "bell", (r() * 2 - 1) * 2.6, back + 2 + r() * 6);
    }

    /** One of them, crowned: bigger, and it drops something. */
    _elite() {
        const some = this.cast.filter((k) => !["bell", "mail", "tv"].includes(k)), r = this.rng;
        const kind = some.length ? some[Math.floor(r() * some.length)] : "bell";
        this._spawn(kind, (r() * 2 - 1) * 1.6, 0, { elite: true });
        for (let i = 0; i < 8 * this.crowd; i++) this._spawn(this.info.world === 3 ? "ghost" : "bell", (r() * 2 - 1) * 2.6, 1 + r() * 5);
        this.on("elite", { kind });
    }

    _hordeTick(dt) {
        const h = this.horde, r = this.rng;
        h.left -= dt;
        h.next -= dt;
        h.extra -= dt;
        // (None of those that stand off and shoot: this is about how many there are.)
        const small = this.cast.filter((k) => KINDS[k].hp < 9 && KINDS[k].act !== "shoot"), alive = this.enemies.length;
        // There are always so many, and more of them towards the end.
        const quota = Math.min(42, 18 + 3 * this.level) * this.crowd * (1.25 - 0.5 * (h.left / HORDE_SECONDS));
        if (h.left > 2 && h.next <= 0 && alive < quota) {
            h.next = 0.26;
            const kind = small[Math.floor(r() * small.length)], x = (r() * 2 - 1) * 2;
            for (let i = 0; i < (KINDS[kind].hp < 3 ? 7 : 2); i++) this._spawn(kind, x + (r() * 2 - 1) * 1.3, -4 + r() * 4);
        }
        if (h.extra <= 0 && h.left > 5) {
            h.extra = 5.5;
            h.turn = (h.turn || 0) + 1;
            if (this.level > 2 && h.turn % 2) swarm(this);
            else if (h.turn === 2) pads(this, "horde");
            else if (r() < 0.6) gates(this);
            else this.chests.push(chest(this));
        }
        if (h.left > 0) return;
        this.horde = null;
        this.on("hordeOver");
        for (const e of [...this.enemies]) if (e.hp > 0) this._hurt(e, e.hp + e.shield);
    }

    /** Over with this level; `picks`: how many powers it was worth. */
    levelDone(picks = 1) {
        this.score += 100 * this.level;
        this._bank(4 + 2 * this.level);
        for (const list of ["bolts", "rockets", "orbs", "stars", "zones"]) this[list] = [];
        // What still lies about comes along.
        for (const d of this.drops) this._take(d);
        this.drops = [];
        this.picks = picks;
        if (this.level + 1 >= TRAITS_FROM && levelInfo(this.level + 1).kind !== "siege") this.coming = this.pick(Object.keys(TRAITS));
        if (this.level >= this.goal && !this.beaten) {
            this.beaten = true;
            this.state = "goal";
            this.on("goal");
        } else this._deal(false);
    }

    // -- powers ---------------------------------------------------------------

    /** Three powers to choose from, one of them the companion's own pick. */
    _deal(mid) {
        this._draw();
        this.mid = mid;
        this.state = "cards";
        this.on("cards", { offer: this.offer, pick: this.theirs, mid });
    }

    /** What could still be taken: a weapon past full only with its passive. */
    _open() {
        const p = this.powers, count = (set) => Object.keys(set).filter((k) => p[k] > 0).length;
        const room = [count(ACTIVES) < ACTIVE_SLOTS, count(PASSIVES) < PASSIVE_SLOTS];
        return Object.keys(POWERS).filter((k) => {
            if (k === "copies") return true;
            if (k in RARES) return false;       // _draw puts those in
            if (k in ACTIVES) return p[k] ? p[k] < ACTIVE_FULL || (p[k] === ACTIVE_FULL && p[ACTIVES[k]] > 0) : room[0];
            return p[k] ? p[k] < PASSIVES[k] : room[1];
        });
    }

    _draw() {
        const p = this.powers, open = this._open(), r = this.rng;
        const evolves = open.filter((k) => k in ACTIVES && p[k] === ACTIVE_FULL);
        const wanted = new Set(Object.keys(ACTIVES).filter((k) => p[k] > 1).map((k) => ACTIVES[k]));
        const weight = (k) => (k === "copies" ? 0.8 : (p[k] ? 2.2 : 1) * (k === this.favourite ? 2 : 1) * (wanted.has(k) && !p[k] ? 1.8 : 1));
        this.offer = evolves.slice(0, 2);
        const rest = open.filter((k) => !this.offer.includes(k));
        while (this.offer.length < 3 && rest.length) {
            let at = r() * rest.reduce((n, k) => n + weight(k), 0), i = 0;
            while (i < rest.length - 1 && (at -= weight(rest[i])) > 0) i++;
            this.offer.push(...rest.splice(i, 1));
        }
        const mine = this.offer.indexOf(this.favourite), known = this.offer.findIndex((k) => p[k] > 0);
        const rares = Object.keys(RARES).filter((k) => !p[k]);
        if (rares.length && evolves.length < 3 && (this.rare || (this.level > 2 && r() < 0.15))) this.offer[2] = this.pick(rares);
        this.rare = false;
        // Theirs is never a rare one: whether that price is worth it is the player's to say.
        const theirs = evolves.length ? 0 : mine >= 0 ? mine : known >= 0 ? known : Math.floor(r() * this.offer.length);
        this.theirs = this.offer[theirs] in RARES ? 0 : theirs;
    }

    _gain(power) {
        this.powers[power] += 1;
        if (power === "copies") this._add(6 + Math.max(this.level, this.squad * 0.1));
        if (power === "shield") this.timers.shield = 0;
        if (power === "lone") this._add(0);
        if (power === "pact") { this.squad = Math.max(1, Math.round(this.squad * 0.7)); this.picks += 2; }
    }

    _add(n) {
        this.squad = clamp(Math.round(this.squad + n), 0, this.room);
        this.best = Math.min(this.room, Math.max(this.best, this.squad));
    }

    _bank(n) { this.coins += Math.round(n * (1 + 0.2 * this.powers.greed)); }

    enlist(troop, n = 1) {
        this.troops[troop] = Math.min(TROOP_MAX, this.troops[troop] + n);
        if (troop === "guard") this.soak += n * this.soakEach;
    }

    get soakEach() { return TROOPS.guard.soak + this.level; }

    // -- every frame ----------------------------------------------------------

    step(dt) {
        for (let left = dt; left > 1e-6; left -= 1 / 60) this._tick(Math.min(left, 1 / 60));
    }

    _tick(dt) {
        if (this.state !== "run") return;
        this.time += dt;
        this.clock += dt * this.tempo;
        const move = STEER * dt, [left, right] = lane(this);
        this.x += clamp(clamp(this.want, left, right) - this.x, -move, move);
        for (const list of [this.enemies, this.gates, this.chests, this.forts]) for (const o of list) o.flash = Math.max(0, o.flash - dt * 7);
        for (const k of ["frenzy", "slowed", "cover", "beam"]) this[k] = Math.max(0, this[k] - dt);
        this.comboLeft -= dt;
        if (this.comboLeft <= 0) this.combo = 0;
        const way = this.siege?.here ? 0 : this.boss ? 5 : RUN * this.tempo;
        this.way += clamp(way - this.way, -9 * dt, 9 * dt);
        while (this.plan.length && this.plan[0].at <= this.clock) this._run(this.plan.shift());
        if (this.fork) forkTick(this, dt);
        for (const l of this.lanes) l.left -= dt;
        this.lanes = this.lanes.filter((l) => l.left > 0);

        this._shoot(dt);
        weaponTick(this, dt);
        this._moveBolts(dt);
        this._moveRockets(dt);
        this._powersTick(dt);
        this._troopsTick(dt);
        if (this.horde) this._hordeTick(dt);
        // Any of these can end the run, or the level.
        for (const part of [this._moveEnemies, this._moveOrbs, this._moveThings, this._moveWave, this._zonesTick]) {
            part.call(this, dt);
            if (this.state !== "run") return;
        }
        if (this.boss) bossTick(this, dt);
        if (this.siege && this.state === "run") siegeTick(this, dt);
        this.enemies = this.enemies.filter((e) => e.hp > 0);
        if (this.state !== "run") return;
        const quiet = !this.enemies.length && !this.gates.length && !this.chests.length && !this.wave && !this.drops.length && !this.pads.length && !this.fork;
        if (quiet && !this.plan.length && !this.boss && !this.siege && !this.horde) this.levelDone(this.info.kind === "boss" ? 2 : 1);
        else if (this.bonus) {
            this.bonus = false;
            this.picks = 1;
            this._deal(true);
        } else if (this.hearts >= this.heartsNeeded && !this.ranked) {
            // Once a level at most: they came to play, not to read.
            this.ranked = true;
            this.hearts = Math.min(this.hearts - this.heartsNeeded, this.heartsNeeded * 0.5);
            this.rank += 1;
            this.picks = 1;
            this.on("rank", { rank: this.rank });
            this._deal(true);
        }
    }

    _shoot(dt) {
        this.timers.fire -= dt;
        if (this.timers.fire > 0) return;
        this.timers.fire += 1 / this.rate;
        const across = Math.min(7, 1 + Math.floor(this.squad / 4)), wide = this.radius * 0.85, z = this.front;
        const { pierce, split } = this.powers, hurt = this.volley / across;
        const bolt = (x, vx, by, share, left = pierce) => {
            const crit = this.powers.crit && this.rng() < 0.1 * this.powers.crit;
            this.bolts.push({ x, z, vx, hurt: crit ? by * 2.5 : by, crit, left, share, hit: null });
        };
        for (let i = 0; i < across; i++) bolt(this.x + (across === 1 ? 0 : (i / (across - 1) * 2 - 1) * wide), 0, hurt, 1 / across);
        const storm = this.has("split"), fans = storm ? 6 : split;
        for (let i = 1; i <= fans; i++) {
            for (const side of [-1, 1]) bolt(this.x + side * wide, side * i * (storm ? 2.4 : 3.2), this.volley * (storm ? 0.3 : 0.2), 0, pierce + (storm ? 1 : 0));
        }
        this.on("shot");
    }

    _moveBolts(dt) {
        const boss = this.boss;
        // Where the way splits, a wall until they are through, and a rail after it.
        const wall = this.fork && !this.fork.on ? this.fork.z : -Infinity, side = this.fork?.on || 0;
        for (const b of this.bolts) {
            const from = b.z;
            b.z -= BOLT * dt;
            b.x += b.vx * dt;
            const passed = (o, r) => o.z <= from + r && o.z >= b.z - r && Math.abs(o.x - b.x) < r;
            for (const e of this.enemies) {
                if (e.hp <= 0 || e.asleep || (b.only && b.only !== e) || !passed(e, e.r) || b.hit?.includes(e)) continue;
                const held = e.shield > 0;
                this._hurt(e, b.hurt, b.aimed ? "aimed" : "shot");
                if (this.powers.chain && this.rng() < 0.16) this._arc(e, b.hurt * 0.7);
                if (b.left <= 0 || held) { b.gone = true; break; }
                b.left -= 1;
                (b.hit ||= []).push(e);
            }
            for (const o of this.orbs) if (!b.gone && !b.only && o.hp > 0 && passed(o, o.r + 0.1)) { o.hp -= b.hurt; b.gone = true; if (o.hp <= 0) this._popOrb(o); }
            for (const f of this.forts) if (!b.gone && f.hp > 0 && (!b.only || b.only === f) && passed(f, f.r)) { this._hurtFort(f, b.hurt); b.gone = true; }
            if (!b.gone && boss && passed(boss, boss.r)) { hurtBoss(this, b.hurt); b.gone = true; }
            for (const c of this.chests) if (!b.gone && !b.only && c.hp > 0 && !c.asleep && passed(c, 0.75)) { this._hurtChest(c, b.hurt); b.gone = true; }
            for (const g of this.gates) {
                if (b.gone || b.aimed || g.times || g.troop || g.z > from || g.z < b.z || Math.abs(b.x - g.x) > LANE / 2) continue;
                b.gone = true;
                shootGate(this, g, b.share);
            }
            if (b.z < -this.reach || Math.abs(b.x) > LANE + 1 || b.z < wall || (side && b.x * side < 0)) b.gone = true;
        }
        this.bolts = this.bolts.filter((b) => !b.gone);
    }

    _hurtChest(c, by) {
        c.hp -= by;
        c.flash = 1;
        if (c.hp <= 0) this._openChest(c);
    }

    /** `how`: "shot" from the front, where a shield is in the way, or "aimed" by itself. */
    _hurt(e, by, how = "") {
        if (e.hp <= 0) return;
        e.flash = 1;
        if ((this.trait === "armoured" && how === "shot") || (this.trait === "warded" && how === "aimed")) by *= 0.5;
        if (cold(this, e)) by *= 1.15;
        if (how === "shot" && e.shield > 0) {
            e.shield -= by;
            if (e.shield <= 0) this.on("shieldBroken", e);
            return;
        }
        e.hp -= by;
        if (e.hp <= 0) this._kill(e);
    }

    /** Everything around a spot, whatever it is. */
    burst(x, z, reach, by, how = "") {
        const near = (o, r = 0) => !o.asleep && Math.hypot(o.x - x, o.z - z) < reach + r;
        for (const e of this.enemies) if (e.hp > 0 && near(e, e.r)) this._hurt(e, by, how);
        for (const f of this.forts) if (f.hp > 0 && near(f, f.r)) this._hurtFort(f, by);
        for (const c of this.chests) if (c.hp > 0 && near(c, 0.7)) this._hurtChest(c, by);
        if (this.boss && near(this.boss, this.boss.r)) hurtBoss(this, by);
    }

    _kill(e) {
        const k = KINDS[e.kind], worth = k.score * (e.elite ? 5 : 1);
        e.hp = 0;
        this.kills += 1;
        this.combo += 1;
        this.comboLeft = COMBO_SECONDS;
        this.score += Math.round(worth * this.multiplier * (1 + 0.1 * (this.level - 1)));
        this.charge = Math.min(100, this.charge + (worth / 40) * (1 + 0.3 * this.powers.charge));
        this.hearts += worth / 10;
        this.on("kill", e);
        if (this.combo % 50 === 0) this.on("combo", { combo: this.combo });
        if (this.rng() < 0.04 + (this.has("blast") ? 0.06 : 0)) this._drop(e, "coins", 1 + Math.floor(this.level / 4));
        if (e.elite) this._drop(e, this.rng() < 0.6 ? "copies" : "charge");
        if (e.slot) e.slot = false;
        if (k.act === "flee") for (const s of [-0.8, 0, 0.8]) this._drop({ x: e.x + s, z: e.z }, "coins", 4 + this.level);
        if (k.act === "split") for (const s of [-1, 1]) this._spawn("ad", e.x + s * 0.6, 0, { z: e.z - 0.3 });
        if (k.act === "bomb") { this.on("blast", { x: e.x, z: e.z, reach: 2.1, big: true }); this.burst(e.x, e.z, 2.1, this.volley * 4); }
        const { blast } = this.powers;
        if (blast) {
            const evolved = this.has("blast"), reach = (1.05 + 0.2 * blast) * this.area;
            this.on("blast", { x: e.x, z: e.z, reach });
            for (const o of this.enemies) {
                if (o.hp > 0 && !o.asleep && Math.hypot(o.x - e.x, o.z - e.z) < reach + o.r) this._hurt(o, this.volley * (evolved ? 2.2 : 0.25 + 0.25 * blast));
            }
        }
    }

    _drop(at, what, n = 0) { this.drops.push({ x: clamp(at.x, -LANE + 0.5, LANE - 0.5), z: Math.min(at.z, -3), what, n, seed: this.rng() * 6 }); }

    /** Lightning from one enemy to its neighbours. */
    _arc(from, by) {
        const near = this.enemies.filter((o) => o !== from && this.near(o) && Math.hypot(o.x - from.x, o.z - from.z) < 3.4 * this.area)
            .sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))
            .slice(0, 1 + this.powers.chain);
        let at = from;
        for (const o of near) {
            this.on("arc", { from: at, to: o });
            this._hurt(o, by);
            at = o;
        }
    }

    _moveRockets(dt) {
        for (const r of this.rockets) {
            r.age += dt;
            if (!r.at || (r.at !== this.boss && r.at.hp <= 0)) r.at = this.nearest(r);
            const at = r.at || { x: r.x, z: FAR };
            const dx = at.x - r.x, dz = at.z - r.z, d = Math.hypot(dx, dz) || 1;
            const v = 9 + r.age * 16, turn = Math.min(1, dt * 7);
            r.vx += ((dx / d) * v - r.vx) * turn;
            r.vz += ((dz / d) * v - r.vz) * turn;
            r.x += r.vx * dt;
            r.z += r.vz * dt;
            if (r.at && d < 0.8 + (r.at.r || 0)) {
                r.gone = true;
                this.on("blast", { x: r.x, z: r.z, reach: r.reach });
                this.burst(r.x, r.z, r.reach, r.hurt, "aimed");
            } else if (r.age > 4 || r.z < -this.reach - 2) r.gone = true;
        }
        this.rockets = this.rockets.filter((r) => !r.gone);
    }

    /** What there is to shoot at, the closest first. */
    nearest(from) {
        let best = null, dist = Infinity;
        for (const e of [...this.enemies, ...this.forts]) {
            const d = Math.hypot(e.x - from.x, e.z - from.z);
            if (this.near(e) && d < dist) { best = e; dist = d; }
        }
        return best || (this.boss?.z > -this.reach ? this.boss : null);
    }

    /** One of them, whichever, or the boss. */
    _anyone() {
        const all = [...this.enemies, ...this.forts].filter((e) => this.near(e));
        if (this.boss?.here) all.push(this.boss, this.boss, this.boss);
        return all[Math.floor(this.rng() * all.length)] || null;
    }

    _powersTick(dt) {
        const p = this.powers, t = this.timers, busy = this.enemies.length || this.boss || this.forts.length;
        const due = (name, every) => { t[name] -= dt; if (t[name] > 0 || !busy) return false; t[name] = every; return true; };
        if (p.rocket && due("rocket", 2.4)) {
            const evolved = this.has("rocket"), n = evolved ? 8 : p.rocket;
            for (let i = 0; i < n; i++) {
                const side = i % 2 ? 1 : -1;
                this.rockets.push({ x: this.x + side * this.radius, z: this.front + 0.6, vx: side * (4 + i), vz: 2, age: 0,
                    hurt: this.volley * 4.2, reach: (evolved ? 2.3 : 1.5) * this.area, at: null });
            }
            this.on("rocket");
        }
        if (p.frost && due("frost", 10 - p.frost)) {
            this.slowed = 2 + p.frost * 0.7;
            if (this.has("frost")) for (const o of this.orbs) this._popOrb(o);
            this.on("frost");
        }
        if (p.shield && t.shield > 0) {
            t.shield -= dt;
            if (t.shield <= 0) this.on("shieldUp");
        }
        if (p.orbit) {
            const evolved = this.has("orbit");
            t.orbit += dt * (evolved ? 4 : 2.6);
            for (const h of this.orbits()) {
                for (const e of this.enemies) {
                    if (e.hp > 0 && !e.asleep && Math.hypot(e.x - h.x, e.z - h.z) < 0.42 + e.r) this._hurt(e, this.dps * 0.9 * dt);
                }
                if (evolved) for (const o of this.orbs) if (Math.hypot(o.x - h.x, o.z - h.z) < 0.6 + o.r) this._popOrb(o);
            }
        }
        if (p.buddy && due("buddy", 0.36)) {
            const evolved = this.has("buddy");
            for (const h of this.helpers()) {
                const at = this.nearest(h);
                if (!at) continue;
                const d = Math.hypot(at.x - h.x, at.z - h.z) || 1;
                this.bolts.push({ x: h.x, z: h.z, vx: ((at.x - h.x) / d) * BOLT, hurt: this.volley * (evolved ? 0.75 : 0.42), left: evolved ? 3 : 0, share: 0, hit: null, aimed: true });
            }
        }
        if (p.meteor && due("meteor", 3)) {
            const evolved = this.has("meteor");
            for (let i = 0; i < (evolved ? 8 : p.meteor); i++) {
                const at = this._anyone();
                if (at) this.stars.push({ x: at.x, z: at.z + 2, left: 0.55 + i * 0.13, reach: 1.7 * this.area, hurt: this.volley * (evolved ? 8 : 5.5) });
            }
        }
        for (const s of this.stars) {
            s.left -= dt;
            if (s.left > 0) continue;
            s.gone = true;
            this.on("star", s);
            this.burst(s.x, s.z, s.reach, s.hurt, "aimed");
        }
        this.stars = this.stars.filter((s) => !s.gone);
        if (p.beam && due("beam", this.has("beam") ? 4 : 5)) { this.beam = this.has("beam") ? 2.2 : 1.3; this.on("beam"); }
        if (this.beam > 0) {
            const wide = this.beamWidth, by = this.volley * (5 + 2.2 * p.beam) * dt, hit = (o) => Math.abs(o.x - this.x) < wide + (o.r || 0.7) && o.z < this.front && this.near(o);
            for (const e of this.enemies) if (hit(e)) this._hurt(e, by);
            for (const f of this.forts) if (hit(f)) this._hurtFort(f, by);
            for (const c of this.chests) if (hit(c)) this._hurtChest(c, by);
            if (this.boss && hit(this.boss)) hurtBoss(this, by);
            if (this.has("beam")) for (const o of this.orbs) if (Math.abs(o.x - this.x) < wide + o.r && !o.good) this._popOrb(o);
        }
        if (this.has("chain") && due("thunder", 0.8)) {
            for (let i = 0; i < 2; i++) {
                const at = this._anyone();
                if (!at) break;
                this.on("thunder", at);
                this.burst(at.x, at.z, 1.1 * this.area, this.volley * 6);
            }
        }
    }

    get beamWidth() { return (this.has("beam") ? 0.8 : 0.4) * this.area; }

    /** Where the circling hearts are. */
    orbits() {
        const n = this.powers.orbit ? 1 + this.powers.orbit : 0, reach = this.radius + 0.7 + 0.5 * this.area;
        return Array.from({ length: n }, (_, i) => {
            const a = this.timers.orbit + (i / n) * Math.PI * 2;
            return { x: this.x + Math.cos(a) * reach, z: this.front * 0.5 + Math.sin(a) * reach * 1.15 };
        });
    }

    /** Where the little helpers fly. */
    helpers() {
        const n = this.powers.buddy;
        return Array.from({ length: n }, (_, i) => {
            const side = i % 2 ? 1 : -1, out = this.radius + 0.55 + Math.floor(i / 2) * 0.55;
            return { x: this.x + side * out, z: -0.9 - Math.floor(i / 2) * 0.6 + Math.sin(this.time * 3 + i) * 0.15 };
        });
    }

    _troopsTick(dt) {
        const { medic, bomber, sniper } = this.troops, t = this.timers, better = 1 + 0.06 * (this.level - 1);
        if (medic && this.squad < this.best && (t.medic -= dt * medic) <= 0) {
            t.medic = TROOPS.medic.every;
            this._add(1);
            this.on("healed");
        }
        if (bomber && (t.bomber -= dt) <= 0) {
            t.bomber = TROOPS.bomber.every;
            for (let i = 0; i < bomber; i++) {
                const at = this._anyone();
                if (at) this.stars.push({ x: at.x, z: Math.max(at.z + 1.5, -22), left: 0.7 + i * 0.1, reach: 1.4 * this.area, hurt: this.volley * 1.7 * better, bomb: true, from: this.x });
            }
        }
        if (sniper && (t.sniper -= dt) <= 0) {
            t.sniper = TROOPS.sniper.every;
            const by = this.volley * 2.4 * better;
            const worst = [...this.enemies, ...this.forts].filter((e) => this.near(e))
                .sort((a, b) => (FORTS[b.kind]?.every ? 1e9 : 0) + b.hp - (FORTS[a.kind]?.every ? 1e9 : 0) - a.hp);
            for (let i = 0; i < sniper; i++) {
                const at = worst[i % Math.max(1, Math.min(worst.length, 3))] || (this.boss?.here ? this.boss : null);
                if (!at) break;
                this.on("snipe", { from: { x: this.x + (i % 2 ? 1 : -1) * this.radius, z: this.front }, to: at });
                if (at === this.boss) hurtBoss(this, by); else if (at.kind in FORTS) this._hurtFort(at, by); else this._hurt(at, by, "aimed");
            }
        }
    }

    _hurtFort(f, by) {
        if (f.hp <= 0) return;
        f.hp -= by;
        f.flash = 1;
        if (f.hp > 0) return;
        f.hp = 0;
        this.score += Math.round(FORTS[f.kind].score * (1 + 0.1 * (this.level - 1)));
        this.charge = Math.min(100, this.charge + (f.kind === "wall" ? 1 : 7));
        this.hearts += f.kind === "wall" ? 2 : 10;
        if (f.kind === "vault") for (const s of [-0.7, 0, 0.7]) this._drop({ x: f.x + s, z: f.z }, "coins", 3 + this.level);
        this.on("fortDown", f);
    }

    // -- the enemies' turn ------------------------------------------------------

    /** Something of theirs flying at the squad. `hp`: it can be shot down. */
    fire(from, angle, speed, { r = 0.24, share = 0.05, hp = 0, look = "orb", good = 0 } = {}) {
        this.orbs.push({ x: from.x, z: from.z, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, r, share, hp: hp * this.toughness, look, good, seed: this.rng() * 6 });
    }

    /** Which way the squad is from there. */
    aim(from) { return Math.atan2(this.x - from.x, this.front * 0.5 - from.z); }

    _popOrb(o) { if (!o.gone) { o.gone = true; this.on("orbPop", o); } }

    _moveOrbs(dt) {
        const pace = this.slowed > 0 ? 0.55 : 1, front = this.front, wide = this.radius * 0.8;
        for (const o of this.orbs) {
            o.x += o.vx * pace * dt;
            o.z += o.vz * pace * dt;
            if (o.gone) continue;
            if (o.z > 4 || Math.abs(o.x) > LANE + 3) { o.gone = true; continue; }
            const raider = this.raiders.find((a) => a.hp > 0 && Math.hypot(a.x - o.x, a.z - o.z) < o.r + 0.4);
            if (raider) { raider.hp -= 1; o.gone = true; continue; }
            if (o.z < front || o.z > 0.7 || Math.abs(o.x - this.x) > wide + o.r) continue;
            o.gone = true;
            if (o.good) { this._add(o.good); this.on("took", { x: o.x, z: o.z, what: "copies", n: o.good }); continue; }
            this.on("orbHit", o);
            this.lose(Math.max(1, Math.ceil(this.squad * o.share * this.diff.hurt)));
            if (this.state !== "run") return;
        }
        this.orbs = this.orbs.filter((o) => !o.gone);
    }

    _moveEnemies(dt) {
        const swift = TRAITS[this.trait]?.speed || 1;
        const slowed = this.slowed > 0 ? (this.has("frost") ? 0.08 : 0.45) : 1, front = this.front, wide = this.radius, way = Math.max(this.way, 4.5);
        let shooting = this.enemies.filter((e) => e.slot && e.hp > 0).length;
        for (const e of this.enemies) {
            if (e.hp <= 0) continue;
            if (e.asleep) { e.z += this.way * dt; continue; }
            const k = KINDS[e.kind], pace = cold(this, e) ? Math.min(slowed, e.fast ? 0.35 : 0.55) : slowed;
            e.time += dt * pace;
            if (k.act === "guardian") continue;       // the boss moves those
            let speed = way + k.speed * (e.elite ? 0.4 : 1) * swift * this.tempo + (e.fast || 0) + (e.rush && e.z > e.rush ? 5 : 0);
            // Those that come in formation keep to it, up to where they break it.
            const loose = e.loose && e.z < e.loose;
            if (e.caller) {
                // It stands back and calls the others.
                if (e.z > -18 && e.caller > 0) {
                    speed = 0;
                    if ((e.next -= dt) <= 0) {
                        e.next = 2;
                        e.caller -= 1;
                        for (let i = 0; i < 5 * Math.min(2, this.crowd); i++) this._spawn(e.call, e.x + this.between(-1.8, 1.8), 0, { z: e.z - 1.5 - this.rng() * 2 });
                        this.on("called", e);
                    }
                }
            } else if (loose) { /* straight on */ }
            else if (k.act === "weave" && e.z < -9) e.x = clamp(e.side + Math.sin(this.time * 2.6 + e.seed) * 0.9, -LANE + 0.3, LANE - 0.3);
            else if (k.act === "shoot" && e.z > -19 && e.shots < 3 && (e.slot || shooting < SHOOTERS)) {
                // It keeps its distance for as long as it has something to shoot.
                // Those there is no room for come on like all the others.
                if (!e.slot) { e.slot = true; e.next = AIM_SECONDS + 0.3 + shooting * 0.45; shooting += 1; }
                speed = 0;
                e.next -= dt * pace;
                e.aims = e.next < AIM_SECONDS;
                // Standing still while it takes aim, so that it can be read, and hit.
                if (!e.aims) e.x = clamp(e.x + Math.cos(this.time * 1.3 + e.seed) * 1.6 * dt, -LANE + 0.4, LANE - 0.4);
                if (e.next <= 0) {
                    e.next = 2;
                    e.aims = false;
                    e.shots += 1;
                    if (e.shots >= 3) { e.slot = false; shooting -= 1; }
                    this.fire(e, this.aim(e), 10, { r: 0.3, share: e.elite ? 0.07 : 0.04, hp: 0.5 });
                    this.on("orb", e);
                }
            } else if (k.act === "dash" && e.z > -21) {
                // It stops, shows where it is going, and goes.
                e.wait = (e.wait || 0) + dt * pace;
                speed = e.wait < 0.95 ? 0 : 25;
                if (e.wait < 0.5) e.x += clamp(this.x - e.x, -3 * dt, 3 * dt);
            } else if (k.act === "flee") {
                const back = e.time > 9;
                speed = e.z < -13 || back ? (back ? -16 : way + 6) : 0;
                e.x = Math.sin(e.time * 2.1 + e.seed) * 2.4;
                if (back && e.z < FAR + 2) { e.hp = 0; this.on("escaped", e); continue; }
            } else if (k.act === "heal") {
                if ((e.next -= dt) <= 0) {
                    e.next = 1.3;
                    for (const o of this.enemies) {
                        if (o !== e && o.hp > 0 && Math.hypot(o.x - e.x, o.z - e.z) < 4) o.hp = Math.min(o.max, o.hp + o.max * 0.15);
                    }
                    this.on("mend", e);
                }
                e.x = clamp(e.side + Math.sin(this.time * 1.7 + e.seed) * 0.7, -LANE + 0.4, LANE - 0.4);
            } else if (k.act !== "straight" && e.z > -15) {
                // Close enough, they come for you.
                const pull = (this.powers.magnet ? 3.8 : 1.9) * dt;
                e.x += clamp(this.x - e.x, -pull, pull);
            }
            if (e.lane) e.x = keep(e, e.x);
            e.z += speed * pace * dt;
            if (e.z + e.r > front && e.z < 0.8 && Math.abs(e.x - this.x) < (e.kind === "block" ? wide * 0.35 : wide) + e.r * 0.6) {
                // (A booking only has the middle of them, or its gap would be too narrow for a crowd.)
                e.hp = 0;
                this.on("crash", e);
                // The more of them there are, the more are in the way of it.
                this.lose(Math.max(k.hit ? 1 : 0, Math.round(k.hit * this.hurt * (e.elite ? 3 : 1) * Math.max(1, this.squad / 40) * (this.powers.glass ? 2 : 1) * soften(this))));
                if (this.state !== "run") return;
            } else if (e.z > 4) e.hp = 0;
        }
    }

    _moveThings(dt) {
        const way = Math.max(this.way, 5);
        for (const g of this.gates) g.z += way * 1.05 * dt;
        for (const p of this.pads) p.z += way * 1.05 * dt;
        if (this.pads.some((p) => p.z > -0.4)) {
            const at = this.pads.filter((p) => p.z > -0.4), mine = at.find((p) => (p.x < 0) === (this.x < 0));
            this.pads = this.pads.filter((p) => p.z <= -0.4);
            if (mine) take(this, mine.what);
        }
        for (const c of this.chests) c.z += (c.asleep ? this.way : way * 1.15) * dt;
        const reached = this.gates.filter((g) => g.z > -0.4);
        if (reached.length) {
            const taken = reached.find((g) => (g.x < 0) === (this.x < 0)) || reached[0];
            this.gates = this.gates.filter((g) => g.z <= -0.4);
            const before = this.squad;
            if (taken.troop) {
                this.enlist(taken.troop, taken.n);
                if (taken.cost) this.squad = Math.max(1, this.squad - taken.cost);
            }
            // A gate alone never ends a run.
            else this._add(taken.times ? this.squad * (taken.times - 1) : Math.max(taken.n, 1 - this.squad));
            this.on("gate", { gate: taken, change: this.squad - before });
        }
        for (const c of this.chests) {
            if (c.hp > 0 && !c.asleep && c.z > this.front - 0.5 && Math.abs(c.x - this.x) < this.radius + 0.7) {
                c.hp = 0;
                this.on("crash", c);
                this.lose(Math.max(3, Math.ceil(this.squad * (c.toll || 0.08))));
                if (this.state !== "run") return;
            }
        }
        this.chests = this.chests.filter((c) => c.hp > 0 && c.z < 4);
        const pull = this.radius + 0.7 + 0.5 * this.powers.greed;
        for (const d of this.drops) {
            d.z += (d.asleep ? this.way : way * 1.1) * dt;
            if (d.asleep) continue;
            if (d.z > -7) d.x += clamp(this.x - d.x, -(1 + 1.4 * this.powers.greed) * dt, (1 + 1.4 * this.powers.greed) * dt);
            if (d.z > this.front && Math.abs(d.x - this.x) < pull) { this._take(d); d.gone = true; } else if (d.z > 3) d.gone = true;
        }
        this.drops = this.drops.filter((d) => !d.gone);
    }

    _take(d) {
        const twice = this.powers.magnet ? 2 : 1;
        if (d.what === "copies") this._add((d.n || 4 + Math.floor(this.level / 2)) * twice);
        else if (d.what === "coins") this._bank(d.n * twice);
        else if (d.what === "frenzy") this.frenzy = (d.n || 6) * twice;
        else if (d.what === "weapon") take(this, d.weapon);
        else this.charge = Math.min(100, this.charge + 40);
        this.on("took", d);
    }

    _openChest(c) {
        if (c.gift === "coins") for (const s of [-0.7, 0, 0.7]) this._drop({ x: c.x + s, z: c.z }, "coins", 3 + this.level);
        else this._drop(c, c.gift, c.gift === "copies" || c.toll ? c.n : 0);
        this.score += 50 * this.level;
        this.on("chest", c);
    }

    _moveWave(dt) {
        const w = this.wave;
        if (!w) return;
        w.z -= 42 * dt;
        w.hit ||= new Set();
        for (const e of this.enemies) if (e.hp > 0 && !e.asleep && e.z > w.z && !w.hit.has(e)) { w.hit.add(e); this._hurt(e, w.power); }
        for (const o of this.orbs) if (o.z > w.z && !o.good) this._popOrb(o);
        for (const f of this.forts) if (f.hp > 0 && f.z > w.z && !w.hit.has(f)) { w.hit.add(f); this._hurtFort(f, w.power * 0.5); }
        if (this.boss && !w.hitBoss && this.boss.z > w.z) { w.hitBoss = true; hurtBoss(this, w.power, true); }
        if (w.z < FAR) this.wave = null;
    }

    /** Marked on the ground ahead of time; whoever still stands there is hit. */
    _zonesTick(dt) {
        for (const z of this.zones) {
            z.time += dt;
            if (z.time < z.warn) continue;
            // A beam stays on for a while, the rest comes down once.
            const long = z.stay && z.time < z.warn + z.stay;
            z.gone = !long;
            if (z.sweep) z.x = clamp(z.x + z.sweep * dt, -LANE, LANE);
            const part = this.under(z), caught = part > 0.15;
            if (z.stay) {
                if (!z.lit) { z.lit = true; this.on("ray", z); }
                if (!caught || (z.bite = (z.bite ?? 0) - dt) > 0) continue;
                z.bite = 0.4;
                this.lose(Math.max(1, Math.ceil(this.squad * 0.07 * part * this.diff.hurt)));
            } else {
                this.on("slam", { ...z, caught });
                if (caught) this.lose(Math.max(2, Math.ceil(this.squad * (z.share || 0.2) * part * this.diff.hurt)));
                for (const a of this.raiders) if (Math.hypot(a.x - z.x, a.z + 0.7) < z.r) a.hp = 0;
            }
            if (this.state !== "run") return;
        }
        this.zones = this.zones.filter((z) => !z.gone);
    }

    /** How much of the squad stands in a mark, 0 to 1: only those are hit by it. */
    under(z) {
        const wide = this.radius * 0.9;
        return clamp((Math.min(this.x + wide, z.x + z.r) - Math.max(this.x - wide, z.x - z.r)) / (2 * wide), 0, 1);
    }

    zone(x, r, warn, more = {}) { this.zones.push({ x, r, warn, time: 0, ...more }); }

    lose(n) {
        if (this.cover > 0) return;
        if (this.shieldReady) {
            this.timers.shield = 17 - this.powers.shield * 4;
            this.on("blocked");
            return;
        }
        const held = Math.min(this.soak, n);
        if (held) {
            this.soak -= held;
            this.troops.guard = Math.ceil(this.soak / this.soakEach);
            this.on("held", { n: held });
            n -= held;
            if (!n) return;
        }
        this.squad = Math.max(0, this.squad - n);
        this.combo = 0;
        this.on("lost", { n });
        // A bad hit can take one of the others with it.
        const others = ["medic", "bomber", "sniper"].filter((t) => this.troops[t] > 0);
        if (n > 5 && others.length && this.rng() < 0.4) this.troops[others[Math.floor(this.rng() * others.length)]] -= 1;
        if (this.squad > 0) return;
        if (this.powers.heal) {
            this.powers.heal = 0;
            this.squad = Math.max(10, Math.round(this.best * 0.3));
            this.cover = 3;
            this.on("revived");
            return;
        }
        this.state = "over";
        this.on("over");
    }
}
