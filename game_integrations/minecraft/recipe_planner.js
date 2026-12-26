// Recipe planner: recursive crafting-tree resolution — "iron_pickaxe needs
// sticks need planks need logs" — walked against live inventory, so the
// brain can see the WHOLE acquisition plan (gather → smelt → craft) in one
// query instead of discovering each missing ingredient by failing at it.
//
// Beyond a plain recipe walk, it borrows four ideas from Mindcraft's
// npc/item_goal.js (MIT, Copyright (c) 2024 Kolby Nottingham — see
// README.md credits), each of which fixes a way plans go wrong in practice:
//
//   1. COMPETING METHODS. An item can be crafted, mined, smelted or hunted;
//      each is scored and the cheapest wins, so there is a fallback when one
//      route is a dead end.
//   2. FAILURE WEIGHTING. A route that keeps failing in the world gets more
//      expensive, so the plan drifts to alternatives instead of insisting.
//   3. TOOL PREREQUISITES. "Gather iron ore" silently requires a stone
//      pickaxe; the tool becomes part of the plan rather than a surprise.
//   4. TIER SUBSTITUTION. A wooden pickaxe requirement is satisfied by an
//      iron one — never re-craft a downgrade.
//
// Plus a leftovers ledger: crafting 4 planks to satisfy a need of 3 credits
// the spare back, so the next step doesn't gather wood it already has.
"use strict";

// Items produced by smelting (modern ids): output → furnace input.
const SMELT_SOURCES = {
    iron_ingot: "raw_iron",
    gold_ingot: "raw_gold",
    copper_ingot: "raw_copper",
    glass: "sand",
    stone: "cobblestone",
    smooth_stone: "stone",
    smooth_sandstone: "sandstone",
    brick: "clay_ball",
    nether_brick: "netherrack",
    terracotta: "clay",
    netherite_scrap: "ancient_debris",
    popped_chorus_fruit: "chorus_fruit",
    green_dye: "cactus",
    lime_dye: "sea_pickle",
    sponge: "wet_sponge",
    resin_brick: "resin_clump",
    charcoal: "oak_log",
    dried_kelp: "kelp",
    baked_potato: "potato",
    cooked_beef: "beef",
    cooked_chicken: "chicken",
    cooked_cod: "cod",
    cooked_mutton: "mutton",
    cooked_porkchop: "porkchop",
    cooked_rabbit: "rabbit",
    cooked_salmon: "salmon",
};

// Items dropped by animals: item → mob to hunt.
const ANIMAL_SOURCES = {
    beef: "cow",
    chicken: "chicken",
    cod: "cod",
    mutton: "sheep",
    porkchop: "pig",
    rabbit: "rabbit",
    salmon: "salmon",
    leather: "cow",
    white_wool: "sheep",
    egg: "chicken",
    feather: "chicken",
    ink_sac: "squid",
    glow_ink_sac: "glow_squid",
    string: "spider",
    spider_eye: "spider",
    bone: "skeleton",
    arrow: "skeleton",
    rotten_flesh: "zombie",
    gunpowder: "creeper",
    ender_pearl: "enderman",
    slime_ball: "slime",
    phantom_membrane: "phantom",
    prismarine_shard: "guardian",
    blaze_rod: "blaze",
    breeze_rod: "breeze",
    ghast_tear: "ghast",
    magma_cream: "magma_cube",
    wither_skeleton_skull: "wither_skeleton",
    shulker_shell: "shulker",
};

// Tool materials, weakest first, with how hard a block each can harvest — a
// requirement is met by anything that mines at least as well. Gold is quick
// but harvests no more than wood; copper stands level with stone.
const HARVEST_LEVEL = { wooden: 0, golden: 0, stone: 1, copper: 1, iron: 2, diamond: 3, netherite: 4 };
const TOOL_TIERS = Object.keys(HARVEST_LEVEL);
const TOOL_KINDS = ["pickaxe", "axe", "shovel", "hoe", "sword"];
const UNREACHABLE = 999;
const UNKNOWN_SOURCE = 20;    // nobody knows where it comes from: last resort

