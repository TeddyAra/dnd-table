import { store, update } from "../store.js";
import { list, yearsOf } from "../rules/rules.js";
import { addItem, newItem } from "../rules/gear.js";
import { h, openPopup, ruleText, legacyTag, numberInput } from "./ui.js";

/* The Inventory tab: items, coins, what's equipped and attuned. */

const COINS = [["cp", "Copper"], ["sp", "Silver"], ["ep", "Electrum"], ["gp", "Gold"], ["pp", "Platinum"]];
const MAX_ATTUNED = 3;

function describe(rule) {
    if (!rule) {
        return "";
    }

    if (rule.weapon) {
        return [rule.weapon.damage && `${rule.weapon.damage} ${rule.weapon.type}`, rule.weapon.martial ? "Martial weapon" : "Simple weapon"].filter(Boolean).join(" · ");
    }

    if (rule.armor) {
        const { kind, base, dex, maxDex, strength } = rule.armor;

        return kind === "shield" ? `Shield, +${base} AC` : [`AC ${base}${dex ? ` + Dex${maxDex ? ` (max ${maxDex})` : ""}` : ""}`, `${kind[0].toUpperCase()}${kind.slice(1)} armor`, strength && `Str ${strength}`].filter(Boolean).join(" · ");
    }

    return rule.rarity ? [rule.category, rule.rarity].filter(Boolean).join(" · ") : rule.category || "";
}

function itemFacts(rule) {
    return [
        h("p", { class: "result-label" }, [describe(rule), rule.cost, rule.weight && `${rule.weight} lb.`].filter(Boolean).join(" · ")),
        rule.attunement && h("p", { class: "result-label" }, "Needs attunement"),
        rule.desc && ruleText(rule.desc),
        rule.contents && ruleText(`Contains:\n\n${rule.contents.map(item => `- ${item.name}${item.count > 1 ? ` ×${item.count}` : ""}`).join("\n")}`)
    ];
}

const openItem = (rule, name) => openPopup({ id: "item", title: name, className: "spell-popup", render: () => itemFacts(rule) });

const wearable = rule => Boolean(rule && (rule.weapon || rule.armor || rule.rarity));

function itemRow({ item, rule, name, active }) {
    const change = apply => update(character => apply(character.items.find(other => other.id === item.id), character));

    return h("div", { class: `table-row item-row ${active ? "active" : ""}`.trim() },
        h("div", { class: "row-name" },
            rule ? h("button", { class: "link-button", onclick: () => openItem(rule, name) }, name) : h("strong", {}, name),
            h("div", { class: "row-notes" }, describe(rule), rule && legacyTag(rule, store.character.edition))),
        h("div", { class: "row-dice" },
            (rule?.weapon || rule?.armor) && h("select", {
                class: "modal-input bonus-select", "aria-label": `Magic bonus of ${name}`, title: "Magic bonus", value: String(item.bonus ?? 0),
                onchange: event => change(target => {
                    target.bonus = Number(event.target.value);
                })
            }, ["0", "1", "2", "3"].map(value => h("option", { value }, value === "0" ? "No bonus" : `+${value}`))),
            rule?.attunement && h("button", {
                class: item.attuned ? "primary" : "", "aria-pressed": String(Boolean(item.attuned)),
                disabled: !item.attuned && store.sheet.attuned >= MAX_ATTUNED, title: !item.attuned && store.sheet.attuned >= MAX_ATTUNED ? "You can attune to three items" : null,
                onclick: () => change(target => {
                    target.attuned = !target.attuned;
                })
            }, item.attuned ? "Attuned" : "Attune"),
            wearable(rule) && h("button", {
                class: item.equipped ? "primary" : "", "aria-pressed": String(Boolean(item.equipped)),
                onclick: () => change((target, character) => {
                    target.equipped = !target.equipped;

                    // One suit of armor and one shield at a time
                    if (target.equipped && rule.armor) {
                        for (const { item: other, rule: otherRule } of store.sheet.gear) {
                            if (other.id !== target.id && otherRule?.armor && (otherRule.armor.kind === "shield") === (rule.armor.kind === "shield")) {
                                character.items.find(entry => entry.id === other.id).equipped = false;
                            }
                        }
                    }
                })
            }, item.equipped ? "Equipped" : "Equip"),
            numberInput({ value: item.count, min: 1, label: `Number of ${name}`, onvalue: value => change(target => {
                target.count = value;
            }) }),
            h("button", { class: "remove-button", "aria-label": `Remove ${name}`, title: "Remove", onclick: () => update(character => {
                character.items = character.items.filter(other => other.id !== item.id);
            }) }, "×")));
}

