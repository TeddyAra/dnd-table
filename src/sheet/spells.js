import { store, update } from "../store.js";
import { get, list, yearsOf } from "../rules/rules.js";
import { spellDice, normalizeDice, canLearn, FREE_CASTS } from "../rules/sheet.js";
import { slotOptions, castSpell } from "../rules/play.js";
import { h, openPopup, ruleText, signed, tag, legacyTag, useBoxes, toast } from "./ui.js";
import { rollD20, rollAmount } from "./rolls.js";

/*
 * The Spells tab: what you can cast, your slots, and choosing spells from your
 * class's list. A "source" is where a spell comes from: { name, dc, attack, mod, ... }
 */

const LEVELS = ["Cantrips", ...Array.from({ length: 9 }, (_, index) => `Level ${index + 1}`)];
const SHORT_TIMES = [[/^(1 )?action/i, "Action"], [/^(1 )?bonus action/i, "Bonus"], [/^(1 )?reaction/i, "Reaction"]];

const shortTime = time => SHORT_TIMES.find(([pattern]) => pattern.test(time))?.[1] ?? time;
const levelName = spell => spell.level === 0 ? `${spell.school} cantrip` : `Level ${spell.level} ${spell.school}`;

/* Some spells hit several times: how often, with this slot */
function hitsOf(spell, slot) {
    return {
        "eldritch-blast": [1, 5, 11, 17].filter(level => store.sheet.level >= level).length,
        "scorching-ray": 1 + slot
    }[spell.key] ?? 1;
}

/* The dice of one hit. Eldritch Blast makes more beams instead of a bigger one, and Agonizing Blast adds to each */
function diceOf(spell, slot, source) {
    if (spell.key === "magic-missile") {
        return `${slot + 2}d4+${slot + 2}`; // all the darts together
    }

    if (spell.key === "scorching-ray") {
        return "2d6";
    }

    if (spell.key === "eldritch-blast") {
        const agonizing = [...store.sheet.picked].some(value => String(value).endsWith("agonizing-blast"));

        return normalizeDice(`1d10+${agonizing ? source.mod : 0}`);
    }

    return spellDice(spell, slot, store.sheet.level, source.mod);
}

const timesText = (spell, slot) => hitsOf(spell, slot) > 1 ? ` ×${hitsOf(spell, slot)}` : "";

/* Every spell you can cast now: [{ spell, source, always }] */
function castable() {
    const { sheet } = store;
    const spells = [];

    for (const caster of sheet.casters) {
        const add = always => ref => spells.push({ spell: get("spells", ref), source: caster, always, resource: FREE_CASTS[ref.split(":")[1]], slots: true });

        caster.cantrips.forEach(add(false));
        caster.always.forEach(add(true));
        caster.prepared.forEach(add(false));
    }

    for (const entry of sheet.speciesSpells) {
        spells.push({ spell: entry.spell, source: { name: entry.source, dc: entry.dc, attack: entry.attack, mod: entry.mod, ability: entry.ability }, always: true, resource: entry.resource, slots: entry.slots });
    }

    return spells.sort((a, b) => a.spell.level - b.spell.level || a.spell.name.localeCompare(b.spell.name));
}

/* The free use that comes with a spell: { key, left }, or null. */
function freeUse(entry) {
    const resource = entry.spell.level > 0 && store.sheet.resources.find(other => other.key === entry.resource);

    return resource ? { key: resource.key, left: resource.max - (store.character.resourcesUsed[resource.key] ?? 0) } : null;
}

const rollSpellDamage = (entry, slot, critical = false) => {
    const { spell, source } = entry;

    return rollAmount({
        title: spell.name, dice: diceOf(spell, slot, source), type: spell.dice.type, critical, heals: spell.dice.heals,
        rows: spell.save ? [[`${spell.save.toUpperCase()} save`, `DC ${source.dc}${spell.half ? ", half on a success" : ""}`]] : []
    });
};

const rollSpellAttack = (entry, slot) => rollD20({
    title: entry.spell.name, bonus: entry.source.attack, kind: "attack", ability: entry.source.ability,
    actions: critical => entry.spell.dice ? [{ label: critical ? "Critical damage" : "Damage", primary: true, onclick: () => rollSpellDamage(entry, slot, critical) }] : []
});

/*
 * =========================================================
 * ONE SPELL
 * =========================================================
 */

