import { $, hide } from "./dom.js";

/* The windows written in index.html close when clicking the backdrop or pressing Escape. */
const closableOverlays = ["rollDiceOverlay", "diceSettingsOverlay"].map($);

for (const overlay of closableOverlays) {
    overlay.addEventListener("click", event => {
        if (event.target === overlay) {
            hide(overlay);
        }
    });
}

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closableOverlays.forEach(hide);
    }
});
