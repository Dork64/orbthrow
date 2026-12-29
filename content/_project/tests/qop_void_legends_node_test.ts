import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import qop from "../data/orbs/heroes/queenofpain.json";
import voidData from "../data/orbs/heroes/faceless_void.json";

const {stats,cue}=vi.hoisted(()=>({stats:{code:{} as Record<string,number>,awake:false},cue:vi.fn()}));
vi.mock("../src/vscripts/lib/registry",()=>({registerModifier:(_:string,c:unknown)=>c}));
vi.mock("../src/vscripts/core/orbstore",()=>({bonusesOf:()=>stats}));
vi.mock("../src/vscripts/core/legend_cue",()=>({legendCue:cue}));
let Queen:any,Void:any,Wing:any,t=1;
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
function setup(ctor:any,branches="QWER"){
    const h=unit(0,1),u=unit(100),m=new ctor(),a:any={};
    m.GetParent=()=>h;
    for(const o of (ctor===Queen?qop:voidData).orbs.filter(o=>o.r==="legend")){
        if(branches.includes(o.branch))stats.code[o.id]=1;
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
    Wing=q.RazorWing;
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

describe("Queen of Pain",()=>{
    it.each([[250,2,7],[801,3,4],[800,0,13]])("checks the endpoint %i after primary impact", (x,n,left)=>{
        const {m,h,u,a,cast,tick}=setup(Queen);
        const dot={GetRemainingTime:()=>13,GetDuration:()=>13,SetDuration:vi.fn()};
        u.FindModifierByNameAndCaster.mockReturnValue(dot);
        u.p=pos(550);cast("qop_l_strike");tick(1.1);
        m.OnTakeDamage({attacker:h,unit:unit(100),inflictor:a.qop_l_strike});
        m.OnTakeDamage({attacker:h,unit:u,inflictor:a.qop_l_strike});tick(1.2);
        expect(damage).not.toHaveBeenCalled();
        u.p=pos(x);tick(1.3);tick(1.4);
        expect(damage).toHaveBeenCalledTimes(n);
        if(n)expect(dot.SetDuration).toHaveBeenCalledWith(left,true);
        if(x===250)expect(h.Heal).toHaveBeenCalledWith(100,a.qop_l_strike);
        else expect(h.Heal).not.toHaveBeenCalled();
    });
    it("dispel breaks the thread",()=>{
        const {m,h,u,a,cast,tick}=setup(Queen);
        cast("qop_l_strike");m.OnTakeDamage({attacker:h,unit:u,inflictor:a.qop_l_strike});tick(1.2);
        expect(m.threads.size).toBe(0);
    });
    it("only cuts crossed units and counters a regular swing once",()=>{
        const {m,h,u,a}=setup(Queen),past=unit(310);
        line.mockReturnValue([u,past]);
        const event={unit:h,ability:a.qop_l_blink};
        m.OnAbilityStart(event);h.p=pos(300);m.OnAbilityFullyCast(event);
        expect(u.AddNewModifier).toHaveBeenCalledWith(h,event.ability,"modifier_orb_queenofpain_wing",{duration:1.4});
        expect(past.AddNewModifier).not.toHaveBeenCalled();
        const wing=new Wing();
        Object.assign(wing,{GetParent:()=>u,GetCaster:()=>h,GetAbility:()=>event.ability,Destroy:vi.fn()});
        wing.OnAttack({attacker:u,no_attack_cooldown:true});
        expect(wing.GetModifierMiss_Percentage()).toBe(100);
        wing.OnAttack({attacker:u});wing.OnAttack({attacker:u});
        expect(damage).toHaveBeenCalledTimes(2);
    });
    it("ordinary Scream with only legendary Blink cannot block or counter",()=>{
        const {m,u,a,cast,tick}=setup(Queen,"W");
        cast("qop_l_scream");
        expect(m.GetModifierTotal_ConstantBlock({attacker:u,damage:800,damage_category:1,damage_flags:0})).toBe(0);
        tick(1.03);tick(1.5);
        expect(a.qop_l_scream.OnSpellStart).not.toHaveBeenCalled();
        expect(damage).not.toHaveBeenCalled();
    });
    it("blocks only the first direct attack and releases a single scream",()=>{
        const {m,h,u,a,cast,tick}=setup(Queen);
        cast("qop_l_scream");
        const hit={attacker:u,damage:800,damage_category:1,damage_flags:0};
        for(const patch of [{attacker:h},{damage_flags:16},{inflictor:a.qop_l_strike},{damage_category:0}])
            expect(m.GetModifierTotal_ConstantBlock({...hit,...patch})).toBe(0);
        expect(m.GetModifierTotal_ConstantBlock(hit)).toBe(500);
        expect(m.GetModifierTotal_ConstantBlock(hit)).toBe(0);
        tick(1.03);tick(1.5);
        expect(a.qop_l_scream.OnSpellStart).toHaveBeenCalledOnce();
        expect(damage.mock.calls[0][0].damage).toBe(500);
    });
    it("times out without a bonus and leaves auto screams alone",()=>{
        const {m,a,cast,tick}=setup(Queen);
        cast("qop_l_scream");tick(1.44);
        expect(m.GetModifierOverrideAbilitySpecial({ability:a.qop_l_scream,ability_special_value:"area_of_effect"})).toBe(0);
        expect(a.qop_l_scream.OnSpellStart).not.toHaveBeenCalled();
        tick(1.46);expect(a.qop_l_scream.OnSpellStart).toHaveBeenCalledOnce();expect(damage).not.toHaveBeenCalled();
    });
    it("dismount leaves one forward wave with one center finisher",()=>{
        const {m,h,u,cast,tick}=setup(Queen);
        cast("qop_l_wave");tick(1.12);
        m.OnOrder({unit:h,order_type:21});const p=h.p;
        tick(1.6);tick(2);tick(2.1);
        expect(h.p).toBe(p);expect(u.AddNewModifier).toHaveBeenCalledOnce();
        expect(damage.mock.calls.map(([e])=>e.damage)).toEqual([400,140]);
    });
    it("limits cumulative steering even after reversing direction",()=>{
        const {m,h,cast,tick}=setup(Queen);
        cast("qop_l_wave");
        for(const [y,time] of [[1000,1.3],[-1000,1.6]]){
            m.OnOrder({unit:h,order_type:1,new_pos:pos(0,y)});tick(time);
        }
        expect(m.wave.budget).toBeCloseTo(0);
        h.stunned=true;tick(1.7);expect(m.wave.riding).toBe(false);
    });
});
describe("Faceless Void",()=>{
    it("ordinary Time Walk with only legendary Time Lock cannot charge the next hit",()=>{
        const {m,h,u,a,attack}=setup(Void,"E");
        m.OnTakeDamage({unit:h,attacker:u,damage:900,damage_flags:0});
        const e={unit:h,ability:a.void_l_walk};m.OnAbilityExecuted(e);h.hp+=200;m.OnAbilityFullyCast(e);
        m.OnAttackLanded(attack);
        expect(damage).not.toHaveBeenCalled();
    });
    it.each([[0,100],[200,250],[900,500]])("charges only actual hero healing %i, capped at 20%%", (heal,expected)=>{
        const {m,h,u,a,attack}=setup(Void);
        m.OnTakeDamage({unit:h,attacker:u,damage:900,damage_flags:0});
        const e={unit:h,ability:a.void_l_walk};m.OnAbilityExecuted(e);h.hp+=heal;m.OnAbilityFullyCast(e);
        m.OnAttackLanded({...attack,no_attack_cooldown:true});m.OnAttackLanded(attack);m.OnAttackLanded(attack);
        expect(damage.mock.calls.map(([e])=>e.damage)).toEqual([expected]);
    });
    it("keeps the pre-heal snapshot when Time Walk heals before execution",()=>{
        const {m,h,u,a,attack}=setup(Void);
        m.OnTakeDamage({unit:h,attacker:u,damage:300,damage_flags:0});
        const e={unit:h,ability:a.void_l_walk};
        m.OnAbilityStart(e);h.hp+=200;m.OnAbilityExecuted(e);m.OnAbilityFullyCast(e);
        m.OnAttackLanded(attack);
        expect(damage.mock.calls.map(([hit])=>hit.damage)).toEqual([250]);
    });
    it("marks enemies without cooldowns and gates counters by sight, range and second",()=>{
        const {m,h,u,a,cast,tick}=setup(Void);
        cast("void_l_dilation");
        const e={attacker:u,target:h};
        u.visible=false;m.OnAttack(e);u.visible=true;u.p=pos(851);m.OnAttack(e);u.p=pos(850);
        m.OnAttack(e);m.OnAttack(e);tick(2.01);m.OnAttack(e);
        expect(damage).toHaveBeenCalledTimes(2);
        for(const patch of [{IsItem:()=>true},{IsToggle:()=>true},{GetAbilityType:()=>1}])
            m.OnAbilityFullyCast({unit:u,ability:{...a.void_l_lock,...patch}});
        expect(a.void_l_walk.EndCooldown).not.toHaveBeenCalled();
        for(let i=0;i<2;i++)m.OnAbilityFullyCast({unit:u,ability:a.void_l_lock});
        expect(a.void_l_walk.EndCooldown).toHaveBeenCalledOnce();
        tick(5.1);m.OnAttack(e);expect(damage).toHaveBeenCalledTimes(2);
    });
    it("cancelling loses guaranteed bash while the lead hit stays on cooldown",()=>{
        const {m,a,attack,tick}=setup(Void);
        const roll={ability:a.void_l_lock,ability_special_value:"chance_pct"};
        m.OnAttackStart({...attack,no_attack_cooldown:true});m.OnAttackRecord(attack);m.OnAttackStart(attack);
        expect(m.GetModifierOverrideAbilitySpecial(roll)).toBe(1);
        m.OnAttackCancelled(attack);m.OnAttackStart(attack);
        expect(m.GetModifierOverrideAbilitySpecial(roll)).toBe(0);
        expect(damage).toHaveBeenCalledOnce();tick(6.1);
        m.OnAttackStart({...attack,record:2});expect(m.GetModifierOverrideAbilitySpecialValue()).toBe(100);
        expect(damage).toHaveBeenCalledTimes(2);
    });
    it("leaves one imprint per quadrant and weakens subsequent lines",()=>{
        const {m,h,u,cast,tick,attack}=setup(Void);
        cast("void_l_chrono");expect(m.GetModifierAttackRangeBonus()).toBe(450);
        for(const x of [0,20,250,650]){h.p=pos(x);m.OnAttackLanded(attack);}
        expect(m.spheres[0].slots.size).toBe(2);expect(m.GetModifierAttackRangeBonus()).toBe(0);
        tick(5.01);tick(5.54);expect(damage).not.toHaveBeenCalled();
        tick(5.6);tick(5.79);expect(damage.mock.calls.map(([e])=>e.damage)).toEqual([200,80]);
        expect(u.AddNewModifier).not.toHaveBeenCalled();expect(m.spheres.length).toBe(0);
    });
});
