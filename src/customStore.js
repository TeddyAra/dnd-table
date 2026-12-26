import { mergeCustom, readCustom, readEntry, useCustom } from "./rules/custom.js";
import { update } from "./store.js";

/* The players' own species, subclasses, backgrounds and feats, saved in this browser. */

const KEY = "dndTable:custom";

let custom = readCustom(null);

export const getCustom = () => custom;

function read() {
    try {
        custom = readCustom(JSON.parse(localStorage.getItem(KEY)));
    } catch {
        custom = readCustom(null);
    }

    useCustom(custom);
}

/* Returns whether it could be saved. */
function change(next) {
    let saved = true;

    custom = next;

    try {
        localStorage.setItem(KEY, JSON.stringify(custom));
    } catch (error) {
        console.error("Couldn't save the custom content:", error);
        saved = false;
    }

    useCustom(custom);
    update(); // the open character may use it

    return saved;
}

export function saveEntry(kind, entry) {
    const added = { ...readCustom(null), [kind]: [readEntry(kind, entry)] };

    return change(mergeCustom(custom, added, true));
}

export const deleteEntry = (kind, id) => change({ ...custom, [kind]: custom[kind].filter(entry => entry.id !== id) });

export const addCustom = (added, replace) => change(mergeCustom(custom, added, replace));

/* Call once the rules are loaded, before the characters are read. */
export function startCustom() {
    read();

    // Changed in another tab
    window.addEventListener("storage", event => {
        if (event.key === KEY) {
            read();
            update();
        }
    });
}
