import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { build, pickEverything } from "./helpers.js";
import { sheetOf } from "../src/rules/sheet.js";
import { list, get } from "../src/rules/rules.js";
import { choicesOf } from "../src/rules/choices.js";
import { readCustom, useCustom, customOf, mergeCustom, countCustom } from "../src/rules/custom.js";

const FAE = { id: "custom-fae", name: "Fae", size: "Small", speed: 30, fly: 30, skills: ["nature"], skillPicks: 1, spells: [{ key: "druidcraft", level: 1 }, { key: "faerie-fire", level: 3 }], traits: [{ name: "Glitter", level: 1, desc: "Shiny.", uses: "pb", reset: "short" }] };
const use = data => {
    const custom = readCustom(data);

    useCustom(custom);

    return custom;
};

afterEach(() => use({}));

test("a custom species works in both editions", () => {
    use({ species: [FAE] });

    for (const edition of ["2014", "2024"]) {
        const character = pickEverything(build(edition, { fighter: 5 }, { species: "custom:custom-fae", background: `${edition}:acolyte` }));
        const sheet = sheetOf(character);

        assert.deepEqual(sheet.open, []);
        assert.equal(sheet.fly, 30);
        assert.ok(sheet.skills.find(skill => skill.key === "nature").proficient);
        assert.ok(sheet.speciesSpells.some(entry => entry.spell.ref === `${edition}:faerie-fire`));
        assert.deepEqual(sheet.resources.filter(entry => entry.source === "Fae").map(entry => [entry.name, entry.max, entry.reset]), [["Faerie Fire (free)", 1, "long"], ["Glitter", 3, "short"]]);
        assert.ok(sheet.resources.some(entry => entry.key === sheet.speciesSpells.find(spell => spell.spell.key === "faerie-fire").resource));
        assert.ok(choicesOf(character).some(choice => choice.id === "origin:boost"), "a free choice of ability scores");
    }

    const young = sheetOf(build("2014", { fighter: 1 }, { species: "custom:custom-fae" }));

    assert.ok(!young.speciesSpells.some(entry => entry.spell.key === "faerie-fire"));
});

test("fixed ability bonuses count for 2014 only", () => {
    use({ species: [{ ...FAE, bonuses: { dex: 2 } }] });

    const scores = edition => sheetOf(build(edition, { fighter: 1 }, { species: "custom:custom-fae" })).scores.dex;

    assert.deepEqual([scores("2014"), scores("2024")], [12, 10]);
});

test("a custom subclass doesn't change when you choose one, and goes away again", () => {
    const data = { subclasses: [{ id: "custom-moon", name: "Moonlit", classKey: "cleric", spells: [{ key: "bane", level: 1 }], features: [{ name: "Moonbeam", level: 1, desc: "", uses: 2, reset: "short" }, { name: "Extra Attack", level: 6 }] }] };

    use(data);

    const sheet = level => sheetOf(build("2024", { cleric: [level, "custom-moon"] }));

    assert.equal(sheet(2).resources.some(entry => entry.name === "Moonbeam"), false);
    assert.equal(sheet(3).resources.find(entry => entry.name === "Moonbeam").max, 2);
    assert.deepEqual(sheet(3).casters[0].always, ["2024:bane"]);
    assert.equal(sheet(6).attacksPerAction, 2);
    use(data);
    assert.equal(get("classes", "2014:cleric").subclasses.length, 2, "not added twice");
    use({});
    assert.equal(get("classes", "2014:cleric").subclasses.length, 1);
    assert.equal(sheet(3).classes[0].subclass, null);
});

test("custom backgrounds and feats", () => {
    const custom = use({
        backgrounds: [{ id: "custom-bg", name: "Sailor-ish", skills: ["athletics"], tools: "Rope, Compass", abilities: ["str", "dex", "wis"], feat: "custom-ft" }],
        feats: [{ id: "custom-ft", name: "Lucky-ish", type: "origin", uses: 3, boost: ["cha"] }]
    });
    const character = pickEverything(build("2024", { rogue: 1 }, { background: "custom:custom-bg", species: "2024:halfling" }));
    const sheet = sheetOf(character);

    assert.deepEqual(sheet.feats.map(({ feat }) => feat.name), ["Lucky-ish"]);
    assert.equal(sheet.resources.find(entry => entry.name === "Lucky-ish").max, 3);
    assert.equal(sheet.scores.cha, 11);
    assert.ok(sheet.tools.includes("Compass"));
    assert.equal(countCustom(customOf(character, custom)), 2, "the background's feat goes along");
    assert.ok(list("feats", "custom").length === 1);
});

test("broken custom content is repaired", () => {
    const custom = readCustom({ species: [null, { id: "<x>", name: 4, speed: "fast", traits: [{}], spells: [{}] }], feats: "no" });

    assert.equal(custom.species.length, 1);
    assert.match(custom.species[0].id, /^custom-/);
    assert.equal(custom.species[0].speed, 30);
    assert.deepEqual(custom.feats, []);
    useCustom(custom);
    assert.ok(sheetOf(build("2024", { bard: 1 }, { species: `custom:${custom.species[0].id}` })).maxHp > 0);

    const old = readCustom({ feats: [{ id: "custom-a", name: "Old" }] });
    const added = readCustom({ feats: [{ id: "custom-a", name: "New" }, { id: "custom-b", name: "B" }] });

    assert.deepEqual(mergeCustom(old, added, false).feats.map(feat => feat.name), ["Old", "B"]);
    assert.deepEqual(mergeCustom(old, added, true).feats.map(feat => feat.name), ["New", "B"]);
});
