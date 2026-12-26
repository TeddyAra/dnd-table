import { store, update, addCharacter, openCharacter, deleteCharacter } from "../store.js";
import { ABILITIES, ABILITY_NAMES, SPECIES_WORD, findRule, get, list, yearsOf } from "../rules/rules.js";
import { subclassLevel, picksOf, totalLevel, ASI } from "../rules/choices.js";
import { newCharacter, readCharacter } from "../rules/character.js";
import { countCustom, customOf, readCustom } from "../rules/custom.js";
import { addCustom, getCustom } from "../customStore.js";
import { itemsIn, takeEquipment } from "../rules/gear.js";
import { sheetOf } from "../rules/sheet.js";
import { rollDiceSets } from "../dice.js";
import { h, openPopup, ruleText, numberInput, signed, disclosure, toast, yearNote } from "./ui.js";
import { openCustomContent, openEditor } from "./customEditor.js";
import { openManager } from "./spells.js";
import { downloadJson, openJson } from "./files.js";

/* The character builder ("Edit character") and the list of characters. */

const TABS = [["basics", "Basics"], ["class", "Class"], ["origin", "Origin"], ["abilities", "Abilities"], ["equipment", "Equipment"]];
const MAX_LEVEL = 20;
const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const POINT_COSTS = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const POINTS = 27;

// What you need to multiclass (13 in all of them; "any": one is enough)
const MULTICLASS_NEEDS = {
    barbarian: ["str"], bard: ["cha"], cleric: ["wis"], druid: ["wis"], fighter: ["str", "dex"], monk: ["dex", "wis"],
    paladin: ["str", "cha"], ranger: ["dex", "wis"], rogue: ["dex"], sorcerer: ["cha"], warlock: ["cha"], wizard: ["int"]
};

const meetsNeeds = (key, scores) => MULTICLASS_NEEDS[key][key === "fighter" ? "some" : "every"](ability => scores[ability] >= 13);
const needsText = key => MULTICLASS_NEEDS[key].map(ability => ABILITY_NAMES[ability]).join(key === "fighter" ? " or " : " and ");

let tab = "basics";
let scoreMode = "manual"; // "manual" | "assign" (swapping six rolled or standard scores) | "points"
let popup = null;
let equipmentPicks = {};
const searches = {};

const labelled = (text, control, className = "field") => h("label", { class: className }, h("span", {}, text), control);

/* A select over rules, with an empty first option. */
function ruleSelect({ kind, value, label, onpick }) {
    const { character } = store;
    const rules = list(kind, yearsOf(character));
    const current = get(kind, value);

    if (current && !rules.includes(current)) {
        rules.push(current);
    }

    return h("select", { class: "modal-input", "aria-label": label, value: value ?? "", onchange: event => onpick(event.target.value || null) },
        h("option", { value: "" }, "Choose…"),
        rules.map(rule => h("option", { value: rule.ref }, `${rule.name}${yearNote(rule.year, character.edition)}`)));
}

/*
 * =========================================================
 * BASICS, CLASS, ORIGIN
 * =========================================================
 */

function setEdition(edition) {
    update(character => {
        character.edition = edition;

        for (const entry of character.classes) {
            if (!get("classes", `${edition}:${entry.key}`).subclasses.some(subclass => subclass.key === entry.subclass)) {
                entry.subclass = null;
            }
        }

        // The other edition's version of the same thing, if there is one
        for (const [field, kind] of [["species", "species"], ["background", "backgrounds"]]) {
            const key = character[field]?.split(":")[1];

            if (key && !character.otherRules && !get(kind, character[field])?.ref.startsWith("custom:")) {
                character[field] = get(kind, `${edition}:${key}`) ? `${edition}:${key}` : null;
            }
        }

        character.lineage = null;
        character.conditions = character.conditions.filter(key => get("conditions", `${edition}:${key}`));
    });
}

