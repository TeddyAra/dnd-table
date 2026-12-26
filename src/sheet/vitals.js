import { $ } from "../dom.js";
import { store, update, onChange } from "../store.js";
import { list, get, SPECIES_WORD } from "../rules/rules.js";
import { changeHp, deathSave, isDead, isStable, shortRest, longRest, spendHitDie } from "../rules/play.js";
import { h, openPopup, numberInput, ruleText, signed, toast, disclosure } from "./ui.js";
import { rollD20, showRoll, getMode, setMode, onModeChange } from "./rolls.js";
import { rollDice } from "../dice.js";

/* The left column: hit points, death saves, AC, initiative, conditions and resting. */

const MAX_SAVES = 3;

// Conditions that end your concentration
const INCAPACITATING = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"];

/*
 * =========================================================
 * HIT POINTS
 * =========================================================
 */

export function applyHp(amount) {
    const spell = store.sheet.concentration?.name;
    const check = update((character, sheet) => changeHp(character, sheet, amount));

    if (check) {
        askConcentration(spell, check.concentration);
    } else if (spell && !store.character.concentration) {
        toast(`You lost concentration on ${spell}`);
    }
}

function askConcentration(name, dc) {
    openPopup({
        id: "concentration",
        title: "Concentration",
        className: "small-popup",
        render: close => [
            h("p", {}, `You took damage while concentrating on ${name}. Make a DC ${dc} Constitution save to keep it.`),
            h("div", { class: "button-pair" },
                h("button", {
                    class: "primary", onclick: async () => {
                        close();

                        const save = store.sheet.saves.find(entry => entry.ability === "con");
                        const result = await rollD20({
                            title: `Concentration: ${name}`, bonus: save.bonus, kind: "save", ability: "con",
                            describe: total => ({ rows: [[`DC ${dc}`, total >= dc ? "You keep concentrating" : "Concentration lost"]] })
                        });

                        if (result && result.total < dc) {
                            update(character => {
                                character.concentration = null;
                            });
                        }
                    }
                }, "Roll save"),
                h("button", {
                    onclick: () => {
                        close();
                        update(character => {
                            character.concentration = null;
                        });
                    }
                }, "Drop it"))
        ]
    });
}

function openHp() {
    let amount = "";

    openPopup({
        id: "hp",
        title: "Hit Points",
        className: "small-popup",
        render: close => {
            const { character, sheet } = store;
            const input = h("input", { class: "modal-input hp-amount", type: "number", min: 0, step: 1, value: amount, placeholder: "Amount", "aria-label": "Amount", autofocus: true, oninput: event => amount = event.target.value });

            const apply = change => () => {
                const value = Math.abs(parseInt(input.value, 10));

                if (value > 0) {
                    amount = "";
                    close();
                    change(value);
                }
            };

            return [
                h("div", { class: "hp-now" }, h("strong", {}, sheet.hp), ` / ${sheet.maxHp}`, character.tempHp > 0 && ` +${character.tempHp} temporary`),
                input,
                h("div", { class: "button-pair" },
                    h("button", { class: "danger", onclick: apply(value => applyHp(-value)) }, "Damage"),
                    h("button", { class: "primary", onclick: apply(value => applyHp(value)) }, "Heal")),
                h("div", { class: "modal-element" }, h("span", {}, "Temporary HP"),
                    numberInput({ value: character.tempHp, label: "Temporary HP", onvalue: value => update(target => {
                        target.tempHp = value;
                    }) })),
                h("p", { class: "result-label" }, `The average for your level is ${sheet.averageHp}. If you rolled for it, change your maximum under Edit character.`)
            ];
        }
    });
}

/*
 * =========================================================
 * DEATH SAVES
 * =========================================================
 */

function renderSaveBoxes(kind) {
    const count = store.character.deathSaves[kind];
    const label = kind === "successes" ? "success" : "failure";

    document.querySelector(`.death-save-boxes[data-kind="${kind}"]`).replaceChildren(...Array.from({ length: MAX_SAVES }, (_, index) => h("button", {
        class: `death-save-box ${index < count ? "checked" : ""}`.trim(),
        title: index < count ? `Untick this ${label}` : `Tick a ${label}`,
        "aria-label": `${label} ${index + 1}`,
        "aria-pressed": String(index < count),
        onclick: () => update(character => {
            character.deathSaves[kind] = count === index + 1 ? index : index + 1;
        })
    })));
}

