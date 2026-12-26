/*
 * Things with a limited number of uses: Rage, Ki, Channel Divinity... Each:
 *   { key, name, max, reset: "short" | "long", regain (uses back on a short rest, for "long" ones),
 *     pool (spend any number at once), dice, note }
 *
 * The rules only describe these in words, so they're listed here by hand.
 * c: { level, now (the class's numbers at this level), mods, pb, has(subclass key) }
 */

const atLeastOne = value => Math.max(1, value);

const CLASS_2014 = {
    barbarian: c => [
        c.level < 20 && { key: "rage", name: "Rage", max: c.now.rage_count, reset: "long", note: `+${c.now.rage_damage_bonus} damage` }
    ],
    bard: c => [
        { key: "inspiration", name: "Bardic Inspiration", max: atLeastOne(c.mods.cha), reset: c.level >= 5 ? "short" : "long", dice: `1d${c.now.bardic_inspiration_die}` }
    ],
    cleric: c => [
        c.level >= 2 && { key: "channel", name: "Channel Divinity", max: c.now.channel_divinity_charges, reset: "short" },
        c.level >= 10 && { key: "intervention", name: "Divine Intervention", max: 1, reset: "long" }
    ],
    druid: c => [
        c.level >= 2 && c.level < 20 && { key: "wildshape", name: "Wild Shape", max: 2, reset: "short" },
        c.has("land") && { key: "recovery", name: "Natural Recovery", max: 1, reset: "long" }
    ],
    fighter: c => [
        { key: "secondwind", name: "Second Wind", max: 1, reset: "short", dice: `1d10+${c.level}`, heals: true },
        c.level >= 2 && { key: "surge", name: "Action Surge", max: c.now.action_surges, reset: "short" },
        c.level >= 9 && { key: "indomitable", name: "Indomitable", max: c.now.indomitable_uses, reset: "long" }
    ],
    monk: c => [
        c.level >= 2 && { key: "ki", name: "Ki Points", max: c.now.ki_points, reset: "short" },
        c.has("open-hand") && c.level >= 6 && { key: "wholeness", name: "Wholeness of Body", max: 1, reset: "long", note: `Heals ${c.level * 3}` }
    ],
    paladin: c => [
        { key: "layonhands", name: "Lay on Hands", max: c.level * 5, reset: "long", pool: true },
        { key: "sense", name: "Divine Sense", max: atLeastOne(1 + c.mods.cha), reset: "long" },
        c.level >= 3 && { key: "channel", name: "Channel Divinity", max: 1, reset: "short" },
        c.level >= 14 && { key: "cleansing", name: "Cleansing Touch", max: atLeastOne(c.mods.cha), reset: "long" },
        c.has("devotion") && c.level >= 20 && { key: "nimbus", name: "Holy Nimbus", max: 1, reset: "long" }
    ],
    rogue: c => [
        c.level >= 20 && { key: "luck", name: "Stroke of Luck", max: 1, reset: "short" }
    ],
    sorcerer: c => [
        c.level >= 2 && { key: "sorcery", name: "Sorcery Points", max: c.now.sorcery_points, reset: "long", regain: c.level >= 20 ? 4 : 0 }
    ],
    warlock: c => [
        ...[6, 7, 8, 9].map(level => c.now[`mystic_arcanum_level_${level}`] && { key: `arcanum${level}`, name: `Mystic Arcanum (level ${level})`, max: 1, reset: "long" }),
        c.has("fiend") && c.level >= 6 && { key: "ownluck", name: "Dark One's Own Luck", max: 1, reset: "short", dice: "1d10" },
        c.has("fiend") && c.level >= 14 && { key: "hurl", name: "Hurl Through Hell", max: 1, reset: "long", dice: "10d10" },
        c.level >= 20 && { key: "master", name: "Eldritch Master", max: 1, reset: "long" }
    ],
    wizard: c => [
        { key: "recovery", name: "Arcane Recovery", max: 1, reset: "long", note: `Up to ${c.now.arcane_recovery_levels} levels of slots` }
    ]
};