function basics() {
    const { character, sheet } = store;

    return [
        labelled("Name", h("input", { class: "modal-input", value: character.name, maxlength: 60, placeholder: "Character name", autofocus: !character.name, onchange: event => update(target => {
            target.name = event.target.value.trim();
        }) })),
        h("div", { class: "field" }, h("span", {}, "Rules"),
            h("div", { class: "segmented" }, [["2024", "2024"], ["2014", "2014 (Legacy)"]].map(([value, text]) => h("button", { class: character.edition === value ? "active" : "", "aria-pressed": String(character.edition === value), onclick: () => character.edition !== value && setEdition(value) }, text)))),
        h("label", { class: "check-field" },
            h("input", { type: "checkbox", checked: character.otherRules, onchange: event => update(target => {
                target.otherRules = event.target.checked;
            }) }),
            h("span", {}, character.edition === "2024" ? "Also show Legacy (2014) species, backgrounds, feats, spells and items" : "Also show 2024 species, backgrounds, spells and items")),
        h("p", { class: "result-label" }, "Your class and how the game works follow the rules you pick here."),
        h("div", { class: "field" }, h("span", {}, "Maximum HP"),
            numberInput({ value: character.hpMax, min: 1, label: "Maximum HP", placeholder: `${sheet.averageHp} (average)`, empty: true, onvalue: value => update(target => {
                target.hpMax = value;
                target.hp = null;
            }) }))
    ];
}

function changeClass(index, change) {
    update(character => {
        const entry = character.classes[index];

        if (change.key) {
            change.subclass = null;
            delete character.spells[entry.key];
        }

        Object.assign(entry, change);
    });
}

function classTab() {
    const { character, sheet } = store;
    const total = totalLevel(character);
    const taken = character.classes.map(entry => entry.key);
    const free = list("classes", character.edition).filter(rule => !taken.includes(rule.key));

    return [
        character.classes.map((entry, index) => {
            const rule = get("classes", `${character.edition}:${entry.key}`);
            const at = subclassLevel(rule);

            return h("section", { class: "class-card" },
                h("div", { class: "class-row" },
                    h("select", { class: "modal-input", "aria-label": "Class", value: entry.key, onchange: event => changeClass(index, { key: event.target.value }) },
                        list("classes", character.edition).filter(other => other.key === entry.key || !taken.includes(other.key)).map(other => h("option", { value: other.key }, other.name))),
                    h("div", { class: "stepper" },
                        h("button", { "aria-label": `Lower ${rule.name} level`, disabled: entry.level <= 1, onclick: () => changeClass(index, { level: entry.level - 1 }) }, "−"),
                        h("strong", {}, `Level ${entry.level}`),
                        h("button", { "aria-label": `Raise ${rule.name} level`, disabled: total >= MAX_LEVEL, onclick: () => changeClass(index, { level: entry.level + 1 }) }, "+")),
                    character.classes.length > 1 && h("button", { class: "remove-button", "aria-label": `Remove ${rule.name}`, title: "Remove", onclick: () => update(target => {
                        target.classes.splice(index, 1);
                    }) }, "×")),
                entry.level >= at
                    ? labelled("Subclass", h("select", { class: "modal-input", value: entry.subclass ?? "", onchange: event => changeClass(index, { subclass: event.target.value || null }) },
                        h("option", { value: "" }, "Choose…"), rule.subclasses.map(subclass => h("option", { value: subclass.key }, `${subclass.name}${subclass.custom ? " (Custom)" : ""}`))))
                    : h("p", { class: "result-label" }, `You choose a subclass at level ${at}.`),
                entry.level >= at && h("button", { class: "small-button", onclick: () => openEditor("subclasses", null, id => changeClass(index, { subclass: id }), { classKey: rule.key }) }, "+ Make your own subclass"),
                character.classes.length > 1 && !meetsNeeds(entry.key, sheet.scores) && h("p", { class: "warning" }, `Multiclassing needs 13 ${needsText(entry.key)}.`),
                h("p", { class: "result-label" }, `Hit die d${rule.hitDie} · Saves ${rule.saves.map(ability => ABILITY_NAMES[ability]).join(" and ")}`),
                classRows(rule).map(row => choiceRow(`builder:${rule.ref}:${row.key}`, row)));
        }),
        total < MAX_LEVEL && free.length > 0 && h("select", {
            class: "modal-input add-class", "aria-label": "Add another class", value: "",
            onchange: event => event.target.value && update(target => {
                target.classes.push({ key: event.target.value, level: 1, subclass: null });
            })
        }, h("option", { value: "" }, "+ Multiclass into…"), free.map(rule => h("option", { value: rule.key }, `${rule.name}${meetsNeeds(rule.key, sheet.scores) ? "" : ` (needs 13 ${needsText(rule.key)})`}`)))
    ];
}

