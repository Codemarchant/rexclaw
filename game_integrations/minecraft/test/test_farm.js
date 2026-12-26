// Farming and storage against real block/item data: ripe crops are cut and
// sown again while young ones stay, seeds and flint come from the blocks
// that really drop them, a full chest never swallows more than it holds, a
// hand-over is judged by who picked the items up, and players are never
// attacked.
"use strict";
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const { Vec3 } = require("vec3");
const registry = require("prismarine-registry")("26.1");
const Block = require("prismarine-block")(registry);
const { buildRuntime } = require("../skills.js");
const { chanceSources, cropBlockFor } = require("../recipe_planner.js");

// --- a tiny world ----------------------------------------------------------
const world = new Map();
const key = (p) => `${p.x},${p.y},${p.z}`;
const put = (x, y, z, name, props = {}) => world.set(`${x},${y},${z}`, { name, props });
const stacks = [];
const add = (name, count) => {
    const has = stacks.find((s) => s.name === name);
    if (has) has.count += count;
    else stacks.push({ name, count, type: registry.itemsByName[name].id });
};
const take = (name, count) => {
    const s = stacks.find((i) => i.name === name);
    s.count -= count;
    if (!s.count) stacks.splice(stacks.indexOf(s), 1);
};

const bot = Object.assign(new EventEmitter(), {
    registry,
    game: { gameMode: "survival" },
    username: "Rex",
    players: {},
    entities: {},
    heldItem: null,
    entity: { id: 1, position: new Vec3(0.5, 65, 0.5) },
    inventory: { items: () => stacks, emptySlotCount: () => 36 - stacks.length },
    pathfinder: { goto: async () => {}, setGoal() {} },
    blockAt(p) {
        const at = world.get(key(p)) || { name: "air", props: {} };
        const block = Block.fromProperties(registry.blocksByName[at.name].id, at.props, 0);
        block.position = p.floored();
        return block;
    },
    findBlocks({ matching, count = 1 }) {
        const ids = [].concat(matching);
        return [...world.entries()]
            .filter(([, b]) => ids.includes(registry.blocksByName[b.name].id))
            .map(([k]) => new Vec3(...k.split(",").map(Number)))
            .slice(0, count);
    },
    findBlock(o) { const [p] = this.findBlocks(o); return p ? this.blockAt(p) : null; },
    async equip(item) { this.heldItem = stacks.find((s) => s.type === (item.type ?? item)) || null; },
    async lookAt() {},
    async dig(block) {
        world.delete(key(block.position));
        if (block.name === "wheat") { add("wheat", 1); add("wheat_seeds", 1); }
    },
    async activateBlock(block) {
        if (/_hoe$/.test(this.heldItem?.name) && block.name === "dirt") {
            world.set(key(block.position), { name: "farmland", props: { moisture: 0 } });
        }
        if (this.heldItem?.name === "wheat_seeds" && block.name === "farmland") {
            put(block.position.x, block.position.y + 1, block.position.z, "wheat", { age: 0 });
            take("wheat_seeds", 1);
        }
    },
});
const host = {
    online: true, bot, reflexes: {}, status: () => ({}),
    inventory: () => stacks.map((s) => ({ name: s.name, count: s.count })),
};
const rt = buildRuntime(host, new AbortController(), { log() {}, notify() {}, done() {} });
const fails = async (promise, pattern) => assert.rejects(promise, (e) => {
    assert.match(e.message, pattern);
    return true;
});

(async () => {
    // --- where things come from -------------------------------------------
    assert.ok(chanceSources(registry, "flint").includes("gravel"));
    assert.ok(chanceSources(registry, "oak_sapling").includes("oak_leaves"));
    assert.strictEqual(chanceSources(registry, "cobblestone").length, 0);
    assert.strictEqual(cropBlockFor("carrot"), "carrots");

    // --- harvest: two ripe, one young -------------------------------------
    for (const [x, age] of [[1, 7], [2, 7], [3, 3]]) {
        put(x, 64, 1, "farmland", { moisture: 7 });
        put(x, 65, 1, "wheat", { age });
    }
    put(4, 64, 1, "water", { level: 0 });
    const cut = await rt.harvest("wheat");
    assert.deepStrictEqual(cut, { gathered: 2, cut: 2, sownAgain: 2, stillGrowing: 1 });
    assert.strictEqual(world.get("3,65,1").props.age, 3, "a young plant must stay");
    assert.strictEqual(world.get("1,65,1").props.age, 0, "a cut spot must be sown again");
    await fails(rt.harvest("wheat"), /no ripe wheat.*3 still growing/);
    await fails(rt.harvest("oak_log"), /not a field crop/);
    // collect() takes the same road instead of ripping up young plants.
    await fails(rt.collect("wheat", 2), /no ripe wheat/);

    // --- sow: tills first, and says what is missing -----------------------
    put(6, 64, 1, "dirt");
    add("wheat_seeds", 2);
    await fails(rt.sow("wheat_seeds", 6, 64, 1), /no hoe/);
    add("wooden_hoe", 1);
    const sown = await rt.sow("wheat_seeds", 6, 64, 1);
    assert.deepStrictEqual(sown.at, { x: 6, y: 64, z: 1 });
    assert.strictEqual(world.get("6,65,1").name, "wheat");
    await fails(rt.sow("wheat_seeds", 6, 64, 1), /already grows/);

    // --- a chest with room for ten more ------------------------------------
    put(1, 65, 3, "chest", { facing: "north", type: "single", waterlogged: false });
    stacks.length = 0;
    add("cobblestone", 30);
    const stored = [{ name: "cobblestone", count: 54 },
        ...Array.from({ length: 26 }, () => ({ name: "dirt", count: 64 }))];
    const chest = {
        inventoryStart: 27, inventoryEnd: 63,
        items: () => stacks,
        containerItems: () => stored,
        async deposit(id, meta, n) { take("cobblestone", n); stored[0].count += n; },
        close() {},
    };
    bot.openBlock = async () => chest;
    await fails(rt.depositAt(1, 65, 3), /chest is full: put in 10x cobblestone, still carrying 20x cobblestone/);
    assert.strictEqual(stored[0].count, 64);
    assert.deepStrictEqual((await rt.chestContents(1, 65, 3))[0], { name: "cobblestone", count: 64 });

    // --- giving by the user's real name ------------------------------------
    const alex = { id: 7, type: "player", name: "player", username: "Blockhead", isValid: true, position: new Vec3(2, 65, 0) };
    bot.players = { Blockhead: { username: "Blockhead", entity: alex } };
    bot.entities = { 7: alex };
    const drop = { getDroppedItem: () => ({ name: "cobblestone", count: 5 }) };
    let picker = alex;
    bot.toss = async (id, meta, n) => {
        take("cobblestone", n);
        setImmediate(() => bot.emit("playerCollect", picker, drop));
    };
    assert.deepStrictEqual(await rt.give("Alex", "cobblestone", 5), { gave: "cobblestone", to: "Blockhead", count: 5 });
    picker = bot.entity;
    await fails(rt.give("Alex", "cobblestone", 5), /picked it up again/);

    // --- never a player ----------------------------------------------------
    await fails(rt.attack("Blockhead"), /don't fight players/);
    await fails(rt.shoot("Blockhead"), /don't fight players/);

    console.log("FARM-OK");
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
