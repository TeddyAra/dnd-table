import { readFileSync } from "node:fs";
import { setRules, YEARS } from "../src/rules/rules.js";
import { newCharacter } from "../src/rules/character.js";
import { choicesOf, picksOf } from "../src/rules/choices.js";

const read = (year, file) => JSON.parse(readFileSync(new URL(`../src/data/${year}/${file}.json`, import.meta.url)));

for (const year of YEARS) {
    setRules(year, { core: read(year, "core"), spells: read(year, "spells"), items: read(year, "items") });
}

/* build("2024", { fighter: 5 }, { scores: { str: 16 }, ... }) */
export function build(edition, classes, changes = {}) {
    const { scores, items, ...rest } = changes;
    const character = Object.assign(newCharacter(edition), rest);

    character.classes = Object.entries(classes).map(([key, value]) => {
        const [level, subclass = null] = [].concat(value);

        return { key, level, subclass };
    });
    Object.assign(character.scores, scores);
    character.items = (items ?? []).map((item, index) => ({ id: `i${index}`, kind: "equipment", count: 1, equipped: true, ...item }));

    return character;
}

/* Picks something for every open choice, like a player in a hurry. */
export function pickEverything(character) {
    for (let round = 0; round < 6; round++) {
        for (const choice of choicesOf(character)) {
            const picks = [...picksOf(character, choice)];

            for (let repeat = 0; repeat < (choice.repeat ?? 1); repeat++) {
                for (const option of choice.options) {
                    if (picks.length < choice.pick && picks.filter(value => value === option.value).length <= repeat) {
                        picks.push(option.value);
                    }
                }
            }

            character.picks[choice.id] = picks;
        }
    }

    return character;
}
