import { store, update } from "../store.js";
import { get } from "../rules/rules.js";
import { h, signed, tag, useBoxes, disclosure, ruleText, numberInput } from "./ui.js";
import { rollD20, rollAmount } from "./rolls.js";
import { applyHp } from "./vitals.js";

/* The Actions tab: attacks, extra damage, and everything with a number of uses. */

const attackActions = attack => critical => [
    { label: critical ? "Critical damage" : "Damage", primary: true, onclick: () => damage(attack, critical) }
];

const damage = (attack, critical = false, dice = attack.damage) => rollAmount({ title: `${attack.name} damage`, dice, type: attack.type, critical });

function attackRow(attack) {
    const mastery = attack.mastery && get("masteries", `2024:${attack.mastery}`);

    return h("div", { class: "table-row attack-row" },
        h("div", { class: "row-name" },
            h("strong", {}, attack.name),
            h("div", { class: "row-notes" },
                [attack.range, ...attack.properties.filter(property => property !== "monk").map(property => get("properties", `${store.character.edition}:${property}`)?.name ?? property)].join(" · "),
                mastery && tag(mastery.name, mastery.desc, "accent"),
                !attack.proficient && tag("Not proficient", "Your proficiency bonus doesn't count"))),
        h("button", {
            class: "roll-chip", title: "Roll to hit",
            onclick: () => rollD20({ title: attack.name, bonus: attack.toHit, kind: "attack", ability: attack.ability, critical: attack.critical, actions: attackActions(attack) })
        }, signed(attack.toHit)),
        h("div", { class: "row-dice" },
            h("button", { class: "roll-chip", title: `Roll damage (${attack.type})`, onclick: () => damage(attack) }, attack.damage),
            attack.versatile && h("button", { class: "roll-chip", title: "Roll damage with two hands", onclick: () => damage(attack, false, attack.versatile) }, `${attack.versatile} two-handed`)));
}

function extraRow(extra) {
    const roll = critical => rollAmount({ title: extra.name, dice: extra.dice, critical });

    return h("div", { class: "table-row" },
        h("div", { class: "row-name" }, h("strong", {}, extra.name), h("div", { class: "row-notes" }, extra.note)),
        h("div", { class: "row-dice" },
            /d/.test(extra.dice)
                ? [h("button", { class: "roll-chip", onclick: () => roll(false) }, extra.dice), h("button", { class: "roll-chip", title: "Double dice for a critical hit", onclick: () => roll(true) }, "Critical")]
                : h("strong", {}, `+${extra.dice}`)));
}

export function setUsed(key, value, max) {
    update(character => {
        character.resourcesUsed[key] = Math.min(max, Math.max(0, value));
    });
}

/* Lay on Hands: spend any number of points at once */
function poolControls(resource, used) {
    const left = resource.max - used;

    return h("div", { class: "pool" },
        h("strong", {}, `${left} / ${resource.max}`),
        numberInput({ value: null, min: 1, max: Math.max(1, left), label: `Spend points of ${resource.name}`, placeholder: "Spend", empty: true, onvalue: value => value && left && setUsed(resource.key, used + value, resource.max) }),
        h("button", { disabled: !used, onclick: () => setUsed(resource.key, 0, resource.max) }, "Refill"));
}

function resourceRow(resource) {
    const { character } = store;
    const used = Math.min(resource.max, character.resourcesUsed[resource.key] ?? 0);
    const reset = resource.reset === "short" ? "Short or long rest" : resource.regain ? `Long rest, ${resource.regain} back on a short rest` : "Long rest";

    return h("div", { class: "table-row" },
        h("div", { class: "row-name" },
            h("strong", {}, resource.name),
            h("div", { class: "row-notes" }, [resource.source, reset, resource.note].filter(Boolean).join(" · "))),
        h("div", { class: "row-dice" },
            resource.dice && h("button", {
                class: "roll-chip", title: `Roll ${resource.name}`,
                onclick: () => rollAmount({ title: resource.name, dice: resource.dice, heals: resource.heals, temporary: resource.key === "ranger:tireless" })
            }, resource.dice),
            resource.pool || resource.max > 10
                ? resource.pool ? poolControls(resource, used) : h("div", { class: "pool" },
                    h("button", { "aria-label": `Use one of ${resource.name}`, disabled: used >= resource.max, onclick: () => setUsed(resource.key, used + 1, resource.max) }, "−"),
                    h("strong", {}, `${resource.max - used} / ${resource.max}`),
                    h("button", { "aria-label": `Get one of ${resource.name} back`, disabled: used === 0, onclick: () => setUsed(resource.key, used - 1, resource.max) }, "+"))
                : useBoxes(used, resource.max, `use of ${resource.name}`, value => setUsed(resource.key, value, resource.max))));
}