const CLASS_2024 = {
    barbarian: c => [
        { key: "rage", name: "Rage", max: c.now.rage_count, reset: "long", regain: 1, note: `+${c.now.rage_damage_bonus} damage` }
    ],
    bard: c => [
        { key: "inspiration", name: "Bardic Inspiration", max: atLeastOne(c.mods.cha), reset: c.level >= 5 ? "short" : "long", dice: `1d${c.now.bardic_inspiration_die}` }
    ],
    cleric: c => [
        c.level >= 2 && { key: "channel", name: "Channel Divinity", max: c.now.channel_divinity_charges, reset: "long", regain: 1 },
        c.level >= 10 && { key: "intervention", name: "Divine Intervention", max: 1, reset: "long" }
    ],
    druid: c => [
        c.level >= 2 && { key: "wildshape", name: "Wild Shape", max: c.now.wild_shape_uses, reset: "long", regain: 1 },
        c.has("circle-of-the-land") && c.level >= 6 && { key: "recovery", name: "Natural Recovery", max: 1, reset: "long" }
    ],
    fighter: c => [
        { key: "secondwind", name: "Second Wind", max: c.now.second_wind_uses, reset: "long", regain: 1, dice: `1d10+${c.level}`, heals: true },
        c.level >= 2 && { key: "surge", name: "Action Surge", max: c.level >= 17 ? 2 : 1, reset: "short" },
        c.level >= 9 && { key: "indomitable", name: "Indomitable", max: c.level >= 17 ? 3 : c.level >= 13 ? 2 : 1, reset: "long", note: `+${c.level} to the new roll` }
    ],
    monk: c => [
        c.level >= 2 && { key: "focus", name: "Focus Points", max: c.now.focus_points, reset: "short" },
        c.level >= 2 && { key: "metabolism", name: "Uncanny Metabolism", max: 1, reset: "long", dice: `1d${c.now.martial_arts_die}+${c.level}`, heals: true },
        c.has("warrior-of-the-open-hand") && c.level >= 6 && { key: "wholeness", name: "Wholeness of Body", max: atLeastOne(c.mods.wis), reset: "long", dice: `1d${c.now.martial_arts_die}${signed(c.mods.wis)}`, heals: true }
    ],
    paladin: c => [
        { key: "layonhands", name: "Lay On Hands", max: c.level * 5, reset: "long", pool: true },
        c.level >= 2 && { key: "smite", name: "Free Divine Smite", max: 1, reset: "long" },
        c.level >= 3 && { key: "channel", name: "Channel Divinity", max: c.now.channel_divinity_charges, reset: "long", regain: 1 },
        c.level >= 5 && { key: "steed", name: "Faithful Steed", max: 1, reset: "long" },
        c.has("oath-of-devotion") && c.level >= 20 && { key: "nimbus", name: "Holy Nimbus", max: 1, reset: "long" }
    ],
    ranger: c => [
        { key: "favored", name: "Free Hunter's Mark", max: c.now.favored_enemies, reset: "long" },
        c.level >= 10 && { key: "tireless", name: "Tireless", max: atLeastOne(c.mods.wis), reset: "long", dice: `1d8${signed(c.mods.wis)}`, note: "Temporary HP" },
        c.level >= 14 && { key: "veil", name: "Nature's Veil", max: atLeastOne(c.mods.wis), reset: "long" }
    ],
    rogue: c => [
        c.level >= 20 && { key: "luck", name: "Stroke of Luck", max: 1, reset: "short" }
    ],
    sorcerer: c => [
        { key: "innate", name: "Innate Sorcery", max: 2, reset: "long" },
        c.level >= 2 && { key: "sorcery", name: "Sorcery Points", max: c.now.sorcery_points, reset: "long" },
        c.level >= 5 && { key: "restoration", name: "Sorcerous Restoration", max: 1, reset: "long", note: `Up to ${Math.floor(c.level / 2)} points on a short rest` },
        c.has("draconic-sorcery") && c.level >= 14 && { key: "wings", name: "Dragon Wings", max: 1, reset: "long" },
        c.has("draconic-sorcery") && c.level >= 18 && { key: "companion", name: "Dragon Companion", max: 1, reset: "long" }
    ],
    warlock: c => [
        c.level >= 2 && { key: "cunning", name: "Magical Cunning", max: 1, reset: "long" },
        c.level >= 9 && { key: "patron", name: "Contact Patron", max: 1, reset: "long" },
        ...[[11, 6], [13, 7], [15, 8], [17, 9]].map(([at, level]) => c.level >= at && { key: `arcanum${level}`, name: `Mystic Arcanum (level ${level})`, max: 1, reset: "long" }),
        c.has("fiend-patron") && c.level >= 6 && { key: "ownluck", name: "Dark One's Own Luck", max: atLeastOne(c.mods.cha), reset: "long", dice: "1d10" },
        c.has("fiend-patron") && c.level >= 14 && { key: "hurl", name: "Hurl Through Hell", max: 1, reset: "long", dice: "8d10" }
    ],
    wizard: c => [
        { key: "recovery", name: "Arcane Recovery", max: 1, reset: "long", note: `Up to ${Math.ceil(c.level / 2)} levels of slots` }
    ]
};

