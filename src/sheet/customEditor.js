import { getCustom, saveEntry, deleteEntry, addCustom } from "../customStore.js";
import { ABILITIES, ABILITY_NAMES, SPECIES_WORD, findRule, list } from "../rules/rules.js";
import { FEAT_TYPES, SIZES, countCustom, readCustom, readEntry, readPart } from "../rules/custom.js";
import { store } from "../store.js";
import { h, openPopup, numberInput, toast } from "./ui.js";
import { downloadJson, openJson } from "./files.js";

/* Making your own species, subclasses, backgrounds and feats, and sharing them as a file. */

const FORMAT = "dnd-table-content";

const word = kind => ({ species: SPECIES_WORD[store.character.edition].toLowerCase(), subclasses: "subclass", backgrounds: "background", feats: "feat" })[kind];
const TITLES = { species: "Species and races", subclasses: "Subclasses", backgrounds: "Backgrounds", feats: "Feats" };

const field = (name, control, note = null) => h("label", { class: "field" }, h("span", {}, name), h("div", {}, control, note && h("small", { class: "result-label" }, note)));

// For groups of buttons: a click on the name shouldn't press the first one
const group = (name, control, note = null) => h("div", { class: "field", role: "group", "aria-label": name }, h("span", {}, name), h("div", {}, control, note && h("small", { class: "result-label" }, note)));

const optional = name => name.length ? name : null;

/* The parts of a form that work on the entry being edited. refresh redraws it. */
function controls(refresh) {
    const set = (target, key) => value => {
        target[key] = value;
        refresh();
    };

    const input = (target, key, extra = {}) => h("input", { class: "modal-input", value: target[key], maxlength: 60, oninput: event => {
        target[key] = event.target.value; // no redraw while typing
    }, ...extra });

    const area = (target, key, placeholder) => h("textarea", { class: "modal-input custom-text", placeholder, "aria-label": placeholder, value: target[key], oninput: event => {
        target[key] = event.target.value;
    } });

    const amount = (target, key, label, min, max) => numberInput({ value: target[key], min, max, label, onvalue: set(target, key) });

    const select = (value, options, onpick, label) => h("select", { class: "modal-input", "aria-label": label, value, onchange: event => onpick(event.target.value) }, options.map(([key, name]) => h("option", { value: key }, name)));

    const chips = (target, key, options) => h("div", { class: "chips" }, options.map(([value, name]) => {
        const active = target[key].includes(value);

        return h("button", { class: active ? "chip active" : "chip", "aria-pressed": String(active), onclick: () => set(target, key)(active ? target[key].filter(other => other !== value) : [...target[key], value]) }, name);
    }));

    const uses = target => [
        select(String(target.uses), [["0", "No limit on uses"], ...[1, 2, 3, 4, 5, 6].map(count => [String(count), count === 1 ? "1 use" : `${count} uses`]), ["pb", "Uses equal to proficiency bonus"], ...(target.uses > 6 ? [[String(target.uses), `${target.uses} uses`]] : [])],
            value => set(target, "uses")(value === "pb" ? value : Number(value)), "Number of uses"),
        target.uses !== 0 && select(target.reset, [["long", "Back on a long rest"], ["short", "Back on a short rest"]], set(target, "reset"), "When uses come back")
    ];

    const parts = (target, key, name) => h("section", { class: "custom-list" },
        h("h3", {}, `${name}s`),
        target[key].map((part, index) => h("div", { class: "class-card" },
            h("div", { class: "part-row" },
                input(part, "name", { placeholder: `${name} name`, "aria-label": `${name} name` }),
                h("label", { class: "level-field" }, "Level", amount(part, "level", "Level", 1, 20)),
                h("button", { class: "remove-button", title: "Remove", "aria-label": `Remove ${part.name || name}`, onclick: () => set(target, key)(target[key].filter((_, other) => other !== index)) }, "×")),
            area(part, "desc", "What it does, in your own words"),
            h("div", { class: "part-uses" }, uses(part)))),
        h("button", { onclick: () => set(target, key)([...target[key], readPart({})]) }, `+ Add ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name.toLowerCase()}`));

    const spells = (target, key, note) => {
        const all = new Map();

        for (const spell of [...list("spells", "2024"), ...list("spells", "2014")]) {
            all.has(spell.key) || all.set(spell.key, spell);
        }

        return h("section", { class: "custom-list" },
            h("h3", {}, "Spells"),
            h("p", { class: "result-label" }, note),
            target[key].map((spell, index) => h("div", { class: "part-row" },
                h("strong", {}, findRule("spells", "2024", spell.key)?.name ?? spell.key),
                h("label", { class: "level-field" }, "From level", amount(spell, "level", "From character level", 1, 20)),
                h("button", { class: "remove-button", title: "Remove", "aria-label": "Remove this spell", onclick: () => set(target, key)(target[key].filter((_, other) => other !== index)) }, "×"))),
            select("", [["", "+ Add a spell…"], ...[...all.values()].filter(spell => !target[key].some(other => other.key === spell.key)).sort((a, b) => a.name.localeCompare(b.name)).map(spell => [spell.key, `${spell.name} (${spell.level === 0 ? "cantrip" : `level ${spell.level}`})`])],
                value => value && set(target, key)([...target[key], { key: value, level: 1 }]), "Add a spell"));
    };

    return { set, input, area, amount, select, chips, uses, parts, spells };
}

