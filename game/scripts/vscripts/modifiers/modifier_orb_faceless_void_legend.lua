local ____lualib = require("lualib_bundle")
local __TS__Class = ____lualib.__TS__Class
local __TS__ClassExtends = ____lualib.__TS__ClassExtends
local Map = ____lualib.Map
local __TS__New = ____lualib.__TS__New
local Set = ____lualib.Set
local __TS__Iterator = ____lualib.__TS__Iterator
local __TS__ArraySplice = ____lualib.__TS__ArraySplice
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
local function live(u)
    return u ~= nil and IsValidEntity(u) and u:IsAlive()
end
local function enemy(h, u)
    return live(u) and u:GetTeamNumber() ~= h:GetTeamNumber() and not u:IsOutOfGame() and not u:IsInvulnerable()
end
local function real(u)
    return u:IsRealHero() and not u:IsIllusion()
end
local function distance(a, b)
    return math.sqrt((b.x - a.x) ^ 2 + (b.y - a.y) ^ 2)
end
local function point(a, dx, dy)
    return Vector(a.x + dx, a.y + dy, a.z)
end
local function beam(a, b)
    local fx = ParticleManager:CreateParticle("particles/units/heroes/hero_wisp/wisp_tether.vpcf", PATTACH_WORLDORIGIN, nil)
    ParticleManager:SetParticleControl(fx, 0, a)
    ParticleManager:SetParticleControl(fx, 1, b)
    return fx
end
local function stop(fx)
    if fx == nil then
        return
    end
    ParticleManager:DestroyParticle(fx, true)
    ParticleManager:ReleaseParticleIndex(fx)
end
local Q = "faceless_void_time_walk"
local W = "faceless_void_time_dilation"
local E = "faceless_void_time_lock"
local R = "faceless_void_chronosphere"
local SLOW = "modifier_orb_faceless_void_future"
local function ring(p, r)
    local fx = ParticleManager:CreateParticle("particles/ui_mouseactions/range_display.vpcf", PATTACH_WORLDORIGIN, nil)
    ParticleManager:SetParticleControl(fx, 0, p)
    ParticleManager:SetParticleControl(
        fx,
        1,
        Vector(r, 0, 0)
    )
    ParticleManager:SetParticleControl(
        fx,
        2,
        Vector(150, 75, 255)
    )
    return fx
end
____exports.FutureSlow = __TS__Class()
local FutureSlow = ____exports.FutureSlow
FutureSlow.name = "FutureSlow"
__TS__ClassExtends(FutureSlow, ModBase)
function FutureSlow.prototype.IsPurgable(self)
    return true
end
function FutureSlow.prototype.IsHidden(self)
    return false
end
function FutureSlow.prototype.GetTexture(self)
    return E
end
function FutureSlow.prototype.DeclareFunctions(self)
    return {MODIFIER_PROPERTY_MOVESPEED_BONUS_PERCENTAGE}
end
function FutureSlow.prototype.GetModifierMoveSpeedBonus_Percentage(self)
    return -70
end
____exports.VoidLegends = __TS__Class()
local VoidLegends = ____exports.VoidLegends
VoidLegends.name = "VoidLegends"
__TS__ClassExtends(VoidLegends, ModBase)
function VoidLegends.prototype.____constructor(self, ...)
    ModBase.prototype.____constructor(self, ...)
    self.wounds = {}
    self.marks = __TS__New(Map)
    self.ready = 0
    self.spheres = {}
end
function VoidLegends.prototype.IsHidden(self)
    return true
end
function VoidLegends.prototype.IsPurgable(self)
    return false
end
function VoidLegends.prototype.RemoveOnDeath(self)
    return false
end
function VoidLegends.prototype.GetPriority(self)
    return MODIFIER_PRIORITY_SUPER_ULTRA
end
function VoidLegends.prototype.OnCreated(self)
    if IsServer() then
        self:StartIntervalThink(0.03)
    end
end
function VoidLegends.prototype.stats(self)
    return bonusesOf(
        self:GetParent():GetPlayerOwnerID(),
        true,
        now()
    )
end
function VoidLegends.prototype.has(self, id)
    return (self:stats().code[id] or 0) > 0
