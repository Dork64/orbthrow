import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import qop from "../data/orbs/heroes/queenofpain.json";
import voidData from "../data/orbs/heroes/faceless_void.json";

const {stats,cue}=vi.hoisted(()=>({stats:{code:{} as Record<string,number>,awake:false},cue:vi.fn()}));
vi.mock("../src/vscripts/lib/registry",()=>({registerModifier:(_:string,c:unknown)=>c}));
vi.mock("../src/vscripts/core/orbstore",()=>({bonusesOf:()=>stats}));
vi.mock("../src/vscripts/core/legend_cue",()=>({legendCue:cue}));
let Queen:any,Void:any,t=1;
const pos=(x=0,y=0,z=0)=>({x,y,z});
const values:Record<string,number>={projectile_speed:900,duration_damage:100,damage_interval:3,area_of_effect:600,damage:400,
    distance:900,starting_aoe:100,final_aoe:450,knockback_distance:350,knockback_duration:1.4,backtrack_duration:2,radius:500,duration:4};
function unit(x:number,team=2){
    return {p:pos(x),hp:1000,alive:true,visible:true,stunned:false,GetPlayerOwnerID:()=>0,GetTeamNumber:()=>team,GetHealth(){return this.hp;},
        IsAlive(){return this.alive;},GetMaxHealth:()=>2000,IsRealHero:()=>true,IsIllusion:()=>false,IsInvulnerable:()=>false,
        IsOutOfGame:()=>false,IsStunned(){return this.stunned;},IsHexed:()=>false,GetAbsOrigin(){return this.p;},SetAbsOrigin(p:any){this.p=p;},
        Heal:vi.fn(),GetAverageTrueAttackDamage:()=>200,GetBaseAttackRange:()=>150,Script_GetAttackRange:()=>150,GetHullRadius:()=>24,
        CanEntityBeSeenByMyTeam:(u:any)=>u.visible,GetAttackTarget:()=>undefined,GetAggroTarget:()=>undefined,PassivesDisabled:()=>false,
        IsDisarmed:()=>false,FindModifierByNameAndCaster:vi.fn(),AddNewModifier:vi.fn(),FindAbilityByName:vi.fn()};
}
const damage=vi.fn(({damage})=>damage/2),line=vi.fn(),radius=vi.fn();
function setup(ctor:any,id:string){
    const h=unit(0,1),u=unit(100),m=new ctor(),a:any={};
    m.GetParent=()=>h;
    for(const o of (ctor===Queen?qop:voidData).orbs.filter(o=>o.r==="legend")){
        if(o.id===id){
            stats.code[id]=1;
            for(const p of [...qop.orbs,...voidData.orbs])if(p.ab===o.ab&&p.id.includes("_p_"))stats.code[p.id]=1;
        }
        a[o.id]={GetAbilityName:()=>o.ab,GetCursorTarget:()=>u,GetCursorPosition:()=>pos(100,0),GetSpecialValueFor:(k:string)=>values[k]??0,
            GetLevel:()=>1,OnSpellStart:vi.fn(),IsItem:()=>false,IsToggle:()=>false,GetAbilityType:()=>0,EndCooldown:vi.fn()};
    }
    h.FindAbilityByName.mockImplementation((name:string)=>Object.values(a).find((b:any)=>b.GetAbilityName()===name));
    h.GetAttackTarget=()=>u as any;
    line.mockReturnValue([u]);
    radius.mockReturnValue([u]);
    return {m,h,u,a,cast(id:string){const e={ability:a[id],unit:h,target:u};m.OnAbilityExecuted(e);m.OnAbilityFullyCast(e);},
        tick(time:number){t=time;m.OnIntervalThink();},attack:{attacker:h,target:u,record:1,no_attack_cooldown:false}};
}
beforeAll(async()=>{
    for(const k of ["queenofpain_legend","queenofpain_wing","faceless_void_legend","faceless_void_future"])vi.stubGlobal("modifier_orb_"+k,null);
    const q=await import("../src/vscripts/modifiers/modifier_orb_queenofpain_legend");
    Queen=q.modifier_orb_queenofpain_legend;

    Void=(await import("../src/vscripts/modifiers/modifier_orb_faceless_void_legend")).modifier_orb_faceless_void_legend;
});
beforeEach(()=>{
    t=1;stats.code={};stats.awake=false;vi.clearAllMocks();
    for(const [k,v] of Object.entries({IsServer:()=>true,IsValidEntity:()=>true,GameRules:{GetGameTime:()=>t},Vector:pos,EmitSoundOn:vi.fn(),
        ApplyDamage:damage,FindUnitsInLine:line,FindUnitsInRadius:radius,UnitTargetTeam:{ENEMY:2},UnitTargetType:{HERO:1,BASIC:2},
        UnitTargetFlags:{NONE:0,MAGIC_IMMUNE_ENEMIES:16},FindOrder:{ANY:0},ParticleAttachment:{WORLDORIGIN:0,ABSORIGIN_FOLLOW:1},
        ParticleManager:{CreateParticle:vi.fn(()=>5),SetParticleControl:vi.fn(),DestroyParticle:vi.fn(),ReleaseParticleIndex:vi.fn()},
        DamageCategory:{ATTACK:1},DamageTypes:{PHYSICAL:1,MAGICAL:2,PURE:4},DamageFlag:{REFLECTION:16,HPLOSS:32,NO_SPELL_AMPLIFICATION:1024},
        AbilityTypes:{BASIC:0},GetGroundPosition:(p:any)=>p,FindClearSpaceForUnit:vi.fn(),UnitOrder:{MOVE_TO_POSITION:1,STOP:21,HOLD_POSITION:10}}))vi.stubGlobal(k,v);
});
afterAll(()=>vi.unstubAllGlobals());

