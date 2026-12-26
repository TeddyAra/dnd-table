import { renderNote } from "../map/noteFormat.js";
import { onChange } from "../store.js";
import { CUSTOM } from "../rules/rules.js";

/*
 * Small helpers for building the page. h("button", { class: "primary", onclick }, "Roll")
 * makes an element: attributes, "on..." handlers, and children (null and false are skipped).
 */
export function h(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);

    for (const [name, value] of Object.entries(attributes ?? {})) {
        if (value === null || value === undefined || value === false) {
            continue;
        }

        if (name.startsWith("on")) {
            node.addEventListener(name.slice(2), value);
        } else if (name === "class") {
            node.className = value;
        } else if (["value", "checked", "selected"].includes(name)) {
            node[name] = value;
        } else {
            node.setAttribute(name, value === true ? "" : value);
        }
    }

    if (tag === "button") {
        node.type = "button";
    }

    node.append(...children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false));

    // A select's value can only be set once its options are there
    if (tag === "select" && attributes?.value !== undefined && attributes.value !== null) {
        node.value = attributes.value;
    }

    return node;
}

export const signed = value => value >= 0 ? `+${value}` : `−${-value}`;

/* Rule text, with its bold, lists and tables. */
export function ruleText(text) {
    const note = renderNote((text ?? "").replace(/\n(?=\*\*)/g, "\n\n"), () => {}, () => false);

    note.classList.add("rule-text");

    return note;
}

export const tag = (text, title = null, kind = "") => h("span", { class: `tag ${kind}`.trim(), title }, text);

export const legacyTag = (rule, edition) => rule.year !== edition && (rule.year === "2014"
    ? tag("Legacy", "From the 2014 rules")
    : rule.year === CUSTOM ? tag("Custom", "Made by you or your group") : tag("2024", "From the 2024 rules"));

/* The same as text, for lists: " (Legacy)" */
export const yearNote = (year, edition) => year === edition ? "" : { 2014: " (Legacy)", 2024: " (2024)", [CUSTOM]: " (Custom)" }[year];

/* A row that opens to show more. The open ones are remembered by key, so a redraw keeps them open. */
const opened = new Set();
const closed = new Set();

/* open: starts open, until the player closes it */
export function disclosure(key, summary, content, { className = "", open = false } = {}) {
    if (open && !closed.has(key)) {
        opened.add(key);
    }

    const details = h("details", { class: `disclosure ${className}`.trim(), open: opened.has(key) }, h("summary", {}, summary));
    let filled = false;

    const fill = () => {
        if (details.open && !filled) {
            filled = true;
            details.append(...[content()].flat());
        }
    };

    fill();

    details.addEventListener("toggle", () => {
        // A redraw takes elements away before they report anything: only the player's own clicks count
        if (details.isConnected) {
            details.open ? opened.add(key) : opened.delete(key);
            details.open ? closed.delete(key) : closed.add(key);
        }

        fill();
    });

    return details;
}

/*
 * Replaces what's in a container, keeping its scroll place and the focus: the new
 * element in the same spot gets it, if it's the same kind of element.
 */
export function replaceContent(container, nodes) {
    const path = [];
    let node = container.contains(document.activeElement) ? document.activeElement : null;
    const focused = node;
    const selection = focused && "selectionStart" in focused && focused.type !== "number" && focused.type !== "checkbox" ? [focused.selectionStart, focused.selectionEnd] : null;

    while (node && node !== container) {
        path.unshift([...node.parentNode.children].indexOf(node));
        node = node.parentNode;
    }

    const scrollers = [container, ...container.querySelectorAll("[data-scroll]")].map(scroller => [scroller.dataset.scroll ?? null, scroller.scrollTop]);

    container.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));

    for (const [name, top] of scrollers) {
        const scroller = name && container.dataset.scroll !== name ? container.querySelector(`[data-scroll="${name}"]`) : container;

        if (scroller) {
            scroller.scrollTop = top;
        }
    }

    if (focused) {
        const found = path.reduce((parent, index) => parent?.children[index], container);

        if (found && found !== container && found.tagName === focused.tagName) {
            found.focus({ preventScroll: true });

            if (selection && found.value === focused.value) {
                found.setSelectionRange?.(...selection);
            }
        }
    }
}

/*
 * =========================================================
 * POPUPS
 * =========================================================
 */

const popups = [];

/*
 * Opens a window over the page. render(close) returns what's in it, and is called
 * again whenever the character changes. A popup with the same id replaces the
 * open one. Escape, the backdrop and a "Close" button close it, unless beforeclose() says no.
 */
export function openPopup({ id = null, title, className = "", render, onclose = null, beforeclose = null }) {
    popups.find(popup => id && popup.id === id)?.close();

    const opener = document.activeElement;
    const body = h("div", { class: "popup-body" });
    const heading = h("h2", {}, title);
    const modal = h("div", { class: `modal popup ${className}`.trim(), role: "dialog", "aria-modal": "true", "aria-label": title, tabindex: "-1" },
        h("header", { class: "popup-header" }, heading, h("button", { class: "popup-close", "aria-label": "Close", title: "Close", onclick: () => popup.close() }, "×")),
        body);
    const overlay = h("div", { class: "overlay popup-overlay", onpointerdown: event => event.target === overlay && popup.close() }, modal);

    const popup = {
        id,
        body,
        refresh: () => replaceContent(body, render(popup.close)),
        close: () => {
            const index = popups.indexOf(popup);

            if (index < 0 || beforeclose?.() === false) {
                return;
            }

            popups.splice(index, 1);
            stop();
            overlay.remove();
            onclose?.();

            if (document.contains(opener)) {
                opener.focus?.({ preventScroll: true });
            }
        }
    };

    const stop = onChange(popup.refresh);

    popups.push(popup);
    document.body.append(overlay);
    popup.refresh();
    (body.querySelector("[autofocus]") ?? modal).focus({ preventScroll: true });

    return popup;
}

document.addEventListener("keydown", event => {
    // The 3D dice cover everything while they roll
    if (event.key === "Escape" && popups.length) {
        popups.at(-1).close();
        event.stopImmediatePropagation();
    }
});

/* A short message at the bottom of the page. */
export function toast(text) {
    document.querySelector(".toast")?.remove();

    const note = h("div", { class: "toast", role: "status" }, text);

    document.body.append(note);
    setTimeout(() => note.remove(), 3500);
}

/* A number the player can type over, e.g. an ability score. onvalue gets a whole number within the limits. */
export function numberInput({ value, min = 0, max = 9999, label, placeholder, onvalue, empty = false }) {
    return h("input", {
        class: "modal-input number-input", type: "number", step: 1, min, max, placeholder,
        value: value ?? "", "aria-label": label, title: label,
        onchange: event => {
            const number = parseInt(event.target.value, 10);

            if (Number.isNaN(number)) {
                empty ? onvalue(null) : event.target.value = value ?? "";
            } else {
                onvalue(Math.min(max, Math.max(min, number)));
            }
        }
    });
}

/* A row of boxes for things with a few uses: ticked is used. */
export function useBoxes(used, max, label, onset) {
    return h("span", { class: "use-boxes" }, Array.from({ length: max }, (_, index) => h("button", {
        class: `use-box ${index < used ? "used" : ""}`.trim(),
        "aria-label": `${label} ${index + 1}`, "aria-pressed": String(index < used),
        title: index < used ? `Get this ${label} back` : `Use a ${label}`,
        onclick: () => onset(used === index + 1 ? index : index + 1 > used ? used + 1 : index)
    })));
}