end
function VoidLegends.prototype.DeclareFunctions(self)
    return {
        MODIFIER_EVENT_ON_ABILITY_START,
        MODIFIER_EVENT_ON_ABILITY_EXECUTED,
        MODIFIER_EVENT_ON_ABILITY_FULLY_CAST,
        MODIFIER_EVENT_ON_HEALTH_GAINED,
        MODIFIER_EVENT_ON_TAKEDAMAGE,
        MODIFIER_EVENT_ON_ATTACK,
        MODIFIER_EVENT_ON_ATTACK_START,
        MODIFIER_EVENT_ON_ATTACK_RECORD,
        MODIFIER_EVENT_ON_ATTACK_RECORD_DESTROY,
        MODIFIER_EVENT_ON_ATTACK_CANCELLED,
        MODIFIER_EVENT_ON_ATTACK_FAIL,
        MODIFIER_EVENT_ON_ATTACK_LANDED,
        MODIFIER_EVENT_ON_DEATH,
        MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL,
        MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL_VALUE,
        MODIFIER_PROPERTY_ATTACK_RANGE_BONUS
    }
end
function VoidLegends.prototype.OnTakeDamage(self, e)
    local h = self:GetParent()
    if not IsServer() or e.unit ~= h or e.damage <= 0 or not live(e.attacker) or not real(e.attacker) or e.attacker:GetTeamNumber() == h:GetTeamNumber() or bit.band(e.damage_flags, DOTA_DAMAGE_FLAG_HPLOSS) ~= 0 or not self:has("void_l_walk") then
        return
    end
    local ____self_wounds_0 = self.wounds
    ____self_wounds_0[#____self_wounds_0 + 1] = {
        at = now(),
        damage = e.damage
    }
end
function VoidLegends.prototype.beginWalk(self, a)
    local cutoff = now() - a:GetSpecialValueFor("backtrack_duration")
    local eligible = 0
    for ____, wound in ipairs(self.wounds) do
        if wound.at >= cutoff then
            eligible = eligible + wound.damage
        end
    end
    self.walk = {
        skill = a,
        hp = self:GetParent():GetHealth(),
        at = now(),
        gain = 0,
        eligible = eligible
    }
end
function VoidLegends.prototype.OnAbilityStart(self, e)
    if not IsServer() or e.unit ~= self:GetParent() or e.ability:GetAbilityName() ~= Q or not self:has("void_l_walk") then
        return
    end
    self:beginWalk(e.ability)
end
function VoidLegends.prototype.OnAbilityExecuted(self, e)
    if not IsServer() or e.unit ~= self:GetParent() or e.ability:GetAbilityName() ~= Q or not self:has("void_l_walk") then
        return
    end
    local w = self.walk
    if w and w.skill == e.ability and now() - w.at < 0.5 and (w.gain > 0 or e.unit:GetHealth() > w.hp) then
        return
    end
    self:beginWalk(e.ability)
end
function VoidLegends.prototype.OnHealthGained(self, e)
    if not IsServer() or not self.walk or e.unit ~= self:GetParent() or e.gain <= 0 or e.inflictor ~= self.walk.skill then
        return
    end
    local ____self_walk_1, ____gain_2 = self.walk, "gain"
    ____self_walk_1[____gain_2] = ____self_walk_1[____gain_2] + e.gain
end
function VoidLegends.prototype.arm(self, a)
    local h = self:GetParent()
    local w = self.walk
    self.walk = nil
    local healed = w and now() - w.at < 1 and math.max(
        0,
        w.gain,
        h:GetHealth() - w.hp
    ) or 0
    local actual = math.min(w and w.eligible or 0, healed)
    local bonus = math.min(
        h:GetMaxHealth() * (self:has("void_p_shatter") and 0.25 or 0.2),
        actual * (self:stats().awake and 1 or 0.75)
    )
    self.charge = {
        skill = a,
        ["end"] = now() + (self:has("void_p_afterimage") and 4 or 3),
        bonus = bonus
    }
    self.wounds = {}
    legendCue(
        h,
        "faceless_void_q",
        h:GetAbsOrigin(),
        0.55
    )
