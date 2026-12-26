import { ABILITIES } from "./rules.js";

/*
 * A character is only what the player chose and what changes in play. Everything
 * that follows from the rules (AC, modifiers, spell slots...) is worked out from
 * it by sheetOf in sheet.js.
 *
 *   edition        "2024" | "2014"; otherRules: options from the other one too
 *   classes        [{ key, level, subclass }]; the first is the starting class
 *   species, background, feats in picks: "<year>:<key>"
 *   scores         base ability scores, before anything is added
 *   picks          { [choice id]: [value, ...] }; see choices.js
 *   hpMax          the player's own max HP (rolled), or null for the average
 *   slotsUsed      { [spell level]: n }, pactUsed: n, resourcesUsed: { [key]: n }, hitDiceUsed: { [class]: n }
 *   spells         { [class]: { cantrips, prepared, book } } with spell references
 *   items          [{ id, ref, kind: "equipment" | "magic", count, equipped, attuned, bonus }]
 *   conditions     [condition key], exhaustion: 0–6, concentration: spell reference or null
 */
export function newCharacter(edition = "2024") {
    return {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name: "",
        edition,
        otherRules: false,

        classes: [{ key: "fighter", level: 1, subclass: null }],
        species: null,
        lineage: null,
        background: null,
        scores: Object.fromEntries(ABILITIES.map(ability => [ability, 10])),
        picks: {},

        hpMax: null,
        hp: null, // null: full
        tempHp: 0,
        deathSaves: { successes: 0, failures: 0 },
        hitDiceUsed: {},

        slotsUsed: {},
        pactUsed: 0,
        resourcesUsed: {},
        spells: {},
        concentration: null,

        items: [],
        coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },

        conditions: [],
        exhaustion: 0,
        inspiration: false,

        notes: ""
    };
}

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

/* A character from storage or a file, with anything missing or broken replaced. null if it isn't one. */
export function readCharacter(data) {
    if (!isObject(data) || !["2014", "2024"].includes(data.edition) || !Array.isArray(data.classes)) {
        return null;
    }

    const fresh = newCharacter(data.edition);
    const character = { ...fresh };

    for (const [key, value] of Object.entries(fresh)) {
        const given = data[key];

        if (given === undefined) {
            continue;
        }

        if (isObject(value)) {
            character[key] = isObject(given) ? { ...value, ...given } : value;
        } else if (Array.isArray(value)) {
            character[key] = Array.isArray(given) ? given : value;
        } else {
            character[key] = given;
        }
    }

    character.id = String(data.id ?? fresh.id);
    character.name = String(data.name ?? "").slice(0, 60);

    character.classes = character.classes.filter(entry => isObject(entry) && typeof entry.key === "string").map(entry => ({
        key: entry.key,
        level: Math.min(20, Math.max(1, Math.round(Number(entry.level)) || 1)),
        subclass: entry.subclass ?? null
    }));

    if (character.classes.length === 0) {
        character.classes = fresh.classes;
    }

    for (const ability of ABILITIES) {
        character.scores[ability] = Math.min(30, Math.max(1, Math.round(Number(character.scores[ability])) || 10));
    }

    character.items = character.items.filter(item => isObject(item) && typeof item.ref === "string");
    character.picks = Object.fromEntries(Object.entries(character.picks).filter(([, values]) => Array.isArray(values)));
    character.exhaustion = Math.min(6, Math.max(0, Math.round(Number(character.exhaustion)) || 0));

    return character;
}