const skillChoices = () => list("skills", "2024").map(skill => [skill.key, skill.name]);
const abilityChoices = ABILITIES.map(ability => [ability, ABILITY_NAMES[ability]]);

const FORMS = {
    species: (entry, c) => [
        group("Size", c.select(entry.size, SIZES.map(size => [size, size]), c.set(entry, "size"), "Size")),
        field("Speed (ft.)", c.amount(entry, "speed", "Speed", 0, 200)),
        field("Flying speed (ft.)", c.amount(entry, "fly", "Flying speed", 0, 200), "0 if it can't fly"),
        field("Darkvision (ft.)", c.amount(entry, "darkvision", "Darkvision", 0, 300), "0 if it has none"),
        group("Ability bonuses", h("div", { class: "chips" }, abilityChoices.map(([ability, name]) => {
            const bonus = entry.bonuses[ability] ?? 0;

            return h("button", { class: bonus ? "chip active" : "chip", onclick: () => c.set(entry, "bonuses")(Object.fromEntries(Object.entries({ ...entry.bonuses, [ability]: (bonus + 1) % 4 }).filter(([, value]) => value))) }, bonus ? `${name} +${bonus}` : name);
        })), "For 2014 characters. Leave empty to choose +2 and +1 freely. In 2024 the background gives these."),
        group("Skills", c.chips(entry, "skills", skillChoices()), "Always proficient in these"),
        field("Skills to choose", c.amount(entry, "skillPicks", "Skills to choose", 0, 6), "How many more the player picks"),
        c.spells(entry, "spells", "Cantrips can be cast freely, other spells once per long rest or with a spell slot."),
        c.parts(entry, "traits", "Trait")
    ],
    subclasses: (entry, c) => [
        group("Class", c.select(entry.classKey, list("classes", "2024").map(rule => [rule.key, rule.name]), c.set(entry, "classKey"), "Class")),
        c.parts(entry, "features", "Feature"),
        list("classes", "2024").find(rule => rule.key === entry.classKey)?.casting && c.spells(entry, "spells", "Always prepared, from this class level.")
    ],
    backgrounds: (entry, c) => [
        group("Skills", c.chips(entry, "skills", skillChoices())),
        field("Tools", c.input(entry, "tools", { maxlength: 200, placeholder: "Separate them with commas" })),
        group("Ability scores", c.chips(entry, "abilities", abilityChoices), "For 2024 characters: the three it can raise. Leave empty to choose from all."),
        group("Feat", c.select(entry.feat, [["", "Choose any origin feat"], ...list("feats", ["2024", "custom"]).filter(feat => feat.type === "origin").map(feat => [feat.key, feat.name])], c.set(entry, "feat"), "Feat")),
        field("Languages to choose", c.amount(entry, "languages", "Languages to choose", 0, 4), "For 2014 characters"),
        field("Feature name", c.input(entry, "featureName", { placeholder: "Optional" })),
        field("Feature", c.area(entry, "featureDesc", "What it does, in your own words"))
    ],
    feats: (entry, c) => [
        group("Type", c.select(entry.type, Object.entries(FEAT_TYPES), c.set(entry, "type"), "Type")),
        field("From level", c.amount(entry, "level", "From character level", 1, 20)),
        field("Prerequisite", c.input(entry, "prerequisite", { maxlength: 200, placeholder: "Optional" })),
        group("Raises an ability", c.chips(entry, "boost", abilityChoices), "The player raises one of these by 1. Leave empty for none."),
        field("What it does", c.area(entry, "desc", "In your own words")),
        group("Uses", c.uses(entry))
    ]
};

