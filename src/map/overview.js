import { $, element } from "../dom.js";
import { tokenColor } from "./mapView.js";
import { SIZES } from "./sizes.js";

/*
 * The initiative list: players, enemies, and allies and events ("others") in
 * turn order, each with an initiative number. Clicking a name shows that token
 * on the map.
 *
 * The DM can drag entries into order, set initiative numbers, rename enemies
 * and others, track their health, and sees whose turn it is. Players see names
 * and initiative numbers only.
 *
 * entry: { key, kind: "player" | "enemy" | "other", id, name, initiative, current (DM),
 *          player: online
 *          enemy (DM only): hp, maxHp, size, saved (as a template), monster (its stat block)
 *          other: type ("ally" | "event"); DM only: hp, maxHp (null: no health), hasToken, hidden }
 */

const playerList = $("playerList");

// The entry being dragged to a new place in the order
let draggingKey = null;

function chip(text, className = "") {
    return element("span", `overview-chip ${className}`.trim(), text);
}

function iconButton(text, title, onClick) {
    const button = element("button", "entry-icon-button", text);

    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("click", onClick);

    return button;
}

function healthBar(hp, maxHp) {
    const bar = element("div", "health-bar");
    const fill = element("div", "health-fill");
    const label = element("div", "health-label");

    fill.style.width = `${Math.max(0, Math.min(1, maxHp ? hp / maxHp : 0)) * 100}%`;
    label.textContent = `HP ${hp} / ${maxHp}`;

    bar.append(fill, label);

    return bar;
}

function numberInput(value, { min, placeholder, title }) {
    const input = element("input", "modal-input");

    input.type = "number";
    input.step = 1;
    input.value = value ?? "";
    input.title = title;

    if (min !== undefined) {
        input.min = min;
    }

    if (placeholder) {
        input.placeholder = placeholder;
    }

    return input;
}

/*
 * =========================================================
 * HEALTH OF ENEMIES AND OTHERS (DM)
 * =========================================================
 */

function healthControls(entry, handlers) {
    const wrapper = element("div", "entry-details enemy-health");
    const controls = element("div", "enemy-hp-controls");

    const amount = numberInput(1, { min: 1, title: "Amount" });
    const damage = element("button", "danger", "Damage");
    const heal = element("button", "primary", "Heal");
    const maxLabel = element("label", "result-label", "Max");
    const max = numberInput(entry.maxHp, { min: 1, title: "Max HP" });

    const change = sign => {
        const value = parseInt(amount.value, 10);

        if (!Number.isNaN(value)) {
            handlers.health(entry.key, sign * Math.abs(value));
        }
    };

    damage.addEventListener("click", () => change(-1));
    heal.addEventListener("click", () => change(1));

    max.addEventListener("change", () => {
        const value = parseInt(max.value, 10);

        if (!Number.isNaN(value)) {
            handlers.maxHealth(entry.key, Math.max(1, value));
        }
    });

    maxLabel.append(max);
    controls.append(amount, damage, heal, maxLabel);

    if (entry.kind === "enemy") {
        const sizeLabel = element("label", "result-label size-label", "Size");
        const size = element("select", "modal-input");

        size.title = "How big its token is";
        size.append(...Object.keys(SIZES).map(name => {
            const option = element("option", "", name.charAt(0).toUpperCase() + name.slice(1));

            option.value = name;

            return option;
        }));
        size.value = entry.size;
        size.addEventListener("change", () => handlers.resize(entry.id, size.value));
        sizeLabel.append(size);
        controls.append(sizeLabel);
    }

    wrapper.append(healthBar(entry.hp, entry.maxHp), controls);

    return wrapper;
}

/*
 * DM: an event's token, whether players see it, and removing it. Allies are like
 * enemies (the × on their token removes them); only one without a token gets buttons.
 */
