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
    var modifier_orb_queenofpain_legend: unknown;
    var modifier_orb_queenofpain_wing: unknown;
}
const Q="queenofpain_shadow_strike", W="queenofpain_blink", E="queenofpain_scream_of_pain", R="queenofpain_sonic_wave";
const WING="modifier_orb_queenofpain_wing";
type Thread={target:CDOTA_BaseNPC, skill:CDOTABaseAbility, fx?:ParticleID, wait:number};
type Wave={skill:CDOTABaseAbility, pos:Vector, start:number, last:number, riding:boolean,
    angle:number, budget:number, aim?:Vector, damage:number, range:number, width:number, endWidth:number,
    hit:Set<CDOTA_BaseNPC>, finish:Map<CDOTA_BaseNPC,number>, fx:ParticleID, done:boolean};

// Miss applies only to the committed ordinary attack. Physical spell damage cannot start a counter chain.
export class RazorWing extends ModBase {
    spent=false;
    IsHidden(){return false;}
    IsPurgable(){return true;}
    GetTexture(){return W;}
    DeclareFunctions(){return [ModifierFunction.MISS_PERCENTAGE,ModifierFunction.ON_ATTACK,ModifierFunction.ON_ATTACK_RECORD];}
    private extra=false;
    OnAttackRecord(e:ModifierAttackEvent){if(e.attacker===this.GetParent())this.extra=e.no_attack_cooldown;}
    GetModifierMiss_Percentage(){return this.extra||this.spent?0:100;}
    OnAttack(e:ModifierAttackEvent){
        if(!IsServer()||this.spent||e.attacker!==this.GetParent()||e.no_attack_cooldown)return;
        this.spent=true;
        const h=this.GetCaster();
        if(live(h)&&enemy(h,e.attacker)){
            EmitSoundOn("DOTA_Item.LinkensSphere.Activate",e.attacker);
            ApplyDamage({attacker:h,victim:e.attacker,ability:this.GetAbility(),damage:h.GetAverageTrueAttackDamage(e.attacker),damage_type:DamageTypes.PHYSICAL});
        }
        this.Destroy();
    }
}

export class QueenLegends extends ModBase {
    private pending=new Map<CDOTA_BaseNPC,number>();
    private threads=new Map<CDOTA_BaseNPC,Thread>();
    private blink?:Vector;
    private primingUntil=-Infinity;
    private echo=false;
    private breath?:{skill:CDOTABaseAbility,end:number,fx:ParticleID,source?:CDOTA_BaseNPC,amount:number};
    private wave?:Wave;
    private reading=false;
    private cuts=new Map<ParticleID,number>();
    IsHidden(){return true;}
    IsPurgable(){return false;}
    RemoveOnDeath(){return false;}
    GetPriority(){return ModifierPriority.SUPER_ULTRA;}
    OnCreated(){if(IsServer())this.StartIntervalThink(0.03);}
    private stats(){return bonusesOf(this.GetParent().GetPlayerOwnerID(),true,now());}
    private has(id:string){return (this.stats().code[id]??0)>0;}
    DeclareFunctions(){return [ModifierFunction.ON_ABILITY_START,ModifierFunction.ON_ABILITY_EXECUTED,
        ModifierFunction.ON_ABILITY_FULLY_CAST,ModifierFunction.ON_TAKEDAMAGE,ModifierFunction.TOTAL_CONSTANT_BLOCK,
        ModifierFunction.ON_ORDER,ModifierFunction.ON_DEATH,ModifierFunction.OVERRIDE_ABILITY_SPECIAL,ModifierFunction.OVERRIDE_ABILITY_SPECIAL_VALUE];}

