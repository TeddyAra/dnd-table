import { $, show, hide } from "./dom.js";
import { rollPercentiles } from "./dice.js";
import { rollAmount, rollD20, showRoll } from "./sheet/rolls.js";

/* The dice at the bottom of the left column. */

const rollDiceOverlay = $("rollDiceOverlay");
const rollDiceInput = $("rollDiceInput");
const MAX_DICE = 40;

// The die whose "how many?" dialog is open
let dialogSides = 6;

function roll(sides, count) {
    const amount = Math.min(MAX_DICE, Math.max(1, Math.round(Number(count)) || 1));

    // One d20 listens to the advantage switch
    if (sides === 20 && amount === 1) {
        rollD20({ title: "d20", bonus: 0, kind: "plain" });
    } else {
        rollAmount({ title: `${amount}d${sides}`, dice: `${amount}d${sides}` });
    }
}

for (const cell of document.querySelectorAll(".dice-cell[data-sides]")) {
    const sides = Number(cell.dataset.sides);

    cell.querySelector(".dice-button").addEventListener("click", () => {
        dialogSides = sides;

        $("rollDiceTitle").textContent = `Roll d${sides}`;
        rollDiceInput.value = 1;

        show(rollDiceOverlay);
        rollDiceInput.select();
    });

    for (const button of cell.querySelectorAll(".quick-roll [data-count]")) {
        button.addEventListener("click", () => {
            button.blur();
            roll(sides, button.dataset.count);
        });
    }
}

$("rollDiceForm").addEventListener("submit", event => {
    event.preventDefault();
    hide(rollDiceOverlay);
    roll(dialogSides, rollDiceInput.value);
});

$("cancelRollDice").addEventListener("click", () => hide(rollDiceOverlay));

/* The d100 is always a single roll. */
$("rollD100Button").addEventListener("click", async () => {
    const values = await rollPercentiles(1);

    if (values) {
        showRoll({ title: "d100", total: values[0] });
    }
});
