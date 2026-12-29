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
    var modifier_orb_drow_ranger_legend: unknown;
    var modifier_orb_drow_fan_slow: unknown;
}
const Q="drow_ranger_frost_arrows", W="drow_ranger_wave_of_silence", E="drow_ranger_multishot", R="drow_ranger_marksmanship";
const ice="drow_l_blizzard", shield="drow_l_tempest", fan="drow_l_volley", sight="drow_l_eagle";
function turn(v:Vector,a:number){return Vector(v.x*Math.cos(a)-v.y*Math.sin(a),v.x*Math.sin(a)+v.y*Math.cos(a),0);}
function dot(a:Vector,b:Vector){return a.x*b.x+a.y*b.y;}
function ridgePush(p:Vector,shot:Vector,point:Vector,normal:Vector,wide:boolean){
    const forward=dot(shot,normal);
    if(forward<=0.001)return 190;
    // Intersect the shot ray with the original ridge plane without steering the victim.
    const offset=Vector(p.x-point.x,p.y-point.y,0);
    const travel=-dot(offset,normal)/forward;
    if(travel<=190)return 190;
    const side=turn(normal,Math.PI/2),start=dot(offset,side),half=wide?180:130;
    if(Math.abs(start)>half||Math.abs(start+travel*dot(shot,side))>half)return 190;
    return Math.min(travel,wide?430:330);
}
function nearby(h:CDOTA_BaseNPC,p:Vector,r:number,creeps=false){
    return FindUnitsInRadius(h.GetTeamNumber(),p,undefined,r,UnitTargetTeam.ENEMY,
        creeps?UnitTargetType.HERO+UnitTargetType.BASIC:UnitTargetType.HERO,UnitTargetFlags.MAGIC_IMMUNE_ENEMIES,FindOrder.CLOSEST,false);
}
class FanSlow extends ModBase {
    IsDebuff(){return true;}
    DeclareFunctions(){return [ModifierFunction.MOVESPEED_BONUS_PERCENTAGE];}
    GetModifierMoveSpeedBonus_Percentage(){return this.GetAbility()?.GetSpecialValueFor("frost_arrows_movement_speed")??0;}
}
interface Wave {
    origin:Vector; axis:Vector; last:boolean; count:number; angle:number; range:number; width:number;
    speed:number; start:number; damage:number; skill:CDOTABaseAbility; hits:Set<CDOTA_BaseNPC>; arrows:ParticleID[];
    heroArrows?:Map<CDOTA_BaseNPC,Set<number>>;
}
export class DrowLegends extends ModBase {
    IsHidden(){return true;}
    IsPurgable(){return false;}
    RemoveOnDeath(){return false;}
    OnCreated(){if(IsServer())this.StartIntervalThink(0.03);}
    private owned(id:string){return (bonusesOf(this.GetParent().GetPlayerOwnerID(),true,now()).code[id]??0)>0;}
    private awake(){return bonusesOf(this.GetParent().GetPlayerOwnerID(),true,now()).awake;}
    OnDeath(e:ModifierInstanceEvent){if(IsServer()&&e.unit===this.GetParent())this.reset();}
    OnDestroy(){if(IsServer())this.reset();}
    private ridge?:{cue?:ReturnType<typeof legendCue>;unit:CDOTA_BaseNPC;point:Vector;axis:Vector;until:number;marks:ParticleID[];attempt?:number;skill:CDOTABaseAbility};
    private ready=-100;
    private gustUntil=-100;
    private guard?:{axis:Vector;until:number;skill:CDOTABaseAbility};
    private counter?:{target:CDOTA_BaseNPC;at:number;skill:CDOTABaseAbility;damage:number;fx:ParticleID;from:Vector;start:number};
    private cast?:{axis:Vector;next:number;total:number;at:number;interval:number;skill:CDOTABaseAbility};
    private waves:Wave[]=[];
    private arc?:{point:Vector;target:CDOTA_BaseNPC;side:number;until:number;fx:ParticleID[]};
    private moving?:{target:CDOTA_BaseNPC;at:number;until:number};
    private frost=new Map<number,Vector>();
    private manual?:CDOTA_BaseNPC;
    DeclareFunctions(){return [ModifierFunction.ON_ABILITY_EXECUTED,ModifierFunction.ON_ATTACK,ModifierFunction.ON_ATTACK_LANDED,
        ModifierFunction.ON_ATTACK_RECORD_DESTROY,ModifierFunction.TOTAL_CONSTANT_BLOCK,ModifierFunction.ON_DEATH,
        ModifierFunction.OVERRIDE_ABILITY_SPECIAL,ModifierFunction.OVERRIDE_ABILITY_SPECIAL_VALUE];}
    GetPriority(){return ModifierPriority.SUPER_ULTRA;}
    private onArc(h:CDOTA_BaseNPC){
        const a=this.arc;
        return !!a && now()<a.until && distance(h.GetAbsOrigin(),a.point)<=(this.owned("drow_p_range")?76:56) && enemy(h,a.target) && this.enabled(h,a.target);
    }
    GetModifierOverrideAbilitySpecial(e:ModifierOverrideAbilitySpecialEvent):0|1 {
        if(!IsServer()||!e.ability)return 0;
        const key=e.ability_special_value,name=e.ability.GetAbilityName();
        // Keep the native channel but replace its projectiles with independently tracked waves.
        if(name===E&&(key==="arrow_range_base"||key==="arrow_range_multiplier")&&this.owned(fan))return 1;
        if(name===R&&key==="chance"&&this.arc&&this.GetParent().GetAttackTarget()===this.arc.target&&this.onArc(this.GetParent()))return 1;
        return 0;
    }
    GetModifierOverrideAbilitySpecialValue(e?:ModifierOverrideAbilitySpecialEvent){
        return e?.ability_special_value==="chance"?100:e?.ability_special_value==="arrow_range_base"?1:0;
    }
    OnAbilityExecuted(e:ModifierAbilityEvent){
        if(!IsServer()||e.unit!==this.GetParent())return;
        const h=e.unit,a=e.ability,name=a.GetAbilityName(),p=h.GetAbsOrigin(),t=now();
        if(name===Q){this.manual=e.target;return;}
        if(name!==W&&name!==E)return;
        const cursor=a.GetCursorPosition(),axis=distance(p,cursor)>1?dir(p,cursor):h.GetForwardVector();
        if(name===W){
            this.gustUntil=t+1.3;
            if(!this.owned(shield))return;
            const window=this.owned("drow_p_gale")?0.7:0.5;
            this.guard={axis,until:t+window,skill:a};
            legendCue(h,"drow_ranger_w",move(p,axis,90),window);
            for(const u of nearby(h,p,275)){
                if(!enemy(h,u)||dot(axis,dir(p,u.GetAbsOrigin()))<0)continue;
                if(u.IsAttacking())u.Interrupt();
                this.reflect(u,h.GetAverageTrueAttackDamage(u));
                break;
            }
        } else if(this.owned(fan)){
            const total=Math.max(2,a.GetSpecialValueFor("wave_count"));
            const channel=a.GetChannelTime();
            const duration=channel>0?channel:a.GetSpecialValueFor("AbilityChannelTime");
            this.cast={axis,total,next:0,at:t+0.08,interval:Math.max(0.1,(duration-0.22)/(total-1)),skill:a};
            legendCue(h,"drow_ranger_e",p,duration);
        }
    }
    private reflect(u:CDOTA_BaseNPC,raw:number){
        if(!this.guard)return;
        const h=this.GetParent(),from=h.GetAbsOrigin(),start=now();
        clear(this.counter?.fx);
        this.counter={target:u,start,from,at:start+distance(from,u.GetAbsOrigin())/1600,skill:this.guard.skill,
            damage:Math.min(this.awake()?550:400,100+raw)+(this.owned("drow_p_silent")?50:0),fx:mark(from,22)};
        this.guard=undefined;
        h.EmitSound("Hero_DrowRanger.Attack");
    }
    GetModifierTotal_ConstantBlock(e:ModifierAttackEvent){
        if(!IsServer()||!this.guard||now()>this.guard.until||e.inflictor||e.damage_category!==DamageCategory.ATTACK||e.damage<=0)return 0;
        const h=this.GetParent(),u=e.attacker;
        if(!enemy(h,u)||dot(this.guard.axis,dir(h.GetAbsOrigin(),u.GetAbsOrigin()))<0)return 0;
        this.reflect(u,e.original_damage??e.damage);
        return e.damage;
    }
    private enabled(h:CDOTA_BaseNPC,u:CDOTA_BaseNPC){
        const r=h.FindAbilityByName(R);
        if(!r||!r.GetLevel()||h.PassivesDisabled())return false;
        const range=r.GetSpecialValueFor("disable_range");
        return distance(h.GetAbsOrigin(),u.GetAbsOrigin())>range &&
            !nearby(h,h.GetAbsOrigin(),range).some(v=>enemy(h,v));
    }
    OnAttack(e:ModifierAttackEvent){
        if(!IsServer()||e.attacker!==this.GetParent()||e.no_attack_cooldown)return;
        const h=e.attacker,u=e.target,q=h.FindAbilityByName(Q),p=h.GetAbsOrigin();
        const frost=this.manual===u||(q?.GetAutoCastState()&&!h.IsSilenced()&&q.IsOwnersManaEnough());
        this.manual=undefined;
        this.moving=undefined;
        if(!enemy(h,u))return;
        if(q&&q.GetLevel()>0&&frost&&this.owned(ice))this.frost.set(e.record,p);
        if(!this.owned(sight)||!this.enabled(h,u))return;
        const a=this.arc,hit=a?.target===u&&this.onArc(h);
        if(a&&now()<a.until&&!hit)return;
        if(hit){
            const at=now()+h.GetSecondsPerAttack(false);
            this.moving={target:u,at,until:at+0.65};
            legendCue(h,"drow_ranger_r",p,0.4);
            h.EmitSound("Hero_DrowRanger.Marksmanship.Target");
        }
        this.clearArc();
        let side=hit&&a?a.side:1;
        const axis=dir(p,u.GetAbsOrigin());
        for(let i=0;i<2;i++){
            const point=move(p,turn(axis,side*Math.PI/2),120);
            if(GridNav.IsTraversable(point)&&!GridNav.IsBlocked(point)){
                this.arc={point,side,target:u,until:now()+(this.awake()?2:1.5)+(this.owned("drow_p_precise")?0.3:0),
                    fx:[-35,0,35].map(n=>mark(move(point,axis,n),27))};
                break;
            }
            side=-side;
        }
    }
    OnAttackRecordDestroy(e:ModifierAttackEvent){if(IsServer()&&e.attacker===this.GetParent())this.frost.delete(e.record);}
    OnAttackLanded(e:ModifierAttackEvent){
        if(!IsServer()||e.attacker!==this.GetParent())return;
        const h=e.attacker,u=e.target,from=this.frost.get(e.record),q=h.FindAbilityByName(Q);
        if(!from||!q||!enemy(h,u)||u.IsDebuffImmune()||!h.IsAlive())return;
        this.frost.delete(e.record);
        const p=u.GetAbsOrigin(),axis=dir(from,p),r=this.ridge;
        if(!r&&now()>=this.ready){
            const point=move(p,axis,160);
            this.ready=now()+6;
            this.ridge={point,axis,unit:u,until:now()+3,skill:q,
                marks:(this.owned("drow_p_chill")?[-140,-70,0,70,140]:[-90,0,90]).map(n=>mark(move(point,turn(axis,Math.PI/2),n),42))};
            this.ridge.cue=legendCue(h,"drow_ranger_q",point,3);
            h.EmitSound("Hero_DrowRanger.FrostArrows");
        } else if(r&&r.unit===u&&!r.attempt&&now()<r.until){
            r.attempt=now()+0.3;
            const center=move(p,axis,-100);
            u.AddNewModifier(h,q,"modifier_knockback",{center_x:center.x,center_y:center.y,center_z:center.z,
                knockback_distance:ridgePush(p,axis,r.point,r.axis,this.owned("drow_p_chill")),
                knockback_height:0,duration:0.22,knockback_duration:0.22,should_stun:0});
        }
    }
    private volley(h:CDOTA_BaseNPC,t:number){
        const c=this.cast;
        if(!c||(c.next===0&&t<c.at))return;
        // Moving Multishot uses its own modifier even when IsChanneling() is false.
        const active=h.HasModifier("modifier_drow_ranger_multishot");
        if(!active&&(!h.IsChanneling()||h.GetCurrentActiveAbility()!==c.skill)){this.cast=undefined;return;}
        if(t<c.at)return;
        if(c.next===0&&active){
            // The moving modifier can end before the KV channel time. Reserve three think ticks.
            const remaining=h.FindModifierByName?.("modifier_drow_ranger_multishot")?.GetRemainingTime();
            if(remaining!==undefined&&remaining>0){
                c.at=t;
                c.interval=Math.max(0.03,(remaining-0.09)/(c.total-1));
            }
        }
        const skill=c.skill,origin=h.GetAbsOrigin(),last=c.next===c.total-1;
        const angle=skill.GetSpecialValueFor("arrow_angle")*Math.PI/180*(1-0.64*c.next/(c.total-1));
        const count=Math.max(3,skill.GetSpecialValueFor("arrow_count_per_wave"));
        const arrows:ParticleID[]=[];
        for(let i=0;i<count;i++)arrows.push(mark(origin,17));
        this.waves.push({origin,axis:c.axis,last,count,angle,skill,arrows,start:t,hits:new Set(),
            heroArrows:last?new Map<CDOTA_BaseNPC,Set<number>>():undefined,
            range:skill.GetLevelSpecialValueNoOverride("arrow_range_base",skill.GetLevel()-1)+
                h.Script_GetAttackRange()*skill.GetLevelSpecialValueNoOverride("arrow_range_multiplier",skill.GetLevel()-1),
            speed:skill.GetSpecialValueFor("arrow_speed")+(last&&this.owned("drow_p_hunter")?150:0),
            width:skill.GetSpecialValueFor("arrow_width")+(last&&this.owned("drow_p_hunt")?10:0),
            damage:h.GetAverageTrueAttackDamage(h)*skill.GetSpecialValueFor("arrow_damage_pct")/100});
        h.EmitSound("Hero_DrowRanger.Attack");
        c.next++;
        c.at+=c.interval;
        if(last)this.cast=undefined;
    }
    private fly(h:CDOTA_BaseNPC,w:Wave,t:number){
        const length=Math.min(w.range,(t-w.start)*w.speed),center=move(w.origin,w.axis,length);
        const units=nearby(h,center,w.width+length*w.angle/2+40,true);
        const damage=new Map<CDOTA_BaseNPC,number>();
        for(let i=0;i<w.count;i++){
            const central=w.last&&i<3;
            const angle=!w.last?w.angle*(i/(w.count-1)-0.5):central?(i-1)*0.024:
                (i%2===0?1:-1)*w.angle/2;
            const point=move(w.origin,turn(w.axis,angle),length);
            ParticleManager.SetParticleControl(w.arrows[i],0,point);
            for(const u of units){
                if(distance(point,u.GetAbsOrigin())>w.width)continue;
                const amount=!w.last?1:central?1:0.5;
                if(w.heroArrows&&u.IsRealHero()){
                    // Adjacent arrows can enter the same hero's hit radius on different ticks.
                    let seen=w.heroArrows.get(u);
                    if(!seen){seen=new Set<number>();w.heroArrows.set(u,seen);}
                    if(seen.has(i))continue;
                    seen.add(i);
                    damage.set(u,(damage.get(u)??0)+amount);
                }else if(!w.hits.has(u)){
                    damage.set(u,Math.max(damage.get(u)??0,amount));
                }
            }
        }
        for(const [u,mult] of damage){
            if(!w.hits.has(u)){
                w.hits.add(u);
                const q=h.FindAbilityByName(Q);
                if(q&&q.GetLevel()>0&&!u.IsDebuffImmune())
                    u.AddNewModifier(h,q,"modifier_orb_drow_fan_slow",{duration:q.GetSpecialValueFor("AbilityDuration")*(1-u.GetStatusResistance())});
            }
            ApplyDamage({attacker:h,victim:u,ability:w.skill,damage_type:DamageTypes.PHYSICAL,
                damage:w.damage*mult*(w.last&&this.awake()?1.25:1)});
        }
        if(length<w.range)return true;
        for(const id of w.arrows)clear(id);
        return false;
    }
    private checkRidge(h:CDOTA_BaseNPC,t:number){
        const r=this.ridge;
        if(!r)return;
        const u=r.unit;
        if(t>=r.until||!enemy(h,u)){this.clearRidge();return;}
        if(u.IsDebuffImmune()||(t>(r.attempt??-1)&&t>this.gustUntil&&!u.HasModifier("modifier_drow_ranger_wave_of_silence_knockback")))return;
        const p=u.GetAbsOrigin(),delta=Vector(p.x-r.point.x,p.y-r.point.y,0);
        const wide=this.owned("drow_p_chill");
        if(Math.abs(dot(delta,r.axis))>(wide?55:40)||Math.abs(dot(delta,turn(r.axis,Math.PI/2)))>(wide?180:130))return;
        this.clearRidge();
        const stun=this.owned("drow_p_grip")?1.15:0.8;
        u.AddNewModifier(h,r.skill,"modifier_stunned",{duration:stun*(1-u.GetStatusResistance())});
        u.EmitSound("Hero_Crystal.CrystalNova");
        ApplyDamage({attacker:h,victim:u,ability:r.skill,damage_type:DamageTypes.MAGICAL,damage:this.awake()?360:240});
    }
    OnIntervalThink(){
        const h=this.GetParent(),t=now();
        if(!h.IsAlive())return;
        this.checkRidge(h,t);
        this.volley(h,t);
        if(this.waves.length>0)this.waves=this.waves.filter(w=>this.fly(h,w,t));
        const c=this.counter;
        if(c){
            if(!enemy(h,c.target)||t>=c.at){
                this.counter=undefined;
                clear(c.fx);
                if(enemy(h,c.target))ApplyDamage({attacker:h,victim:c.target,ability:c.skill,damage_type:DamageTypes.PHYSICAL,damage:c.damage});
            } else {
                const end=c.target.GetAbsOrigin();
                ParticleManager.SetParticleControl(c.fx,0,move(c.from,dir(c.from,end),distance(c.from,end)*(t-c.start)/(c.at-c.start)));
            }
        }
        if(this.arc&&(t>=this.arc.until||!enemy(h,this.arc.target)))this.clearArc();
        const m=this.moving;
        if(!m)return;
        const u=m.target;
        if(t>=m.until||!enemy(h,u)){this.moving=undefined;return;}
        if(t<m.at||!h.IsMoving()||!h.AttackReady()||h.IsStunned()||h.IsDisarmed()||h.IsChanneling()||h.IsHexed()||
            !h.CanEntityBeSeenByMyTeam(u)||u.IsAttackImmune()||!this.enabled(h,u)||distance(h.GetAbsOrigin(),u.GetAbsOrigin())>h.Script_GetAttackRange())return;
        this.moving=undefined;
        h.PerformAttack(u,true,true,false,false,true,false,false);
    }
    private clearRidge(){this.ridge?.cue?.remove();if(this.ridge)for(const id of this.ridge.marks)clear(id);this.ridge=undefined;}
    private clearArc(){if(this.arc)for(const id of this.arc.fx)clear(id);this.arc=undefined;}
    private reset(){
        this.clearRidge();this.clearArc();this.frost.clear();this.manual=undefined;
        for(const w of this.waves)for(const id of w.arrows)clear(id);
        clear(this.counter?.fx);
        this.waves=[];this.cast=undefined;this.counter=undefined;this.guard=undefined;this.moving=undefined;
    }
}
export { DrowLegends as modifier_orb_drow_ranger_legend };
modifier_orb_drow_ranger_legend=registerModifier("modifier_orb_drow_ranger_legend",DrowLegends);
modifier_orb_drow_fan_slow=registerModifier("modifier_orb_drow_fan_slow",FanSlow);