export function spellFacts(spell) {
    return [
        h("p", { class: "result-label" }, `${levelName(spell)}${spell.classes.length ? ` · ${spell.classes.map(key => key[0].toUpperCase() + key.slice(1)).join(", ")}` : ""}`),
        h("dl", { class: "spell-facts" },
            [["Casting time", spell.time + (spell.ritual ? " or ritual" : "")], ["Range", spell.range], ["Components", spell.components + (spell.material ? ` (${spell.material.replace(/\.$/, "")})` : "")], ["Duration", (spell.concentration && !/concentration/i.test(spell.duration) ? "Concentration, " : "") + spell.duration]]
                .map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value)))),
        ruleText([spell.trigger && !spell.time.includes(spell.trigger) && `*${spell.trigger}*`, spell.desc].filter(Boolean).join("\n\n")),
        spell.higher && ruleText(`**${spell.level === 0 ? "Cantrip Upgrade" : "At Higher Levels"}.** ${spell.higher}`)
    ];
}

/* The window to cast a spell from: pick a slot, cast, and roll. */
function openSpell(entry) {
    const { spell, source } = entry;
    let chosen = null;

    const popup = openPopup({
        id: "spell",
        title: spell.name,
        className: "spell-popup",
        render: () => {
            const { character, sheet } = store;
            const slots = spell.level > 0 && entry.slots ? slotOptions(character, sheet, spell) : [];
            const sameSlot = slot => chosen && slot.level === chosen.level && slot.pact === chosen.pact;
            const slot = slots.find(sameSlot) ?? slots.find(option => option.left > 0) ?? slots[0] ?? null;
            const level = slot?.level ?? spell.level;
            const free = freeUse(entry);
            const concentrating = spell.concentration && sheet.concentration && sheet.concentration.ref !== spell.ref;

            const cast = (paid, note, use = null) => {
                update(target => {
                    castSpell(target, spell, paid);

                    if (use) {
                        target.resourcesUsed[use.key] = (target.resourcesUsed[use.key] ?? 0) + 1;
                    }
                });
                toast(`You cast ${spell.name}${note}`);
            };

            return [
                spellFacts(spell),
                slots.length > 0 && h("div", { class: "slot-picker" },
                    h("span", { class: "result-label" }, "Slot"),
                    slots.map(option => h("button", {
                        class: option === slot ? "primary" : "", "aria-pressed": String(option === slot), title: `${option.left} of ${option.max} left`, disabled: option.left <= 0,
                        onclick: () => {
                            chosen = option;
                            popup.refresh();
                        }
                    }, `${option.pact ? "Pact " : ""}${option.level}`, h("small", {}, ` (${option.left})`)))),
                concentrating && h("p", { class: "warning" }, `Casting this ends your concentration on ${sheet.concentration.name}.`),
                spell.save && h("p", {}, h("strong", {}, `DC ${source.dc} ${spell.save.toUpperCase()} save`), spell.half && ", half on a success"),
                h("div", { class: "button-pair spell-buttons" },
                    spell.attack && h("button", { onclick: () => rollSpellAttack(entry, level) }, `Attack ${signed(source.attack)}`),
                    spell.dice && h("button", { onclick: () => rollSpellDamage(entry, level) }, `${spell.dice.heals ? "Healing" : "Damage"} ${diceOf(spell, level, source)}${timesText(spell, level)}`),
                    slot && h("button", { class: "primary", disabled: slot.left <= 0, onclick: () => cast(slot, ` with a level ${slot.level} slot`) }, slot.left > 0 ? "Cast" : "No slots left"),
                    free && h("button", { class: slot ? "" : "primary", disabled: free.left <= 0, onclick: () => cast(null, " without a slot", free) }, free.left > 0 ? "Cast for free" : "Free use spent"),
                    spell.level === 0 && spell.concentration && h("button", { class: "primary", onclick: () => cast(null, "") }, "Cast"),
                    spell.ritual && source.key && h("button", { onclick: () => cast(null, " as a ritual"), title: "Takes 10 minutes longer, but no slot" }, "Ritual"))
            ];
        }
    });
}

/*
 * =========================================================
 * THE TAB
 * =========================================================
 */