async function rollDeathSave() {
    // Exhaustion counts for death saves as well
    await rollD20({
        title: "Death Save", bonus: 0, kind: "save",
        describe: (total, natural) => {
            const result = update((character, sheet) => deathSave(character, sheet, natural === 1 || natural === 20 ? natural : Math.min(19, Math.max(2, total))));

            return { rows: [["Result", result]] };
        }
    });
}

/*
 * =========================================================
 * RESTING
 * =========================================================
 */

function openRest() {
    openPopup({
        id: "rest",
        title: "Rest",
        render: close => {
            const { character, sheet } = store;

            return [
                h("h3", {}, "Hit dice"),
                h("p", { class: "result-label" }, `Spend these on a short rest: each heals its roll ${signed(sheet.mods.con)} (Constitution). You have ${sheet.hp} of ${sheet.maxHp} HP.`),
                sheet.hitDice.map(dice => h("div", { class: "modal-element rest-row" },
                    h("span", {}, `${dice.name}: ${dice.max - dice.used} of ${dice.max} d${dice.die}`),
                    h("button", {
                        disabled: dice.used >= dice.max || sheet.hp >= sheet.maxHp,
                        onclick: async () => {
                            const rolls = await rollDice(`1d${dice.die}`);

                            if (rolls) {
                                const gained = update((target, targetSheet) => spendHitDie(target, targetSheet, dice.key, rolls[0]));

                                toast(`Rolled ${rolls[0]}: you regain ${gained} HP`);
                            }
                        }
                    }, "Spend one"))),
                h("div", { class: "button-pair" },
                    h("button", {
                        onclick: () => {
                            update(shortRest);
                            close();
                            toast("Short rest finished: abilities that recharge on it are back");
                        }
                    }, "Finish short rest"),
                    h("button", {
                        class: "primary", onclick: () => {
                            update(longRest);
                            close();
                            toast("Long rest finished: HP, spell slots and abilities are back");
                        }
                    }, "Long rest")),
                character.edition === "2014" && h("p", { class: "result-label" }, "A long rest gives back half of your hit dice.")
            ];
        }
    });
}

/*
 * =========================================================
 * CONDITIONS
 * =========================================================
 */

const EXHAUSTION = {
    2014: ["", "Disadvantage on ability checks", "Speed halved", "Disadvantage on attack rolls and saving throws", "Hit point maximum halved", "Speed 0", "Death"],
    2024: level => level === 0 ? "" : level === 6 ? "Death" : `−${level * 2} on every d20 roll, −${level * 5} ft. speed`
};

function setExhaustion(level) {
    update(character => {
        character.exhaustion = Math.min(6, Math.max(0, level));
    });
}

function openConditions() {
    openPopup({
        id: "conditions",
        title: "Conditions",
        render: () => {
            const { character } = store;
            const effects = character.edition === "2024" ? EXHAUSTION[2024](character.exhaustion) : EXHAUSTION[2014].slice(1, character.exhaustion + 1).join("; ");

            return [
                h("div", { class: "condition-row exhaustion" },
                    h("div", {}, h("strong", {}, `Exhaustion ${character.exhaustion}`), effects && h("div", { class: "result-label" }, effects)),
                    h("button", { "aria-label": "Less exhaustion", disabled: character.exhaustion === 0, onclick: () => setExhaustion(character.exhaustion - 1) }, "−"),
                    h("button", { "aria-label": "More exhaustion", disabled: character.exhaustion === 6, onclick: () => setExhaustion(character.exhaustion + 1) }, "+")),
                list("conditions", character.edition).filter(condition => condition.key !== "exhaustion").map(condition => {
                    const active = character.conditions.includes(condition.key);

                    return h("div", { class: "condition-row" },
                        disclosure(`condition:${condition.key}`, condition.name, () => ruleText(condition.desc)),
                        h("button", {
                            class: active ? "primary" : "", "aria-pressed": String(active),
                            onclick: () => update(target => {
                                target.conditions = active ? target.conditions.filter(key => key !== condition.key) : [...target.conditions, condition.key];

                                if (!active && INCAPACITATING.includes(condition.key)) {
                                    target.concentration = null;
                                }
                            })
                        }, active ? "On" : "Off"));
                })
            ];
        }
    });
}