/*
 * Opens the form for an entry, or for a new one.
 * onsaved(id): after saving
 */
export function openEditor(kind, entry = null, onsaved = null, start = {}) {
    const draft = structuredClone(entry ?? readEntry(kind, start));
    const before = JSON.stringify(draft);
    let saved = false;

    const popup = openPopup({
        id: "custom-editor",
        title: entry ? `Edit ${entry.name}` : `New ${word(kind)}`,
        className: "wide-popup",
        beforeclose: () => saved || JSON.stringify(draft) === before || confirm("Close without saving?"),
        render: () => {
            const c = controls(() => popup.refresh());

            return [
                h("div", { class: "builder-content", "data-scroll": "custom-editor" },
                    field("Name", c.input(draft, "name", { autofocus: !draft.name, placeholder: "Name" })),
                    FORMS[kind](draft, c)),
                h("div", { class: "actions" },
                    h("button", { onclick: () => popup.close() }, "Cancel"),
                    h("button", { class: "primary", onclick: () => {
                        if (!draft.name.trim()) {
                            toast("Give it a name first");

                            return;
                        }

                        draft.name = draft.name.trim();
                        saved = true;

                        const stored = saveEntry(kind, draft);

                        popup.close();
                        onsaved?.(draft.id);
                        toast(stored ? `Saved ${draft.name}` : "This browser couldn't save it. Export your custom content to keep it.");
                    } }, "Save"))
            ];
        }
    });
}

/* Everything custom, to edit, delete and share. */
export function openCustomContent() {
    openPopup({
        id: "custom-content",
        title: "Custom content",
        className: "wide-popup",
        render: () => {
            const custom = getCustom();

            return [
                h("div", { class: "builder-content", "data-scroll": "custom" },
                    h("p", { class: "result-label" }, "Saved in this browser only, never on the website. Export it and send the file to your group: everyone who imports it can use it."),
                    Object.keys(TITLES).map(kind => h("section", { class: "block" },
                        h("h3", {}, TITLES[kind], h("button", { class: "small-button", onclick: () => openEditor(kind) }, "+ New")),
                        custom[kind].map(entry => h("div", { class: "table-row" },
                            h("div", { class: "row-name" }, h("strong", {}, optional(entry.name) ?? "Unnamed"),
                                kind === "subclasses" && h("div", { class: "row-notes" }, findRule("classes", "2024", entry.classKey)?.name),
                                kind === "feats" && h("div", { class: "row-notes" }, FEAT_TYPES[entry.type])),
                            h("div", { class: "row-dice" },
                                h("button", { onclick: () => openEditor(kind, entry) }, "Edit"),
                                h("button", { class: "danger", onclick: () => confirm(`Delete ${entry.name}? Characters that use it will lose it.`) && deleteEntry(kind, entry.id) }, "Delete")))),
                        custom[kind].length === 0 && h("p", { class: "result-label" }, "Nothing yet.")))),
                h("div", { class: "actions" },
                    h("button", { onclick: () => openJson(data => {
                        const added = readCustom(data?.format === FORMAT ? data.content : null);
                        const count = countCustom(added);

                        if (count) {
                            addCustom(added, true);
                        }

                        toast(count ? `Imported ${count} custom ${count === 1 ? "thing" : "things"}` : "There's no custom content in that file");
                    }) }, "Import"),
                    h("button", { class: "primary", disabled: countCustom(custom) === 0, onclick: () => downloadJson("dnd-table-custom-content", { format: FORMAT, content: getCustom() }) }, "Export"))
            ];
        }
    });
}
