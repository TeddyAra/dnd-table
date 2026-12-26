/*
 * The rules of both editions (made by tools/build-rules.mjs). Everything outside
 * this file refers to a rule as "<year>:<key>", e.g. "2024:fireball", because a
 * character can use things from the other edition too. Things from 2014 are
 * called "Legacy", like on D&D Beyond.
 */

export const YEARS = ["2024", "2014"];

export const CUSTOM = "custom";

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

export const ABILITY_NAMES = {
    str: "Strength", dex: "Dexterity", con: "Constitution",
    int: "Intelligence", wis: "Wisdom", cha: "Charisma"
};

export const SPECIES_WORD = { 2014: "Race", 2024: "Species" };

const rules = {};   // year → { classes, species, backgrounds, feats, conditions, skills, spells, equipment, magic, ... }
const lookups = {}; // year → kind → Map(key → rule)

/* The data leaves out empty lists and false; put the lists back so nobody has to check. */
function fill(rule, fields) {
    for (const field of fields) {
        rule[field] ??= [];
    }
}

function prepare(core) {
    for (const entry of core.classes) {
        fill(entry, ["features", "subclasses", "choices", "asi"]);
        entry.features.forEach(feature => fill(feature, ["options"]));

        for (const subclass of entry.subclasses) {
            fill(subclass, ["features", "spells"]);
            subclass.features.forEach(feature => fill(feature, ["options"]));
        }
    }

    for (const species of core.species) {
        fill(species, ["traits", "lineages"]);
        species.lineages.forEach(lineage => fill(lineage, ["traits"]));

        for (const trait of [...species.traits, ...species.lineages.flatMap(lineage => lineage.traits)]) {
            fill(trait, ["options", "choices", "spells"]);
        }
    }

    core.backgrounds.forEach(background => fill(background, ["choices"]));
}

export function setRules(year, { core, spells, items }) {
    prepare(core);
    spells.forEach(spell => fill(spell, ["classes"]));
    items.equipment.forEach(item => {
        fill(item, ["groups"]);

        if (item.weapon) {
            fill(item.weapon, ["properties"]);
        }
    });

    rules[year] = { ...core, spells, equipment: items.equipment, magic: items.magic };
    lookups[year] = {};

    for (const [kind, list] of Object.entries(rules[year])) {
        if (Array.isArray(list) && typeof list[0] === "object") {
            for (const rule of list) {
                rule.ref = `${year}:${rule.key}`;
                rule.year = year;
            }

            lookups[year][kind] = new Map(list.map(rule => [rule.key, rule]));
        }
    }
}

export const hasRules = year => Boolean(rules[year]);

/* The rule a reference points at, or null. */
export function get(kind, ref) {
    if (!ref) {
        return null;
    }

    const [year, key] = String(ref).split(":");

    return lookups[year]?.[kind]?.get(key) ?? null;
}

/* The same rule by key only: this year's version, or else whichever there is. */
export function findRule(kind, year, key) {
    return [year, ...YEARS, CUSTOM].map(other => get(kind, `${other}:${key}`)).find(Boolean) ?? null;
}

/*
 * The players' own content (see custom.js): { species, backgrounds, feats, subclasses }.
 * Subclasses join their class in both editions.
 */
export function setCustomRules({ subclasses, ...kinds }) {
    rules[CUSTOM] = kinds;
    lookups[CUSTOM] = {};

    for (const [kind, entries] of Object.entries(kinds)) {
        for (const rule of entries) {
            rule.ref = `${CUSTOM}:${rule.key}`;
            rule.year = CUSTOM;
        }

        lookups[CUSTOM][kind] = new Map(entries.map(rule => [rule.key, rule]));
    }

    for (const entry of list("classes", YEARS)) {
        entry.subclasses = [...entry.subclasses.filter(subclass => !subclass.custom), ...subclasses.filter(subclass => subclass.classKey === entry.key)];
    }
}

/* Everything of a kind, in the order of the years given. */
export function list(kind, years) {
    return [].concat(years).flatMap(year => rules[year]?.[kind] ?? []);
}

/* The years a character's options come from: their own first. */
export function yearsOf(character) {
    return [character.edition, ...(character.otherRules ? YEARS.filter(year => year !== character.edition) : []), CUSTOM];
}
