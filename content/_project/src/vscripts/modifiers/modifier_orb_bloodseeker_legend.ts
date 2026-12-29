import { ModBase } from "../lib/modbase";
import { registerModifier } from "../lib/registry";
import { bonusesOf } from "../core/orbstore";
import { legendCue } from "../core/legend_cue";
import { MAP } from "../core/mapinfo";

declare global { var modifier_orb_bloodseeker_legend: unknown; }

const Q="bloodseeker_bloodrage", W="bloodseeker_blood_bath", E="bloodseeker_thirst", R="bloodseeker_rupture";
const now=()=>GameRules.GetGameTime();
const ring="particles/ui_mouseactions/range_display.vpcf";
const flame="particles/units/heroes/hero_bloodseeker/bloodseeker_bloodritual_candle_flame_medium.vpcf";
function dist(a:Vector,b:Vector){return Math.sqrt((a.x-b.x)**2+(a.y-b.y)**2);}
function alive(u?:CDOTA_BaseNPC):u is CDOTA_BaseNPC {return !!u && IsValidEntity(u) && u.IsAlive();}
function real(h:CDOTA_BaseNPC,u?:CDOTA_BaseNPC):u is CDOTA_BaseNPC {
    return alive(u)&&u.IsRealHero()&&!u.IsIllusion()&&u.GetTeamNumber()!==h.GetTeamNumber();
}
function mark(path:string,p:Vector,size=0){
    const fx=ParticleManager.CreateParticle(path,ParticleAttachment.WORLDORIGIN,undefined);
    ParticleManager.SetParticleControl(fx,0,p);
    if(size>0)ParticleManager.SetParticleControl(fx,1,Vector(size,size,size));
    return fx;
}
function clear(fx:ParticleID){ParticleManager.DestroyParticle(fx,true);ParticleManager.ReleaseParticleIndex(fx);}
function shove(h:CDOTA_BaseNPC,u:CDOTA_BaseNPC,p:Vector,length:number,time:number,height:number){
    const o=u.GetAbsOrigin(),d=dist(o,p);
    if(d<1||length<1||u.IsCurrentlyHorizontalMotionControlled())return 0;
    const m=u.AddNewModifier(h,undefined,"modifier_knockback",{
        center_x:o.x+(o.x-p.x)*50/d,center_y:o.y+(o.y-p.y)*50/d,center_z:o.z,
        duration:time,knockback_duration:time,knockback_distance:length,knockback_height:height,should_stun:0
    });
    return m!==undefined?length:0;
}
interface Rite {
    center:Vector; facing:Vector; radius:number; end:number; gather?:number; jaws:boolean; skill:CDOTABaseAbility;
    teeth:{fx:ParticleID;x:number;y:number}[]; pulled:Map<CDOTA_BaseNPC,number>; hit:Set<CDOTA_BaseNPC>; previous:number;
}
interface Wound {p:Vector; still:number; last:Vector; damage:number; since:number; skill:CDOTABaseAbility}
interface Clot {p:Vector; fx:ParticleID; victim:CDOTA_BaseNPC; amount:number; start:number; last:number; left:boolean}
interface Heart {until:number; hits:number; killer:CDOTA_BaseNPC; skill?:CDOTABaseAbility; fx:ParticleID}
interface Leap {target:CDOTA_BaseNPC; point:Vector; end:number}

export class BloodseekerLegends extends ModBase {
    private heart?:Heart;
    private ready=0;
    private rites:Rite[]=[];
    private prey?:CDOTA_BaseNPC;
    private pulse=0;
    private armed=false;
    private warning?:ParticleID;
    private leap?:Leap;
    private wounds=new Map<CDOTA_BaseNPC,Wound>();
    private clots:Clot[]=[];
    private harvest=0;

