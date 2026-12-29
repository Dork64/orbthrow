local ____lualib = require("lualib_bundle")
local __TS__Class = ____lualib.__TS__Class
local __TS__ClassExtends = ____lualib.__TS__ClassExtends
local __TS__ArraySome = ____lualib.__TS__ArraySome
local ____exports = {}
local ____modbase = require("lib.modbase")
local ModBase = ____modbase.ModBase
local ____registry = require("lib.registry")
local registerModifier = ____registry.registerModifier
local ____orbstore = require("core.orbstore")
local bonusesOf = ____orbstore.bonusesOf
local ____legend_cue = require("core.legend_cue")
local legendCue = ____legend_cue.legendCue
local function now()
    return GameRules:GetGameTime()
end
local function distance(a, b)
    return math.sqrt((a.x - b.x) ^ 2 + (a.y - b.y) ^ 2)
end
local function move(a, d, n)
    return Vector(a.x + d.x * n, a.y + d.y * n, a.z)
end
local function dir(a, b)
    local n = math.max(
        1,
        distance(a, b)
    )
    return Vector((b.x - a.x) / n, (b.y - a.y) / n, 0)
end
local function enemy(h, u)
    return not not u and IsValidEntity(u) and u:IsAlive() and not u:IsOutOfGame() and not u:IsInvulnerable() and u:GetTeamNumber() ~= h:GetTeamNumber() and u:IsRealHero() and not u:IsIllusion()
end
local function mark(p, r)
    local id = ParticleManager:CreateParticle("particles/ui_mouseactions/range_display.vpcf", PATTACH_WORLDORIGIN, nil)
    ParticleManager:SetParticleControl(id, 0, p)
    ParticleManager:SetParticleControl(
        id,
        1,
        Vector(r, 0, 0)
    )
    ParticleManager:SetParticleControl(
        id,
        2,
        Vector(130, 205, 255)
    )
    return id
end
local function clear(id)
    if id == nil then
        return
    end
    ParticleManager:DestroyParticle(id, true)
    ParticleManager:ReleaseParticleIndex(id)
end
local Q = "luna_lucent_beam"
local W = "luna_lunar_orbit"
local E = "luna_moon_glaive"
local R = "luna_eclipse"
local pin = "luna_l_beam"
local saw = "luna_l_orbit"
local polo = "luna_l_glaive"
local dark = "luna_l_moonhunt"
local Pin = __TS__Class()
Pin.name = "Pin"
__TS__ClassExtends(Pin, ModBase)
function Pin.prototype.IsPurgable(self)
    return false
end
function Pin.prototype.IsHidden(self)
    return true
end
function Pin.prototype.GetPriority(self)
    return MODIFIER_PRIORITY_SUPER_ULTRA
end
function Pin.prototype.CheckState(self)
    return {
        [MODIFIER_STATE_INVISIBLE] = false,
        [MODIFIER_STATE_NO_UNIT_COLLISION] = true,
        [MODIFIER_STATE_ROOTED] = true,
        [MODIFIER_STATE_DISARMED] = true,
        [MODIFIER_STATE_NO_HEALTH_BAR] = true
    }
end
function Pin.prototype.DeclareFunctions(self)
    return {MODIFIER_PROPERTY_ABSOLUTE_NO_DAMAGE_MAGICAL, MODIFIER_PROPERTY_ABSOLUTE_NO_DAMAGE_PHYSICAL, MODIFIER_PROPERTY_ABSOLUTE_NO_DAMAGE_PURE}
end
function Pin.prototype.GetAbsoluteNoDamagePhysical(self)
    return 1
end
function Pin.prototype.GetAbsoluteNoDamageMagical(self)
    return 1
end
function Pin.prototype.GetAbsoluteNoDamagePure(self)
    return 1
end
local Rend = __TS__Class()
Rend.name = "Rend"
__TS__ClassExtends(Rend, ModBase)
function Rend.prototype.IsDebuff(self)
    return true
end
function Rend.prototype.DeclareFunctions(self)
    return {MODIFIER_PROPERTY_PHYSICAL_ARMOR_BONUS}
end
function Rend.prototype.GetModifierPhysicalArmorBonus(self)
    return -6
