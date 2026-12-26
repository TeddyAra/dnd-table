import { rollDiceSets } from "../dice.js";
import { store, update } from "../store.js";
import { rollEffects } from "../rules/sheet.js";
import { changeHp } from "../rules/play.js";
import { h, openPopup, signed } from "./ui.js";

/*
 * Rolling: every d20 roll on the sheet goes through rollD20, which adds up
 * advantage and disadvantage from the player's switch and from the character's
 * state, and says where they came from.
 */

let mode = "normal"; // the switch: "disadvantage" | "normal" | "advantage", for the next d20 only
let rolling = false;
const modeListeners = new Set();

export const getMode = () => mode;

export function setMode(next) {
    mode = next;
    modeListeners.forEach(listener => listener());
}

export const onModeChange = listener => modeListeners.add(listener);

const sum = values => values.reduce((total, value) => total + value, 0);

async function rollSets(notation) {
    if (rolling) {
        return null;
    }

    rolling = true;

    try {
        return await rollDiceSets(notation);
    } finally {
        rolling = false;
    }
}

const die = (value, kind = "") => h("span", { class: `die ${kind}`.trim() }, value);

/*
 * actions: [{ label, onclick, primary }]; clicking one closes the result.
 * dice: elements; rows: [[label, value]]
 */
export function showRoll({ title, total, kind = "", dice = [], rows = [], actions = [] }) {
    openPopup({
        id: "roll",
        title,
        className: "roll-popup",
        render: close => [
            h("div", { class: `roll-total ${kind}`.trim() }, total),
            dice.length > 0 && h("div", { class: "dice-list roll-dice" }, dice),
            rows.map(([label, value]) => h("div", { class: "result-row" }, h("span", { class: "result-label" }, label), h("strong", {}, value))),
            h("div", { class: "button-pair" },
                actions.map(action => h("button", {
                    class: action.primary ? "primary" : "", onclick: () => {
                        close();
                        action.onclick();
                    }
                }, action.label)),
                h("button", { autofocus: actions.length === 0, onclick: close }, "Close"))
        ]
    });
}

/*
 * kind: "check" | "save" | "attack" | "initiative", for the effects of conditions.
 * describe(total, natural): { rows, kind } to add to the result.
 * Resolves with { total, natural }, or null.
 */
export async function rollD20({ title, bonus, kind, ability = null, skill = null, minimum = 1, critical = 20, actions = null, describe = null }) {
    const effects = rollEffects(store.character, store.sheet, kind, { ability, skill });
    const advantage = [...effects.advantage, ...(mode === "advantage" ? ["You chose it"] : [])];
    const disadvantage = [...effects.disadvantage, ...(mode === "disadvantage" ? ["You chose it"] : [])];

    // Any of both cancel each other out
    const net = Math.sign(advantage.length ? 1 : 0) - Math.sign(disadvantage.length ? 1 : 0);
    const rolls = (await rollSets(net ? "2d20" : "1d20"))?.flat();

    if (!rolls) {
        return null;
    }

    setMode("normal");

    const natural = net > 0 ? Math.max(...rolls) : net < 0 ? Math.min(...rolls) : rolls[0];
    const counted = Math.max(natural, minimum);
    const total = counted + bonus + effects.penalty;
    const isCritical = kind === "attack" && natural >= critical;
    const isMiss = kind === "attack" && natural === 1;
    const kept = rolls.indexOf(natural);
    const more = describe?.(total, natural) ?? {};

    showRoll({
        title,
        total,
        kind: isCritical || natural === 20 ? "good" : natural === 1 ? "bad" : "",
        dice: rolls.map((value, index) => die(value, index === kept ? "high" : "dropped")),
        rows: [
            isCritical && ["Critical hit!", "Double the dice"],
            isMiss && ["Natural 1", "A miss"],
            ["d20 + bonus", `${counted} ${bonus < 0 ? "−" : "+"} ${Math.abs(bonus)}`],
            counted !== natural && ["Reliable Talent", `${natural} counts as ${counted}`],
            effects.penalty && ["Exhaustion", signed(effects.penalty)],
            advantage.length && ["Advantage", advantage.join(", ")],
            disadvantage.length && ["Disadvantage", disadvantage.join(", ")],
            ...(more.rows ?? [])
        ].filter(Boolean),
        actions: actions?.(isCritical) ?? []
    });

    return { total, natural };
}

/* "2d6+1d4-1" → { dice: ["2d6", "1d4"], flat: -1 }. critical doubles the dice. */
export function parseDice(notation, critical = false) {
    const parts = String(notation).replace(/\s+/g, "").replace(/-/g, "+-").split("+").filter(Boolean);

    return {
        dice: parts.filter(part => /^\d*d\d+$/i.test(part)).map(part => {
            const [count, sides] = part.toLowerCase().split("d");

            return `${(Number(count) || 1) * (critical ? 2 : 1)}d${sides}`;
        }),
        flat: sum(parts.filter(part => /^-?\d+$/.test(part)).map(Number))
    };
}

/* Rolls damage, healing or any other dice. heals: offers to add it to your own HP */
export async function rollAmount({ title, dice: notation, type = null, critical = false, heals = false, temporary = false, rows = [] }) {
    const { dice, flat } = parseDice(notation, critical);
    const sets = dice.length ? await rollSets(dice.join("+")) : [];

    if (!sets) {
        return null;
    }

    const rolls = sets.flat();
    const total = Math.max(0, sum(rolls) + flat);
    const actions = [];

    if (heals) {
        actions.push({ label: "Heal me", primary: true, onclick: () => update((character, sheet) => changeHp(character, sheet, total)) });
    }

    if (temporary) {
        actions.push({ label: "Add to me", primary: true, onclick: () => update(character => {
            character.tempHp = Math.max(character.tempHp, total);
        }) });
    }

    showRoll({
        title: critical ? `${title} (critical)` : title,
        total,
        dice: rolls.map(value => die(value)),
        rows: [
            ["Dice", `${dice.join(" + ")}${flat && dice.length ? ` ${flat < 0 ? "−" : "+"} ${Math.abs(flat)}` : dice.length ? "" : flat}`],
            type && ["Type", type],
            ...rows
        ].filter(Boolean),
        actions
    });

    return total;
}