/* Which tab a choice is made on. */
export function tabOf(choice) {
    return choice.id.startsWith("class:") ? "class" : /^(origin|species:[^:]+):boost$/.test(choice.id) ? "abilities" : "origin";
}

const belongsTo = (choice, id) => choice.id === id || choice.id.startsWith(`${id}:`);

const isOpen = choice => store.sheet.open.includes(choice);

/* A feature or trait that opens to show its choices and its rules. It starts open while there's something to choose. */
function choiceRow(key, { name, level = 1, desc, choices, extra = null }) {
    const open = choices.filter(isOpen).length;

    // What was chosen, to see without opening it
    const chosen = choices.flatMap(choice => picksOf(store.character, choice).map(value => choice.options.find(option => option.value === value).name));
    const note = [level > 1 && `Level ${level}`, [...new Set(chosen)].join(", ")].filter(Boolean).join(" · ");

    return disclosure(key, [h("strong", {}, name), note && h("span", { class: "row-notes" }, note), open > 0 && h("span", { class: "badge", title: "Choices to make" }, open)],
        () => [...choices.map(choiceCard), extra, desc && ruleText(desc)].filter(Boolean), { open: open > 0 });
}

/*
 * A class's features with the choices that belong to each. Choices without a
 * feature of their own (starting skills, feats) get a row at their level.
 */
function classRows(rule) {
    const { sheet } = store;
    const left = sheet.choices.filter(choice => choice.id.startsWith(`class:${rule.key}:`));

    const rows = sheet.featureList.filter(found => found.rule === rule).map(({ feature }) => {
        const expertise = /^expertise/i.test(feature.name) ? `class:${rule.key}:expertise:${feature.level}` : null;
        const choices = left.filter(choice => belongsTo(choice, `class:${rule.key}:${feature.key}`) || (expertise && belongsTo(choice, expertise)));

        choices.forEach(choice => left.splice(left.indexOf(choice), 1));

        return { ...feature, choices };
    });

    const caster = sheet.casters.find(entry => entry.key === rule.key);
    const casting = caster && rows.find(row => /^(spellcasting|pact magic)/i.test(row.name));

    if (casting) {
        casting.extra = h("button", { class: "small-button", onclick: () => openManager(rule.key) }, "Choose spells");
    }

    // "class:fighter:feat:4:asi" belongs with "class:fighter:feat:4"
    const groups = new Map();

    for (const choice of left) {
        const [, , type, at] = choice.id.split(":");
        const key = type === "start" ? "start" : `${type}:${at}`;

        groups.has(key) ? groups.get(key).push(choice) : groups.set(key, [choice]);
    }

    for (const [key, choices] of groups) {
        rows.push({ key: `choice:${key}`, name: key === "start" ? "Starting proficiencies" : choices[0].name, level: Number(choices[0].source.match(/\d+$/)?.[0] ?? 1), desc: "", choices });
    }

    // Starting proficiencies come first
    return rows.sort((a, b) => a.level - b.level || (b.key === "choice:start") - (a.key === "choice:start"));
}

