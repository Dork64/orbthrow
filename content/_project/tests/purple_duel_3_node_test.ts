import {describe,it,expect,vi,beforeAll,beforeEach,afterAll} from "vitest";
import drow from "../data/orbs/heroes/drow_ranger.json";
import luna from "../data/orbs/heroes/luna.json";
const stats=vi.hoisted(()=>({code:{} as Record<string,number>,awake:false}));
vi.mock("../src/vscripts/core/orbstore",()=>({bonusesOf:()=>stats}));
vi.mock("../src/vscripts/lib/registry",()=>({registerModifier:(_:string,c:unknown)=>c}));
vi.mock("../src/vscripts/core/legend_cue",()=>({legendCue:vi.fn()}));
let D:any,L:any,t:number;
const p=(x=0,y=0,z=0)=>({x,y,z});
const vals:Record<string,number>={wave_count:3,arrow_count_per_wave:4,arrow_angle:50,arrow_width:90,arrow_speed:1300,
    arrow_damage_pct:100,arrow_range_base:475,arrow_range_multiplier:1,disable_range:300,AbilityDuration:1.5,
    rotating_glaives_duration:5,rotating_glaives_movement_radius:225,range:500,beam_interval:0.6,beams:6,radius:675};
function unit(x:number,team=2){
    return {pos:p(x),moving:true,GetTeamNumber:()=>team,GetAbsOrigin(){return this.pos;},IsAlive:()=>true,IsOutOfGame:()=>false,
        IsRealHero:()=>true,IsIllusion:()=>false,IsInvulnerable:()=>false,IsAttackImmune:()=>false,IsWard:()=>false,
        IsDebuffImmune:()=>false,GetStatusResistance:()=>0,GetForwardVector:()=>p(1),GetAverageTrueAttackDamage:()=>100,
        HasModifier:()=>false,FindModifierByNameAndCaster:vi.fn(),AddNewModifier:vi.fn(),RemoveModifierByName:vi.fn(),
        IsAttacking:()=>true,Interrupt:vi.fn(),EmitSound:vi.fn(),GetAttackTarget:vi.fn(),IsMoving(){return this.moving;},
        IsStunned:()=>false,IsHexed:()=>false,IsDisarmed:()=>false,IsRooted:()=>false,IsSilenced:()=>false,IsChanneling:()=>false,
        AttackReady:()=>true,GetSecondsPerAttack:()=>1,PerformAttack:vi.fn(),PassivesDisabled:()=>false,Script_GetAttackRange:()=>625,
        CanEntityBeSeenByMyTeam:()=>true,HasScepter:()=>false,GetIdealSpeed:()=>350,SetDayTimeVisionRange:vi.fn(),
        SetNightTimeVisionRange:vi.fn(),SetModelScale:vi.fn(),SetDeathXP:vi.fn(),SetMinimumGoldBounty:vi.fn(),SetMaximumGoldBounty:vi.fn()};
}
function fixture(l=false,branches="QWER"){
    const m=l?new L():new D(),h:any=unit(0,1),u=unit(600),ward=unit(380),others=[u];
    const skills:any={};
    stats.code={};
    for(const o of (l?luna:drow).orbs.filter(o=>o.r==="legend")){
        if(branches.includes(o.branch))stats.code[o.id]=1;
        skills[o.branch]={GetAbilityName:()=>o.ab,GetLevel:()=>1,GetCastPoint:()=>0.1,GetChannelTime:()=>1.75,
            GetSpecialValueFor:(k:string)=>vals[k],GetLevelSpecialValueNoOverride:(k:string)=>vals[k],
            GetAutoCastState:()=>true,IsOwnersManaEnough:()=>true,GetCursorPosition:()=>p(800),GetCursorTarget:()=>undefined};
    }
    h.FindAbilityByName=(n:string)=>Object.values(skills).find((s:any)=>s.GetAbilityName()===n);
    h.GetAttackTarget=()=>u;h.GetCurrentActiveAbility=()=>skills.E;
    h.GetPlayerOwnerID=()=>0;m.GetParent=()=>h;
    vi.stubGlobal("FindUnitsInRadius",(_:number,c:any,_a:any,r:number)=>others.filter(v=>Math.hypot(v.pos.x-c.x,v.pos.y-c.y)<=r));
    vi.stubGlobal("CreateUnitByName",vi.fn(()=>ward));
    const attack={attacker:h,target:u,record:1,original_damage:100};
    return {m,h,u,others,skills,ward,attack,tick(at:number){t=at;m.OnIntervalThink();},
        cast(key:string,target?:any){const e={unit:h,ability:skills[key],target};m.OnAbilityStart?.(e);m.OnAbilityExecuted(e);},
        hit(key:string){m.OnTakeDamage({unit:u,attacker:h,inflictor:skills[key],damage:50,damage_type:1});}};
}
beforeAll(async()=>{
    for(const name of ["drow_ranger_legend","drow_fan_slow","luna_legend","luna_pin","luna_rend","luna_dark"])
        vi.stubGlobal("modifier_orb_"+name,null);
    D=(await import("../src/vscripts/modifiers/modifier_orb_drow_ranger_legend")).modifier_orb_drow_ranger_legend;
    L=(await import("../src/vscripts/modifiers/modifier_orb_luna_legend")).modifier_orb_luna_legend;
});
const damage=vi.fn();
beforeEach(()=>{
    t=10;damage.mockClear();
    for(const [k,v] of Object.entries({Vector:p,IsServer:()=>true,IsValidEntity:()=>true,GameRules:{GetGameTime:()=>t},
        GridNav:{IsTraversable:()=>true,IsBlocked:()=>false},ParticleManager:{CreateParticle:()=>1,SetParticleControl:vi.fn(),
        DestroyParticle:vi.fn(),ReleaseParticleIndex:vi.fn()},ParticleAttachment:{WORLDORIGIN:0},ApplyDamage:damage,UTIL_Remove:vi.fn(),
        DamageTypes:{PHYSICAL:1,MAGICAL:2},DamageFlag:{NO_SPELL_LIFESTEAL:1,NO_SPELL_AMPLIFICATION:2},DamageCategory:{ATTACK:1},
        UnitTargetTeam:{ENEMY:2},UnitTargetType:{HERO:1,BASIC:2},UnitTargetFlags:{FOW_VISIBLE:1,NO_INVIS:2,MAGIC_IMMUNE_ENEMIES:4},
        FindOrder:{ANY:0,CLOSEST:1},DotaTeam:{NEUTRALS:4}}))vi.stubGlobal(k,v);
});
afterAll(()=>vi.unstubAllGlobals());

