import { element } from "../dom.js";
import { openWindow } from "./windows.js";
import { sizeFromKind } from "./sizes.js";
import { renderNote } from "./noteFormat.js";

/*
 * DM: the monsters of both editions, to place as enemies and to read their stat
 * blocks. They're only fetched when the DM looks for one.
 */

const YEAR_KEY = "dndTable:map:monsterYear";
const ABILITIES = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];
const FRACTIONS = { 0.125: "1/8", 0.25: "1/4", 0.5: "1/2" };

const FILES = {
    2014: () => import("../data/monsters-2014.json"),
    2024: () => import("../data/monsters-2024.json")
};

const lists = {}; // year → promise of the monsters

function monstersOf(year) {
    lists[year] ??= FILES[year]().then(file => file.default).catch(error => {
        lists[year] = undefined;

        throw error;
    });

    return lists[year];
}

const challenge = rating => FRACTIONS[rating] ?? String(rating ?? 0);
const signed = value => value >= 0 ? `+${value}` : `−${-value}`;

function savedYear() {
    try {
        return localStorage.getItem(YEAR_KEY) === "2014" ? "2014" : "2024";
    } catch {
        return "2024";
    }
}

/*
 * The search window. onpick({ ref, name, hp, size }) when the DM wants to place one.
 */
export function openMonsterPicker(onpick) {
    const content = element("div", "monster-picker");
    const bar = element("div", "monster-bar");
    const search = element("input", "modal-input");
    const year = element("select", "modal-input");
    const results = element("div", "monster-results");

    search.type = "search";
    search.placeholder = "Search monsters…";
    search.setAttribute("aria-label", "Search monsters");
    year.setAttribute("aria-label", "Rules");

    for (const [value, text] of [["2024", "2024"], ["2014", "2014 (Legacy)"]]) {
        const option = element("option", "", text);

        option.value = value;
        year.append(option);
    }

    year.value = savedYear();
    bar.append(search, year);

    const credit = element("p", "monster-credit", "From the System Reference Documents 5.1 and 5.2.1 by Wizards of the Coast LLC, ");
    const license = element("a", "", "CC BY 4.0");

    license.href = "https://creativecommons.org/licenses/by/4.0/legalcode";
    license.target = "_blank";
    license.rel = "noopener";
    credit.append(license, ". Not affiliated with Wizards of the Coast.");
    content.append(bar, results, credit);

    const render = async () => {
        const wanted = year.value;
        let monsters;

        try {
            monsters = await monstersOf(wanted);
        } catch {
            results.replaceChildren(element("p", "result-label", "The monsters couldn't be loaded. Check your connection and try again."));

            return;
        }

        if (year.value !== wanted) {
            return; // changed while loading
        }

        const words = search.value.toLowerCase().trim();
        const found = monsters.filter(monster => monster.name.toLowerCase().includes(words) || monster.kind.toLowerCase().includes(words));

        results.replaceChildren(...found.map(monster => {
            const row = element("div", "monster-row");
            const name = element("button", "monster-name", monster.name);
            const place = element("button", "primary", "Place");

            name.type = place.type = "button";
            name.title = "Read its stat block";
            name.append(element("small", "", `CR ${challenge(monster.cr)} · AC ${monster.ac} · ${monster.hp} HP`));
            name.addEventListener("click", () => openStatBlock(`${wanted}:${monster.key}`));
            place.title = "Put it on the board";
            place.addEventListener("click", () => onpick({ ref: `${wanted}:${monster.key}`, name: monster.name, hp: monster.hp, size: sizeFromKind(monster.kind) }));
            row.append(name, place);

            return row;
        }));

        if (found.length === 0) {
            results.append(element("p", "result-label", "No monsters found."));
        }
    };

    search.addEventListener("input", render);
    year.addEventListener("change", () => {
        try {
            localStorage.setItem(YEAR_KEY, year.value);
        } catch {
            // Not remembered
        }

        render();
    });

    openWindow({ id: "monsters", title: "Monsters", content, width: 380, height: 520, remember: true });
    render();
    search.focus();
}

/* The size of a monster ("large"), or null if it can't be looked up. */
export async function monsterSize(ref) {
    const [year, key] = ref.split(":");

    try {
        const monster = (await monstersOf(year)).find(other => other.key === key);

        return monster ? sizeFromKind(monster.kind) : null;
    } catch {
        return null;
    }
}

function statBlock(monster) {
    const block = element("div", "stat-block");
    const line = (name, value) => {
        if (value === undefined || value === "") {
            return;
        }

        const row = element("p");

        row.append(element("strong", "", `${name} `), String(value));
        block.append(row);
    };

    block.append(element("p", "stat-kind", monster.kind));
    line("AC", monster.ac);
    line("HP", `${monster.hp}${monster.dice ? ` (${monster.dice})` : ""}`);
    line("Speed", monster.speed);

    const abilities = element("div", "stat-abilities");

    monster.abilities.forEach((score, index) => {
        const cell = element("div");

        cell.append(element("strong", "", ABILITIES[index]), element("span", "", `${score} (${signed(Math.floor((score - 10) / 2))})`));
        abilities.append(cell);
    });
    block.append(abilities);

    line("Saves", monster.saves);
    line("Skills", monster.skills);
    line("Vulnerable to", monster.vulnerable);
    line("Resists", monster.resistant);
    line("Immune to", monster.immune);
    line("Senses", monster.senses);
    line("Languages", monster.languages);
    line("Challenge", `${challenge(monster.cr)}${monster.xp ? ` (${monster.xp.toLocaleString("en")} XP)` : ""}`);

    for (const [title, entries] of [["", monster.traits], ["Actions", monster.actions], ["Bonus actions", monster.bonus], ["Reactions", monster.reactions], ["Legendary actions", monster.legendary]]) {
        if (!entries?.length) {
            continue;
        }

        if (title) {
            block.append(element("h3", "", title));
        }

        for (const entry of entries) {
            block.append(renderNote(`**${entry.name}.** ${entry.desc ?? ""}`, () => {}, () => false));
        }
    }

    return block;
}

/* Opens a monster's stat block in a window. */
export async function openStatBlock(ref) {
    const [year, key] = ref.split(":");
    let monster;

    try {
        monster = (await monstersOf(year)).find(other => other.key === key);
    } catch {
        // Shown as missing below
    }

    openWindow({
        id: `monster:${ref}`,
        title: monster?.name ?? "Monster",
        content: monster ? statBlock(monster) : element("p", "result-label", "This stat block couldn't be loaded."),
        width: 420,
        height: 520
    });
}
