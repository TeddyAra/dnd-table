import { ABILITIES, findRule, list, setCustomRules } from "./rules.js";

/*
 * Content players make themselves: species, subclasses, backgrounds and feats.
 * An entry is what the form fills in (see sheet/customEditor.js) and what is
 * saved and shared; useCustom turns the entries into rules like the others, with
 * references like "custom:custom-abc123". They work with both editions.
 *
 *   species      { id, name, size, speed, fly, darkvision, bonuses: { dex: 2 } (2014 only; empty: free choice),
 *                  skills: [key], skillPicks, spells: [{ key, level }], traits: [part] }
 *   subclasses   { id, name, classKey, spells: [{ key, level }], features: [part] }
 *   backgrounds  { id, name, skills: [key], tools, languages (2014 only), abilities: [ability] (2024 only), feat, featureName, featureDesc }
 *   feats        { id, name, type, level, prerequisite, boost: [ability], desc, uses, reset }
 *
 *   part         { name, level, desc, uses: 0 | number | "pb", reset: "short" | "long" }
 */

export const KINDS = ["species", "subclasses", "backgrounds", "feats"];
export const SIZES = ["Tiny", "Small", "Medium", "Large"];
export const FEAT_TYPES = { origin: "Origin", general: "General", "fighting-style": "Fighting style", "epic-boon": "Epic boon" };

