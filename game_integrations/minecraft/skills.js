// Skill library — the functions the planner's generated JS composes. Every
// skill takes the live bot at call time (via host.bot) and respects the
// controller's abort signal, so a new "interrupt" directive can stop a
// script mid-walk. Skills throw plain Errors with actionable messages: the
// brain feeds failures back to the LLM, which is expected to adapt.
"use strict";

const { goals } = require("mineflayer-pathfinder");
const { Vec3 } = require("vec3");
const { describePlan, methodKey, CROPS, cropBlockFor, chanceSources, requiredTool, isPlacedByPeople } = require("./recipe_planner");
const { listDesigns, buildDesign } = require("./designs");
const { renderMap, renderCrossSection } = require("./map_renderer");
const { isHostileMob } = require("./reflexes");
const { ARMOR_SLOTS, bestWeapon, armorRank, enchantsOf, potionOf, foodPoints, isDrink } = require("./gear");

const NEAR_RANGE = 2;          // "close enough" for goto-style goals
const REACH_RANGE = 4.2;       // survival block interaction reach
const ATTACK_TIMEOUT_MS = 45000;

// Ground that already IS what a design asks for. A dirt shelter on a grassy
// field otherwise demands digging up and re-placing every floor cell —
// dozens of mine-then-place round trips to end up with the same material.
const SAME_AS = {
    dirt: new Set(["grass_block", "coarse_dirt", "rooted_dirt", "podzol", "mycelium", "dirt_path"]),
    cobblestone: new Set(["mossy_cobblestone"]),
    stone: new Set(["andesite", "diorite", "granite"]),
};

// Blocks that count as "empty" for building: placeAt happily replaces them
// and blueprintDiff treats them as air. ONE set for both — when they
// disagreed, a dock blueprint's water cells were flagged "clear this" and
// mineAt can't dig water, an unbreakable error loop.
const PASSABLE = new Set(["air", "cave_air", "void_air", "water", "grass", "short_grass",
    "tall_grass", "snow", "dead_bush", "fern", "seagrass"]);

// Items whose placed block has a DIFFERENT id. Without this table every one
// of these fails "not a placeable block" — which is why the bot could never
// plant a single crop or lay redstone dust.
const ITEM_PLACES_BLOCK = {
    wheat_seeds: "wheat",
    beetroot_seeds: "beetroots",
    melon_seeds: "melon_stem",
    pumpkin_seeds: "pumpkin_stem",
    carrot: "carrots",
    potato: "potatoes",
    nether_wart: "nether_wart",
    cocoa_beans: "cocoa",
    redstone: "redstone_wire",
    string: "tripwire",
    sweet_berries: "sweet_berry_bush",
    glow_berries: "cave_vines",
    kelp: "kelp_plant",
    water_bucket: "water",
    lava_bucket: "lava",
};

// Blocks whose drops need collecting by hand — mineflayer's collectBlock
// plugin silently no-ops on these (mindcraft's mustCollectManually list).
const MANUAL_PICKUP = [
    "wheat", "carrots", "potatoes", "beetroots", "melon", "pumpkin",
    "sugar_cane", "bamboo", "cactus", "nether_wart", "cocoa", "sapling",
    "torch", "lantern", "flower", "tulip", "orchid", "allium", "bluet",
    "daisy", "dandelion", "poppy", "sunflower", "lilac", "rose_bush",
    "peony", "mushroom", "sweet_berry_bush", "cave_vines", "vine", "kelp",
    "seagrass", "lily_pad", "grass", "fern", "snow", "rail", "ladder",
    "sign", "banner", "carpet", "candle", "amethyst_cluster", "glow_lichen",
];

// How many items one piece of fuel smelts, in the order worth burning them.
// Wood comes last: it is what everything else is made of.
const FUELS = [
    [/^(coal|charcoal)$/, 8], [/^dried_kelp_block$/, 20], [/^blaze_rod$/, 12],
    [/^coal_block$/, 80], [/_planks$/, 1.5], [/_(log|wood|stem|hyphae)$/, 1.5], [/^lava_bucket$/, 100],
];
const FUEL_EXEMPT = /^(crimson|warped)_/;   // nether wood does not burn

function fuelPower(name) {
    if (FUEL_EXEMPT.test(name)) return 0;
    return FUELS.find(([re]) => re.test(name))?.[1] || 0;
}

// What each animal is bred with. A tamed animal only: horse, wolf, cat, llama.
const BREED_FOOD = {
    cow: ["wheat"], mooshroom: ["wheat"], sheep: ["wheat"], goat: ["wheat"],
    pig: ["carrot", "potato", "beetroot"],
    chicken: ["wheat_seeds", "beetroot_seeds", "melon_seeds", "pumpkin_seeds", "torchflower_seeds"],
    rabbit: ["carrot", "dandelion", "golden_carrot"],
    horse: ["golden_carrot", "golden_apple"], donkey: ["golden_carrot", "golden_apple"],
    wolf: ["beef", "porkchop", "chicken", "mutton", "rabbit", "cooked_beef", "cooked_porkchop", "cooked_chicken", "cooked_mutton"],
    cat: ["cod", "salmon"], ocelot: ["cod", "salmon"],
    llama: ["hay_block"], trader_llama: ["hay_block"],
    fox: ["sweet_berries", "glow_berries"],
    bee: ["dandelion", "poppy", "cornflower", "oxeye_daisy", "allium", "azure_bluet"],
    turtle: ["seagrass"], panda: ["bamboo"], axolotl: ["tropical_fish_bucket"],
    strider: ["warped_fungus"], hoglin: ["crimson_fungus"], frog: ["slime_ball"],
    camel: ["cactus"], sniffer: ["torchflower_seeds"], armadillo: ["spider_eye"],
};

// Registry order of villager professions (mindcraft's table).
const PROFESSIONS = ["none", "armorer", "butcher", "cartographer", "cleric", "farmer",
    "fisherman", "fletcher", "leatherworker", "librarian", "mason", "nitwit",
    "shepherd", "toolsmith", "weaponsmith"];

// Hostile by type but peaceful until provoked, or (the creaking) past
// harming: its heart is what breaks. guard() leaves them be.
const LEAVE_ALONE = new Set(["enderman", "zombified_piglin", "piglin", "creaking"]);
const GUARD_FIGHT_MS = 20000;              // one mob, before looking at the others again
const FISH_BITE_MS = 60000;                // a bite takes 5 to 30 s in the open
const SIGN_LINE_CHARS = 15;
const INVENTORY_MAX = 36 * 64;             // more than this of anything cannot be held
const SMELT_MAX_PER_CALL = 48;             // 10 s each: what fits a script with room to spare

// Blocks that answer a right-click themselves. Building against one takes a
// crouch, or the chest opens instead of the block going up.
const CLICKABLE = /chest$|^barrel$|shulker_box$|furnace$|^smoker$|_table$|anvil$|shelf$|_door$|trapdoor$|_fence_gate$|_button$|_bed$|_sign$|campfire$|^(grindstone|stonecutter|loom|lectern|hopper|dropper|dispenser|crafter|brewing_stand|beacon|jukebox|note_block|lever|bell|repeater|comparator|daylight_detector|cake|decorated_pot|composter|respawn_anchor)$/;
// What holds items and opens like a chest.
const STORAGE = /chest$|^barrel$|shulker_box$|^(hopper|dropper|dispenser)$/;
// These go on the side of a block, never on top of one.
const WALL_ONLY = /^(ladder|vine|glow_lichen|tripwire_hook)$/;

const SIDES = {
    up: new Vec3(0, 1, 0), down: new Vec3(0, -1, 0), north: new Vec3(0, 0, -1),
    south: new Vec3(0, 0, 1), west: new Vec3(-1, 0, 0), east: new Vec3(1, 0, 0),
};
function sideOf(name) {
    const side = SIDES[normalizeName(name)];
    if (!side) throw new Error(`"${name}" is not a side — use one of ${Object.keys(SIDES).join(", ")}`);
    return side;
}

// Taken off a plant or a hive with a right-click, which leaves it standing.
const PICKED_BY_HAND = {
    sweet_berries: { blocks: ["sweet_berry_bush"], ready: (p) => Number(p.age) >= 2 },
    glow_berries: { blocks: ["cave_vines", "cave_vines_plant"], ready: (p) => String(p.berries) === "true" },
    honeycomb: { blocks: ["beehive", "bee_nest"], ready: (p) => Number(p.honey_level) === 5, tool: "shears" },
    honey_bottle: { blocks: ["beehive", "bee_nest"], ready: (p) => Number(p.honey_level) === 5, tool: "glass_bottle" },
};
// What shears bring home whole.
const SHEARED = /_leaves$|^(vine|glow_lichen|short_grass|grass|fern|dead_bush|seagrass|nether_sprouts|hanging_roots|pale_hanging_moss|cobweb|bush|short_dry_grass|tall_dry_grass)$/;
// Plants that grow from their lowest block: cut above it and they come back.
const GROWS_FROM_THE_FOOT = /^(sugar_cane|bamboo|cactus|kelp|kelp_plant|twisting_vines_plant)$/;

// The benches that take things in slots and give one thing back.
const STATIONS = {
    anvil: { blocks: ["anvil", "chipped_anvil", "damaged_anvil"], inputs: 2 },
    grindstone: { blocks: ["grindstone"], inputs: 2 },
    smithing_table: { blocks: ["smithing_table"], inputs: 3 },
};
const BREW_MS = 20000;
const SMOKER_FOOD = /^(beef|porkchop|chicken|mutton|rabbit|cod|salmon|potato|kelp)$/;
const BLAST_ORE = /^raw_|_ore$|^ancient_debris$/;
const TAMEABLE = new Set(["wolf", "cat", "parrot"]);
const HORSE_KIND = new Set(["horse", "donkey", "mule", "llama", "trader_llama", "camel", "skeleton_horse", "zombie_horse"]);

function needsManualPickup(blockName) {
    return MANUAL_PICKUP.some((frag) => blockName.includes(frag));
}

/** Record that a way of obtaining an item didn't work, so the next plan
 *  prices that route higher and drifts to an alternative (mindcraft's
 *  failure-weighted method selection). Kept on the host so it survives
 *  across scripts, like the collect stickiness. */
function noteAcquisitionFailure(host, kind, item, source) {
    const fails = host._recipeFails || (host._recipeFails = {});
    const key = methodKey(item, { kind, source, from: source });
    fails[key] = (fails[key] || 0) + 1;
}

/** Nearest live entity matching `name`, by TOKEN subset in either direction
 *  — "jungle_boat" finds a plain "boat" and vice versa, while "pig" does NOT
 *  match "piglin". Usernames match exactly (case-insensitive). `fit` narrows
 *  the choice further. */
function nearestEntityByName(bot, name, maxDist = 48, fit = null) {
    const wanted = new Set(normalizeName(name).split("_").filter(Boolean));
    if (!wanted.size) return null;
    const subset = (a, b) => [...a].every((t) => b.has(t));
    let best = null, bestD = Infinity;
    for (const e of Object.values(bot.entities || {})) {
        if (!e?.position || !e.isValid || e === bot.entity) continue;
        const uname = (e.username || "").toLowerCase();
        const tokens = new Set(String(e.name || "").toLowerCase().split("_").filter(Boolean));
        const hit = (uname && uname === normalizeName(name))
            || (tokens.size && (subset(wanted, tokens) || subset(tokens, wanted)));
        if (!hit || (fit && !fit(e))) continue;
        const d = e.position.distanceTo(bot.entity.position);
        if (d < bestD && d <= maxDist) { bestD = d; best = e; }
    }
    return best;
}

/** The creature meant by a name, or by an id from query.entities: "that
 *  one", not whichever stands nearest. */
function pickEntity(bot, ref, maxDist = 48, fit = null) {
    if (!/^\d+$/.test(String(ref).trim())) return nearestEntityByName(bot, ref, maxDist, fit);
    const entity = bot.entities?.[Number(ref)];
    if (!entity?.isValid || !entity.position || entity === bot.entity) {
        throw new Error(`nothing here has the id ${ref} any more — query.entities() for what is around now`);
    }
    return entity;
}

/** The first block standing between two points, the one at `target` aside.
 *  Water, plants and the like do not count: they stop neither arrows nor
 *  clicks. */
function blockBetween(bot, from, to, target = null) {
    const ray = to.minus(from), length = ray.norm();
    if (length < 0.05 || !bot.world?.raycast) return null;
    const hit = bot.world.raycast(from, ray.scaled(1 / length), length);
    return hit && !(target && hit.position.equals(target)) ? hit : null;
}

function eyesOf(entity) {
    return entity.position.offset(0, (entity.height || 1.8) * 0.9, 0);
}

function canSee(bot, viewer, target) {
    return !blockBetween(bot, eyesOf(viewer), eyesOf(target));
}

/** Not wild: tamed, or somebody gave it a name. */
function belongsToSomeone(bot, entity) {
    if (entityMeta(bot, entity, "custom_name")) return true;
    const flags = Number(entityMeta(bot, entity, "flags") || 0);
    if (TAMEABLE.has(entity.name)) return !!(flags & 0x04) || !!entityMeta(bot, entity, "owneruuid");
    return HORSE_KIND.has(entity.name) && !!(flags & 0x02);
}

/** Get off whatever we ride, and see that it happened. Crouching is what
 *  does it; mineflayer's own dismount() jumps, which newer servers read as
 *  a horse's leap. */
async function leaveVehicle(host, ctl) {
    const bot = liveBot(host);
    const crouch = bot.supportFeature?.("newPlayerInputPacket");
    for (let i = 0; i < 10 && bot.vehicle; i++) {
        if (crouch) bot.setControlState("sneak", true);
        else bot.dismount();
        try { await wait(ctl, 200); } finally { if (crouch) bot.setControlState("sneak", false); }
    }
    return !bot.vehicle;
}

// In-game chat rate limits, enforced across scripts (see `chat`).
const CHAT_WINDOW_MS = 60000;
const CHAT_MAX_PER_WINDOW = 6;
const CHAT_REPEAT_MS = 30000;

/** Survival reach, eye to block centre. Past this the server rejects the
 *  swing and bot.dig grinds at air forever (mc-agent-neko's reach guard). */
const DIG_REACH = 4.6;
const DIFF_PLACE_MAX = 24;                 // blocks blueprintDiff hands over per turn
const DIFF_CLEAR_MAX = 12;
// Second-chance path search. bot.pathfinder.thinkTimeout is deliberately
// tight (3s) so ordinary walking stays responsive, but a long route or one
// that has to be DUG legitimately needs longer — and giving up there was
// reported as "could not reach the target", which reads as impossible.
const PATIENT_THINK_MS = 20000;

function eyeDistanceTo(bot, pos) {
    const eye = bot.entity.position.offset(0, bot.entity.height || 1.62, 0);
    return eye.distanceTo(new Vec3(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5));
}

/** Equip and VERIFY the server registered it. A place/use packet that
 *  arrives before the held-slot change resolves is applied to the previous
 *  item and silently dropped — the classic "the command ran but nothing
 *  happened" (mc-agent-neko's tick_confirm lesson). */
async function equipConfirmed(host, ctl, itemName, destination = "hand") {
    const bot = liveBot(host);
    const wanted = normalizeName(itemName);
    const held = destination === "hand" ? bot.heldItem : null;
    if (held && held.name === wanted) return held;
    const item = invItem(bot, wanted)
        || bot.inventory.items().find((i) => i.name === resolveName(bot.registry.itemsByName || {}, wanted, "item").name);
    if (!item) throw new Error(`no ${wanted} in inventory`);
    await bot.equip(item, destination);
    for (let i = 0; i < 10; i++) {
        throwIfAborted(ctl);
        const now = destination === "hand" ? bot.heldItem : bot.inventory.slots[bot.getEquipmentDestSlot(destination)];
        if (now && now.name === item.name) return now;
        await wait(ctl, 60);
    }
    throw new Error(`equipping ${wanted} did not register with the server — try again`);
}

class AbortError extends Error {
    constructor() { super("aborted by a newer directive"); this.aborted = true; }
}

function throwIfAborted(ctl) {
    if (ctl.signal.aborted) throw new AbortError();
}

/** Abortable sleep, capped so a generated `await wait(1e9)` can't wedge the
 *  script past the wall-clock guard's ability to explain why. */
function wait(ctl, ms) {
    const capped = Math.min(Math.max(0, Number(ms) || 0), 60000);
    return new Promise((resolve, reject) => {
        const t = setTimeout(() => { cleanup(); resolve(); }, capped);
        const onAbort = () => { cleanup(); reject(new AbortError()); };
        const cleanup = () => { clearTimeout(t); ctl.signal.removeEventListener("abort", onAbort); };
        ctl.signal.addEventListener("abort", onAbort);
    });
}

function liveBot(host) {
    if (!host.online) throw new Error("bot is not connected to the game right now");
    return host.bot;
}

/** LLMs write names every which way — "minecraft:stone_pickaxe",
 *  "Stone Pickaxe", "minecraft_stone_pickaxe". Normalize to the bare id. */
function normalizeName(name) {
    return String(name).trim().toLowerCase()
        .replace(/^minecraft[:_]/, "")
        .replace(/\s+/g, "_");
}

function levenshtein(a, b) {
    const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
    for (let j = 0; j <= b.length; j++) m[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            m[i][j] = Math.min(
                m[i - 1][j] + 1,
                m[i][j - 1] + 1,
                m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
            );
        }
    }
    return m[a.length][b.length];
}

/** Resolve a name against a registry dict with typo tolerance (idea from
 *  airi's getClosestBlockName): exact after normalization, else the closest
 *  key — auto-accepted when nearly right, suggested in the error otherwise. */
function resolveName(dict, name, kind) {
    const wanted = normalizeName(name);
    if (dict[wanted]) return dict[wanted];
    let bestKey = null, bestDist = Infinity;
    for (const key of Object.keys(dict)) {
        const d = levenshtein(wanted, key);
        if (d < bestDist) { bestDist = d; bestKey = key; if (!d) break; }
    }
    if (bestKey && bestDist <= 2) return dict[bestKey];
    throw new Error(
        `unknown ${kind} "${name}"${bestKey ? ` — did you mean "${bestKey}"?` : ""} (use exact minecraft ids like "oak_log")`,
    );
}

function itemByName(host, name) {
    return resolveName(host.bot?.registry?.itemsByName || {}, name, "item");
}

function blockByName(host, name) {
    return resolveName(host.bot?.registry?.blocksByName || {}, name, "block");
}

function invItem(bot, name) {
    return bot.inventory.items().find((i) => i.name === name) || null;
}

/** Total of an item across every stack of a list. */
function countIn(stacks, name) {
    return stacks.reduce((n, i) => n + (i.name === name ? i.count : 0), 0);
}

function countHeld(bot, name) {
    return countIn(bot.inventory.items(), name);
}

/** How many more of an item fit: empty slots plus the gaps in its stacks.
 *  Moving more than that leaves the rest on the cursor, in neither place
 *  (mindcraft's roomFor). */
function roomFor(stacks, emptySlots, name, stackSize) {
    return stacks.reduce((n, i) => n + (i.name === name ? Math.max(0, stackSize - i.count) : 0),
        emptySlots * stackSize);
}

/** A named metadata field of an entity. The index moves between versions,
 *  so it is looked up in the registry's own key list. */
function entityMeta(bot, entity, key) {
    const at = bot.registry.entitiesByName?.[entity.name]?.metadataKeys?.indexOf(key) ?? -1;
    return at >= 0 ? entity.metadata?.[at] : undefined;
}

/** A villager's trade. One without a job in the plains is all defaults, and
 *  servers do not send those: nothing said means "none". */
function professionOf(bot, entity) {
    const known = bot.registry.entitiesByName?.[entity.name]?.metadataKeys?.includes("villager_data");
    if (!known) return null;
    return PROFESSIONS[entityMeta(bot, entity, "villager_data")?.villagerProfession ?? 0] || null;
}

/** Wait for a server answer that may never come: stops at `ms` with a
 *  reason, and at once when the script is aborted. */
function bounded(ctl, promise, ms, what) {
    return new Promise((resolve, reject) => {
        const finish = (fn, value) => {
            clearTimeout(timer);
            ctl.signal.removeEventListener("abort", onAbort);
            fn(value);
        };
        const onAbort = () => finish(reject, new AbortError());
        const timer = setTimeout(() => finish(reject, new Error(`${what} (no answer within ${Math.round(ms / 1000)}s)`)), ms);
        if (ctl.signal.aborted) { onAbort(); return; }
        ctl.signal.addEventListener("abort", onAbort);
        promise.then((v) => finish(resolve, v), (e) => finish(reject, e));
    });
}