end
local Dark = __TS__Class()
Dark.name = "Dark"
__TS__ClassExtends(Dark, ModBase)
function Dark.prototype.IsHidden(self)
    return true
end
function Dark.prototype.IsPurgable(self)
    return false
end
function Dark.prototype.CheckState(self)
    return {[MODIFIER_STATE_INVISIBLE] = true}
end
function Dark.prototype.DeclareFunctions(self)
    return {MODIFIER_PROPERTY_INVISIBILITY_LEVEL}
end
function Dark.prototype.GetModifierInvisibilityLevel(self)
    return 1
end
local function travel(f, p, t)
    local percent = math.max(
        0,
        math.min(
            1,
            (t - f.start) / math.max(0.01, f.at - f.start)
        )
    )
    local axis = dir(f.from, p)
    local pos = move(
        f.from,
        axis,
        distance(f.from, p) * percent
    )
    ParticleManager:SetParticleControl(f.fx, 0, pos)
    local ____opt_0 = f.cue
    if ____opt_0 ~= nil then
        ____opt_0:moveTo(pos, axis)
    end
end
local function strike(h, u, skill, damage)
    ApplyDamage({
        attacker = h,
        victim = u,
        ability = skill,
        damage = damage,
        damage_type = DAMAGE_TYPE_PHYSICAL,
        damage_flags = bit.bor(DOTA_DAMAGE_FLAG_NO_SPELL_LIFESTEAL, DOTA_DAMAGE_FLAG_NO_SPELL_AMPLIFICATION)
    })
end
____exports.LunaLegends = __TS__Class()
local LunaLegends = ____exports.LunaLegends
LunaLegends.name = "LunaLegends"
__TS__ClassExtends(LunaLegends, ModBase)
function LunaLegends.prototype.____constructor(self, ...)
    ModBase.prototype.____constructor(self, ...)
    self.leapReady = 0
end
function LunaLegends.prototype.IsHidden(self)
    return true
end
function LunaLegends.prototype.IsPurgable(self)
    return false
end
function LunaLegends.prototype.RemoveOnDeath(self)
    return false
end
function LunaLegends.prototype.OnCreated(self)
    if IsServer() then
        self:StartIntervalThink(0.03)
    end
end
function LunaLegends.prototype.owned(self, id)
    return (bonusesOf(
        self:GetParent():GetPlayerOwnerID(),
        true,
        now()
    ).code[id] or 0) > 0
end
function LunaLegends.prototype.awake(self)
    return bonusesOf(
        self:GetParent():GetPlayerOwnerID(),
        true,
        now()
    ).awake
end
function LunaLegends.prototype.OnDeath(self, e)
    if IsServer() and e.unit == self:GetParent() then
        self:reset()
    end
end
function LunaLegends.prototype.OnDestroy(self)
    if IsServer() then
        self:reset()
    end
end
function LunaLegends.prototype.DeclareFunctions(self)
    return {
        MODIFIER_EVENT_ON_ABILITY_START,
        MODIFIER_EVENT_ON_ABILITY_EXECUTED,
        MODIFIER_EVENT_ON_TAKEDAMAGE,
        MODIFIER_EVENT_ON_ATTACK_START,
        MODIFIER_EVENT_ON_ATTACK_CANCELLED,
        MODIFIER_EVENT_ON_ATTACK,
        MODIFIER_EVENT_ON_ATTACK_LANDED,
        MODIFIER_EVENT_ON_DEATH
    }
end
function LunaLegends.prototype.OnAbilityStart(self, e)
    if not IsServer() or e.unit ~= self:GetParent() or e.ability:GetAbilityName() ~= Q or not self:owned(pin) then
        return
    end
    local target = e.target or e.ability:GetCursorTarget()
    self.beam = enemy(e.unit, target) and ({
        target = target,
        ["until"] = now() + e.ability:GetCastPoint() + 0.18
    }) or nil