function otherControls(entry, handlers) {
    const row = element("div", "entry-details other-controls");

    if (entry.type === "ally") {
        if (entry.hasToken) {
            return null;
        }

        const place = element("button", "", "Place token");
        const remove = element("button", "danger", "Remove");

        place.title = "Click a square on the map to put a token there";
        place.addEventListener("click", () => handlers.toggleToken(entry.id));
        remove.title = "Remove from the initiative list";
        remove.addEventListener("click", () => handlers.removeOther(entry.id));
        row.append(place, remove);

        return row;
    }

    const token = element("button", "", entry.hasToken ? "Remove token" : "Place token");

    token.title = entry.hasToken ? "Take the token off the map" : "Click a square on the map to put a token there";
    token.addEventListener("click", () => handlers.toggleToken(entry.id));

    const visibility = element("button", entry.hidden ? "" : "primary", entry.hidden ? "Hidden" : "Shown");

    visibility.title = entry.hidden
        ? "Players can't see this. Click to show it to them."
        : "Players can see this (and its token). Click to hide it.";
    visibility.addEventListener("click", () => handlers.toggleHidden(entry.id));

    const remove = element("button", "danger", "Remove");

    remove.title = "Remove from the initiative list";
    remove.addEventListener("click", () => handlers.removeOther(entry.id));

    row.append(token, visibility, remove);

    if (entry.maxHp === null || entry.maxHp === undefined) {
        const addHealth = element("button", "", "Add HP");

        addHealth.title = "Track health for this entry";
        addHealth.addEventListener("click", () => handlers.maxHealth(entry.key, 10));
        row.append(addHealth);
    }

    return row;
}

/*
 * =========================================================
 * ONE ENTRY
 * =========================================================
 */

function enableDragging(card, handle, entry, handlers) {
    handle.draggable = true;

    handle.addEventListener("dragstart", event => {
        draggingKey = entry.key;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", entry.key);
        event.dataTransfer.setDragImage(card, 16, 16);
        card.classList.add("dragging");
    });

    handle.addEventListener("dragend", () => {
        draggingKey = null;
        card.classList.remove("dragging");
    });

    const dropsAfter = event => {
        const rect = card.getBoundingClientRect();

        return event.clientY > rect.top + rect.height / 2;
    };

    const clearMarker = () => card.classList.remove("drop-before", "drop-after");

    card.addEventListener("dragover", event => {
        if (!draggingKey || draggingKey === entry.key) {
            return;
        }

        event.preventDefault();

        const after = dropsAfter(event);

        card.classList.toggle("drop-before", !after);
        card.classList.toggle("drop-after", after);
    });

    card.addEventListener("dragleave", clearMarker);

    card.addEventListener("drop", event => {
        event.preventDefault();
        clearMarker();

        if (draggingKey && draggingKey !== entry.key) {
            handlers.reorder(draggingKey, entry.key, dropsAfter(event));
        }
    });
}

function nameControl(entry, isDM, handlers) {
    const name = element("button", "entry-name", entry.name);

    name.title = "Show on the map";
    name.addEventListener("click", () => handlers.select(entry.key));

    if (!isDM || entry.kind === "player") {
        return [name];
    }

    // DM: rename an enemy, ally or event
    const rename = iconButton("✎", `Rename ${entry.name}`, () => {
        const input = element("input", "modal-input name-input");

        input.value = entry.name;
        input.maxLength = 30;

        let finished = false;

        // Enter, Escape or clicking elsewhere; runs once
        const finish = save => {
            if (finished) {
                return;
            }

            finished = true;

            const newName = input.value.trim();

            input.replaceWith(name);
            rename.hidden = false;

            if (save && newName && newName !== entry.name) {
                name.textContent = newName;
                handlers.rename(entry.key, newName);
            }
        };

        input.addEventListener("keydown", event => {
            if (event.key === "Enter") {
                finish(true);
            } else if (event.key === "Escape") {
                finish(false);
            }
        });
        input.addEventListener("blur", () => finish(true));

        name.replaceWith(input);
        rename.hidden = true;
        input.focus();
        input.select();
    });

    return [name, rename];
}