function originTab() {
    const { character, sheet } = store;
    const { species, background, lineage } = sheet;
    const word = SPECIES_WORD[character.edition];
    const left = sheet.choices.filter(choice => tabOf(choice) === "origin");

    // The choices that belong to a trait or feat; what's never taken is shown at the end
    const take = id => {
        const mine = left.filter(choice => belongsTo(choice, id));

        mine.forEach(choice => left.splice(left.indexOf(choice), 1));

        return mine;
    };

    const names = [...(background?.proficiencies.skills ?? []).map(key => get("skills", `${character.edition}:${key}`)?.name), ...(background?.proficiencies.tools ?? [])].filter(Boolean);
    const feat = background?.feat && findRule("feats", background.year, background.feat);

    return [
        labelled(word, ruleSelect({ kind: "species", value: character.species, label: word, onpick: value => update(target => {
            target.species = value;
            target.lineage = null;
        }) })),
        species?.lineages.length > 0 && labelled(character.edition === "2014" ? "Subrace" : "Lineage",
            h("select", { class: "modal-input", value: character.lineage ?? "", onchange: event => update(target => {
                target.lineage = event.target.value || null;
            }) }, h("option", { value: "" }, "Choose…"), species.lineages.map(entry => h("option", { value: entry.key }, entry.name)))),
        species && h("div", { class: "origin-details" },
            h("p", { class: "result-label" }, [species.size, `Speed ${species.speed} ft.`, ...(character.edition === "2014" ? Object.entries({ ...species.bonuses, ...lineage?.bonuses }).map(([ability, bonus]) => `${ABILITY_NAMES[ability]} +${bonus}`) : [])].filter(Boolean).join(" · ")),
            [...species.traits, ...(lineage?.traits ?? [])].map(trait => choiceRow(`origin:${species.ref}:${trait.key}`, { ...trait, choices: take(`species:${species.key}:${trait.key}`) }))),
        h("button", { class: "small-button", onclick: () => openEditor("species", null, id => update(target => {
            target.species = `custom:${id}`;
            target.lineage = null;
        })) }, `+ Make your own ${word.toLowerCase()}`),
        labelled("Background", ruleSelect({ kind: "backgrounds", value: character.background, label: "Background", onpick: value => update(target => {
            target.background = value;
        }) })),
        background && h("div", { class: "origin-details" },
            h("p", { class: "result-label" }, [names.join(", "), character.edition === "2024" && background.abilities && `Ability scores: ${background.abilities.map(ability => ABILITY_NAMES[ability]).join(", ")}`].filter(Boolean).join(" · ")),
            feat && choiceRow(`origin:${background.ref}:feat`, { name: `Feat: ${feat.name}`, desc: feat.desc, choices: take(`background:${background.key}:feat`) }),
            background.feature && choiceRow(`origin:${background.ref}:feature`, { ...background.feature, choices: [] })),
        h("button", { class: "small-button", onclick: () => openEditor("backgrounds", null, id => update(target => {
            target.background = `custom:${id}`;
        })) }, "+ Make your own background"),
        // Languages, and whatever doesn't belong to a trait
        left.map(choiceCard)
    ];
}

/*
 * =========================================================
 * ABILITY SCORES
 * =========================================================
 */

