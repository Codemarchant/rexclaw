// What the bot makes of its things on versions that describe items by
// components (1.20.5+): enchantments, potions, armor and weapons by worth.
// Includes the patched dig time: an enchanted tool or helmet used to make
// every dig fail there, and a copy of mineflayer without the patch still does.
"use strict";

const assert = require("node:assert/strict");
const registry = require("prismarine-registry")("26.1");
const Item = require("prismarine-item")(registry);
const Block = require("prismarine-block")(registry);
const { EventEmitter } = require("node:events");
const { Vec3 } = require("vec3");
const { bestWeapon, armorRank, enchantsOf, potionOf, foodPoints, isDrink } = require("../gear");

function item(name, components = []) {
    return Item.fromNotch({
        itemCount: 1, itemId: registry.itemsByName[name].id,
        addedComponentCount: components.length, removedComponentCount: 0, components, removeComponents: [],
    });
}
const enchanted = (name, enchant, level) => item(name, [
    { type: "enchantments", data: { enchantments: [{ id: registry.enchantmentsByName[enchant].id, level }] } },
]);

const bot = Object.assign(new EventEmitter(), {
    registry,
    game: { gameMode: "survival" },
    entity: { position: new Vec3(0, 64, 0), onGround: true, effects: {}, eyeHeight: 1.62 },
    inventory: { slots: [], items: () => bot.bag },
    getEquipmentDestSlot: () => 5,
    blockAt: () => null,
});

// Enchantments and potions read off the components
assert.deepEqual(enchantsOf(bot, enchanted("iron_pickaxe", "efficiency", 3)), ["efficiency 3"]);
assert.deepEqual(enchantsOf(bot, item("iron_pickaxe")), []);
assert.equal(potionOf(item("potion", [{ type: "potion_contents", data: { potionId: 0, customEffects: [] } }])), "water");
assert.equal(potionOf(item("splash_potion", [{ type: "potion_contents", data: { potionId: 24, customEffects: [] } }])), "healing");
assert.equal(potionOf(item("bread")), null);

// What can be eaten. The data for this version calls buckets of fish food,
// and eating one lets the fish out.
assert.equal(foodPoints(bot, "bread"), 5);
assert.equal(foodPoints(bot, "salmon_bucket"), 0);
assert.equal(foodPoints(bot, "oak_log"), 0);
assert.ok(isDrink("potion") && isDrink("milk_bucket") && !isDrink("splash_potion"));

// Which one to fight with, which one to wear
bot.bag = ["wooden_sword", "copper_axe", "iron_pickaxe"].map((n) => item(n));
assert.equal(bestWeapon(bot).name, "copper_axe");
bot.bag = [item("iron_pickaxe")];
assert.equal(bestWeapon(bot), null);
const worst = ["leather_helmet", "copper_helmet", "iron_helmet", "diamond_helmet", "netherite_helmet"];
assert.deepEqual([...worst].sort((a, b) => armorRank(a) - armorRank(b)), worst);

// Dig time with enchanted gear (patches/mineflayer)
require("mineflayer/lib/plugins/digging")(bot);
const stone = () => Block.fromStateId(registry.blocksByName.stone.defaultState, 0);
bot.heldItem = item("iron_pickaxe");
const plain = bot.digTime(stone());
bot.heldItem = enchanted("iron_pickaxe", "efficiency", 5);
assert.ok(bot.digTime(stone()) < plain, "efficiency digs faster");
bot.heldItem = item("iron_pickaxe");
bot.inventory.slots[5] = enchanted("diamond_helmet", "aqua_affinity", 1);
assert.equal(bot.digTime(stone()), plain, "an enchanted helmet does not get in the way");

console.log("GEAR-OK");