// Blocks that have a recipe and still lie about in the world. Any OTHER
// craftable block is something a person put there: "mine a chest" and "mine
// a torch" are not where chests and torches come from.
const NATURAL_THOUGH_CRAFTABLE = new Set([
    "granite", "diorite", "andesite", "sandstone", "red_sandstone", "coarse_dirt",
    "mossy_cobblestone", "muddy_mangrove_roots", "clay", "snow", "snow_block",
    "packed_ice", "blue_ice", "melon", "glowstone", "magma_block", "bone_block",
    "dripstone_block", "amethyst_block", "nether_wart_block", "prismarine",
    "resin_clump", "moss_carpet", "pale_moss_carpet",
]);
// Placed things that no recipe gives away (cobblestone comes from stone).
const ALWAYS_PLACED = /^(cobblestone|cobbled_deepslate|redstone_wire|tripwire|piston_head|moving_piston)$|cauldron$|_cake$|wall_/;
const OTHER_DIMENSION = /^(nether_|nether$|netherrack|soul_|blackstone|gilded_|basalt|glowstone|magma_block|ancient_debris|crimson_|warped_|shroomlight|end_stone|chorus_)/;
const WANTED_FIRST = new Set(["oak_log", "cobblestone"]);   // what to name when nothing else decides
// Easy to break, hard to come across: only in some biomes, or in a garden.
const SCARCE = /^(bamboo|cherry_|pale_oak_|mangrove_|beetroot|wither_rose|torchflower|pitcher_)/;
// A bucket of something is an empty bucket used on it.
const BUCKET_SOURCES = { milk_bucket: "cow", water_bucket: "water", lava_bucket: "lava" };

function smeltSource(itemName) {
    return SMELT_SOURCES[itemName] || null;
}

/** Every furnace input that gives the item: any log makes charcoal. */
function smeltSources(registry, itemName) {
    if (itemName === "charcoal") {
        return Object.keys(registry.itemsByName).filter((n) => /_(log|stem)$/.test(n) && !n.startsWith("stripped_"));
    }
    const from = smeltSource(itemName);
    return from ? [from] : [];
}

/** Did somebody put this block there, as far as its name can tell? */
function isPlacedByPeople(registry, blockName) {
    if (NATURAL_THOUGH_CRAFTABLE.has(blockName)) return false;
    if (ALWAYS_PLACED.test(blockName) || blockName.startsWith("potted_")) return true;
    const item = registry.itemsByName?.[blockName];
    return !!(item && registry.recipes?.[item.id]?.length);
}

function animalSource(itemName) {
    return ANIMAL_SOURCES[itemName] || null;
}

/** {tier, kind} for a tool name, else null. */
function toolParts(name) {
    const [tier, kind] = String(name).split("_");
    if (!TOOL_TIERS.includes(tier) || !TOOL_KINDS.includes(kind)) return null;
    return { tier, kind };
}

/** Every item that would satisfy a requirement for `name` — itself, plus
 *  any higher tier of the same tool. */
const QUALIFYING = new Map();
function qualifyingItems(name) {
    let all = QUALIFYING.get(name);
    if (!all) {
        const parts = toolParts(name);
        all = !parts ? [name] : [name, ...TOOL_TIERS.map((tier) => `${tier}_${parts.kind}`)
            .filter((alt, i) => alt !== name && HARVEST_LEVEL[TOOL_TIERS[i]] >= HARVEST_LEVEL[parts.tier])];
        QUALIFYING.set(name, all);
    }
    return all;
}

/** How many of `name` the ledger can cover, counting higher tool tiers. */
function heldFor(available, name) {
    let held = 0;
    for (const alt of qualifyingItems(name)) held += available[alt] || 0;
    return held;
}

/** Spend `qty` of `name` from the ledger, weakest qualifying tier first so a
 *  diamond pickaxe isn't "used up" by a job a wooden one covers. */
function spend(available, name, qty) {
    let left = qty;
    for (const alt of qualifyingItems(name)) {
        if (left <= 0) break;
        const have = available[alt] || 0;
        const take = Math.min(have, left);
        if (take > 0) {
            available[alt] = have - take;
            left -= take;
        }
    }
    return qty - left;
}

/** minecraft-data recipe cells come in three shapes across versions:
 *  plain item id, [id, metadata], or {id, metadata}. Normalize to id|null. */
function cellId(cell) {
    if (cell == null) return null;
    if (typeof cell === "number") return cell >= 0 ? cell : null;
    if (Array.isArray(cell)) return cellId(cell[0]);
    if (typeof cell === "object") return cellId(cell.id);
    return null;
}

/** All crafting recipes for an item as [{ingredientName: count}], plus the
 *  output count per craft. */
