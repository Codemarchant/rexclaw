// What there is in Heart Rush: worlds, enemies, powers, troops and buildings.
// The rules that use it are in rush.js (the run) and rush_battles.js (sieges
// and bosses).
//
// The shape of it follows the games it is modelled on: a fixed cycle of levels
// ending in a boss, with new enemies in each world (Archero); weapons and
// passives in a few slots each, a full weapon turning into something else with
// the right passive (Survivor.io, Vampire Survivors); an attack on a base for
// up to three stars (Clash of Clans); gates whose number shooting moves (Last
// War). None of them publishes its balance, so the numbers here come from
// playing it out in code: see _RUSH in server/homework.py.

/** Five levels a world, the fifth its boss. After the last it starts over, harder. */
export const WORLDS = [
    { id: "wake", kinds: ["bell", "mail", "phone", "tv"], small: ["bell", "mail"], boss: "clock", music: "music_rush" },
    { id: "feed", kinds: ["bell", "popup", "drone", "phone", "tv"], small: ["bell", "ad"], boss: "phone", music: "music_city" },
    { id: "monday", kinds: ["mail", "mug", "guard", "drone", "tv"], small: ["mail", "bell"], boss: "calendar", music: "music_monday" },
    { id: "night", kinds: ["ghost", "moth", "popup", "mug", "guard", "drone"], small: ["ad", "mail"], boss: "moon", music: "music_night" },
];
export const WORLD_LEVELS = 5;
const STAGES = ["run", "horde", "siege", "run", "boss"];
// How much more an enemy takes at each level. The steps get smaller, as those of
// a squad do: what makes a level harder must never be one sudden jump.
const CURVE = [0.6, 1.2, 2.5, 5, 10, 18.5, 31, 48, 69, 96];
const ONWARD = 1.32;
export const toughness = (level) => CURVE[level - 1] ?? CURVE[CURVE.length - 1] * ONWARD ** (level - CURVE.length);

/** How much faster everything goes at a level: the way, the enemies, and what comes next. */
export const tempo = (level) => 1 + Math.min(0.4, 0.025 * (level - 1));

/** All there is to know about a level from its number. */
export function levelInfo(level) {
    const nth = Math.floor((level - 1) / WORLD_LEVELS), stage = (level - 1) % WORLD_LEVELS;
    return { world: nth % WORLDS.length, nth, stage, kind: STAGES[stage] };
}

// hit: how many of the runners it takes with it. speed: on top of the way's.
// act: what it does besides coming closer (rush.js).
export const GUARD_SHIELD = 0.7;         // of what it takes itself, on top
export const KINDS = {
    bell: { hp: 2, speed: 2.4, hit: 1, r: 0.45, score: 10 },
    mail: { hp: 1.7, speed: 5, hit: 1, r: 0.45, score: 15, act: "weave" },
    phone: { hp: 9, speed: 2, hit: 2, r: 0.5, score: 30 },
    tv: { hp: 34, speed: 0.6, hit: 6, r: 0.9, score: 120 },
    popup: { hp: 5, speed: 2.2, hit: 1, r: 0.55, score: 20, act: "split" },
    ad: { hp: 1.2, speed: 4.4, hit: 1, r: 0.32, score: 8 },
    drone: { hp: 8, speed: 3, hit: 1, r: 0.5, score: 40, act: "shoot" },
    mug: { hp: 5, speed: 6.5, hit: 4, r: 0.45, score: 35, act: "bomb" },
    guard: { hp: 12, speed: 1.4, hit: 3, r: 0.6, score: 50, act: "shield" },
    ghost: { hp: 6, speed: 1.6, hit: 2, r: 0.5, score: 35, act: "dash" },
    moth: { hp: 10, speed: 2, hit: 1, r: 0.5, score: 45, act: "heal" },
    pig: { hp: 30, speed: -2.2, hit: 0, r: 0.6, score: 100, act: "flee" },
    // The calendar's: a booking in the way, to be shot through or run around.
    block: { hp: 15, speed: 0, hit: 3, r: 0.62, score: 20, act: "straight" },
    // The phone's: nothing gets to it while they are there.
    chat: { hp: 60, speed: 0, hit: 0, r: 0.55, score: 150, act: "guardian" },
};

// Weapons go to level 4; full, and with their passive, they turn into the thing
// in EVOLVED at level 5. Passives have as many levels as it says.
export const ACTIVES = { split: "rapid", rocket: "power", orbit: "reach", chain: "pierce", frost: "shield", buddy: "recruit",
    meteor: "crit", beam: "charge", blast: "greed" };
export const PASSIVES = { rapid: 5, power: 5, pierce: 3, reach: 3, crit: 3, greed: 3, shield: 3, recruit: 3, charge: 3, range: 3, ammo: 3, heal: 1 };
export const ACTIVE_FULL = 4;
export const EVOLVED = ACTIVE_FULL + 1;
export const ACTIVE_SLOTS = 5;
export const PASSIVE_SLOTS = 6;
// Rare ones, each with a price (rush.js): they take no slot and come once.
export const RARES = { glass: 1, lone: 1, magnet: 1, pact: 1 };
export const POWERS = { ...Object.fromEntries(Object.keys(ACTIVES).map((p) => [p, EVOLVED])), ...PASSIVES, ...RARES, copies: Infinity };