export function renderActions() {
    const { sheet } = store;

    return [
        h("section", { class: "block" },
            h("h3", {}, "Attacks", h("span", { class: "heading-note" }, `${sheet.attacksPerAction} per Attack action`)),
            sheet.attacks.map(attackRow),
            sheet.attacks.length === 1 && h("p", { class: "result-label" }, "Weapons you equip in your inventory appear here."),
            sheet.extraDamage.map(extraRow)),
        sheet.resources.length > 0 && h("section", { class: "block" },
            h("h3", {}, "Limited use"),
            sheet.resources.map(resourceRow)),
        sheet.hp < sheet.maxHp && sheet.resources.some(resource => resource.pool) && h("div", { class: "block-actions" },
            h("button", {
                onclick: () => {
                    const pool = sheet.resources.find(resource => resource.pool);
                    const used = store.character.resourcesUsed[pool.key] ?? 0;
                    const amount = Math.min(pool.max - used, sheet.maxHp - sheet.hp);

                    if (amount > 0) {
                        setUsed(pool.key, used + amount, pool.max);
                        applyHp(amount);
                    }
                }
            }, "Lay on Hands: heal me as far as it goes"))
    ];
}

/*
 * The Features tab: what your class, species, feats and background give you,
 * and everything you're proficient in.
 */
export function renderFeatures() {
    const { character, sheet } = store;

    const row = (key, name, note, desc) => disclosure(`feature:${key}`, [h("strong", {}, name), note && h("span", { class: "row-notes" }, note)], () => ruleText(desc));

    // What was chosen for a feature, e.g. a fighting style
    const chosen = id => sheet.choices.filter(choice => choice.id === id || choice.id.startsWith(`${id}:`))
        .flatMap(choice => (character.picks[choice.id] ?? []).map(value => choice.options.find(option => option.value === value)).filter(Boolean));

    const list = [
        ...sheet.classes.map(({ entry, rule, subclass }) => h("section", { class: "block" },
            h("h3", {}, `${rule.name} ${entry.level}`, subclass && h("span", { class: "heading-note" }, subclass.name)),
            sheet.featureList.filter(found => found.rule === rule).map(({ feature }) => {
                const options = chosen(`class:${rule.key}:${feature.key}`);

                return row(`${rule.ref}:${feature.key}`, feature.name, [`Level ${feature.level}`, options.map(option => option.name).join(", ")].filter(Boolean).join(" · "),
                    [feature.desc, ...options.filter(option => option.desc).map(option => `**${option.name}.** ${option.desc}`)].filter(Boolean).join("\n\n"));
            }))),
        sheet.traits.length > 0 && h("section", { class: "block" },
            h("h3", {}, sheet.species.name, sheet.lineage && h("span", { class: "heading-note" }, sheet.lineage.name)),
            sheet.traits.map(trait => {
                const options = chosen(`species:${sheet.species.key}:${trait.key}`);

                return row(`${sheet.species.ref}:${trait.key}`, trait.name, options.map(option => option.name).join(", "), [trait.desc, ...options.filter(option => option.desc).map(option => `**${option.name}.** ${option.desc}`)].filter(Boolean).join("\n\n"));
            })),
        sheet.feats.length > 0 && h("section", { class: "block" },
            h("h3", {}, "Feats"),
            sheet.feats.map(({ feat, source }, index) => row(`feat:${index}:${feat.ref}`, feat.name, source, feat.desc))),
        sheet.background?.feature && h("section", { class: "block" },
            h("h3", {}, sheet.background.name),
            row(sheet.background.ref, sheet.background.feature.name, "", sheet.background.feature.desc)),
        h("section", { class: "block" },
            h("h3", {}, "Proficiencies"),
            [["Armor", sheet.armorTraining], ["Weapons", sheet.weaponTraining.map(key => get("equipment", `${character.edition}:${key}`)?.name ?? key)], ["Tools", sheet.tools], ["Languages", sheet.languages], ["Senses", sheet.senses]]
                .filter(([, values]) => values.length)
                .map(([name, values]) => h("div", { class: "result-row" }, h("span", { class: "result-label" }, name), h("span", { class: "proficiency-values" }, values.join(", ")))))
    ];

    return list;
}