function craftingRecipes(registry, itemName) {
    const item = registry.itemsByName[itemName];
    if (!item) return null;
    const raw = registry.recipes?.[item.id];
    if (!raw || !raw.length) return null;
    const out = [];
    for (const r of raw) {
        const ids = [];
        if (Array.isArray(r.ingredients)) {
            for (const ing of r.ingredients) {
                const id = cellId(ing);
                if (id != null) ids.push(id);
            }
        } else if (Array.isArray(r.inShape)) {
            for (const row of r.inShape) {
                for (const cell of row) {
                    const id = cellId(cell);
                    if (id != null) ids.push(id);
                }
            }
        }
        if (!ids.length) continue;
        const ingredients = {};
        for (const id of ids) {
            const name = registry.items[id]?.name;
            if (!name) continue;
            ingredients[name] = (ingredients[name] || 0) + 1;
        }
        const result = r.result;
        const count = typeof result === "number" ? 1 : (result?.count ?? 1);
        const needsTable = Array.isArray(r.inShape)
            ? r.inShape.length > 2 || r.inShape.some((row) => row.length > 2)
            : ids.length > 4;
        out.push({ ingredients, outputCount: Math.max(1, count), needsTable });
    }
    return out.length ? out : null;
}

// Field crops, keyed by BLOCK name. minecraft-data lists only what a plant
// drops at any age (its seed), so "wheat" had no known source at all and
// neither did beetroot. `ripe` is the age that yields the crop itself.
const CROPS = {
    wheat: { item: "wheat", seed: "wheat_seeds", ripe: 7, soil: "farmland" },
    carrots: { item: "carrot", seed: "carrot", ripe: 7, soil: "farmland" },
    potatoes: { item: "potato", seed: "potato", ripe: 7, soil: "farmland" },
    beetroots: { item: "beetroot", seed: "beetroot_seeds", ripe: 3, soil: "farmland" },
    nether_wart: { item: "nether_wart", seed: "nether_wart", ripe: 3, soil: "soul_sand" },
};

/** The crop block for a crop's block or item name ("carrot" → "carrots"),
 *  or null. Seeds that are not themselves the crop don't count: asking for
 *  wheat_seeds means grass, not somebody's young wheat. */
function cropBlockFor(name) {
    if (CROPS[name]) return name;
    return Object.keys(CROPS).find((block) => CROPS[block].item === name) || null;
}

/** Blocks that only SOMETIMES drop the item, which minecraft-data leaves out
 *  of `drops` (or lists in one version and not the next). Mining one of
 *  these and getting nothing is normal: try the next. */
function chanceSources(registry, itemName) {
    let names = [];
    if (itemName === "flint") names = ["gravel"];
    else if (itemName === "wheat_seeds") names = ["short_grass", "tall_grass", "grass", "fern"];
    else if (itemName === "snowball") names = ["snow", "snow_block"];
    else if (itemName === "apple") names = ["oak_leaves", "dark_oak_leaves"];
    else if (itemName.endsWith("_sapling")) names = [itemName.replace(/_sapling$/, "_leaves")];
    return names.filter((n) => registry.blocksByName?.[n]);
}

/** Blocks to mine for the item — "where do I get this". Only what the world
 *  itself provides: placed things (potted plants, chests, an ender chest for
 *  its obsidian) are somebody's. */
function blockSources(registry, itemName) {
    const item = registry.itemsByName[itemName];
    if (!item) return [];
    const crop = cropBlockFor(itemName);
    if (crop && registry.blocksByName?.[crop]) return [crop];
    const chance = chanceSources(registry, itemName);
    if (chance.length) return chance;
    const sources = [];
    for (const block of Object.values(registry.blocks)) {
        if (!block.drops?.includes(item.id) || isPlacedByPeople(registry, block.name)) continue;
        // The plant itself over its sprout, its stem or its lower half.
        if (block.name === itemName) sources.unshift(block.name);
        else if (!/_stem$|_sapling$|_plant$/.test(block.name)) sources.push(block.name);
    }
    return sources;
}

/** The weakest tool that can harvest a block, or null when hands will do.
 *  This is the prerequisite that otherwise ambushes a gather step. */
function requiredTool(registry, blockName) {
    const block = registry.blocksByName?.[blockName];
    const ids = Object.keys(block?.harvestTools || {});
    if (!ids.length) return null;
    const names = ids.map((id) => registry.items?.[id]?.name).filter(Boolean);
    if (!names.length) return null;
    // Weakest tier available, so the plan doesn't demand a diamond pickaxe
    // to mine stone.
    let best = names[0], bestRank = 99;
    for (const n of names) {
        const parts = toolParts(n);
        const rank = parts ? TOOL_TIERS.indexOf(parts.tier) : 50;
        if (rank < bestRank) { bestRank = rank; best = n; }
    }
    return best;
}