function spellRow(entry) {
    const { spell, source, always } = entry;
    const slot = spell.level > 0 && store.sheet.pact && source.key === "warlock" ? store.sheet.pact.level : spell.level;
    const dice = spell.dice && diceOf(spell, slot, source);

    return h("div", { class: "table-row spell-row" },
        h("div", { class: "row-name" },
            h("button", { class: "link-button", title: "Read and cast", onclick: () => openSpell(entry) }, spell.name),
            h("div", { class: "row-notes" },
                [shortTime(spell.time), spell.range, store.sheet.casters.length > 1 || !source.key ? source.name : null].filter(Boolean).join(" · "),
                spell.concentration && tag("C", "Concentration"),
                spell.ritual && tag("R", "Ritual"),
                always && source.key && tag("Always", "Always prepared"),
                legacyTag(spell, store.character.edition))),
        h("div", { class: "row-dice" },
            spell.save && h("span", { class: "save-dc", title: "Saving throw" }, `${spell.save.toUpperCase()} ${source.dc}`),
            spell.attack && h("button", { class: "roll-chip", title: "Roll to hit", onclick: () => rollSpellAttack(entry, slot) }, signed(source.attack)),
            dice && h("button", { class: "roll-chip", title: spell.dice.heals ? "Roll healing" : `Roll damage (${spell.dice.type ?? ""})`, onclick: () => rollSpellDamage(entry, slot) }, dice, timesText(spell, slot)),
            h("button", { class: "cast-button", onclick: () => openSpell(entry) }, spell.level === 0 ? "View" : "Cast")));
}

function slotBoxes(level) {
    const { character, sheet } = store;
    const max = level > 0 ? sheet.slots[level - 1] : 0;
    const pact = sheet.pact?.level === level ? sheet.pact : null;

    return [
        max > 0 && useBoxes(Math.min(max, character.slotsUsed[level] ?? 0), max, `level ${level} slot`, value => update(target => {
            target.slotsUsed[level] = value;
        })),
        pact && h("span", { class: "pact-slots" }, "Pact ", useBoxes(Math.min(pact.count, character.pactUsed), pact.count, "pact slot", value => update(target => {
            target.pactUsed = value;
        })))
    ];
}

export const hasSpells = () => store.sheet.casters.length > 0 || store.sheet.speciesSpells.length > 0;

export function renderSpells() {
    const { sheet } = store;
    const spells = castable();

    return [
        sheet.casters.map(caster => h("section", { class: "block caster" },
            h("h3", {}, caster.name),
            h("div", { class: "caster-stats" },
                h("span", {}, "Save DC ", h("strong", {}, caster.dc)),
                h("span", {}, "Attack ", h("strong", {}, signed(caster.attack))),
                h("span", {}, "Ability ", h("strong", {}, `${caster.ability.toUpperCase()} ${signed(caster.mod)}`))),
            h("button", { class: caster.cantrips.length < caster.maxCantrips || caster.prepared.length < caster.maxSpells ? "primary" : "", onclick: () => openManager(caster.key) },
                caster.known ? "Choose spells" : "Prepare spells",
                ` (${caster.maxCantrips ? `${caster.cantrips.length}/${caster.maxCantrips} cantrips` : ""}${caster.maxCantrips && caster.maxSpells ? ", " : ""}${caster.maxSpells ? `${caster.prepared.length}/${caster.maxSpells} spells` : ""})`))),
        LEVELS.map((name, level) => {
            const found = spells.filter(({ spell }) => spell.level === level);
            const boxes = slotBoxes(level).filter(Boolean);

            return (found.length > 0 || boxes.length > 0) && h("section", { class: "block" },
                h("h3", {}, name, h("span", { class: "heading-slots" }, boxes)),
                found.map(spellRow),
                found.length === 0 && h("p", { class: "result-label" }, "Slots for casting lower spells at a higher level."));
        })
    ];
}

/*
 * =========================================================
 * CHOOSING SPELLS
 * =========================================================
 */

function toggleSpell(key, field, spell) {
    update(character => {
        const chosen = character.spells[key] ??= {};
        const refs = chosen[field] ?? [];

        chosen[field] = refs.includes(spell.ref) ? refs.filter(ref => ref !== spell.ref) : [...refs, spell.ref];

        // A spell out of the book can't stay prepared
        if (field === "book" && !chosen.book.includes(spell.ref)) {
            chosen.prepared = (chosen.prepared ?? []).filter(ref => ref !== spell.ref);
        }
    });
}

