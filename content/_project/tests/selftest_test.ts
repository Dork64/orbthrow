import { expect, it, vi } from "vitest";
import { modifierSelfTest } from "../src/vscripts/game/selftest";
import { log, report } from "../src/vscripts/game/util";

vi.mock("../src/vscripts/lib/links", () => ({
    MODIFIER_NAMES: ["modifier_orb_axe_arena", "modifier_orb_axe_arena_buff", "last"],
}));
vi.mock("../src/vscripts/game/util", () => ({
    isValid: (unit?: { removed: boolean }) => unit !== undefined && !unit.removed,
    log: vi.fn(),
    report: vi.fn(),
}));

it("заменяет удалённый манекен и не удаляет повторно помеченный в конце проверки", () => {
    const calls: string[] = [];
    const create = vi.fn(() => ({
        removed: false,
        pending: false,
        AddNewModifier(_caster: unknown, _ability: unknown, name: string) {
            if (this.removed || this.pending) throw Error("Invalid object passed to AddNewModifier");
            calls.push(name);
            return {};
        },
        HasModifier: () => true,
        RemoveModifierByName(name: string) {
            if (name === "modifier_orb_axe_arena") this.removed = true;
            if (name === "last") this.pending = true;
        },
    }));
    const remove = vi.fn();
    vi.stubGlobal("CreateUnitByName", create);
    vi.stubGlobal("Vector", vi.fn());
    vi.stubGlobal("DotaTeam", { NEUTRALS: 4 });
    vi.stubGlobal("IsMarkedForDeletion", (unit: { pending: boolean }) => unit.pending);
    vi.stubGlobal("UTIL_Remove", remove);
    try {
        modifierSelfTest();
        expect(calls).toEqual(["modifier_orb_axe_arena", "modifier_orb_axe_arena_buff", "last"]);
        expect(create).toHaveBeenCalledTimes(2);
        expect(remove).not.toHaveBeenCalled();
        expect(report).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith("самопроверка: все модификаторы работают (3)");
    } finally {
        vi.unstubAllGlobals();
    }
});