function renderEntry(entry, myId, isDM, handlers) {
    const card = element("article", `list-entry ${entry.kind}`);
    const header = element("div", "entry-header");

    card.dataset.key = entry.key;
    card.classList.toggle("offline", entry.kind === "player" && !entry.online);
    card.classList.toggle("current-turn", Boolean(entry.current));
    card.classList.toggle("secret", Boolean(entry.hidden));

    if (entry.kind === "other") {
        card.dataset.type = entry.type;
    }

    if (isDM) {
        const handle = element("span", "drag-handle", "⋮⋮");

        handle.title = "Drag to change the order";
        header.append(handle);
        enableDragging(card, handle, entry, handlers);

        const initiative = numberInput(entry.initiative, { placeholder: "–", title: "Initiative" });

        initiative.classList.add("initiative-input");
        initiative.addEventListener("change", () => {
            const value = parseInt(initiative.value, 10);

            handlers.setInitiative(entry.key, Number.isNaN(value) ? null : value);
        });

        header.append(initiative);
    } else {
        header.append(element("span", "initiative-value", entry.initiative ?? "–"));
    }

    const dot = element("span", "player-dot");

    if (entry.kind === "player") {
        dot.style.background = tokenColor(entry.id);
    }

    header.append(dot, ...nameControl(entry, isDM, handlers));

    if (entry.id === myId) {
        header.append(chip("You"));
    }

    if (entry.kind === "player" && !entry.online) {
        header.append(chip("Offline"));
    }

    if (entry.kind === "other" && entry.type === "event") {
        header.append(chip("Event"));
    }

    // DM: a monster's stat block
    if (isDM && entry.kind === "enemy" && entry.monster) {
        header.append(iconButton("☰", `Stat block of ${entry.name}`, () => handlers.statBlock(entry.monster)));
    }

    // DM: save an enemy as a template for placing more like it (filled in once saved)
    if (isDM && entry.kind === "enemy") {
        const star = entry.saved
            ? iconButton("★", "Saved as an enemy template. Click to delete the template.", () => handlers.toggleTemplate(entry.id))
            : iconButton("☆", "Save as an enemy template (name and max HP)", () => handlers.toggleTemplate(entry.id));

        star.classList.toggle("saved-template", Boolean(entry.saved));
        header.append(star);
    }

    card.append(header);

    if (isDM && entry.kind === "enemy") {
        card.append(healthControls(entry, handlers));
    } else if (isDM && entry.kind === "other") {
        if (entry.maxHp) {
            card.append(healthControls(entry, handlers));
        }

        const controls = otherControls(entry, handlers);

        if (controls) {
            card.append(controls);
        }
    }

    return card;
}

/*
 * =========================================================
 * THE LIST
 * =========================================================
 */

let pendingRender = null;

/*
 * handlers: { select(key), reorder(key, targetKey, after), setInitiative(key, value),
 *             rename(key, name), health(key, change), maxHealth(key, value), resize(enemyId, size), toggleTemplate(enemyId), statBlock(monster),
 *             toggleToken(otherId), toggleHidden(otherId), removeOther(otherId) }
 */
export function renderOverview(entries, myId, isDM, handlers) {
    // Don't throw away what the DM is typing: redraw once they're done
    if (playerList.contains(document.activeElement) && document.activeElement.tagName === "INPUT") {
        pendingRender = () => renderOverview(entries, myId, isDM, handlers);

        return;
    }

    pendingRender = null;

    playerList.replaceChildren(...entries.map(entry => renderEntry(entry, myId, isDM, handlers)));

    $("playerListEmpty").classList.toggle("hidden", entries.length > 0);

    // Keep whoever's turn it is in sight
    playerList.querySelector(".current-turn")?.scrollIntoView({ block: "nearest" });
}

playerList.addEventListener("focusout", () => {
    setTimeout(() => {
        if (pendingRender && !(playerList.contains(document.activeElement) && document.activeElement.tagName === "INPUT")) {
            pendingRender();
        }
    });
});