function openAddItem() {
    let search = "";
    let kind = "equipment";

    const popup = openPopup({
        id: "add-item",
        title: "Add items",
        className: "wide-popup",
        render: () => {
            const { character } = store;
            const words = search.toLowerCase().trim();
            const found = list(kind, yearsOf(character)).filter(rule => rule.name.toLowerCase().includes(words) || rule.category?.toLowerCase().includes(words));
            const owned = rule => character.items.filter(item => item.ref === rule.ref && item.kind === kind).reduce((sum, item) => sum + item.count, 0);

            const pickKind = (value, text) => h("button", { class: kind === value ? "chip active" : "chip", "aria-pressed": String(kind === value), onclick: () => {
                kind = value;
                popup.refresh();
            } }, text);

            return [
                h("div", { class: "manager-bar" },
                    h("input", { class: "modal-input", type: "search", placeholder: "Search items…", "aria-label": "Search items", value: search, autofocus: true, oninput: event => {
                        search = event.target.value;
                        popup.refresh();
                    } }),
                    pickKind("equipment", "Equipment"), pickKind("magic", "Magic items")),
                h("div", { class: "manager-list", "data-scroll": "items" },
                    found.map(rule => h("div", { class: "table-row" },
                        h("div", { class: "row-name" },
                            h("button", { class: "link-button", onclick: () => openItem(rule, rule.name) }, rule.name),
                            h("div", { class: "row-notes" }, [describe(rule), rule.cost].filter(Boolean).join(" · "), legacyTag(rule, character.edition))),
                        h("div", { class: "row-dice" },
                            owned(rule) > 0 && h("span", { class: "result-label" }, `You have ${owned(rule)}`),
                            h("button", { onclick: () => update(target => addItem(target, rule.ref, 1, kind)) }, "Add")))),
                    words && h("div", { class: "table-row" },
                        h("div", { class: "row-name" }, h("strong", {}, search.trim()), h("div", { class: "row-notes" }, "Something else, like a letter or a key")),
                        h("button", { onclick: () => {
                            update(target => {
                                target.items.push(newItem("", "custom", { name: search.trim().slice(0, 60) }));
                            });
                        } }, "Add as a note")))
            ];
        }
    });
}

export function renderInventory() {
    const { character, sheet } = store;

    return [
        h("section", { class: "block" },
            h("h3", {}, "Coins"),
            h("div", { class: "coins" }, COINS.map(([key, name]) => h("label", {}, h("span", { class: "result-label" }, name),
                numberInput({ value: character.coins[key], label: name, max: 9999999, onvalue: value => update(target => {
                    target.coins[key] = value;
                }) }))))),
        h("section", { class: "block" },
            h("h3", {}, "Items", h("span", { class: "heading-note" }, `${Math.round(sheet.weight * 10) / 10} / ${sheet.carry} lb.${sheet.attuned ? ` · ${sheet.attuned}/${MAX_ATTUNED} attuned` : ""}`)),
            sheet.weight > sheet.carry && h("p", { class: "warning" }, "You're carrying more than you can."),
            sheet.gear.map(itemRow),
            sheet.gear.length === 0 && h("p", { class: "result-label" }, "Nothing yet. Your class's starting equipment is under Edit character."),
            h("div", { class: "block-actions" }, h("button", { class: "primary", onclick: openAddItem }, "Add items")))
    ];
}