end
function LunaLegends.prototype.OnAbilityExecuted(self, e)
    if not IsServer() or e.unit ~= self:GetParent() then
        return
    end
    local h = e.unit
    local skill = e.ability
    local name = skill:GetAbilityName()
    local t = now()
    if name == W and self:owned(saw) then
        local ____clear_4 = clear
        local ____opt_2 = self.orbit
        ____clear_4(____opt_2 and ____opt_2.fx)
        self.orbit = {
            skill = skill,
            ends = t + skill:GetSpecialValueFor("rotating_glaives_duration"),
            radius = skill:GetSpecialValueFor("rotating_glaives_movement_radius"),
            hits = 0,
            last = t - 1
        }
    end
    if name == R and self:owned(dark) then
        self:reveal()
        local interval = math.max(
            0.1,
            skill:GetSpecialValueFor("beam_interval")
        )
        local ____remote_5
        if remote then
            ____remote_5 = e.target or skill:GetCursorTarget()
        else
            ____remote_5 = h
        end
        local remote = h:HasScepter()
        local follow = ____remote_5
        self.winding = nil
        self.eclipse = {
            skill = skill,
            follow = follow,
            center = follow and follow:GetAbsOrigin() or skill:GetCursorPosition(),
            radius = skill:GetSpecialValueFor("radius"),
            ends = t + interval * skill:GetSpecialValueFor("beams"),
            interval = interval,
            next = t + interval,
            visibleUntil = t + 0.1,
            spent = false
        }
    end
end
function LunaLegends.prototype.OnTakeDamage(self, e)
    if not IsServer() or e.attacker ~= self:GetParent() or not e.inflictor or e.damage <= 0 then
        return
    end
    local h = e.attacker
    local u = e.unit
    local t = now()
    local a = e.inflictor
    if not h:IsAlive() or not enemy(h, u) then
        return
    end
    local ____temp_8 = a:GetAbilityName() == Q
    if ____temp_8 then
        local ____opt_6 = self.beam
        ____temp_8 = (____opt_6 and ____opt_6.target) == u
    end
    if ____temp_8 and t <= self.beam["until"] then
        self.beam = nil
        self:dropShadow()
        local p = u:GetAbsOrigin()
        local point = move(
            p,
            dir(
                p,
                h:GetAbsOrigin()
            ),
            220
        )
        local ward = CreateUnitByName(
            "npc_dota_observer_wards",
            point,
            false,
            nil,
            nil,
            DOTA_TEAM_NEUTRALS
        )
        if not ward then
            return
        end
        ward:SetDayTimeVisionRange(0)
        ward:SetNightTimeVisionRange(0)
        ward:SetModelScale(0.35)
        ward:SetDeathXP(0)
        ward:SetMinimumGoldBounty(0)
        ward:SetMaximumGoldBounty(0)
        ward:AddNewModifier(h, a, "modifier_orb_luna_pin", {})
        local duration = self:owned("luna_p_glare") and 3.6 or 3
        self.shadow = {
            target = u,
            ward = ward,
            hits = 0,
            ends = t + duration,
            skill = a,
            fx = mark(point, 65)
        }
        self.shadow.cue = legendCue(h, "luna_q", point, duration)
        return
    end
    local o = self.orbit
    if not o or a ~= o.skill or o.ends <= t or t - o.last < 0.08 or e.damage_type ~= DAMAGE_TYPE_PHYSICAL then
        return
    end
    if o.unit and o.unit ~= u then
        return
    end
    if math.abs(distance(
        u:GetAbsOrigin(),
        h:GetAbsOrigin()
    ) - o.radius) > 100 then
        return
    end
    o.last = t
    if not o.unit then
        o.unit = u
        o.hits = 0
        o.fx = mark(
            u:GetAbsOrigin(),
            60
        )
        legendCue(
            h,
            "luna_w",
            u:GetAbsOrigin(),
            0.45
        )
        return
    end
    u:EmitSound("Hero_Luna.MoonGlaive.Impact")
    local ____o_9, ____hits_10 = o, "hits"
    local ____o_hits_11 = ____o_9[____hits_10] + 1
    ____o_9[____hits_10] = ____o_hits_11
    if ____o_hits_11 < 3 then
        return
    end
    self.orbit = nil
    clear(o.fx)
    u:AddNewModifier(
        h,
        a,
        "modifier_orb_luna_rend",
        {duration = (self:owned("luna_p_thirdmoon") and 5 or 4) * (1 - u:GetStatusResistance())}
    )
    strike(
        h,
        u,
        a,
        h:GetAverageTrueAttackDamage(u) * (self:awake() and 2.5 or 1.75)
    )
