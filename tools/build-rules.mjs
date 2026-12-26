/*
 * Turns the free D&D rules (SRD 5.1 for 2014, SRD 5.2 for 2024) into the site's
 * rules data in src/data. Only needed when the sources change:
 *
 *   node tools/build-rules.mjs <folder with the downloaded sources>
 *
 * Sources (see README.md for licences):
 *   <folder>/2014/*.json, <folder>/2024/*.json   github.com/5e-bits/5e-database  src/<year>/en, without "5e-SRD-"
 *   <folder>/classes24.json, spells24.json       api.open5e.com/v2  (document srd-2024): cleaner feature
 *                                                texts, invocations, metamagic and spell scaling
 *
 * Every rule gets a key that is unique within its year. The site refers to them
 * as "<year>:<key>" (see src/rules/rules.js).
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const source = process.argv[2];

if (!source) {
    console.error("Usage: node tools/build-rules.mjs <source folder>");
    process.exit(1);
}

const read = path => JSON.parse(readFileSync(`${source}/${path}.json`, "utf8"));

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const ASI = "Ability Score Improvement";

/*
 * =========================================================
 * TEXT
 * =========================================================
 */

// Words as they appear normally, to tell "Ar- mor" (a broken line) from "two- and three-handed"
let vocabulary = new Set();

function learnWords(...files) {
    const text = files.map(file => JSON.stringify(file)).join(" ");

    vocabulary = new Set((text.match(/[A-Za-z]{3,}/g) ?? []).map(word => word.toLowerCase()));
}

function clean(text) {
    return text
        .replace(/([A-Za-z]+)- ([a-z]+)/g, (match, a, b) => vocabulary.has((a + b).toLowerCase()) ? a + b : match)
        .replace(/(\d(?:st|nd|rd|th)|two|three|one)- (level|handed)/gi, "$1-$2")
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201c\u201d]/g, "\"")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n[ \t]+(?=\S)/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

const paragraphs = desc => clean(Array.isArray(desc) ? joinParagraphs(desc) : desc ?? "");

/* Lists and tables keep single line breaks; everything else gets a blank line between paragraphs. */
function joinParagraphs(lines) {
    return lines.reduce((text, line, index) => {
        const together = index > 0 && [/^\s*[-*] /, /^\s*\|/].some(kind => kind.test(line) && kind.test(lines[index - 1]));

        return index === 0 ? line : text + (together ? "\n" : "\n\n") + line;
    }, "");
}

const names = list => (list ?? []).map(entry => entry.index);

const compact = value => JSON.parse(JSON.stringify(value, (key, entry) =>
    entry === null || entry === false || entry === "" || (Array.isArray(entry) && entry.length === 0 && key !== "slots") ? undefined : entry
));

function write(year, name, data) {
    mkdirSync(`src/data/${year}`, { recursive: true });
    writeFileSync(`src/data/${year}/${name}.json`, JSON.stringify(compact(data)));

    const count = Array.isArray(data) ? data.length : Object.keys(data).join(", ");

    console.log(`${year}/${name}.json  ${count}`);
}

/*
 * =========================================================
 * PROFICIENCIES, CHOICES AND STARTING EQUIPMENT
 * =========================================================
 */

function sortProficiencies(year, list) {
    const all = new Map(read(`${year}/Proficiencies`).map(entry => [entry.index, entry]));
    const result = { armor: [], weapons: [], tools: [], skills: [] };

    for (const { index, name } of list ?? []) {
        if (index.startsWith("saving-throw")) {
            continue;
        }

        if (index.startsWith("skill-")) {
            result.skills.push(index.slice(6));
        } else if (/armor|shield/.test(index)) {
            result.armor.push(...(index === "all-armor" ? ["light", "medium", "heavy"] : [index.replace(/-armor|s$/g, "")]));
        } else if (index === "simple-weapons" || index === "martial-weapons") {
            result.weapons.push(index.replace("-weapons", ""));
        } else if (all.get(index)?.type === "Weapons" || /weapon/i.test(name)) {
            result.weapons.push(all.get(index)?.reference?.index ?? index);
        } else {
            result.tools.push(clean(name).replace(/^Tool: /, ""));
        }
    }

    return result;
}

