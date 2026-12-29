import {it,expect,vi,beforeAll,beforeEach,afterAll} from "vitest";
import data from "../data/orbs/heroes/bloodseeker.json";
vi.mock("../src/vscripts/lib/registry",()=>({registerModifier:(_:string,c:unknown)=>c}));
vi.mock("../src/vscripts/core/legend_cue",()=>({legendCue:vi.fn()}));

const point=(x=0,y=0,z=0)=>({x,y,z});
let time=0, C:any;
const no=()=>false, yes=()=>true;
function unit(team:number,x:number){
    return {p:point(x),root:false,hp:40,alive:true,GetAbsOrigin(){return this.p;},GetTeamNumber:()=>team,IsAlive(){return this.alive;},
        IsRealHero:yes,IsIllusion:no,IsAttackImmune:no,IsInvulnerable:no,IsOutOfGame:no,GetPlayerOwner:()=>undefined,
        GetHealthPercent(){return this.hp;},GetHealth:()=>100,GetMaxHealth:()=>1000,IsRooted(){return this.root;},
        IsCurrentlyHorizontalMotionControlled:no,IsDisarmed:no,IsStunned:no,IsHexed:no,IsChanneling:no,IsCommandRestricted:no,
        CanEntityBeSeenByMyTeam:yes,PassivesDisabled:no,GetForwardVector:()=>point(1),FindAbilityByName:()=>({GetLevel:()=>1}),
        Heal:vi.fn(),Kill:vi.fn(),PerformAttack:vi.fn(),AddNewModifier:vi.fn(()=>({})),FindModifierByNameAndCaster:vi.fn(yes)};
}
function fixture(gather=false,awake=false){
    const h=unit(2,0),u=unit(3,500),m=new C();
    const code:Record<string,number>={};
    for(const o of data.orbs)if(o.r==="legend"||(gather&&o.id==="bs_m_gather"))code[o.id]=1;
    m.GetParent=()=>h;m.bonuses=()=>({awake,code});
    vi.stubGlobal("FindUnitsInRadius",()=>[u]);
    const r={GetAbilityName:()=>"bloodseeker_rupture"};
    return {h,u,m,r,tick(t:number){time=t;m.OnIntervalThink();},
        lethal(attacker=u){return m.GetModifierTotal_ConstantBlock({attacker,damage:150,damage_flags:0,inflictor:r});},
        attack(extra=false){m.OnTakeDamage({attacker:h,unit:u,damage:10,damage_category:1,no_attack_cooldown:extra});},
        order(){m.OnOrder({unit:h,target:u,order_type:4});},
        rite(){m.OnAbilityFullyCast({unit:h,ability:{GetAbilityName:()=>"bloodseeker_blood_bath",GetCursorPosition:()=>point(),
            GetSpecialValueFor:(key:string)=>key==="radius"?600:2.6}});},
        rupture(){m.OnAbilityFullyCast({unit:h,target:u,ability:r});},
        move(t:number,x:number){time=t;u.p=point(x);m.OnTakeDamage({attacker:h,unit:u,damage:100,damage_category:0,inflictor:r});m.OnIntervalThink();}};
}
beforeAll(async()=>{
    vi.stubGlobal("modifier_orb_bloodseeker_legend",null);
    C=(await import("../src/vscripts/modifiers/modifier_orb_bloodseeker_legend")).BloodseekerLegends;
});
beforeEach(()=>{
    time=0;
    for(const [key,value] of Object.entries({IsServer:yes,Vector:point,IsValidEntity:yes,GameRules:{GetGameTime:()=>time},
        ParticleManager:{CreateParticle:()=>1,SetParticleControl:vi.fn(),SetParticleControlEnt:vi.fn(),DestroyParticle:vi.fn(),ReleaseParticleIndex:vi.fn()},
        ParticleAttachment:{},EmitSoundOnLocationWithCaster:vi.fn(),GridNav:{IsTraversable:yes,IsBlocked:no},
        UnitOrder:{ATTACK_TARGET:4},DamageCategory:{ATTACK:1},DamageTypes:{MAGICAL:2},DamageFlag:{NON_LETHAL:128},
        UnitTargetTeam:{},UnitTargetType:{HERO:1,BASIC:2},UnitTargetFlags:{},FindOrder:{},GetGroundPosition:(p:any)=>p,ApplyDamage:vi.fn()}))
        vi.stubGlobal(key,value);
});
afterAll(()=>vi.unstubAllGlobals());

