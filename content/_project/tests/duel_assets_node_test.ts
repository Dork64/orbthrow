import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { legendCue } from "../src/vscripts/core/legend_cue";
import { orbIcon } from "../src/vscripts/core/orbicons";

const heroes = ["queenofpain", "faceless_void", "bloodseeker", "drow_ranger", "luna"];
const read = (file: string) => readFileSync(file, "utf8");
afterEach(() => vi.unstubAllGlobals());

describe("Дуэльные сферы", () => {
    for (const hero of heroes) it(hero + " — четыре ветки с отдельными ресурсами", () => {
        const defs = JSON.parse(read("data/orbs/heroes/" + hero + ".json")).orbs;
        const legends = defs.filter((o: any) => o.r === "legend");
        expect(legends.map((o: any) => o.branch).sort()).toEqual(["E", "Q", "R", "W"]);
        const mod = "modifier_orb_" + hero + "_legend";
        const code = read("src/vscripts/modifiers/" + mod + ".ts");
        expect(read("src/vscripts/game/orbs.ts")).toContain('"' + mod + '"');
        expect(read("src/vscripts/lib/links.ts")).toContain('"modifiers/' + mod + '"');
        for (const item of legends) {
            expect(item.code).toBe(true);
            expect(item.fx).toBeUndefined();
            const key = hero + "_" + item.branch.toLowerCase();
            expect(orbIcon(item.id)).toBe("d:" + key);
            expect(code).toContain(item.id);
            expect(code).toContain('"' + key + '"');
            expect(read("src/vscripts/core/legend_cue.ts")).toContain("/duel/" + key + ".vmdl");
            const png = readFileSync("content/panorama/images/custom_game/duel/" + key + ".png");
            expect(png.toString("ascii", 1, 4)).toBe("PNG");
            expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));
        }
    });
    it("массовый удар создаёт один объект и звук, удаление не зависит от жизни героя", () => {
        const caster = { entindex: () => 53 } as CDOTA_BaseNPC;
        const p = {} as Vector;
        const prop = { SetAbsOrigin: vi.fn(), SetAngles: vi.fn() };
        const think = vi.fn(), sound = vi.fn(), remove = vi.fn();
        vi.stubGlobal("IsServer", () => true);
        vi.stubGlobal("IsValidEntity", () => true);
        vi.stubGlobal("GameRules", {GetGameTime: () => 120, GetGameModeEntity: () => ({SetContextThink: think})});
        vi.stubGlobal("EmitSoundOnLocationWithCaster", sound);
        vi.stubGlobal("DoUniqueString", () => "duel");
        vi.stubGlobal("SpawnEntityFromTableSynchronous", () => prop);
        vi.stubGlobal("UTIL_Remove", remove);
        const actor = legendCue(caster, "luna_r", p, 0.6);
        actor!.moveTo(p, {x: 1, y: 0, z: 0} as Vector);
        expect(prop.SetAngles).toHaveBeenCalledWith(0, -90, 0);
        for (let i=0; i<3; i++) legendCue(caster, "luna_r", p, 0.6);
        expect(sound).toHaveBeenCalledTimes(1);
        expect(sound).toHaveBeenCalledWith(p, "Orbthrow.Duel.luna_r", caster);
        expect(think).toHaveBeenCalledTimes(1);
        expect(think.mock.calls[0][2]).toBe(0.6);
        actor!.remove();
        think.mock.calls[0][1]();
        expect(remove).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledWith(prop);
    });
});