end
function LunaLegends.prototype.launch(self, h, u, skill, index, damage)
    local p = h:GetAbsOrigin()
    local v = h:GetForwardVector()
    local moving = h:IsMoving()
    local t = now()
    local from = u:GetAbsOrigin()
    local point = move(
        p,
        moving and v or Vector(-v.y, v.x, 0),
        moving and math.max(
            130,
            h:GetIdealSpeed() * 0.4
        ) or 125
    )
    local at = t + math.max(
        0.18,
        distance(from, point) / 1500
    )
    self.rally = {
        target = u,
        skill = skill,
        fx = mark(from, 24 + 4 * index),
        circle = mark(point, 64),
        from = from,
        point = point,
        at = at,
        start = t,
        index = index,
        damage = damage,
        outbound = false
    }
    self.rally.cue = legendCue(h, "luna_e", from, at - t + 1.6)
end
function LunaLegends.prototype.OnAttackLanded(self, e)
    if not IsServer() or e.attacker ~= self:GetParent() or not e.attacker:IsAlive() or e.no_attack_cooldown then
        return
    end
    local h = e.attacker
    local u = e.target
    local s = self.shadow
    if s and u == s.ward then
        if now() >= s.ends or not enemy(h, s.target) or distance(
            s.target:GetAbsOrigin(),
            s.ward:GetAbsOrigin()
        ) <= 65 then
            self:dropShadow()
            return
        end
        local damage = e.original_damage > 1 and e.original_damage or h:GetAverageTrueAttackDamage(s.target)
        strike(
            h,
            s.target,
            s.skill,
            damage * ((self:awake() and 1 or 0.75) + (self:owned("luna_p_flash") and 0.1 or 0))
        )
        h:EmitSound("Hero_Luna.MoonGlaive.Impact")
        local ____s_12, ____hits_13 = s, "hits"
        local ____s_hits_14 = ____s_12[____hits_13] + 1
        ____s_12[____hits_13] = ____s_hits_14
        if ____s_hits_14 >= 2 then
            self:dropShadow()
        end
        return
    end
    if self.rally or not enemy(h, u) or h:PassivesDisabled() or not self:owned(polo) then
        return
    end
    local a = h:FindAbilityByName(E)
    if not a or a:GetLevel() == 0 then
        return
    end
    local others = FindUnitsInRadius(
        h:GetTeamNumber(),
        u:GetAbsOrigin(),
        nil,
        a:GetSpecialValueFor("range"),
        DOTA_UNIT_TARGET_TEAM_ENEMY,
        DOTA_UNIT_TARGET_HERO + DOTA_UNIT_TARGET_BASIC,
        DOTA_UNIT_TARGET_FLAG_FOW_VISIBLE + DOTA_UNIT_TARGET_FLAG_NO_INVIS + DOTA_UNIT_TARGET_FLAG_MAGIC_IMMUNE_ENEMIES,
        FIND_ANY_ORDER,
        false
    )
    if __TS__ArraySome(
        others,
        function(____, v) return v ~= u and not v:IsAttackImmune() and not v:IsWard() end
    ) then
        return
    end
    self:launch(
        h,
        u,
        a,
        1,
        h:GetAverageTrueAttackDamage(u)
    )
end
function LunaLegends.prototype.play(self, h, g, t)
    local u = g.target
    if not enemy(h, u) or h:PassivesDisabled() then
        self:dropRally()
        return
    end
    local ____end = u:GetAbsOrigin()
    local p = h:GetAbsOrigin()
    travel(g, g.outbound and ____end or g.point, t)
    if t < g.at then
        return
    end
    if g.outbound then
        self:dropRally()
        if u:IsAttackImmune() then
            return
        end
        strike(
            h,
            u,
            g.skill,
            g.damage * (0.2 + 0.4 * g.index + (self:owned("luna_p_sharp") and 0.1 or 0))
        )
        u:EmitSound("Hero_Luna.MoonGlaive.Impact")
        if g.index < 3 and enemy(h, u) then
            self:launch(
                h,
                u,
                g.skill,
                g.index + 1,
                g.damage
            )
        end
        return
    end
    if t > g.at + (self:awake() and 0.65 or 0.45) + (self:owned("luna_p_bounce") and 0.15 or 0) then
        self:dropRally()
        return
    end
    if not h:IsMoving() or distance(p, g.point) > 64 or h:IsStunned() or h:IsHexed() or h:IsDisarmed() then
        return
    end
    if not h:CanEntityBeSeenByMyTeam(u) or distance(p, ____end) > h:Script_GetAttackRange() + 150 or u:IsAttackImmune() then
        self:dropRally()
        return
    end
    g.outbound = true
    g.at = t + distance(p, ____end) / 1600
    g.start = t
    g.from = p
    ParticleManager:SetParticleControl(
        g.circle,
        1,
        Vector(0, 0, 0)
    )
