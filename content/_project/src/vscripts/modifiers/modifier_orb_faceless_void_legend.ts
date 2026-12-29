import { ModBase } from "../lib/modbase";
import { registerModifier } from "../lib/registry";
import { bonusesOf } from "../core/orbstore";
import { legendCue } from "../core/legend_cue";

const now = () => GameRules.GetGameTime();
function live(u?: CDOTA_BaseNPC): u is CDOTA_BaseNPC {
    return u !== undefined && IsValidEntity(u) && u.IsAlive();
}
function enemy(h: CDOTA_BaseNPC, u?: CDOTA_BaseNPC): u is CDOTA_BaseNPC {
    return live(u) && u.GetTeamNumber() !== h.GetTeamNumber() && !u.IsOutOfGame() && !u.IsInvulnerable();
}
function real(u: CDOTA_BaseNPC) { return u.IsRealHero() && !u.IsIllusion(); }
function distance(a: Vector, b: Vector) { return Math.sqrt((b.x-a.x)**2 + (b.y-a.y)**2); }
function point(a: Vector, dx: number, dy: number) { return Vector(a.x+dx,a.y+dy,a.z); }
function beam(a: Vector, b: Vector) {
    const fx=ParticleManager.CreateParticle("particles/units/heroes/hero_wisp/wisp_tether.vpcf",ParticleAttachment.WORLDORIGIN,undefined);
    ParticleManager.SetParticleControl(fx,0,a);
    ParticleManager.SetParticleControl(fx,1,b);
    return fx;
}
function stop(fx?: ParticleID) {
    if(fx===undefined)return;
    ParticleManager.DestroyParticle(fx,true);
    ParticleManager.ReleaseParticleIndex(fx);
}

declare global {
    var modifier_orb_faceless_void_legend: unknown;
    var modifier_orb_faceless_void_future: unknown;
}
const Q="faceless_void_time_walk", W="faceless_void_time_dilation", E="faceless_void_time_lock", R="faceless_void_chronosphere";
const SLOW="modifier_orb_faceless_void_future";
type Mark={end:number,next:number,spent:boolean,fx:ParticleID};
type Imprint={origin:Vector,target:CDOTA_BaseNPC,last:Vector,fx:ParticleID,line?:ParticleID,tip:Vector,seen?:Set<CDOTA_BaseNPC>};
type Sphere={center:Vector,radius:number,end:number,skill:CDOTABaseAbility,slots:Map<number,Imprint>,hits:Set<CDOTA_BaseNPC>};
type Swing={target:CDOTA_BaseNPC,record?:number};

function ring(p:Vector,r:number){
    const fx=ParticleManager.CreateParticle("particles/ui_mouseactions/range_display.vpcf",ParticleAttachment.WORLDORIGIN,undefined);
    ParticleManager.SetParticleControl(fx,0,p);
    ParticleManager.SetParticleControl(fx,1,Vector(r,0,0));
    ParticleManager.SetParticleControl(fx,2,Vector(150,75,255));
    return fx;
}
export class FutureSlow extends ModBase {
    IsPurgable(){return true;}
    IsHidden(){return false;}
    GetTexture(){return E;}
    DeclareFunctions(){return [ModifierFunction.MOVESPEED_BONUS_PERCENTAGE];}
    GetModifierMoveSpeedBonus_Percentage(){return -70;}
}
export class VoidLegends extends ModBase {
    private wounds:{at:number,damage:number}[]=[];
    private walk?:{skill:CDOTABaseAbility,hp:number,at:number,gain:number,eligible:number};
    private charge?:{skill:CDOTABaseAbility,end:number,bonus:number};
    private marks=new Map<CDOTA_BaseNPC,Mark>();
    private ready=0;
    private swing?:Swing;
    private record?:Swing;
    private spheres:Sphere[]=[];
    IsHidden(){return true;}
    IsPurgable(){return false;}
    RemoveOnDeath(){return false;}
    GetPriority(){return ModifierPriority.SUPER_ULTRA;}
    OnCreated(){if(IsServer())this.StartIntervalThink(0.03);}
    private stats(){return bonusesOf(this.GetParent().GetPlayerOwnerID(),true,now());}
    private has(id:string){return (this.stats().code[id]??0)>0;}
    DeclareFunctions(){return [ModifierFunction.ON_ABILITY_START,ModifierFunction.ON_ABILITY_EXECUTED,ModifierFunction.ON_ABILITY_FULLY_CAST,
        ModifierFunction.ON_HEALTH_GAINED,ModifierFunction.ON_TAKEDAMAGE,ModifierFunction.ON_ATTACK,ModifierFunction.ON_ATTACK_START,
        ModifierFunction.ON_ATTACK_RECORD,ModifierFunction.ON_ATTACK_RECORD_DESTROY,ModifierFunction.ON_ATTACK_CANCELLED,
        ModifierFunction.ON_ATTACK_FAIL,ModifierFunction.ON_ATTACK_LANDED,ModifierFunction.ON_DEATH,
        ModifierFunction.OVERRIDE_ABILITY_SPECIAL,ModifierFunction.OVERRIDE_ABILITY_SPECIAL_VALUE,ModifierFunction.ATTACK_RANGE_BONUS];}