const signed = value => value === 0 ? "" : value > 0 ? `+${value}` : String(value);

/* Traits of species, by trait key. s: { level, pb, mods, year } */
const TRAITS = {
    "breath-weapon": s => ({ name: "Breath Weapon", max: 1, reset: "short", dice: `${s.level >= 16 ? 5 : s.level >= 11 ? 4 : s.level >= 6 ? 3 : 2}d6`, note: `DC ${8 + s.pb + s.mods.con}` }),
    "relentless-endurance": () => ({ name: "Relentless Endurance", max: 1, reset: "long" }),
    "infernal-legacy": () => ({ name: "Infernal Legacy", max: 1, reset: "long" }),
    "draconic-flight": () => ({ name: "Draconic Flight", max: 1, reset: "long", from: 5 }),
    "stonecunning": s => s.year === "2024" && ({ name: "Stonecunning", max: s.pb, reset: "long" }),
    "large-form": () => ({ name: "Large Form", max: 1, reset: "long", from: 5 }),
    "adrenaline-rush": s => ({ name: "Adrenaline Rush", max: s.pb, reset: "short", note: `${s.pb} temporary HP` })
};

function traitResource(trait, s) {
    let found = TRAITS[trait.key]?.(s);

    if (trait.uses) {
        return null; // custom: listed by its own uses
    }

    if (/^draconic-breath-weapon-/.test(trait.key)) {
        found = { name: trait.name, max: s.pb, reset: "long", dice: `${s.level >= 17 ? 4 : s.level >= 11 ? 3 : s.level >= 5 ? 2 : 1}d10`, note: `DC ${8 + s.pb + s.mods.con}` };
    } else if (/^giant-ancestry-/.test(trait.key)) {
        found = { name: trait.name.replace(/^Giant Ancestry: /, ""), max: s.pb, reset: "long" };
    } else if (trait.level > 1 && trait.spells.length) {
        found = { name: `${trait.name.replace(/^.*: /, "")} (free)`, max: 1, reset: "long" };
    } else if (trait.key === "gnomish-lineage-forest-gnome") {
        found = { name: "Speak with Animals (free)", max: s.pb, reset: "long" };
    }

    return found && s.level >= (found.from ?? 1) ? { ...found, key: `trait:${trait.key}`, source: "Species" } : null;
}

export function resourcesOf({ edition, classes, traits, feats, level, pb, mods, year, limited }) {
    const table = edition === "2024" ? CLASS_2024 : CLASS_2014;

    return [
        ...classes.flatMap(({ entry, rule, now }) => {
            const has = key => entry.subclass === key && entry.level >= (edition === "2024" ? 3 : 1);

            return (table[entry.key]?.({ level: entry.level, now, mods, pb, has }) ?? [])
                .filter(resource => resource && resource.max > 0)
                .map(resource => ({ ...resource, key: `${entry.key}:${resource.key}`, source: rule.name }));
        }),
        ...traits.map(trait => traitResource(trait, { level, pb, mods, year })).filter(Boolean),
        ...feats.filter(({ feat }) => feat.key === "magic-initiate").map(({ source }) => (
            { key: `feat:magic-initiate:Magic Initiate (${source})`, name: "Magic Initiate spell (free)", max: 1, reset: "long", source }
        )),

        // Custom features, traits and feats say themselves how often they can be used
        ...limited.filter(entry => entry.uses).map(({ key, name, source, uses }) => (
            { key, name, source, max: uses.count === "pb" ? pb : uses.count, reset: uses.reset }
        ))
    ];
}
