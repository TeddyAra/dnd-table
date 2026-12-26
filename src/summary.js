/*
 * What the map page gets to know about your character: numbers as they currently
 * apply. Only the DM receives all of it; other players just see the health.
 * The character page saves it on every change, and the map reads it from there.
 */

export const SUMMARY_KEY = "dndTable:summary";

export function summarize(character, sheet) {
    const { hp, maxHp } = sheet;
    const name = [sheet.species?.name, sheet.summary].filter(Boolean).join(" ");
    const slots = sheet.slots
        .map((max, index) => ({ name: `Level ${index + 1}`, max, left: Math.max(0, max - (character.slotsUsed[index + 1] ?? 0)) }))
        .filter(slot => slot.max > 0);

    if (sheet.pact) {
        slots.push({ name: `Pact ${sheet.pact.level}`, max: sheet.pact.count, left: Math.max(0, sheet.pact.count - character.pactUsed) });
    }

    return {
        hp,
        maxHp,
        tempHp: character.tempHp,
        deathSaves: hp === 0 ? { ...character.deathSaves } : null, // at 0 HP only

        ac: sheet.ac,
        initiative: sheet.initiative,

        title: `${character.name ? `${character.name}, ` : ""}${name}`,
        speed: sheet.speed,
        passives: sheet.passives,
        saves: Object.fromEntries(sheet.saves.map(save => [save.ability, save.bonus])),
        dcs: sheet.casters.map(caster => ({ name: caster.name, dc: caster.dc })),

        conditions: character.conditions,
        exhaustion: character.exhaustion,
        inspiration: character.inspiration,
        concentration: sheet.concentration?.name ?? null,

        slots,
        resources: sheet.resources.map(resource => ({
            name: resource.name,
            max: resource.max,
            left: Math.max(0, resource.max - (character.resourcesUsed[resource.key] ?? 0))
        })),
        items: sheet.gear.filter(item => item.active).map(item => item.name)
    };
}

export function readSummary() {
    try {
        return JSON.parse(localStorage.getItem(SUMMARY_KEY));
    } catch {
        return null;
    }
}
