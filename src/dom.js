export const $ = id => document.getElementById(id);

export function show(element) {
    element.classList.remove("hidden");
}

export function hide(element) {
    element.classList.add("hidden");
}

export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/* Creates an element with an optional class and text. */
export function element(tag, className, text) {
    const node = document.createElement(tag);

    if (className) {
        node.className = className;
    }

    if (text !== undefined) {
        node.textContent = text;
    }

    return node;
}
