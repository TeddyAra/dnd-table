import { $ } from "./dom.js";
import { ABILITY_NAMES } from "./rules/rules.js";
import { loadRules } from "./rules/load.js";
import { startCustom } from "./customStore.js";
import { store, startStore, onChange, update } from "./store.js";
import { h, replaceContent, signed, tag } from "./sheet/ui.js";
import { rollD20 } from "./sheet/rolls.js";
import { startVitals } from "./sheet/vitals.js";
import { renderActions, renderFeatures } from "./sheet/actions.js";
import { renderSpells, hasSpells } from "./sheet/spells.js";
import { renderInventory } from "./sheet/inventory.js";
import { openBuilder, openCharacters, tabOf } from "./sheet/builder.js";
import "./dicePanel.js";
import "./diceSettings.js";
import "./overlays.js";

/* The character page: the sheet on the right, and what to do with the buttons at the top. */

const TAB_KEY = "dndTable:tab";

const TABS = {
    actions: ["Actions", renderActions],
    spells: ["Spells", renderSpells],
    inventory: ["Inventory", renderInventory],
    features: ["Features", renderFeatures],
    notes: ["Notes", renderNotes]
};

let tab = "actions";

try {
    tab = localStorage.getItem(TAB_KEY) ?? tab;
} catch {
    // Not remembered
}

function openTab(name) {
    tab = name;

    try {
        localStorage.setItem(TAB_KEY, name);
    } catch {
        // Not remembered
    }

    render();
}

function renderNotes() {
    return h("section", { class: "block" },
        h("h3", {}, "Notes"),
        h("textarea", {
            class: "modal-input notes", "aria-label": "Notes", placeholder: "Backstory, allies, things to remember…", value: store.character.notes,
            // Saved while typing, without a redraw to get in the way
            onchange: event => update(character => {
                character.notes = event.target.value;
            })
        }));
}

function header() {
    const { character, sheet } = store;

    return h("header", { class: "sheet-header" },
        h("div", {},
            h("h1", {}, character.name || "New character"),
            h("div", { class: "result-label" }, [sheet.lineage?.name ?? sheet.species?.name, sheet.summary, sheet.background?.name].filter(Boolean).join(" · "), " ", tag(character.edition === "2014" ? "Legacy (2014)" : "2024", "The rules this character uses"))),
        h("div", { class: "header-buttons" },
            sheet.open.length > 0 && h("button", { class: "primary", onclick: () => openBuilder(tabOf(sheet.open[0])) }, `${sheet.open.length} ${sheet.open.length === 1 ? "choice" : "choices"} to make`),
            h("button", { onclick: () => openBuilder() }, "Edit character"),
            h("button", { onclick: openCharacters }, "Characters")),
        store.saveFailed && h("p", { class: "warning" }, "This browser isn't saving your character. Export it from Characters to keep it."));
}

function abilities() {
    const { sheet } = store;

    return h("div", { class: "abilities" }, Object.entries(ABILITY_NAMES).map(([ability, name]) => {
        const save = sheet.saves.find(entry => entry.ability === ability);

        return h("div", { class: "ability" },
            h("button", { class: "ability-check", title: `Roll a ${name} check`, onclick: () => rollD20({ title: `${name} check`, bonus: sheet.checks[ability], kind: "check", ability }) },
                h("span", { class: "ability-name" }, name),
                h("strong", {}, signed(sheet.mods[ability])),
                h("span", { class: "ability-score" }, sheet.scores[ability])),
            h("button", { class: `ability-save ${save.proficient ? "proficient" : ""}`.trim(), title: `Roll a ${name} saving throw${save.proficient ? " (proficient)" : ""}`, onclick: () => rollD20({ title: `${name} save`, bonus: save.bonus, kind: "save", ability }) },
                h("span", {}, "Save"), h("strong", {}, signed(save.bonus))));
    }));
}

function skills() {
    const { sheet } = store;
    const talented = sheet.features.has("Reliable Talent");

    return h("section", { class: "block skills" },
        h("h3", {}, "Skills"),
        sheet.skills.map(skill => h("button", {
            class: "skill", title: skill.desc,
            onclick: () => rollD20({ title: skill.name, bonus: skill.bonus, kind: "check", ability: skill.ability, skill: skill.key, minimum: talented && skill.proficient ? 10 : 1 })
        },
            h("span", { class: `skill-dot ${skill.expertise ? "expertise" : skill.proficient ? "proficient" : ""}`.trim(), title: skill.expertise ? "Expertise" : skill.proficient ? "Proficient" : null }),
            h("span", { class: "skill-name" }, skill.name, h("small", {}, ` ${skill.ability.toUpperCase()}`)),
            h("strong", {}, signed(skill.bonus)))),
        h("div", { class: "passives" }, Object.entries(sheet.passives).map(([name, value]) => h("div", {}, h("span", {}, `Passive ${name}`), h("strong", {}, value)))));
}

function render() {
    const tabs = Object.keys(TABS).filter(name => name !== "spells" || hasSpells());
    const shown = tabs.includes(tab) ? tab : "actions";

    replaceContent($("sheet"), [
        header(),
        abilities(),
        h("div", { class: "sheet-columns" },
            skills(),
            h("div", { class: "sheet-main" },
                h("nav", { class: "tabs" }, tabs.map(name => h("button", { class: name === shown ? "active" : "", "aria-current": name === shown ? "true" : null, onclick: () => openTab(name) }, TABS[name][0]))),
                h("div", { class: "tab-content" }, [TABS[shown][1]()].flat(Infinity).filter(Boolean))))
    ]);

    document.title = store.character.name ? `${store.character.name} · D&D Table` : "D&D Table";
}

$("characterButton").addEventListener("click", openCharacters);
$("inventoryButton").addEventListener("click", () => openTab("inventory"));
$("mapButton").addEventListener("click", () => window.open("./map.html", "dnd-table-map"));

loadRules().then(() => {
    startCustom();
    startStore();
    onChange(render);
    startVitals();
    render();
    document.body.classList.remove("loading");

    if (!store.character.name && !store.character.species) {
        openBuilder();
    }
}).catch(error => {
    console.error("Couldn't start:", error);
    $("sheet").replaceChildren(h("p", { class: "loading-text" }, "The rules couldn't be loaded. Check your connection and reload the page."));
});