function inventoryCounts(bot) {
    const counts = {};
    for (const item of bot.inventory.items()) {
        counts[item.name] = (counts[item.name] || 0) + item.count;
    }
    return counts;
}

/** Stable id for "this way of getting this item", for failure counting. */
function methodKey(name, method) {
    if (method.kind === "craft") return `craft:${name}`;
    if (method.kind === "smelt") return `smelt:${name}:${method.from}`;
    if (method.kind === "gather") return `gather:${name}:${method.source}`;
    if (method.kind === "fill") return `fill:${name}`;
    return `hunt:${name}:${method.source}`;
}

/** Every way to obtain every item, worked out once per registry: the whole
 *  book is needed to weigh one plan. */
const METHOD_BOOKS = new WeakMap();
function methodBook(registry) {
    let book = METHOD_BOOKS.get(registry);
    if (book) return book;
    book = new Map();
    for (const name of Object.keys(registry.itemsByName)) {
        const out = [];
        for (const recipe of craftingRecipes(registry, name) || []) out.push({ kind: "craft", ...recipe });
        for (const from of smeltSources(registry, name)) out.push({ kind: "smelt", from });
        for (const source of blockSources(registry, name)) {
            out.push({ kind: "gather", source, tool: requiredTool(registry, source) });
        }
        if (BUCKET_SOURCES[name]) out.push({ kind: "fill", from: "bucket", source: BUCKET_SOURCES[name] });
        const animal = animalSource(name);
        if (animal) out.push({ kind: "hunt", source: animal });
        book.set(name, out);
    }
    METHOD_BOOKS.set(registry, book);
    return book;
}

/** What one step costs by itself: its failures so far, a trip to another
 *  dimension, and a nudge toward what is known to be close by. */
function stepCost(name, method, ctx) {
    let cost = 1 + (ctx.fails[methodKey(name, method)] || 0);
    if (method.kind === "gather") {
        if (!ctx.away && OTHER_DIMENSION.test(method.source)) cost += 12;
        if (SCARCE.test(name)) cost += 2;
        if (ctx.prefer.has(name) || ctx.prefer.has(method.source)) cost -= 0.4;
        else if (WANTED_FIRST.has(name)) cost -= 0.1;
    }
    return cost;
}

/** What a method takes, as [item, count] pairs: ingredients, or the tool. */
function inputsOf(method, amount) {
    if (method.kind === "craft") {
        const crafts = Math.ceil(amount / method.outputCount);
        return Object.entries(method.ingredients).map(([ing, per]) => [ing, per * crafts]);
    }
    if (method.kind === "smelt" || method.kind === "fill") return [[method.from, amount]];
    return method.kind === "gather" && method.tool ? [[method.tool, 1]] : [];
}

/** The hardest input decides; the rest only break ties. */
function hardest(costs) {
    const top = Math.max(0, ...costs);
    return top >= UNREACHABLE ? UNREACHABLE : top + 0.01 * costs.reduce((a, b) => a + b, 0);
}

/** The rough cost of GETTING each item (more of it than we hold): how deep
 *  its cheapest route goes. Recipes run in circles (ingot, block, ingot), so
 *  this settles by relaxation: everything starts out of reach, and each pass
 *  lets costs drop until none does. */
function costTable(ctx) {
    if (ctx.costs) return ctx.costs;
    const costs = new Map();
    const need = (name) => (heldFor(ctx.available, name) > 0 ? 0 : costs.get(name) ?? UNREACHABLE);
    for (const [name, methods] of ctx.book) {
        if (!methods.length) costs.set(name, UNKNOWN_SOURCE + (ctx.fails[name] || 0));
    }
    for (let changed = true, pass = 0; changed && pass < 60; pass++) {
        changed = false;
        for (const [name, methods] of ctx.book) {
            for (const method of methods) {
                const child = hardest(inputsOf(method, 1).map(([input]) => need(input)));
                if (child >= UNREACHABLE) continue;
                const cost = child + stepCost(name, method, ctx);
                if (cost < (costs.get(name) ?? UNREACHABLE) - 1e-9) { costs.set(name, cost); changed = true; }
            }
        }
    }
    ctx.costs = costs;
    return costs;
}

/** Cheapest way to get `amount` more of `name` right now. An ingredient we
 *  hold only some of still has to be fetched, so it is priced as such. */