// Weapons that lie on the way just ahead of something big, two to choose from
// and gone after some seconds (rush_weapons.js). Each is right for some of what
// can come (WAVES) and a waste on the rest.
export const WEAPONS = {
    hose: { seconds: 9 },       // burns all that is near
    lance: { seconds: 9 },      // through everything in a line, shields too
    cannon: { seconds: 9 },     // big blasts where they stand closest
    gatling: { seconds: 9 },    // all of it into the biggest one
    chill: { seconds: 9 },      // slows them to a crawl, and they take more
    quiet: { seconds: 11 },     // throws their shots back, softens what runs in
};
// What can come behind them: the shapes of rush_waves.js and the set pieces.
// The weapons that are right for it, and those that hardly help (measured, one
// against the other, at levels 6 and 9). One of each is offered.
export const WAVES = {
    train: [["lance", "cannon"], ["quiet", "chill"]],
    pincer: [["hose", "cannon"], ["gatling", "quiet"]],
    wall: [["cannon", "lance"], ["gatling", "chill"]],
    stampede: [["chill", "lance"], ["gatling", "quiet"]],
    flood: [["hose", "cannon"], ["gatling", "quiet"]],
    burst: [["hose", "cannon"], ["gatling", "chill"]],
    caller: [["gatling", "lance"], ["quiet", "chill"]],
    battery: [["quiet", "lance"], ["gatling", "chill"]],
    giants: [["gatling", "lance"], ["hose", "chill"]],
    horde: [["hose", "cannon"], ["gatling", "quiet"]],
    siege: [["cannon", "quiet"], ["hose", "chill"]],
    boss: [["gatling", "quiet"], ["hose", "chill"]],
};

// On the sign of each: its name, and what it is for.
export const WEAPON_TEXT = {
    hose: ["Heart hose", "Burns crowds"],
    lance: ["Cupid's lance", "Through shields and lines"],
    cannon: ["Confetti cannon", "Blasts tight groups"],
    gatling: ["Kiss gatling", "Takes down big ones"],
    chill: ["Cold shoulder", "Slows the fast ones"],
    quiet: ["Do not disturb", "Throws shots back"],
};
export const WAVE_TEXT = {
    train: "They hide behind shields", pincer: "From both sides", wall: "A wall", stampede: "A stampede", flood: "A flood of them",
    burst: "Pop-ups, and more inside", caller: "One that calls the others", battery: "They shoot", giants: "Big ones",
};

// What a level's enemies may have about them. It is told with the cards before
// it, so that there is something to choose for.
export const TRAITS = {
    armoured: {},               // straight shots do half
    swift: { speed: 1.35 },
    swarm: { count: 1.6, hp: 0.7 },
    warded: {},                 // whatever aims for itself does half
};
export const TRAITS_FROM = 4;

// The sides a fork can have. skulls: how much it asks, on its sign.
export const FORKS = {
    nest: { skulls: 2, from: 3 },
    rest: { skulls: 0, from: 3 },
    armoury: { skulls: 1, from: 3 },
    throne: { skulls: 3, from: 4 },
    spikes: { skulls: 2, from: 6 },
};

export const FORK_TEXT = {
    nest: ["The nest", "A swarm, and a chest of copies behind it."],
    rest: ["The quiet way", "Nobody about, and a few copies."],
    armoury: ["The armoury", "Break the crate for double fire. Don't run into it."],
    throne: ["The champion", "Beat it before the way ends for a rare power."],
    spikes: ["The spikes", "Coins between the blows."],
};

// Special members of the squad. from: the first level they turn up at a gate.
// soak: hits a guard takes. every: seconds between what the others do.
export const TROOPS = {
    guard: { from: 1, soak: 3 },
    medic: { from: 3, every: 7 },
    bomber: { from: 4, every: 2.6 },
    sniper: { from: 6, every: 1.9 },
};
export const TROOP_MAX = 6;

// The fortress. every: seconds between shots.
export const FORTS = {
    wall: { hp: 62, r: 0.62, score: 20 },
    cannon: { hp: 128, r: 0.7, score: 120, every: 2.3 },
    mortar: { hp: 128, r: 0.7, score: 120, every: 4.2 },
    tower: { hp: 154, r: 0.65, score: 160, every: 3.4 },
    vault: { hp: 136, r: 0.7, score: 100 },
    hq: { hp: 528, r: 1.3, score: 600, every: 5 },
};
export const SIEGE_SECONDS = 40;

// Set by playing it out in code: see _RUSH in server/homework.py.
// hp, count: of the enemies. bend: how steeply the curve above goes up.
export const DIFFICULTY = {
    easy: { hp: 0.9, count: 0.85, bend: 0.87, boss: 0.8, hurt: 0.75 },
    normal: { hp: 1, count: 1, bend: 1, boss: 1.1, hurt: 1 },
    hard: { hp: 1.05, count: 1.08, bend: 1.02, boss: 1.25, hurt: 1.15 },
};
