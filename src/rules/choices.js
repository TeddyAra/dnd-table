import { ABILITIES, ABILITY_NAMES, CUSTOM, findRule, get, list, yearsOf } from "./rules.js";

/*
 * What a character still has to choose (and has chosen): skills, fighting styles,
 * feats, invocations and so on. Each choice:
 *
 *   { id, source ("Fighter 1"), name, pick, options: [{ value, name, desc?, legacy? }],
 *     repeat (how often one option may be picked, default 1), kind }
 *
 *   kind   "skill" | "tool" | "language" | "expertise" | "mastery" | "spell"  what the picks are
 *          "boost"    ability scores, one point per pick
 *          "feat"     a feat ("<year>:<key>"), or ASI: two points to spend in the choice after it
 *          "option"   one of a feature's own options
 *
 * The picks are in character.picks[id]. Picks that aren't options any more are
 * ignored (see picksOf), so changing class and back doesn't lose them.
 */

export const ASI = "asi";

const FAVORED_ENEMIES = ["Aberrations", "Beasts", "Celestials", "Constructs", "Dragons", "Elementals", "Fey", "Fiends", "Giants", "Monstrosities", "Oozes", "Plants", "Undead", "Two humanoid races"];
const TERRAINS = ["Arctic", "Coast", "Desert", "Forest", "Grassland", "Mountain", "Swamp"];
const SCHOLAR_SKILLS = ["arcana", "history", "investigation", "medicine", "nature", "religion"];

// Skills when multiclassing into a class: [how many, only from the class's list]
const MULTICLASS_SKILLS = { bard: [1, false], ranger: [1, true], rogue: [1, true] };

const EXPERTISE_LEVELS = {
    2014: { bard: [3, 10], rogue: [1, 6] },
    2024: { bard: [2, 9], rogue: [1, 6], ranger: [9] }
};

export const totalLevel = character => character.classes.reduce((sum, entry) => sum + entry.level, 0);

/* The level a class gets its subclass at. */
export function subclassLevel(rule) {
    return rule.year === "2024" ? 3 : Math.min(3, ...rule.subclasses.filter(subclass => !subclass.custom).flatMap(subclass => subclass.features.map(feature => feature.level)));
}

/* The picks that (still) count, at most as many as allowed. */
export function picksOf(character, choice) {
    const used = new Map();

    return (character.picks[choice.id] ?? []).filter(value => {
        const count = (used.get(value) ?? 0) + 1;

        used.set(value, count);

        return count <= (choice.repeat ?? 1) && choice.options.some(option => option.value === value);
    }).slice(0, choice.pick);
}

const named = names => names.map(name => ({ value: name, name }));

function skillOptions(character, keys = null) {
    return list("skills", character.edition)
        .filter(skill => !keys || keys.includes(skill.key))
        .map(skill => ({ value: skill.key, name: skill.name, desc: skill.desc }));
}

function languageOptions(character) {
    return named(list("languages", character.edition).filter(language => language !== "Common" && !/thieves/i.test(language)));
}

const featureOptions = (feature, level) => feature.options
    .filter(option => (option.level ?? 0) <= level)
    .map(option => ({ value: option.key, name: option.name, desc: option.desc }));

function featOptions(character, types, level, { asi = false } = {}) {
    const feats = list("feats", yearsOf(character))
        .filter(feat => (feat.year === "2014" ? types.includes("general") : types.includes(feat.type)) && (feat.level ?? 0) <= level)
        .filter(feat => feat.key !== "ability-score-improvement")
        .map(feat => ({
            value: feat.ref,
            name: feat.name,
            desc: [feat.prerequisite && `*Needs: ${feat.prerequisite}*`, feat.desc].filter(Boolean).join("\n\n"),
            legacy: feat.year !== character.edition
        }));

    return asi
        ? [{ value: ASI, name: "Ability Score Improvement", desc: "Increase one ability score by 2, or two ability scores by 1. You can't increase a score above 20 with this." }, ...feats]
        : feats;
}