end
function LunaLegends.prototype.reveal(self)
    local r = self.eclipse
    if not (r and r.ghost) then
        return
    end
    clear(r.ghost.fx)
    r.ghost = nil
    self:GetParent():RemoveModifierByName("modifier_orb_luna_dark")
end
function LunaLegends.prototype.inArea(self, h, r)
    if r.follow and IsValidEntity(r.follow) then
        r.center = r.follow:GetAbsOrigin()
    end
    return distance(
        h:GetAbsOrigin(),
        r.center
    ) <= r.radius
end
function LunaLegends.prototype.night(self, h, r, t)
    if t >= r.ends then
        self:reveal()
        self.eclipse = nil
        return
    end
    if t >= r.next then
        self:reveal()
        r.visibleUntil = r.next + 0.1
        r.next = r.next + r.interval
        r.spent = false
    end
    if not self:inArea(h, r) or not h:IsMoving() and (not self.winding or self.winding["until"] < t) or h:IsStunned() or h:IsRooted() or r.spent or t < r.visibleUntil then
        self:reveal()
        return
    end
    if not r.ghost then
        local point = h:GetAbsOrigin()
        r.ghost = {
            point = point,
            axis = h:GetForwardVector(),
            time = t,
            fx = mark(point, 48)
        }
        h:AddNewModifier(
            h,
            r.skill,
            "modifier_orb_luna_dark",
            {duration = math.max(0.03, r.next - t)}
        )
        return
    end
    local g = r.ghost
    g.point = move(
        g.point,
        g.axis,
        h:GetIdealSpeed() * (t - g.time)
    )
    g.time = t
    ParticleManager:SetParticleControl(g.fx, 0, g.point)
end
function LunaLegends.prototype.OnAttackStart(self, e)
    if not IsServer() or e.attacker ~= self:GetParent() or e.no_attack_cooldown then
        return
    end
    local ____opt_17 = self.eclipse
    local g = ____opt_17 and ____opt_17.ghost
    self.winding = g and ({
        target = e.target,
        from = g.point,
        ["until"] = now() + math.max(
            0.35,
            e.attacker:GetSecondsPerAttack(false)
        )
    }) or nil
end
function LunaLegends.prototype.OnAttackCancelled(self, e)
    if IsServer() and e.attacker == self:GetParent() then
        self.winding = nil
    end
end
function LunaLegends.prototype.OnAttack(self, e)
    if not IsServer() or e.attacker ~= self:GetParent() or e.no_attack_cooldown then
        return
    end
    local r = self.eclipse
    local wind = self.winding
    self.winding = nil
    local h = e.attacker
    local u = e.target
    local t = now()
    local ____temp_23
    if wind and wind.target == u and t <= wind["until"] then
        ____temp_23 = wind.from
    else
        local ____opt_19 = r and r.ghost
        ____temp_23 = ____opt_19 and ____opt_19.point
    end
    local from = ____temp_23
    if not r or not from then
        return
    end
    r.spent = true
    self:reveal()
    if t < self.leapReady or t >= r.ends or not enemy(h, u) or not self:inArea(h, r) then
        return
    end
    self.leapReady = t + (self:owned("luna_p_night") and 1.2 or 1.5)
    self.leap = {
        target = u,
        skill = r.skill,
        from = from,
        start = t,
        at = t + 0.23,
        fx = mark(from, 48),
        damage = h:GetAverageTrueAttackDamage(u) * ((self:awake() and 1.5 or 1) + (self:owned("luna_p_harvest") and 0.25 or 0))
    }
    self.leap.cue = legendCue(h, "luna_r", from, 0.3)
