import { get } from "./rules.js";

/*
 * What happens in play: damage, resting, casting. These change the character;
 * `sheet` is their sheet from sheetOf. Nothing here touches the page.
 */

const MAX_SAVES = 3;

/*
 * Negative amounts are damage, which is taken from temporary HP first.
 * At 0 HP, damage is a failed death save, and any healing clears them.
 * Returns { concentration: DC } when the damage calls for a concentration save.
 */
export function changeHp(character, sheet, amount) {
    let hp = sheet.hp;
    let check = null;

    if (amount < 0) {
        const damage = -amount;
        const fromTemp = Math.min(character.tempHp, damage);
        const rest = damage - fromTemp;
        const wasDown = hp === 0;

        character.tempHp -= fromTemp;
        hp = Math.max(0, hp - rest);

        if (wasDown && rest > 0) {
            // As much damage as your maximum at once kills outright
            failDeathSave(character, rest >= sheet.maxHp ? MAX_SAVES : 1);
        } else if (hp === 0 && rest - sheet.hp >= sheet.maxHp) {
            failDeathSave(character, MAX_SAVES);
        }

        if (character.concentration) {
            if (hp === 0) {
                character.concentration = null;
            } else {
                const dc = Math.max(10, Math.floor(damage / 2));

                check = { concentration: character.edition === "2024" ? Math.min(30, dc) : dc };
            }
        }
    } else {
        hp = Math.min(sheet.maxHp, hp + amount);
    }

    character.hp = hp >= sheet.maxHp ? null : hp;

    if (hp > 0) {
        character.deathSaves = { successes: 0, failures: 0 };
    }

    return check;
}

export function failDeathSave(character, count = 1) {
    character.deathSaves.failures = Math.min(MAX_SAVES, character.deathSaves.failures + count);
}

export const isDead = character => character.deathSaves.failures >= MAX_SAVES || character.exhaustion >= 6;

export const isStable = character => character.deathSaves.successes >= MAX_SAVES && !isDead(character);

/* A death save's d20. Returns what it means. */
export function deathSave(character, sheet, roll) {
    if (roll === 20) {
        changeHp(character, sheet, 1);

        return "Natural 20! You regain 1 HP";
    }

    if (roll >= 10) {
        character.deathSaves.successes = Math.min(MAX_SAVES, character.deathSaves.successes + 1);

        return isStable(character) ? "Success: you're stable" : "Success";
    }

    failDeathSave(character, roll === 1 ? 2 : 1);

    return `${roll === 1 ? "Natural 1: two failures" : "Failure"}${isDead(character) ? ". You died" : ""}`;
}

/*
 * =========================================================
 * RESTING
 * =========================================================
 */

export function shortRest(character, sheet) {
    character.pactUsed = 0;

    for (const resource of sheet.resources) {
        const used = character.resourcesUsed[resource.key] ?? 0;

        if (resource.reset === "short") {
            delete character.resourcesUsed[resource.key];
        } else if (resource.regain && used) {
            character.resourcesUsed[resource.key] = Math.max(0, used - resource.regain);
        }
    }
}

/* Spends one hit die that rolled `roll`. Returns the HP gained. */
export function spendHitDie(character, sheet, key, roll) {
    const gained = Math.max(character.edition === "2024" ? 1 : 0, roll + sheet.mods.con);

    character.hitDiceUsed[key] = (character.hitDiceUsed[key] ?? 0) + 1;
    changeHp(character, sheet, gained);

    return gained;
}

export function longRest(character, sheet) {
    character.hp = null;
    character.tempHp = 0;
    character.deathSaves = { successes: 0, failures: 0 };
    character.slotsUsed = {};
    character.pactUsed = 0;
    character.resourcesUsed = {};
    character.concentration = null;
    character.exhaustion = Math.max(0, character.exhaustion - 1);

    if (character.edition === "2024") {
        character.hitDiceUsed = {};

        // The human's Resourceful
        if (sheet.traits.some(trait => trait.key === "resourceful")) {
            character.inspiration = true;
        }

        return;
    }

    // 2014: half of your hit dice come back, the biggest first
    let back = Math.max(1, Math.floor(sheet.level / 2));

    for (const { key, used } of [...sheet.hitDice].sort((a, b) => b.die - a.die)) {
        const regained = Math.min(back, used);

        character.hitDiceUsed[key] = used - regained;
        back -= regained;
    }
}

/*
 * =========================================================
 * SPELLS
 * =========================================================
 */

/* The ways to pay for a spell: [{ level, pact, left }], lowest first. */
export function slotOptions(character, sheet, spell) {
    const options = sheet.slots
        .map((max, index) => ({ level: index + 1, pact: false, left: max - (character.slotsUsed[index + 1] ?? 0), max }))
        .filter(option => option.max > 0 && option.level >= spell.level);

    if (sheet.pact && sheet.pact.level >= spell.level) {
        options.push({ level: sheet.pact.level, pact: true, left: sheet.pact.count - character.pactUsed, max: sheet.pact.count });
    }

    return options.sort((a, b) => a.level - b.level);
}

/* Uses a slot (null: a cantrip, ritual or free use) and starts concentrating if the spell needs it. */
export function castSpell(character, spell, slot) {
    if (slot?.pact) {
        character.pactUsed += 1;
    } else if (slot) {
        character.slotsUsed[slot.level] = (character.slotsUsed[slot.level] ?? 0) + 1;
    }

    if (spell.concentration) {
        character.concentration = spell.ref;
    }
}

export const concentrationSpell = character => get("spells", character.concentration);