const boostOptions = abilities => abilities.map(ability => ({ value: ability, name: ABILITY_NAMES[ability] }));

/* What a feat itself lets you choose. source: where the feat comes from; note: "Cleric" for an acolyte's Magic Initiate */
function featChoices(character, ref, id, source, note = "") {
    const feat = get("feats", ref);

    if (!feat) {
        return [];
    }

    const from = `${feat.name} (${source})`;

    if (feat.key === "skilled") {
        return [{ id: `${id}:skilled`, source: from, name: "Skills", pick: 3, kind: "skill", options: skillOptions(character) }];
    }

    if (feat.key === "magic-initiate") {
        const lists = note ? [note.toLowerCase()] : ["cleric", "druid", "wizard"];
        const listChoice = { id: `${id}:list`, source: from, name: "Spell list", pick: 1, kind: "option", options: lists.map(key => ({ value: key, name: key[0].toUpperCase() + key.slice(1) })) };
        const chosen = lists.length === 1 ? lists[0] : picksOf(character, listChoice)[0];
        const spells = level => list("spells", yearsOf(character))
            .filter(spell => spell.level === level && spell.classes.includes(chosen))
            .map(spell => ({ value: spell.ref, name: spell.name, desc: spell.desc, legacy: spell.year !== character.edition }));

        return [
            ...(lists.length > 1 ? [listChoice] : []),
            { id: `${id}:ability`, source: from, name: "Spellcasting ability", pick: 1, kind: "option", options: boostOptions(["int", "wis", "cha"]) },
            ...(chosen ? [
                { id: `${id}:cantrips`, source: from, name: "Cantrips", pick: 2, kind: "spell", options: spells(0) },
                { id: `${id}:spell`, source: from, name: "Level 1 spell", pick: 1, kind: "spell", options: spells(1) }
            ] : [])
        ];
    }

    if (feat.boost) {
        return feat.boost.length ? [{ id: `${id}:boost`, source: from, name: "Ability score", pick: 1, kind: "boost", max: feat.type === "epic-boon" ? 30 : 20, options: boostOptions(feat.boost) }] : [];
    }

    const boost = /Ability Score Increase\.\*\*/.test(feat.desc);

    if (boost) {
        const abilities = feat.key === "grappler" ? ["str", "dex"] : boostAbilities(feat);

        return [{ id: `${id}:boost`, source: from, name: "Ability score", pick: 1, kind: "boost", max: feat.type === "epic-boon" ? 30 : 20, options: boostOptions(abilities) }];
    }

    return [];
}

/* "Increase your Intelligence, Wisdom, or Charisma score by 1": those; "one ability score of your choice": any */
function boostAbilities(feat) {
    const sentence = feat.desc.match(/Ability Score Increase\.\*\* ([^.]*)\./)?.[1] ?? "";
    const named = ABILITIES.filter(ability => sentence.includes(ABILITY_NAMES[ability]));

    return named.length ? named : ABILITIES;
}

/* A feat choice, followed by what the chosen feat needs. */
function withFeat(character, choice) {
    const [value] = picksOf(character, choice);

    if (value === ASI) {
        return [choice, { id: `${choice.id}:asi`, source: choice.source, name: "Ability scores", pick: 2, repeat: 2, kind: "boost", max: 20, options: boostOptions(ABILITIES) }];
    }

    return [choice, ...(value ? featChoices(character, value, choice.id, choice.source) : [])];
}

/*
 * =========================================================
 * WHERE CHOICES COME FROM
 * =========================================================
 */