describe("Duel purples",()=>{
    for(const data of [qop,voidData]){
        for(const branch of ["Q","W","E","R"]){
            it(data.hero+" "+branch+" offers two standalone effects",()=>{
                const pair=data.orbs.filter(o=>o.branch===branch&&o.id.includes("_p_"));
                expect(pair).toHaveLength(2);
                for(const o of pair){
                    expect(o.r).toBe("purple");
                    expect(o.fx?.length).toBeGreaterThan(0);
                    expect(o.fx?.some(f=>f.t==="kill")).toBe(false);
                    expect(o.ru_d).toMatch(/легендар(?:н|к)/i);
                    expect(o.en_d).toMatch(/legendary/i);
                }
            });
        }
    }
    it.each([[375,2,100],[820,4,45]])("heals on either thread endpoint at %i",(x,count,heal)=>{
        const {m,h,u,a,cast,tick}=setup(Queen,"qop_l_strike");
        u.FindModifierByNameAndCaster.mockReturnValue({GetRemainingTime:()=>13,GetDuration:()=>13,SetDuration:vi.fn()});
        u.p=pos(x);cast("qop_l_strike");
        m.OnTakeDamage({attacker:h,unit:u,inflictor:a.qop_l_strike});tick(1.1);
        expect(damage).toHaveBeenCalledTimes(count);
        if(x>800)expect(damage.mock.calls[3][0].damage).toBe(80);
        expect(h.Heal).toHaveBeenCalledWith(heal,a.qop_l_strike);
    });
    it("widens Blink, extends the landing zone and prolongs the wing",()=>{
        const {m,h,u,a}=setup(Queen,"qop_l_blink");
        const e={unit:h,ability:a.qop_l_blink};
        m.OnAbilityStart(e);h.p=pos(410);m.OnAbilityFullyCast(e);
        expect(line.mock.calls[0][4]).toBe(140);
        expect(u.AddNewModifier.mock.calls[0][3].duration).toBe(1.9);
    });
    it("extends the blocked scream and refunds Blink once",()=>{
        const {m,h,u,a,cast,tick}=setup(Queen,"qop_l_scream");
        const blink={GetCooldownTimeRemaining:()=>4,EndCooldown:vi.fn(),StartCooldown:vi.fn()};
        h.FindAbilityByName.mockReturnValue(blink);
        a.qop_l_scream.OnSpellStart.mockImplementation(()=>{
            expect(m.GetModifierOverrideAbilitySpecialValue({ability:a.qop_l_scream,ability_special_value:"area_of_effect"})).toBe(750);
        });
        cast("qop_l_scream");
        m.GetModifierTotal_ConstantBlock({attacker:u,damage:120,damage_category:1,damage_flags:0});
        tick(1.1);tick(1.2);
        expect(a.qop_l_scream.OnSpellStart).toHaveBeenCalledOnce();
        expect(blink.StartCooldown).toHaveBeenCalledWith(2.5);
    });
    it("steers farther and finishes a wounded hero in the wider crest",()=>{
        const {m,u,cast,tick}=setup(Queen,"qop_l_wave");
        u.p=pos(100,115);u.hp=900;cast("qop_l_wave");
        expect(m.wave.budget).toBeCloseTo(70*Math.PI/180);
        tick(1.15);tick(1.5);
        expect(damage.mock.calls.map(([e])=>e.damage)).toEqual([400,240]);
    });
    it("extends the wound, boosts its attack and caps healing separately",()=>{
        const {m,h,u,a,tick,attack}=setup(Void,"void_l_walk");
        m.OnTakeDamage({unit:h,attacker:u,damage:900,damage_flags:0});
        const e={unit:h,ability:a.void_l_walk};
        m.OnAbilityExecuted(e);h.hp+=900;m.OnAbilityFullyCast(e);tick(4.5);
        m.OnAttackLanded(attack);m.OnAttackLanded(attack);
        expect(damage.mock.calls.map(([hit])=>hit.damage)).toEqual([630]);
    });
    it("retaliates after four seconds at 950 even without enemy cooldowns",()=>{
        const {m,u,cast,tick}=setup(Void,"void_l_dilation");
        cast("void_l_dilation");u.p=pos(950);tick(5.5);m.OnAttack({attacker:u});
        expect(damage.mock.calls[0][0].damage).toBeCloseTo(230);
    });
    it("recharges the windup earlier while extending its slow",()=>{
        const {m,u,tick,attack}=setup(Void,"void_l_lock");
        m.OnAttackStart(attack);m.OnAttackCancelled(attack);
        tick(5.2);m.OnAttackStart(attack);expect(damage).toHaveBeenCalledOnce();
        tick(5.3);m.OnAttackStart(attack);expect(damage).toHaveBeenCalledTimes(2);
        expect(u.AddNewModifier.mock.calls[0][3].duration).toBe(0.6);
    });
    it("heals from actual hero damage including the wider repeat line",()=>{
        const {m,h,cast,tick,attack}=setup(Void,"void_l_chrono");
        cast("void_l_chrono");m.OnAttackLanded(attack);h.p=pos(250);m.OnAttackLanded(attack);
        tick(5.6);tick(5.79);
        expect(line.mock.calls[0][4]).toBe(120);
        expect(h.Heal.mock.calls.map(([amount])=>amount)).toEqual([25,12.5]);
    });
});
