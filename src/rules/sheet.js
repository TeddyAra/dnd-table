import { ABILITIES, CUSTOM, findRule, get, list } from "./rules.js";
import { choicesOf, picksOf, skillsOf, featsOf, traitsOf, featuresOf, totalLevel, subclassLevel, ASI } from "./choices.js";
import { resourcesOf } from "./resources.js";

/*
 * Works out a character's whole sheet from their choices: sheetOf(character).
 * Nothing in it is saved. Advantage and disadvantage come with a reason, so the
 * player can see why.
 */

export const modifier = score => Math.floor((score - 10) / 2);

export const proficiencyBonus = level => 2 + Math.floor((level - 1) / 4);

// Spell slots of a multiclassed caster, by combined caster level
const MULTICLASS_SLOTS = [
    [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
    [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
    [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]
];

/* Magic items that change numbers while worn (and attuned, if they need it). set: raises a score to at least this */
const ITEM_EFFECTS = {
    "cloak-of-protection": { ac: 1, saves: 1 },
    "ring-of-protection": { ac: 1, saves: 1 },
    "bracers-of-defense": { unarmoredAc: 2 },
    "stone-of-good-luck-luckstone": { saves: 1, checks: 1 },
    "stone-of-good-luck": { saves: 1, checks: 1 },
    "gauntlets-of-ogre-power": { set: { str: 19 } },
    "headband-of-intellect": { set: { int: 19 } },
    "amulet-of-health": { set: { con: 19 } },
    "belt-of-hill-giant-strength": { set: { str: 21 } },
    "belt-of-stone-giant-strength": { set: { str: 23 } },
    "belt-of-frost-giant-strength": { set: { str: 23 } },
    "belt-of-fire-giant-strength": { set: { str: 25 } },
    "belt-of-cloud-giant-strength": { set: { str: 27 } },
    "belt-of-storm-giant-strength": { set: { str: 29 } }
};

const itemRule = item => get(item.kind === "magic" ? "magic" : "equipment", item.ref);

export const isActive = item => Boolean(item.equipped) && (!itemRule(item)?.attunement || Boolean(item.attuned));

export function itemName(item) {
    return `${itemRule(item)?.name ?? item.name ?? "Item"}${item.bonus ? ` +${item.bonus}` : ""}`;
}

const sum = values => values.reduce((total, value) => total + value, 0);

/*
 * =========================================================
 * ABILITY SCORES
 * =========================================================
 */

function abilityScores(character, choices, classes, effects) {
    const scores = { ...character.scores };
    const species = get("species", character.species);

    // 2024 characters get theirs from the background instead (see abilityChoices)
    if (character.edition === "2014" && species) {
        const lineage = species.lineages.find(entry => entry.key === character.lineage);

        for (const bonuses of [species.bonuses, lineage?.bonuses]) {
            for (const [ability, bonus] of Object.entries(bonuses ?? {})) {
                scores[ability] += bonus;
            }
        }
    }

    for (const choice of choices.filter(choice => choice.kind === "boost")) {
        for (const ability of picksOf(character, choice)) {
            if (scores[ability] < choice.max) {
                scores[ability] += 1;
            }
        }
    }

    // The level 20 features that raise scores
    for (const { entry, rule } of classes) {
        if (entry.level >= 20 && rule.key === "barbarian") {
            scores.str = Math.min(scores.str + 4, character.edition === "2024" ? 25 : 24);
            scores.con = Math.min(scores.con + 4, character.edition === "2024" ? 25 : 24);
        }

        if (entry.level >= 20 && rule.key === "monk" && character.edition === "2024") {
            scores.dex = Math.min(scores.dex + 4, 25);
            scores.wis = Math.min(scores.wis + 4, 25);
        }
    }

    for (const { set } of effects) {
        for (const [ability, score] of Object.entries(set ?? {})) {
            scores[ability] = Math.max(scores[ability], score);
        }
    }

    return scores;
}

/*
 * =========================================================
 * CONDITIONS: advantage and disadvantage
 * =========================================================
 */

/*
 * What a character's state does to a roll. kind: "check" | "save" | "attack" | "initiative" | "plain".
 * Returns { advantage: [reason], disadvantage: [reason], penalty }
 */
export function rollEffects(character, sheet, kind, { ability = null, skill = null } = {}) {
    const has = condition => character.conditions.includes(condition);
    const result = { advantage: [], disadvantage: [], penalty: 0 };
    if (kind === "plain") {
        return result; // just a die
    }

    const isCheck = kind === "check" || kind === "initiative";

    if (character.exhaustion > 0) {
        if (character.edition === "2024") {
            result.penalty = -2 * character.exhaustion;
        } else if (isCheck || character.exhaustion >= 3) {
            result.disadvantage.push("Exhaustion");
        }
    }

    const against = (condition, applies) => {
        if (has(condition) && applies) {
            result.disadvantage.push(condition[0].toUpperCase() + condition.slice(1));
        }
    };

    against("poisoned", kind === "attack" || isCheck);
    against("frightened", kind === "attack" || isCheck);
    against("blinded", kind === "attack");
    against("prone", kind === "attack");
    against("restrained", kind === "attack" || (kind === "save" && ability === "dex"));

    if (has("invisible") && (kind === "attack" || (kind === "initiative" && character.edition === "2024"))) {
        result.advantage.push("Invisible");
    }

    if (character.edition === "2024" && kind === "initiative" && has("incapacitated")) {
        result.disadvantage.push("Incapacitated");
    }

    if (skill === "stealth" && sheet.armor?.stealth) {
        result.disadvantage.push(sheet.armor.name);
    }

    // Wearing armour you aren't trained with
    if (sheet.untrainedArmor && ["str", "dex"].includes(ability)) {
        result.disadvantage.push("Armor you aren't trained with");
    }

    const { features } = sheet;

    if (kind === "initiative" && (features.has("Feral Instinct") || (character.edition === "2024" && features.has("Remarkable Athlete")))) {
        result.advantage.push(features.has("Feral Instinct") ? "Feral Instinct" : "Remarkable Athlete");
    }

    if (character.edition === "2024" && skill === "athletics" && features.has("Remarkable Athlete")) {
        result.advantage.push("Remarkable Athlete");
    }

    if (kind === "save" && ability === "dex" && features.has("Danger Sense") && !has("incapacitated")) {
        result.advantage.push("Danger Sense");
    }

    return result;
}

/*
 * =========================================================
 * ARMOR CLASS
 * =========================================================
 */

function armorClass(character, { mods, classes, features, effects, hasStyle, trained }) {
    const worn = character.items.filter(item => item.kind === "equipment" && item.equipped).map(item => ({ item, rule: itemRule(item) })).filter(({ rule }) => rule?.armor);
    const armor = worn.find(({ rule }) => rule.armor.kind !== "shield");
    const shield = worn.find(({ rule }) => rule.armor.kind === "shield");
    const options = [];

    if (armor) {
        const { base, dex, maxDex } = armor.rule.armor;

        options.push([armor.rule.name, base + (dex ? Math.min(mods.dex, maxDex ?? Infinity) : 0) + (armor.item.bonus ?? 0)]);
    } else {
        options.push(["Unarmored", 10 + mods.dex]);

        if (classes.some(({ rule }) => rule.key === "barbarian")) {
            options.push(["Unarmored Defense", 10 + mods.dex + mods.con]);
        }

        if (!shield && classes.some(({ rule }) => rule.key === "monk")) {
            options.push(["Unarmored Defense", 10 + mods.dex + mods.wis]);
        }

        if (features.has("Draconic Resilience")) {
            options.push(["Draconic Resilience", character.edition === "2024" ? 10 + mods.dex + mods.cha : 13 + mods.dex]);
        }
    }

    const parts = [options.reduce((best, option) => option[1] > best[1] ? option : best)];

    if (shield) {
        parts.push([shield.rule.name, (trained.has("shield") || character.edition === "2014" ? shield.rule.armor.base : 0) + (shield.item.bonus ?? 0)]);
    }

    if (armor && hasStyle("defense")) {
        parts.push(["Defense", 1]);
    }

    const worth = sum(effects.map(effect => (effect.ac ?? 0) + (!armor && !shield ? effect.unarmoredAc ?? 0 : 0)));

    if (worth) {
        parts.push(["Magic items", worth]);
    }

    return {
        ac: sum(parts.map(([, value]) => value)),
        acParts: parts,
        armor: armor ? { name: armor.rule.name, kind: armor.rule.armor.kind, stealth: armor.rule.armor.stealth, strength: armor.rule.armor.strength } : null,
        shield: Boolean(shield),
        untrainedArmor: worn.some(({ rule }) => !trained.has(rule.armor.kind))
    };
}

/*
 * =========================================================
 * SPELLS
 * =========================================================
 */

function spellSlots(classes) {
    const casters = classes.filter(({ rule }) => rule.casting && rule.casting.kind !== "pact");
    const pact = classes.find(({ rule }) => rule.casting?.kind === "pact");
    let slots = [];

    if (casters.length === 1) {
        slots = casters[0].now.slots ?? [];
    } else if (casters.length > 1) {
        const level = sum(casters.map(({ rule, entry }) => rule.casting.kind === "full"
            ? entry.level
            : rule.year === "2024" ? Math.ceil(entry.level / 2) : Math.floor(entry.level / 2)));

        slots = MULTICLASS_SLOTS[level - 1] ?? [];
    }

    const pactIndex = pact?.now.slots?.findLastIndex(count => count > 0) ?? -1;

    return {
        slots: Array.from({ length: 9 }, (_, index) => slots[index] ?? 0),
        pact: pactIndex >= 0 ? { level: pactIndex + 1, count: pact.now.slots[pactIndex] } : null
    };
}

/* Class spells that come with free uses, by spell key */
export const FREE_CASTS = { "divine-smite": "paladin:smite", "find-steed": "paladin:steed", "hunters-mark": "ranger:favored", "contact-other-plane": "warlock:patron" };

/* The highest spell level a class can learn or prepare by itself. */
const highestLevel = ({ now }) => (now.slots ?? []).findLastIndex(count => count > 0) + 1;

function casterOf(character, classData, { mods, pb, picked }) {
    const { entry, rule, now, subclass } = classData;
    const { ability, kind } = rule.casting;
    const mod = mods[ability];
    const chosen = character.spells[rule.key] ?? {};
    const always = new Set();

    for (const row of subclass?.spells ?? []) {
        if (row.level <= entry.level && (!row.option || picked.has(row.option))) {
            row.spells.map(key => findRule("spells", rule.year, key)).filter(Boolean).forEach(spell => always.add(spell.ref));
        }
    }

    if (rule.year === "2024") {
        const given = { paladin: [[2, "divine-smite"], [5, "find-steed"]], ranger: [[1, "hunters-mark"]], druid: [[1, "speak-with-animals"]], warlock: [[9, "contact-other-plane"]] };

        for (const [level, key] of given[rule.key] ?? []) {
            if (entry.level >= level && get("spells", `2024:${key}`)) {
                always.add(`2024:${key}`);
            }
        }
    }

    // The fiend warlock of 2014 only adds its spells to the list to choose from
    const extra = rule.year === "2014" && rule.key === "warlock" ? new Set(always) : new Set();

    if (extra.size) {
        always.clear();
    }

    const highest = highestLevel(classData);
    const orderCantrip = picked.has("thaumaturge") || picked.has("magician") ? 1 : 0;

    const spells = now.spells ?? (kind === "none" ? 0 : Math.max(1, mod + (kind === "half" ? Math.floor(entry.level / 2) : entry.level)));
    const cantrips = (now.cantrips ?? 0) + (["cleric", "druid"].includes(rule.key) ? orderCantrip : 0) + (subclass?.key === "land" ? 1 : 0);

    const valid = refs => (refs ?? []).filter(ref => get("spells", ref));

    return {
        key: rule.key,
        name: rule.name,
        ability,
        dc: 8 + pb + mod,
        attack: pb + mod,
        mod,
        level: entry.level,
        maxCantrips: cantrips,
        maxSpells: highest ? spells : 0,
        highest,
        // 2014 bards, rangers, sorcerers and warlocks know their spells; everyone else prepares them
        known: rule.year === "2014" && now.spells !== undefined,
        usesBook: rule.key === "wizard",
        bookSize: 6 + (entry.level - 1) * 2,
        cantrips: valid(chosen.cantrips),
        prepared: valid(chosen.prepared).filter(ref => !always.has(ref)),
        book: valid(chosen.book),
        always: [...always],
        extra: [...extra],
        // Bards pick from other lists too from level 10
        lists: rule.key === "bard" && entry.level >= 10
            ? rule.year === "2024" ? ["bard", "cleric", "druid", "wizard"] : null
            : [rule.key]
    };
}

/* Can a caster choose this spell? lists: null means every class. */
export function canLearn(caster, spell) {
    return (caster.lists === null || spell.classes.some(key => caster.lists.includes(key)) || caster.extra.includes(spell.ref)) &&
        (spell.level === 0 ? caster.maxCantrips > 0 : spell.level <= caster.highest);
}

/* The damage or healing dice of a spell cast with a slot of `slot` (cantrips: by character level), or null. */
export function spellDice(spell, slot, level, mod) {
    if (!spell.dice) {
        return null;
    }

    const at = spell.level === 0 ? level : slot;
    const steps = Object.keys(spell.dice.levels).map(Number).sort((a, b) => a - b);
    const step = steps.filter(value => value <= at).at(-1) ?? steps[0];

    return normalizeDice(String(spell.dice.levels[step]).replace(/\s*\+\s*MOD/i, mod ? `+${mod}` : "").replace("+-", "-"));
}

/* "2d6 + 1d4+3 + 2" → "2d6+1d4+5" */
export function normalizeDice(text) {
    const parts = text.replace(/\s+/g, "").replace(/-/g, "+-").split("+").filter(Boolean);
    const dice = parts.filter(part => /d/i.test(part));
    const flat = sum(parts.filter(part => !/d/i.test(part)).map(Number).filter(Number.isFinite));

    return [...dice, ...(flat || dice.length === 0 ? [flat] : [])].join("+").replace("+-", "-");
}

/*
 * =========================================================
 * ATTACKS
 * =========================================================
 */

function attacksOf(character, { mods, pb, classes, hasStyle, weaponTrained, masteries, features, shield, armor }) {
    const monk = classes.find(({ rule }) => rule.key === "monk");
    const martialArts = monk && !armor && !shield ? monk.now.martial_arts_die ? `1d${monk.now.martial_arts_die}` : monk.now.martial_arts : null;
    const dieSize = dice => Number(dice?.match(/d(\d+)/)?.[1] ?? 0) * Number(dice?.match(/^(\d+)d/)?.[1] ?? 1);

    const attacks = character.items.filter(item => item.kind === "equipment" && item.equipped).map(item => ({ item, rule: itemRule(item) })).filter(({ rule }) => rule?.weapon?.damage).map(({ item, rule }) => {
        const { weapon } = rule;
        const is = property => weapon.properties.includes(property);

        // 2014: shortswords and simple melee weapons without heavy or two-handed. 2024: simple melee and light martial melee ones.
        const monkWeapon = martialArts && !weapon.ranged && (character.edition === "2024"
            ? !weapon.martial || is("light")
            : rule.key === "shortsword" || (!weapon.martial && !is("heavy") && !is("two-handed")));

        const finesse = is("finesse") || monkWeapon;
        const ability = weapon.ranged ? "dex" : finesse && mods.dex > mods.str ? "dex" : "str";
        const proficient = weaponTrained(rule);
        const bonus = item.bonus ?? 0;
        const archery = weapon.ranged && hasStyle("archery") ? 2 : 0;
        const dueling = !weapon.ranged && !is("two-handed") && hasStyle("dueling") ? 2 : 0;
        const damageBonus = mods[ability] + bonus;
        const base = monkWeapon && dieSize(martialArts) > dieSize(weapon.damage) ? martialArts : weapon.damage;

        return {
            id: item.id,
            name: `${rule.name}${bonus ? ` +${bonus}` : ""}`,
            ability,
            toHit: mods[ability] + (proficient ? pb : 0) + bonus + archery,
            damage: normalizeDice(`${base}+${damageBonus + dueling}`),
            versatile: weapon.versatile && !shield ? normalizeDice(`${dieSize(martialArts) > dieSize(weapon.versatile) && monkWeapon ? martialArts : weapon.versatile}+${damageBonus}`) : null,
            type: weapon.type,
            range: weapon.range ?? (weapon.thrown ? `${is("reach") ? 10 : 5} ft. or ${weapon.thrown}` : `${is("reach") ? 10 : 5} ft.`),
            properties: weapon.properties,
            mastery: weapon.mastery && masteries.has(rule.key) ? weapon.mastery : null,
            proficient,
            ref: rule.ref
        };
    });

    const unarmedAbility = martialArts && mods.dex > mods.str ? "dex" : "str";

    attacks.push({
        id: "unarmed",
        name: "Unarmed Strike",
        ability: unarmedAbility,
        toHit: mods[unarmedAbility] + pb,
        damage: martialArts ? normalizeDice(`${martialArts}+${mods[unarmedAbility]}`) : String(Math.max(0, 1 + mods[unarmedAbility])),
        type: "Bludgeoning",
        range: "5 ft.",
        properties: [],
        proficient: true
    });

    const improved = features.has("Superior Critical") ? 18 : features.has("Improved Critical") ? 19 : 20;

    return attacks.map(attack => ({ ...attack, critical: improved }));
}

/* Extra damage dice from class features that you add yourself: [{ name, dice, note }] */
function extraDamage(classes, character) {
    const extra = [];
    const level = key => classes.find(({ rule }) => rule.key === key)?.entry.level ?? 0;
    const now = key => classes.find(({ rule }) => rule.key === key)?.now;

    if (level("rogue")) {
        extra.push({ name: "Sneak Attack", dice: now("rogue").sneak_attack, note: "Once per turn, with advantage or an ally next to the target" });
    }

    if (level("barbarian")) {
        extra.push({ name: "Rage damage", dice: String(now("barbarian").rage_damage_bonus), note: "While raging, on Strength attacks" });
    }

    if (level("paladin") >= 11) {
        extra.push({ name: character.edition === "2024" ? "Radiant Strikes" : "Improved Divine Smite", dice: "1d8", note: "Radiant, on every melee hit" });
    }

    return extra;
}

/*
 * =========================================================
 * EVERYTHING
 * =========================================================
 */

export function sheetOf(character) {
    const choices = choicesOf(character);
    const level = totalLevel(character);
    const pb = proficiencyBonus(level);
    const species = get("species", character.species);
    const lineage = species?.lineages.find(entry => entry.key === character.lineage) ?? null;
    const background = get("backgrounds", character.background);

    const classes = character.classes.map(entry => {
        const rule = get("classes", `${character.edition}:${entry.key}`);

        return rule && {
            entry,
            rule,
            now: rule.levels[entry.level - 1],
            subclass: entry.level >= subclassLevel(rule) ? rule.subclasses.find(other => other.key === entry.subclass) ?? null : null
        };
    }).filter(Boolean);

    const effects = character.items.filter(item => item.kind === "magic" && isActive(item)).map(item => ITEM_EFFECTS[itemRule(item)?.key]).filter(Boolean);
    const scores = abilityScores(character, choices, classes, effects);
    const mods = Object.fromEntries(ABILITIES.map(ability => [ability, modifier(scores[ability])]));

    const featureList = classes.flatMap(({ entry, rule }) => featuresOf(entry, rule).map(found => ({ ...found, rule })));
    const features = new Set(featureList.map(({ feature }) => feature.name.replace(/ \(.*\)$/, "")));
    const traits = traitsOf(character);
    const feats = featsOf(character, choices);

    // Every picked value, to see whether an option was chosen
    const picked = new Set(choices.flatMap(choice => picksOf(character, choice)));
    const hasStyle = style => picked.has(`2024:${style}`) || [...picked].some(value => value.endsWith(`fighting-style-${style}`));

    /* Proficiencies */
    const skills = skillsOf(character, choices);
    const expertise = new Set(choices.filter(choice => choice.kind === "expertise").flatMap(choice => picksOf(character, choice)));
    const saves = new Set(classes[0]?.rule.saves ?? []);

    if (features.has("Diamond Soul") || features.has("Disciplined Survivor")) {
        ABILITIES.forEach(ability => saves.add(ability));
    }

    if (features.has("Slippery Mind")) {
        saves.add("wis");

        if (character.edition === "2024") {
            saves.add("cha");
        }
    }

    const training = [
        ...classes.map(({ rule }, index) => index === 0 ? rule.proficiencies : rule.multiclass),
        ...traits.map(trait => trait.proficiencies),
        background?.proficiencies
    ].filter(Boolean);

    const trained = new Set(training.flatMap(entry => entry.armor ?? []));
    const weapons = new Set(training.flatMap(entry => entry.weapons ?? []));

    if (picked.has("protector") || picked.has("warden")) {
        weapons.add("martial");
        trained.add(picked.has("protector") ? "heavy" : "medium");
    }

    if (classes.some(({ subclass }) => subclass?.key === "life" && character.edition === "2014")) {
        trained.add("heavy");
    }

    if (picked.has("pact-of-the-blade") && character.edition === "2024") {
        weapons.add("martial");
    }

    const weaponTrained = rule => weapons.has(rule.weapon.martial ? "martial" : "simple") || weapons.has(rule.key);
    const armorData = armorClass(character, { mods, classes, features, effects, hasStyle, trained });

    /* Checks and saves */
    const checkBonus = sum(effects.map(effect => effect.checks ?? 0));
    const saveBonus = sum(effects.map(effect => effect.saves ?? 0));
    const aura = features.has("Aura of Protection") ? Math.max(1, mods.cha) : 0;
    const jack = features.has("Jack of All Trades");
    const athlete = character.edition === "2014" && features.has("Remarkable Athlete");

    const untrained = ability => jack ? Math.floor(pb / 2) : athlete && ["str", "dex", "con"].includes(ability) ? Math.ceil(pb / 2) : 0;

    const skillList = list("skills", character.edition).map(skill => {
        const isExpert = expertise.has(skill.key) && skills.has(skill.key);
        const orderBonus = (picked.has("thaumaturge") && ["arcana", "religion"].includes(skill.key)) || (picked.has("magician") && ["arcana", "nature"].includes(skill.key)) ? Math.max(1, mods.wis) : 0;

        return {
            key: skill.key,
            name: skill.name,
            ability: skill.ability,
            desc: skill.desc,
            proficient: skills.has(skill.key),
            expertise: isExpert,
            bonus: mods[skill.ability] + (isExpert ? pb * 2 : skills.has(skill.key) ? pb : untrained(skill.ability)) + checkBonus + orderBonus
        };
    }).sort((a, b) => a.name.localeCompare(b.name));

    const skillBonus = key => skillList.find(skill => skill.key === key)?.bonus ?? 0;

    /* Hit points: the average, unless the player rolled */
    const hitDice = classes.map(({ entry, rule }) => ({ key: rule.key, name: rule.name, die: rule.hitDie, max: entry.level, used: Math.min(entry.level, character.hitDiceUsed[rule.key] ?? 0) }));
    const sorcerer = classes.find(({ rule }) => rule.key === "sorcerer");
    const toughness = traits.some(trait => trait.key === "dwarven-toughness") ? level : 0;
    const draconic = features.has("Draconic Resilience") ? sorcerer.entry.level : 0;
    const averageHp = Math.max(level, (classes[0]?.rule.hitDie ?? 0) +
        sum(classes.map(({ entry, rule }, index) => (entry.level - (index === 0 ? 1 : 0)) * (rule.hitDie / 2 + 1))) + mods.con * level) + toughness + draconic;
    const fullHp = character.hpMax ?? averageHp;
    const maxHp = Math.max(1, character.edition === "2014" && character.exhaustion >= 4 ? Math.floor(fullHp / 2) : fullHp);

    /* Speed */
    const wearsHeavy = armorData.armor?.kind === "heavy";
    const monk = classes.find(({ rule }) => rule.key === "monk");
    const traitSpeed = Math.max(0, ...traits.map(trait => trait.speed ?? 0));
    const dwarf = character.edition === "2014" && species?.key === "dwarf";
    const slowed = armorData.armor?.strength > scores.str && !dwarf ? 10 : 0;

    let speed = Math.max(species?.speed ?? 30, traitSpeed) - slowed
        + (features.has("Fast Movement") && !wearsHeavy ? 10 : 0)
        + (features.has("Roving") && !wearsHeavy ? 10 : 0)
        + (monk && !armorData.armor && !armorData.shield ? monk.now.unarmored_movement ?? monk.now.unarmored_movement_bonus ?? 0 : 0);

    if (character.exhaustion > 0) {
        speed = character.edition === "2024"
            ? speed - 5 * character.exhaustion
            : character.exhaustion >= 5 ? 0 : character.exhaustion >= 2 ? Math.floor(speed / 2) : speed;
    }

    if (["grappled", "restrained", "paralyzed", "petrified", "stunned", "unconscious"].some(condition => character.conditions.includes(condition) && (condition !== "stunned" || character.edition === "2014"))) {
        speed = 0;
    }

    // Whatever slows your walking slows flying too
    const fly = species?.fly && speed > 0 ? Math.max(0, species.fly - Math.max(0, species.speed - speed)) : 0;

    const alert = feats.some(({ feat }) => feat.key === "alert");
    const initiative = mods.dex + checkBonus + (alert ? pb : untrained("dex"));

    /* Spells */
    const casters = classes.filter(({ rule, now }) => rule.casting && (now.slots?.some(Boolean) || now.cantrips)).map(entry => casterOf(character, entry, { mods, pb, picked }));

    const senses = [];
    const darkvision = Math.max(0, ...traits.filter(trait => /^darkvision/.test(trait.key)).map(trait => Number(trait.key.match(/\d+$/)?.[0] ?? 60)));

    if (darkvision) {
        senses.push(`Darkvision ${darkvision} ft.`);
    }

    const languages = new Set(["Common", ...(species?.languages ?? []), ...choices.filter(choice => choice.kind === "language").flatMap(choice => picksOf(character, choice))]);
    const tools = new Set([...training.flatMap(entry => entry.tools ?? []), ...choices.filter(choice => choice.kind === "tool").flatMap(choice => picksOf(character, choice))]);

    if (classes.some(({ rule }) => rule.key === "rogue")) {
        languages.add("Thieves' Cant");
    }

    if (classes.some(({ rule }) => rule.key === "druid")) {
        languages.add("Druidic");
    }

    const masteries = new Set(choices.filter(choice => choice.kind === "mastery").flatMap(choice => picksOf(character, choice)));
    const weight = sum(character.items.map(item => (itemRule(item)?.weight ?? 0) * (item.count ?? 1) / (itemRule(item)?.quantity ?? 1)));

    return {
        level, pb, scores, mods, classes, species, lineage, background, choices, features, featureList, traits, feats, picked,
        summary: classes.map(({ entry, rule }) => `${rule.name} ${entry.level}`).join(" / "),
        saves: ABILITIES.map(ability => ({ ability, proficient: saves.has(ability), bonus: mods[ability] + (saves.has(ability) ? pb : 0) + saveBonus + aura })),
        skills: skillList,
        checks: Object.fromEntries(ABILITIES.map(ability => [ability, mods[ability] + untrained(ability) + checkBonus])),
        passives: { perception: 10 + skillBonus("perception"), investigation: 10 + skillBonus("investigation"), insight: 10 + skillBonus("insight") },
        ...armorData,
        maxHp, averageHp, hitDice,
        hp: Math.min(maxHp, Math.max(0, character.hp ?? maxHp)),
        speed: Math.max(0, speed),
        fly,
        initiative,
        casters,
        ...spellSlots(classes),
        speciesSpells: speciesSpells(character, traits, choices, mods, pb),
        attacks: attacksOf(character, { mods, pb, classes, hasStyle, weaponTrained, masteries, features, ...armorData }),
        extraDamage: extraDamage(classes, character),
        attacksPerAction: attacksPerAction(classes, features),
        resources: resourcesOf({ edition: character.edition, classes, traits, feats, level, pb, mods, year: species?.year, limited: [
            ...featureList.map(({ feature, rule }) => ({ ...feature, source: rule.name })),
            ...traits.map(trait => ({ ...trait, name: trait.freeCast ? `${trait.name} (free)` : trait.name, key: `trait:${trait.key}`, source: species.name })),
            ...feats.map(({ feat }) => ({ ...feat, key: `feat:${feat.key}`, source: "Feat" }))
        ] }),
        senses, languages: [...languages], tools: [...tools],
        armorTraining: [...trained], weaponTraining: [...weapons],
        gear: character.items.map(item => ({ item, rule: itemRule(item), name: itemName(item), active: isActive(item) })),
        concentration: get("spells", character.concentration),
        weight, carry: scores.str * 15,
        attuned: character.items.filter(item => item.attuned).length,
        open: choices.filter(choice => picksOf(character, choice).length < Math.min(choice.pick, choice.options.length * (choice.repeat ?? 1)))
    };
}

function attacksPerAction(classes, features) {
    const fighter = classes.find(({ rule }) => rule.key === "fighter")?.entry.level ?? 0;

    return fighter >= 20 ? 4 : fighter >= 11 ? 3 : features.has("Extra Attack") ? 2 : 1;
}

/* Spells from the species and from Magic Initiate: [{ spell, source, dc, attack, mod }] */
function speciesSpells(character, traits, choices, mods, pb) {
    const result = [];
    const best = ["int", "wis", "cha"].reduce((a, b) => mods[b] > mods[a] ? b : a);
    const species = get("species", character.species);

    // resource: the free use that goes with it; slots: can also be cast with spell slots
    const add = (ref, source, ability, resource = null, slots = true) => {
        const spell = get("spells", ref);

        if (spell && !result.some(entry => entry.spell === spell)) {
            result.push({ spell, source, resource, slots, ability, mod: mods[ability], dc: 8 + pb + mods[ability], attack: pb + mods[ability] });
        }
    };

    for (const trait of traits) {
        trait.spells.forEach(key => add(findRule("spells", species.year === CUSTOM ? character.edition : species.year, key)?.ref, species.name, best, `trait:${trait.key}`));

        if (trait.key === "infernal-legacy") {
            const level = totalLevel(character);

            [[1, "thaumaturgy"], [3, "hellish-rebuke"], [5, "darkness"]].filter(([at]) => level >= at).forEach(([, key]) => add(`2014:${key}`, species.name, "cha", "trait:infernal-legacy", false));
        }
    }

    for (const choice of choices.filter(choice => choice.kind === "spell")) {
        const abilityChoice = choices.find(other => other.id === choice.id.replace(/:(cantrips|spell)$/, ":ability"));
        const ability = abilityChoice && abilityChoice !== choice ? picksOf(character, abilityChoice)[0] ?? best : choice.ability ?? "int";

        const arcanum = choice.id.match(/:arcanum:(\d)$/)?.[1];
        const resource = arcanum ? `warlock:arcanum${arcanum}` : `feat:magic-initiate:${choice.source}`;

        picksOf(character, choice).forEach(ref => add(ref, arcanum ? "Mystic Arcanum" : choice.source, ability, resource, !arcanum));
    }

    return result;
}

export { ASI };