/* 2024: the background gives ability scores. 2014: the race does, unless it has none (2024 and some custom species). */
function abilityChoices(character) {
    const species = get("species", character.species);
    const background = get("backgrounds", character.background);

    if (character.edition === "2024" ? background : species && (species.year === "2024" || (species.year === CUSTOM && !species.bonuses))) {
        const abilities = character.edition === "2024" && background.abilities ? background.abilities : ABILITIES;

        return [{
            id: "origin:boost",
            source: character.edition === "2024" ? background.name : species.name,
            name: "Ability scores (+2 and +1, or +1 three times)",
            pick: 3, repeat: 2, kind: "boost", max: 20,
            options: boostOptions(abilities)
        }];
    }

    if (character.edition === "2014" && species?.bonusChoice) {
        return [{ id: `species:${species.key}:boost`, source: species.name, name: "Ability scores", pick: species.bonusChoice.pick, kind: "boost", max: 20, options: boostOptions(species.bonusChoice.from) }];
    }

    return [];
}

/* The traits a character has at their level, from the species and its lineage. */
export function traitsOf(character) {
    const species = get("species", character.species);

    if (!species) {
        return [];
    }

    const lineage = species.lineages.find(entry => entry.key === character.lineage);

    return [...species.traits, ...(lineage?.traits ?? [])].filter(trait => (trait.level ?? 1) <= totalLevel(character));
}

function speciesChoices(character) {
    const species = get("species", character.species);

    return traitsOf(character).flatMap(trait => {
        const id = `species:${species.key}:${trait.key}`;
        const choices = trait.choices.map((choice, index) => choice.skills
            ? { id: `${id}:${index}`, source: species.name, name: trait.name, pick: choice.pick, kind: "skill", options: skillOptions(character, choice.skills) }
            : { id: `${id}:${index}`, source: species.name, name: trait.name, pick: choice.pick, kind: "tool", options: named(choice.tools) });

        if (trait.cantrip) {
            choices.push({
                id: `${id}:cantrip`, source: species.name, name: "Cantrip", pick: 1, kind: "spell",
                options: list("spells", species.year).filter(spell => spell.level === 0 && spell.classes.includes("wizard"))
                    .map(spell => ({ value: spell.ref, name: spell.name, desc: spell.desc }))
            });
        }

        if (trait.options.length) {
            choices.push({ id: `${id}:option`, source: species.name, name: trait.name, pick: 1, kind: "option", options: featureOptions(trait, 20) });
        }

        // The 2024 human's origin feat
        if (trait.key === "versatile") {
            choices.push(...withFeat(character, { id: `${id}:feat`, source: species.name, name: "Origin feat", pick: 1, kind: "feat", options: featOptions(character, ["origin"], 1) }));
        }

        return choices;
    });
}

function backgroundChoices(character) {
    const background = get("backgrounds", character.background);

    if (!background) {
        return [];
    }

    const choices = background.choices.map((choice, index) => choice.skills
        ? { id: `background:${background.key}:${index}`, source: background.name, name: "Skills", pick: choice.pick, kind: "skill", options: skillOptions(character, choice.skills) }
        : { id: `background:${background.key}:${index}`, source: background.name, name: "Tools", pick: choice.pick, kind: "tool", options: named(choice.tools) });

    if (background.feat) {
        choices.push(...featChoices(character, findRule("feats", background.year, background.feat)?.ref, `background:${background.key}:feat`, background.name, background.featNote));
    } else if (character.edition === "2024") {
        // A legacy background: 2024 characters get an origin feat with it
        choices.push(...withFeat(character, { id: `background:${background.key}:origin`, source: background.name, name: "Origin feat", pick: 1, kind: "feat", options: featOptions(character, ["origin"], 1) }));
    }

    return choices;
}

function languageChoice(character) {
    const species = get("species", character.species);
    const background = get("backgrounds", character.background);
    const pick = character.edition === "2024"
        ? 2
        : (species?.languageChoice ?? 0) + (background?.languageChoice ?? 0) + traitsOf(character).filter(trait => trait.key === "extra-language").length;

    const known = new Set(species?.languages ?? []);

    return pick ? [{ id: "languages", source: "Origin", name: "Languages", pick, kind: "language", options: languageOptions(character).filter(option => !known.has(option.value)) }] : [];
}