function abilitiesTab() {
    const { character, sheet } = store;
    const { scores } = character;
    const { background } = sheet;
    const spent = ABILITIES.reduce((sum, ability) => sum + (POINT_COSTS[scores[ability]] ?? 0), 0);

    const setScores = values => update(target => ABILITIES.forEach((ability, index) => {
        target.scores[ability] = values[index];
    }));

    const setScore = (ability, value) => update(target => {
        target.scores[ability] = value;
    });

    const control = ability => {
        const score = scores[ability];

        if (scoreMode === "points") {
            const cost = (POINT_COSTS[score + 1] ?? Infinity) - POINT_COSTS[score];

            return h("div", { class: "stepper" },
                h("button", { "aria-label": `Lower ${ABILITY_NAMES[ability]}`, disabled: score <= 8, onclick: () => setScore(ability, score - 1) }, "−"),
                h("strong", {}, score),
                h("button", { "aria-label": `Raise ${ABILITY_NAMES[ability]}`, disabled: score >= 15 || spent + cost > POINTS, onclick: () => setScore(ability, score + 1) }, "+"));
        }

        if (scoreMode === "assign") {
            // Picking a score swaps it with whoever has it
            return h("select", { class: "modal-input", "aria-label": ABILITY_NAMES[ability], value: ability, onchange: event => update(target => {
                const other = event.target.value;

                [target.scores[ability], target.scores[other]] = [target.scores[other], target.scores[ability]];
            }) }, [...ABILITIES].sort((a, b) => scores[b] - scores[a]).map(other => h("option", { value: other }, other === ability ? score : `${scores[other]} (swap with ${other.toUpperCase()})`)));
        }

        return numberInput({ value: score, min: 1, max: 30, label: ABILITY_NAMES[ability], onvalue: value => setScore(ability, value) });
    };

    const pickMode = (mode, text, onclick) => h("button", { class: scoreMode === mode ? "active" : "", onclick: () => {
        scoreMode = mode;
        onclick?.();
        popup.refresh();
    } }, text);

    // The class's most important abilities first
    const inOrder = values => {
        const first = [...new Set([...(MULTICLASS_NEEDS[character.classes[0].key]), "con", "dex", "wis", "str", "int", "cha"])];

        return ABILITIES.map(ability => values[first.indexOf(ability)]);
    };

    const rollScores = async () => {
        const sets = await rollDiceSets(Array(6).fill("4d6").join("+"));
        const rolls = sets?.flat() ?? [];

        if (rolls.length !== 24) {
            return;
        }

        const values = Array.from({ length: 6 }, (_, index) => {
            const four = rolls.slice(index * 4, index * 4 + 4);

            return four.reduce((sum, value) => sum + value, 0) - Math.min(...four);
        }).sort((a, b) => b - a);

        scoreMode = "assign";
        setScores(inOrder(values));
        toast(`Rolled ${values.join(", ")}`);
    };

    return [
        h("div", { class: "segmented" },
            pickMode("manual", "Type them in"),
            pickMode("assign", "Standard array", () => setScores(inOrder(STANDARD_ARRAY))),
            pickMode("points", "Point buy", () => ABILITIES.some(ability => !(scores[ability] in POINT_COSTS)) || spent > POINTS ? setScores([8, 8, 8, 8, 8, 8]) : null),
            h("button", { onclick: rollScores }, "Roll 4d6, drop lowest")),
        scoreMode === "points" && h("p", { class: "counter" }, "Points left ", h("strong", {}, POINTS - spent)),
        h("div", { class: "score-table" },
            ABILITIES.map(ability => h("div", { class: "score-row" },
                h("strong", {}, ABILITY_NAMES[ability]),
                control(ability),
                h("span", { class: "result-label" }, sheet.scores[ability] !== scores[ability] ? `${signed(sheet.scores[ability] - scores[ability])} from the rest` : ""),
                h("span", { class: "score-total" }, sheet.scores[ability], h("small", {}, ` (${signed(sheet.mods[ability])})`))))),
        h("p", { class: "result-label" }, character.edition === "2024"
            ? background ? "Your background raises these: choose which below." : "Your background raises these: choose one under Origin first."
            : `Your ${SPECIES_WORD[2014].toLowerCase()} raises these.`),
        sheet.choices.filter(choice => tabOf(choice) === "abilities").map(choiceCard)
    ];
}

/*
 * =========================================================
 * CHOICES
 * =========================================================
 */

const SEARCH_FROM = 16; // options before a search box appears

