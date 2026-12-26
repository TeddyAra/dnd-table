import { h } from "./ui.js";

/* Saving and opening JSON files. */

export function downloadJson(name, data) {
    const link = h("a", {
        href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })),
        download: `${name.replace(/[^\w-]+/g, "-").toLowerCase()}.json`
    });

    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* Asks for a file; onfile gets what's in it, or null if it isn't JSON. */
export function openJson(onfile) {
    const input = h("input", { type: "file", accept: ".json,application/json", onchange: async () => {
        let data = null;

        try {
            data = JSON.parse(await input.files[0].text());
        } catch {
            // Not JSON
        }

        onfile(data);
    } });

    input.click();
}