    OnAbilityStart(e:ModifierAbilityEvent){
        if(!IsServer()||e.unit!==this.GetParent())return;
        const name=e.ability.GetAbilityName();
        if(name===W)this.blink=e.unit.GetAbsOrigin();
        if(name===E&&this.has("qop_l_scream"))this.primingUntil=now()+0.1;
    }
    OnAbilityExecuted(e:ModifierAbilityEvent){
        if(!IsServer()||e.unit!==this.GetParent())return;
        const name=e.ability.GetAbilityName();
        if(name===E&&this.has("qop_l_scream"))this.primingUntil=now()+0.1;
        if(name===W&&!this.blink)this.blink=e.unit.GetAbsOrigin();
    }
    GetModifierOverrideAbilitySpecial(e:ModifierOverrideAbilitySpecialEvent):0|1 {
        if(!IsServer()||!e.ability||this.reading)return 0;
        const name=e.ability.GetAbilityName(), k=e.ability_special_value;
        if(name===E&&k==="area_of_effect"&&(now()<=this.primingUntil||this.echo))return 1;
        if(name===R&&(k==="damage"||k==="knockback_distance"||k==="distance"||k==="starting_aoe"||k==="final_aoe")&&this.has("qop_l_wave"))return 1;
        return 0;
    }
    GetModifierOverrideAbilitySpecialValue(e:ModifierOverrideAbilitySpecialEvent){
        if(e.ability_special_value==="area_of_effect"&&this.echo)return this.value(e.ability,"area_of_effect")+150;
        return e.ability_special_value==="distance"?0.01:0;
    }
    private value(a:CDOTABaseAbility,k:string){
        this.reading=true;
        const n=a.GetSpecialValueFor(k);
        this.reading=false;
        return n;
    }
    OnAbilityFullyCast(e:ModifierAbilityEvent){
        const h=this.GetParent();
        if(!IsServer()||e.unit!==h||!live(h)||!real(h))return;
        const a=e.ability,n=a.GetAbilityName(),p=h.GetAbsOrigin();
        if(n===Q&&this.has("qop_l_strike")){
            let u=e.target??a.GetCursorTarget();
            if(!u&&a.GetSpecialValueFor("aoe_radius")>0)
                u=FindUnitsInRadius(h.GetTeamNumber(),a.GetCursorPosition(),undefined,a.GetSpecialValueFor("aoe_radius"),
                    UnitTargetTeam.ENEMY,UnitTargetType.HERO,UnitTargetFlags.NONE,FindOrder.CLOSEST,false).find(unit=>real(unit));
            if(enemy(h,u)&&real(u))this.pending.set(u,now()+distance(p,u.GetAbsOrigin())/Math.max(1,a.GetSpecialValueFor("projectile_speed"))+1.5);
        }
        if(n===W){
            if(this.blink&&this.has("qop_l_blink"))this.slice(a,this.blink,p);
            this.blink=undefined;
        }
        if(n===E&&now()<=this.primingUntil){
            this.primingUntil=-Infinity;
            if(this.breath)this.scream();
            const fx=ParticleManager.CreateParticle("particles/ui_mouseactions/range_display.vpcf",ParticleAttachment.ABSORIGIN_FOLLOW,h);
            ParticleManager.SetParticleControl(fx,1,Vector(125,0,0));
            this.breath={skill:a,end:now()+0.45,fx,amount:0};
            legendCue(h,"queenofpain_e",p,0.45);
        }
        if(n===R&&this.has("qop_l_wave")){
            this.closeWave();
            const aim=a.GetCursorPosition(),angle=Math.atan2(aim.y-p.y,aim.x-p.x);
            this.wave={skill:a,pos:p,start:now(),last:now(),riding:true,angle,budget:((this.stats().awake?85:55)+(this.has("qop_p_deafen")?15:0))*Math.PI/180,
                damage:this.value(a,"damage"),range:this.value(a,"distance"),width:this.value(a,"starting_aoe"),endWidth:this.value(a,"final_aoe"),
                hit:new Set(),finish:new Map(),fx:beam(p,p),done:false};
            legendCue(h,"queenofpain_r",p,0.95);
        }
    }
    OnTakeDamage(e:ModifierInstanceEvent){
        if(!IsServer()||e.attacker!==this.GetParent()||!this.pending.has(e.unit)||e.inflictor?.GetAbilityName()!==Q)return;
        this.pending.delete(e.unit);
        stop(this.threads.get(e.unit)?.fx);
        this.threads.set(e.unit,{target:e.unit,skill:e.inflictor,wait:now()+0.1});
    }
    private stitch(t:Thread){
        const h=this.GetParent(),u=t.target,a=t.skill;
        const debuff=live(u)?u.FindModifierByNameAndCaster("modifier_queenofpain_shadow_strike",h):undefined;
        if(!debuff)return now()<t.wait;
        const p=h.GetAbsOrigin(),q=u.GetAbsOrigin(),d=distance(p,q);
        if(t.fx===undefined)t.fx=beam(p,q);
        ParticleManager.SetParticleControl(t.fx,0,Vector(p.x,p.y,p.z+85));
        ParticleManager.SetParticleControl(t.fx,1,Vector(q.x,q.y,q.z+75));
        const near=d<=(this.has("qop_p_sip")?375:300);
        if(!near&&d<=800)return true;
        const interval=Math.max(0.1,a.GetSpecialValueFor("damage_interval")),left=debuff.GetRemainingTime();
        const elapsed=Math.max(0,debuff.GetDuration()-left);
        const ticks=Math.min(near&&!this.stats().awake?2:3,Math.floor((left+elapsed)/interval)-Math.floor(elapsed/interval));
        if(ticks<=0)return false;
        // Remove exactly the consumed ticks from the tail, preserving the engine's next tick phase.
        debuff.SetDuration(Math.max(0.01,left-interval*ticks),true);
        legendCue(h,"queenofpain_q",q,0.55);
        let dealt=0;
        for(let i=0;i<ticks&&live(u);i++)dealt+=ApplyDamage({attacker:h,victim:u,ability:a,damage:a.GetSpecialValueFor("duration_damage"),damage_type:DamageTypes.MAGICAL});
        if(near&&live(h))h.Heal(dealt,a);
        if(!near&&live(h)&&this.has("qop_p_sip"))h.Heal(dealt*0.3,a);
        if(!near&&live(u)&&this.has("qop_p_venom"))ApplyDamage({attacker:h,victim:u,ability:a,damage:Math.min(120,u.GetMaxHealth()*0.04),damage_type:DamageTypes.MAGICAL});
        return false;
    }
    private slice(a:CDOTABaseAbility,p:Vector,q:Vector){
        const h=this.GetParent(),len=distance(p,q);
        if(len<1)return;
        const width=this.has("qop_p_rush")?140:105;
        legendCue(h,"queenofpain_w",q,0.5);
        for(const sign of [-1,1]){
            const dx=sign*width*(p.y-q.y)/len,dy=sign*width*(q.x-p.x)/len;
            this.cuts.set(beam(point(p,dx,dy),point(q,-dx,-dy)),now()+0.28);
        }
        for(const u of FindUnitsInLine(h.GetTeamNumber(),p,q,undefined,width,UnitTargetTeam.ENEMY,UnitTargetType.HERO|UnitTargetType.BASIC,UnitTargetFlags.NONE)){
            const x=u.GetAbsOrigin(),along=((x.x-p.x)*(q.x-p.x)+(x.y-p.y)*(q.y-p.y))/len;
            if(along<0||along>len)continue;
            ApplyDamage({attacker:h,victim:u,ability:a,damage:h.GetAverageTrueAttackDamage(u),damage_type:DamageTypes.PHYSICAL});
            if(live(u)&&real(u)&&distance(q,x)<=(this.stats().awake?400:250)+(this.has("qop_p_rush")?75:0))
                u.AddNewModifier(h,a,WING,{duration:this.has("qop_p_masquerade")?1.9:1.4});
        }
    }
    GetModifierTotal_ConstantBlock(e:ModifierAttackEvent){
        const h=this.GetParent(),b=this.breath;
        if(!IsServer()||!b||b.source||now()>b.end||e.damage<=0||e.inflictor||e.no_attack_cooldown||
            e.damage_category!==DamageCategory.ATTACK||(e.damage_flags&(DamageFlag.REFLECTION|DamageFlag.HPLOSS))!==0||
            !enemy(h,e.attacker)||!real(e.attacker))return 0;
        b.source=e.attacker;
        b.amount=Math.min(e.damage,h.GetMaxHealth()*(this.stats().awake?0.35:0.25));
        b.end=now();
        return b.amount;
    }
    private scream(){
        const h=this.GetParent(),b=this.breath!;
        this.breath=undefined;
        stop(b.fx);
        this.echo=!!b.source&&this.has("qop_p_echo");
        const radius=b.skill.GetSpecialValueFor("area_of_effect");
        b.skill.OnSpellStart();
        this.echo=false;
        if(b.source&&this.has("qop_p_haste")){
            const w=h.FindAbilityByName(W);
            if(w&&w.GetCooldownTimeRemaining()>0){
                const left=w.GetCooldownTimeRemaining()-1.5;
                w.EndCooldown();
                if(left>0)w.StartCooldown(left);
            }
        }
        if(enemy(h,b.source)&&distance(h.GetAbsOrigin(),b.source.GetAbsOrigin())<=radius)
            ApplyDamage({attacker:h,victim:b.source,ability:b.skill,damage:b.amount,damage_type:DamageTypes.MAGICAL});
    }