function choiceCard(choice) {
    const { character, sheet } = store;
    const picks = picksOf(character, choice);
    const full = picks.length >= choice.pick;
    const search = searches[choice.id] ?? "";

    const set = values => update(target => {
        target.picks[choice.id] = values;
    });

    const toggle = value => {
        const count = picks.filter(pick => pick === value).length;
        const others = picks.filter(pick => pick !== value);

        if (count > 0 && (count >= (choice.repeat ?? 1) || full)) {
            set(others);
        } else if (!full) {
            set([...picks, value]);
        } else if (choice.pick === 1) {
            set([value]);
        }
    };

    // Skills you already have from somewhere else
    const known = choice.kind === "skill" ? new Set(sheet.skills.filter(skill => skill.proficient && !picks.includes(skill.key)).map(skill => skill.key))
        : choice.kind === "expertise" ? new Set(sheet.choices.filter(other => other.kind === "expertise" && other !== choice).flatMap(other => picksOf(character, other)))
            : new Set();

    const shown = choice.options.filter(option => picks.includes(option.value) || option.name.toLowerCase().includes(search.toLowerCase().trim()));
    const described = picks.length ? [...new Set(picks)].map(value => choice.options.find(option => option.value === value)).filter(option => option?.desc && !["skill", "expertise"].includes(choice.kind)) : [];

    return h("section", { class: `choice ${full ? "done" : ""}`.trim() },
        h("header", {}, h("strong", {}, choice.name), h("span", { class: "row-notes" }, choice.source), h("span", { class: full ? "counter done" : "counter" }, `${picks.length}/${choice.pick}`)),
        choice.options.length > SEARCH_FROM && h("input", { class: "modal-input", type: "search", placeholder: "Search…", "aria-label": `Search ${choice.name}`, value: search, oninput: event => {
            searches[choice.id] = event.target.value;
            popup.refresh();
        } }),
        h("div", { class: "chips" }, shown.map(option => {
            const count = picks.filter(pick => pick === option.value).length;

            return h("button", {
                class: count ? "chip active" : "chip", "aria-pressed": String(count > 0), title: option.desc ? option.desc.replace(/\*+/g, "").slice(0, 400) : null,
                disabled: count === 0 && (known.has(option.value) || (full && choice.pick > 1)),
                onclick: () => toggle(option.value)
            }, choice.kind === "boost" && count ? `${option.name} +${count}` : option.name, option.legacy && h("small", {}, yearNote(option.value.split(":")[0], character.edition)), known.has(option.value) && h("small", {}, " ✓"));
        })),
        described.filter(option => option.value !== ASI).map(option => disclosure(`choice:${choice.id}:${option.value}`, option.name, () => ruleText(option.desc))));
}

/*
 * =========================================================
 * STARTING EQUIPMENT
 * =========================================================
 */

function equipmentSource(key, rule) {
    const { equipment } = rule;
    const picks = equipmentPicks[key] ??= [];

    const optionText = option => [
        ...(option.items ?? []).map(item => item.count > 1 ? `${item.count} ${item.name}` : item.name),
        ...(option.choices ?? []).map(choice => choice.name),
        option.gold > 0 && `${option.gold} GP`
    ].filter(Boolean).join(", ");

    return h("section", { class: "class-card" },
        h("h3", {}, rule.name),
        (equipment.items?.length > 0 || equipment.gold > 0) && h("p", {}, "You get ", optionText(equipment)),
        (equipment.sets ?? []).map((set, index) => {
            const pick = picks[index] ??= { option: 0, choices: [] };

            return h("div", { class: "equipment-set" }, set.options.map((option, number) => h("div", {},
                h("label", { class: "check-field" },
                    h("input", { type: "radio", name: `${key}:${index}`, checked: pick.option === number, onchange: () => {
                        picks[index] = { option: number, choices: [] };
                        popup.refresh();
                    } }),
                    h("span", {}, optionText(option))),
                pick.option === number && (option.choices ?? []).map((choice, choiceIndex) => {
                    const items = itemsIn(choice.category, rule.year);
                    const chosen = pick.choices[choiceIndex] ??= Array(choice.pick ?? 1).fill(items[0]?.ref);

                    return chosen.map((ref, slot) => h("select", { class: "modal-input", "aria-label": choice.name, value: ref, onchange: event => {
                        chosen[slot] = event.target.value;
                    } }, items.map(item => h("option", { value: item.ref }, item.name))));
                }))));
        }),
        h("button", { class: "primary", onclick: () => {
            update(character => takeEquipment(character, equipment, rule.year, picks));
            toast(`Added ${rule.name} equipment to your inventory`);
        } }, "Add to inventory"));
}

function equipmentTab() {
    const { classes, background } = store.sheet;
    const { items } = store.character;

    return [
        h("p", { class: "result-label" }, items.length ? `You already have ${items.length} ${items.length === 1 ? "item" : "items"}. Adding starting equipment comes on top of that.` : "Pick what you start with. Weapons and armor are equipped right away."),
        equipmentSource(`class:${classes[0].rule.ref}`, classes[0].rule),
        background?.equipment && equipmentSource(`background:${background.ref}`, background),
        !background && h("p", { class: "result-label" }, "Your background gives equipment too: choose one under Origin.")
    ];
}

/*
 * =========================================================
 * THE WINDOW
 * =========================================================
 */