it("preserves ids and removes obsolete effects including duplicate purple pull",()=>{
    const legends=data.orbs.filter(a=>a.r==="legend");
    expect(legends.map(a=>a.id)).toEqual(["bs_l_rage","bs_l_rite","bs_l_thirst","bs_l_rupture"]);
    for(const a of [...legends,data.orbs.find(a=>a.id==="bs_m_gather")!]){
        expect(a.code).toBe(true);expect(a.fx).toBeUndefined();expect(a).not.toHaveProperty("mods");
    }
});
it("Q excludes self and extra attacks, releases healing on hit two and keeps cooldown",()=>{
    const f=fixture();
    expect(f.lethal(f.h)).toBe(0);expect(f.lethal()).toBe(51);
    f.attack(true);f.attack();expect(f.m.GetDisableHealing()).toBe(1);expect(f.m.GetMinHealth()).toBe(1);
    f.attack();expect(f.m.GetDisableHealing()).toBe(0);
    expect(f.h.Heal).toHaveBeenCalledWith(200,expect.anything());expect(ApplyDamage).toHaveBeenCalledWith(expect.objectContaining({damage:180}));
    f.tick(59);expect(f.lethal()).toBe(0);f.tick(60);expect(f.lethal()).toBe(51);
});
it("Q timeout retains the original killer and inflictor",()=>{
    const f=fixture();f.lethal();f.attack();f.tick(2);expect(f.h.Kill).toHaveBeenCalledWith(f.r,f.u);
});
it("W leaves the facing exit open and sweeps a target only once",()=>{
    const f=fixture();f.rite();f.tick(1.8);expect(f.u.AddNewModifier).not.toHaveBeenCalled();
    f.u.p=point(-400);f.tick(2);f.tick(2.01);expect(f.u.AddNewModifier).toHaveBeenCalledTimes(1);
    expect(f.u.AddNewModifier).toHaveBeenCalledWith(f.h,undefined,"modifier_knockback",expect.objectContaining({knockback_distance:220}));
});
it("W shares the 300 distance budget with Call of Blood",()=>{
    const f=fixture(true);f.u.p=point(-500);f.rite();f.tick(0.5);f.u.p=point(-200);f.tick(2.3);
    expect(f.u.AddNewModifier).toHaveBeenCalledTimes(1);
    expect(f.u.AddNewModifier).toHaveBeenCalledWith(f.h,undefined,"modifier_knockback",expect.objectContaining({knockback_distance:300}));
});
it("W spends only the remaining pull distance after a partial gather",()=>{
    const f=fixture(true);f.u.p=point(-250);f.rite();f.tick(0.5);
    f.u.p=point(-400);f.tick(2);f.tick(2.01);
    expect(f.u.AddNewModifier.mock.calls.map((c:any)=>c[3].knockback_distance)).toEqual([200,100]);
    expect(ApplyDamage).not.toHaveBeenCalled();
});
it("E does not leap automatically or through roots",()=>{
    const f=fixture();f.order();f.tick(1.8);f.tick(3.4);f.order();f.h.root=true;f.tick(3.6);
    expect(f.h.AddNewModifier).not.toHaveBeenCalled();
});
it.each([false,true])("E attacks only at the fixed landing point, dodge %s",dodge=>{
    const f=fixture();f.order();f.tick(1.5);f.order();f.tick(1.8);expect(f.h.AddNewModifier).toHaveBeenCalledOnce();
    f.h.p=point(500);if(dodge)f.u.p=point(720);f.tick(2.11);expect(f.h.PerformAttack).toHaveBeenCalledTimes(dodge?0:1);
});
it("R ignores initial damage and a blink, then caps healing at half movement damage",()=>{
    const f=fixture();f.rupture();f.move(0,500);f.move(0.1,1800);expect(f.m.clots).toHaveLength(0);
    f.move(0.2,1750);f.tick(4.2);expect(f.h.Heal).toHaveBeenCalledWith(50,expect.anything());
});
it("R victim can return to trample the clot and stationary attacks share its cooldown",()=>{
    const f=fixture();f.rupture();f.move(0.1,450);f.u.p=point(560);f.tick(0.2);f.u.p=point(450);f.tick(0.3);
    expect(f.m.clots).toHaveLength(0);f.tick(1);f.attack();expect(f.h.Heal).not.toHaveBeenCalled();
    f.tick(1.2);f.attack();f.attack();expect(f.h.Heal).toHaveBeenCalledOnce();expect(f.h.Heal).toHaveBeenCalledWith(140,f.r);
});
it("death clears heart, pulse and clots while the already cast rite finishes",()=>{
    const f=fixture();f.lethal();f.rite();f.order();f.rupture();f.move(0.1,450);f.tick(1.5);
    f.h.alive=false;f.m.OnDeath({unit:f.h});expect(f.m.GetDisableHealing()).toBe(0);
    expect(f.m.clots).toHaveLength(0);expect(f.m.prey).toBeUndefined();expect(f.m.rites).toHaveLength(1);
    f.tick(2.61);expect(f.m.rites).toHaveLength(0);expect(f.h.Kill).not.toHaveBeenCalled();
    expect(ParticleManager.DestroyParticle).toHaveBeenCalledTimes(20);
});