/* { pick, skills } or { pick, tools } */
function proficiencyChoices(choices) {
    return (choices ?? []).map(choice => {
        const options = flattenOptions(choice.from);
        const skills = options.filter(option => option.index.startsWith("skill-") || SKILLS.has(option.index));

        return skills.length
            ? { pick: choice.choose, skills: skills.map(option => option.index.replace("skill-", "")) }
            : { pick: choice.choose, tools: options.map(option => option.name.replace(/^Tool: /, "")) };
    });
}

const SKILLS = new Set(read("2014/Skills").map(skill => skill.index));

function flattenOptions(from) {
    return (from?.options ?? []).flatMap(option =>
        option.option_type === "choice" ? flattenOptions(option.choice.from) : option.item ? [option.item] : []
    );
}

/* One way to take starting equipment: { items: [{ key, count }], choices: [{ category, pick }], gold } */
function equipmentBundle(option) {
    const bundle = { items: [], choices: [], gold: 0 };

    const add = entry => {
        if (entry.option_type === "counted_reference" && entry.of.index === "holy-symbols") {
            bundle.choices.push({ category: "holy-symbols", name: "Holy symbol", pick: 1 });
        } else if (entry.option_type === "counted_reference") {
            bundle.items.push({ key: entry.of.index, name: entry.of.name, count: entry.count });
        } else if (entry.option_type === "choice") {
            bundle.choices.push({
                category: entry.choice.from.equipment_category?.index ?? ["artisans-tools", "musical-instruments"],
                name: entry.choice.desc ?? entry.choice.from.equipment_category?.name,
                pick: entry.choice.choose
            });
        } else if (entry.option_type === "multiple") {
            entry.items.forEach(add);
        } else if (entry.option_type === "money") {
            bundle.gold += entry.count;
        } else if (entry.equipment_category) {
            bundle.choices.push({ category: entry.equipment_category.index, name: entry.equipment_category.name, pick: 1 });
        }
    };

    add(option);

    return bundle;
}

function startingEquipment(fixed, choices, gold = 0) {
    const sets = (choices ?? []).map(choice => ({
        desc: clean(choice.desc ?? choice.from.equipment_category?.name ?? ""),
        options: choice.from.options
            ? choice.from.options.map(equipmentBundle)
            : [equipmentBundle({ option_type: "choice", choice })]
    }));

    return {
        items: (fixed ?? []).map(entry => ({ key: entry.equipment.index, name: entry.equipment.name, count: entry.quantity })),
        gold,
        sets
    };
}

/*
 * =========================================================
 * CLASSES
 * =========================================================
 */

// Mistakes in the 2024 source, set right by hand
const OATH_OF_DEVOTION = [
    { level: 3, spells: ["protection-from-evil-and-good", "shield-of-faith"] },
    { level: 5, spells: ["aid", "zone-of-truth"] },
    { level: 9, spells: ["beacon-of-hope", "dispel-magic"] },
    { level: 13, spells: ["freedom-of-movement", "guardian-of-faith"] },
    { level: 17, spells: ["commune", "flame-strike"] }
];

const COSTS = { "2024:longbow": 50 };

const ROGUE_WEAPONS = ["simple", "hand-crossbow", "rapier", "scimitar", "shortsword", "whip"];

// Levels at which a class gets the named feature
const levelsWith = (year, key, name) => read(`${year}/Levels`)
    .filter(level => level.class.index === key && !level.subclass && level.features.some(feature => feature.name === name))
    .map(level => level.level)
    .sort((a, b) => a - b);

const CASTERS = {
    bard: "full", cleric: "full", druid: "full", sorcerer: "full", wizard: "full",
    paladin: "half", ranger: "half", warlock: "pact"
};

const slotsOf = spellcasting => Array.from({ length: 9 }, (_, i) => spellcasting?.[`spell_slots_level_${i + 1}`] ?? 0);

function classLevels(year, key) {
    return read(`${year}/Levels`)
        .filter(level => level.class.index === key && !level.subclass)
        .sort((a, b) => a.level - b.level)
        .map(level => ({
            cantrips: level.spellcasting?.cantrips_known,
            spells: level.spellcasting?.spells_known ?? level.spellcasting?.prepared_spells,
            slots: level.spellcasting ? slotsOf(level.spellcasting) : undefined,
            ...Object.fromEntries(Object.entries(level.class_specific ?? {})
                .filter(([, value]) => typeof value !== "object" || value?.dice_value)
                .map(([name, value]) => [name, typeof value === "object" ? `${value.dice_count}d${value.dice_value}` : value]))
        }));
}