    IsHidden(){return true;}
    IsPurgable(){return false;}
    RemoveOnDeath(){return false;}
    OnCreated(){if(IsServer())this.StartIntervalThink(0.03);}
    private bonuses(){return bonusesOf(this.GetParent().GetPlayerOwnerID(),true,now());}
    private owns(id:string){return (this.bonuses().code[id]??0)>0;}
    private purple(id:string){return (this.bonuses().code?.[id]??0)>0;}
    private beat(u:CDOTA_BaseNPC){return u.GetHealthPercent()<(this.purple("bs_p_scent")?60:50)?1.8:3;}
    DeclareFunctions(){return [ModifierFunction.TOTAL_CONSTANT_BLOCK,ModifierFunction.MIN_HEALTH,ModifierFunction.DISABLE_HEALING,
        ModifierFunction.ON_TAKEDAMAGE,ModifierFunction.ON_ORDER,ModifierFunction.ON_ABILITY_FULLY_CAST,ModifierFunction.ON_DEATH];}

    GetMinHealth(){return this.heart?1:0;}
    GetDisableHealing():0|1{return this.heart?1:0;}
    GetModifierTotal_ConstantBlock(e:ModifierAttackEvent){
        if(!IsServer()||this.heart||now()<this.ready||e.report_max)return 0;
        const h=this.GetParent();
        if(e.damage<h.GetHealth()||!alive(h)||!e.attacker||e.attacker.GetTeamNumber()===h.GetTeamNumber()||
            (e.damage_flags&DamageFlag.NON_LETHAL)!==0||!h.FindModifierByNameAndCaster("modifier_bloodseeker_bloodrage",h)||
            !this.owns("bs_l_rage"))return 0;
        this.ready=now()+(this.bonuses().awake?45:60);
        const fx=ParticleManager.CreateParticle("particles/units/heroes/hero_bloodseeker/bloodseeker_bloodrage_overhead.vpcf",ParticleAttachment.OVERHEAD_FOLLOW,h);
        this.heart={until:now()+(this.purple("bs_p_frenzy")?2.4:2),killer:e.attacker,skill:e.inflictor,hits:0,fx};
        legendCue(h,"bloodseeker_q",h.GetAbsOrigin(),1);
        return e.damage-h.GetHealth()+1;
    }
    private endHeart(){
        const s=this.heart;
        if(s){clear(s.fx);this.heart=undefined;}
    }
    private damage(u:CDOTA_BaseNPC,n:number,skill?:CDOTABaseAbility){
        if(alive(u))ApplyDamage({attacker:this.GetParent(),victim:u,damage:n,damage_type:DamageTypes.MAGICAL,ability:skill});
    }
    private strike(u:CDOTA_BaseNPC){
        const h=this.GetParent(),s=this.heart,t=now();
        if(s&&t<s.until){
            legendCue(h,"bloodseeker_q",h.GetAbsOrigin(),0.55);
            if(++s.hits===2){
                this.endHeart();
                h.Heal(h.GetMaxHealth()*(this.purple("bs_p_redrhythm")?0.27:0.2),h.FindAbilityByName(Q));
                this.damage(u,180,h.FindAbilityByName(Q));
            }
        }
        const w=this.wounds.get(u);
        if(w&&t>=this.harvest&&t-w.still>=(this.purple("bs_p_hemorrhage")?0.4:0.6)&&dist(w.p,u.GetAbsOrigin())<3&&this.ruptured(u)){
            this.harvest=t+1;w.damage=0;
            const n=this.bonuses().awake?200:140;
            legendCue(h,"bloodseeker_r",u.GetAbsOrigin(),0.5);
            const beam=mark("particles/items_fx/dagon.vpcf",u.GetAbsOrigin());
            ParticleManager.SetParticleControlEnt(beam,0,u,ParticleAttachment.POINT_FOLLOW,"attach_hitloc",u.GetAbsOrigin(),true);
            ParticleManager.SetParticleControlEnt(beam,1,h,ParticleAttachment.POINT_FOLLOW,"attach_hitloc",h.GetAbsOrigin(),true);
            ParticleManager.SetParticleControl(beam,2,Vector(150,0,0));
            ParticleManager.ReleaseParticleIndex(beam);
            h.Heal(n,w.skill);
            this.damage(u,n); // Do not attribute this hit to Rupture movement.
        }
    }
    OnTakeDamage(e:ModifierInstanceEvent){
        const h=this.GetParent(),u=e.unit;
        if(!IsServer()||e.attacker!==h||e.damage<=0||!alive(h)||!u.IsRealHero()||u.IsIllusion()||u.GetTeamNumber()===h.GetTeamNumber())return;
        if(e.damage_category===DamageCategory.ATTACK&&!e.inflictor&&!e.no_attack_cooldown)this.strike(u);
        const w=this.wounds.get(u);
        if(!w||e.inflictor!==w.skill||now()<=w.since||!this.ruptured(u))return;
        const p=u.GetAbsOrigin(),d=dist(w.last,p);
        w.last=p;
        if(d>0&&d<=600)w.damage+=e.damage;
        if(d>600)w.damage=0;
    }
    OnAbilityFullyCast(e:ModifierAbilityEvent){
        const h=this.GetParent();
        if(!IsServer()||e.unit!==h||!e.ability)return;
        const a=e.ability,name=a.GetAbilityName(),t=now();
        if(name===R&&this.owns("bs_l_rupture")){
            const u=e.target??a.GetCursorTarget();
            if(real(h,u)){
                const p=u.GetAbsOrigin();
                this.wounds.set(u,{p,last:p,still:t,since:t,damage:0,skill:a});
            }
        }
        if(name!==W)return;
        const jaws=this.owns("bs_l_rite"),gather=this.owns("bs_m_gather");
        if(!jaws&&!gather)return;
        const center=a.GetCursorPosition(),p=h.GetAbsOrigin(),d=dist(center,p);
        const facing=d<1?h.GetForwardVector():Vector((p.x-center.x)/d,(p.y-center.y)/d,0);
        const radius=a.GetSpecialValueFor("radius"),end=t+a.GetSpecialValueFor("delay");
        const r:Rite={center,facing,radius,end,gather:gather?t+0.5:undefined,jaws,skill:a,
            teeth:[],hit:new Set(),pulled:new Map(),previous:radius};
        this.rites.push(r);
        if(!jaws)return;
        legendCue(h,"bloodseeker_w",center,end-t);
        for(let i=0;i<=16;i++){
            const angle=Math.PI*(0.25+1.5*i/16),c=Math.cos(angle),s=Math.sin(angle);
            const x=facing.x*c-facing.y*s,y=facing.x*s+facing.y*c;
            const point=Vector(center.x+x*radius,center.y+y*radius,center.z);
            r.teeth.push({x,y,fx:i===0||i===16?mark(ring,point,42):mark(flame,point)});
        }
    }
    private rite(r:Rite,t:number){
        const h=this.GetParent(),p=r.center,left=r.end-t;
        const gather=r.gather!==undefined&&t>=r.gather;
        if(!gather&&(!r.jaws||left>1))return;
        const radius=r.radius*Math.max(0,Math.min(1,left));
        if(gather){
            r.gather=undefined;
            ParticleManager.ReleaseParticleIndex(mark("particles/units/heroes/hero_dark_seer/dark_seer_vacuum.vpcf",p,r.radius));
            EmitSoundOnLocationWithCaster(p,"Hero_Dark_Seer.Vacuum",h);
        }
        if(r.jaws&&left<=1){
            if(r.previous===r.radius)EmitSoundOnLocationWithCaster(p,"Hero_Bloodseeker.BloodRite",h);
            for(const tooth of r.teeth)ParticleManager.SetParticleControl(tooth.fx,0,Vector(p.x+radius*tooth.x,p.y+radius*tooth.y,p.z));
        }
        for(const u of FindUnitsInRadius(h.GetTeamNumber(),p,undefined,r.radius,UnitTargetTeam.ENEMY,
            UnitTargetType.HERO+UnitTargetType.BASIC,UnitTargetFlags.NONE,FindOrder.ANY,false)){
            const o=u.GetAbsOrigin(),d=dist(p,o);
            if(gather)r.pulled.set(u,shove(h,u,p,Math.min(300,d-50),0.3,20));
            if(!r.jaws||left>1||r.hit.has(u)||d<radius-24||d>r.previous+24||
                (o.x-p.x)*r.facing.x+(o.y-p.y)*r.facing.y>=d*0.70710678)continue;
            r.hit.add(u);
            shove(h,u,p,Math.min(this.purple("bs_p_curse")?280:220,300-(r.pulled.get(u)??0),d-25),0.22,15);
            const damage=(this.bonuses().awake?120:0)+(this.purple("bs_p_sacrifice")?60:0);
            if(damage>0)this.damage(u,damage,r.skill);
        }
        r.previous=radius;
    }
    private canHunt(u?:CDOTA_BaseNPC):u is CDOTA_BaseNPC {
        const h=this.GetParent();
        if(!real(h,u)||!alive(h)||h.PassivesDisabled()||u.IsInvulnerable()||u.IsOutOfGame()||u.IsAttackImmune()||
            !h.CanEntityBeSeenByMyTeam(u)||u.GetHealthPercent()>=100)return false;
        const d=dist(h.GetAbsOrigin(),u.GetAbsOrigin());
        return d>=300&&d<=(this.bonuses().awake?900:750);
    }
    private cancelWarning(){
        if(this.warning!==undefined)clear(this.warning);
        this.warning=undefined;this.armed=false;
    }
    private lastPulse?:number;
    OnOrder(e:ModifierUnitEvent & {target?:CDOTA_BaseNPC}){
        const h=this.GetParent();
        if(!IsServer()||e.unit!==h||this.leap||!this.owns("bs_l_thirst"))return;
        const u=e.target;
        if(e.order_type!==UnitOrder.ATTACK_TARGET||!this.canHunt(u)||(h.FindAbilityByName(E)?.GetLevel()??0)<1){
            this.prey=undefined;this.cancelWarning();return;
        }
        const t=now();
        if(this.prey!==u){
            this.cancelWarning();this.prey=u;
            if(this.lastPulse===undefined)this.lastPulse=t;
            this.pulse=this.lastPulse+this.beat(u);
            if(t>this.pulse){this.lastPulse=t;this.pulse=t+this.beat(u);}
        }else if(t>=this.pulse-0.35&&t<=this.pulse&&!h.IsRooted())this.armed=true;
    }
    private hunt(t:number){
        const h=this.GetParent(),l=this.leap;
        if(l){
            if(t<l.end)return;
            this.leap=undefined;
            const u=l.target;
            if(real(h,u)&&!u.IsAttackImmune()&&!u.IsInvulnerable()&&!u.IsOutOfGame()&&h.CanEntityBeSeenByMyTeam(u)&&
                !h.IsStunned()&&!h.IsDisarmed()&&!h.IsHexed()&&dist(u.GetAbsOrigin(),l.point)<=(this.purple("bs_p_hamstring")?190:140)&&dist(h.GetAbsOrigin(),l.point)<=140)
                h.PerformAttack(u,false,true,true,false,false,false,false);
            return;
        }
        const u=this.prey;
        if(!u)return;
        if(!this.canHunt(u)){this.prey=undefined;this.cancelWarning();return;}
        this.pulse=(this.lastPulse??t)+this.beat(u);
        if(t<this.pulse-0.35){this.cancelWarning();return;}
        if(this.warning===undefined){
            this.warning=ParticleManager.CreateParticle("particles/units/heroes/hero_bloodseeker/bloodseeker_thirst_owner.vpcf",ParticleAttachment.ABSORIGIN_FOLLOW,h);
            const owner=h.GetPlayerOwner();
            if(owner!==undefined)EmitSoundOnClient("Hero_Bloodseeker.Thirst",owner);
            const player=u.GetPlayerOwner();
            if(player!==undefined)EmitSoundOnClient("Hero_Bloodseeker.Thirst",player);
        }
        if(t<this.pulse)return;
        const jump=this.armed;
        this.cancelWarning();this.lastPulse=t;this.pulse=t+this.beat(u);
        if(!jump||h.IsRooted()||h.IsStunned()||h.IsHexed()||h.IsDisarmed()||h.IsCommandRestricted()||h.IsChanneling())return;
        const point=u.GetAbsOrigin();
        if(Math.abs(point.x)>MAP.bounds-32||Math.abs(point.y)>MAP.bounds-32||!GridNav.IsTraversable(point)||GridNav.IsBlocked(point))return;
        if(shove(h,h,point,dist(h.GetAbsOrigin(),point),0.3,90)>0){
            this.leap={point,target:u,end:t+0.3};
            legendCue(h,"bloodseeker_e",point,0.4);
        }
    }
    private ruptured(u:CDOTA_BaseNPC){
        return alive(u)&&!!u.FindModifierByNameAndCaster("modifier_bloodseeker_rupture",this.GetParent());
    }
    private transfusion(t:number){
        const h=this.GetParent();
        for(const [u,w] of this.wounds){
            if(!this.ruptured(u)){
                if(t-w.since>0.15)this.wounds.delete(u);
                continue;
            }
            const p=u.GetAbsOrigin(),d=dist(p,w.p);
            if(d>600){w.damage=0;w.last=p;}
            if(d>=3){w.still=t;w.p=p;}
            if(t-w.still>=0.6)w.damage=0;
            if(w.damage<=0||t<this.harvest||t-w.still>0.15)continue;
            this.harvest=t+1;
            this.clots.push({p,fx:mark(flame,p),victim:u,amount:w.damage*(this.bonuses().awake?0.75:0.5),start:t,
                last:t+(this.purple("bs_p_trophy")?0.25:0.5),left:false});
            w.damage=0;
            legendCue(h,"bloodseeker_r",p,0.5);
        }
        const dest=h.GetAbsOrigin();
        for(let i=this.clots.length-1;i>=0;i--){
            const c=this.clots[i],u=c.victim,d=dist(c.p,dest);
            const gap=alive(u)?dist(c.p,u.GetAbsOrigin()):9999;
            if(gap>90)c.left=true;
            const trampled=c.left&&gap<=75;
            const step=Math.max(0,t-c.last)*520;
            if(trampled||t-c.start>=5||(t>=c.last&&d<=step+60)){
                if(!trampled&&t-c.start<5)h.Heal(c.amount,h.FindAbilityByName(R));
                clear(c.fx);this.clots.splice(i,1);
            }else if(step>0){
                c.last=t;
                c.p=GetGroundPosition(Vector(c.p.x+(dest.x-c.p.x)*step/d,c.p.y+(dest.y-c.p.y)*step/d,c.p.z),h);
                ParticleManager.SetParticleControl(c.fx,0,c.p);
            }
        }
    }
    OnIntervalThink(){
        const h=this.GetParent(),t=now(),s=this.heart;
        if(s&&t>=s.until){
            this.endHeart();
            if(alive(h))h.Kill(s.skill&&IsValidEntity(s.skill)?s.skill:undefined,IsValidEntity(s.killer)?s.killer:h);
        }
        for(let i=this.rites.length-1;i>=0;i--){
            const r=this.rites[i];
            this.rite(r,t);
            if(t>=r.end){
                for(const tooth of r.teeth)clear(tooth.fx);
                this.rites.splice(i,1);
            }
        }
        if(!alive(h))return;
        if(this.prey||this.leap)this.hunt(t);
        if(this.wounds.size>0||this.clots.length>0)this.transfusion(t);
    }
    private resetLife(){
        this.endHeart();this.cancelWarning();this.prey=undefined;this.leap=undefined;this.lastPulse=undefined;
        this.wounds.clear();
        for(const c of this.clots)clear(c.fx);
        this.clots=[];
    }
    OnDeath(e:ModifierInstanceEvent){
        if(!IsServer())return;
        if(e.unit===this.GetParent())this.resetLife();
        else this.wounds.delete(e.unit);
    }
    OnDestroy(){
        if(!IsServer())return;
        this.resetLife();
        for(const r of this.rites)for(const tooth of r.teeth)clear(tooth.fx);
        this.rites=[];
    }
}
modifier_orb_bloodseeker_legend=registerModifier("modifier_orb_bloodseeker_legend",BloodseekerLegends);
