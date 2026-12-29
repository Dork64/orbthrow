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
describe("Drow Ranger",()=>{
    it("Gust без легендарной Q отражает удар, но не создаёт ледяной гребень",()=>{
        const {m,u,attack,tick,cast}=fixture(false,"W");
        m.OnAttack(attack);m.OnAttackLanded(attack);cast("W");
        expect(m.GetModifierTotal_ConstantBlock({attacker:u,damage:650,original_damage:700,damage_category:1})).toBe(650);
        u.pos=p(760);tick(10.2);tick(10.5);
        expect(damage.mock.calls.map(c=>c[0].damage)).toEqual([400]);
    });
    it.each([0,200])("Q проверяет поперечный уход %i и единственную попытку",y=>{
        const {m,u,attack,tick}=fixture();
        for(let i=0;i<3;i++){m.OnAttack(attack);m.OnAttackLanded(attack);}
        expect(u.AddNewModifier).toHaveBeenCalledTimes(1);
        u.pos=p(760,y);tick(10.2);
        expect(damage).toHaveBeenCalledTimes(y?0:1);
        if(!y)expect(u.AddNewModifier.mock.calls[1][3].duration).toBe(0.8);
    });
    it("Gust разбивает гребень и отражает лишь один фронтальный удар",()=>{
        const {m,u,attack,tick,cast}=fixture();
        m.OnAttack(attack);m.OnAttackLanded(attack);cast("W");
        const block=(attacker:any)=>m.GetModifierTotal_ConstantBlock({attacker,damage:650,original_damage:700,damage_category:1});
        expect(block(unit(-400))).toBe(0);expect(block(u)).toBe(650);expect(block(u)).toBe(0);
        u.pos=p(760);tick(10.2);tick(10.5);
        expect(damage.mock.calls.map(c=>c[0].damage)).toEqual([240,400]);
    });
    it("E в движении отслеживает штатный модификатор и длительность из KV",()=>{
        const {m,h,skills,cast,tick}=fixture();
        skills.E.GetChannelTime=()=>0;
        const special=skills.E.GetSpecialValueFor;
        skills.E.GetSpecialValueFor=(k:string)=>k==="AbilityChannelTime"?1.75:special(k);
        h.HasModifier=(name:string)=>name==="modifier_drow_ranger_multishot";
        cast("E");tick(10.09);
        expect(m.waves).toHaveLength(1);
        expect(m.cast.interval).toBeCloseTo(0.765);
        h.HasModifier=()=>false;tick(10.9);
        expect(m.cast).toBeUndefined();
    });
    it("E сохраняет выпущенные стрелы, прерывание отменяет следующие",()=>{
        const {m,h,cast,tick}=fixture();h.IsChanneling=()=>true;cast("E");tick(10.09);
        h.IsChanneling=()=>false;tick(10.55);tick(11);
        expect(m.cast).toBeUndefined();expect(m.waves).toHaveLength(0);
    });
    it("E центральные стрелы финала независимо наносят тройной урон",()=>{
        const {h,cast,tick}=fixture();h.IsChanneling=()=>true;cast("E");
        for(let i=1;i<=90;i++)tick(10+i*0.03);
        expect(damage.mock.calls.at(-1)?.[0].damage).toBe(300);
    });
    it("R сектор гарантирует срабатывание и ровно один выстрел на ходу",()=>{
        const {m,h,skills,attack,tick}=fixture();m.OnAttack(attack);h.pos=p(0,120);
        const e={ability:skills.R,ability_special_value:"chance"};
        expect(m.GetModifierOverrideAbilitySpecial(e)).toBe(1);expect(m.GetModifierOverrideAbilitySpecialValue(e)).toBe(100);
        m.OnAttack(attack);tick(11.1);tick(11.2);expect(h.PerformAttack).toHaveBeenCalledTimes(1);
    });
});
describe("Luna",()=>{
    it("С одной W обычный Lucent Beam не создаёт тень",()=>{
        const {u,cast,hit}=fixture(true,"W");
        cast("Q",u);hit("Q");
        expect(CreateUnitByName).not.toHaveBeenCalled();
    });
    it("Q игнорирует лучи Eclipse, тень принимает только два попадания",()=>{
        const {m,ward,attack,u,hit,cast}=fixture(true);hit("Q");expect(m.shadow).toBeUndefined();
        cast("Q",u);hit("Q");for(let i=0;i<3;i++)m.OnAttackLanded({...attack,target:ward});
        expect(damage.mock.calls.map(c=>c[0].damage)).toEqual([75,75]);expect(m.shadow).toBeUndefined();
    });
    it("W на 1 уровне даёт один разрыв после трёх новых контактов",()=>{
        const {u,cast,hit,tick}=fixture(true);u.pos=p(225);cast("W");
        for(let i=0;i<8;i++){tick(10.4+i*360/(4*160));hit("W");}
        expect(damage).toHaveBeenCalledTimes(1);expect(damage.mock.calls[0][0].damage).toBe(175);
    });
    it("W после выхода на 0,4 с теряет зацеп",()=>{
        const {u,m,cast,hit,tick}=fixture(true);u.pos=p(225);cast("W");hit("W");u.pos=p(100);tick(10.1);tick(10.51);
        expect(m.orbit.unit).toBeUndefined();
    });
    it("E при наличии отскока не запускается, в дуэли возвращается три раза",()=>{
        const {h,m,attack,others,tick}=fixture(true);others.push(unit(700));m.OnAttackLanded(attack);
        expect(m.rally).toBeUndefined();others.pop();m.OnAttackLanded(attack);
        for(let i=0;i<3;i++){h.pos=m.rally.point;tick(m.rally.at+0.01);tick(m.rally.at+0.01);}
        expect(damage.mock.calls.map(c=>Math.round(c[0].damage))).toEqual([60,100,140]);expect(m.rally).toBeUndefined();
    });
    it("R не теряет прыжок на замахе, повторная атака не даёт второй прыжок",()=>{
        const {h,m,cast,tick,attack}=fixture(true);cast("R");tick(10.15);m.OnAttackStart(attack);
        h.moving=false;tick(10.25);m.OnAttack(attack);m.OnAttack(attack);tick(10.5);
        expect(damage).toHaveBeenCalledTimes(1);
    });
    it("R с Aghanim действует только в области удалённого Eclipse",()=>{
        const {h,m,cast,tick}=fixture(true);h.HasScepter=()=>true;cast("R");tick(10.15);
        expect(m.eclipse.ghost).toBeUndefined();h.pos=p(300);tick(10.2);expect(m.eclipse.ghost).toBeDefined();
    });
});
describe("Контригра и отмена",()=>{
    it("Gust в упор тратит щит сразу на сбивание замаха",()=>{
        const {m,u,cast,tick}=fixture();u.pos=p(200);cast("W");tick(10.2);
        expect(u.Interrupt).toHaveBeenCalledOnce();expect(m.guard).toBeUndefined();
        expect(damage.mock.calls[0][0].damage).toBe(200);
    });
    it("Marksmanship отключается при сближении",()=>{
        const {m,u,h,attack,skills}=fixture();m.OnAttack(attack);h.pos=p(0,120);u.pos=p(200);
        expect(m.GetModifierOverrideAbilitySpecial({ability:skills.R,ability_special_value:"chance"})).toBe(0);
    });
    it("Наступив на тень, хозяин убирает её до первой атаки",()=>{
        const {m,u,ward,cast,hit,tick}=fixture(true);cast("Q",u);hit("Q");u.pos=ward.pos;tick(10.1);
        expect(m.shadow).toBeUndefined();expect(damage).not.toHaveBeenCalled();
    });
    it("Остановка в точке ловли не возвращает глефу",()=>{
        const {h,m,attack,tick}=fixture(true);m.OnAttackLanded(attack);h.pos=m.rally.point;h.moving=false;
        tick(m.rally.at+0.01);tick(m.rally.at+0.46);expect(m.rally).toBeUndefined();expect(damage).not.toHaveBeenCalled();
    });
    it("Отменённый замах из тени не создаёт прыжок",()=>{
        const {m,cast,tick,attack,h}=fixture(true);cast("R");tick(10.15);m.OnAttackStart(attack);
        m.OnAttackCancelled(attack);h.moving=false;tick(10.3);tick(10.7);
        expect(m.winding).toBeUndefined();expect(damage).not.toHaveBeenCalled();
    });
});
