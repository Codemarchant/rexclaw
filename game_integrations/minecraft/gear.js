// What the things in the bag are worth: which weapon to fight with, which
// armor to wear, what is enchanted. Shared by the skills, the reflexes and
// the status snapshot, so they never disagree.
"use strict";

// Weakest first. Copper (1.21.9) hits like stone and sits between leather
// and gold as armor.
const WEAPON_MATERIALS = ["wooden", "golden", "stone", "copper", "iron", "diamond", "netherite"];
const ARMOR_MATERIALS = ["leather", "copper", "golden", "chainmail", "turtle", "iron", "diamond", "netherite"];
const ARMOR_SLOTS = { helmet: "head", chestplate: "torso", leggings: "legs", boots: "feet" };

/** How good an item is in a fight at close range, -1 when it is no weapon.
 *  A sword beats the axe and the spear of its own material. */
function weaponRank(name) {
    if (name === "mace") return 45;
    if (name === "trident") return 44;
    const m = /^([a-z]+)_(sword|axe|spear)$/.exec(name || "");
    const material = m ? WEAPON_MATERIALS.indexOf(m[1]) : -1;
    if (material < 0) return -1;
    return material * 10 + { sword: 5, axe: 4, spear: 3 }[m[2]];
}

/** Best melee weapon carried. Null when unarmed. */
function bestWeapon(bot) {
    let best = null, bestRank = -1;
    for (const item of bot.inventory.items()) {
        const rank = weaponRank(item.name);
        if (rank > bestRank) { bestRank = rank; best = item; }
    }
    return best;
}

function armorRank(name) {
    return ARMOR_MATERIALS.indexOf(String(name || "").split("_")[0]);
}

/** Enchantments on an item as "sharpness 3", books included. prismarine-item
 *  hands newer versions' raw component back ({enchantments:[{id, level}]})
 *  where older ones gave a plain list of names. */
function enchantsOf(bot, item) {
    const parts = item?.componentMap?.size
        ? ["enchantments", "stored_enchantments"].flatMap((k) => item.componentMap.get(k)?.data?.enchantments || [])
        : [].concat(item?.enchants || []);
    return parts.map((e) => `${e.name || bot.registry.enchantments?.[e.id]?.name || `enchantment ${e.id}`} ${e.lvl ?? e.level}`);
}

// The potions in the order of the game's own registry (1.20.5+), which the
// data package does not carry: an item says only the number.
const POTIONS = ["water", "mundane", "thick", "awkward", "night_vision", "long_night_vision",
    "invisibility", "long_invisibility", "leaping", "long_leaping", "strong_leaping",
    "fire_resistance", "long_fire_resistance", "swiftness", "long_swiftness", "strong_swiftness",
    "slowness", "long_slowness", "strong_slowness", "turtle_master", "long_turtle_master",
    "strong_turtle_master", "water_breathing", "long_water_breathing", "healing", "strong_healing",
    "harming", "strong_harming", "poison", "long_poison", "strong_poison", "regeneration",
    "long_regeneration", "strong_regeneration", "strength", "long_strength", "strong_strength",
    "weakness", "long_weakness", "luck", "slow_falling", "long_slow_falling",
    "wind_charged", "weaving", "oozing", "infested"];

/** What is in a bottle ("water", "healing"), null for anything else. */
function potionOf(item) {
    if (!/potion$|^tipped_arrow$/.test(item?.name || "")) return null;
    const id = item.componentMap?.get?.("potion_contents")?.data?.potionId;
    if (Number.isInteger(id)) return POTIONS[id] || null;
    return String(item.nbt?.value?.Potion?.value || "").replace("minecraft:", "") || null;
}

/** Hunger points something fills when eaten, 0 when it is not food. The
 *  newest data lists buckets of fish as food too: using one does not eat
 *  the fish, it lets it out. */
function foodPoints(bot, name) {
    if (/_bucket$/.test(name || "")) return 0;
    return bot.registry.foodsByName?.[name]?.foodPoints || 0;
}

/** Edible, and poisonous or likely to make one hungrier. */
const SICKENING = new Set(["rotten_flesh", "spider_eye", "poisonous_potato", "pufferfish", "chicken"]);

/** Goes down by drinking (splash and lingering potions are thrown). */
const isDrink = (name) => /^(potion|milk_bucket|honey_bottle|ominous_bottle)$/.test(name || "");

module.exports = { ARMOR_SLOTS, weaponRank, bestWeapon, armorRank, enchantsOf, potionOf, foodPoints, SICKENING, isDrink };