const newId = () => `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const text = (value, length = 60) => typeof value === "string" ? value.slice(0, length) : "";
const number = (value, min, max, fallback) => Number.isFinite(Number(value)) && value !== null && value !== "" ? Math.min(max, Math.max(min, Math.round(Number(value)))) : fallback;
const array = value => Array.isArray(value) ? value : [];
const keys = value => array(value).filter(key => typeof key === "string").map(key => key.slice(0, 60));
const abilities = value => ABILITIES.filter(ability => array(value).includes(ability));

const readUses = part => ({ uses: part.uses === "pb" ? "pb" : number(part.uses, 0, 20, 0), reset: part.reset === "short" ? "short" : "long" });

export const readPart = part => ({
    name: text(part?.name),
    level: number(part?.level, 1, 20, 1),
    desc: text(part?.desc, 6000),
    ...readUses(part ?? {})
});

const readSpells = value => array(value).filter(spell => typeof spell?.key === "string").map(spell => ({ key: spell.key.slice(0, 60), level: number(spell.level, 1, 20, 1) }));

const READ = {
    species: data => ({
        size: SIZES.includes(data.size) ? data.size : "Medium",
        speed: number(data.speed, 0, 200, 30),
        fly: number(data.fly, 0, 200, 0),
        darkvision: number(data.darkvision, 0, 300, 0),
        bonuses: Object.fromEntries(ABILITIES.map(ability => [ability, number(data.bonuses?.[ability], 0, 4, 0)]).filter(([, bonus]) => bonus)),
        skills: keys(data.skills),
        skillPicks: number(data.skillPicks, 0, 6, 0),
        spells: readSpells(data.spells),
        traits: array(data.traits).map(readPart)
    }),
    subclasses: data => ({
        classKey: text(data.classKey) || "fighter",
        spells: readSpells(data.spells),
        features: array(data.features).map(readPart)
    }),
    backgrounds: data => ({
        skills: keys(data.skills),
        tools: text(data.tools, 200),
        languages: number(data.languages, 0, 4, 0),
        abilities: abilities(data.abilities),
        feat: text(data.feat),
        featureName: text(data.featureName),
        featureDesc: text(data.featureDesc, 6000)
    }),
    feats: data => ({
        type: data.type in FEAT_TYPES ? data.type : "general",
        level: number(data.level, 1, 20, 1),
        prerequisite: text(data.prerequisite, 200),
        boost: abilities(data.boost),
        desc: text(data.desc, 6000),
        ...readUses(data)
    })
};

/* An entry from storage, a file or nothing at all (a new one), with everything missing or broken replaced. */
export function readEntry(kind, data = {}) {
    return {
        id: /^custom-[\w-]{1,40}$/.test(data?.id) ? data.id : newId(),
        name: text(data?.name),
        ...READ[kind](data ?? {})
    };
}

export const readCustom = data => Object.fromEntries(KINDS.map(kind => [kind, array(data?.[kind]).filter(entry => entry && typeof entry === "object").map(entry => readEntry(kind, entry))]));

/*
 * =========================================================
 * ENTRIES AS RULES
 * =========================================================
 */

const partRule = (part, index) => ({
    key: `part-${index}`,
    name: part.name || "Unnamed",
    level: part.level,
    desc: part.desc,
    options: [],
    choices: [],
    spells: [],
    ...(part.uses ? { uses: { count: part.uses, reset: part.reset } } : {})
});

function speciesRule(entry) {
    const traits = [];

    if (entry.darkvision) {
        traits.push({ ...partRule({ name: "Darkvision", level: 1, desc: `You can see in the dark within ${entry.darkvision} feet.` }), key: `darkvision-${entry.darkvision}` });
    }

    if (entry.fly) {
        traits.push({ ...partRule({ name: "Flight", level: 1, desc: `You have a flying speed of ${entry.fly} feet.` }), key: "flight" });
    }

    if (entry.skills.length || entry.skillPicks) {
        traits.push({
            ...partRule({ name: "Skills", level: 1, desc: "You're proficient in extra skills." }),
            key: "skills",
            proficiencies: { skills: entry.skills },
            choices: entry.skillPicks ? [{ pick: entry.skillPicks, skills: list("skills", "2024").map(skill => skill.key).filter(key => !entry.skills.includes(key)) }] : []
        });
    }

    for (const { key, level } of entry.spells) {
        const spell = findRule("spells", "2024", key);

        if (spell) {
            traits.push({
                ...partRule({ name: spell.name, level, desc: spell.level === 0 ? `You know the ${spell.name} cantrip.` : `You can cast ${spell.name} once without a spell slot, and again after a long rest.` }),
                key: `spell-${key}`,
                spells: [key],
                ...(spell.level > 0 ? { uses: { count: 1, reset: "long" }, freeCast: true } : {})
            });
        }
    }

    return {
        size: entry.size,
        speed: entry.speed,
        fly: entry.fly,
        languages: ["Common"],
        languageChoice: 1,
        lineages: [],
        traits: [...traits, ...entry.traits.map(partRule)],
        ...(Object.keys(entry.bonuses).length ? { bonuses: entry.bonuses } : {})
    };
}

function subclassRule(entry) {
    const levels = [...new Set(entry.spells.map(spell => spell.level))].sort((a, b) => a - b);

    return {
        classKey: entry.classKey,
        custom: true,
        features: entry.features.map((part, index) => ({ ...partRule(part), key: `${entry.id}-${index}` })),
        spells: levels.map(level => ({ level, spells: entry.spells.filter(spell => spell.level === level).map(spell => spell.key) }))
    };
}

const backgroundRule = entry => ({
    proficiencies: { skills: entry.skills, tools: entry.tools.split(",").map(tool => tool.trim()).filter(Boolean) },
    languageChoice: entry.languages,
    choices: [],
    ...(entry.abilities.length ? { abilities: entry.abilities } : {}),
    ...(entry.feat ? { feat: entry.feat } : {}),
    ...(entry.featureName || entry.featureDesc ? { feature: { name: entry.featureName || "Feature", desc: entry.featureDesc } } : {})
});

const featRule = entry => ({
    type: entry.type,
    level: entry.level,
    prerequisite: entry.prerequisite,
    desc: entry.desc,
    boost: entry.boost,
    ...(entry.uses ? { uses: { count: entry.uses, reset: entry.reset } } : {})
});

const RULE = { species: speciesRule, subclasses: subclassRule, backgrounds: backgroundRule, feats: featRule };

/* Makes these entries the custom content. The rules have to be loaded. */
export function useCustom(custom) {
    setCustomRules(Object.fromEntries(KINDS.map(kind => [kind, custom[kind].map(entry => ({ ...RULE[kind](entry), key: entry.id, name: entry.name || "Unnamed" }))])));
}

/* The entries a character uses, to go along when it's exported. */
export function customOf(character, custom) {
    const used = JSON.stringify(character);
    const backgrounds = custom.backgrounds.filter(entry => used.includes(entry.id));
    const feats = custom.feats.filter(entry => used.includes(entry.id) || backgrounds.some(background => background.feat === entry.id));

    return {
        species: custom.species.filter(entry => used.includes(entry.id)),
        subclasses: custom.subclasses.filter(entry => used.includes(entry.id)),
        backgrounds,
        feats
    };
}

/* Adds entries to the ones there are. replace: an entry that's there already is updated, instead of left alone */
export function mergeCustom(custom, added, replace) {
    return Object.fromEntries(KINDS.map(kind => {
        const entries = new Map(custom[kind].map(entry => [entry.id, entry]));

        for (const entry of added[kind]) {
            if (replace || !entries.has(entry.id)) {
                entries.set(entry.id, entry);
            }
        }

        return [kind, [...entries.values()]];
    }));
}

export const countCustom = custom => KINDS.reduce((sum, kind) => sum + custom[kind].length, 0);