end
function VoidLegends.prototype.OnAbilityFullyCast(self, e)
    if not IsServer() then
        return
    end
    local h = self:GetParent()
    local a = e.ability
    local n = a:GetAbilityName()
    local u = e.unit
    if not live(h) or not real(h) then
        return
    end
    if u ~= h then
        local m = self.marks:get(u)
        if m and not m.spent and now() < m["end"] and enemy(h, u) and not a:IsItem() and not a:IsToggle() and a:GetAbilityType() == ABILITY_TYPE_BASIC then
            m.spent = true
            local ____opt_5 = h:FindAbilityByName(Q)
            if ____opt_5 ~= nil then
                ____opt_5:EndCooldown()
            end
            EmitSoundOn("DOTA_Item.Refresher.Activate", h)
        end
        return
    end
    if n == Q and self:has("void_l_walk") then
        self:arm(a)
    end
    if n == W and self:has("void_l_dilation") then
        local p = h:GetAbsOrigin()
        local dur = (self:stats().awake and 5 or 4) + (self:has("void_p_stagnation") and 0.75 or 0)
        legendCue(h, "faceless_void_w", p, 0.65)
        for ____, target in ipairs(FindUnitsInRadius(
            h:GetTeamNumber(),
            p,
            nil,
            a:GetSpecialValueFor("radius"),
            DOTA_UNIT_TARGET_TEAM_ENEMY,
            DOTA_UNIT_TARGET_HERO,
            DOTA_UNIT_TARGET_FLAG_NONE,
            FIND_ANY_ORDER,
            false
        )) do
            do
                if not real(target) then
                    goto __continue47
                end
                local ____stop_9 = stop
                local ____opt_7 = self.marks:get(target)
                ____stop_9(____opt_7 and ____opt_7.fx)
                self.marks:set(
                    target,
                    {
                        ["end"] = now() + dur,
                        next = now(),
                        spent = false,
                        fx = ring(
                            target:GetAbsOrigin(),
                            75
                        )
                    }
                )
            end
            ::__continue47::
        end
    end
    if n == R and self:has("void_l_chrono") then
        local center = a:GetCursorPosition()
        local ____self_spheres_10 = self.spheres
        ____self_spheres_10[#____self_spheres_10 + 1] = {
            center = center,
            radius = a:GetSpecialValueFor("radius"),
            ["end"] = now() + a:GetSpecialValueFor("duration"),
            skill = a,
            slots = __TS__New(Map),
            hits = __TS__New(Set)
        }
        legendCue(h, "faceless_void_r", center, 0.6)
    end
end
function VoidLegends.prototype.physical(self, u, a, scale, flat)
    if flat == nil then
        flat = 0
    end
    local h = self:GetParent()
    return ApplyDamage({
        attacker = h,
        victim = u,
        ability = a,
        damage_type = DAMAGE_TYPE_PHYSICAL,
        damage = h:GetAverageTrueAttackDamage(u) * scale + flat,
        damage_flags = DOTA_DAMAGE_FLAG_NO_SPELL_AMPLIFICATION
    })
end
function VoidLegends.prototype.OnAttack(self, e)
    if not IsServer() or e.no_attack_cooldown then
        return
    end
    local h = self:GetParent()
    local u = e.attacker
    local m = self.marks:get(u)
    local t = now()
    if not m or m.next > t or m["end"] <= t or not live(h) or not enemy(h, u) or not real(u) or not h:CanEntityBeSeenByMyTeam(u) or distance(
        h:GetAbsOrigin(),
        u:GetAbsOrigin()
    ) > (self:has("void_p_timeguard") and 1000 or 850) then
        return
    end
    local w = h:FindAbilityByName(W)
    if not w then
        return
    end
    m.next = t + 1
    legendCue(
        h,
        "faceless_void_w",
        u:GetAbsOrigin(),
        0.28
    )
    self:physical(
        u,
        w,
        self:has("void_p_timeguard") and 1.15 or 1
    )
end
function VoidLegends.prototype.ordinary(self, e)
    local h = self:GetParent()
    return e.attacker == h and not e.no_attack_cooldown and live(h) and real(h) and enemy(h, e.target) and real(e.target)
end
function VoidLegends.prototype.OnAttackRecord(self, e)
    if not IsServer() or not self:ordinary(e) then
        return
    end
    self.record = {target = e.target, record = e.record}
    if self.swing and self.swing.target == e.target and self.swing.record == nil then
        self.swing.record = e.record
    end