function pair(isLuna:boolean,branch:string){
    const f=fixture(isLuna,branch);
    const cards=(isLuna?luna:drow).orbs.filter(o=>o.branch===branch&&o.r==="purple"&&!("mech" in o&&o.mech));
    expect(cards).toHaveLength(2);
    for(const card of cards){
        expect(card.mods||card.fx?.length).toBeTruthy();
        expect(card.ru_d).toMatch(/легендаркой/);
        expect(card.en_d).toMatch(/legend/);
        stats.code[card.id]=1;
    }
    return f;
}
describe("Дуэльные фиолетовые",()=>{
    it.each([
        {advance:0,wide:false,push:190,hit:true},
        {advance:170,wide:false,push:330,hit:true},
        {advance:237,wide:false,push:330,hit:false},
        {advance:237,wide:true,push:397,hit:true},
        {advance:284,wide:true,push:430,hit:true},
        {advance:340,wide:true,push:430,hit:false},
    ])("Q сближение $advance, широкий гребень $wide, толчок $push",({advance,wide,push,hit})=>{
        const {m,u,attack,tick}=fixture(false,"Q");
        if(wide)stats.code.drow_p_chill=1;
        m.OnAttack(attack);m.OnAttackLanded(attack);
        u.pos=p(600-advance);
        const second={...attack,record:2};
        m.OnAttack(second);m.OnAttackLanded(second);
        const kb=u.AddNewModifier.mock.calls[0][3];
        expect(kb.knockback_distance).toBeCloseTo(push);
        u.pos=p(u.pos.x+kb.knockback_distance);tick(10.22);
        expect(damage).toHaveBeenCalledTimes(hit?1:0);
    });
    it.each([80,100,200])("Q сохраняет направление выстрела при боковом смещении %i",y=>{
        const {m,u,attack,tick}=fixture(false,"Q");
        stats.code.drow_p_chill=1;
        m.OnAttack(attack);m.OnAttackLanded(attack);
        u.pos=p(363,y);
        const second={...attack,record:2};
        m.OnAttack(second);m.OnAttackLanded(second);
        const kb=u.AddNewModifier.mock.calls[0][3],len=Math.hypot(363,y);
        // At x=760 the ray reaches y=167, 209 or 419. Only the first lies inside ±180.
        expect(kb.knockback_distance).toBeCloseTo(y===80?397*len/363:190);
        expect(kb.center_x).toBeCloseTo(363-100*363/len);
        expect(kb.center_y).toBeCloseTo(y-100*y/len);
        const scale=1+kb.knockback_distance/len;
        u.pos=p(363*scale,y*scale);tick(10.22);
        expect(damage).toHaveBeenCalledTimes(y===80?1:0);
    });
    it.each([false,true])("Q гребень с расширенной зоной и без корней, хватка %s",grip=>{
        const {m,u,attack,tick}=pair(false,"Q");
        if(!grip)delete stats.code.drow_p_grip;
        for(let i=0;i<2;i++){m.OnAttack(attack);m.OnAttackLanded(attack);}
        u.pos=p(710,170);tick(10.2);
        expect(u.AddNewModifier.mock.calls.map(c=>c[2])).toEqual(["modifier_knockback","modifier_stunned"]);
        expect(u.AddNewModifier.mock.calls[1][3].duration).toBe(grip?1.15:0.8);
        expect(drow.orbs.find(o=>o.id==="drow_p_grip")?.fx).toBeUndefined();
    });
    it("W поздний блок повышает предел ответа",()=>{
        const {m,u,cast,tick}=pair(false,"W");
        cast("W");tick(10.6);
        expect(m.GetModifierTotal_ConstantBlock({attacker:u,damage:650,damage_category:1})).toBe(650);
        expect(m.counter.damage).toBe(450);
    });
    it.each([false,true])("E берёт оставшееся время движущегося Multishot, прерывание %s",interrupt=>{
        const {m,h,cast,tick}=fixture(false,"E");
        let active=true;
        h.HasModifier=(n:string)=>active&&n==="modifier_drow_ranger_multishot";
        h.FindModifierByName=vi.fn(()=>({GetRemainingTime:()=>1.2}));
        cast("E");tick(10.1);
        expect(m.cast.interval).toBeCloseTo(0.555);
        tick(10.67);
        expect(m.cast.next).toBe(2);
        active=!interrupt;
        tick(10.70);
        if(interrupt)expect(m.cast).toBeUndefined();
        tick(11.23);
        expect(m.waves.some((w:any)=>w.last)).toBe(!interrupt);
        expect(m.cast).toBeUndefined();
        expect(h.FindModifierByName).toHaveBeenCalledTimes(1);
    });
    it("E без данных о времени сохраняет резервное расписание",()=>{
        const {m,h,cast,tick}=fixture(false,"E");
        h.HasModifier=(n:string)=>n==="modifier_drow_ranger_multishot";
        h.FindModifierByName=()=>({GetRemainingTime:()=>-1});
        cast("E");tick(10.1);
        expect(m.cast.interval).toBeCloseTo(0.765);
    });
    it("E последний залп считает каждую стрелу один раз даже в разных кадрах",()=>{
        const {m,h,u,cast}=fixture(false,"E");
        h.IsChanneling=()=>true;
        cast("E");
        for(let i=0;i<3;i++)m.volley(h,m.cast.at);
        const w=m.waves[2];
        const advance=(length:number)=>m.fly(h,w,w.start+length/w.speed);
        // Target at 600. Only the straight arrow reaches it at 510.5, then both neighbors join.
        advance(510.5);
        expect(damage.mock.calls.map(c=>c[0].damage)).toEqual([100]);
        advance(549.5);
        expect(damage.mock.calls.map(c=>c[0].damage)).toEqual([100,200]);
        u.pos=p(600,-30);
        advance(588.5);
        advance(627.5);
        expect(damage.mock.calls.map(c=>c[0].damage)).toEqual([100,200,50]);
        expect(u.AddNewModifier).toHaveBeenCalledTimes(1);
    });
    it("E при движении последний залп шире и быстрее предыдущего",()=>{
        const {m,h,cast,skills}=pair(false,"E");
        h.HasModifier=(n:string)=>n==="modifier_drow_ranger_multishot";
        skills.E.GetSpecialValueFor=(k:string)=>k==="arrow_speed"?1550:k==="arrow_width"?102:vals[k];
        cast("E");
        for(let i=0;i<3;i++){h.pos=p(i*50);m.volley(h,m.cast.at);}
        expect(m.waves.map((w:any)=>[w.origin.x,w.width,w.speed])).toEqual([[0,102,1550],[50,102,1550],[100,112,1700]]);
    });
    it("R выстрел с края сектора после 1,5 с",()=>{
        const {m,h,attack,tick}=pair(false,"R");
        m.OnAttack(attack);tick(11.65);h.pos=p(0,185);
        m.OnAttack(attack);expect(m.moving).toBeDefined();
    });
    it("Q обе атаки по тени после трёх секунд",()=>{
        const {m,u,attack,ward,cast,hit,tick}=pair(true,"Q");
        cast("Q",u);hit("Q");tick(13.2);
        for(let i=0;i<2;i++)m.OnAttackLanded({...attack,target:ward});
        expect(damage.mock.calls.map(c=>c[0].damage)).toEqual([85,85]);
        expect(m.shadow).toBeUndefined();
    });
    it("W выход на полсекунды сохраняет касания до долгого снижения брони",()=>{
        const {u,cast,hit,tick}=pair(true,"W");
        u.pos=p(225);cast("W");hit("W");tick(10.4);hit("W");
        u.pos=p(80);tick(10.5);tick(11);
        u.pos=p(225);tick(11.05);hit("W");tick(11.6);hit("W");
        expect(u.AddNewModifier).toHaveBeenCalledWith(expect.anything(),expect.anything(),"modifier_orb_luna_rend",{duration:5});
    });
    it("E три поздних приёма увеличивают урон каждого возврата",()=>{
        const {m,h,attack,tick}=pair(true,"E");
        m.OnAttackLanded(attack);
        for(let i=0;i<3;i++){h.pos=m.rally.point;tick(m.rally.at+0.55);tick(m.rally.at+0.01);}
        expect(damage.mock.calls.map(c=>Math.round(c[0].damage))).toEqual([70,110,150]);
    });
    it("R усиленный прыжок готов через 1,2 с",()=>{
        const {m,cast,tick,attack}=pair(true,"R");
        cast("R");tick(10.15);m.OnAttack(attack);
        expect(m.leapReady).toBeCloseTo(11.35);
        tick(10.41);expect(damage.mock.calls[0][0].damage).toBe(125);
    });
});