    OnOrder(e:ModifierUnitEvent){
        const w=this.wave;
        if(!IsServer()||!w?.riding||e.unit!==this.GetParent())return;
        if(e.order_type===UnitOrder.STOP||e.order_type===UnitOrder.HOLD_POSITION)this.dismount(w);
        if(e.order_type===UnitOrder.MOVE_TO_POSITION)w.aim=e.new_pos;
    }
    private dismount(w:Wave){
        if(!w.riding)return;
        w.riding=false;
        const h=this.GetParent();
        if(live(h))FindClearSpaceForUnit(h,h.GetAbsOrigin(),true);
    }
    private closeWave(){
        if(!this.wave)return;
        this.dismount(this.wave);
        stop(this.wave.fx);
        this.wave=undefined;
    }
    private ride(w:Wave){
        const h=this.GetParent(),t=now();
        for(const [u,end] of w.finish){
            if(t<end)continue;
            w.finish.delete(u);
            if(enemy(h,u)){
                const scale=this.has("qop_p_encore")?(real(u)&&u.GetHealth()<u.GetMaxHealth()/2?0.6:0.5):0.35;
                ApplyDamage({attacker:h,victim:u,ability:w.skill,damage:w.damage*scale,damage_type:DamageTypes.PURE});
            }
        }
        if(w.done){if(w.finish.size===0)this.closeWave();return;}
        const dt=Math.min(t,w.start+0.95)-w.last;
        if(dt<=0)return;
        w.last=t;
        if(w.riding&&(h.IsStunned()||h.IsHexed()||h.IsOutOfGame()))this.dismount(w);
        if(w.riding&&w.aim){
            const da=Math.atan2(w.aim.y-w.pos.y,w.aim.x-w.pos.x)-w.angle;
            const turn=Math.atan2(Math.sin(da),Math.cos(da)),limit=Math.min(w.budget,dt*2.7);
            const delta=Math.min(limit,Math.max(-limit,turn));
            w.angle+=delta;
            w.budget-=Math.abs(delta);
        }
        const x=Math.cos(w.angle),y=Math.sin(w.angle),p=w.pos;
        w.pos=GetGroundPosition(point(p,x*dt*w.range/0.95,y*dt*w.range/0.95),h);
        const width=w.width+(w.endWidth-w.width)*Math.min(1,(t-w.start)/0.95);
        ParticleManager.SetParticleControl(w.fx,0,point(w.pos,-y*width,x*width));
        ParticleManager.SetParticleControl(w.fx,1,point(w.pos,y*width,-x*width));
        if(w.riding)h.SetAbsOrigin(Vector(w.pos.x,w.pos.y,w.pos.z+65));
        const units=FindUnitsInRadius(h.GetTeamNumber(),w.pos,undefined,width+distance(p,w.pos)+64,
            UnitTargetTeam.ENEMY,UnitTargetType.HERO|UnitTargetType.BASIC,UnitTargetFlags.MAGIC_IMMUNE_ENEMIES,FindOrder.ANY,false);
        for(const u of units){
            if(w.hit.has(u))continue;
            const q=u.GetAbsOrigin(),side=(q.y-p.y)*x-(q.x-p.x)*y,along=(q.x-p.x)*x+(q.y-p.y)*y;
            if(Math.abs(side)>width||along< -32||along>distance(p,w.pos)+32)continue;
            w.hit.add(u);
            ApplyDamage({attacker:h,victim:u,ability:w.skill,damage:w.damage,damage_type:DamageTypes.PURE});
            if(!live(u))continue;
            const center=Math.abs(side)<=95+(this.has("qop_p_deafen")?35:0),sign=side<0?-1:1;
            const origin=center?point(q,-100*x,-100*y):point(q,sign*y*100,-sign*x*100);
            const duration=center?0.32:w.skill.GetSpecialValueFor("knockback_duration");
            u.AddNewModifier(h,w.skill,"modifier_knockback",{center_x:origin.x,center_y:origin.y,center_z:origin.z,
                duration,knockback_duration:duration,knockback_distance:center?300:w.skill.GetSpecialValueFor("knockback_distance"),
                knockback_height:0,should_stun:0});
            if(center)w.finish.set(u,t+duration);
        }
        if(t>=w.start+0.95){
            this.dismount(w);
            w.done=true;
            ParticleManager.SetParticleControl(w.fx,0,w.pos);
            ParticleManager.SetParticleControl(w.fx,1,w.pos);
        }
    }
    OnIntervalThink(){
        for(const [u,end] of this.pending)if(now()>end||!live(u))this.pending.delete(u);
        for(const [u,t] of this.threads)if(!this.stitch(t)){stop(t.fx);this.threads.delete(u);}
        for(const [fx,end] of this.cuts)if(now()>=end){stop(fx);this.cuts.delete(fx);}
        if(this.breath&&now()>=this.breath.end)this.scream();
        if(this.wave)this.ride(this.wave);
    }
    private reset(){
        this.closeWave();
        this.primingUntil=-Infinity;
        this.blink=undefined;
        this.pending.clear();
        stop(this.breath?.fx);
        this.breath=undefined;
        for(const [,t] of this.threads)stop(t.fx);
        this.threads.clear();
        for(const [fx] of this.cuts)stop(fx);
        this.cuts.clear();
    }
    OnDeath(e:ModifierInstanceEvent){if(IsServer()&&e.unit===this.GetParent())this.reset();}
    OnDestroy(){if(IsServer())this.reset();}
}
export { QueenLegends as modifier_orb_queenofpain_legend };
modifier_orb_queenofpain_legend=registerModifier("modifier_orb_queenofpain_legend",QueenLegends);
modifier_orb_queenofpain_wing=registerModifier("modifier_orb_queenofpain_wing",RazorWing);