function conditionChips() {
    const { character, sheet } = store;
    const names = character.conditions.map(key => get("conditions", `${character.edition}:${key}`)?.name).filter(Boolean);

    if (character.exhaustion) {
        names.push(`Exhaustion ${character.exhaustion}`);
    }

    $("conditionChips").replaceChildren(
        ...names.map(name => h("button", { class: "chip danger-chip", title: "Conditions", onclick: openConditions }, name)),
        ...(sheet.concentration ? [h("button", {
            class: "chip", title: "Click to stop concentrating",
            onclick: () => update(target => {
                target.concentration = null;
            })
        }, `Concentrating: ${sheet.concentration.name} ×`)] : [])
    );
}

/*
 * =========================================================
 * THE COLUMN
 * =========================================================
 */

function render() {
    const { character, sheet } = store;
    const down = sheet.hp === 0;
    const button = $("hpManagerButton");
    const whole = sheet.maxHp + character.tempHp;

    $("hpCurrentDisplay").textContent = sheet.hp;
    $("hpMaxDisplay").textContent = sheet.maxHp;
    $("tempHPDisplay").textContent = character.tempHp ? `+${character.tempHp}` : "";
    button.style.setProperty("--hp", `${sheet.hp / whole * 100}%`);
    button.style.setProperty("--hp-temp", `${(sheet.hp + character.tempHp) / whole * 100}%`);
    button.classList.toggle("down", down);

    $("deathSaves").classList.toggle("hidden", !down);

    if (down) {
        const dead = isDead(character);
        const stable = isStable(character);

        renderSaveBoxes("successes");
        renderSaveBoxes("failures");
        $("deathSaveStatus").textContent = dead ? "Dead" : stable ? "Stable" : "";
        $("deathSaveStatus").dataset.kind = dead ? "dead" : stable ? "stable" : "";
        $("rollDeathSave").disabled = dead || stable;
    }

    $("acDisplay").textContent = sheet.ac;
    $("initiativeDisplay").textContent = signed(sheet.initiative);
    $("speedDisplay").textContent = `${sheet.speed} ft.${sheet.fly ? " ✦" : ""}`;
    $("speedButton").title = sheet.fly ? `Flying ${sheet.fly} ft.` : "";
    $("proficiencyDisplay").textContent = signed(sheet.pb);
    $("inspirationButton").classList.toggle("active", character.inspiration);
    $("inspirationButton").setAttribute("aria-pressed", String(character.inspiration));
    $("inspirationDisplay").textContent = character.inspiration ? "Yes" : "–";

    conditionChips();
}

function renderMode() {
    for (const button of document.querySelectorAll("#rollMode button")) {
        const active = button.dataset.mode === getMode();

        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    }
}

export function startVitals() {
    $("hpManagerButton").addEventListener("click", openHp);
    $("rollDeathSave").addEventListener("click", rollDeathSave);
    $("resetDeathSaves").addEventListener("click", () => update(character => {
        character.deathSaves = { successes: 0, failures: 0 };
    }));
    $("conditionsButton").addEventListener("click", openConditions);
    $("restButton").addEventListener("click", openRest);

    $("initiativeButton").addEventListener("click", () => rollD20({ title: "Initiative", bonus: store.sheet.initiative, kind: "initiative", ability: "dex" }));

    $("inspirationButton").addEventListener("click", () => update(character => {
        character.inspiration = !character.inspiration;
    }));

    $("acButton").addEventListener("click", () => showRoll({
        title: "Armor Class", total: store.sheet.ac,
        rows: [...store.sheet.acParts, ...(store.sheet.untrainedArmor ? [["Careful", "You aren't trained with this armor"]] : [])]
    }));

    $("speedButton").addEventListener("click", () => showRoll({
        title: "Speed", total: `${store.sheet.speed} ft.`,
        rows: [[SPECIES_WORD[store.character.edition], store.sheet.species?.name ?? "Not chosen"], ...(store.sheet.fly ? [["Flying", `${store.sheet.fly} ft.`]] : []), ...store.sheet.senses.map(sense => ["Senses", sense])]
    }));

    for (const button of document.querySelectorAll("#rollMode button")) {
        button.addEventListener("click", () => setMode(button.dataset.mode));
    }

    onModeChange(renderMode);
    onChange(render);
    renderMode();
    render();
}