/* How many options of a feature you know at a class level, for the ones that grow. */
function optionCount(feature, levels, level) {
    const now = levels[level - 1];

    if (/metamagic/i.test(feature.key)) {
        return now.metamagic_known ?? (level >= 17 ? 6 : level >= 10 ? 4 : 2);
    }

    return /eldritch-invocations/.test(feature.key) ? now.invocations_known ?? now.eldritch_invocations : 1;
}

/* The class features a character has: [{ feature, subclass (or null) }] */
export function featuresOf(entry, rule) {
    const subclass = rule.subclasses.find(other => other.key === entry.subclass && entry.level >= subclassLevel(rule));

    return [
        ...rule.features.map(feature => ({ feature, subclass: null })),
        ...(subclass?.features ?? []).map(feature => ({ feature, subclass }))
    ].filter(({ feature }) => feature.level <= entry.level).sort((a, b) => a.feature.level - b.feature.level);
}

function classChoices(character, entry, index) {
    const rule = get("classes", `${character.edition}:${entry.key}`);

    if (!rule) {
        return [];
    }

    const { level, key } = entry;
    const source = at => `${rule.name} ${at}`;
    const id = `class:${key}`;
    const choices = [];

    if (index === 0) {
        rule.choices.forEach((choice, number) => choices.push(choice.skills
            ? { id: `${id}:start:${number}`, source: source(1), name: "Skills", pick: choice.pick, kind: "skill", options: skillOptions(character, choice.skills) }
            : { id: `${id}:start:${number}`, source: source(1), name: "Tools", pick: choice.pick, kind: "tool", options: named(choice.tools) }));
    } else if (MULTICLASS_SKILLS[key]) {
        const [pick, own] = MULTICLASS_SKILLS[key];

        choices.push({ id: `${id}:start:0`, source: source(1), name: "Skill", pick, kind: "skill", options: skillOptions(character, own ? rule.choices[0].skills : null) });
    }

    for (const { feature } of featuresOf(entry, rule)) {
        const at = source(feature.level);
        const option = (extra = {}) => ({ id: `${id}:${feature.key}`, source: at, name: feature.name, pick: 1, kind: "option", ...extra });

        if (feature.options.length) {
            choices.push(option({
                pick: optionCount(feature, rule.levels, level),
                repeat: 1,
                options: featureOptions(feature, level)
            }));
        } else if (/^(fighting style|additional fighting style)$/i.test(feature.name)) {
            const styles = character.edition === "2024"
                ? featOptions({ ...character, otherRules: false }, ["fighting-style"], 20)
                : featureOptions(rule.features.find(other => other.key === `${key}-fighting-style`), level);

            choices.push(option({ kind: character.edition === "2024" ? "feat" : "option", options: styles }));
        } else if (feature.key === "wizard-scholar") {
            choices.push(option({ kind: "expertise", options: skillOptions(character, SCHOLAR_SKILLS) }));
        } else if (feature.key === "ranger-deft-explorer") {
            choices.push(option({ kind: "expertise", options: skillOptions(character) }));
            choices.push({ id: `${id}:${feature.key}:languages`, source: at, name: "Languages", pick: 2, kind: "language", options: languageOptions(character) });
        } else if (feature.key === "barbarian-primal-knowledge") {
            choices.push(option({ kind: "skill", options: skillOptions(character, rule.choices[0].skills) }));
        } else if (/^bonus proficiencies$/i.test(feature.name)) {
            choices.push(option({ kind: "skill", pick: 3, options: skillOptions(character) }));
        } else if (feature.key === "favored-enemy-1-type") {
            choices.push(option({ name: "Favored Enemy", pick: rule.levels[level - 1].favored_enemies, options: named(FAVORED_ENEMIES) }));
        } else if (feature.key === "natural-explorer-1-terrain-type") {
            choices.push(option({ name: "Natural Explorer", pick: rule.levels[level - 1].favored_terrain, options: named(TERRAINS) }));
        } else if (/weapon-mastery$/.test(feature.key)) {
            choices.push(option({
                kind: "mastery",
                pick: rule.levels[level - 1].weapon_mastery ?? 2,
                options: list("equipment", "2024").filter(item => item.weapon?.mastery && (key !== "barbarian" || !item.weapon.ranged))
                    .map(item => ({ value: item.key, name: `${item.name} (${get("masteries", `2024:${item.weapon.mastery}`)?.name})`, desc: get("masteries", `2024:${item.weapon.mastery}`)?.desc }))
            }));
        }
    }

    for (const at of (EXPERTISE_LEVELS[character.edition][key] ?? []).filter(at => at <= level)) {
        choices.push({ id: `${id}:expertise:${at}`, source: source(at), name: "Expertise", pick: 2, kind: "expertise", options: skillOptions(character) });
    }

    if (key === "warlock") {
        for (const [at, spellLevel] of [[11, 6], [13, 7], [15, 8], [17, 9]].filter(([at]) => at <= level)) {
            choices.push({
                id: `${id}:arcanum:${spellLevel}`, source: source(at), name: `Mystic Arcanum (level ${spellLevel} spell)`, pick: 1, kind: "spell", ability: "cha",
                options: list("spells", yearsOf(character)).filter(spell => spell.level === spellLevel && spell.classes.includes("warlock"))
                    .map(spell => ({ value: spell.ref, name: spell.name, desc: spell.desc, legacy: spell.year !== character.edition }))
            });
        }
    }

    for (const at of rule.asi.filter(at => at <= level)) {
        choices.push(...withFeat(character, { id: `${id}:feat:${at}`, source: source(at), name: "Feat", pick: 1, kind: "feat", options: featOptions(character, ["general", "origin", "fighting-style"], totalLevel(character), { asi: true }) }));
    }

    if (rule.epicBoon <= level) {
        choices.push(...withFeat(character, { id: `${id}:boon`, source: source(rule.epicBoon), name: "Epic Boon", pick: 1, kind: "feat", options: featOptions(character, ["epic-boon"], 20, { asi: true }) }));
    }

    return choices;
}