function bestMethod(name, amount, ctx) {
    const costs = costTable(ctx);
    const price = (item, qty) => (heldFor(ctx.available, item) >= qty ? 0 : costs.get(item) ?? UNREACHABLE);
    let best = null, bestCost = UNREACHABLE;
    for (const method of ctx.book.get(name) || []) {
        const child = hardest(inputsOf(method, amount)
            .map(([input, qty]) => (ctx.walking.has(input) ? UNREACHABLE : price(input, qty))));
        if (child >= UNREACHABLE) continue;
        const cost = child + stepCost(name, method, ctx);
        if (cost < bestCost - 1e-9) { bestCost = cost; best = method; }
    }
    return best;
}

/** Build the full acquisition plan for `amount` of `itemName`. Returns
 *  {steps, missing, requiresCraftingTable, unknown} where steps are in
 *  dependency order (base materials first).
 *
 *  `opts.fails` is a {methodKey: count} map of routes that have failed in
 *  the world — pass it to make the plan route around them. `opts.prefer`
 *  names items or blocks known to be close by (which wood grows here).
 *  `opts.stations` lists the crafting_table/furnace the plan has to provide
 *  for itself, because none is near. */
function planRecipe(bot, itemName, amount = 1, opts = {}) {
    const registry = bot.registry;
    if (!registry.itemsByName[itemName]) {
        return { unknown: true, steps: [], missing: {}, requiresCraftingTable: false };
    }
    const ctx = {
        available: inventoryCounts(bot),
        fails: opts.fails || {},
        prefer: new Set(opts.prefer || []),
        away: /nether|end/.test(String(bot.game?.dimension || "")),
        book: methodBook(registry),
        costs: null,
        // Recursion stack, NOT a visited set: a visited set silently dropped
        // the second branch's demand for a shared ingredient (a pickaxe
        // needs 3 planks for the head plus 2 more via sticks — it reported
        // 3, not 5).
        walking: new Set(),
    };
    const steps = [];
    const missing = {};

    const resolve = (name, needed) => {
        if (ctx.walking.has(name)) return;   // cycle (gold nugget ↔ ingot)
        ctx.walking.add(name);
        try {
            resolveInner(name, needed);
        } finally {
            ctx.walking.delete(name);
        }
    };

    const resolveInner = (name, needed) => {
        // What was ASKED for is meant as said: a diamond sword in the bag
        // does not make an iron one. A requirement along the way takes any
        // tool that does the job.
        const asked = ctx.walking.size === 1 && name === itemName;
        const have = asked ? ctx.available[name] || 0 : heldFor(ctx.available, name);
        if (have >= needed) { spend(ctx.available, name, needed); return; }
        const short = needed - have;
        spend(ctx.available, name, have);
        ctx.costs = null;   // the ledger moved; the old costs are stale

        const method = bestMethod(name, short, ctx);

        if (method?.kind === "smelt") {
            steps.push({ action: "smelt", item: name, amount: short, from: method.from });
            resolve(method.from, short);
            return;
        }
        if (method?.kind === "craft") {
            const crafts = Math.ceil(short / method.outputCount);
            const scaled = {};
            for (const [ing, per] of Object.entries(method.ingredients)) scaled[ing] = per * crafts;
            steps.push({
                action: "craft",
                item: name,
                amount: short,
                ingredients: scaled,
                needsTable: method.needsTable,
            });
            for (const [ing, n] of Object.entries(scaled)) resolve(ing, n);
            // Batch rounding leaves spares — credit them so the next need
            // doesn't send the bot back out for wood it already has.
            const surplus = (crafts * method.outputCount) - short;
            if (surplus > 0) ctx.available[name] = (ctx.available[name] || 0) + surplus;
            return;
        }
        if (method?.kind === "gather") {
            // The tool is part of the plan, not a surprise mid-mine.
            // Mining does not use it up, so the next step has it too.
            if (method.tool && heldFor(ctx.available, method.tool) < 1) {
                resolve(method.tool, 1);
                ctx.available[method.tool] = (ctx.available[method.tool] || 0) + 1;
            }
            steps.push({ action: "gather", item: name, amount: short, source: method.source, tool: method.tool || null });
            missing[name] = (missing[name] || 0) + short;
            return;
        }
        if (method?.kind === "fill") {
            steps.push({ action: "fill", item: name, amount: short, from: method.from, source: method.source });
            resolve(method.from, short);
            return;
        }
        if (method?.kind === "hunt") {
            steps.push({ action: "hunt", item: name, amount: short, source: method.source });
            missing[name] = (missing[name] || 0) + short;
            return;
        }
        // Nothing knows how to get it — say so plainly.
        steps.push({ action: "gather", item: name, amount: short, source: "unknown", tool: null });
        missing[name] = (missing[name] || 0) + short;
    };

    resolve(itemName, Math.max(1, amount | 0));
    // The furnace first: building one may be what calls for the table.
    for (const [station, wanted] of [["furnace", (s) => s.action === "smelt"], ["crafting_table", (s) => s.needsTable]]) {
        if (!opts.stations?.includes(station) || !steps.some(wanted)) continue;
        if (!ctx.available[station] && !steps.some((s) => s.item === station)) resolve(station, 1);
    }

    // Shared ingredients resolve once per branch — merge the duplicates so
    // "planks" reads as one line with the TOTAL amount.
    const byKey = new Map();
    for (const s of steps) {
        const key = `${s.action}:${s.item}:${s.from || s.source || ""}`;
        const prior = byKey.get(key);
        if (!prior) { byKey.set(key, s); continue; }
        prior.amount += s.amount;
        prior.needsTable ||= s.needsTable;
        for (const [ing, n] of Object.entries(s.ingredients || {})) {
            prior.ingredients[ing] = (prior.ingredients[ing] || 0) + n;
        }
    }
    // Then put them in the order they can be DONE: everything a step uses
    // up, stands at or holds comes before it.
    const merged = [...byKey.values()];
    const ordered = [];
    const seen = new Set();
    const visit = (step) => {
        if (seen.has(step)) return;
        seen.add(step);
        const uses = [...Object.keys(step.ingredients || {})];
        if (step.from) uses.push(step.from);
        if (step.tool) {
            // The tool named, or whichever better one the plan makes instead.
            uses.push(byKey.has(`craft:${step.tool}:`) ? step.tool
                : qualifyingItems(step.tool).find((t) => byKey.has(`craft:${t}:`)));
        }
        if (step.needsTable) uses.push("crafting_table");
        if (step.action === "smelt") uses.push("furnace");
        for (const s of merged) if (uses.includes(s.item)) visit(s);
        ordered.push(step);
    };
    merged.forEach(visit);
    return {
        unknown: false,
        steps: ordered,
        missing,
        requiresCraftingTable: ordered.some((s) => s.needsTable),
    };
}

