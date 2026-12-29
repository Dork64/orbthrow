import { ModBase } from "../lib/modbase";
import { registerModifier } from "../lib/registry";
import { bonusesOf } from "../core/orbstore";
import { legendCue } from "../core/legend_cue";

const now = () => GameRules.GetGameTime();
function distance(a:Vector,b:Vector){return Math.sqrt((a.x-b.x)**2+(a.y-b.y)**2);}
function move(a:Vector,d:Vector,n:number){return Vector(a.x+d.x*n,a.y+d.y*n,a.z);}
function dir(a:Vector,b:Vector){
    const n=Math.max(1,distance(a,b));
    return Vector((b.x-a.x)/n,(b.y-a.y)/n,0);
}
function enemy(h:CDOTA_BaseNPC,u?:CDOTA_BaseNPC):u is CDOTA_BaseNPC {
    return !!u && IsValidEntity(u) && u.IsAlive() && !u.IsOutOfGame() && !u.IsInvulnerable()
        && u.GetTeamNumber()!==h.GetTeamNumber() && u.IsRealHero() && !u.IsIllusion();
}
function mark(p:Vector,r:number){
    const id=ParticleManager.CreateParticle("particles/ui_mouseactions/range_display.vpcf",ParticleAttachment.WORLDORIGIN,undefined);
    ParticleManager.SetParticleControl(id,0,p);
    ParticleManager.SetParticleControl(id,1,Vector(r,0,0));
    ParticleManager.SetParticleControl(id,2,Vector(130,205,255));
    return id;
}
function clear(id?:ParticleID){
    if(id===undefined)return;
    ParticleManager.DestroyParticle(id,true);
    ParticleManager.ReleaseParticleIndex(id);
}

declare global {
    var modifier_orb_luna_legend: unknown;
    var modifier_orb_luna_pin: unknown;
    var modifier_orb_luna_rend: unknown;
    var modifier_orb_luna_dark: unknown;
}
const Q="luna_lucent_beam",W="luna_lunar_orbit",E="luna_moon_glaive",R="luna_eclipse";
const pin="luna_l_beam",saw="luna_l_orbit",polo="luna_l_glaive",dark="luna_l_moonhunt";

