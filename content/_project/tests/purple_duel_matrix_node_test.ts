import { afterEach, describe, expect, it, vi } from "vitest";
import { UPGRADE_DEFS } from "../src/vscripts/core/orbdata";
import { computeBonuses, overrideValue } from "../src/vscripts/core/orbstore";
import { FX_LIST } from "../src/vscripts/core/fxdata";
import { fxModifierName } from "../src/vscripts/core/fxtypes";
import { fxNum } from "../src/vscripts/core/fxutil";
import { FxEngine } from "../src/vscripts/lib/fxengine";

// Ожидаемые результаты на границе с движком, независимо от формата исходных JSON.
type Props = Record<string, number>;
type Result = {
    special?: [string, number, number]; // ключ, исходное значение, итог
    self?: Props;
    enemy?: Props;
    shield?: number;
    heal?: number;
    blinkCooldown?: number;
    physical?: number;
    outgoing?: number;
};
type Orb = [string, Result];
type Row = [string, string, string, Orb, Orb];
const rows: Row[] = [
    ["drow_ranger","Q","drow_ranger_frost_arrows",
        ["drow_p_grip",{special:["frost_arrows_movement_speed",-10,-18]}], ["drow_p_chill",{special:["damage",20,32]}]],
    ["drow_ranger","W","drow_ranger_wave_of_silence",
        ["drow_p_silent",{special:["silence_duration",3,3.4]}], ["drow_p_gale",{special:["wave_width",250,290]}]],
    ["drow_ranger","E","drow_ranger_multishot",
        ["drow_p_hunt",{special:["arrow_width",90,102]}], ["drow_p_hunter",{special:["arrow_speed",1300,1550]}]],
    ["drow_ranger","R","drow_ranger_marksmanship",
        ["drow_p_precise",{special:["bonus_damage",50,65]}], ["drow_p_range",{self:{range:65}}]],
    ["luna","Q","luna_lucent_beam",
        ["luna_p_glare",{special:["stun_duration",0.6,0.75]}], ["luna_p_flash",{special:["beam_damage",100,140]}]],
    ["luna","W","luna_lunar_orbit",
        ["luna_p_guard",{self:{armor:5,duration:5}}], ["luna_p_thirdmoon",{special:["rotating_glaives_collision_damage",20,25]}]],
    ["luna","E","luna_moon_glaive",
        ["luna_p_sharp",{self:{as:25}}], ["luna_p_bounce",{self:{range:50}}]],
    ["luna","R","luna_eclipse",
        ["luna_p_night",{self:{ms:15,duration:6}}], ["luna_p_harvest",{self:{ls:18,duration:6}}]],
    ["bloodseeker","Q","bloodseeker_bloodrage",
        ["bs_p_frenzy",{self:{as:35,duration:7}}], ["bs_p_redrhythm",{self:{ls:14,duration:7}}]],
    ["bloodseeker","W","bloodseeker_blood_bath",
        ["bs_p_curse",{enemy:{ms:-20,healred:25,duration:2.5}}], ["bs_p_sacrifice",{self:{ms:8,duration:3},shield:140}]],
    ["bloodseeker","E","bloodseeker_thirst",
        ["bs_p_scent",{outgoing:9}], ["bs_p_hamstring",{enemy:{ms:-15,duration:2}}]],
    ["bloodseeker","R","bloodseeker_rupture",
        ["bs_p_hemorrhage",{enemy:{healred:35,duration:2.5}}], ["bs_p_trophy",{self:{ms:14,duration:7}}]],
    ["faceless_void","Q","faceless_void_time_walk",
        ["void_p_afterimage",{self:{as:40,range:75,duration:3}}], ["void_p_shatter",{physical:80,enemy:{ms:-25,duration:2}}]],
    ["faceless_void","W","faceless_void_time_dilation",
        ["void_p_stagnation",{enemy:{healred:35,armor:-3,duration:4}}], ["void_p_timeguard",{self:{armor:5,mr:15,duration:4}}]],
    ["faceless_void","E","faceless_void_time_lock",
        ["void_p_frozen",{outgoing:15}], ["void_p_fifth",{physical:30}]],
    ["faceless_void","R","faceless_void_chronosphere",
        ["void_p_feast",{self:{ls:20,as:25,duration:7}}], ["void_p_chronokill",{self:{ms:25,nocol:1,dmgc:25,duration:7}}]],
    ["queenofpain","Q","queenofpain_shadow_strike",
        ["qop_p_venom",{enemy:{mr:-6,healred:25,duration:4}}], ["qop_p_sip",{heal:20}]],
    ["queenofpain","W","queenofpain_blink",
        ["qop_p_masquerade",{self:{armor:7,status:15,duration:2.5}}], ["qop_p_rush",{self:{ms:18,range:100,duration:3}}]],
    ["queenofpain","E","queenofpain_scream_of_pain",
        ["qop_p_echo",{heal:18,enemy:{as:-35,duration:2}}], ["qop_p_haste",{blinkCooldown:4,enemy:{ms:-20,duration:2}}]],
    ["queenofpain","R","queenofpain_sonic_wave",
        ["qop_p_deafen",{enemy:{ms:-25,armor:-4,duration:3}}], ["qop_p_encore",{heal:20}]],
];