    OnTakeDamage(e:ModifierInstanceEvent){
        const h=this.GetParent();
        if(!IsServer()||e.unit!==h||e.damage<=0||!live(e.attacker)||!real(e.attacker)||e.attacker.GetTeamNumber()===h.GetTeamNumber()||
            (e.damage_flags&DamageFlag.HPLOSS)!==0||!this.has("void_l_walk"))return;
        this.wounds.push({at:now(),damage:e.damage});
    }
    private beginWalk(a:CDOTABaseAbility){
        const cutoff=now()-a.GetSpecialValueFor("backtrack_duration");
        let eligible=0;
        for(const wound of this.wounds)if(wound.at>=cutoff)eligible+=wound.damage;
        this.walk={skill:a,hp:this.GetParent().GetHealth(),at:now(),gain:0,eligible};
    }
    OnAbilityStart(e:ModifierAbilityEvent){
        if(!IsServer()||e.unit!==this.GetParent()||e.ability.GetAbilityName()!==Q||!this.has("void_l_walk"))return;
        this.beginWalk(e.ability);
    }
    OnAbilityExecuted(e:ModifierAbilityEvent){
        if(!IsServer()||e.unit!==this.GetParent()||e.ability.GetAbilityName()!==Q||!this.has("void_l_walk"))return;
        // The native heal may have already fired between phase start and execution.
        const w=this.walk;
        if(w&&w.skill===e.ability&&now()-w.at<0.5&&(w.gain>0||e.unit.GetHealth()>w.hp))return;
        this.beginWalk(e.ability);
    }
    OnHealthGained(e:ModifierHealEvent & {inflictor?:CDOTABaseAbility}){
        if(!IsServer()||!this.walk||e.unit!==this.GetParent()||e.gain<=0||e.inflictor!==this.walk.skill)return;
        this.walk.gain+=e.gain;
    }
    private arm(a:CDOTABaseAbility){
        const h=this.GetParent(),w=this.walk;
        this.walk=undefined;
        const healed=w&&now()-w.at<1?Math.max(0,w.gain,h.GetHealth()-w.hp):0;
        const actual=Math.min(w?.eligible??0,healed);
        const bonus=Math.min(h.GetMaxHealth()*(this.has("void_p_shatter")?0.25:0.2),actual*(this.stats().awake?1:0.75));
        this.charge={skill:a,end:now()+(this.has("void_p_afterimage")?4:3),bonus};
        this.wounds=[];
        legendCue(h,"faceless_void_q",h.GetAbsOrigin(),0.55);
    }
    OnAbilityFullyCast(e:ModifierAbilityEvent){
        if(!IsServer())return;
        const h=this.GetParent(),a=e.ability,n=a.GetAbilityName(),u=e.unit;
        if(!live(h)||!real(h))return;
        if(u!==h){
            const m=this.marks.get(u);
            if(m&&!m.spent&&now()<m.end&&enemy(h,u)&&!a.IsItem()&&!a.IsToggle()&&a.GetAbilityType()===AbilityTypes.BASIC){
                m.spent=true;
                h.FindAbilityByName(Q)?.EndCooldown();
                EmitSoundOn("DOTA_Item.Refresher.Activate",h);
            }
            return;
        }
        if(n===Q&&this.has("void_l_walk"))this.arm(a);
        if(n===W&&this.has("void_l_dilation")){
            const p=h.GetAbsOrigin(),dur=(this.stats().awake?5:4)+(this.has("void_p_stagnation")?0.75:0);
            legendCue(h,"faceless_void_w",p,0.65);
            for(const target of FindUnitsInRadius(h.GetTeamNumber(),p,undefined,a.GetSpecialValueFor("radius"),
                UnitTargetTeam.ENEMY,UnitTargetType.HERO,UnitTargetFlags.NONE,FindOrder.ANY,false)){
                if(!real(target))continue;
                stop(this.marks.get(target)?.fx);
                this.marks.set(target,{end:now()+dur,next:now(),spent:false,fx:ring(target.GetAbsOrigin(),75)});
            }
        }
        if(n===R&&this.has("void_l_chrono")){
            const center=a.GetCursorPosition();
            this.spheres.push({center,radius:a.GetSpecialValueFor("radius"),end:now()+a.GetSpecialValueFor("duration"),
                skill:a,slots:new Map(),hits:new Set()});
            legendCue(h,"faceless_void_r",center,0.6);
        }
    }
    private physical(u:CDOTA_BaseNPC,a:CDOTABaseAbility,scale:number,flat=0){
        const h=this.GetParent();
        return ApplyDamage({attacker:h,victim:u,ability:a,damage_type:DamageTypes.PHYSICAL,
            damage:h.GetAverageTrueAttackDamage(u)*scale+flat,damage_flags:DamageFlag.NO_SPELL_AMPLIFICATION});
    }
    OnAttack(e:ModifierAttackEvent){
        if(!IsServer()||e.no_attack_cooldown)return;
        const h=this.GetParent(),u=e.attacker,m=this.marks.get(u),t=now();
        if(!m||m.next>t||m.end<=t||!live(h)||!enemy(h,u)||!real(u)||!h.CanEntityBeSeenByMyTeam(u)||
            distance(h.GetAbsOrigin(),u.GetAbsOrigin())>(this.has("void_p_timeguard")?1000:850))return;
        const w=h.FindAbilityByName(W);
        if(!w)return;
        m.next=t+1;
        legendCue(h,"faceless_void_w",u.GetAbsOrigin(),0.28);
        this.physical(u,w,this.has("void_p_timeguard")?1.15:1);
    }
    private ordinary(e:ModifierAttackEvent){
        const h=this.GetParent();
        return e.attacker===h&&!e.no_attack_cooldown&&live(h)&&real(h)&&enemy(h,e.target)&&real(e.target);
    }
    OnAttackRecord(e:ModifierAttackEvent){
        if(!IsServer()||!this.ordinary(e))return;
        this.record={target:e.target,record:e.record};
        if(this.swing&&this.swing.target===e.target&&this.swing.record===undefined)this.swing.record=e.record;
    }
    OnAttackStart(e:ModifierAttackEvent){
        if(!IsServer()||!this.ordinary(e))return;
        const h=this.GetParent(),u=e.target,a=h.FindAbilityByName(E);
        if(!a||a.GetLevel()===0||h.PassivesDisabled()||h.IsDisarmed()||now()<this.ready||!this.has("void_l_lock")||
            distance(h.GetAbsOrigin(),u.GetAbsOrigin())>h.Script_GetAttackRange()+h.GetHullRadius()+u.GetHullRadius())return;
        this.ready=now()+(this.stats().awake?4:5)-(this.has("void_p_fifth")?0.75:0);
        this.swing={target:u,record:this.record?.target===u?this.record.record:undefined};
        legendCue(h,"faceless_void_e",u.GetAbsOrigin(),0.35);
        u.AddNewModifier(h,a,SLOW,{duration:this.has("void_p_frozen")?0.6:0.35});
        this.physical(u,a,0.75);
    }
    // Force the engine's own roll for this attack only, never add a second bash.
    GetModifierOverrideAbilitySpecial(e:ModifierOverrideAbilitySpecialEvent):0|1 {
        if(!IsServer()||!this.swing||e.ability_special_value!=="chance_pct"||e.ability?.GetAbilityName()!==E)return 0;
        const h=this.GetParent();
        return !h.IsDisarmed()&&!h.PassivesDisabled()&&h.GetAttackTarget()===this.swing.target?1:0;
    }
    GetModifierOverrideAbilitySpecialValue(){return 100;}
    private cancel(e:ModifierAttackEvent){
        if(!IsServer()||e.attacker!==this.GetParent()||e.no_attack_cooldown)return;
        if(this.record?.record===e.record)this.record=undefined;
        if(this.swing&&(e.record===undefined||this.swing.record===undefined||this.swing.record===e.record))this.swing=undefined;
    }
    OnAttackCancelled(e:ModifierAttackEvent){this.cancel(e);}
    OnAttackFail(e:ModifierAttackEvent){this.cancel(e);}
    OnAttackRecordDestroy(e:ModifierAttackEvent){this.cancel(e);}
    OnAttackLanded(e:ModifierAttackEvent){
        if(!IsServer()||!this.ordinary(e))return;
        const h=this.GetParent(),u=e.target,p=h.GetAbsOrigin(),q=u.GetAbsOrigin();
        for(const s of this.spheres){
            if(now()>=s.end||distance(p,s.center)>s.radius||distance(q,s.center)>s.radius)continue;
            const key=(p.x>=s.center.x?1:0)+(p.y>=s.center.y?2:0);
            if(s.slots.has(key))continue;
            s.slots.set(key,{origin:p,tip:p,last:q,target:u,fx:ring(p,60)});
        }
        const charge=this.charge;
        if(!charge||now()>charge.end)return;
        this.charge=undefined;
        this.physical(u,charge.skill,this.has("void_p_afterimage")?0.65:0.5,charge.bonus);
    }
    GetModifierAttackRangeBonus(){
        if(!IsServer())return 0;
        const h=this.GetParent(),u=h.GetAttackTarget()??h.GetAggroTarget();
        let range=0;
        for(const s of this.spheres){
            if(now()>=s.end||(live(u)&&distance(u.GetAbsOrigin(),s.center)>s.radius))continue;
            const d=distance(h.GetAbsOrigin(),s.center);
            if(d<=s.radius)range=Math.max(range,d+s.radius-h.GetBaseAttackRange());
        }
        return Math.ceil(range);
    }
    private shatter(s:Sphere){
        const h=this.GetParent(),dt=now()-s.end;
        for(const [,copy] of s.slots){
            if(dt<0){
                if(live(copy.target))copy.last=copy.target.GetAbsOrigin();
                continue;
            }
            if(copy.line===undefined)copy.line=beam(copy.origin,copy.last);
            if(dt<0.55)continue;
            const a=copy.origin,b=copy.last,k=Math.min(1,(dt-0.55)/0.22);
            const to=point(a,(b.x-a.x)*k,(b.y-a.y)*k);
            ParticleManager.SetParticleControl(copy.fx,0,to);
            ParticleManager.SetParticleControl(copy.line,0,to);
            for(const u of FindUnitsInLine(h.GetTeamNumber(),copy.tip,to,undefined,this.has("void_p_chronokill")?120:90,
                UnitTargetTeam.ENEMY,UnitTargetType.HERO|UnitTargetType.BASIC,UnitTargetFlags.MAGIC_IMMUNE_ENEMIES)){
                if(!enemy(h,u)||copy.seen?.has(u))continue;
                if(!copy.seen)copy.seen=new Set();
                copy.seen.add(u);
                const scale=s.hits.has(u)?(this.stats().awake?0.65:0.4)+(this.has("void_p_chronokill")?0.1:0):1;
                s.hits.add(u);
                const dealt=this.physical(u,s.skill,scale);
                if(this.has("void_p_feast")&&live(h)&&real(u))h.Heal(dealt*0.25,s.skill);
            }
            copy.tip=to;
        }
        if(dt<0.77)return true;
        this.clearSphere(s);
        return false;
    }
    private clearSphere(s:Sphere){
        for(const [,copy] of s.slots){stop(copy.fx);stop(copy.line);}
    }
    OnIntervalThink(){
        const t=now();
        while(this.wounds.length>0&&this.wounds[0].at<t-5)this.wounds.shift();
        if(this.charge&&this.charge.end<t)this.charge=undefined;
        for(const [u,m] of this.marks){
            if(t>=m.end||!live(u)){stop(m.fx);this.marks.delete(u);}
            else ParticleManager.SetParticleControl(m.fx,0,u.GetAbsOrigin());
        }
        for(let i=this.spheres.length-1;i>=0;i--)if(!this.shatter(this.spheres[i]))this.spheres.splice(i,1);
    }
    private reset(){
        this.walk=undefined;
        this.wounds=[];
        this.charge=undefined;
        this.swing=undefined;
        this.record=undefined;
        for(const [,m] of this.marks)stop(m.fx);
        this.marks.clear();
        for(const s of this.spheres)this.clearSphere(s);
        this.spheres=[];
    }
    OnDeath(e:ModifierInstanceEvent){if(IsServer()&&e.unit===this.GetParent())this.reset();}
    OnDestroy(){if(IsServer())this.reset();}
}
export { VoidLegends as modifier_orb_faceless_void_legend };
modifier_orb_faceless_void_legend=registerModifier("modifier_orb_faceless_void_legend",VoidLegends);
modifier_orb_faceless_void_future=registerModifier("modifier_orb_faceless_void_future",FutureSlow);