/* Every choice the character has. Expertise only offers skills they're proficient in. */
export function choicesOf(character) {
    const choices = [
        ...abilityChoices(character),
        ...speciesChoices(character),
        ...backgroundChoices(character),
        ...languageChoice(character),
        ...character.classes.flatMap((entry, index) => classChoices(character, entry, index))
    ];

    const skills = skillsOf(character, choices);

    for (const choice of choices) {
        if (choice.kind === "expertise") {
            choice.options = choice.options.filter(option => skills.has(option.value));
        }
    }

    return choices;
}

/* The skills a character is proficient in. */
export function skillsOf(character, choices = choicesOf(character)) {
    const background = get("backgrounds", character.background);
    const skills = new Set(background?.proficiencies.skills ?? []);

    for (const trait of traitsOf(character)) {
        trait.proficiencies?.skills?.forEach(skill => skills.add(skill));
    }

    for (const choice of choices.filter(choice => choice.kind === "skill")) {
        picksOf(character, choice).forEach(skill => skills.add(skill));
    }

    return skills;
}

/* The feats a character has: chosen ones and their background's. */
export function featsOf(character, choices = choicesOf(character)) {
    const background = get("backgrounds", character.background);
    const refs = choices.filter(choice => choice.kind === "feat").flatMap(choice => picksOf(character, choice).map(value => [value, choice.source]));

    if (background?.feat) {
        refs.unshift([findRule("feats", background.year, background.feat)?.ref, background.name]);
    }

    return refs.map(([ref, source]) => ({ feat: get("feats", ref), source })).filter(entry => entry.feat);
}
