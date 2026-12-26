import test from "node:test";
import assert from "node:assert/strict";
import { build, pickEverything } from "./helpers.js";
import { list, get, YEARS, ABILITIES } from "../src/rules/rules.js";
import { sheetOf, spellDice, normalizeDice, rollEffects } from "../src/rules/sheet.js";
import { choicesOf } from "../src/rules/choices.js";
import { changeHp, longRest, shortRest, slotOptions, castSpell, deathSave, isDead } from "../src/rules/play.js";
import { readCharacter } from "../src/rules/character.js";

const skill = (sheet, key) => sheet.skills.find(entry => entry.key === key);
const save = (sheet, ability) => sheet.saves.find(entry => entry.ability === ability).bonus;
const resource = (sheet, name) => sheet.resources.find(entry => entry.name === name);

test("every class works at every level, with everything chosen", () => {
    for (const year of YEARS) {
        const species = list("species", year);

        list("classes", year).forEach((rule, index) => {
            for (let level = 1; level <= 20; level++) {
                const kind = species[(index + level) % species.length];
                const character = pickEverything(build(year, { [rule.key]: [level, rule.subclasses[0].key] }, {
                    species: kind.ref, lineage: kind.lineages[0]?.key ?? null, background: list("backgrounds", year)[0].ref
                }));
                const sheet = sheetOf(character);
                const name = `${year} ${rule.name} ${level} ${kind.name}`;

                assert.deepEqual(sheet.open.map(choice => choice.id), [], name);
                assert.ok([sheet.ac, sheet.maxHp, sheet.speed, sheet.initiative].every(Number.isFinite), name);
                assert.ok(sheet.resources.every(entry => Number.isFinite(entry.max) && entry.name && !/undefined|NaN/.test(JSON.stringify(entry))), `${name} ${JSON.stringify(sheet.resources)}`);
                assert.ok(sheet.attacks.every(entry => !/undefined|NaN/.test(JSON.stringify(entry))), name);
                assert.ok(ABILITIES.every(ability => sheet.scores[ability] <= 30), name);
                assert.equal(new Set(sheet.choices.map(choice => choice.id)).size, sheet.choices.length, `${name}: choice ids`);
            }
        });
    }
});

test("every spell reference and starting item exists", () => {
    for (const year of YEARS) {
        const keys = new Set(list("equipment", year).map(item => item.key));

        for (const rule of list("classes", year)) {
            for (const subclass of rule.subclasses) {
                subclass.spells.forEach(row => row.spells.forEach(key => assert.ok(get("spells", `${year}:${key}`), key)));
            }

            for (const set of rule.equipment.sets ?? []) {
                set.options.forEach(option => option.items?.forEach(item => assert.ok(keys.has(item.key), `${rule.name}: ${item.key}`)));
            }
        }
    }
});

test("2014 fighter 5: chain mail, shield, longsword, dueling", () => {
    const character = build("2014", { fighter: [5, "champion"] }, {
        species: "2014:dwarf", lineage: "hill-dwarf",
        scores: { str: 16, dex: 12, con: 14 },
        items: [{ ref: "2014:chain-mail" }, { ref: "2014:shield" }, { ref: "2014:longsword", bonus: 1 }]
    });

    character.picks["class:fighter:fighter-fighting-style"] = ["fighter-fighting-style-dueling"];

    const sheet = sheetOf(character);

    assert.equal(sheet.scores.con, 16);
    assert.equal(sheet.ac, 18);
    assert.equal(sheet.maxHp, 10 + 4 * 6 + 5 * 3 + 5);
    assert.equal(sheet.speed, 25);
    assert.equal(sheet.attacksPerAction, 2);
    assert.deepEqual([sheet.attacks[0].toHit, sheet.attacks[0].damage, sheet.attacks[0].critical], [7, "1d8+6", 19]);
});