/* Subclass spell tables are plain text in the 2024 source: "3 Aid, Bless, Cure Wounds\n5 ..." */
function spellTable(text, spells) {
    const byLength = [...spells].sort((a, b) => b.name.length - a.name.length);
    const result = [];
    let level = null;

    for (let line of text.replace(/[\u2018\u2019]/g, "'").split("\n")) {
        const start = line.match(/^\s*\|?\s*(\d+)\b/);

        if (start) {
            level = Number(start[1]);
        }

        if (level === null) {
            continue;
        }

        for (const spell of byLength) {
            if (line.includes(spell.name)) {
                line = line.replace(spell.name, "");

                const row = result.find(entry => entry.level === level);

                if (row) {
                    row.spells.push(spell.index);
                } else {
                    result.push({ level, spells: [spell.index] });
                }
            }
        }
    }

    return result;
}

/* 2014: the options of a feature are separate features pointing at it */
function classes2014() {
    const features = read("2014/Features");
    const subclasses = read("2014/Subclasses");
    const children = parent => features.filter(feature => feature.parent?.index === parent);

    const convert = feature => {
        const options = children(feature.index).map(option => ({
            key: option.index,
            name: clean(option.name).replace(/^[^:]+: /, ""),
            desc: paragraphs(option.desc),
            level: option.level > feature.level ? option.level : undefined
        }));

        return {
            key: feature.index,
            name: clean(feature.name),
            level: feature.level,
            desc: paragraphs(feature.desc),
            options
        };
    };

    // "Path feature" only says that the subclass gives something at this level
    const real = feature => !feature.parent && !/ feature$|improvements?$/i.test(feature.name.replace(ASI, "")) && feature.name !== ASI;

    return read("2014/Classes").map(entry => {
        const own = features.filter(feature => feature.class.index === entry.index);

        return {
            key: entry.index,
            name: entry.name,
            hitDie: entry.hit_die,
            saves: names(entry.saving_throws),
            proficiencies: sortProficiencies("2014", entry.proficiencies),
            multiclass: sortProficiencies("2014", entry.multi_classing.proficiencies),
            choices: proficiencyChoices(entry.proficiency_choices),
            casting: entry.spellcasting ? { ability: entry.spellcasting.spellcasting_ability.index, kind: CASTERS[entry.index] } : undefined,
            equipment: startingEquipment(entry.starting_equipment, entry.starting_equipment_options),
            asi: own.filter(feature => feature.name === ASI).map(feature => feature.level),
            levels: classLevels("2014", entry.index),
            features: own.filter(feature => !feature.subclass && (real(feature) || feature.index === "aura-improvements")).map(convert),
            subclasses: subclasses.filter(subclass => subclass.class.index === entry.index).map(subclass => {
                const spells = [];

                for (const { prerequisites, spell } of subclass.spells ?? []) {
                    const level = Number(prerequisites.find(p => p.type === "level")?.index.match(/\d+$/)?.[0] ?? 1);
                    const option = prerequisites.find(p => p.type === "feature")?.index;
                    const row = spells.find(other => other.level === level && other.option === option);

                    if (row) {
                        row.spells.push(spell.index);
                    } else {
                        spells.push({ level, option, spells: [spell.index] });
                    }
                }

                return {
                    key: subclass.index,
                    name: subclass.name,
                    desc: paragraphs(subclass.desc),
                    features: own.filter(feature => feature.subclass?.index === subclass.index && real(feature)).map(convert),
                    spells
                };
            })
        };
    });
}

const LANDS = ["Arid", "Polar", "Temperate", "Tropical"];

