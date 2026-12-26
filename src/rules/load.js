import { setRules, hasRules, YEARS } from "./rules.js";

/* Fetches the rules of a year (each part is its own file, so the page itself stays small). */
const FILES = {
    2014: {
        core: () => import("../data/2014/core.json"),
        spells: () => import("../data/2014/spells.json"),
        items: () => import("../data/2014/items.json"),
        monsters: () => import("../data/2014/monsters.json")
    },
    2024: {
        core: () => import("../data/2024/core.json"),
        spells: () => import("../data/2024/spells.json"),
        items: () => import("../data/2024/items.json"),
        monsters: () => import("../data/2024/monsters.json")
    }
};

export async function loadRules(years = YEARS) {
    await Promise.all([].concat(years).filter(year => !hasRules(year)).map(async year => {
        const { core, spells, items } = FILES[year];
        const [a, b, c] = await Promise.all([core(), spells(), items()]);

        setRules(year, { core: a.default, spells: b.default, items: c.default });
    }));
}

export async function loadMonsters(year) {
    return (await FILES[year].monsters()).default;
}