/** LLM-facing rendering: dependency order (do first → do last), with what's
 *  already covered by inventory omitted. */
function describePlan(bot, itemName, amount = 1, opts = {}) {
    const plan = planRecipe(bot, itemName, amount, opts);
    if (plan.unknown) return `"${itemName}" is not a real item id.`;
    if (!plan.steps.length) return `You already have ${amount}x ${itemName}.`;
    const lines = [`Plan for ${amount}x ${itemName} (in order):`];
    plan.steps.forEach((s, i) => {
        if (s.action === "craft") {
            const ing = Object.entries(s.ingredients).map(([n, c]) => `${c}x ${n}`).join(" + ");
            lines.push(`${i + 1}. craft ${s.amount}x ${s.item} from ${ing}${s.needsTable ? " (needs crafting_table)" : ""}`);
        } else if (s.action === "smelt") {
            lines.push(`${i + 1}. smelt ${s.amount}x ${s.from} -> ${s.item} (needs furnace + fuel)`);
        } else if (s.action === "fill") {
            lines.push(`${i + 1}. use a bucket on ${s.source} for ${s.amount}x ${s.item}`);
        } else if (s.action === "hunt") {
            lines.push(`${i + 1}. hunt ${s.source} for ${s.amount}x ${s.item}`);
        } else {
            lines.push(`${i + 1}. gather ${s.amount}x ${s.item}`
                + (s.source !== "unknown" ? ` (mine ${s.source}` : " (source unknown")
                + (s.tool ? `, needs ${s.tool}` : "") + ")");
        }
    });
    if (plan.requiresCraftingTable) lines.push("A crafting_table is required at some step.");
    const missing = Object.entries(plan.missing);
    if (missing.length) {
        lines.push(`Base resources to acquire: ${missing.map(([n, c]) => `${c}x ${n}`).join(", ")}.`);
    } else {
        lines.push("All base resources are already in inventory.");
    }
    return lines.join("\n");
}

module.exports = {
    CROPS,
    cropBlockFor,
    chanceSources,
    isPlacedByPeople,
    planRecipe, describePlan, smeltSource, animalSource, blockSources,
    qualifyingItems, requiredTool, methodKey,
};