function classes2024() {
    const open5e = read("classes24").results;
    const features = read("2024/Features");
    const spells = read("2024/Spells");

    const tidy = text => clean(text).replace(/\n([A-Z][A-Za-z' ]{2,40}\.) (?=[A-Z])/g, "\n\n**$1** ");

    // Open5e's texts are cleaner, but it knows a feature only by its name
    const better = (className, name) => {
        const found = open5e.find(entry => entry.name === className)?.features.filter(feature =>
            feature.name.toLowerCase() === name.toLowerCase() && !feature.desc.startsWith("[Column")
        );

        return found?.length === 1 ? clean(found[0].desc) : null;
    };

    const table = (className, name) => {
        const column = open5e.find(entry => entry.name === className).features.find(feature => feature.name === name && feature.data_for_class_table?.length);
        const byLevel = new Map(column?.data_for_class_table.map(row => [row.level, Number(row.column_value)]));

        return level => byLevel.get(level);
    };

    /* "### Name\n\n*Prerequisite: ...*\n\ntext" → options */
    const optionList = (className, name) => {
        const text = open5e.find(entry => entry.name === className).features.find(feature => feature.name === name).desc;

        return text.split(/^### /m).slice(1).map(part => {
            const [title, ...rest] = part.split("\n");
            const desc = clean(rest.join("\n"));
            const level = Number(desc.match(/Prerequisite:[^\n]*Level (\d+)\+/)?.[1]);

            return { key: slug(title), name: clean(title), desc, level: level || undefined, repeatable: /\*\*Repeatable/.test(desc) };
        });
    };

    const orders = text => [...text.matchAll(/\*\*(\w+)\.\*\* ([^]*?)(?=\n\n\*\*|$)/g)].map(([, name, desc]) => ({ key: slug(name), name, desc: desc.trim() }));

    return read("2024/Classes").map(entry => {
        const own = features.filter(feature => feature.class.index === entry.index && !feature.subclass);
        const cantrips = table(entry.name, "Cantrips");
        const prepared = table(entry.name, "Prepared Spells");

        const convert = feature => {
            const level = Number(feature.level.index.match(/\d+$/)[0]);
            const desc = tidy(better(entry.name, feature.name) ?? feature.description);
            let options = [];

            if (feature.index === "warlock-eldritch-invocations") {
                options = optionList("Warlock", "Eldritch Invocation Options");
            } else if (feature.index === "sorcerer-metamagic") {
                options = optionList("Sorcerer", "Metamagic Options");
            } else if (["cleric-divine-order", "druid-primal-order", "cleric-blessed-strikes", "druid-elemental-fury"].includes(feature.index)) {
                options = orders(desc);
            }

            return { key: feature.index, name: clean(feature.name), level, desc, options };
        };

        const seen = new Set();

        return {
            key: entry.index,
            name: entry.name,
            hitDie: entry.hit_die,
            saves: names(entry.saving_throws),
            proficiencies: {
                ...sortProficiencies("2024", entry.proficiencies),
                ...(entry.index === "rogue" ? { weapons: ROGUE_WEAPONS } : {})
            },
            multiclass: sortProficiencies("2024", entry.multi_classing.proficiencies),
            choices: proficiencyChoices(entry.proficiency_choices),
            casting: entry.spellcasting ? { ability: entry.spellcasting.spellcasting_ability.index, kind: CASTERS[entry.index] } : undefined,
            equipment: startingEquipment([], entry.starting_equipment_options),
            asi: levelsWith("2024", entry.index, ASI),
            epicBoon: levelsWith("2024", entry.index, "Epic Boon")[0],
            levels: classLevels("2024", entry.index).map((level, index) => ({
                ...level,
                cantrips: cantrips(index + 1) || level.cantrips || undefined,
                spells: prepared(index + 1) ?? level.spells
            })),
            // The same feature comes back at later levels ("Metamagic"); the counts are in the levels
            features: own.map(convert)
                .sort((a, b) => a.level - b.level)
                .filter(feature => feature.name !== ASI && feature.name !== "Epic Boon" && !/ Subclass$/.test(feature.name))
                .filter(feature => !seen.has(feature.name) && seen.add(feature.name)),
            subclasses: read("2024/Subclasses").filter(subclass => subclass.class.index === entry.index).map(subclass => ({
                key: subclass.index,
                name: subclass.name,
                desc: tidy(subclass.description),
                features: subclass.features.map(feature => {
                    // One name swallowed its own description
                    const long = feature.name.length > 60;
                    const name = long ? feature.name.split(" Whenever ")[0] : feature.name;
                    const land = /Circle of the Land Spells/.test(name);

                    return {
                        key: `${subclass.index}-${slug(name)}`,
                        name: clean(name),
                        level: feature.level,
                        desc: tidy(long ? `Whenever ${feature.name.split(" Whenever ")[1]}\n${feature.description}` : feature.description),
                        options: land ? LANDS.map(option => ({ key: `land-${option.toLowerCase()}`, name: `${option} land` })) : []
                    };
                }),
                spells: subclass.features.filter(feature => /Spells/.test(feature.name) && /\d/.test(feature.description)).flatMap(feature => {
                    if (subclass.index === "oath-of-devotion") {
                        return OATH_OF_DEVOTION;
                    }

                    if (!/Circle of the Land/.test(feature.name)) {
                        return /^(Life Domain|Oath|Fiend|Draconic)/.test(feature.name) ? spellTable(feature.description, spells) : [];
                    }

                    return LANDS.flatMap((land, index) => {
                        const from = feature.description.indexOf(`${land} Land`);
                        const next = LANDS.slice(index + 1).map(other => feature.description.indexOf(`${other} Land`, from + 1)).filter(at => at > 0);
                        const part = feature.description.slice(from, next.length ? Math.min(...next) : undefined);

                        return spellTable(part, spells).map(row => ({ ...row, option: `land-${land.toLowerCase()}` }));
                    });
                })
            }))
        };
    });
}

const slug = text => text.toLowerCase().replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/*
 * =========================================================
 * SPECIES, BACKGROUNDS, FEATS
 * =========================================================
 */

const bonuses = list => Object.fromEntries((list ?? []).map(entry => [entry.ability_score.index, entry.bonus]));

function traits2014(keys) {
    const all = read("2014/Traits");

    return keys.map(key => all.find(trait => trait.index === key)).map(trait => {
        const specific = trait.trait_specific ?? {};
        const spells = specific.spell_options ? flattenOptions(specific.spell_options.from) : [];
        const subtraits = specific.subtrait_options ? flattenOptions(specific.subtrait_options.from) : [];

        return {
            key: trait.index,
            name: clean(trait.name),
            desc: paragraphs(trait.desc),
            proficiencies: trait.proficiencies.length ? sortProficiencies("2014", trait.proficiencies) : undefined,
            choices: proficiencyChoices(trait.proficiency_choices ? [trait.proficiency_choices] : []),
            cantrip: spells.length ? spells.map(spell => spell.index) : undefined,
            options: subtraits.map(option => {
                const full = all.find(other => other.index === option.index);

                return { key: option.index, name: clean(option.name).replace(/^[^(]*\((.*)\)$/, "$1"), desc: paragraphs(full?.desc) };
            })
        };
    });
}

function species2014() {
    const subraces = read("2014/Subraces");

    return read("2014/Races").map(race => ({
        key: race.index,
        name: race.name,
        size: race.size,
        speed: race.speed,
        bonuses: bonuses(race.ability_bonuses),
        bonusChoice: race.ability_bonus_options ? { pick: race.ability_bonus_options.choose, from: race.ability_bonus_options.from.options.map(o => o.ability_score.index) } : undefined,
        languages: race.languages.map(language => language.name),
        languageChoice: race.language_options?.choose,
        traits: traits2014(names(race.traits)),
        lineages: subraces.filter(sub => sub.race.index === race.index).map(sub => ({
            key: sub.index,
            name: sub.name,
            desc: clean(sub.desc),
            bonuses: bonuses(sub.ability_bonuses),
            traits: traits2014(names(sub.racial_traits))
        }))
    }));
}

function species2024() {
    const traits = read("2024/Traits");
    const lineages = read("2024/Subspecies");

    const convert = (reference, index) => {
        const trait = traits.find(other => other.index === reference.index);

        return {
            key: trait.index,
            name: clean(trait.name),
            level: reference.level > 1 ? reference.level : undefined,
            desc: paragraphs(trait.description),
            speed: trait.speed,
            spells: (trait.spells ?? []).map(entry => entry.spell.index),
            choices: proficiencyChoices(trait.proficiency_choices ? [trait.proficiency_choices].flat() : [])
        };
    };

    return read("2024/Species").map(species => ({
        key: species.index,
        name: species.name,
        size: typeof species.size === "string" ? species.size : "Medium or Small",
        speed: species.speed,
        traits: species.traits.map(convert),
        lineages: (species.subspecies ?? []).map(({ index }) => lineages.find(lineage => lineage.index === index)).map(lineage => ({
            key: lineage.index,
            name: clean(lineage.name).replace(/^[^:]+: /, ""),
            traits: lineage.traits.map(convert)
        }))
    }));
}

function backgrounds(year) {
    return read(`${year}/Backgrounds`).map(entry => ({
        key: entry.index,
        name: entry.name,
        abilities: entry.ability_scores ? names(entry.ability_scores) : undefined,
        feat: entry.feat?.index,
        featNote: entry.feat?.note ?? (entry.index === "sage" ? "Wizard" : undefined), // left out of the source
        proficiencies: sortProficiencies(year, entry.starting_proficiencies ?? entry.proficiencies),
        choices: proficiencyChoices(entry.proficiency_choices),
        languageChoice: entry.language_options?.choose,
        feature: entry.feature ? { name: entry.feature.name, desc: paragraphs(entry.feature.desc) } : undefined,
        equipment: startingEquipment(entry.starting_equipment, entry.starting_equipment_options ?? entry.equipment_options, entry.starting_gold?.quantity)
    }));
}

function feats(year) {
    const needs = entry => {
        const scores = (Array.isArray(entry.prerequisites) ? entry.prerequisites : []).map(p => `${p.ability_score.name} ${p.minimum_score}+`);
        const other = Array.isArray(entry.prerequisites) ? {} : entry.prerequisites ?? {};

        return [
            other.minimum_level ? `Level ${other.minimum_level}+` : "",
            other.feature_named ? `${other.feature_named} feature` : "",
            entry.prerequisite_options?.desc ?? "",
            ...scores
        ].filter(Boolean).join(", ");
    };

    return read(`${year}/Feats`).map(entry => ({
        key: entry.index,
        name: clean(entry.name),
        type: entry.type ?? "general",
        level: entry.prerequisites?.minimum_level,
        prerequisite: needs(entry),
        repeatable: Boolean(entry.repeatable),
        desc: paragraphs(entry.desc ?? entry.description)
    }));
}

/*
 * =========================================================
 * SPELLS
 * damage: { base, type, levels: { [slot or character level]: dice } }
 * =========================================================
 */

const titleCase = text => text.replace(/\b[a-z]/g, letter => letter.toUpperCase());

function spells2014() {
    return read("2014/Spells").map(spell => {
        const damage = spell.damage?.[0];
        const scale = damage?.damage_at_slot_level ?? damage?.damage_at_character_level ?? spell.heal_at_slot_level;

        return {
            key: spell.index,
            name: clean(spell.name),
            level: spell.level,
            school: spell.school.name,
            classes: names(spell.classes),
            time: titleCase(spell.casting_time.replace(/^1 (action|bonus action|reaction)/, "$1")),
            range: spell.range,
            components: spell.components.join(", "),
            material: clean(spell.material ?? ""),
            duration: spell.duration,
            concentration: spell.concentration,
            ritual: spell.ritual,
            attack: spell.attack_type ?? spell.desc.join(" ").match(/(melee|ranged) spell attack/i)?.[1].toLowerCase(),
            save: spell.dc?.dc_type.index ?? spell.desc.join(" ").match(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/)?.[1].slice(0, 3).toLowerCase(),
            half: spell.dc?.dc_success === "half",
            dice: scale ? { [spell.heal_at_slot_level && !damage ? "heals" : "damages"]: true, type: damage?.damage_type?.name, levels: scale } : undefined,
            desc: paragraphs(spell.desc),
            higher: paragraphs(spell.higher_level)
        };
    });
}

const HEALING = /regains? (?:a number of )?Hit Points equal to (\d+d\d+)|regains? (\d+d\d+)/;

function spells2024() {
    const open5e = new Map(read("spells24").results.map(spell => [slug(spell.name), spell]));

    return read("2024/Spells").map(spell => {
        const other = open5e.get(slug(spell.name));

        if (!other) {
            console.warn(`  ${spell.name}: not in Open5e`);
        }

        const desc = clean(other?.desc ?? spell.description);
        const higher = clean(other?.higher_level ?? spell.higher_level ?? "");
        const heals = HEALING.test(desc) && !other?.damage_types?.length;
        const levels = {};
        const base = other?.damage_roll || spell.damage && Object.values(spell.damage.damage_at_slot_level ?? {})[0];

        if (base && /\dd\d/.test(base)) {
            levels[spell.level === 0 ? 1 : spell.level] = base;

            for (const option of other?.casting_options ?? []) {
                const level = option.type.match(/^(?:slot|player)_level_(\d+)$/)?.[1];

                if (level && option.damage_roll) {
                    levels[level] = option.damage_roll;
                }
            }
        }

        const time = spell.casting_time;
        const saves = [...desc.matchAll(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/g)];

        // "... plus your spellcasting ability modifier" and "Dart deals 1d4 + 1"
        const modifier = heals && /plus your spellcasting ability modifier/.test(desc) ? " + MOD" : "";

        return {
            key: spell.index,
            name: clean(spell.name),
            level: spell.level,
            school: spell.school.name,
            classes: names(spell.classes),
            time: time.split(",")[0],
            trigger: time.includes(",") ? clean(time.slice(time.indexOf(",") + 1)) : "",
            range: spell.range,
            components: spell.components.join(", "),
            material: clean(spell.material ?? ""),
            duration: spell.duration.replace(/^up to/, "Up to"),
            concentration: spell.concentration,
            ritual: spell.ritual,
            attack: other?.attack_roll ? spell.attack_type ?? (/melee spell attack/.test(desc) ? "melee" : "ranged") : undefined,
            save: saves[0]?.[1].slice(0, 3).toLowerCase(),
            half: /half as much damage/.test(desc),
            dice: Object.keys(levels).length ? {
                [heals ? "heals" : "damages"]: true,
                type: heals ? undefined : titleCase(other?.damage_types?.[0] ?? spell.damage?.damage_type?.name?.toLowerCase() ?? ""),
                levels: Object.fromEntries(Object.entries(levels).map(([level, dice]) => [level, dice + modifier]))
            } : undefined,
            desc,
            higher
        };
    });
}

/*
 * =========================================================
 * EQUIPMENT AND MAGIC ITEMS
 * =========================================================
 */

function equipment(year) {
    return read(`${year}/Equipment`).map(item => {
        const categories = names(item.equipment_categories);
        const weapon = item.damage || item.weapon_category || categories.includes("weapons");
        const armor = item.armor_class;

        const armorKind = armor && item.index === "hide-armor" ? "medium" : armor && (item.armor_category ?? (categories.map(c => c.match(/^(light|medium|heavy)-armor$|^(shield)s$/)).find(Boolean) ?? []).slice(1).find(Boolean) ?? "").toLowerCase();

        return {
            key: item.index,
            name: clean(item.name),
            kind: weapon ? "weapon" : armor ? "armor" : "gear",
            category: weapon
                ? undefined
                : clean(item.gear_category?.name ?? item.tool_category ?? item.vehicle_category ?? item.equipment_categories?.[0]?.name ?? item.equipment_category?.name ?? ""),
            groups: [...new Set([...categories, item.gear_category?.index, item.equipment_category?.index, item.tool_category && slug(item.tool_category)].filter(Boolean))],
            cost: item.cost?.quantity ? `${COSTS[`${year}:${item.index}`] ?? item.cost.quantity} ${item.cost.unit}` : "",
            weight: item.weight,
            quantity: item.quantity > 1 ? item.quantity : undefined,
            weapon: weapon ? {
                martial: item.weapon_category === "Martial" || categories.includes("martial-weapons"),
                ranged: item.weapon_range === "Ranged" || categories.includes("ranged-weapons"),
                damage: item.damage?.damage_dice,
                type: item.damage?.damage_type?.name,
                versatile: item.two_handed_damage?.damage_dice,
                range: item.range?.long ? `${item.range.normal}/${item.range.long}` : undefined,
                thrown: item.throw_range ? `${item.throw_range.normal}/${item.throw_range.long}` : undefined,
                properties: names(item.properties),
                mastery: item.mastery?.index
            } : undefined,
            armor: armor ? {
                kind: armorKind,
                base: armor.base,
                dex: Boolean(armor.dex_bonus),
                maxDex: armor.dex_bonus ? armor.max_bonus ?? (armorKind === "medium" ? 2 : undefined) : undefined,
                strength: item.str_minimum || undefined,
                stealth: item.stealth_disadvantage
            } : undefined,
            contents: item.contents?.map(({ item: part, quantity }) => ({ key: part.index, name: clean(part.name), count: quantity })),
            desc: paragraphs([].concat(item.desc ?? item.description ?? [], item.utilize ? [] : []))
        };
    });
}

function magicItems(year) {
    return read(`${year}/Magic-Items`).map(item => {
        let desc = paragraphs(item.desc);
        const first = desc.split("\n")[0];

        return {
            key: item.index,
            name: clean(item.name),
            category: item.equipment_category.name,
            rarity: item.rarity.name,
            attunement: item.attunement ?? /requires attunement/i.test(first),
            groupOnly: item.variants.length > 0,
            desc
        };
    }).filter((item, index, all) => !item.groupOnly || !/Weapon|Armor|Ammunition|Shield$/.test(item.name) || !all.some(other => other.name === `${item.name} +1`));
}

/*
 * =========================================================
 * MONSTERS (for the DM's enemy list)
 * =========================================================
 */

function monsters(year) {
    const actions = list => (list ?? []).map(action => ({ name: clean(action.name), desc: clean(action.desc ?? "") }));
    const speed = value => typeof value === "string" ? value : Object.entries(value).filter(([, v]) => typeof v === "string").map(([kind, v]) => kind === "walk" ? v : `${kind} ${v}`).join(", ");
    const text = list => Array.isArray(list) ? list.map(entry => typeof entry === "string" ? entry : entry.name).join(", ") : list ?? "";

    return read(`${year}/Monsters`).map(monster => ({
        key: monster.index,
        name: clean(monster.name),
        kind: `${monster.size} ${monster.type}${monster.subtype ? ` (${monster.subtype})` : ""}, ${monster.alignment}`,
        ac: monster.armor_class[0].value,
        hp: monster.hit_points,
        dice: monster.hit_points_roll ?? monster.hit_dice,
        speed: speed(monster.speed),
        abilities: [monster.strength, monster.dexterity, monster.constitution, monster.intelligence, monster.wisdom, monster.charisma],
        cr: monster.challenge_rating,
        xp: monster.xp,
        saves: monster.proficiencies.filter(p => /^saving-throw/.test(p.proficiency.index)).map(p => `${p.proficiency.name.replace("Saving Throw: ", "")} +${p.value}`).join(", "),
        skills: monster.proficiencies.filter(p => /^skill/.test(p.proficiency.index)).map(p => `${p.proficiency.name.replace("Skill: ", "")} +${p.value}`).join(", "),
        vulnerable: text(monster.damage_vulnerabilities),
        resistant: text(monster.damage_resistances),
        immune: text([...monster.damage_immunities, ...monster.condition_immunities]),
        senses: Object.entries(monster.senses).map(([name, value]) => `${name.replaceAll("_", " ")} ${value}`).join(", "),
        languages: monster.languages,
        traits: actions(monster.special_abilities),
        actions: actions(monster.actions),
        bonus: actions(monster.bonus_actions),
        reactions: actions(monster.reactions),
        legendary: actions(monster.legendary_actions)
    }));
}

/*
 * =========================================================
 * EVERYTHING
 * =========================================================
 */

const simple = (year, file) => read(`${year}/${file}`).map(entry => ({
    key: entry.index,
    name: entry.name,
    ability: entry.ability_score?.index,
    desc: paragraphs(entry.desc ?? entry.description)
}));

for (const year of ["2014", "2024"]) {
    learnWords(read(`${year}/Features`), read(`${year}/Spells`), read(`${year}/Magic-Items`), read(`${year}/Monsters`), read(`${year}/Equipment`), read("classes24"));

    write(year, "core", {
        classes: year === "2014" ? classes2014() : classes2024(),
        species: year === "2014" ? species2014() : species2024(),
        backgrounds: backgrounds(year),
        feats: feats(year),
        conditions: simple(year, "Conditions"),
        skills: simple(year, "Skills"),
        languages: read(`${year}/Languages`).map(language => language.name),
        properties: simple(year, "Weapon-Properties"),
        masteries: year === "2024" ? simple(year, "Weapon-Mastery-Properties") : []
    });
    write(year, "spells", year === "2014" ? spells2014() : spells2024());
    write(year, "items", { equipment: equipment(year), magic: magicItems(year) });
    write(year, "monsters", monsters(year));
}