/** Walk until `pos` is within reach (no-op when it already is). */
async function approach(host, ctl, pos, range = NEAR_RANGE) {
    if (liveBot(host).entity.position.distanceTo(pos) > REACH_RANGE) {
        await gotoGoal(host, ctl, new goals.GoalNear(pos.x, pos.y, pos.z, range));
    }
    throwIfAborted(ctl);
}

/** Walk up to an entity that moves about, and stand next to it. */
async function approachEntity(host, ctl, entity) {
    if (liveBot(host).entity.position.distanceTo(entity.position) > 3) {
        await gotoGoal(host, ctl, new goals.GoalFollow(entity, 2));
    }
    throwIfAborted(ctl);
    if (!entity.isValid) throw new Error(`the ${entity.name} is gone`);
}

/** Open a block's window. A server that will not open one says nothing at
 *  all, so say what usually stands in the way. */
async function openWindow(host, ctl, block) {
    const bot = liveBot(host);
    try {
        return await bounded(ctl, bot.openBlock(block), 6000, "it did not open");
    } catch (e) {
        if (e.aborted) { bot.cancelWindowOpen?.(); throw e; }
        const lid = bot.blockAt(block.position.offset(0, 1, 0));
        throw new Error(`the ${block.name} at ${block.position} did not open`
            + (/chest$|shulker_box$/.test(block.name) && lid?.boundingBox === "block" && !lid.transparent
                ? ` — the ${lid.name} on top of it keeps the lid shut; mineAt(${lid.position.x}, ${lid.position.y}, ${lid.position.z}) first`
                : ` — it may be locked, protected by the server, or in use (${e.message})`));
    }
}

/** Nearest block of the given kinds, or null. */
function nearestBlock(bot, names, maxDistance = 32) {
    const ids = names.map((n) => bot.registry.blocksByName?.[n]?.id).filter((id) => id !== undefined);
    return ids.length ? bot.findBlock({ matching: ids, maxDistance }) : null;
}

/** Walk to a storage block and open it. */
async function openStorage(host, ctl, x, y, z) {
    const bot = liveBot(host);
    const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
    const block = bot.blockAt(pos);
    if (!block || !STORAGE.test(block.name)) {
        throw new Error(`no chest at ${pos} (found ${block?.name || "nothing"})`);
    }
    await approach(host, ctl, pos);
    return openWindow(host, ctl, bot.blockAt(pos));
}

function describeCounts(counts) {
    return Object.entries(counts).map(([n, c]) => `${c}x ${n}`).join(", ") || "nothing";
}

/** How many blocks of one type stand on top of each other from here up. */
function pileHeight(bot, pos, type) {
    let height = 0;
    while (height < 64 && bot.blockAt(pos.offset(0, height, 0))?.type === type) height += 1;
    return height;
}

/** Can one more of an item be carried? */
function hasRoomFor(bot, name) {
    const size = bot.registry.itemsByName?.[name]?.stackSize || 64;
    return roomFor(bot.inventory.items(), bot.inventory.emptySlotCount(), name, size) > 0;
}

/** The tool that brings a block home as itself (leaves, ice, glass, grass
 *  blocks): shears for greenery, silk touch for anything. */
function wholeBlockTool(bot, blockName) {
    const carried = bot.inventory.items();
    return (SHEARED.test(blockName) && carried.find((i) => i.name === "shears"))
        || carried.find((i) => enchantsOf(bot, i).some((e) => e.startsWith("silk_touch")) && !/_book$/.test(i.name)) || null;
}

/** Hold something else than `name`: anything, or an empty hand. */
async function putDown(bot, name) {
    const other = bot.inventory.items().find((i) => i.name !== name && !/_(sword|axe|pickaxe)$/.test(i.name));
    if (other) await bot.equip(other, "hand").catch(() => {});
    else await bot.unequip("hand").catch(() => {});
}

/** What it takes to mine a block, named by the LOWEST tool that will do. */
function toolLesson(bot, block) {
    const tool = requiredTool(bot.registry, block.name) || "a better tool";
    return `cannot harvest ${block.name} with current tools — need ${tool}: craft it now and retry (query.recipePlan("${tool}")). `
        + "The lowest tier that works is enough — a wooden pickaxe already mines stone and cobblestone";
}

/** Extra height to aim an arrow at, for how far it falls over a distance
 *  (gravity 0.05 and drag 0.99 per tick, vanilla's arrow). */
function arrowDrop(distance, speed) {
    let x = 0, y = 0, vx = speed, vy = 0;
    for (let t = 0; t < 200 && x < distance; t++) {
        x += vx; y += vy;
        vx *= 0.99; vy = vy * 0.99 - 0.05;
    }
    return -y;
}

/** Open sky overhead AND a way to step off: the bottom of a shaft has the
 *  first and not the second. */
class GoalOpenSky extends goals.Goal {
    constructor(bot) {
        super();
        this.bot = bot;
        this.tops = new Map();
        const at = bot.entity.position.floored();
        this.ceiling = Math.min((bot.game?.minY ?? -64) + (bot.game?.height ?? 384), at.y + 200);
        this.level = this.top(at.x, at.z) + 1;
    }

    /** Height of the highest solid block of a column (treetops aside). */
    top(x, z) {
        const key = `${x},${z}`;
        let top = this.tops.get(key);
        if (top === undefined) {
            top = this.ceiling;
            for (let block; top > -64; top--) {
                block = this.bot.blockAt(new Vec3(x, top, z), false);
                if (!block) { top = Infinity; break; }   // not loaded: unknown
                if (block.boundingBox === "block" && !block.name.endsWith("_leaves")) break;
            }
            this.tops.set(key, top);
        }
        return top;
    }

    heuristic(node) { return Math.max(0, this.level - node.y); }

    isEnd(node) {
        return this.top(node.x, node.z) < node.y
            && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => this.top(node.x + dx, node.z + dz) <= node.y);
    }
}

/** Nearest free spot to place a block: air with a solid, diggable floor,
 *  scanning rings around the bot (adapted from airi's getNearestFreeSpace). */
function nearestFreeSpace(bot, maxDist = 8) {
    const base = bot.entity.position.floored();
    for (let r = 2; r <= maxDist; r++) {
        for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
                if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;   // ring only
                for (let dy = -1; dy <= 1; dy++) {
                    const pos = base.offset(dx, dy, dz);
                    const at = bot.blockAt(pos);
                    const above = bot.blockAt(pos.offset(0, 1, 0));
                    const below = bot.blockAt(pos.offset(0, -1, 0));
                    if (!at || !above || !below) continue;
                    if (at.name !== "air" || above.name !== "air") continue;
                    if (below.boundingBox !== "block" || !below.diggable) continue;
                    return pos;
                }
            }
        }
    }
    return null;
}

/** Sweep dropped item entities near the bot, walking to each. Used after
 *  kills and digs — drops spawn a few hundred ms AFTER the event, so the
 *  first scan being empty means "keep waiting", not "no drops" (airi's
 *  hardest-won combat lesson). Grace window resets on every pickup. */
async function sweepDrops(host, ctl, { want = null, radius = 8, deadlineMs = 6000, graceMs = 1500 } = {}) {
    const bot = liveBot(host);
    const startedAt = Date.now();
    let lastFoundAt = Date.now();
    let collected = 0;
    while (Date.now() - startedAt < deadlineMs && Date.now() - lastFoundAt < graceMs + 400) {
        throwIfAborted(ctl);
        const pos = bot.entity.position;
        let target = null, best = Infinity;
        for (const e of Object.values(bot.entities || {})) {
            if (!e?.position || !e.isValid || e.name !== "item") continue;
            const d = e.position.distanceTo(pos);
            if (d > radius) continue;
            if (want) {
                const dropped = e.getDroppedItem?.();
                if (!dropped || dropped.name !== want) continue;
            }
            if (d < best) { best = d; target = e; }
        }
        if (!target) {
            await wait(ctl, 250);   // drops may still be spawning
            continue;
        }
        try {
            await gotoGoal(host, ctl, new goals.GoalNear(
                target.position.x, target.position.y, target.position.z, 1));
        } catch (e) {
            if (ctl.signal.aborted) throw e;
            break;   // unreachable drop — don't loop on it
        }
        await wait(ctl, 300);
        if (!target.isValid) { collected += 1; lastFoundAt = Date.now(); }
        else break;   // stood next to it and it's still there
    }
    return collected;
}

/** Block ids to mine when asked for `name`: the block itself (if it is
 *  one) PLUS every block that DROPS it as an item. Vanilla-critical:
 *  "cobblestone" must match stone (cobblestone rarely exists in the wild —
 *  it's what stone drops), "raw_iron" must match both iron ores, "diamond"
 *  both diamond ores. */
function sourceBlockIds(bot, name) {
    const registry = bot.registry;
    const wanted = normalizeName(name);
    // Crops and chance drops (flint, wheat seeds, saplings) are not in the
    // registry's `drops`, or point at the wrong plant.
    const crop = cropBlockFor(wanted);
    const special = (crop ? [crop] : chanceSources(registry, wanted))
        .map((n) => registry.blocksByName?.[n]?.id).filter((id) => id !== undefined);
    if (special.length) return special;
    const ids = new Set();
    const block = registry.blocksByName?.[wanted];
    if (block) ids.add(block.id);
    const item = registry.itemsByName?.[wanted];
    if (item) {
        for (const b of Object.values(registry.blocks || {})) {
            // Potted plants are decoration, never a source.
            if (b.name?.startsWith("potted_")) continue;
            if (b.drops && b.drops.includes(item.id)) ids.add(b.id);
        }
    }
    if (!ids.size) {
        if (item) {
            // Real item, but the world never drops it as a block — tools,
            // crafted goods, mob drops. Steer to the right verb.
            throw new Error(
                `nothing minable drops "${wanted}" — craft it (see query.recipePlan("${wanted}")) `
                + `or, if it's lying on the ground, use pickup("${wanted}")`,
            );
        }
        // Typo path: fuzzy-resolve across blocks+items, then retry.
        const merged = { ...registry.itemsByName, ...registry.blocksByName };
        const def = resolveName(merged, wanted, "block or item");
        return sourceBlockIds(bot, def.name);
    }
    return [...ids];
}

/** Pathfinder goal wrapper: abort clears the goal, which rejects the
 *  in-flight goto — map both flavors to AbortError so scripts see one
 *  shape. A stagnation watchdog (3×5s ticks with <1.5 blocks of movement,
 *  exempting mid-dig/mid-build phases) cancels a wedged path with a
 *  diagnosable reason instead of eating the whole script budget. */
async function gotoGoal(host, ctl, goal) {
    const bot = liveBot(host);
    throwIfAborted(ctl);
    // Walking is impossible while riding a boat/minecart/horse, and the
    // pathfinder just wedges — leaving the vehicle is what the caller means.
    if (bot.vehicle) {
        if (!await leaveVehicle(host, ctl)) throw new Error(`could not get off the ${bot.vehicle?.name || "vehicle"} to walk — try dismount() again`);
    }
    const onAbort = () => { try { bot.pathfinder.setGoal(null); } catch (e) { /* gone */ } };
    ctl.signal.addEventListener("abort", onAbort);
    let stagnant = 0;
    let lastPos = bot.entity.position.clone();
    const watchdog = setInterval(() => {
        try {
            if (!bot.entity) return;
            if (bot.pathfinder.isMining?.() || bot.pathfinder.isBuilding?.()) {
                stagnant = 0;
                lastPos = bot.entity.position.clone();
                return;
            }
            const moved = bot.entity.position.distanceTo(lastPos);
            lastPos = bot.entity.position.clone();
            stagnant = moved < 1.5 ? stagnant + 1 : 0;
            if (stagnant >= 3) { try { bot.pathfinder.setGoal(null); } catch (e) { /* fine */ } }
        } catch (e) { /* non-fatal */ }
    }, 5000);
    try {
        await bot.pathfinder.goto(goal);
    } catch (e) {
        if (ctl.signal.aborted) throw new AbortError();
        // The survival reflex layer SHARES this pathfinder: fleeing a mob,
        // climbing out of water and fighting back all take the goal away
        // (setGoal(null) / a goto of their own), which rejects our travel
        // with "Path was stopped before it could be completed". That is not
        // the destination being unreachable — it is the body saving itself,
        // and reporting it as a travel failure sent the model round the
        // same doomed retry every few seconds. Let the reflex finish, then
        // carry on to where we were going. (A reflex that sets a goal of its
        // own, as fleeing and fighting do, arrives as GoalChanged.)
        if (["PathStopped", "GoalChanged"].includes(e.name) && host.reflexes?.engaged) {
            const doing = host.reflexes.engaged;
            for (let i = 0; i < 24 && host.reflexes?.engaged; i++) await wait(ctl, 500);
            throwIfAborted(ctl);
            try {
                await bot.pathfinder.goto(goal);
                return;
            } catch (after) {
                if (ctl.signal.aborted) throw new AbortError();
                throw new Error(`travel was interrupted by your body's survival reflex (${doing}) and could not resume: ${after.message}. `
                    + "Deal with what is attacking you, then travel again");
            }
        }
        if (stagnant >= 3) {
            const p = bot.entity?.position?.floored();
            throw new Error(`navigation stalled — no progress for 15s${p ? ` at (${p.x}, ${p.y}, ${p.z})` : ""}. `
                + "Underground, in a pit, or walled in: call surface(). Otherwise dig through the obstacle (mineAt) or try a closer waypoint");
        }
        // "Took too long to decide path to goal" is the THINK BUDGET
        // expiring, not proof the target is unreachable — recovering a
        // death drop at y=50 or crossing a few hundred blocks needs a
        // search this size. One patient retry before we call it a failure;
        // the old behaviour reported "could not reach the target" and the
        // model believed it.
        const thoughtTooLong = String(e.message || "").includes("long to decide");
        if (thoughtTooLong) {
            const previous = bot.pathfinder.thinkTimeout;
            bot.pathfinder.thinkTimeout = PATIENT_THINK_MS;
            try {
                await bot.pathfinder.goto(goal);
                return;
            } catch (again) {
                if (ctl.signal.aborted) throw new AbortError();
                throw new Error(`no path found to the target after searching for ${PATIENT_THINK_MS / 1000}s`
                    + ` (${again.message}) — it is out of path range (${bot.pathfinder.searchRadius} blocks) or sealed off.`
                    + " Travel toward it in stages with closer waypoints, or surface() first if you are underground");
            } finally {
                bot.pathfinder.thinkTimeout = previous;
            }
        }
        throw new Error(`could not reach the target (${e.message})`);
    } finally {
        clearInterval(watchdog);
        ctl.signal.removeEventListener("abort", onAbort);
    }
}

/** The player entity for `name`, forgivingly. Directives arrive with the
 *  user's REAL name ("follow Johnny") while the world only knows their
 *  character ("Codemarchant"), so an exact miss falls back to the only other
 *  player present — which in a single-player world is always the right
 *  answer. A miss otherwise names who IS here, instead of a dead end. */
function findPlayerEntity(bot, name) {
    const wanted = String(name || "").toLowerCase();
    const others = Object.values(bot.players || {})
        .filter((p) => p?.username && p.username !== bot.username);
    const exact = others.find((p) => p.username === name)
        || others.find((p) => p.username.toLowerCase() === wanted);
    const chosen = exact || (others.length === 1 ? others[0] : null);
    if (!chosen) {
        const names = others.map((p) => p.username);
        throw new Error(names.length
            ? `no player called "${name}" here — these are: ${names.join(", ")}`
            : `no other players are in the world right now`);
    }
    if (!chosen.entity) {
        throw new Error(`${chosen.username} is in the world but too far away to see — walk their way first`);
    }
    return chosen.entity;
}

/** Build the skill + query surface for one script run. Everything is bound
 *  to `ctl` so aborting the controller stops the whole script. */