test("2024 rogue: expertise, sneak attack, finesse, background scores", () => {
    const character = build("2024", { rogue: [3, "thief"] }, {
        background: "2024:criminal", species: "2024:halfling",
        scores: { dex: 15, con: 14 },
        items: [{ ref: "2024:leather-armor" }, { ref: "2024:rapier" }]
    });

    character.picks["origin:boost"] = ["dex", "dex", "con"];
    character.picks["class:rogue:expertise:1"] = ["stealth"];

    const sheet = sheetOf(character);

    assert.equal(sheet.scores.dex, 17);
    assert.equal(sheet.ac, 14);
    assert.equal(skill(sheet, "stealth").bonus, 3 + 4);
    assert.equal(sheet.extraDamage[0].dice, "2d6");
    assert.equal(sheet.attacks[0].toHit, 5);
    assert.equal(sheet.initiative, 5, "Alert adds the proficiency bonus");
});

test("spell slots: single, multiclass, warlock", () => {
    assert.deepEqual(sheetOf(build("2024", { wizard: 5 })).slots.slice(0, 4), [4, 3, 2, 0]);
    assert.deepEqual(sheetOf(build("2014", { wizard: 3, cleric: 2 })).slots.slice(0, 4), [4, 3, 2, 0]);
    assert.deepEqual(sheetOf(build("2024", { paladin: 5, sorcerer: 1 })).slots.slice(0, 3), [4, 3, 0]);
    assert.deepEqual(sheetOf(build("2014", { paladin: 5, sorcerer: 1 })).slots.slice(0, 3), [4, 2, 0]);
    assert.deepEqual(sheetOf(build("2014", { warlock: 5 })).pact, { level: 3, count: 2 });
    assert.deepEqual(sheetOf(build("2014", { paladin: 1 })).slots, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("spells prepared and known", () => {
    const cleric = sheetOf(build("2014", { cleric: [5, "life"] }, { scores: { wis: 16 } })).casters[0];

    assert.deepEqual([cleric.maxSpells, cleric.dc, cleric.attack, cleric.always.length], [8, 14, 6, 6]);
    assert.equal(sheetOf(build("2024", { wizard: 14 })).casters[0].maxSpells, 18);
    assert.equal(sheetOf(build("2014", { sorcerer: 5 })).casters[0].known, true);
    assert.equal(sheetOf(build("2014", { warlock: [3, "fiend"] })).casters[0].extra.length, 4);
    assert.equal(sheetOf(build("2024", { paladin: [3, "oath-of-devotion"] })).casters[0].always.length, 3);
});

test("spell dice grow with slots and levels", () => {
    const of = ref => get("spells", ref);

    assert.equal(spellDice(of("2024:fireball"), 5, 9, 4), "10d6");
    assert.equal(spellDice(of("2014:fireball"), 3, 5, 4), "8d6");
    assert.equal(spellDice(of("2024:fire-bolt"), 0, 11, 4), "3d10");
    assert.equal(spellDice(of("2014:cure-wounds"), 2, 3, 3), "2d8+3");
    assert.equal(spellDice(of("2024:cure-wounds"), 1, 1, 3), "2d8+3");
    assert.equal(spellDice(of("2024:cure-wounds"), 1, 1, -1), "2d8-1");
    assert.equal(normalizeDice("1d8+0"), "1d8");
    assert.equal(normalizeDice("1d6+-1"), "1d6-1");
});

test("unarmored defense and monks", () => {
    const scores = { str: 10, dex: 16, con: 14, wis: 14 };

    assert.equal(sheetOf(build("2014", { barbarian: 1 }, { scores, items: [{ ref: "2014:shield" }] })).ac, 17);
    assert.equal(sheetOf(build("2024", { monk: 1 }, { scores })).ac, 15);
    assert.equal(sheetOf(build("2024", { monk: 2 }, { scores })).speed, 40);

    const unarmed = sheetOf(build("2024", { monk: 5 }, { scores })).attacks.at(-1);

    assert.deepEqual([unarmed.damage, unarmed.toHit], ["1d8+3", 6]);
});

test("paladin aura and items on saves", () => {
    const character = build("2014", { paladin: 6 }, { scores: { cha: 16, wis: 12 }, items: [{ ref: "2014:cloak-of-protection", kind: "magic", attuned: true }] });

    assert.equal(save(sheetOf(character), "wis"), 1 + 3 + 3 + 1);
    character.items[0].attuned = false;
    assert.equal(save(sheetOf(character), "wis"), 1 + 3 + 3);
});

test("exhaustion follows the edition", () => {
    const old = build("2014", { fighter: 1 }, { exhaustion: 3 });
    const now = build("2024", { fighter: 1 }, { exhaustion: 3 });

    assert.deepEqual(rollEffects(old, sheetOf(old), "attack").disadvantage, ["Exhaustion"]);
    assert.equal(rollEffects(now, sheetOf(now), "attack").penalty, -6);
    assert.equal(sheetOf(old).speed, 15);
    assert.equal(sheetOf(now).speed, 15);
});

test("damage, temporary HP, death and concentration", () => {
    const character = build("2024", { wizard: 5 }, { scores: { con: 14 }, tempHp: 5, concentration: "2024:fly" });
    const max = sheetOf(character).maxHp;

    assert.equal(max, 6 + 4 * 4 + 10);
    assert.deepEqual(changeHp(character, sheetOf(character), -27), { concentration: 13 });
    assert.equal(sheetOf(character).hp, max - 22);
    changeHp(character, sheetOf(character), -10);
    assert.equal(character.concentration, null);
    assert.equal(sheetOf(character).hp, 0);
    changeHp(character, sheetOf(character), -1);
    assert.equal(character.deathSaves.failures, 1);
    deathSave(character, sheetOf(character), 1);
    assert.ok(isDead(character));
    changeHp(character, sheetOf(character), 4);
    assert.deepEqual([sheetOf(character).hp, character.deathSaves.failures], [4, 0]);
});

test("rests", () => {
    const character = build("2024", { fighter: 3, warlock: 2 }, { hp: 1, pactUsed: 2, hitDiceUsed: { fighter: 3 }, exhaustion: 2 });

    character.resourcesUsed = { "fighter:secondwind": 2, "fighter:surge": 1 };
    shortRest(character, sheetOf(character));
    assert.deepEqual([character.pactUsed, character.resourcesUsed], [0, { "fighter:secondwind": 1 }]);
    longRest(character, sheetOf(character));
    assert.deepEqual([character.hp, character.hitDiceUsed, character.exhaustion, character.resourcesUsed], [null, {}, 1, {}]);

    const old = build("2014", { fighter: 6 }, { hitDiceUsed: { fighter: 6 } });

    longRest(old, sheetOf(old));
    assert.equal(old.hitDiceUsed.fighter, 3);
});

test("casting uses slots and concentration", () => {
    const character = build("2024", { wizard: 3 });
    const web = get("spells", "2024:web");
    const [slot] = slotOptions(character, sheetOf(character), web);

    assert.deepEqual([slot.level, slot.left], [2, 2]);
    castSpell(character, web, slot);
    assert.equal(slotOptions(character, sheetOf(character), web)[0].left, 1);
    assert.equal(character.concentration, "2024:web");
});

test("resources differ between editions", () => {
    assert.deepEqual([resource(sheetOf(build("2014", { cleric: 2 })), "Channel Divinity").max, resource(sheetOf(build("2024", { cleric: 2 })), "Channel Divinity").max], [1, 2]);
    assert.equal(resource(sheetOf(build("2014", { barbarian: 20 })), "Rage"), undefined);
    assert.equal(resource(sheetOf(build("2024", { paladin: 7 })), "Lay On Hands").max, 35);
});

test("legacy options appear only when asked for", () => {
    const character = build("2024", { fighter: 4 });
    const feats = () => choicesOf(character).find(choice => choice.id === "class:fighter:feat:4").options.filter(option => option.legacy).length;

    assert.equal(feats(), 0);
    character.otherRules = true;
    assert.equal(feats(), 1);
});

test("broken characters are repaired or refused", () => {
    assert.equal(readCharacter(null), null);
    assert.equal(readCharacter({ edition: "2030", classes: [] }), null);

    const repaired = readCharacter({ edition: "2014", classes: [{ key: "wizard", level: 99 }], scores: { str: "x" }, items: [null, 4], picks: { a: 1 }, deathSaves: null });

    assert.deepEqual([repaired.classes[0].level, repaired.scores.str, repaired.items, repaired.picks, repaired.deathSaves], [20, 10, [], {}, { successes: 0, failures: 0 }]);
    assert.ok(sheetOf(repaired).maxHp > 0);
});
