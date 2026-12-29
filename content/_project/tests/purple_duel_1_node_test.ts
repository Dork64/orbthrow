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
function fixture(ids:string[],awake=false){
    const h=unit(2,0),u=unit(3,500),m=new C();
    const code:Record<string,number>={};
    for(const o of data.orbs)if(ids.includes(o.id))code[o.id]=1;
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

it("keeps eight independent duel effects without requiring a legendary or a kill",()=>{
    const effects=data.orbs.filter(o=>o.id.startsWith("bs_p_")).map(o=>[o.branch,o.id,o.fx]);
    expect(effects).toEqual([
        ["Q","bs_p_frenzy",[{t:"buff",dur:"duration",props:{as:35}}]],
        ["Q","bs_p_redrhythm",[{t:"buff",dur:"duration",props:{ls:14}}]],
        ["W","bs_p_curse",[{t:"hit",by:"ab",heroOnly:1,debuff:{props:{ms:-20,healred:25},dur:2.5}}]],
        ["W","bs_p_sacrifice",[{t:"buff",dur:3,props:{ms:8},shield:{base:140,dur:3}}]],
        ["E","bs_p_scent",[{t:"vs",lowhp:60,pct:9}]],
        ["E","bs_p_hamstring",[{t:"hit",by:"attack",heroOnly:1,debuff:{props:{ms:-15},dur:2}}]],
        ["R","bs_p_hemorrhage",[{t:"hit",by:"ab",heroOnly:1,debuff:{props:{healred:35},dur:2.5}}]],
        ["R","bs_p_trophy",[{t:"buff",dur:"duration",props:{ms:14}}]],
    ]);
    const f=fixture(effects.map(([,id])=>String(id)));
    expect(f.lethal()).toBe(0);
    f.rite();f.order();f.rupture();f.tick(1.5);f.order();f.tick(1.8);f.move(2,450);
    expect(f.h.AddNewModifier).not.toHaveBeenCalled();
    expect(f.m.rites).toHaveLength(0);expect(f.m.clots).toHaveLength(0);
});
it("Q allows late attacks and restores 27% only on the second hit",()=>{
    const f=fixture(["bs_l_rage","bs_p_frenzy","bs_p_redrhythm"]);
    f.lethal();f.tick(2.1);f.attack();expect(f.h.Heal).not.toHaveBeenCalled();
    f.attack();expect(f.h.Heal).toHaveBeenCalledWith(270,expect.anything());
    expect(f.h.Kill).not.toHaveBeenCalled();
});
it.each([false,true])("W extends the pull and adds damage once, awake %s",awake=>{
    const f=fixture(["bs_l_rite","bs_p_curse","bs_p_sacrifice"],awake);
    f.u.p=point(-400);f.rite();f.tick(2);f.tick(2.01);
    expect(f.u.AddNewModifier).toHaveBeenCalledWith(f.h,undefined,"modifier_knockback",expect.objectContaining({knockback_distance:280}));
    expect(ApplyDamage).toHaveBeenCalledOnce();
    expect(ApplyDamage).toHaveBeenCalledWith(expect.objectContaining({damage:awake?180:60}));
});
it("W respects the combined pull cap with both purples",()=>{
    const f=fixture(["bs_m_gather","bs_l_rite","bs_p_curse","bs_p_sacrifice"]);
    f.u.p=point(-250);f.rite();f.tick(0.5);f.u.p=point(-400);f.tick(2);
    expect(f.u.AddNewModifier.mock.calls.map((c:any)=>c[3].knockback_distance)).toEqual([200,100]);
});
it.each([55,60])("E fast pulse below 60 and wider landing at %i percent",hp=>{
    const f=fixture(["bs_l_thirst","bs_p_scent","bs_p_hamstring"]);
    f.u.hp=hp;f.order();f.tick(1.5);f.order();f.tick(1.8);
    f.h.p=point(500);f.u.p=point(670);f.tick(2.11);
    expect(f.h.PerformAttack).toHaveBeenCalledTimes(hp<60?1:0);
});
it("R accelerates stationary strikes and clot travel while retaining shared cooldown",()=>{
    const f=fixture(["bs_l_rupture","bs_p_hemorrhage","bs_p_trophy"]);
    f.rupture();f.tick(0.39);f.attack();expect(f.h.Heal).not.toHaveBeenCalled();
    f.tick(0.41);f.attack();expect(f.h.Heal).toHaveBeenCalledWith(140,f.r);
    f.move(1,475);expect(f.m.clots).toHaveLength(0);
    f.move(1.5,450);f.tick(1.74);expect(f.m.clots[0].p.x).toBe(450);
    f.tick(1.8);expect(f.m.clots[0].p.x).toBeLessThan(450);
});
