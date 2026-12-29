// Самопроверка при запуске: каждый наш модификатор должен реально создаваться на юните.
// Если движок его не нашел, пробуем второй вариант пути (с «.lua») и громко сообщаем результат —
// по первой же строке лога видно, работают ли сферы, кольцо и защита.

import { MODIFIER_NAMES, modifierFile } from "../lib/links";
import { isValid, log, report } from "./util";

let done = false;

function usable(unit?: CDOTA_BaseNPC): unit is CDOTA_BaseNPC {
    return isValid(unit) && !IsMarkedForDeletion(unit);
}

export function modifierSelfTest() {
    if (done) return;
    done = true;
    let dummy: CDOTA_BaseNPC | undefined;
    const tryAll = (names: string[]) => {
        const bad: string[] = [];
        for (const name of names) {
            // OnDestroy у модификатора арены Axe удаляет своего носителя.
            if (!usable(dummy)) {
                dummy = CreateUnitByName("npc_dota_xp_granter", Vector(-6000, -6000, 0), false, undefined, undefined, DotaTeam.NEUTRALS);
                if (!usable(dummy)) {
                    report("самопроверка", "не удалось создать юнит для проверки " + name);
                    return undefined;
                }
            }
            const m = dummy.AddNewModifier(dummy, undefined, name, { duration: 0.5, amount: 1 });
            if (m === undefined || !usable(dummy) || !dummy.HasModifier(name)) bad.push(name);
            else dummy.RemoveModifierByName(name);
        }
        return bad;
    };
    let bad = tryAll(MODIFIER_NAMES);
    if (bad === undefined) return;
    if (bad.length > 0) {
        log("самопроверка: не создались", bad.join(", "), "— пробую путь с .lua");
        for (const name of bad) LinkLuaModifier(name, modifierFile(name) + ".lua", LuaModifierMotionType.NONE);
        bad = tryAll(bad);
        if (bad === undefined) return;
    }
    if (usable(dummy)) UTIL_Remove(dummy);
    if (bad.length === 0) log("самопроверка: все модификаторы работают (" + MODIFIER_NAMES.length + ")");
    else report("самопроверка", "модификаторы не загрузились: " + bad.join(", "));
}