end
function LunaLegends.prototype.OnIntervalThink(self)
    local h = self:GetParent()
    local t = now()
    if not h:IsAlive() then
        return
    end
    local s = self.shadow
    local o = self.orbit
    if s and (t >= s.ends or not enemy(h, s.target) or not IsValidEntity(s.ward) or not s.ward:IsAlive() or distance(
        s.target:GetAbsOrigin(),
        s.ward:GetAbsOrigin()
    ) <= 65) then
        self:dropShadow()
    end
    if o and t >= o.ends then
        clear(o.fx)
        self.orbit = nil
    elseif o and o.unit then
        local valid = enemy(h, o.unit)
        if valid and o.fx ~= nil then
            ParticleManager:SetParticleControl(
                o.fx,
                0,
                o.unit:GetAbsOrigin()
            )
        end
        if not valid or math.abs(distance(
            h:GetAbsOrigin(),
            o.unit:GetAbsOrigin()
        ) - o.radius) > 100 then
            o.outside = o.outside or t
            if not valid or t - o.outside >= (self:owned("luna_p_guard") and 0.65 or 0.4) then
                clear(o.fx)
                o.unit = nil
                o.fx = nil
                o.outside = nil
                o.hits = 0
            end
        else
            o.outside = nil
        end
    end
    if self.rally then
        self:play(h, self.rally, t)
    end
    if self.eclipse then
        self:night(h, self.eclipse, t)
    end
    local l = self.leap
    if l then
        if not enemy(h, l.target) or t >= l.at then
            local ____opt_26 = l.cue
            if ____opt_26 ~= nil then
                ____opt_26:remove()
            end
            self.leap = nil
            clear(l.fx)
            if enemy(h, l.target) and not l.target:IsAttackImmune() then
                strike(h, l.target, l.skill, l.damage)
            end
        else
            travel(
                l,
                l.target:GetAbsOrigin(),
                t
            )
        end
    end
end
function LunaLegends.prototype.dropShadow(self)
    local s = self.shadow
    if not s then
        return
    end
    local ____opt_28 = s.cue
    if ____opt_28 ~= nil then
        ____opt_28:remove()
    end
    self.shadow = nil
    clear(s.fx)
    if IsValidEntity(s.ward) then
        UTIL_Remove(s.ward)
    end
end
function LunaLegends.prototype.dropRally(self)
    local ____opt_32 = self.rally
    local ____opt_30 = ____opt_32 and ____opt_32.cue
    if ____opt_30 ~= nil then
        ____opt_30:remove()
    end
    local ____clear_36 = clear
    local ____opt_34 = self.rally
    ____clear_36(____opt_34 and ____opt_34.fx)
    local ____clear_39 = clear
    local ____opt_37 = self.rally
    ____clear_39(____opt_37 and ____opt_37.circle)
    self.rally = nil
end
function LunaLegends.prototype.reset(self)
    self:dropShadow()
    self:dropRally()
    self:reveal()
    local ____clear_42 = clear
    local ____opt_40 = self.orbit
    ____clear_42(____opt_40 and ____opt_40.fx)
    local ____opt_45 = self.leap
    local ____opt_43 = ____opt_45 and ____opt_45.cue
    if ____opt_43 ~= nil then
        ____opt_43:remove()
    end
    local ____clear_49 = clear
    local ____opt_47 = self.leap
    ____clear_49(____opt_47 and ____opt_47.fx)
    self.orbit = nil
    self.eclipse = nil
    self.leap = nil
    self.beam = nil
    self.winding = nil
end
____exports.modifier_orb_luna_legend = ____exports.LunaLegends
modifier_orb_luna_legend = registerModifier("modifier_orb_luna_legend", ____exports.LunaLegends)
modifier_orb_luna_pin = registerModifier("modifier_orb_luna_pin", Pin)
modifier_orb_luna_rend = registerModifier("modifier_orb_luna_rend", Rend)
modifier_orb_luna_dark = registerModifier("modifier_orb_luna_dark", Dark)
return ____exports