function buildRuntime(host, ctl, io) {
    /** Walk to a villager and open its trades. Without an id: the nearest
     *  grown one with a job (babies, nitwits and the jobless have none). */
    const openTrades = async (villagerId) => {
        const bot = liveBot(host);
        const here = bot.entity.position;
        const all = Object.values(bot.entities || {})
            .filter((e) => e?.isValid && e.position && ["villager", "wandering_trader"].includes(e.name) && e.position.distanceTo(here) <= 48)
            .sort((a, b) => a.position.distanceTo(here) - b.position.distanceTo(here));
        const villager = villagerId === null || villagerId === undefined
            ? all.find((e) => entityMeta(bot, e, "baby") !== true && !["none", "nitwit"].includes(professionOf(bot, e)))
            : all.find((e) => e.id === Number(villagerId));
        if (!villager) {
            throw new Error(all.length
                ? `no such villager to trade with — nearby: ${all.slice(0, 8).map((e) => `${e.id} (${entityMeta(bot, e, "baby") === true ? "baby" : professionOf(bot, e) || e.name})`).join(", ")}`
                : "no villager or wandering trader within 48 blocks");
        }
        await approachEntity(host, ctl, villager);
        let window;
        try {
            window = await bounded(ctl, bot.openVillager(villager), 8000, "it did not open its trades");
        } catch (e) {
            if (e.aborted) throw e;
            // The trade list can be what never came, with the window open.
            if (bot.currentWindow) { try { bot.closeWindow(bot.currentWindow); } catch (e2) { /* fine */ } }
            throw new Error(`the ${professionOf(bot, villager) || villager.name} has nothing to trade right now: ${e.message}. Asleep, a baby, or without a job?`);
        }
        return { villager, window };
    };

    /** Berries and honey: a right-click takes them and leaves the plant. */
    const pickByHand = async (itemName, wanted) => {
        const bot = liveBot(host);
        const from = PICKED_BY_HAND[itemName];
        const ids = from.blocks.map((n) => bot.registry.blocksByName?.[n]?.id).filter((id) => id !== undefined);
        const start = countHeld(bot, itemName);
        const got = () => countHeld(bot, itemName) - start;
        const done = new Set();
        let growing = 0;
        while (got() < wanted) {
            throwIfAborted(ctl);
            if (!hasRoomFor(bot, itemName)) throw new Error(`inventory is FULL (gathered ${got()}x ${itemName} so far) — deposit or discard something first`);
            const plants = bot.findBlocks({ matching: ids, maxDistance: 48, count: 256 })
                .filter((p) => !done.has(String(p))).map((p) => bot.blockAt(p)).filter(Boolean);
            growing = plants.filter((b) => !from.ready(b.getProperties())).length;
            const next = plants.find((b) => from.ready(b.getProperties()));
            if (!next) break;
            done.add(String(next.position));
            try {
                await approach(host, ctl, next.position);
                if (from.tool) await equipConfirmed(host, ctl, from.tool);
                // Bone meal in hand would be used on the bush instead.
                else if (bot.heldItem?.name === "bone_meal") await putDown(bot, "bone_meal");
                await bot.activateBlock(bot.blockAt(next.position));
                await sweepDrops(host, ctl, { radius: 5, deadlineMs: 3000, graceMs: 600 });
            } catch (e) {
                if (ctl.signal.aborted) throw new AbortError();
                if (from.tool && !countHeld(bot, from.tool)) throw new Error(`taking ${itemName} from a hive needs ${from.tool} (gathered ${got()} so far)`);
                /* out of reach — the next one */
            }
        }
        if (got() < wanted) {
            throw new Error(`only gathered ${got()}/${wanted} ${itemName} — nothing else ripe within 48 blocks`
                + (growing ? ` (${growing} not ready yet)` : ""));
        }
        return { gathered: got() };
    };

    /** Dip a bucket or bottle into still water or lava. Clicking the block
     *  does nothing: the server follows our gaze to the liquid itself. */
    const fillFrom = async (itemName, pos) => {
        const bot = liveBot(host);
        const asked = bot.blockAt(pos);
        const filled = itemName === "glass_bottle" ? "potion" : `${asked.name}_bucket`;
        if (itemName === "glass_bottle" && asked.name !== "water") throw new Error("a glass_bottle only takes water");
        const still = (b) => b?.name === asked.name && Number(b.getProperties().level) === 0;
        const from = still(asked) ? asked : bot.findBlocks({ point: pos, matching: asked.type, maxDistance: 8, count: 128 })
            .map((p) => bot.blockAt(p)).find(still);
        if (!from) throw new Error(`the ${asked.name} at ${pos} is flowing — only its still source can be scooped up; look for it with query.findBlocks("${asked.name}")`);
        const target = () => from.position.offset(0.5, 0.9, 0.5);
        const inReach = () => eyesOf(bot.entity).distanceTo(target()) <= 4.3 && !blockBetween(bot, eyesOf(bot.entity), target());
        if (!inReach()) {
            await gotoGoal(host, ctl, new goals.GoalNear(from.position.x, from.position.y + 1, from.position.z, 2));
            if (!inReach()) throw new Error(`cannot get a clear view of the ${from.name} at ${from.position} — stand beside it first`);
        }
        await equipConfirmed(host, ctl, itemName);
        const before = countHeld(bot, filled);
        await bot.lookAt(target(), true);
        await wait(ctl, 100);
        bot.activateItem();
        for (let i = 0; i < 12 && countHeld(bot, filled) === before; i++) await wait(ctl, 100);
        if (countHeld(bot, filled) === before && bot.game?.gameMode !== "creative") {
            throw new Error(`the ${itemName} stayed empty — is there room in the inventory for the ${filled}?`);
        }
        return { filled, from: from.name };
    };

    /** Empty a bucket into the cell at `cell`, off a block next to it. */
    const pourInto = async (itemName, cell) => {
        const bot = liveBot(host);
        const at = bot.blockAt(cell);
        if (!at || !PASSABLE.has(at.name)) throw new Error(`${cell} is taken by ${at?.name || "an unloaded chunk"} — pour into an open cell`);
        const walls = () => Object.values(SIDES)
            .map((s) => ({ pos: cell.minus(s), face: cell.minus(s).offset(0.5, 0.5, 0.5).plus(s.scaled(0.5)) }))
            .filter((w) => bot.blockAt(w.pos)?.boundingBox === "block");
        if (!walls().length) throw new Error(`nothing solid next to ${cell} to pour against`);
        const visible = () => walls().find((w) => eyesOf(bot.entity).distanceTo(w.face) <= 4.3
            && !blockBetween(bot, eyesOf(bot.entity), w.face, w.pos));
        if (!visible()) await gotoGoal(host, ctl, new goals.GoalNear(cell.x, cell.y, cell.z, 2));
        const wall = visible();
        if (!wall) throw new Error(`cannot see a place to pour at ${cell} from here — clear the way first`);
        await equipConfirmed(host, ctl, itemName);
        const liquid = itemName === "lava_bucket" ? "lava" : "water";
        await bot.lookAt(wall.face, true);
        await wait(ctl, 100);
        bot.activateItem();
        const poured = () => bot.blockAt(cell)?.name === liquid || !countHeld(bot, itemName);
        for (let i = 0; i < 12 && !poured(); i++) await wait(ctl, 100);
        if (!poured()) throw new Error(`the ${itemName} did not empty at ${cell}`);
        const now = bot.blockAt(cell)?.name;
        return { poured: liquid, at: { x: cell.x, y: cell.y, z: cell.z },
            ...(now !== liquid ? { note: `there is ${now} at that spot now${/nether/.test(bot.game?.dimension || "") ? " — water boils away in the nether" : ""}` } : {}) };
    };
    const POURED = /^(water|lava|cod|salmon|pufferfish|tropical_fish|axolotl|tadpole)_bucket$/;

    const describeTrade = (t, i) => {
        const side = (item, count) => {
            const enchants = enchantsOf(liveBot(host), item);
            return { name: item.name, count, ...(enchants.length ? { enchants } : {}) };
        };
        return {
            index: i + 1,
            wants: [side(t.inputItem1, t.realPrice ?? t.inputItem1.count),
                ...(t.hasItem2 ? [side(t.inputItem2, t.inputItem2.count)] : [])],
            gives: side(t.outputItem, t.outputItem.count),
            left: t.tradeDisabled ? 0 : t.maximumNbTradeUses - t.nbTradeUses,
        };
    };

    const skills = {
        /** Say something in game chat. Also relayed to the companion — the
         *  voice side must hear what the game side says, or their world
         *  models silently diverge.
         *
         *  Throttled ACROSS scripts, not just within one: a re-planning
         *  loop once produced a line a second, which floods the server's
         *  chat for every player on it. Suppression is silent and reported
         *  back to the model rather than thrown, so it can't turn a chatty
         *  script into a failed one. */
        chat: async (message) => {
            throwIfAborted(ctl);
            const text = String(message).slice(0, 250);
            const now = Date.now();
            const log = host._chatLog || (host._chatLog = []);
            while (log.length && now - log[0].at > CHAT_WINDOW_MS) log.shift();
            if (log.some((c) => c.text === text && now - c.at < CHAT_REPEAT_MS)) {
                return { said: false, suppressed: "you already said exactly that a moment ago" };
            }
            if (log.length >= CHAT_MAX_PER_WINDOW) {
                return { said: false, suppressed: `too many messages (${CHAT_MAX_PER_WINDOW} in ${CHAT_WINDOW_MS / 1000}s) — let the conversation breathe` };
            }
            log.push({ text, at: now });
            liveBot(host).chat(text);
            io.chat?.(text);
            return { said: true };
        },

        /** Walk to coordinates (stops within `range` blocks). */
        goTo: async (x, y, z, range = NEAR_RANGE) => {
            const bot = liveBot(host);
            let ty = Math.floor(y);
            // Coordinates of a ground block mean "stand THERE", not "dig a
            // silly hole into it" — nudge one up when the target is solid
            // with standing room above.
            const at = bot.blockAt(new Vec3(Math.floor(x), ty, Math.floor(z)));
            const up1 = bot.blockAt(new Vec3(Math.floor(x), ty + 1, Math.floor(z)));
            const up2 = bot.blockAt(new Vec3(Math.floor(x), ty + 2, Math.floor(z)));
            if (at?.boundingBox === "block" && up1?.name === "air" && up2?.name === "air") ty += 1;
            await gotoGoal(host, ctl, new goals.GoalNear(Math.floor(x), ty, Math.floor(z), range));
        },

        /** Walk to a player. */
        goToPlayer: async (name, range = NEAR_RANGE) => {
            const bot = liveBot(host);
            const entity = findPlayerEntity(bot, name);
            await gotoGoal(host, ctl, new goals.GoalFollow(entity, range));
        },

        /** Follow a player until stop()/interrupt. Returns immediately. */
        followPlayer: async (name, range = 3) => {
            const bot = liveBot(host);
            const entity = findPlayerEntity(bot, name);
            if (bot.vehicle) await leaveVehicle(host, ctl);
            host.follow(entity.username || name, Math.max(1, Number(range) || 3));
            // A follow outlives the script — make interrupts end it, or the
            // old follow fights the next directive for the body.
            ctl.signal.addEventListener("abort", () => host.unfollow(), { once: true });
            return { following: entity.username || name };
        },

        /** Board the nearest matching rideable entity (boat, minecart,
         *  horse…) — walks over first if needed, verifies the mount took. */
        mount: async (name = "boat") => {
            throwIfAborted(ctl);
            const bot = liveBot(host);
            if (bot.vehicle) throw new Error("already riding something — dismount() first");
            const best = pickEntity(bot, name, 48, (e) => (e.passengers?.length || 0) < (/boat|raft/.test(e.name || "") ? 2 : 1));
            if (!best) {
                throw new Error(`no free "${name}" nearby — query.entities("${name}") to see what's actually around`);
            }
            const bestD = best.position.distanceTo(bot.entity.position);
            if (bestD > 3) {
                await gotoGoal(host, ctl, new goals.GoalNear(best.position.x, best.position.y, best.position.z, 2));
            }
            throwIfAborted(ctl);
            bot.mount(best);
            for (let i = 0; i < 10 && !bot.vehicle; i++) await wait(ctl, 200);
            if (!bot.vehicle) {
                throw new Error(`mounting the ${best.name || name} did not take — it may be occupied, or drifted out of reach`);
            }
            return { mounted: best.name || name };
        },

        /** Get off whatever we're riding. Safe to call when not riding. */
        dismount: async () => {
            const bot = liveBot(host);
            if (!bot.vehicle) return { dismounted: false, note: "not riding anything" };
            if (!await leaveVehicle(host, ctl)) throw new Error("could not dismount — is there room to stand beside it?");
            return { dismounted: true };
        },

        /** Full-body stop: movement, combat, digging, item use, controls. */
        stop: async () => {
            const bot = liveBot(host);
            host.unfollow?.();
            try { bot.pathfinder.setGoal(null); } catch (e) { /* fine */ }
            try { bot.pvp.stop(); } catch (e) { /* fine */ }
            try { bot.stopDigging(); } catch (e) { /* fine */ }
            try { bot.deactivateItem(); } catch (e) { /* fine */ }
            try { bot.clearControlStates(); } catch (e) { /* fine */ }
        },

        /** Escape underground: pathfind upward in steps — digging what the
         *  current tools allow, scaffolding with inventory blocks — and
         *  shift sideways when the column above is blocked, until open sky.
         *  THE way out of caves, holes and enclosures; replaces the
         *  hopeless pattern of hand-rolled pillar/bridge micro-plans. */
        surface: async () => {
            const bot = liveBot(host);
            if (/nether/.test(bot.game?.dimension || "")) throw new Error("there is no sky in the nether — goTo the portal instead");
            let lastError = null;
            // Deep down the way up goes in stages: the search has a radius.
            for (let round = 0; round < 12; round++) {
                throwIfAborted(ctl);
                const pos = bot.entity.position.floored();
                const sky = new GoalOpenSky(bot);
                if (sky.isEnd(pos)) return { surfaced: true, at: { x: pos.x, y: pos.y, z: pos.z } };
                try {
                    await gotoGoal(host, ctl, sky.level - pos.y > 32 ? new goals.GoalY(pos.y + 24) : sky);
                } catch (e) {
                    if (ctl.signal.aborted) throw e;
                    lastError = e;
                    // This column won't rise — sidestep and try another.
                    try {
                        await skills.moveAway(10);
                    } catch (e2) {
                        if (ctl.signal.aborted) throw e2;
                    }
                }
            }
            throw new Error("couldn't reach open sky from here"
                + (lastError ? ` (last obstacle: ${lastError.message})` : "")
                + " — the rock above may need a pickaxe I don't have; craft/fetch one, or query.map({view:\"cross\"}) to find a cave route");
        },

        /** Relocate a random-ish distance away — the recovery move when a
         *  search came up empty ("no oak_log within 64 blocks"). */
        moveAway: async (distance = 20) => {
            const bot = liveBot(host);
            const d = Math.min(Math.max(5, distance | 0 || 20), 64);
            const pos = bot.entity.position;
            for (let attempt = 0; attempt < 8; attempt++) {
                throwIfAborted(ctl);
                const angle = Math.random() * Math.PI * 2;
                const x = Math.floor(pos.x + Math.cos(angle) * d);
                const z = Math.floor(pos.z + Math.sin(angle) * d);
                try {
                    await gotoGoal(host, ctl, new goals.GoalXZ(x, z));
                    return;
                } catch (e) {
                    if (ctl.signal.aborted) throw e;
                    /* unreachable direction — spin again */
                }
            }
            throw new Error(`couldn't find a walkable direction ${d} blocks away`);
        },

        /** Collect `count` of a block type (finds, walks, mines with the
         *  right tool, picks up drops). */
        collect: async (blockName, count = 1) => {
            const bot = liveBot(host);
            const wanted = Math.min(Math.max(1, count | 0), INVENTORY_MAX);
            // Track the actual ITEM arriving in inventory — the collect
            // plugin silently no-ops when the tool can't harvest, so "I ran
            // N times" is NOT "I have N items" (airi's worst-bug lesson).
            const itemName = normalizeName(blockName);
            // A crop is only worth cutting ripe, and gets sown again.
            if (cropBlockFor(itemName)) {
                const got = await skills.harvest(itemName, wanted);
                if (got.gathered < wanted) {
                    throw new Error(`only gathered ${got.gathered}/${wanted} ${itemName} — `
                        + (got.stoppedBy || `nothing else ripe within 32 blocks${got.stillGrowing ? ` (${got.stillGrowing} still growing)` : ""}`));
                }
                return { gathered: got.gathered };
            }
            if (PICKED_BY_HAND[itemName]) return pickByHand(itemName, wanted);
            let ids = sourceBlockIds(bot, blockName);
            const blockNamed = (id) => bot.registry.blocks[id]?.name || "";
            // Drops only now and then (flint, seeds, saplings, apples): an
            // empty block is no failure, so many more of them may be tried.
            const byChance = chanceSources(bot.registry, itemName).length > 0;
            // Keep what we came for out of the pathfinder's building
            // blocks, or a tree is climbed on its own logs.
            const reserved = bot.reserved_blocks || (bot.reserved_blocks = new Map());
            reserved.clear();
            if (/_(log|stem|planks)$|^glass$|sand$|^gravel$/.test(itemName)) reserved.set(itemName, Date.now() + 5 * 60000);
            const countItem = () => countHeld(bot, itemName);
            const trackable = !!bot.registry.itemsByName?.[itemName];
            // Protected blocks — chests, beds, furnaces, the user's things —
            // are in the pathfinder's no-break list, and collectBlock shares
            // those movements. It therefore REFUSES to break one, silently,
            // and the verification below reports "gathered 0" with a guess
            // about tools or a full inventory. That guess sent the bot round
            // the same loop forever. These are made, not mined: say so.
            const noBreak = bot.collectBlock?.movements?.blocksCantBreak;
            if (ids.length && noBreak?.size && ids.every((id) => noBreak.has(id))) {
                throw new Error(`${blockName} is protected from mining — breaking one is never allowed (it may be the user's). `
                    + `Make it instead: query.recipePlan("${itemName}") gives the recipe, then craft("${itemName}")`);
            }
            // Planks, glass panes, torches: the nearest one is part of
            // somebody's house. Cobblestone is taken from stone, not walls.
            const wild = ids.filter((id) => !isPlacedByPeople(bot.registry, blockNamed(id)));
            if (wild.length) ids = wild;
            else {
                throw new Error(`${blockName} is something people build with, so whatever stands around belongs to a building. `
                    + `Make it instead: query.recipePlan("${itemName}"). To take down one you are allowed to, use query.findBlocks and mineAt(x, y, z)`);
            }
            if (bot.game?.gameMode === "creative") {
                throw new Error("this world is in creative mode, where broken blocks drop nothing — ask a player for the items");
            }
            // Stone-class trap: the block exists but drops something ELSE
            // (stone → cobblestone, grass_block → dirt). The inventory
            // verification could never pass — fail up-front with the real
            // conversion path instead of a misleading "wrong tool?". Unless
            // we carry what brings the block home as it is.
            let whole = null;
            if (trackable && !byChance) {
                const itemId = bot.registry.itemsByName[itemName].id;
                const dropsWanted = ids.some((id) => bot.registry.blocks[id]?.drops?.includes(itemId));
                if (!dropsWanted) {
                    whole = wholeBlockTool(bot, itemName);
                    const dropName = bot.registry.items[bot.registry.blocks[ids[0]]?.drops?.[0]]?.name;
                    if (!whole) {
                        const need = SHEARED.test(itemName) ? "shears" : "a silk touch tool";
                        throw new Error(dropName && dropName !== "air"
                            ? `mining ${blockName} drops ${dropName}, never ${itemName} itself (that takes ${need}) — collect("${dropName}") and see query.recipePlan("${itemName}") to convert it`
                            : `mining ${blockName} drops nothing without ${need} — see query.recipePlan("${itemName}") for how to obtain it`);
                    }
                }
            }
            const movements = bot.collectBlock?.movements;
            const diggable = (block) => {
                if (needsManualPickup(block.name) || !movements?.safeToBreak) return true;
                try { return !!movements.safeToBreak(block); } catch (e) { return true; }
            };
            const refused = new Set();     // would not break, or could not be reached: not again in this call
            const start = trackable ? countItem() : 0;
            let gathered = 0, inARow = 0, empty = 0, lastError = "";
            /** The next block to go for, nearest first. */
            const nextBlock = () => {
                // Target stickiness across turns: every new script re-picks
                // "nearest", which drifts to a different block each turn and
                // cancels the path already in flight. Keep working the same
                // one while it is still valid.
                const sticky = host._collectSticky;
                if (sticky && sticky.name === blockName && Date.now() - sticky.at < 60000 && !refused.has(String(sticky.pos))) {
                    const b = bot.blockAt(sticky.pos);
                    if (b && ids.includes(b.type)) return b;
                }
                const near = bot.findBlocks({ matching: ids, maxDistance: 64, count: 48 + refused.size })
                    .filter((p) => !refused.has(String(p)))
                    .map((p) => bot.blockAt(p)).filter(Boolean);
                const able = near.filter(diggable);
                if (near.length && !able.length) {
                    throw new Error(`the ${blockName} within reach lies against lava or water, or holds up something that would fall (gathered ${gathered} so far) — moveAway(30) and look elsewhere`);
                }
                // Cane, bamboo and cactus grow back from the lowest block.
                return able.find((b) => GROWS_FROM_THE_FOOT.test(b.name) && bot.blockAt(b.position.offset(0, -1, 0))?.type === b.type)
                    || able[0] || null;
            };
            const maxTries = byChance ? Math.min(wanted * 25, 400) : wanted * 2 + 8;
            for (let i = 0; i < maxTries && gathered < wanted; i++) {
                throwIfAborted(ctl);
                if (trackable ? !hasRoomFor(bot, itemName) : bot.inventory.emptySlotCount() === 0) {
                    throw new Error(`inventory is FULL (gathered ${gathered}x ${blockName} so far) — deposit or discard something first`);
                }
                const block = nextBlock();
                if (!block) {
                    host._collectSticky = null;
                    // This route came up empty — future plans price it higher.
                    for (const id of ids) noteAcquisitionFailure(host, "gather", itemName, blockNamed(id));
                    throw new Error(`no ${refused.size ? "other " : ""}${blockName} (or any block that drops it) found within 64 blocks (gathered ${gathered} so far${lastError ? `; the last one: ${lastError}` : ""}) — try moveAway(30) and search again`);
                }
                host._collectSticky = { name: blockName, pos: block.position, at: Date.now() };
                // Tool gate: equip the right tool, then verify we can
                // actually harvest — digging unharvestable blocks wastes
                // time and yields nothing.
                if (whole) await bot.equip(whole, "hand");
                else {
                    try { await bot.tool.equipForBlock(block); } catch (e) { /* bare hands */ }
                    // Shears are the quickest through leaves and grass, and
                    // bring the leaves home: never a sapling or an apple.
                    if (byChance && bot.heldItem?.name === "shears") await putDown(bot, "shears");
                }
                if (!block.canHarvest(bot.heldItem ? bot.heldItem.type : null)) {
                    // The tool-progression lesson belongs HERE, at the one
                    // moment it is true, rather than in every prompt: the
                    // model used to treat a missing tool as a dead end.
                    throw new Error(toolLesson(bot, block));
                }
                const before = trackable ? countItem() : 0;
                const pile = pileHeight(bot, block.position, block.type);
                const onAbort = () => { try { bot.collectBlock.cancelTask(); } catch (e) { /* fine */ } };
                ctl.signal.addEventListener("abort", onAbort);
                try {
                    const plant = needsManualPickup(block.name);
                    if (plant || byChance || whole) {
                        // The collectBlock plugin silently no-ops on crops,
                        // saplings, torches and flowers, and picks its own
                        // tool — dig by hand and sweep the drops instead.
                        const { x, y, z } = block.position;
                        await gotoGoal(host, ctl, plant ? new goals.GoalNear(x, y, z, 2)
                            : new goals.GoalLookAtBlock(block.position, bot.world, { reach: 4 }));
                        throwIfAborted(ctl);
                        const fresh = bot.blockAt(block.position);
                        if (fresh && ids.includes(fresh.type)) await bot.dig(fresh, true);
                        await sweepDrops(host, ctl, { radius: 5, deadlineMs: 3000, graceMs: 600 });
                    } else {
                        await bot.collectBlock.collect(block);
                    }
                    if (pileHeight(bot, block.position, block.type) >= pile) {
                        // It came back, or was never touched. Going by the
                        // block alone, every dig into a heap of sand or
                        // gravel failed: the next one drops into its place.
                        throw new Error(`${block.name} at ${block.position} would not break`);
                    }
                    inARow = 0;
                } catch (e) {
                    if (ctl.signal.aborted) throw new AbortError();
                    lastError = e.message;
                    refused.add(String(block.position));
                    host._collectSticky = null;
                    inARow += 1;
                    // Two strikes was too few for an ABUNDANT resource: a
                    // pair of path blips on a forest full of trees ended the
                    // gather, and the model then went hunting for wood types
                    // that don't exist in the biome.
                    if (inARow >= 4) {
                        noteAcquisitionFailure(host, "gather", itemName, block.name);
                        throw new Error(`collecting ${blockName} keeps failing: ${e.message} (gathered ${gathered} so far)`);
                    }
                    continue;   // transient (path blip, block vanished) — try the next one
                } finally {
                    ctl.signal.removeEventListener("abort", onAbort);
                }
                if (!trackable) { gathered += 1; continue; }   // no such item — trust the plugin
                if (countItem() <= before && !byChance) {
                    // Mined but nothing arrived — sweep drops once, then
                    // recount before declaring divergence. One can roll off
                    // a ledge; two in a row is a pattern.
                    await sweepDrops(host, ctl, { radius: 6, deadlineMs: 2500, graceMs: 800 });
                    empty = countItem() > before ? 0 : empty + 1;
                    if (empty >= 2) {
                        throw new Error(`mined ${block.name} but no ${itemName} reached the inventory (wrong tool? out of reach?) — gathered ${gathered} so far`);
                    }
                }
                gathered = Math.max(0, countItem() - start);
            }
            if (gathered < wanted) {
                throw new Error(`only gathered ${gathered}/${wanted} ${blockName}`
                    + (byChance ? " (it only drops now and then — call it again to keep trying)" : ""));
            }
            return { gathered };
        },

        /** Cut ripe crops, pick them up and sow the field again. Young
         *  plants are left alone: cutting one gives a seed back and nothing
         *  else. cropName null = every kind; count null = the whole field.
         *  (Ripeness table and sow-again idea from mindcraft's
         *  collectBlock.) */
        harvest: async (cropName = null, count = null) => {
            const bot = liveBot(host);
            const only = cropName ? cropBlockFor(normalizeName(cropName)) : null;
            if (cropName && !only) {
                throw new Error(`"${cropName}" is not a field crop — harvest() knows ${Object.values(CROPS).map((c) => c.item).join(", ")}; use collect("${cropName}") for anything else`);
            }
            const kinds = (only ? [only] : Object.keys(CROPS)).filter((n) => bot.registry.blocksByName[n]);
            const ids = kinds.map((n) => bot.registry.blocksByName[n].id);
            const held = () => kinds.reduce((n, k) => n + countHeld(bot, CROPS[k].item), 0);
            const ripe = (b) => Number(b.getProperties().age) >= CROPS[b.name].ripe;
            const before = held();
            const wanted = count === null ? Infinity : Math.max(1, count | 0);
            const skip = new Set();     // out of reach this time round
            const bare = [];            // cut and not sown again yet
            let cut = 0, sown = 0, uncollected = 0, growing = 0, stoppedBy = null;
            const settle = async () => {
                await sweepDrops(host, ctl, { radius: 8, deadlineMs: 8000, graceMs: 800 });
                uncollected = 0;
                for (const { pos, crop } of bare.splice(0)) {
                    // One goes back for every one cut, also where the crop
                    // is its own seed: "get me 30 carrots" must not leave
                    // the field empty. The count is taken after this.
                    const seed = CROPS[crop].seed;
                    if (!countHeld(bot, seed)) continue;
                    try {
                        await skills.sow(seed, pos.x, pos.y - 1, pos.z);
                        sown += 1;
                    } catch (e) {
                        if (ctl.signal.aborted) throw e;
                        /* this one stays bare */
                    }
                }
            };
            for (let i = 0; i < 128; i++) {
                throwIfAborted(ctl);
                if (held() - before + uncollected >= wanted) {
                    await settle();
                    if (held() - before >= wanted) break;
                }
                const plants = bot.findBlocks({ matching: ids, maxDistance: 32, count: 512 })
                    .map((p) => bot.blockAt(p)).filter(Boolean);
                growing = plants.filter((b) => !ripe(b)).length;
                const next = plants.find((b) => ripe(b) && !skip.has(String(b.position)));
                if (!next) break;
                // Cut with no room to carry it, it rots on the field.
                if (!hasRoomFor(bot, CROPS[next.name].item)) {
                    stoppedBy = "inventory is FULL — deposit or discard something first";
                    break;
                }
                try {
                    await approach(host, ctl, next.position);
                    await bot.dig(bot.blockAt(next.position), true);
                } catch (e) {
                    if (ctl.signal.aborted) throw new AbortError();
                    skip.add(String(next.position));
                    continue;
                }
                cut += 1;
                uncollected += 1;
                bare.push({ pos: next.position, crop: next.name });
                if (bare.length >= 8) await settle();
            }
            if (bare.length) await settle();
            if (!cut && stoppedBy) throw new Error(stoppedBy);
            if (!cut) {
                throw new Error(`no ripe ${cropName || "crops"} within reach (searched 32 blocks`
                    + (growing ? `; ${growing} still growing — they need time, or bone_meal through useOnBlock` : "")
                    + (skip.size ? `; ${skip.size} ripe but out of reach` : "") + ")"
                    + (growing || skip.size ? "" : " — plant some with sow()"));
            }
            return { gathered: held() - before, cut, sownAgain: sown, stillGrowing: growing, ...(stoppedBy ? { stoppedBy } : {}) };
        },

        /** Plant a seed on the GROUND block at (x, y, z), tilling it first
         *  when it needs that. The whole hoe-then-seed dance in one call
         *  (after mindcraft's tillAndSow). */
        sow: async (seedName, x, y, z) => {
            const bot = liveBot(host);
            const def = itemByName(host, seedName);
            const blockName = ITEM_PLACES_BLOCK[def.name];
            const soilName = def.name === "nether_wart" ? "soul_sand" : "farmland";
            if (!blockName || !/^(wheat|beetroots|carrots|potatoes|melon_stem|pumpkin_stem|nether_wart)$/.test(blockName)) {
                throw new Error(`${def.name} is not something you sow — use placeAt or useOnBlock`);
            }
            if (!countHeld(bot, def.name)) throw new Error(`no ${def.name} in inventory`);
            let pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
            // Given the air above the field instead of the field: same spot.
            if (PASSABLE.has(bot.blockAt(pos)?.name)) pos = pos.offset(0, -1, 0);
            const above = pos.offset(0, 1, 0);
            const cover = bot.blockAt(above);
            if (cover && Object.keys(CROPS).concat("melon_stem", "pumpkin_stem").includes(cover.name)) {
                throw new Error(`${cover.name} already grows at (${above.x}, ${above.y}, ${above.z})`);
            }
            if (!cover || !PASSABLE.has(cover.name) || cover.name === "water") {
                throw new Error(`the ground at ${pos} is covered by ${cover?.name || "an unloaded chunk"} — pick open ground`);
            }
            await approach(host, ctl, pos);
            if (!/air$/.test(cover.name)) await bot.dig(cover, true);
            let soil = bot.blockAt(pos);
            if (soilName === "farmland" && /^(grass_block|dirt|dirt_path)$/.test(soil.name)) {
                const hoe = bot.inventory.items().find((i) => i.name.endsWith("_hoe"));
                if (!hoe) throw new Error("no hoe to till the ground with — craft one first (a wooden_hoe will do)");
                await equipConfirmed(host, ctl, hoe.name);
                await bot.activateBlock(soil);
                for (let i = 0; i < 10 && bot.blockAt(pos)?.name !== "farmland"; i++) await wait(ctl, 100);
                soil = bot.blockAt(pos);
            }
            if (soil.name !== soilName) {
                throw new Error(`${def.name} needs ${soilName}, and the block at ${pos} is ${soil.name}`);
            }
            await equipConfirmed(host, ctl, def.name);
            await bot.activateBlock(soil);
            for (let i = 0; i < 10 && bot.blockAt(above)?.name !== blockName; i++) await wait(ctl, 100);
            if (bot.blockAt(above)?.name !== blockName) {
                throw new Error(`sowing ${def.name} at ${pos} did not take (is it dark there? crops need light)`);
            }
            // Water within four blocks keeps farmland moist.
            const wet = soilName !== "farmland" || !!bot.findBlock({
                point: pos,
                matching: bot.registry.blocksByName.water.id,
                maxDistance: 6,
                useExtraInfo: (b) => Math.abs(b.position.x - pos.x) <= 4 && Math.abs(b.position.z - pos.z) <= 4
                    && b.position.y >= pos.y && b.position.y <= pos.y + 1,
            });
            return { sown: def.name, at: { x: pos.x, y: pos.y, z: pos.z },
                ...(wet ? {} : { note: "no water within 4 blocks: it grows slowly there and the soil can dry out" }) };
        },

        /** Feed two grown animals of a kind so they have a baby. useOn()
         *  always picks the NEAREST one, so calling it twice feeds the same
         *  animal and nothing ever comes of it. */
        breed: async (animalName) => {
            const bot = liveBot(host);
            const kind = normalizeName(animalName);
            const foods = BREED_FOOD[kind];
            if (!foods) throw new Error(`I don't know how to breed "${animalName}" — known: ${Object.keys(BREED_FOOD).join(", ")}`);
            const food = foods.find((f) => countHeld(bot, f) >= 2);
            if (!food) throw new Error(`breeding a ${kind} pair takes 2x of one of: ${foods.join(", ")}`);
            const here = bot.entity.position;
            const grown = Object.values(bot.entities || {})
                .filter((e) => e?.isValid && e.position && e.name === kind
                    && entityMeta(bot, e, "baby") !== true && e.position.distanceTo(here) <= 32)
                .sort((a, b) => a.position.distanceTo(here) - b.position.distanceTo(here));
            if (grown.length < 2) throw new Error(`need two grown ${kind}s within 32 blocks, found ${grown.length}`);
            let fed = 0;
            for (const animal of grown.slice(0, 8)) {
                if (fed === 2) break;
                try {
                    await approachEntity(host, ctl, animal);
                    await equipConfirmed(host, ctl, food);
                    await bot.lookAt(animal.position.offset(0, (animal.height || 1) / 2, 0), true);
                    const before = countHeld(bot, food);
                    bot.useOn(animal);
                    for (let i = 0; i < 8 && countHeld(bot, food) === before; i++) await wait(ctl, 100);
                    // Creative mode never uses the food up, so there is
                    // nothing to go by and the click has to be trusted.
                    if (countHeld(bot, food) < before || bot.game?.gameMode === "creative") fed += 1;
                } catch (e) {
                    if (ctl.signal.aborted) throw new AbortError();
                    /* wandered off or unreachable — next one */
                }
            }
            if (fed < 2) {
                throw new Error(`only ${fed} of the ${grown.length} grown ${kind}s took the ${food} — one that bred in the last 5 minutes won't, and horses, wolves, cats and llamas must be tamed first`);
            }
            await wait(ctl, 3000);   // they walk to each other first
            const babies = Object.values(bot.entities || {})
                .filter((e) => e?.isValid && e.name === kind && entityMeta(bot, e, "baby") === true).length;
            return { fedPair: kind, with: food, babiesNearby: babies };
        },

        /** Fish with a rod from the nearest open water until `count` things
         *  are caught. */
        fish: async (count = 1) => {
            const bot = liveBot(host);
            if (!countHeld(bot, "fishing_rod")) throw new Error("no fishing_rod in inventory (craft: 3 sticks + 2 string)");
            const wanted = Math.min(Math.max(1, count | 0), 32);
            const isWater = (p) => bot.blockAt(p)?.name === "water";
            const spots = bot.findBlocks({ matching: bot.registry.blocksByName.water.id, maxDistance: 32, count: 1024 })
                .filter((p) => bot.blockAt(p.offset(0, 1, 0))?.name === "air"
                    && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => isWater(p.offset(dx, 0, dz))));
            if (!spots.length) throw new Error("no open water within 32 blocks to fish in");
            // Under the open sky first: the water of a cave is often nearer,
            // and digging down to it is no way to go fishing.
            const sky = (p) => (bot.blockAt(p.offset(0, 1, 0))?.skyLight > 0 ? 0 : 1);
            spots.sort((a, b) => sky(a) - sky(b));
            const surface = (p) => p.offset(0.5, 1, 0.5);
            const inView = (p) => !blockBetween(bot, eyesOf(bot.entity), surface(p));
            /** Somewhere the line can land: a pool in the cave underfoot is
             *  the nearest water and out of reach of any cast. A spot that
             *  failed takes its surroundings with it. */
            const nextSpot = async (failed) => {
                for (let i = failed ? spots.length : 0; i > 0; i--) {
                    if (spots[i - 1].distanceTo(failed) < 4) spots.splice(i - 1, 1);
                }
                for (let tries = 0; spots.length && tries < 6; tries++) {
                    const here = spots.find((p) => bot.entity.position.distanceTo(p) <= 6 && inView(p));
                    if (here) return here;
                    const to = spots[0];
                    try { await gotoGoal(host, ctl, new goals.GoalNear(to.x, to.y + 1, to.z, 4)); } catch (e) {
                        if (ctl.signal.aborted) throw e;
                    }
                    if (inView(to) && bot.entity.position.distanceTo(to) <= 8) return to;
                    for (let i = spots.length; i > 0; i--) if (spots[i - 1].distanceTo(to) < 4) spots.splice(i - 1, 1);
                }
                return null;
            };
            let spot = await nextSpot(null);
            if (!spot) throw new Error("there is water within 32 blocks, but none a line can be cast into — walk to the shore first");
            const caught = {};
            let casts = 0, total = 0;
            while (total < wanted && casts < wanted * 2 + 2) {
                throwIfAborted(ctl);
                if (!countHeld(bot, "fishing_rod")) break;   // worn out
                await equipConfirmed(host, ctl, "fishing_rod");
                await bot.lookAt(spot.offset(0.5, 1, 0.5), true);
                const before = Object.fromEntries(host.inventory().map((i) => [i.name, i.count]));
                casts += 1;
                let lineOut = true;
                const bite = bot.fish();
                bite.then(() => { lineOut = false; }, () => { lineOut = false; });
                try {
                    await bounded(ctl, bite, FISH_BITE_MS, "nothing bit");
                } catch (e) {
                    // Reel in, but only a line that is still out: using the
                    // rod without one casts it again.
                    if (lineOut) bot.activateItem();
                    if (ctl.signal.aborted) throw new AbortError();
                    await wait(ctl, 800);
                    // Not a bite in a minute: the line was not in open water.
                    spot = await nextSpot(spot);
                    if (!spot) break;
                    continue;
                }
                await wait(ctl, 1500);    // the catch flies over to us
                for (const { name, count: now } of host.inventory()) {
                    const got = now - (before[name] || 0);
                    if (got > 0) { caught[name] = (caught[name] || 0) + got; total += got; }
                }
            }
            if (!total) throw new Error(`${casts} casts and nothing caught — the line may be landing on shore, try from another spot`);
            return { caught, casts };
        },

        /** Pick up dropped item entities lying on the ground (walks to
         *  each; pickup happens on proximity). itemName filters what to
         *  grab; null grabs everything nearby. Dropped items despawn after
         *  5 minutes — hurry after a death. */
        pickup: async (itemName = null, radius = 16) => {
            const want = itemName ? itemByName(host, itemName).name : null;
            const r = Math.min(Math.max(2, radius | 0 || 16), 32);
            const collected = await sweepDrops(host, ctl, { want, radius: r, deadlineMs: 10000, graceMs: 1500 });
            if (!collected) {
                throw new Error(want
                    ? `no dropped ${want} within ${r} blocks (dropped items despawn after 5 minutes)`
                    : `no dropped items within ${r} blocks`);
            }
            return { collected };
        },

        /** Mine the specific block at coordinates. */
        mineAt: async (x, y, z) => {
            const bot = liveBot(host);
            const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
            const block = bot.blockAt(pos);
            if (!block || block.name === "air") throw new Error(`no block at ${pos} (it's ${block?.name || "unloaded"})`);
            if (bot.entity.position.distanceTo(pos) > REACH_RANGE) {
                await gotoGoal(host, ctl, new goals.GoalNear(pos.x, pos.y, pos.z, NEAR_RANGE));
            }
            throwIfAborted(ctl);
            try { await bot.tool.equipForBlock(block); } catch (e) { /* dig bare-handed */ }
            const target = bot.blockAt(pos);
            if (!target.canHarvest(bot.heldItem ? bot.heldItem.type : null)) throw new Error(toolLesson(bot, target));
            // Reach guard: past ~4.6 blocks eye-to-centre the server rejects
            // every swing and bot.dig grinds at air until the script budget
            // dies. Fail fast with the real reason instead.
            const reach = eyeDistanceTo(bot, pos);
            if (reach > DIG_REACH) {
                throw new Error(`(${pos.x}, ${pos.y}, ${pos.z}) is ${reach.toFixed(1)} blocks away — out of reach (max ${DIG_REACH}). goTo closer, or clear what's blocking the approach`);
            }
            await bot.dig(target);
            // Verify: laggy servers occasionally ghost the dig — check and re-dig once.
            const after = bot.blockAt(pos);
            if (after && after.name === target.name) {
                await bot.dig(after).catch(() => {});
            }
            await sweepDrops(host, ctl, { radius: 5, deadlineMs: 3000, graceMs: 1000 });
        },

        /** Dig a shaft straight down, looking before every block: stops
         *  above lava, water or a long drop, and never breaks what the
         *  pathfinder protects (after mindcraft's digDown). */
        digDown: async (depth = 10) => {
            const bot = liveBot(host);
            const wanted = Math.min(Math.max(1, depth | 0), 128);
            // On a path, farmland or a slab the feet are INSIDE the block
            // that carries us: the shaft starts with that one.
            let start = bot.entity.position.floored();
            if (bot.blockAt(start)?.boundingBox === "block" && bot.entity.position.y - start.y > 0.01) start = start.offset(0, 1, 0);
            const isLiquid = (b) => !!b && /^(lava|water|bubble_column)$/.test(b.name);
            if (isLiquid(bot.blockAt(start))) throw new Error("standing in liquid — the shaft would flood; move to dry ground first");
            // Shuffle to the middle of the block: from an edge the body
            // hangs on the neighbour and does not fall into the hole. The
            // pathfinder has nothing to do here, it is already "there".
            const offCentre = () => Math.max(Math.abs(bot.entity.position.x - start.x - 0.5), Math.abs(bot.entity.position.z - start.z - 0.5));
            try { bot.pathfinder.setGoal(null); } catch (e) { /* fine */ }
            try {
                for (let i = 0; i < 40 && offCentre() > 0.15; i++) {
                    await bot.lookAt(new Vec3(start.x + 0.5, bot.entity.position.y + 1.6, start.z + 0.5), true);
                    bot.setControlState("sneak", true);
                    bot.setControlState("forward", true);
                    await wait(ctl, 50);
                }
            } finally {
                bot.setControlState("forward", false);
                bot.setControlState("sneak", false);
            }
            const protectedIds = bot.pathfinder.movements?.blocksCantBreak;
            let dug = 0, stopped = null;
            while (dug < wanted) {
                throwIfAborted(ctl);
                const target = bot.blockAt(start.offset(0, -dug - 1, 0));
                if (!target) { stopped = "the chunk below is not loaded"; break; }
                const around = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
                    .map(([dx, dy, dz]) => bot.blockAt(target.position.offset(dx, dy, dz)));
                const liquid = [target, ...around].find(isLiquid);
                if (liquid) { stopped = `${liquid.name} right below or beside the next block`; break; }
                let drop = 0;
                while (drop < 4 && bot.blockAt(target.position.offset(0, -drop - 1, 0))?.boundingBox === "empty") drop += 1;
                if (drop >= 4) { stopped = "a cave with a drop of 4 or more below the next block"; break; }
                if (target.boundingBox !== "empty") {
                    if (protectedIds?.has(target.type)) { stopped = `${target.name} below, which must not be broken`; break; }
                    try { await bot.tool.equipForBlock(target); } catch (e) { /* bare hands */ }
                    if (!target.canHarvest(bot.heldItem ? bot.heldItem.type : null)) {
                        stopped = `${target.name} below, which needs a better tool`;
                        break;
                    }
                    try {
                        await bot.dig(target, true);
                    } catch (e) {
                        if (ctl.signal.aborted) throw new AbortError();
                        stopped = `could not dig ${target.name} (${e.message})`;
                        break;
                    }
                }
                dug += 1;
                // Land before the next one, or it is dug from out of reach.
                const landed = () => bot.entity.onGround && bot.entity.position.y < start.y - dug + 1;
                for (let i = 0; i < 20 && !landed(); i++) await wait(ctl, 100);
                if (!landed()) { stopped = "I did not come down after that block — something holds me up"; break; }
            }
            const p = bot.entity.position.floored();
            const result = { dug, at: { x: p.x, y: p.y, z: p.z }, ...(stopped ? { stoppedBy: stopped } : {}) };
            if (!dug) throw new Error(`did not dig: ${stopped}`);
            return result;
        },

        /** Toss items onto the ground in front of you — "drop some
         *  cobblestone", "get rid of the dirt". count=-1 means all. This,
         *  not placeAt, is how items leave the inventory loose. */
        drop: async (itemName, count = 1) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            const have = bot.inventory.items()
                .filter((i) => i.name === def.name)
                .reduce((n, i) => n + i.count, 0);
            if (!have) throw new Error(`no ${itemName} in inventory`);
            const wanted = count === -1 ? have : Math.min(Math.max(1, count | 0), have);
            let tossed = 0;
            while (tossed < wanted) {
                throwIfAborted(ctl);
                const stack = invItem(bot, def.name);
                if (!stack) break;
                const n = Math.min(wanted - tossed, stack.count);
                await bot.toss(def.id, null, n);
                tossed += n;
                await wait(ctl, 150);   // server needs a beat between stack tosses
            }
            return { dropped: tossed };
        },

        /** Place a block from inventory at coordinates (needs an adjacent
         *  solid block to place against). BLOCKS ONLY — dropping items on
         *  the ground is drop(). */
        placeAt: async (itemName, x, y, z, against = null) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            const support = against === null ? null : sideOf(against);
            if (POURED.test(def.name)) {
                if (!countHeld(bot, def.name)) throw new Error(`no ${itemName} in inventory`);
                return pourInto(def.name, new Vec3(Math.floor(x), Math.floor(y), Math.floor(z)));
            }
            // Seeds, crops, redstone dust and buckets place a block with a
            // DIFFERENT id than the item — without the map they all read as
            // "not placeable" and no crop could ever be planted.
            const placesAs = ITEM_PLACES_BLOCK[def.name];
            // Steering error: tools/food/ingots aren't placeable, and the
            // model reaches for placeAt when it means drop.
            if (!placesAs && !bot.registry.blocksByName[def.name]) {
                throw new Error(`${def.name} is not a placeable block — to put items on the ground use drop("${def.name}", count)`);
            }
            // Crops go ON farmland: till the dirt with a hoe first
            // (useOnBlock("iron_hoe", x, y-1, z)), or the seed pops straight
            // back out.
            if (placesAs && /wheat|beetroot|carrot|potato|melon|pumpkin/.test(placesAs)) {
                const below = bot.blockAt(new Vec3(Math.floor(x), Math.floor(y) - 1, Math.floor(z)));
                if (below && below.name !== "farmland") {
                    throw new Error(`${def.name} needs farmland underneath (found ${below.name}) — till it first with useOnBlock("<a hoe>", ${Math.floor(x)}, ${Math.floor(y) - 1}, ${Math.floor(z)})`);
                }
            }
            const item = invItem(bot, def.name);
            if (!item) throw new Error(`no ${itemName} in inventory`);
            const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
            if (bot.entity.position.distanceTo(pos) > REACH_RANGE) {
                await gotoGoal(host, ctl, new goals.GoalNear(pos.x, pos.y, pos.z, NEAR_RANGE + 1));
            }
            // Ground cover counts as empty — refusing to build on grass made
            // most of the overworld unbuildable.
            const target = bot.blockAt(pos);
            if (target && !PASSABLE.has(target.name)) {
                throw new Error(`${pos} is occupied by ${target.name} (mineAt it first)`);
            }
            // Step out of the target space — placing into your own feet/head
            // silently fails. Small attachables are fine to place underfoot.
            const DONT_MOVE_FOR = new Set(["torch", "redstone_torch", "lever", "rail",
                "powered_rail", "detector_rail", "tripwire_hook", "redstone_wire"]);
            const feet = bot.entity.position;
            if (!DONT_MOVE_FOR.has(def.name)
                && Math.abs(feet.x - (pos.x + 0.5)) < 0.9
                && Math.abs(feet.z - (pos.z + 0.5)) < 0.9
                && pos.y >= Math.floor(feet.y) - 1 && pos.y <= Math.floor(feet.y) + 1) {
                await gotoGoal(host, ctl, new goals.GoalInvert(
                    new goals.GoalNear(pos.x, pos.y, pos.z, 2)));
            }
            const faces = [
                new Vec3(0, -1, 0), new Vec3(0, 1, 0), new Vec3(-1, 0, 0),
                new Vec3(1, 0, 0), new Vec3(0, 0, -1), new Vec3(0, 0, 1),
            ];
            const solid = faces.filter((f) => bot.blockAt(pos.plus(f))?.boundingBox === "block")
                .filter((f) => (support ? f.equals(support) : !WALL_ONLY.test(def.name) || f.y === 0));
            if (!solid.length) {
                throw new Error(support ? `nothing solid ${against} of ${pos} to place against`
                    : `nothing solid adjacent to ${pos} to place against${WALL_ONLY.test(def.name) ? ` — a ${def.name} goes on the side of a block` : ""}`);
            }
            // Against a chest, a table or a door the click would open it:
            // take another neighbour, or else crouch.
            const side = solid.find((f) => !CLICKABLE.test(bot.blockAt(pos.plus(f)).name)) || solid[0];
            const ref = bot.blockAt(pos.plus(side)), face = side.scaled(-1);
            const crouch = CLICKABLE.test(ref.name);
            throwIfAborted(ctl);
            await equipConfirmed(host, ctl, def.name);
            // placeBlock waits for a confirming block_update that laggy
            // servers often deliver late or not at all — the block is
            // frequently placed anyway. Verify reality before failing, and
            // give it one retry.
            for (let attempt = 0; ; attempt++) {
                try {
                    if (crouch) {
                        bot.setControlState("sneak", true);
                        await wait(ctl, 150);
                    }
                    await bot.placeBlock(ref, face);
                    return { placed: def.name };
                } catch (e) {
                    if (ctl.signal.aborted) throw new AbortError();
                    await wait(ctl, 400);
                    const now = bot.blockAt(pos);
                    if (now && !PASSABLE.has(now.name)) return { placed: def.name };   // it landed
                    if (attempt >= 1) {
                        throw new Error(`placing ${def.name} at ${pos} failed twice (${e.message}) — try a different spot`);
                    }
                    // The block may have been consumed (bucket, seeds) —
                    // re-equip rather than swinging an empty hand.
                    try { await equipConfirmed(host, ctl, def.name); } catch (e2) { throw e; }
                } finally {
                    if (crouch) bot.setControlState("sneak", false);
                }
            }
        },

        /** Craft `count` of an item. Uses a nearby crafting table when the
         *  recipe needs one (walks to it); 2x2 recipes work anywhere. */
        craft: async (itemName, count = 1) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            const wanted = Math.min(Math.max(1, count | 0), INVENTORY_MAX);
            let table = null;
            // First, or what a broken-off craft left in the grid is not counted.
            await bot._clearInventoryGrid?.();
            throwIfAborted(ctl);
            const logsFor = (planks) => {
                const wood = new RegExp(`^(stripped_)?${planks.replace(/_planks$/, "")}_(log|wood|stem|hyphae|block)$`);
                return bot.inventory.items().filter((i) => wood.test(i.name)).reduce((n, i) => n + i.count, 0);
            };
            /** What one more craft still lacks, by the recipe closest to it.
             *  Every wood is as good as the next: the one carried goes first. */
            const shortage = () => {
                let best = null;
                for (const recipe of bot.recipesAll?.(def.id, null, true) || []) {
                    const short = {};
                    let total = 0, wood = 0, woodFits = true;
                    for (const d of recipe.delta || []) {
                        const name = bot.registry.items[d.id]?.name;
                        const missing = d.count < 0 && name ? -d.count - countHeld(bot, name) : 0;
                        if (missing > 0) { short[name] = missing; total += missing; }
                        if (d.count < 0 && name?.endsWith("_planks")) {
                            wood += countHeld(bot, name) + 4 * logsFor(name);
                            if (missing > 4 * logsFor(name)) woodFits = false;
                        }
                    }
                    if (!total) return null;
                    // A white bed is made of wool, not by dyeing a black bed.
                    if (Object.keys(short).some((n) => n.endsWith("_dye"))) total += 100;
                    const makeable = woodFits && Object.keys(short).every((n) => /_planks$|^stick$/.test(n));
                    if (!best || (makeable !== best.makeable ? makeable
                        : total !== best.total ? total < best.total : wood > best.wood)) best = { short, total, wood, makeable };
                }
                return best;
            };
            /** Planks and sticks are only steps on the way: make them from
             *  the wood carried instead of failing for want of them. */
            const makeParts = async () => {
                for (let i = 0; i < 6; i++) {
                    const missing = shortage();
                    if (!missing) return true;
                    if (!missing.makeable) return false;
                    // Sticks first: they use up planks.
                    const part = missing.short.stick ? "stick" : Object.keys(missing.short)[0];
                    try { await skills.craft(part, missing.short[part]); } catch (e) { throwIfAborted(ctl); return false; }
                }
                return false;
            };
            /** What is still lacking, in words. */
            const lacking = () => {
                const best = shortage();
                if (!best) return "";
                if (!best.wood) {
                    best.short = Object.fromEntries(Object.entries(best.short)
                        .map(([n, c]) => [n.endsWith("_planks") ? "planks (of any one wood)" : n, c]));
                }
                const mixed = Object.keys(best.short).some((n) => n.endsWith("_planks"))
                    && new Set(bot.inventory.items().filter((i) => i.name.endsWith("_planks")).map((i) => i.name)).size > 1;
                return ` (short of ${describeCounts(best.short)}${mixed ? "; the planks of one item must all be the same wood" : ""})`;
            };
            const needsTable = !!bot.registry.recipes?.[def.id]?.length && !bot.recipesAll(def.id, null, null).length;
            let recipes = bot.recipesFor(def.id, null, 1, null);
            if (!recipes.length && !needsTable && await makeParts()) recipes = bot.recipesFor(def.id, null, 1, null);
            if (!recipes.length) {
                const tableDef = blockByName(host, "crafting_table");
                table = bot.findBlock({ matching: tableDef.id, maxDistance: 32 });
                const parts = shortage();
                if (needsTable && !table && !invItem(bot, "crafting_table") && (!parts || parts.makeable)) {
                    await skills.craft("crafting_table", 1).catch(() => {});
                    throwIfAborted(ctl);
                }
                // Autonomy: a table in the pocket is as good as one in the
                // world — place it instead of failing.
                if (!table && invItem(bot, "crafting_table")) {
                    const spot = nearestFreeSpace(bot, 8);
                    if (spot) {
                        await skills.placeAt("crafting_table", spot.x, spot.y, spot.z);
                        table = bot.findBlock({ matching: tableDef.id, maxDistance: 16 });
                    }
                }
                if (table) recipes = bot.recipesFor(def.id, null, 1, table);
                if (table && !recipes.length && await makeParts()) recipes = bot.recipesFor(def.id, null, 1, table);
                if (!recipes.length) {
                    if (!bot.registry.recipes?.[def.id]?.length) {
                        throw new Error(`${def.name} is not made on a crafting table — query.recipePlan("${def.name}") says where it comes from`);
                    }
                    const short = lacking();
                    const tableShort = !table && needsTable;
                    throw new Error(`cannot craft ${itemName}: `
                        + (short || !tableShort ? `missing ingredients${short}` : "")
                        + (!tableShort ? "" : `${short ? ", and there is" : ""} no crafting_table within 32 blocks (craft one from 4 planks, or placeAt one you carry)`));
                }
                if (bot.entity.position.distanceTo(table.position) > REACH_RANGE) {
                    // What it is made of is not for building steps to the table with.
                    const reserved = bot.reserved_blocks || (bot.reserved_blocks = new Map());
                    for (const d of recipes[0].delta || []) {
                        if (d.count < 0) reserved.set(bot.registry.items[d.id]?.name, Date.now() + 60000);
                    }
                    try {
                        await gotoGoal(host, ctl, new goals.GoalNear(table.position.x, table.position.y, table.position.z, NEAR_RANGE));
                    } finally { reserved.clear(); }
                }
            }
            throwIfAborted(ctl);
            /** Of the recipes we have the makings of, the one we could make
             *  most of: the common wood goes before the last rare plank. */
            const pick = () => {
                const times = (r) => Math.min(...(r.delta || []).filter((d) => d.count < 0)
                    .map((d) => Math.floor(countHeld(bot, bot.registry.items[d.id]?.name) / -d.count)));
                return bot.recipesFor(def.id, null, 1, table).map((r) => [times(r), r]).sort((a, b) => b[0] - a[0])[0]?.[1];
            };
            const before = countHeld(bot, def.name);
            const made = () => countHeld(bot, def.name) - before;
            // bot.craft's count is CRAFT OPERATIONS, not items: sticks yield
            // 4 per craft, so craft("stick", 4) must run ONE operation. One
            // at a time, with the recipe chosen anew: when the oak runs out
            // half way, the birch goes on.
            let failure = null;
            for (let left = wanted; left > 0;) {
                throwIfAborted(ctl);
                const recipe = pick() || (await makeParts() ? pick() : null);
                if (!recipe) { failure = `ran out of ingredients${lacking()}`; break; }
                // Made with no room for it, it lands on the ground. A stack
                // that is used up makes room.
                const makesRoom = (recipe.delta || []).some((d) => d.count < 0
                    && bot.inventory.items().some((i) => i.type === d.id && i.count <= -d.count));
                if (!hasRoomFor(bot, def.name) && !makesRoom) { failure = "inventory is FULL — deposit or discard something first"; break; }
                try {
                    await bot.craft(recipe, 1, table || undefined);
                } catch (e) {
                    failure = e.message;
                    break;
                }
                left -= recipe.result?.count ?? 1;
            }
            // Count what arrived rather than what was clicked.
            for (let i = 0; i < 10 && made() < wanted; i++) await wait(ctl, 100);
            if (made() < wanted) {
                throw new Error(`crafted ${Math.max(0, made())} of ${wanted} ${def.name}`
                    + (failure ? ` (${failure.replace(/^(Error: )+/, "")})` : "")
                    + ` — check query.recipePlan("${def.name}", ${wanted - Math.max(0, made())}) for what is short`);
            }
            return { crafted: made() };
        },

        /** Equip an item. Destination is inferred from the name when
         *  omitted (helmet→head, shield→off-hand, …) — armor in the main
         *  hand was a real failure mode. */
        equip: async (itemName, destination = null) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            const item = invItem(bot, def.name);
            if (!item) throw new Error(`no ${itemName} in inventory`);
            let dest = destination;
            if (!dest) {
                if (def.name.endsWith("_helmet")) dest = "head";
                else if (def.name.endsWith("_chestplate") || def.name === "elytra") dest = "torso";
                else if (def.name.endsWith("_leggings")) dest = "legs";
                else if (def.name.endsWith("_boots")) dest = "feet";
                else if (def.name === "shield") dest = "off-hand";
                else dest = "hand";
            }
            throwIfAborted(ctl);
            await bot.equip(item, dest);
        },

        /** Eat/drink an inventory item. */
        consume: async (itemName) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            const item = invItem(bot, def.name);
            if (!item) throw new Error(`no ${itemName} in inventory`);
            // Edibility check FIRST: mineflayer's consume waits for a
            // "finished eating" packet that never comes for a non-food, so
            // eating a log burned 13 seconds and returned the useless
            // "Promise timed out." Fail instantly with the real reason.
            if (!foodPoints(bot, def.name) && !isDrink(def.name)) {
                const edible = [...new Set(bot.inventory.items().map((i) => i.name))].filter((n) => foodPoints(bot, n));
                throw new Error(`${def.name} is not food or drink — you cannot consume it`
                    + (bot.registry.blocksByName?.[def.name] ? " (it's a block: placeAt or craft with it)" : "")
                    + (edible.length ? `. What you carry that is food: ${edible.join(", ")}` : ". You carry no food at all"));
            }
            throwIfAborted(ctl);
            await equipConfirmed(host, ctl, def.name);
            // These go down on a full stomach too, which mineflayer's own
            // consume refuses for them.
            if (bot.food === 20 && /^(honey_bottle|chorus_fruit|suspicious_stew|golden_apple|ominous_bottle)$/.test(def.name)) {
                const had = countHeld(bot, def.name);
                bot.activateItem();
                for (let i = 0; i < 30 && countHeld(bot, def.name) === had; i++) await wait(ctl, 100);
                bot.deactivateItem();
                if (countHeld(bot, def.name) === had) throw new Error(`${def.name} did not go down`);
                return;
            }
            try {
                await bot.consume();
            } catch (e) {
                if (/food is full/i.test(e.message || "")) throw new Error(`you are not hungry (food is full), so ${def.name} stays in the bag`);
                if (/timed out/i.test(e.message || "")) {
                    throw new Error(`eating ${def.name} never completed (the server didn't confirm it) — are you already full?`);
                }
                throw e;
            }
        },

        /** Walk to a player, toss items, and VERIFY they picked them up —
         *  a toss into a wall or their back is not a delivery. */
        give: async (playerName, itemName, count = 1) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            let remaining = Math.max(1, count | 0);
            const have = bot.inventory.items()
                .filter((i) => i.name === def.name)
                .reduce((n, i) => n + i.count, 0);
            if (!have) throw new Error(`no ${itemName} in inventory`);
            remaining = Math.min(remaining, have);
            const entity = findPlayerEntity(bot, playerName);
            await gotoGoal(host, ctl, new goals.GoalFollow(entity, NEAR_RANGE));
            throwIfAborted(ctl);
            // Forced, so the turn reaches the server before the toss does.
            await bot.lookAt(entity.position.offset(0, 1, 0), true);
            // Who took it is asked of the ENTITY we walked to: the name in
            // the directive is often the user's real one, which the world
            // has never heard of, and every such hand-over read as failed.
            let taken = 0, tookBack = 0;
            const onCollect = (collector, collected) => {
                const drop = collected?.getDroppedItem?.();
                if (drop && drop.name !== def.name) return;
                if (collector?.id === entity.id) taken += drop?.count || 1;
                else if (collector?.id === bot.entity?.id) tookBack += drop?.count || 1;
            };
            bot.on("playerCollect", onCollect);
            // Multi-stack: toss loops until the requested count is out.
            let tossed = 0;
            try {
                while (tossed < remaining) {
                    throwIfAborted(ctl);
                    const stack = invItem(bot, def.name);
                    if (!stack) break;
                    const n = Math.min(remaining - tossed, stack.count);
                    await bot.toss(def.id, null, n);
                    tossed += n;
                }
                // Nobody can pick a tossed item up for the first 2 seconds.
                for (let i = 0; i < 60 && taken + tookBack < tossed; i++) await wait(ctl, 100);
            } finally {
                bot.removeListener("playerCollect", onCollect);
            }
            const who = entity.username || playerName;
            if (!taken) {
                throw new Error(tookBack
                    ? `tossed ${tossed}x ${def.name} but picked it up again before ${who} did — you still have it`
                    : `tossed ${tossed}x ${def.name} but ${who} didn't pick it up — it's on the ground near them`);
            }
            return { gave: def.name, to: who, count: Math.min(taken, tossed) };
        },

        /** Deposit items into the chest at coordinates. `items` like
         *  [{name:"cobblestone", count:64}]; omit to deposit everything. */
        depositAt: async (x, y, z, items = null) => {
            const bot = liveBot(host);
            const chest = await openStorage(host, ctl, x, y, z);
            const deposited = {}, noRoom = {};
            let depositError = null;
            try {
                // "Deposit everything" must not strip the bot naked: keep
                // what is worn or wielded, what it fires, and something to
                // eat out of the auto-dump.
                const KEEP = /(_helmet|_chestplate|_leggings|_boots|_sword|_axe|_pickaxe|_shovel|_hoe|_spear|shield|bow|arrow|_bucket)$|^(trident|mace|shears|fishing_rod|flint_and_steel|elytra|totem_of_undying|bucket|torch|firework_rocket|saddle|lead|spyglass|compass|recovery_compass|clock)$/;

                // chest.items() is OUR side of the open window, and the only
                // view that is current while it is open.
                const list = items || [...new Set(chest.items().map((i) => i.name))]
                    .filter((name) => !KEEP.test(name) && !foodPoints(bot, name)).map((name) => ({ name }));
                for (const entry of list) {
                    throwIfAborted(ctl);
                    const def = itemByName(host, entry.name);
                    const have = countIn(chest.items(), def.name);
                    const n = Math.min(entry.count || have, have);
                    const stored = chest.containerItems();
                    const room = roomFor(stored, chest.inventoryStart - stored.length, def.name, def.stackSize);
                    const fits = Math.min(n, room);
                    if (fits > 0) {
                        await chest.deposit(def.id, null, fits);
                        deposited[def.name] = (deposited[def.name] || 0) + fits;
                    }
                    if (fits < n) noRoom[def.name] = n - fits;
                }
            } catch (e) {
                depositError = e;
            } finally {
                // The real error outranks a failing close().
                try { chest.close(); } catch (e) { /* ignore */ }
            }
            if (depositError) throw depositError;
            if (Object.keys(noRoom).length) {
                throw new Error(`the chest is full: put in ${describeCounts(deposited)}, still carrying ${describeCounts(noRoom)}`);
            }
            return { deposited };
        },

        /** What is in the chest at coordinates, without taking anything. */
        chestContents: async (x, y, z) => {
            const chest = await openStorage(host, ctl, x, y, z);
            try {
                const counts = {};
                for (const i of chest.containerItems()) counts[i.name] = (counts[i.name] || 0) + i.count;
                return Object.entries(counts).map(([name, count]) => ({ name, count }));
            } finally {
                try { chest.close(); } catch (e) { /* ignore */ }
            }
        },

        /** Withdraw items from the chest at coordinates. */
        withdrawAt: async (x, y, z, items) => {
            const chest = await openStorage(host, ctl, x, y, z);
            const withdrawn = {}, short = [];
            let withdrawError = null;
            try {
                for (const entry of items || []) {
                    throwIfAborted(ctl);
                    const def = itemByName(host, entry.name);
                    const available = countIn(chest.containerItems(), def.name);
                    if (!available) { short.push(`the chest has no ${def.name}`); continue; }
                    const n = Math.min(entry.count || available, available);
                    const mine = chest.items();
                    const slots = chest.inventoryEnd - chest.inventoryStart;
                    const fits = Math.min(n, roomFor(mine, slots - mine.length, def.name, def.stackSize));
                    if (fits > 0) {
                        await chest.withdraw(def.id, null, fits);
                        withdrawn[def.name] = (withdrawn[def.name] || 0) + fits;
                    }
                    if (fits < n) short.push(`no room in your inventory for ${n - fits}x ${def.name}`);
                    else if (entry.count > available) short.push(`the chest had only ${available}x ${def.name}`);
                }
            } catch (e) {
                withdrawError = e;
            } finally {
                try { chest.close(); } catch (e) { /* ignore */ }
            }
            if (withdrawError) throw withdrawError;
            if (short.length) throw new Error(`${short.join("; ")} (took ${describeCounts(withdrawn)})`);
            return { withdrawn };
        },

        /** Smelt/cook in a furnace: finds one within 32 blocks (or places
         *  one from inventory), fuels it from inventory coal/charcoal, and
         *  waits for the output. `itemName` is the INPUT (e.g. "raw_iron",
         *  "beef", "sand"). Adapted from airi's smeltItem. */
        smelt: async (itemName, count = 1) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            const asked = Math.max(1, count | 0);
            const num = Math.min(asked, SMELT_MAX_PER_CALL);
            const have = countHeld(bot, def.name);
            if (have < num) {
                throw new Error(`need ${asked}x ${itemName} in inventory to smelt (have ${have})`);
            }
            const furnaceDef = blockByName(host, "furnace");
            let placedFurnace = false;
            // A smoker cooks and a blast furnace melts ore in half the time.
            const quick = SMOKER_FOOD.test(def.name) ? "smoker" : BLAST_ORE.test(def.name) ? "blast_furnace" : null;
            let furnaceBlock = (quick && nearestBlock(bot, [quick])) || nearestBlock(bot, ["furnace"]);
            if (!furnaceBlock) {
                if (!invItem(bot, "furnace")) {
                    throw new Error("no furnace within 32 blocks and none in inventory — craft one (8 cobblestone) or find one");
                }
                const spot = nearestFreeSpace(bot, 8);
                if (!spot) throw new Error("could not find a clear spot to place the furnace");
                await skills.placeAt("furnace", spot.x, spot.y, spot.z);
                placedFurnace = true;
                furnaceBlock = bot.findBlock({ matching: furnaceDef.id, maxDistance: 16 });
                if (!furnaceBlock) throw new Error("placed a furnace but lost track of it");
            }
            if (bot.entity.position.distanceTo(furnaceBlock.position) > REACH_RANGE) {
                await gotoGoal(host, ctl, new goals.GoalNear(
                    furnaceBlock.position.x, furnaceBlock.position.y, furnaceBlock.position.z, NEAR_RANGE));
            }
            throwIfAborted(ctl);
            const furnace = await bounded(ctl, bot.openFurnace(bot.blockAt(furnaceBlock.position)), 6000, "the furnace did not open");
            const secondsEach = furnaceBlock.name === "furnace" ? 10 : 5;
            const isLit = () => String(bot.blockAt(furnaceBlock.position)?.getProperties?.().lit) === "true";
            let loaded = false;
            try {
                // The heat left in a burning one is told a moment after it
                // opens, and may be all this job needs.
                for (let i = 0; i < 10 && isLit() && !furnace.fuelSeconds; i++) await wait(ctl, 100);
                // Whatever the last user left in the output blocks the
                // furnace, or would be counted as smelted here.
                if (furnace.outputItem()) await furnace.takeOutput();
                const inputItem = furnace.inputItem();
                if (inputItem && inputItem.type !== def.id && inputItem.count > 0) {
                    // Burning = somebody's work in progress. Cold = leftovers.
                    if (isLit()) {
                        throw new Error(`the furnace is busy smelting ${inputItem.name} — wait for it, use another one, or empty it with clearFurnace()`);
                    }
                    await furnace.takeInput();
                }
                const inSlot = furnace.fuelItem();
                const burning = Math.floor((furnace.fuelSeconds || 0) / secondsEach);
                const inSlotPower = inSlot ? inSlot.count * fuelPower(inSlot.name) : 0;
                if (burning + inSlotPower < num) {
                    // Only one kind fits the slot, so it has to cover the
                    // job alone, on top of what is to be smelted (logs make
                    // charcoal over logs).
                    const kinds = [...new Set(bot.inventory.items().map((i) => i.name))]
                        .filter((n) => fuelPower(n))
                        .sort((a, b) => FUELS.findIndex(([re]) => re.test(a)) - FUELS.findIndex(([re]) => re.test(b)));
                    const need = (n) => Math.ceil((num - burning - (inSlot?.name === n ? inSlotPower : 0)) / fuelPower(n));
                    const spare = (n) => countHeld(bot, n) - (n === def.name ? num : 0);
                    const fuel = kinds.find((n) => spare(n) >= need(n));
                    if (!fuel) {
                        throw new Error(`not enough fuel to smelt ${num}x ${def.name}: takes ${Math.ceil(num / 8)}x coal/charcoal or ${Math.ceil(num / 1.5)}x planks/logs`
                            + (kinds.length ? ` (have ${describeCounts(Object.fromEntries(kinds.map((n) => [n, Math.max(0, spare(n))])))} to burn)` : ""));
                    }
                    const amount = need(fuel);
                    if (inSlot && inSlot.name !== fuel) await furnace.takeFuel();
                    await furnace.putFuel(bot.registry.itemsByName[fuel].id, null, amount);
                }
                await furnace.putInput(def.id, null, num);
                loaded = true;
                // ~10s per item; poll the output, abortable. Two-strike
                // drain detection: "input empty + output empty" races the
                // last item's completion, so only break after seeing it in
                // two consecutive rounds with nothing collected between.
                let collected = 0;
                let emptyStrikes = 0;
                let coldStrikes = 0;
                const deadline = Date.now() + num * 12000 + 5000;
                while (collected < num && Date.now() < deadline) {
                    await wait(ctl, 3000);
                    if (furnace.outputItem()) {
                        const out = await furnace.takeOutput();
                        if (out) { collected += out.count; emptyStrikes = 0; }
                    } else if (!furnace.inputItem()) {
                        emptyStrikes += 1;
                        if (emptyStrikes >= 2) break;
                    } else if (!collected && !isLit()) {
                        // Loaded, fuelled and still cold: it will not take it.
                        coldStrikes += 1;
                        if (coldStrikes >= 2) break;
                    }
                }
                loaded = false;
                if (collected < num) {
                    if (furnace.inputItem()) await furnace.takeInput();
                    throw new Error(`smelting stalled: got ${collected}/${num} (is ${def.name} something a furnace can smelt?)`);
                }
                return { smelted: collected, ...(asked > num ? { stillToSmelt: asked - num, note: `${num} at a time — call it again for the rest` } : {}) };
            } finally {
                // Called off mid-smelt: the rest is worth more in a pocket
                // than forgotten in a furnace.
                if (loaded && host.bot === bot) {
                    try { if (furnace.inputItem()) await furnace.takeInput(); } catch (e) { /* it stays there */ }
                }
                try { furnace.close(); } catch (e) { /* fine */ }
                // A furnace we placed for this job is worth taking back —
                // best-effort only, never masking a smelt error.
                if (placedFurnace && !ctl.signal.aborted) {
                    const { x, y, z } = furnaceBlock.position;
                    try { await skills.mineAt(x, y, z); } catch (e) { /* leave it — not worth failing over */ }
                }
            }
        },

        /** Take everything out of a furnace, blast furnace or smoker: the
         *  one at the coordinates, or the nearest. */
        clearFurnace: async (x = null, y = null, z = null) => {
            const bot = liveBot(host);
            const KINDS = ["furnace", "blast_furnace", "smoker"];
            const block = x === null
                ? bot.findBlock({ matching: KINDS.map((n) => bot.registry.blocksByName[n]?.id).filter((id) => id !== undefined), maxDistance: 32 })
                : bot.blockAt(new Vec3(Math.floor(x), Math.floor(y), Math.floor(z)));
            if (!block || !KINDS.includes(block.name)) {
                throw new Error(x === null ? "no furnace within 32 blocks" : `no furnace there (found ${block?.name || "nothing"})`);
            }
            await approach(host, ctl, block.position);
            const furnace = await bot.openFurnace(bot.blockAt(block.position));
            const took = {};
            try {
                for (const [item, take] of [["outputItem", "takeOutput"], ["inputItem", "takeInput"], ["fuelItem", "takeFuel"]]) {
                    if (!furnace[item]()) continue;
                    const got = await furnace[take]();
                    took[got.name] = (took[got.name] || 0) + got.count;
                }
            } finally {
                try { furnace.close(); } catch (e) { /* fine */ }
            }
            return { took };
        },

        /** Attack the nearest entity whose name matches (e.g. "zombie").
         *  Resolves when the target dies/disappears. */
        attack: async (entityName) => {
            const bot = liveBot(host);
            const byId = /^\d+$/.test(String(entityName).trim());
            const picked = byId ? pickEntity(bot, entityName) : null;
            const wanted = picked ? picked.name : normalizeName(entityName);
            if (picked?.type === "player") throw new Error("I don't fight players");
            if (wanted === "creeper" || wanted === "phantom") {
                throw new Error(`melee on a ${wanted} is suicide (it explodes/dives) — keep your distance or let it wander off`);
            }
            if (wanted === "creaking") throw new Error("a creaking cannot be hurt — find the creaking_heart in the trees near it and mineAt that, or walk away");
            const pos = bot.entity.position;
            let target = picked, best = Infinity, owned = null;
            for (const e of picked ? [] : Object.values(bot.entities || {})) {
                if (!e?.position || !e.isValid || e === bot.entity) continue;
                if (e.type === "player") {
                    if ((e.username || "").toLowerCase() === wanted) throw new Error("I don't fight players");
                    continue;
                }
                if (e.name !== wanted) continue;
                const d = e.position.distanceTo(pos);
                if (d > 48) continue;   // don't march across the world after a loaded-chunk ghost
                if (belongsToSomeone(bot, e)) { owned = e; continue; }
                if (d < best) { best = d; target = e; }
            }
            if (!target) {
                throw new Error(owned
                    ? `the only ${wanted} around is tamed or has a name, so it is somebody's — leave it, unless its owner asks for exactly that: attack(${owned.id})`
                    : `no "${entityName}" within 48 blocks to attack`);
            }
            throwIfAborted(ctl);
            // Fight with a weapon, not whatever mining left in hand.
            const weapon = bestWeapon(bot);
            if (weapon) await bot.equip(weapon, "hand").catch(() => {});
            bot.pvp.attack(target);
            const started = Date.now();
            try {
                while (target.isValid && Date.now() - started < ATTACK_TIMEOUT_MS) {
                    await wait(ctl, 500);
                }
            } finally {
                try { bot.pvp.stop(); } catch (e) { /* fine */ }
            }
            if (target.isValid) throw new Error(`gave up attacking ${wanted} after ${ATTACK_TIMEOUT_MS / 1000}s — out of reach?`);
            // Loot: drops spawn a beat after the kill — sweep or the meat rots.
            const looted = await sweepDrops(host, ctl, { radius: 8, deadlineMs: 6000, graceMs: 1500 });
            return { killed: wanted, drops: looted };
        },

        /** Stay by a player and fight what comes for them. The reflexes
         *  only answer a hit on OUR body; this looks out for theirs. Runs
         *  for `seconds`, then returns so the next script can go on. */
        guard: async (playerName, seconds = 300) => {
            const bot = liveBot(host);
            let player = findPlayerEntity(bot, playerName);
            const username = player.username || playerName;
            const until = Date.now() + Math.min(Math.max(10, Number(seconds) || 300), 540) * 1000;
            const RANGE = 10;
            const leave = new Map();     // mob id → not again before this time
            let goal = null, fighting = null, fightUntil = 0, beaten = 0, seenAt = Date.now();
            // Whatever cleared the goal, it is set again: a fight, a meal, a
            // player who came back from a portal as a new entity.
            const follow = () => {
                if (goal && goal.entity === player && bot.pathfinder.goal === goal) return;
                goal = new goals.GoalFollow(player, 3);
                bot.pathfinder.setGoal(goal, true);
            };
            try {
                while (Date.now() < until) {
                    throwIfAborted(ctl);
                    player = bot.players?.[username]?.entity || player;
                    if (!player.isValid) {
                        if (Date.now() - seenAt > 15000) throw new Error(`lost sight of ${username}`);
                        await wait(ctl, 500);
                        continue;
                    }
                    seenAt = Date.now();
                    // A reflex that has the body (eating, fleeing, its own
                    // fight) finishes first, then we take up the follow.
                    if (host.reflexes?.engaged) {
                        fighting = null;
                        await wait(ctl, 500);
                        continue;
                    }
                    // pvp also gives up by itself once the mob is far off.
                    // And no mob gets the whole watch: one that cannot be
                    // reached is left alone for a while.
                    if (fighting && (!fighting.isValid || bot.pvp.target !== fighting || Date.now() > fightUntil
                        || fighting.position.distanceTo(player.position) > RANGE * 2)) {
                        if (!fighting.isValid) beaten += 1;
                        else leave.set(fighting.id, Date.now() + 30000);
                        bot.pvp.forceStop();
                        fighting = null;
                    }
                    if (!fighting) {
                        // Creepers and phantoms are not for melee: with a
                        // bow they are shot, without one they are left.
                        const armed = countHeld(bot, "bow") && countHeld(bot, "arrow");
                        const near = (e) => e.position.distanceTo(player.position);
                        const byArrow = (e) => ["creeper", "phantom"].includes(e.name);
                        // In sight only: what prowls in the cave below is no
                        // danger up here, and digging down to it makes it one.
                        const threat = Object.values(bot.entities || {})
                            .filter((e) => e?.isValid && e.position && isHostileMob(e) && !LEAVE_ALONE.has(e.name)
                                && near(e) <= RANGE && !(leave.get(e.id) > Date.now())
                                && (byArrow(e) ? armed && canSee(bot, bot.entity, e) : canSee(bot, player, e) || canSee(bot, bot.entity, e)))
                            .sort((a, b) => near(a) - near(b))[0];
                        if (threat && byArrow(threat)) {
                            try { bot.pathfinder.setGoal(null); } catch (e) { /* fine */ }
                            try {
                                await skills.shoot(threat.id);
                            } catch (e) {
                                if (ctl.signal.aborted) throw e;
                                leave.set(threat.id, Date.now() + 5000);   // slipped behind something
                            }
                            continue;
                        }
                        if (threat) {
                            const weapon = bestWeapon(bot);
                            if (weapon) await bot.equip(weapon, "hand").catch(() => {});
                            fighting = threat;
                            fightUntil = Date.now() + GUARD_FIGHT_MS;
                            bot.pvp.attack(threat);
                        } else {
                            follow();
                        }
                    }
                    await wait(ctl, 400);
                }
            } finally {
                try { bot.pvp.forceStop(); } catch (e) { /* fine */ }
                try { bot.pathfinder.setGoal(null); } catch (e) { /* fine */ }
            }
            return { guarded: username, beaten };
        },

        /** Use/activate the block at coordinates: doors, levers, buttons,
         *  trapdoors, fence gates. */
        activate: async (x, y, z) => {
            const bot = liveBot(host);
            const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
            const block = bot.blockAt(pos);
            if (!block || block.name === "air") throw new Error(`nothing to activate at ${pos}`);
            if (bot.entity.position.distanceTo(pos) > REACH_RANGE) {
                await gotoGoal(host, ctl, new goals.GoalNear(pos.x, pos.y, pos.z, NEAR_RANGE));
            }
            throwIfAborted(ctl);
            // Walking up to a door may have opened it already; a click on
            // top of that would shut it again.
            const openNow = bot.blockAt(pos)?.getProperties?.().open;
            if (String(openNow) === String(block.getProperties?.().open)) {
                await bot.activateBlock(bot.blockAt(pos));
                await wait(ctl, 250);
            }
            // Told back, because a door that stood open is now shut.
            const now = query.blockAt(pos.x, pos.y, pos.z);
            return { activated: now?.name || block.name, ...(now?.state ? { state: now.state } : {}) };
        },

        /** Drop a torch on the ground next to the bot — call every dozen
         *  blocks while mining so tunnels stay lit and mob-free. */
        placeTorch: async () => {
            const bot = liveBot(host);
            if (!invItem(bot, "torch")) throw new Error("no torches in inventory (craft: 1 stick + 1 coal makes 4)");
            // Already lit here? Don't carpet the tunnel in torches.
            const lit = bot.findBlock({
                matching: (b) => b && (b.name === "torch" || b.name === "wall_torch"),
                maxDistance: 6,
            });
            if (lit) return;   // quiet no-op — the spot is covered
            const base = bot.entity.position.floored();
            for (const off of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 0, 0]]) {
                const pos = base.offset(off[0], off[1], off[2]);
                const at = bot.blockAt(pos);
                const below = bot.blockAt(pos.offset(0, -1, 0));
                if (at?.name === "air" && below?.boundingBox === "block") {
                    try {
                        await skills.placeAt("torch", pos.x, pos.y, pos.z);
                        return;
                    } catch (e) { /* next spot */ }
                }
            }
            throw new Error("no clear ground nearby for a torch");
        },

        /** Right-click an ENTITY with an item (or bare hand). The single
         *  primitive behind breeding, taming, shearing, milking, saddling,
         *  leashing, dyeing and name tags — walks over, equips, verifies. */
        useOn: async (entityName, itemName = null) => {
            throwIfAborted(ctl);
            const bot = liveBot(host);
            // The nearest sheep is as a rule the one just shorn.
            const woolly = (e) => e.name !== "sheep" || (entityMeta(bot, e, "baby") !== true && !(Number(entityMeta(bot, e, "wool") || 0) & 0x10));
            const shearing = itemName && normalizeName(itemName) === "shears";
            const target = pickEntity(bot, entityName, 48, shearing ? woolly : null);
            if (!target) {
                throw new Error(shearing && nearestEntityByName(bot, entityName)
                    ? `every ${entityName} nearby is a lamb or already shorn — the wool grows back as they graze`
                    : `no "${entityName}" nearby — query.entities("${entityName}") to see what's actually around`);
            }
            if (itemName) await equipConfirmed(host, ctl, itemName);
            await approachEntity(host, ctl, target);
            await bot.lookAt(target.position.offset(0, target.height ? target.height / 2 : 0.5, 0), true);
            bot.useOn(target);
            await wait(ctl, 300);
            return { usedOn: target.name || entityName, id: target.id, with: itemName || "bare hand" };
        },

        /** What a villager offers: [{index, wants, gives, left}]. Nearest
         *  one with a trade, or the entity id from query.entities("villager").
         *  (After mindcraft's showVillagerTrades.) */
        trades: async (villagerId = null) => {
            const { villager, window } = await openTrades(villagerId);
            try {
                return {
                    villagerId: villager.id,
                    profession: professionOf(liveBot(host), villager) || villager.name,
                    trades: window.trades.map((t, i) => describeTrade(t, i)),
                };
            } finally {
                try { window.close(); } catch (e) { /* fine */ }
            }
        },

        /** Make trade number `index` (from trades()) `times` times. */
        trade: async (villagerId, index, times = 1) => {
            const bot = liveBot(host);
            const { window } = await openTrades(villagerId);
            try {
                const offer = window.trades[(index | 0) - 1];
                if (!offer) throw new Error(`there is no trade ${index} — this villager has ${window.trades.length}, numbered from 1`);
                const d = describeTrade(offer, (index | 0) - 1);
                const n = Math.max(1, times | 0);
                if (offer.tradeDisabled || d.left < n) {
                    throw new Error(`trade ${index} can be made ${offer.tradeDisabled ? 0 : d.left} more time(s) until the villager restocks`);
                }
                for (const want of d.wants) {
                    const have = countIn(window.items(), want.name);
                    if (have < want.count * n) throw new Error(`that takes ${want.count * n}x ${want.name}, you have ${have}`);
                }
                await bounded(ctl, bot.trade(window, (index | 0) - 1, n), 10000 + n * 2000, "the villager did not complete the trade");
                return { traded: n, gave: d.wants.map((w) => ({ ...w, count: w.count * n })), got: { ...d.gives, count: d.gives.count * n } };
            } finally {
                try { window.close(); } catch (e) { /* fine */ }
            }
        },

        /** Enchant an item at a table within 32 blocks. tier 1 to 3 = the
         *  three offers, dearest last; falls back to what the experience
         *  level and the lapis allow. */
        enchant: async (itemName, tier = 3) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            if (!countHeld(bot, def.name)) throw new Error(`no ${def.name} in inventory`);
            const lapis = countHeld(bot, "lapis_lazuli");
            if (!lapis) throw new Error("no lapis_lazuli in inventory — enchanting takes 1 to 3");
            const block = bot.findBlock({ matching: blockByName(host, "enchanting_table").id, maxDistance: 32 });
            if (!block) throw new Error("no enchanting_table within 32 blocks");
            await approach(host, ctl, block.position);
            const table = await bot.openEnchantmentTable(bot.blockAt(block.position));
            try {
                const item = table.items().find((i) => i.name === def.name && !enchantsOf(bot, i).length);
                if (!item) throw new Error(`the ${def.name} you carry is already enchanted`);
                await table.putTargetItem(item);
                await table.putLapis(table.items().find((i) => i.name === "lapis_lazuli"));
                // The three offers arrive a moment after the item is in.
                const offers = () => table.enchantments.map((e) => e.level);
                for (let i = 0; i < 30 && !offers().some((l) => l > 0); i++) await wait(ctl, 100);
                if (!offers().some((l) => l > 0)) throw new Error(`the table offers nothing for ${def.name}`);
                const level = bot.experience?.level ?? 0;
                const creative = bot.game?.gameMode === "creative";
                let choice = Math.min(Math.max(1, tier | 0), 3) - 1;
                while (choice >= 0 && !(offers()[choice] > 0 && (creative || (level >= offers()[choice] && lapis > choice)))) choice -= 1;
                if (choice < 0) {
                    throw new Error(`cannot afford any offer: they need level ${offers().filter((l) => l > 0).join("/")}, you are level ${level} with ${lapis} lapis`);
                }
                const result = await bounded(ctl, table.enchant(choice), 5000, "the table did not answer");
                return { enchanted: def.name, tier: choice + 1, with: enchantsOf(bot, result) };
            } finally {
                // Closing hands back whatever still lies in the table.
                try { table.close(); } catch (e) { /* fine */ }
            }
        },

        /** Put up a sign with text at coordinates. Lines break at "\n" and
         *  where a line is full; a sign holds four. */
        writeSign: async (text, x, y, z) => {
            const bot = liveBot(host);
            const sign = bot.inventory.items().find((i) => i.name.endsWith("_sign") && !i.name.endsWith("_hanging_sign"));
            if (!sign) throw new Error("no sign in inventory (craft: 6 planks + 1 stick makes 3)");
            const lines = [];
            for (const part of String(text).split("\n")) {
                let line = "";
                for (const word of part.split(/\s+/).filter(Boolean)) {
                    if (line && line.length + 1 + word.length > SIGN_LINE_CHARS) { lines.push(line); line = ""; }
                    line = line ? `${line} ${word}` : word;
                }
                lines.push(line);
            }
            if (lines.length > 4 || lines.some((l) => l.length > SIGN_LINE_CHARS)) {
                throw new Error(`a sign holds 4 lines of about ${SIGN_LINE_CHARS} letters — shorten the text (it came out as ${lines.length} lines)`);
            }
            const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
            await skills.placeAt(sign.name, pos.x, pos.y, pos.z);
            await wait(ctl, 250);
            const placed = bot.blockAt(pos);
            if (!placed?.name.endsWith("_sign")) throw new Error(`the sign did not stay at ${pos} (found ${placed?.name || "nothing"})`);
            bot.updateSign(placed, lines.join("\n"));
            await wait(ctl, 250);
            return { wrote: lines, at: { x: pos.x, y: pos.y, z: pos.z } };
        },

        /** Use the held/《itemName》 item on a BLOCK — the right-click that
         *  tills soil with a hoe, bone-meals a crop, lights a portal with
         *  flint and steel, empties a bucket, strips a log. */
        useOnBlock: async (itemName, x, y, z, side = "up") => {
            throwIfAborted(ctl);
            const bot = liveBot(host);
            const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
            const face = sideOf(side);
            const item = itemName ? itemByName(host, itemName).name : null;
            const there = bot.blockAt(pos);
            if (!there) throw new Error(`no block loaded at ${pos}`);
            if (/^(bucket|glass_bottle)$/.test(item || "") && /^(water|lava)$/.test(there.name)) return fillFrom(item, pos);
            if (POURED.test(item || "") && !/cauldron$/.test(there.name)) {
                return pourInto(item, PASSABLE.has(there.name) ? pos : pos.plus(face));
            }
            if (bot.entity.position.distanceTo(pos) > REACH_RANGE) {
                await gotoGoal(host, ctl, new goals.GoalNear(pos.x, pos.y, pos.z, NEAR_RANGE));
            }
            if (itemName) await equipConfirmed(host, ctl, itemName);
            const block = bot.blockAt(pos);
            if (!block) throw new Error(`no block loaded at ${pos}`);
            throwIfAborted(ctl);
            await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true);
            // Line-of-sight guard: if the raycast lands on something else,
            // we would right-click the wrong block (mindcraft's check). Only
            // as far as the block itself: a crop has no body to hit, and the
            // farmland behind it is not in the way of its bone meal.
            const inWay = blockBetween(bot, eyesOf(bot.entity), pos.offset(0.5, 0.5, 0.5), pos);
            if (inWay) {
                throw new Error(`${inWay.name} at (${inWay.position.x}, ${inWay.position.y}, ${inWay.position.z}) is in the way — move or clear it first`);
            }
            const view = () => [pos, pos.plus(face)].map((p) => bot.blockAt(p)?.stateId).join() + (item ? `:${countHeld(bot, item)}` : "");
            const before = view();
            await bot.activateBlock(block, face);
            await wait(ctl, 350);
            const now = bot.blockAt(pos)?.name;
            return { used: itemName || "bare hand", on: block.name, ...(now !== block.name ? { nowThere: now } : {}),
                ...(view() === before ? { note: "nothing visible changed there" } : {}) };
        },

        /** Use an item on YOURSELF / in the air: eat manually, drink, throw
         *  an ender pearl, cast a fishing rod, raise a shield, fire a
         *  rocket. `seconds` holds it down (bow charge, shield block). */
        useItem: async (itemName, seconds = 0) => {
            throwIfAborted(ctl);
            const bot = liveBot(host);
            if (itemName) await equipConfirmed(host, ctl, itemName);
            const name = bot.heldItem?.name;
            if (!name) throw new Error("nothing in hand to use");
            // Food let go of too early is not eaten: consume sees it through.
            if (foodPoints(bot, name) || isDrink(name)) {
                await skills.consume(name);
                return { consumed: name };
            }
            const view = () => JSON.stringify([host.inventory(), Object.keys(bot.entities || {}), bot.health, bot.food]);
            const before = view();
            bot.activateItem();
            const hold = Math.min(Math.max(0, Number(seconds) || 0), 30);
            if (hold) await wait(ctl, hold * 1000);
            bot.deactivateItem();
            await wait(ctl, 300);
            return { used: name, heldFor: hold,
                ...(view() === before ? { note: "nothing visible changed — some items do nothing by themselves" } : {}) };
        },

        /** Fire a bow at the nearest matching mob — the answer to creepers
         *  and phantoms, which attack() refuses to melee. */
        shoot: async (entityName, charge = 1.2) => {
            throwIfAborted(ctl);
            const bot = liveBot(host);
            const target = pickEntity(bot, entityName);
            if (!target) throw new Error(`no "${entityName}" in sight to shoot`);
            if (target.type === "player") throw new Error("I don't fight players");
            const inWay = blockBetween(bot, eyesOf(bot.entity), eyesOf(target));
            if (inWay) throw new Error(`no clear shot at the ${target.name}: ${inWay.name} at ${inWay.position} is in between — move to where you can see it`);
            const weapon = invItem(bot, "bow") ? "bow" : (invItem(bot, "crossbow") ? "crossbow" : null);
            if (!weapon) throw new Error("no bow or crossbow in inventory");
            if (!invItem(bot, "arrow")) throw new Error("no arrows in inventory");
            await equipConfirmed(host, ctl, weapon);
            const crossbow = weapon === "crossbow";
            // At the body, not the head, and up by what the arrow falls.
            const aim = () => {
                const at = target.position.offset(0, (target.height || 1.6) * 0.6, 0);
                return bot.lookAt(at.offset(0, arrowDrop(at.distanceTo(eyesOf(bot.entity)), crossbow ? 3.15 : 3), 0), true);
            };
            await aim();
            bot.activateItem();
            try {
                // A crossbow takes 25 ticks to load, a bow 20 to draw fully.
                await wait(ctl, Math.min(Math.max(crossbow ? 1.4 : 0.3, Number(charge) || 1.2), 3) * 1000);
            } catch (e) {
                // Called off: put the bow down rather than loose the arrow.
                bot.setQuickBarSlot?.((bot.quickBarSlot + 1) % 9);
                throw e;
            }
            if (target.isValid) await aim();
            bot.deactivateItem();
            if (crossbow) {      // that only loaded it; a second click fires
                await wait(ctl, 200);
                if (target.isValid) await aim();
                bot.activateItem();
            }
            await wait(ctl, 200);
            return { shotAt: target.name || entityName, stillAlive: !!target.isValid };
        },

        /** Put a boat / minecart / armor stand / spawn egg into the world.
         *  placeAt only handles BLOCKS; these are entities. */
        placeVehicle: async (itemName, x = null, y = null, z = null) => {
            throwIfAborted(ctl);
            const bot = liveBot(host);
            const item = await equipConfirmed(host, ctl, itemName);
            const floats = /_boat$|_raft$/.test(item.name), rides = /minecart$/.test(item.name);
            let ref = null;
            if (x !== null) {
                const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
                if (bot.entity.position.distanceTo(pos) > REACH_RANGE) {
                    await gotoGoal(host, ctl, new goals.GoalNear(pos.x, pos.y, pos.z, NEAR_RANGE));
                }
                ref = bot.blockAt(pos);
            } else {
                // Water for a boat, a rail for a minecart, else the ground.
                const open = (p) => /air$/.test(bot.blockAt(p.offset(0, 1, 0))?.name || "");
                const kinds = floats ? ["water"] : rides ? ["rail", "powered_rail", "detector_rail", "activator_rail"] : [];
                const ids = kinds.map((n) => bot.registry.blocksByName[n]?.id).filter((id) => id !== undefined);
                const spots = ids.length ? bot.findBlocks({ matching: ids, maxDistance: 16, count: 128 }).filter(open) : [];
                if (rides && !spots.length) throw new Error(`a ${item.name} goes on rails, and there are none within 16 blocks`);
                if (spots.length) {
                    const p = spots.find((s) => bot.entity.position.distanceTo(s) > 1.5) || spots[0];
                    await approach(host, ctl, p);
                    ref = bot.blockAt(p);
                } else {
                    const base = bot.entity.position.floored();
                    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const p = base.offset(dx, -1, dz);
                        if (bot.blockAt(p)?.boundingBox === "block" && open(p)) { ref = bot.blockAt(p); break; }
                    }
                }
            }
            if (!ref) throw new Error("nothing solid (or water) nearby to place it on — stand next to the spot first");
            // Seen to stand there, whatever this version calls it: waiting
            // for an entity named "boat" reported every oak_boat as failed.
            const known = new Set(Object.keys(bot.entities));
            const spot = ref.position.offset(0.5, 1, 0.5);
            const fresh = () => Object.values(bot.entities).find((e) => !known.has(String(e.id)) && e.position
                && e.name !== "item" && e.type !== "player" && e.position.distanceTo(spot) < 4);
            await bot.lookAt(spot.offset(0, floats ? -0.1 : 0, 0), true);
            await wait(ctl, 100);
            // A boat goes where one looks; the rest are clicked onto a block.
            if (floats) bot.activateItem();
            else await bot.activateBlock(ref, new Vec3(0, 1, 0));
            for (let i = 0; i < 15 && !fresh(); i++) await wait(ctl, 100);
            const placed = fresh();
            if (!placed) throw new Error(`the ${item.name} did not go down on the ${ref.name} at ${ref.position} — is there room for it?`);
            return { placed: item.name, id: placed.id, at: { x: ref.position.x, y: ref.position.y + 1, z: ref.position.z } };
        },

        /** Steer whatever you are riding. Boats/minecarts respond to this;
         *  a saddled mount needs steer=true plus a direction. forward/left
         *  are -1..1. Runs for `seconds`, then stops. */
        steer: async (forward = 1, left = 0, seconds = 3) => {
            const bot = liveBot(host);
            if (!bot.vehicle) throw new Error("not riding anything — mount() first");
            const f = Math.max(-1, Math.min(1, Number(forward) || 0));
            const l = Math.max(-1, Math.min(1, Number(left) || 0));
            const until = Date.now() + Math.min(Math.max(1, Number(seconds) || 3), 30) * 1000;
            const vehicle = bot.vehicle, from = vehicle.position.clone();
            while (Date.now() < until) {
                throwIfAborted(ctl);
                if (!bot.vehicle) break;
                try { bot.moveVehicle(l, f); } catch (e) { /* server may ignore */ }
                await wait(ctl, 100);
            }
            try { bot.moveVehicle(0, 0); } catch (e) { /* fine */ }
            if (bot.vehicle && vehicle.position.distanceTo(from) < 0.5) {
                throw new Error(`the ${vehicle.name} does not move — you can only drive a minecart on rails. A boat or a horse takes a player at the reins: ride along with them, or dismount() and walk`);
            }
            const p = (bot.vehicle || bot.entity).position.floored();
            return { at: { x: p.x, y: p.y, z: p.z }, stillRiding: !!bot.vehicle };
        },

        /** Equip the best armor in inventory onto every slot. */
        equipArmor: async () => {
            const bot = liveBot(host);
            const wearing = [];
            for (const [piece, dest] of Object.entries(ARMOR_SLOTS)) {
                const worn = bot.inventory.slots[bot.getEquipmentDestSlot(dest)];
                let best = worn || null, bestRank = worn ? armorRank(worn.name) : -1;
                // Wings are worn on purpose; a chestplate does not replace them.
                if (worn?.name !== "elytra") {
                    for (const item of bot.inventory.items()) {
                        if (!item.name.endsWith(`_${piece}`)) continue;
                        const rank = armorRank(item.name);
                        if (rank > bestRank) { bestRank = rank; best = item; }
                    }
                }
                if (best && best !== worn) {
                    throwIfAborted(ctl);
                    await bot.equip(best, dest);
                }
                if (best) wearing.push(best.name);
            }
            if (!wearing.length) throw new Error("no armor in inventory");
            return { wearing };
        },

        /** Put things into an anvil, a grindstone or a smithing table and
         *  take out what comes of it. `items` in the order of the slots. */
        useStation: async (station, items, { name = null } = {}) => {
            const bot = liveBot(host);
            const kind = normalizeName(station);
            const spec = STATIONS[kind];
            if (!spec) throw new Error(`useStation knows ${Object.keys(STATIONS).join(", ")} — for others there are craft, smelt, enchant and brew`);
            const names = [].concat(items || []).filter(Boolean).map((n) => itemByName(host, n).name);
            if (!names.length || names.length > spec.inputs) throw new Error(`a ${kind} takes 1 to ${spec.inputs} items, in the order of its slots`);
            for (const n of new Set(names)) {
                const need = names.filter((m) => m === n).length;
                if (countHeld(bot, n) < need) throw new Error(`no ${need > 1 ? `${need}x ` : ""}${n} in inventory`);
            }
            const block = nearestBlock(bot, spec.blocks);
            if (!block) throw new Error(`no ${kind} within 32 blocks`);
            await approach(host, ctl, block.position);
            const window = await openWindow(host, ctl, bot.blockAt(block.position));
            const out = spec.inputs;
            const levels = bot.experience?.level ?? 0;
            try {
                for (const [slot, n] of names.entries()) {
                    const def = bot.registry.itemsByName[n];
                    // Metal repairs by the piece, up to four; all else is single.
                    const count = slot > 0 && kind === "anvil" && def.stackSize > 1 ? Math.min(4, countIn(window.items(), n)) : 1;
                    await bot.transfer({ window, itemType: def.id, metadata: null, count,
                        sourceStart: window.inventoryStart, sourceEnd: window.inventoryEnd, destStart: slot, destEnd: slot + 1 });
                }
                if (kind === "anvil" && name) bot._client.write("name_item", { name: String(name).slice(0, 35) });
                for (let i = 0; i < 15 && !window.slots[out]; i++) await wait(ctl, 100);
                // The name arrives after the first result does.
                if (name) await wait(ctl, 300);
                const result = window.slots[out];
                if (!result) throw new Error(`nothing comes of ${names.join(" + ")} on the ${kind} — check that they belong together, and in that order`);
                const made = { result: result.name, count: result.count, with: enchantsOf(bot, result) };
                const had = countIn(window.items(), result.name);
                await bot.putAway(out);
                // Our side already counts it as taken; without the levels
                // for it the server puts it straight back.
                await wait(ctl, 400);
                if (window.slots[out] || countIn(window.items(), result.name) <= had) {
                    throw new Error(`the ${kind} would not hand over the ${result.name}`
                        + (kind === "anvil" ? ` — the work costs experience levels and you are level ${levels}` : ""));
                }
                return made;
            } finally {
                // Closing hands back whatever still lies in it.
                try { window.close(); } catch (e) { /* fine */ }
            }
        },

        /** Brew up to three bottles with one ingredient. Starts from water
         *  bottles or from potions already carried. */
        brew: async (ingredient, count = 3) => {
            const bot = liveBot(host);
            const def = itemByName(host, ingredient);
            if (!countHeld(bot, def.name)) throw new Error(`no ${def.name} in inventory`);
            const bottles = Math.min(Math.max(1, count | 0), 3);
            const block = nearestBlock(bot, ["brewing_stand"]);
            if (!block) throw new Error("no brewing_stand within 32 blocks (craft: 1 blaze_rod + 3 cobblestone)");
            await approach(host, ctl, block.position);
            const window = await openWindow(host, ctl, bot.blockAt(block.position));
            const inside = () => [0, 1, 2].filter((i) => window.slots[i]);
            const put = async (name, slot, n) => bot.transfer({ window, itemType: bot.registry.itemsByName[name].id, metadata: null, count: n,
                sourceStart: window.inventoryStart, sourceEnd: window.inventoryEnd, destStart: slot, destEnd: slot + 1 });
            try {
                for (let slot = 0; slot < 3 && inside().length < bottles; slot++) {
                    const bottle = window.items().find((i) => /^(splash_|lingering_)?potion$/.test(i.name));
                    if (!window.slots[slot] && bottle) await put(bottle.name, slot, 1);
                }
                if (!inside().length) throw new Error('no water bottles or potions to brew with — fill a glass_bottle: useOnBlock("glass_bottle", <water x, y, z>)');
                if (!window.slots[4] && countIn(window.items(), "blaze_powder") > (def.name === "blaze_powder" ? 1 : 0)) await put("blaze_powder", 4, 1);
                if (window.slots[3] && window.slots[3].name !== def.name) await bot.putAway(3);
                if (!window.slots[3]) await put(def.name, 3, 1);
                // 20 seconds; the ingredient is used up when it is done.
                const deadline = Date.now() + BREW_MS + 5000;
                while (window.slots[3] && Date.now() < deadline) await wait(ctl, 500);
                if (window.slots[3]) {
                    await bot.putAway(3);
                    throw new Error(`${def.name} does not brew with those bottles, or the stand has no blaze_powder to run on (water bottles start with nether_wart)`);
                }
                const made = [];
                for (const slot of inside()) {
                    const bottle = window.slots[slot], holds = potionOf(bottle);
                    made.push(holds ? `${bottle.name} of ${holds}` : bottle.name);
                }
                return { brewed: made };
            } finally {
                for (const slot of host.bot === bot ? inside() : []) {
                    try { await bot.putAway(slot); } catch (e) { break; }
                }
                try { window.close(); } catch (e) { /* fine */ }
            }
        },

        /** Sleep in a nearby bed (skips the night). Tries several beds —
         *  the nearest is often occupied (usually by the user), and only a
         *  "not night" failure means no other bed will help. */
        sleep: async () => {
            const bot = liveBot(host);
            if (!/overworld/.test(bot.game?.dimension || "overworld")) throw new Error("a bed explodes when used outside the overworld — never sleep here");
            const beds = bot.findBlocks({ matching: (b) => bot.isABed(b), maxDistance: 32, count: 8 })
                .map((p) => bot.blockAt(p))
                .filter(Boolean);
            if (!beds.length) throw new Error("no bed within 32 blocks");
            let lastError = null;
            for (const bed of beds) {
                throwIfAborted(ctl);
                try {
                    if (bed.getProperties?.().occupied) continue;
                } catch (e) { /* no properties — try it anyway */ }
                if (bot.entity.position.distanceTo(bed.position) > REACH_RANGE) {
                    try {
                        await gotoGoal(host, ctl, new goals.GoalNear(bed.position.x, bed.position.y, bed.position.z, NEAR_RANGE));
                    } catch (e) {
                        if (ctl.signal.aborted) throw e;
                        lastError = e;
                        continue;
                    }
                }
                try {
                    await bot.sleep(bot.blockAt(bed.position));
                    return;   // lying down; mineflayer wakes us at dawn
                } catch (e) {
                    lastError = e;
                    if (/night|day/i.test(e.message || "")) {
                        throw new Error("can only sleep at night (or in a thunderstorm)");
                    }
                    /* occupied/obstructed/too far — next bed */
                }
            }
            throw new Error(`couldn't use any nearby bed (${lastError?.message || "all occupied"})`);
        },

        /** Look at a player (social presence — cheap and expressive). */
        lookAt: async (playerName) => {
            const bot = liveBot(host);
            const entity = findPlayerEntity(bot, playerName);
            await bot.lookAt(entity.position.offset(0, 1.6, 0));
        },
    };

    // Memoized per script run — enumerating ~1300 recipes is too slow to
    // repeat inside a loop.
    let craftableCache = null;

    // What collect kept out of the building blocks is free to use again the
    // moment it ends, however it ends: climbing home may need it.
    const gather = skills.collect;
    skills.collect = async (...args) => {
        try { return await gather(...args); } finally { host.bot?.reserved_blocks?.clear(); }
    };

    const query = {
        /** Current self/world snapshot (position, health, players, entities…). */
        status: () => host.status(),
        /** Inventory as [{name, count}]. */
        inventory: () => host.inventory(),
        /** How many of an item we hold. */
        count: (itemName) => {
            const bot = liveBot(host);
            const wanted = normalizeName(itemName);
            return bot.inventory.items()
                .filter((i) => i.name === wanted)
                .reduce((n, i) => n + i.count, 0);
        },
        /** Do we hold at least n of an item? */
        has: (itemName, n = 1) => query.count(itemName) >= n,
        /** Nearby entities WITH GEOMETRY: [{name, username, type, pos,
         *  distance, isHostile}], nearest first. Filter by name/type
         *  ("zombie", "player") or omit for everything. This is how you
         *  find where things ARE — status() only gives counts. */
        entities: (nameOrType = null, maxDistance = 48) => {
            const bot = liveBot(host);
            const pos = bot.entity.position;
            const out = [];
            for (const e of Object.values(bot.entities || {})) {
                if (!e?.position || e === bot.entity || !e.isValid) continue;
                const d = e.position.distanceTo(pos);
                if (d > Math.min(maxDistance, 128)) continue;
                const name = e.username || e.name || "entity";
                if (nameOrType && name !== nameOrType && e.type !== nameOrType && e.name !== nameOrType) continue;
                const ex = Math.round(e.position.x), ey = Math.round(e.position.y), ez = Math.round(e.position.z);
                const record = {
                    id: e.id,
                    name,
                    username: e.username || null,
                    type: e.type,
                    x: ex, y: ey, z: ez,          // both shapes — see findBlocks
                    pos: { x: ex, y: ey, z: ez },
                    distance: Math.round(d * 10) / 10,
                    isHostile: e.type === "hostile" || (typeof e.kind === "string" && /hostile/i.test(e.kind)),
                };
                // Detail that makes an animal a CHARACTER rather than a
                // target: is it a baby, is it tamed, is it someone's pet
                // with a name, what is it wearing, how hurt is it.
                try {
                    if (typeof e.health === "number") record.health = Math.round(e.health);
                    const custom = e.getCustomName?.();
                    const customName = custom?.toString?.() || (typeof custom === "string" ? custom : null);
                    if (customName) record.customName = customName;
                    if (entityMeta(bot, e, "baby") === true) record.baby = true;
                    if (e.name === "villager") record.profession = professionOf(bot, e);
                    if (e.name === "sheep" && Number(entityMeta(bot, e, "wool") || 0) & 0x10) record.sheared = true;
                    if (belongsToSomeone(bot, e)) record.tamed = true;
                    const gear = (e.equipment || []).filter(Boolean).map((i) => i.name);
                    if (gear.length) record.equipment = gear;
                    if (e.vehicle) record.riding = true;
                    if (e.passengers?.length) record.carrying = e.passengers.length;
                } catch (err) { /* metadata shape varies by version */ }
                out.push(record);
            }
            return out.sort((a, b) => a.distance - b.distance).slice(0, 50);
        },
        /** What's AROUND me: distinct block types within radius, with the
         *  nearest occurrence of each — the exploration primitive ("what is
         *  here?" instead of guessing names). {ores:true} filters to ores. */
        nearbyBlocks: (radius = 24, { ores = false } = {}) => {
            const bot = liveBot(host);
            const positions = bot.findBlocks({
                matching: (b) => b && b.name !== "air" && b.name !== "cave_air"
                    && (!ores || b.name.endsWith("_ore") || b.name === "ancient_debris")
                    && (ores || b.boundingBox === "block"),
                maxDistance: Math.min(Math.max(4, radius | 0 || 24), 48),
                count: 800,
            });
            const pos = bot.entity.position;
            const byName = new Map();
            for (const p of positions) {
                const block = bot.blockAt(p);
                if (!block) continue;
                const d = p.distanceTo(pos);
                const entry = byName.get(block.name);
                if (!entry) byName.set(block.name, { name: block.name, count: 1, nearest: { x: p.x, y: p.y, z: p.z }, pos: { x: p.x, y: p.y, z: p.z }, distance: Math.round(d * 10) / 10 });
                else {
                    entry.count += 1;
                    if (d < entry.distance) {
                        entry.nearest = { x: p.x, y: p.y, z: p.z };
                        entry.pos = entry.nearest;
                        entry.distance = Math.round(d * 10) / 10;
                    }
                }
            }
            return [...byName.values()].sort((a, b) => a.distance - b.distance);
        },
        /** Everything craftable right now (with a nearby table if present).
         *  Optional substring filter ("pickaxe"). Memoized per script. */
        craftable: (substring = null) => {
            const bot = liveBot(host);
            if (!craftableCache) {
                const tableDef = bot.registry.blocksByName.crafting_table;
                const table = tableDef ? bot.findBlock({ matching: tableDef.id, maxDistance: 16 }) : null;
                craftableCache = [];
                for (const item of Object.values(bot.registry.items)) {
                    if (bot.recipesFor(item.id, null, 1, table).length) craftableCache.push(item.name);
                }
                craftableCache.sort();
            }
            return substring
                ? craftableCache.filter((n) => n.includes(normalizeName(substring)))
                : craftableCache;
        },
        /** Light level at a position (or under the bot). ≤7 spawns mobs —
         *  the reason torches exist. */
        lightLevel: (x = null, y = null, z = null) => {
            const bot = liveBot(host);
            const pos = x === null
                ? bot.entity.position.floored()
                : new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
            const block = bot.blockAt(pos);
            return block ? { light: block.light ?? null, skyLight: block.skyLight ?? null } : null;
        },
        /** Nearest matching blocks as records: [{name, pos, distance,
         *  diggable, solid}, …] — MAY BE EMPTY, always check .length before
         *  indexing. Accepts item names too — matches every block that
         *  drops the item ("cobblestone" finds stone, "diamond" finds both
         *  diamond ores; the record's name tells you which variant). */
        findBlocks: (blockName, maxDistance = 64, count = 5) => {
            const bot = liveBot(host);
            const ids = sourceBlockIds(bot, blockName);
            const pos = bot.entity.position;
            return bot
                .findBlocks({ matching: ids, maxDistance: Math.min(maxDistance, 128), count: Math.min(count, 32) })
                .map((p) => {
                    const b = bot.blockAt(p);
                    return {
                        name: b?.name || "unknown",
                        // BOTH shapes, always. The prompt promises entry.x
                        // and entry.pos.x are equally safe; only .pos was
                        // ever here, so activate(door.x, …) silently became
                        // activate(NaN, NaN, NaN) — no TypeError to learn
                        // from, just a call that could never work.
                        x: p.x, y: p.y, z: p.z,
                        pos: { x: p.x, y: p.y, z: p.z },
                        distance: Math.round(p.distanceTo(pos) * 10) / 10,
                        diggable: b?.diggable ?? null,
                        solid: b?.boundingBox === "block",
                    };
                });
        },
        /** Block record at coordinates (null when unloaded). */
        blockAt: (x, y, z) => {
            const bot = liveBot(host);
            const b = bot.blockAt(new Vec3(Math.floor(x), Math.floor(y), Math.floor(z)));
            if (!b) return null;
            const out = { name: b.name, diggable: b.diggable, solid: b.boundingBox === "block" };
            // A crop's age, an open door, a lit furnace, what a sign says.
            try {
                const state = b.getProperties?.() || {};
                if (Object.keys(state).length) out.state = state;
                const text = b.getSignText?.()?.filter(Boolean).join("\n").trim();
                if (text) out.text = text;
            } catch (e) { /* shape varies by version */ }
            return out;
        },
        /** ASCII map. query.map(16) or query.map({radius}) = top-down
         *  surface view (building, navigation, finding features/mobs).
         *  query.map({view:"cross", radius, yLevel, axis:"x"|"z"}) = a
         *  VERTICAL slice — the only way to see underground: caves show as
         *  gaps, lava as %, ores as $. Take one before digging down and
         *  every ~15 blocks of tunnel. */
        map: (opts = 16) => {
            const bot = liveBot(host);
            if (typeof opts === "number") return renderMap(bot, opts);
            if (opts && /^cross/.test(opts.view || "")) return renderCrossSection(bot, opts);
            return renderMap(bot, opts?.radius ?? 16);
        },
        /** Full acquisition plan for an item as readable text: gather →
         *  smelt → craft steps in dependency order, checked against the
         *  live inventory. Read this BEFORE any multi-step goal ("make an
         *  iron pickaxe") instead of discovering the tree by failing. */
        recipePlan: (itemName, count = 1) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            // What grows around here is what the plan should ask for, and a
            // table that has to be made is part of the plan.
            const woods = Object.values(bot.registry.blocksByName).filter((b) => /_(log|stem)$/.test(b.name) && !/^stripped_|mushroom/.test(b.name)).map((b) => b.id);
            const prefer = new Set(bot.findBlocks({ matching: woods, maxDistance: 48, count: 32 }).map((p) => bot.blockAt(p)?.name).filter(Boolean));
            return describePlan(bot, def.name, count, {
                fails: host._recipeFails || {},
                prefer: [...prefer],
                stations: ["crafting_table", "furnace"].filter((n) => !countHeld(bot, n) && !nearestBlock(bot, [n])),
            });
        },
        /** Can this item be crafted right now? Returns true/false. */
        canCraft: (itemName) => {
            const bot = liveBot(host);
            const def = itemByName(host, itemName);
            if (bot.recipesFor(def.id, null, 1, null).length) return true;
            const tableDef = blockByName(host, "crafting_table");
            const table = bot.findBlock({ matching: tableDef.id, maxDistance: 32 });
            return !!(table && bot.recipesFor(def.id, null, 1, table).length);
        },
        /** The ready-made structures you can build: [{name, size, contains}].
         *  Always look here before designing anything yourself. */
        designs: () => listDesigns(),
        /** A ready-made design as a blueprint anchored at (x, y, z) — the
         *  north-west corner of its footprint, on the level you stand on.
         *  Generic materials become what you actually carry (a spruce hut
         *  when you chopped spruce). Store the result as mem.blueprint and
         *  build it with the normal blueprintDiff loop. */
        design: (name, x, y, z) => buildDesign(liveBot(host), name, x, y, z),
        /** Diff a blueprint against the LIVE world — the building loop's
         *  source of truth. bp = {origin:{x,y,z}, levels:[{dy, grid}]} where
         *  grid[dz][dx] maps to (origin.x+dx, origin.y+dy, origin.z+dz);
         *  "air" = must be empty, null = don't care. Progress lives in the
         *  world itself: an interrupted build resumes by re-diffing, never
         *  by re-deriving coordinates. Returns what to place (sorted
         *  bottom-up), what to clear, and materials the inventory lacks. */
        blueprintDiff: (bp) => {
            const bot = liveBot(host);
            // Consulting the design means this script is building it — the
            // brain reads this instead of comparing goal wording.
            host._blueprintTouched = true;
            if (!bp || typeof bp !== "object" || !bp.origin || !Array.isArray(bp.levels)) {
                throw new Error('blueprintDiff needs {origin:{x,y,z}, levels:[{dy, grid:[["block_name",...],...]}]} — design it once and store it as mem.blueprint');
            }
            const { x: ox, y: oy, z: oz } = bp.origin;
            if (![ox, oy, oz].every(Number.isFinite)) throw new Error("blueprint origin must be numeric {x, y, z}");
            const AIR_LIKE = PASSABLE;
            const resolved = new Map();   // raw cell text → canonical block name
            const place = [], clear = [];
            let total = 0, correct = 0, unloaded = 0;
            for (let li = 0; li < bp.levels.length; li++) {
                const level = bp.levels[li] || {};
                const dy = Number.isFinite(level.dy) ? level.dy : li;
                if (!Array.isArray(level.grid)) throw new Error(`blueprint level ${li} has no grid — expected grid:[["block_name",...],...]`);
                for (let dz = 0; dz < level.grid.length; dz++) {
                    const row = level.grid[dz] || [];
                    for (let dx = 0; dx < row.length; dx++) {
                        const cell = row[dx];
                        if (cell === null || cell === undefined || cell === "") continue;
                        let wanted = resolved.get(cell);
                        if (!wanted) {
                            wanted = normalizeName(cell) === "air" ? "air" : blockByName(host, cell).name;
                            resolved.set(cell, wanted);
                        }
                        total += 1;
                        if (total > 4000) throw new Error("blueprint too large (over 4000 cells) — build it in sections");
                        const x = ox + dx, y = oy + dy, z = oz + dz;
                        const b = bot.blockAt(new Vec3(x, y, z));
                        if (!b) { unloaded += 1; continue; }
                        const isAir = AIR_LIKE.has(b.name);
                        if (wanted === "air") {
                            if (isAir) correct += 1;
                            // Both shapes on purpose: findBlocks/entities
                            // return `.pos`, so a model that has just used
                            // those reaches for p.pos.x here and got
                            // "Cannot read properties of undefined". Cheap
                            // to satisfy either guess.
                            else clear.push({ found: b.name, x, y, z, pos: { x, y, z } });
                        } else if (b.name === wanted || SAME_AS[wanted]?.has(b.name)) {
                            correct += 1;
                        } else {
                            place.push({ name: wanted, x, y, z, pos: { x, y, z }, found: isAir ? "air" : b.name });
                        }
                    }
                }
            }
            place.sort((a, b) => a.y - b.y || a.x - b.x || a.z - b.z);   // lower levels first
            const missing = {};
            for (const p of place) missing[p.name] = (missing[p.name] || 0) + 1;
            for (const name of Object.keys(missing)) {
                missing[name] = Math.max(0, missing[name] - query.count(name));
                if (!missing[name]) delete missing[name];
            }
            return {
                complete: total > 0 && correct === total,
                percent: total ? Math.round((correct / total) * 100) : 0,
                total,
                correct,
                // One turn's worth of work. The batch is the ONLY thing
                // pacing a build now, so it is sized to finish a shelter in
                // a handful of turns rather than twenty. (The counts were
                // also out of step with the slices, under-reporting what
                // was left.)
                place: place.slice(0, DIFF_PLACE_MAX),
                place_remaining: Math.max(0, place.length - DIFF_PLACE_MAX),
                clear: clear.slice(0, DIFF_CLEAR_MAX),
                clear_remaining: Math.max(0, clear.length - DIFF_CLEAR_MAX),
                missing_materials: missing,
                unloaded_cells: unloaded,   // > 0 → walk to the site and re-diff
            };
        },
    };

    /** Escape hatch: call any bot.* method the skill library doesn't cover
     *  (lookAt, setControlState, activateItem, swingArm…). Denylist blocks
     *  connection/event tampering; {x,y,z} args auto-upgrade to Vec3.
     *  Results that can't serialize come back null. Adapted from airi's
     *  botCall, plus abort-awareness it lacked. */
    const BOTCALL_DENY = new Set(["end", "quit", "connect", "on", "once", "off",
        "addListener", "removeListener", "removeAllListeners", "emit", "prependListener"]);
    const botCall = async (method, args = []) => {
        throwIfAborted(ctl);
        const bot = liveBot(host);
        const name = String(method);
        if (BOTCALL_DENY.has(name) || name.includes(".")) {
            throw new Error(`botCall: "${name}" is not allowed (no connection/event methods, no dot-paths)`);
        }
        if (typeof bot[name] !== "function") {
            throw new Error(`botCall: bot.${name} is not a function`);
        }
        const marshalled = (Array.isArray(args) ? args : []).map((a) =>
            (a && typeof a === "object" && typeof a.x === "number" && typeof a.y === "number" && typeof a.z === "number")
                ? new Vec3(a.x, a.y, a.z) : a);
        const result = await bot[name](...marshalled);
        try { return structuredClone(result); } catch (e) {
            try { return JSON.parse(JSON.stringify(result)); } catch (e2) { return null; }
        }
    };

    // While a skill has the body, following somebody waits (bot.js).
    const withBody = (fn) => async (...args) => {
        host.skillsRunning = (host.skillsRunning || 0) + 1;
        try { return await fn(...args); } finally { host.skillsRunning = Math.max(0, host.skillsRunning - 1); }
    };
    for (const [name, fn] of Object.entries(skills)) {
        if (!["chat", "followPlayer", "stop"].includes(name)) skills[name] = withBody(fn);
    }

    return {
        ...skills,
        botCall,
        query,
        wait: (ms) => wait(ctl, ms),
        log: (...args) => io.log(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")),
        notify: (headline, urgency = "normal") => io.notify(String(headline), urgency),
        done: (summary) => io.done(String(summary || "")),
    };
}

module.exports = { buildRuntime, AbortError };