class Pin extends ModBase {
    IsPurgable(){return false;}
    IsHidden(){return true;}
    GetPriority(){return ModifierPriority.SUPER_ULTRA;}
    CheckState(){return {[ModifierState.INVISIBLE]:false,[ModifierState.NO_UNIT_COLLISION]:true,
        [ModifierState.ROOTED]:true,[ModifierState.DISARMED]:true,[ModifierState.NO_HEALTH_BAR]:true};}
    DeclareFunctions(){return [ModifierFunction.ABSOLUTE_NO_DAMAGE_MAGICAL,ModifierFunction.ABSOLUTE_NO_DAMAGE_PHYSICAL,
        ModifierFunction.ABSOLUTE_NO_DAMAGE_PURE];}
    GetAbsoluteNoDamagePhysical():1{return 1;}
    GetAbsoluteNoDamageMagical():1{return 1;}
    GetAbsoluteNoDamagePure():1{return 1;}
}
class Rend extends ModBase {
    IsDebuff(){return true;}
    DeclareFunctions(){return [ModifierFunction.PHYSICAL_ARMOR_BONUS];}
    GetModifierPhysicalArmorBonus(){return -6;}
}
class Dark extends ModBase {
    IsHidden(){return true;}
    IsPurgable(){return false;}
    CheckState(){return {[ModifierState.INVISIBLE]:true};}
    DeclareFunctions(){return [ModifierFunction.INVISIBILITY_LEVEL];}
    GetModifierInvisibilityLevel(){return 1;}
}
interface Flight {cue?:ReturnType<typeof legendCue>;
    target:CDOTA_BaseNPC;skill:CDOTABaseAbility;fx:ParticleID;from:Vector;at:number;start:number;damage:number;
}
interface Rally extends Flight {
    point:Vector;circle:ParticleID;index:number;outbound:boolean;
}
interface Eclipse {
    skill:CDOTABaseAbility;center:Vector;follow?:CDOTA_BaseNPC;ends:number;radius:number;next:number;interval:number;
    visibleUntil:number;spent:boolean;ghost?:{point:Vector;axis:Vector;fx:ParticleID;time:number};
}
function travel(f:Flight,p:Vector,t:number){
    const percent=Math.max(0,Math.min(1,(t-f.start)/Math.max(0.01,f.at-f.start)));
    const axis=dir(f.from,p), pos=move(f.from,axis,distance(f.from,p)*percent);
    ParticleManager.SetParticleControl(f.fx,0,pos);
    f.cue?.moveTo(pos,axis);
}
function strike(h:CDOTA_BaseNPC,u:CDOTA_BaseNPC,skill:CDOTABaseAbility,damage:number){
    ApplyDamage({attacker:h,victim:u,ability:skill,damage,damage_type:DamageTypes.PHYSICAL,
        damage_flags:DamageFlag.NO_SPELL_LIFESTEAL|DamageFlag.NO_SPELL_AMPLIFICATION});
}
export class LunaLegends extends ModBase {
    IsHidden(){return true;}
    IsPurgable(){return false;}
    RemoveOnDeath(){return false;}
    OnCreated(){if(IsServer())this.StartIntervalThink(0.03);}
    private owned(id:string){return (bonusesOf(this.GetParent().GetPlayerOwnerID(),true,now()).code[id]??0)>0;}
    private awake(){return bonusesOf(this.GetParent().GetPlayerOwnerID(),true,now()).awake;}
    OnDeath(e:ModifierInstanceEvent){if(IsServer()&&e.unit===this.GetParent())this.reset();}
    OnDestroy(){if(IsServer())this.reset();}
    private shadow?:{cue?:ReturnType<typeof legendCue>;target:CDOTA_BaseNPC;ward:CDOTA_BaseNPC;ends:number;hits:number;skill:CDOTABaseAbility;fx:ParticleID};
    private beam?:{target:CDOTA_BaseNPC;until:number};
    private orbit?:{skill:CDOTABaseAbility;ends:number;radius:number;unit?:CDOTA_BaseNPC;outside?:number;hits:number;last:number;fx?:ParticleID};
    private rally?:Rally;
    private eclipse?:Eclipse;
    private leap?:Flight;
    private leapReady=0;
    private winding?:{target:CDOTA_BaseNPC;from:Vector;until:number};
    DeclareFunctions(){return [ModifierFunction.ON_ABILITY_START,ModifierFunction.ON_ABILITY_EXECUTED,
        ModifierFunction.ON_TAKEDAMAGE,ModifierFunction.ON_ATTACK_START,ModifierFunction.ON_ATTACK_CANCELLED,ModifierFunction.ON_ATTACK,ModifierFunction.ON_ATTACK_LANDED,ModifierFunction.ON_DEATH];}
    OnAbilityStart(e:ModifierAbilityEvent){
        if(!IsServer()||e.unit!==this.GetParent()||e.ability.GetAbilityName()!==Q||!this.owned(pin))return;
        const target=e.target??e.ability.GetCursorTarget();
        this.beam=enemy(e.unit,target)?{target,until:now()+e.ability.GetCastPoint()+0.18}:undefined;
    }
    OnAbilityExecuted(e:ModifierAbilityEvent){
        if(!IsServer()||e.unit!==this.GetParent())return;
        const h=e.unit,skill=e.ability,name=skill.GetAbilityName(),t=now();
        if(name===W&&this.owned(saw)){
            clear(this.orbit?.fx);
            this.orbit={skill,ends:t+skill.GetSpecialValueFor("rotating_glaives_duration"),
                radius:skill.GetSpecialValueFor("rotating_glaives_movement_radius"),hits:0,last:t-1};
        }
        if(name===R&&this.owned(dark)){
            this.reveal();
            const interval=Math.max(0.1,skill.GetSpecialValueFor("beam_interval"));
            const remote=h.HasScepter(),follow=remote?(e.target??skill.GetCursorTarget()):h;
            this.winding=undefined;
            this.eclipse={skill,follow,center:follow?follow.GetAbsOrigin():skill.GetCursorPosition(),
                radius:skill.GetSpecialValueFor("radius"),ends:t+interval*skill.GetSpecialValueFor("beams"),
                interval,next:t+interval,visibleUntil:t+0.1,spent:false};
        }
    }
    OnTakeDamage(e:ModifierInstanceEvent){
        if(!IsServer()||e.attacker!==this.GetParent()||!e.inflictor||e.damage<=0)return;
        const h=e.attacker,u=e.unit,t=now(),a=e.inflictor;
        if(!h.IsAlive()||!enemy(h,u))return;
        if(a.GetAbilityName()===Q&&this.beam?.target===u&&t<=this.beam.until){
            this.beam=undefined;
            this.dropShadow();
            const p=u.GetAbsOrigin(),point=move(p,dir(p,h.GetAbsOrigin()),220);
            // A ward is selectable but is not a valid native Moon Glaives bounce or lifesteal target.
            const ward=CreateUnitByName("npc_dota_observer_wards",point,false,undefined,undefined,DotaTeam.NEUTRALS);
            if(!ward)return;
            ward.SetDayTimeVisionRange(0);
            ward.SetNightTimeVisionRange(0);
            ward.SetModelScale(0.35);
            ward.SetDeathXP(0);
            ward.SetMinimumGoldBounty(0);
            ward.SetMaximumGoldBounty(0);
            ward.AddNewModifier(h,a,"modifier_orb_luna_pin",{});
            const duration=this.owned("luna_p_glare")?3.6:3;
            this.shadow={target:u,ward,hits:0,ends:t+duration,skill:a,fx:mark(point,65)};
            this.shadow.cue=legendCue(h,"luna_q",point,duration);
            return;
        }
        const o=this.orbit;
        if(!o||a!==o.skill||o.ends<=t||t-o.last<0.08||e.damage_type!==DamageTypes.PHYSICAL)return;
        if(o.unit&&o.unit!==u)return;
        if(Math.abs(distance(u.GetAbsOrigin(),h.GetAbsOrigin())-o.radius)>100)return;
        o.last=t;
        if(!o.unit){
            o.unit=u;o.hits=0;o.fx=mark(u.GetAbsOrigin(),60);
            legendCue(h,"luna_w",u.GetAbsOrigin(),0.45);
            return;
        }
        u.EmitSound("Hero_Luna.MoonGlaive.Impact");
        if(++o.hits<3)return;
        this.orbit=undefined;
        clear(o.fx);
        u.AddNewModifier(h,a,"modifier_orb_luna_rend",{duration:(this.owned("luna_p_thirdmoon")?5:4)*(1-u.GetStatusResistance())});
        strike(h,u,a,h.GetAverageTrueAttackDamage(u)*(this.awake()?2.5:1.75));
    }
    private launch(h:CDOTA_BaseNPC,u:CDOTA_BaseNPC,skill:CDOTABaseAbility,index:number,damage:number){
        const p=h.GetAbsOrigin(),v=h.GetForwardVector(),moving=h.IsMoving(),t=now(),from=u.GetAbsOrigin();
        const point=move(p,moving?v:Vector(-v.y,v.x,0),moving?Math.max(130,h.GetIdealSpeed()*0.4):125);
        const at=t+Math.max(0.18,distance(from,point)/1500);
        this.rally={target:u,skill,fx:mark(from,24+4*index),circle:mark(point,64),from,point,at,start:t,index,damage,outbound:false};
        this.rally.cue=legendCue(h,"luna_e",from,at-t+1.6);
    }
    OnAttackLanded(e:ModifierAttackEvent){
        if(!IsServer()||e.attacker!==this.GetParent()||!e.attacker.IsAlive()||e.no_attack_cooldown)return;
        const h=e.attacker,u=e.target,s=this.shadow;
        if(s&&u===s.ward){
            if(now()>=s.ends||!enemy(h,s.target)||distance(s.target.GetAbsOrigin(),s.ward.GetAbsOrigin())<=65){this.dropShadow();return;}
            const damage=e.original_damage>1?e.original_damage:h.GetAverageTrueAttackDamage(s.target);
            strike(h,s.target,s.skill,damage*((this.awake()?1:0.75)+(this.owned("luna_p_flash")?0.1:0)));
            h.EmitSound("Hero_Luna.MoonGlaive.Impact");
            if(++s.hits>=2)this.dropShadow();
            return;
        }
        if(this.rally||!enemy(h,u)||h.PassivesDisabled()||!this.owned(polo))return;
        const a=h.FindAbilityByName(E);
        if(!a||a.GetLevel()===0)return;
        const others=FindUnitsInRadius(h.GetTeamNumber(),u.GetAbsOrigin(),undefined,a.GetSpecialValueFor("range"),
            UnitTargetTeam.ENEMY,UnitTargetType.HERO+UnitTargetType.BASIC,UnitTargetFlags.FOW_VISIBLE+UnitTargetFlags.NO_INVIS+
            UnitTargetFlags.MAGIC_IMMUNE_ENEMIES,FindOrder.ANY,false);
        if(others.some(v=>v!==u&&!v.IsAttackImmune()&&!v.IsWard()))return;
        this.launch(h,u,a,1,h.GetAverageTrueAttackDamage(u));
    }
    private play(h:CDOTA_BaseNPC,g:Rally,t:number){
        const u=g.target;
        if(!enemy(h,u)||h.PassivesDisabled()){this.dropRally();return;}
        const end=u.GetAbsOrigin(),p=h.GetAbsOrigin();
        travel(g,g.outbound?end:g.point,t);
        if(t<g.at)return;
        if(g.outbound){
            this.dropRally();
            if(u.IsAttackImmune())return;
            strike(h,u,g.skill,g.damage*(0.2+0.4*g.index+(this.owned("luna_p_sharp")?0.1:0)));
            u.EmitSound("Hero_Luna.MoonGlaive.Impact");
            if(g.index<3&&enemy(h,u))this.launch(h,u,g.skill,g.index+1,g.damage);
            return;
        }
        if(t>g.at+(this.awake()?0.65:0.45)+(this.owned("luna_p_bounce")?0.15:0)){this.dropRally();return;}
        if(!h.IsMoving()||distance(p,g.point)>64||h.IsStunned()||h.IsHexed()||h.IsDisarmed())return;
        if(!h.CanEntityBeSeenByMyTeam(u)||distance(p,end)>h.Script_GetAttackRange()+150||u.IsAttackImmune()){this.dropRally();return;}
        g.outbound=true;g.at=t+distance(p,end)/1600;g.start=t;g.from=p;
        ParticleManager.SetParticleControl(g.circle,1,Vector(0,0,0));
    }
    private reveal(){
        const r=this.eclipse;
        if(!r?.ghost)return;
        clear(r.ghost.fx);
        r.ghost=undefined;
        this.GetParent().RemoveModifierByName("modifier_orb_luna_dark");
    }
    private inArea(h:CDOTA_BaseNPC,r:Eclipse){
        if(r.follow&&IsValidEntity(r.follow))r.center=r.follow.GetAbsOrigin();
        return distance(h.GetAbsOrigin(),r.center)<=r.radius;
    }
    private night(h:CDOTA_BaseNPC,r:Eclipse,t:number){
        if(t>=r.ends){this.reveal();this.eclipse=undefined;return;}
        if(t>=r.next){
            this.reveal();
            r.visibleUntil=r.next+0.1;
            r.next+=r.interval;
            r.spent=false;
        }
        if(!this.inArea(h,r)||(!h.IsMoving()&&(!this.winding||this.winding.until<t))||h.IsStunned()||h.IsRooted()||r.spent||t<r.visibleUntil){
            this.reveal();return;
        }
        if(!r.ghost){
            const point=h.GetAbsOrigin();
            r.ghost={point,axis:h.GetForwardVector(),time:t,fx:mark(point,48)};
            h.AddNewModifier(h,r.skill,"modifier_orb_luna_dark",{duration:Math.max(0.03,r.next-t)});
            return;
        }
        const g=r.ghost;
        g.point=move(g.point,g.axis,h.GetIdealSpeed()*(t-g.time));g.time=t;
        ParticleManager.SetParticleControl(g.fx,0,g.point);
    }
    // Starting a normal attack stops movement before the projectile is released.
    OnAttackStart(e:ModifierAttackEvent){
        if(!IsServer()||e.attacker!==this.GetParent()||e.no_attack_cooldown)return;
        const g=this.eclipse?.ghost;
        this.winding=g?{target:e.target,from:g.point,until:now()+Math.max(0.35,e.attacker.GetSecondsPerAttack(false))}:undefined;
    }
    OnAttackCancelled(e:ModifierAttackEvent){
        if(IsServer()&&e.attacker===this.GetParent())this.winding=undefined;
    }
    OnAttack(e:ModifierAttackEvent){
        if(!IsServer()||e.attacker!==this.GetParent()||e.no_attack_cooldown)return;
        const r=this.eclipse;
        const wind=this.winding;
        this.winding=undefined;
        const h=e.attacker,u=e.target,t=now();
        const from=wind&&wind.target===u&&t<=wind.until?wind.from:r?.ghost?.point;
        if(!r||!from)return;
        r.spent=true;
        this.reveal();
        if(t<this.leapReady||t>=r.ends||!enemy(h,u)||!this.inArea(h,r))return;
        this.leapReady=t+(this.owned("luna_p_night")?1.2:1.5);
        this.leap={target:u,skill:r.skill,from,start:t,at:t+0.23,fx:mark(from,48),
            damage:h.GetAverageTrueAttackDamage(u)*((this.awake()?1.5:1)+(this.owned("luna_p_harvest")?0.25:0))};
        this.leap.cue=legendCue(h,"luna_r",from,0.3);
    }
    OnIntervalThink(){
        const h=this.GetParent(),t=now();
        if(!h.IsAlive())return;
        const s=this.shadow,o=this.orbit;
        if(s&&(t>=s.ends||!enemy(h,s.target)||!IsValidEntity(s.ward)||!s.ward.IsAlive()||
            distance(s.target.GetAbsOrigin(),s.ward.GetAbsOrigin())<=65))this.dropShadow();
        if(o&&t>=o.ends){clear(o.fx);this.orbit=undefined;}
        else if(o?.unit){
            const valid=enemy(h,o.unit);
            if(valid&&o.fx!==undefined)ParticleManager.SetParticleControl(o.fx,0,o.unit.GetAbsOrigin());
            if(!valid||Math.abs(distance(h.GetAbsOrigin(),o.unit.GetAbsOrigin())-o.radius)>100){
                o.outside=o.outside??t;
                if(!valid||t-o.outside>=(this.owned("luna_p_guard")?0.65:0.4)){
                    clear(o.fx);o.unit=undefined;o.fx=undefined;o.outside=undefined;o.hits=0;
                }
            }else o.outside=undefined;
        }
        if(this.rally)this.play(h,this.rally,t);
        if(this.eclipse)this.night(h,this.eclipse,t);
        const l=this.leap;
        if(l){
            if(!enemy(h,l.target)||t>=l.at){
                l.cue?.remove();this.leap=undefined;clear(l.fx);
                if(enemy(h,l.target)&&!l.target.IsAttackImmune())strike(h,l.target,l.skill,l.damage);
            }else travel(l,l.target.GetAbsOrigin(),t);
        }
    }
    private dropShadow(){
        const s=this.shadow;
        if(!s)return;
        s.cue?.remove();this.shadow=undefined;
        clear(s.fx);
        if(IsValidEntity(s.ward))UTIL_Remove(s.ward);
    }
    private dropRally(){
        this.rally?.cue?.remove();clear(this.rally?.fx);clear(this.rally?.circle);this.rally=undefined;
    }
    private reset(){
        this.dropShadow();this.dropRally();this.reveal();
        clear(this.orbit?.fx);this.leap?.cue?.remove();clear(this.leap?.fx);
        this.orbit=undefined;this.eclipse=undefined;this.leap=undefined;this.beam=undefined;this.winding=undefined;
    }
}
export { LunaLegends as modifier_orb_luna_legend };
modifier_orb_luna_legend=registerModifier("modifier_orb_luna_legend",LunaLegends);
modifier_orb_luna_pin=registerModifier("modifier_orb_luna_pin",Pin);
modifier_orb_luna_rend=registerModifier("modifier_orb_luna_rend",Rend);
modifier_orb_luna_dark=registerModifier("modifier_orb_luna_dark",Dark);