end
function VoidLegends.prototype.OnAttackStart(self, e)
    if not IsServer() or not self:ordinary(e) then
        return
    end
    local h = self:GetParent()
    local u = e.target
    local a = h:FindAbilityByName(E)
    if not a or a:GetLevel() == 0 or h:PassivesDisabled() or h:IsDisarmed() or now() < self.ready or not self:has("void_l_lock") or distance(
        h:GetAbsOrigin(),
        u:GetAbsOrigin()
    ) > h:Script_GetAttackRange() + h:GetHullRadius() + u:GetHullRadius() then
        return
    end
    self.ready = now() + (self:stats().awake and 4 or 5) - (self:has("void_p_fifth") and 0.75 or 0)
    local ____temp_13
    local ____opt_11 = self.record
    if (____opt_11 and ____opt_11.target) == u then
        ____temp_13 = self.record.record
    else
        ____temp_13 = nil
    end
    self.swing = {target = u, record = ____temp_13}
    legendCue(
        h,
        "faceless_void_e",
        u:GetAbsOrigin(),
        0.35
    )
    u:AddNewModifier(
        h,
        a,
        SLOW,
        {duration = self:has("void_p_frozen") and 0.6 or 0.35}
    )
    self:physical(u, a, 0.75)
end
function VoidLegends.prototype.GetModifierOverrideAbilitySpecial(self, e)
    local ____temp_16 = not IsServer() or not self.swing or e.ability_special_value ~= "chance_pct"
    if not ____temp_16 then
        local ____opt_14 = e.ability
        ____temp_16 = (____opt_14 and ____opt_14:GetAbilityName()) ~= E
    end
    if ____temp_16 then
        return 0
    end
    local h = self:GetParent()
    return not h:IsDisarmed() and not h:PassivesDisabled() and h:GetAttackTarget() == self.swing.target and 1 or 0
end
function VoidLegends.prototype.GetModifierOverrideAbilitySpecialValue(self)
    return 100
end
function VoidLegends.prototype.cancel(self, e)
    if not IsServer() or e.attacker ~= self:GetParent() or e.no_attack_cooldown then
        return
    end
    local ____opt_17 = self.record
    if (____opt_17 and ____opt_17.record) == e.record then
        self.record = nil
    end
    if self.swing and (e.record == nil or self.swing.record == nil or self.swing.record == e.record) then
        self.swing = nil
    end
end
function VoidLegends.prototype.OnAttackCancelled(self, e)
    self:cancel(e)
end
function VoidLegends.prototype.OnAttackFail(self, e)
    self:cancel(e)
end
function VoidLegends.prototype.OnAttackRecordDestroy(self, e)
    self:cancel(e)
end
function VoidLegends.prototype.OnAttackLanded(self, e)
    if not IsServer() or not self:ordinary(e) then
        return
    end
    local h = self:GetParent()
    local u = e.target
    local p = h:GetAbsOrigin()
    local q = u:GetAbsOrigin()
    for ____, s in ipairs(self.spheres) do
        do
            if now() >= s["end"] or distance(p, s.center) > s.radius or distance(q, s.center) > s.radius then
                goto __continue75
            end
            local key = (p.x >= s.center.x and 1 or 0) + (p.y >= s.center.y and 2 or 0)
            if s.slots:has(key) then
                goto __continue75
            end
            s.slots:set(
                key,
                {
                    origin = p,
                    tip = p,
                    last = q,
                    target = u,
                    fx = ring(p, 60)
                }
            )
        end
        ::__continue75::
    end
    local charge = self.charge
    if not charge or now() > charge["end"] then
        return
    end
    self.charge = nil
    self:physical(
        u,
        charge.skill,
        self:has("void_p_afterimage") and 0.65 or 0.5,
        charge.bonus
    )
end
function VoidLegends.prototype.GetModifierAttackRangeBonus(self)
    if not IsServer() then
        return 0
    end
    local h = self:GetParent()
    local u = h:GetAttackTarget() or h:GetAggroTarget()
    local range = 0
    for ____, s in ipairs(self.spheres) do
        do
            if now() >= s["end"] or live(u) and distance(
                u:GetAbsOrigin(),
                s.center
            ) > s.radius then
                goto __continue82
            end
            local d = distance(
                h:GetAbsOrigin(),
                s.center
            )
            if d <= s.radius then
                range = math.max(
                    range,
                    d + s.radius - h:GetBaseAttackRange()
                )
            end
        end
        ::__continue82::
    end
    return math.ceil(range)