const modifiers = new Map(FX_LIST.map(f => [fxModifierName(f.key), f]));
afterEach(() => vi.unstubAllGlobals());

function check(ability: string, pair: Orb[], selected: Orb[], legend?: string) {
    const ids = selected.map(([id]) => id);
    if (legend) ids.push(legend);
    const stacks = Object.fromEntries(ids.map(id => [id, 1]));
    const bonuses = computeBonuses(stacks, 1);
    expect(bonuses.code).toEqual(stacks);
    for (const [id, {special}] of pair) {
        if (!special) continue;
        const [key,base,result] = special;
        const actual = overrideValue(bonuses, ability, key, base);
        if (ids.includes(id)) expect(actual).toBeCloseTo(result);
        else expect(actual).toBeUndefined();
    }

    const wanted = selected.map(([,r]) => r);
    const self: Props[] = [], enemy: Props[] = [], heals: number[] = [], hits: number[] = [];
    const shields: number[] = [], cooldowns: number[] = [];
    const specialValues: Props = {duration:7, rotating_glaives_duration:5, AbilityDuration:6, radius:500};
    const spell = {GetAbilityName:()=>ability, GetLevel:()=>1, IsItem:()=>false, GetCursorPosition:()=>0,
        GetSpecialValueFor:(key:string)=>specialValues[key] ?? 0};
    const blink = {GetCooldownTimeRemaining:()=>5, EndCooldown:vi.fn(), StartCooldown:(s:number)=>cooldowns.push(s)};
    const apply = (out: Props[]) => (_caster:unknown, source:unknown, name:string, params:Props) => {
        expect(source).toBe(spell);
        if (name === "modifier_orb_battle_shield") {
            expect(out).toBe(self);
            expect(params.duration).toBe(3);
            shields.push(params.amount);
            return;
        }
        const f = modifiers.get(name);
        if (!f || !ids.includes(f.orb)) throw new Error("Unexpected modifier " + name);
        const props = "props" in f ? f.props : "debuff" in f ? f.debuff?.props : undefined;
        const values: Props = {};
        for (const [key,value] of Object.entries(props ?? {})) values[key] = fxNum(value,spell.GetSpecialValueFor);
        out.push({...values,...params});
    };
    const parent = {GetTeamNumber:()=>2, GetAbilityCount:()=>0, GetAbsOrigin:()=>0, IsAlive:()=>true,
        IsHero:()=>true, GetStrength:()=>30, GetAverageTrueAttackDamage:()=>100, FindModifierByName:()=>undefined,
        AddNewModifier:apply(self), Heal:(hp:number)=>heals.push(hp),
        FindAbilityByName:(name:string)=>name===ability ? spell : name==="queenofpain_blink" ? blink : undefined};
    let vulnerable = false;
    const victim = {GetTeamNumber:()=>3, IsAlive:()=>true, IsBuilding:()=>false, IsRealHero:()=>true,
        GetMaxHealth:()=>1000, GetHealth:()=>500, GetHealthPercent:()=>vulnerable?50:90, IsStunned:()=>vulnerable,
        entindex:()=>7, FindModifierByName:()=>undefined, AddNewModifier:apply(enemy)};
    vi.stubGlobal("GameRules",{GetGameTime:()=>10});
    vi.stubGlobal("IsValidEntity",()=>true);
    vi.stubGlobal("DamageTypes",{PHYSICAL:1,MAGICAL:2});
    vi.stubGlobal("DamageFlag",{REFLECTION:1,NO_SPELL_AMPLIFICATION:2});
    vi.stubGlobal("ApplyDamage",(e:{damage:number,damage_type:number})=>{
        expect(e.damage_type).toBe(1);
        hits.push(e.damage);
        return e.damage;
    });
    for (const key of ["UnitTargetTeam","UnitTargetFlags","FindOrder"]) vi.stubGlobal(key,{});
    vi.stubGlobal("UnitTargetType",{HERO:1,BASIC:2});
    vi.stubGlobal("FindUnitsInRadius",(_team:number,_pos:number,_cache:unknown,r:number)=>r>=400?[victim]:[]);

    const fx = new FxEngine(parent as never);
    fx.refresh(bonuses);
    fx.think();
    expect(fx.outgoing(victim as never,undefined)).toBe(0);
    vulnerable = true;
    expect(fx.outgoing(victim as never,undefined)).toBe(wanted.reduce((n,r)=>n+(r.outgoing??0),0));
    if (!["bloodseeker_thirst","faceless_void_time_lock","luna_moon_glaive","drow_ranger_marksmanship"].includes(ability))
        fx.onCast(spell as never, victim as never);
    if (["bloodseeker_thirst","faceless_void_time_walk","faceless_void_time_lock"].includes(ability)) {
        const attack = () => fx.onAttack({target:victim,damage:100} as never);
        if (ability==="faceless_void_time_lock") {
            attack(); attack();
            expect(hits).toEqual([]);
        }
        attack();
    } else if (["bloodseeker_blood_bath","bloodseeker_rupture","queenofpain_shadow_strike",
        "queenofpain_scream_of_pain","queenofpain_sonic_wave"].includes(ability)) {
        fx.onDealt({unit:victim, inflictor:spell, damage:100, damage_flags:0} as never);
    }
    for (const [key,actual] of Object.entries({self,enemy,heal:heals,physical:hits,shield:shields,blinkCooldown:cooldowns})) {
        const expected = wanted.map(r=>r[key as keyof Result]).filter(v=>v!==undefined);
        expect(actual,key).toHaveLength(expected.length);
        expect(actual,key).toEqual(expect.arrayContaining(expected));
    }
}

for (const [hero,branch,ability,a,b] of rows) {
    describe(hero+" "+branch,()=>{
        const defs = UPGRADE_DEFS.filter(d=>d.hero==="npc_dota_hero_"+hero && d.branch===branch);
        const legends = defs.filter(d=>d.rarity==="legend");
        const pair = [a,b];
        it("две обычные фиолетовые и одна легендарка одной способности",()=>{
            const purple = defs.filter(d=>d.rarity==="purple" && !d.mech);
            expect(purple.map(d=>d.id).sort()).toEqual([a[0],b[0]].sort());
            expect(legends).toHaveLength(1);
            for (const d of [...purple,...legends]) expect(d.ability).toBe(ability);
        });
        for (const selected of [[a],[b],pair]) {
            it(selected.map(([id])=>id).join(" + ")+" до и после легендарки",()=>{
                check(ability,pair,selected);
                check(ability,pair,selected,legends[0].id);
            });
        }
    });
}