export function openManager(key) {
    let search = "";
    let level = null;   // null: all
    let mine = false;

    const popup = openPopup({
        id: "spell-manager",
        title: `${get("classes", `${store.character.edition}:${key}`).name} spells`,
        className: "wide-popup",
        render: close => {
            const { character, sheet } = store;
            const caster = sheet.casters.find(entry => entry.key === key);

            if (!caster) {
                setTimeout(close);

                return [];
            }

            const isMine = spell => [...caster.cantrips, ...caster.prepared, ...caster.book, ...caster.always].includes(spell.ref);
            const all = list("spells", yearsOf(character)).filter(spell => canLearn(caster, spell) || isMine(spell));
            const found = all.filter(spell => (level === null || spell.level === level) && (!mine || isMine(spell)) && spell.name.toLowerCase().includes(search.toLowerCase().trim()))
                .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
            const levels = [...new Set(all.map(spell => spell.level))].sort((a, b) => a - b);
            const word = caster.known ? "Learn" : "Prepare";
            const full = { cantrips: caster.cantrips.length >= caster.maxCantrips, prepared: caster.prepared.length >= caster.maxSpells };

            const counter = (name, count, max) => h("span", { class: count > max ? "counter over" : count === max ? "counter done" : "counter" }, `${name} `, h("strong", {}, `${count}/${max}`));
            const filter = (text, active, onclick) => h("button", { class: active ? "chip active" : "chip", "aria-pressed": String(active), onclick }, text);

            const toggle = (spell, field, on, off, isFull) => {
                const chosen = caster[field].includes(spell.ref);

                return h("button", { class: chosen ? "primary" : "", "aria-pressed": String(chosen), disabled: !chosen && isFull, title: !chosen && isFull ? "You have as many as you can" : null, onclick: () => toggleSpell(key, field, spell) }, chosen ? off : on);
            };

            return [
                h("div", { class: "manager-bar" },
                    caster.maxCantrips > 0 && counter("Cantrips", caster.cantrips.length, caster.maxCantrips),
                    caster.maxSpells > 0 && counter(caster.known ? "Known" : "Prepared", caster.prepared.length, caster.maxSpells),
                    caster.usesBook && h("span", { class: "counter", title: "6 at level 1 and 2 more each level, plus any you copy" }, "In your book ", h("strong", {}, caster.book.length), ` (${caster.bookSize} from levels)`),
                    h("input", { class: "modal-input", type: "search", placeholder: "Search spells…", "aria-label": "Search spells", value: search, autofocus: true, oninput: event => {
                        search = event.target.value;
                        popup.refresh();
                    } })),
                h("div", { class: "chips" },
                    filter("All", level === null && !mine, () => {
                        level = null;
                        mine = false;
                        popup.refresh();
                    }),
                    filter("Mine", mine, () => {
                        mine = !mine;
                        popup.refresh();
                    }),
                    levels.map(value => filter(value === 0 ? "Cantrips" : `Level ${value}`, level === value, () => {
                        level = level === value ? null : value;
                        popup.refresh();
                    }))),
                h("div", { class: "manager-list", "data-scroll": "spells" },
                    found.map(spell => h("div", { class: "table-row" },
                        h("div", { class: "row-name" },
                            h("button", { class: "link-button", onclick: () => openPopup({ id: "spell-info", title: spell.name, className: "spell-popup", render: () => spellFacts(spell) }) }, spell.name),
                            h("div", { class: "row-notes" }, [spell.level === 0 ? "Cantrip" : `Level ${spell.level}`, spell.school, shortTime(spell.time)].join(" · "),
                                spell.concentration && tag("C", "Concentration"), spell.ritual && tag("R", "Ritual"), legacyTag(spell, character.edition))),
                        h("div", { class: "row-dice" },
                            caster.always.includes(spell.ref)
                                ? tag("Always prepared", null, "accent")
                                : spell.level === 0
                                    ? toggle(spell, "cantrips", "Learn", "Known", full.cantrips)
                                    : [caster.usesBook && toggle(spell, "book", "Add to book", "In book", false),
                                        (!caster.usesBook || caster.book.includes(spell.ref)) && toggle(spell, "prepared", word, caster.known ? "Known" : "Prepared", full.prepared)]))),
                    found.length === 0 && h("p", { class: "result-label" }, "No spells found."))
            ];
        }
    });
}