end
function VoidLegends.prototype.shatter(self, s)
    local h = self:GetParent()
    local dt = now() - s["end"]
    for ____, ____value in __TS__Iterator(s.slots) do
        local copy = ____value[2]
        do
            if dt < 0 then
                if live(copy.target) then
                    copy.last = copy.target:GetAbsOrigin()
                end
                goto __continue87
            end
            if copy.line == nil then
                copy.line = beam(copy.origin, copy.last)
            end
            if dt < 0.55 then
                goto __continue87
            end
            local a = copy.origin
            local b = copy.last
            local k = math.min(1, (dt - 0.55) / 0.22)
            local to = point(a, (b.x - a.x) * k, (b.y - a.y) * k)
            ParticleManager:SetParticleControl(copy.fx, 0, to)
            ParticleManager:SetParticleControl(copy.line, 0, to)
            for ____, u in ipairs(FindUnitsInLine(
                h:GetTeamNumber(),
                copy.tip,
                to,
                nil,
                self:has("void_p_chronokill") and 120 or 90,
                DOTA_UNIT_TARGET_TEAM_ENEMY,
                bit.bor(DOTA_UNIT_TARGET_HERO, DOTA_UNIT_TARGET_BASIC),
                DOTA_UNIT_TARGET_FLAG_MAGIC_IMMUNE_ENEMIES
            )) do
                do
                    local ____temp_21 = not enemy(h, u)
                    if not ____temp_21 then
                        local ____opt_19 = copy.seen
                        ____temp_21 = ____opt_19 and ____opt_19:has(u)
                    end
                    if ____temp_21 then
                        goto __continue92
                    end
                    if not copy.seen then
                        copy.seen = __TS__New(Set)
                    end
                    copy.seen:add(u)
                    local scale = s.hits:has(u) and (self:stats().awake and 0.65 or 0.4) + (self:has("void_p_chronokill") and 0.1 or 0) or 1
                    s.hits:add(u)
                    local dealt = self:physical(u, s.skill, scale)
                    if self:has("void_p_feast") and live(h) and real(u) then
                        h:Heal(dealt * 0.25, s.skill)
                    end
                end
                ::__continue92::
            end
            copy.tip = to
        end
        ::__continue87::
    end
    if dt < 0.77 then
        return true
    end
    self:clearSphere(s)
    return false
end
function VoidLegends.prototype.clearSphere(self, s)
    for ____, ____value in __TS__Iterator(s.slots) do
        local copy = ____value[2]
        stop(copy.fx)
        stop(copy.line)
    end
end
function VoidLegends.prototype.OnIntervalThink(self)
    local t = now()
    while #self.wounds > 0 and self.wounds[1].at < t - 5 do
        table.remove(self.wounds, 1)
    end
    if self.charge and self.charge["end"] < t then
        self.charge = nil
    end
    for ____, ____value in __TS__Iterator(self.marks) do
        local u = ____value[1]
        local m = ____value[2]
        if t >= m["end"] or not live(u) then
            stop(m.fx)
            self.marks:delete(u)
        else
            ParticleManager:SetParticleControl(
                m.fx,
                0,
                u:GetAbsOrigin()
            )
        end
    end
    do
        local i = #self.spheres - 1
        while i >= 0 do
            if not self:shatter(self.spheres[i + 1]) then
                __TS__ArraySplice(self.spheres, i, 1)
            end
            i = i - 1
        end
    end
end
function VoidLegends.prototype.reset(self)
    self.walk = nil
    self.wounds = {}
    self.charge = nil
    self.swing = nil
    self.record = nil
    for ____, ____value in __TS__Iterator(self.marks) do
        local m = ____value[2]
        stop(m.fx)
    end
    self.marks:clear()
    for ____, s in ipairs(self.spheres) do
        self:clearSphere(s)
    end
    self.spheres = {}
end
function VoidLegends.prototype.OnDeath(self, e)
    if IsServer() and e.unit == self:GetParent() then
        self:reset()
    end
end
function VoidLegends.prototype.OnDestroy(self)
    if IsServer() then
        self:reset()
    end
end
____exports.modifier_orb_faceless_void_legend = ____exports.VoidLegends
modifier_orb_faceless_void_legend = registerModifier("modifier_orb_faceless_void_legend", ____exports.VoidLegends)
modifier_orb_faceless_void_future = registerModifier("modifier_orb_faceless_void_future", ____exports.FutureSlow)
return ____exports
