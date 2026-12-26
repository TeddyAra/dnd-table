import { get, list } from "./rules.js";

/* Starting equipment: what a class or background gives, and putting it in the inventory. */

const WEAPONS = {
    "simple-weapons": weapon => !weapon.martial,
    "martial-weapons": weapon => weapon.martial,
    "simple-melee-weapons": weapon => !weapon.martial && !weapon.ranged,
    "martial-melee-weapons": weapon => weapon.martial && !weapon.ranged
};

/* The items to choose from for "any martial weapon", "a holy symbol"... category: one or several */
export function itemsIn(category, year) {
    const categories = [].concat(category);

    return list("equipment", year).filter(item => categories.some(name => WEAPONS[name]
        ? item.weapon && WEAPONS[name](item.weapon)
        : item.groups.includes(name) || item.groups.includes(name.replace(/s$/, ""))));
}

export const newItem = (ref, kind = "equipment", extra = {}) => ({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    ref, kind, count: 1, equipped: false, attuned: false, bonus: 0, ...extra
});

/* Adds an item, or raises the count of one that's already there (weapons, armor and magic items stay apart). */
export function addItem(character, ref, count = 1, kind = "equipment") {
    const rule = get(kind, ref);
    const stacks = kind === "equipment" && !rule?.armor;
    const existing = stacks && character.items.find(item => item.kind === kind && item.ref === ref && !item.bonus);

    if (existing) {
        existing.count += count;

        return existing;
    }

    const item = newItem(ref, kind, { count });

    character.items.push(item);

    return item;
}

/*
 * picks: the option taken from each set, and what was chosen in it:
 *   [{ option: 0, choices: [["2024:flute"]] }]
 * Armor, shields and weapons are put on right away, if they don't get in the way of each other.
 */
export function takeEquipment(character, equipment, year, picks) {
    const bundles = [equipment, ...(equipment.sets ?? []).map((set, index) => set.options[picks[index]?.option ?? 0])];
    const refs = [];

    bundles.forEach((bundle, index) => {
        character.coins.gp += bundle.gold ?? 0;
        (bundle.items ?? []).forEach(item => refs.push([`${year}:${item.key}`, item.count ?? 1]));

        if (index > 0) {
            (picks[index - 1]?.choices ?? []).flat().filter(Boolean).forEach(ref => refs.push([ref, 1]));
        }
    });

    for (const [ref, count] of refs) {
        const rule = get("equipment", ref);

        if (!rule) {
            continue;
        }

        const item = addItem(character, ref, count);

        if (rule.weapon) {
            item.equipped = true;
        } else if (rule.armor) {
            const sameKind = other => (get("equipment", other.ref)?.armor?.kind === "shield") === (rule.armor.kind === "shield");

            item.equipped = !character.items.some(other => other !== item && other.equipped && get("equipment", other.ref)?.armor && sameKind(other));
        }
    }
}
