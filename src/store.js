import { newCharacter, readCharacter } from "./rules/character.js";
import { sheetOf } from "./rules/sheet.js";
import { SUMMARY_KEY, summarize } from "./summary.js";

/*
 * The characters, saved in this browser. The page always shows the open one:
 *
 *   store.character   what the player chose (see rules/character.js)
 *   store.sheet       everything worked out from it (see rules/sheet.js)
 *   update(change)    changes the character, saves, and redraws everything that called onChange
 */

const KEY = "dndTable:characters";

let characters = [];
let activeId = null;
let sheet = null;
const listeners = new Set();

function read() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));

        characters = (saved?.characters ?? []).map(readCharacter).filter(Boolean);
        activeId = saved?.active ?? null;
    } catch {
        characters = [];
    }

    if (characters.length === 0) {
        characters = [newCharacter()];
    }

    if (!characters.some(character => character.id === activeId)) {
        activeId = characters[0].id;
    }

    sheet = null;
}

export const store = {
    saveFailed: false,

    get characters() {
        return characters;
    },

    get character() {
        return characters.find(character => character.id === activeId);
    },

    get sheet() {
        sheet ??= sheetOf(this.character);

        return sheet;
    }
};

function save() {
    try {
        localStorage.setItem(KEY, JSON.stringify({ active: activeId, characters }));

        // For the map page, which doesn't know the rules
        localStorage.setItem(SUMMARY_KEY, JSON.stringify(summarize(store.character, store.sheet)));
        store.saveFailed = false;
    } catch (error) {
        console.error("Couldn't save the character:", error);
        store.saveFailed = true;
    }
}

/*
 * Redraws wait until the mouse button is up: a click on a button first makes the
 * input you were typing in report its change, and redrawing right then would take
 * the button away before the click lands.
 */
let pointerDown = false;
let waiting = false;

function redraw() {
    if (waiting) {
        return;
    }

    waiting = true;

    setTimeout(() => {
        waiting = false;

        if (pointerDown) {
            return; // pointerup redraws
        }

        for (const listener of [...listeners]) {
            listener();
        }
    });
}

document.addEventListener("pointerdown", () => {
    pointerDown = true;
}, true);

for (const type of ["pointerup", "pointercancel", "dragend"]) {
    document.addEventListener(type, () => {
        pointerDown = false;
        redraw();
    }, true);
}

export function onChange(listener) {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

export function update(change) {
    const result = change?.(store.character, store.sheet);

    sheet = null;
    save();
    redraw();

    return result;
}

export function openCharacter(id) {
    activeId = id;
    update();
}

export function addCharacter(character = newCharacter()) {
    characters.push(character);
    openCharacter(character.id);
}

export function deleteCharacter(id) {
    characters = characters.filter(character => character.id !== id);

    if (characters.length === 0) {
        characters = [newCharacter()];
    }

    if (activeId === id) {
        activeId = characters[0].id;
    }

    update();
}

/* Reads the saved characters. Call once the rules are loaded. */
export function startStore() {
    read();
    save();

    // Changed in another tab
    window.addEventListener("storage", event => {
        if (event.key === KEY) {
            read();
            redraw();
        }
    });
}