const CONTENT = { basics, class: classTab, origin: originTab, abilities: abilitiesTab, equipment: equipmentTab };

export function openBuilder(start = "basics") {
    tab = start;
    scoreMode = "manual";
    equipmentPicks = {};

    const go = next => {
        tab = next;
        popup.refresh();
        popup.body.querySelector(".builder-content").scrollTop = 0;
    };

    popup = openPopup({
        id: "builder",
        title: "Edit character",
        className: "wide-popup builder",
        render: close => {
            const { character, sheet } = store;
            const index = TABS.findIndex(([key]) => key === tab);
            const missing = {
                basics: !character.name,
                class: sheet.classes.some(({ entry, rule, subclass }) => entry.level >= subclassLevel(rule) && !subclass),
                origin: !sheet.species || !sheet.background || (sheet.species?.lineages.length > 0 && !character.lineage)
            };
            const openOn = key => sheet.open.filter(choice => tabOf(choice) === key).length;

            return [
                h("nav", { class: "tabs" }, TABS.map(([key, name]) => h("button", { class: key === tab ? "active" : "", "aria-current": key === tab ? "true" : null, onclick: () => go(key) },
                    name, (missing[key] || openOn(key) > 0) && h("span", { class: "badge", title: "Something to do here" }, openOn(key) || "!")))),
                h("div", { class: "builder-content", "data-scroll": `builder-${tab}` }, [CONTENT[tab]()].flat(Infinity).filter(Boolean)),
                h("div", { class: "actions" },
                    index > 0 && h("button", { onclick: () => go(TABS[index - 1][0]) }, "Back"),
                    index < TABS.length - 1 ? h("button", { class: "primary", onclick: () => go(TABS[index + 1][0]) }, "Next") : h("button", { class: "primary", onclick: close }, "Done"))
            ];
        }
    });
}

/*
 * =========================================================
 * THE LIST OF CHARACTERS
 * =========================================================
 */

function download(character) {
    // Its custom species and so on go along, so it works on another computer
    downloadJson(character.name || "character", { format: "dnd-table-character", character, custom: customOf(character, getCustom()) });
}

function importCharacter(data) {
    const character = readCharacter(data?.character ?? data);

    if (!character || !character.classes.every(entry => get("classes", `${character.edition}:${entry.key}`))) {
        toast("That file isn't a character from this site");

        return;
    }

    const custom = readCustom(data.custom);

    if (countCustom(custom)) {
        addCustom(custom, false);
    }

    // A copy, next to the original if that's still here
    character.id = newCharacter().id;
    addCharacter(character);
    toast(`Imported ${character.name || "the character"}`);
}

export function openCharacters() {
    openPopup({
        id: "characters",
        title: "Characters",
        render: close => [
            store.characters.map(character => {
                const sheet = character === store.character ? store.sheet : sheetOf(character);
                const name = character.name || "Unnamed character";

                return h("div", { class: `table-row ${character === store.character ? "active" : ""}`.trim() },
                    h("div", { class: "row-name" }, h("strong", {}, name), h("div", { class: "row-notes" }, [sheet.species?.name, sheet.summary, character.edition === "2014" ? "2014 rules" : "2024 rules"].filter(Boolean).join(" · "))),
                    h("div", { class: "row-dice" },
                        h("button", { class: "primary", onclick: () => {
                            openCharacter(character.id);
                            close();
                        } }, "Open"),
                        h("button", { title: "Download as a file", onclick: () => download(character) }, "Export"),
                        h("button", { class: "danger", onclick: () => confirm(`Delete ${name}? This can't be undone.`) && deleteCharacter(character.id) }, "Delete")));
            }),
            h("p", { class: "result-label" }, "Characters are saved in this browser only. Export one to keep a copy or move it to another device."),
            h("div", { class: "button-pair" },
                h("button", { class: "primary", onclick: () => {
                    close();
                    addCharacter();
                    openBuilder();
                } }, "New character"),
                h("button", { onclick: () => openJson(importCharacter) }, "Import"),
                h("button", { onclick: openCustomContent }, "Custom content"))
        ]
    });
}
