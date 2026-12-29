local ____lualib = require("lualib_bundle")
local __TS__Class = ____lualib.__TS__Class
local __TS__ClassExtends = ____lualib.__TS__ClassExtends
local Map = ____lualib.Map
local __TS__New = ____lualib.__TS__New
local __TS__ArraySome = ____lualib.__TS__ArraySome
local __TS__ArrayMap = ____lualib.__TS__ArrayMap
local Set = ____lualib.Set
local __TS__Iterator = ____lualib.__TS__Iterator
local __TS__ArrayFilter = ____lualib.__TS__ArrayFilter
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
local Q = "drow_ranger_frost_arrows"
local W = "drow_ranger_wave_of_silence"
local E = "drow_ranger_multishot"
local R = "drow_ranger_marksmanship"
local ice = "drow_l_blizzard"
local shield = "drow_l_tempest"
local fan = "drow_l_volley"
local sight = "drow_l_eagle"
local function turn(v, a)
    return Vector(
        v.x * math.cos(a) - v.y * math.sin(a),
        v.x * math.sin(a) + v.y * math.cos(a),
        0
    )
end
local function dot(a, b)
    return a.x * b.x + a.y * b.y
end
local function ridgePush(p, shot, point, normal, wide)
    local forward = dot(shot, normal)
    if forward <= 0.001 then
        return 190
    end
    local offset = Vector(p.x - point.x, p.y - point.y, 0)
    local travel = -dot(offset, normal) / forward
    if travel <= 190 then
        return 190
    end
    local side = turn(normal, math.pi / 2)
    local start = dot(offset, side)
    local half = wide and 180 or 130
    if math.abs(start) > half or math.abs(start + travel * dot(shot, side)) > half then
        return 190
    end
    return math.min(travel, wide and 430 or 330)
end
local function nearby(h, p, r, creeps)
    if creeps == nil then
        creeps = false
    end
    return FindUnitsInRadius(
        h:GetTeamNumber(),
        p,
        nil,
        r,
        DOTA_UNIT_TARGET_TEAM_ENEMY,
        creeps and DOTA_UNIT_TARGET_HERO + DOTA_UNIT_TARGET_BASIC or DOTA_UNIT_TARGET_HERO,
        DOTA_UNIT_TARGET_FLAG_MAGIC_IMMUNE_ENEMIES,
        FIND_CLOSEST,
        false
    )
end
local FanSlow = __TS__Class()
FanSlow.name = "FanSlow"
__TS__ClassExtends(FanSlow, ModBase)
function FanSlow.prototype.IsDebuff(self)
    return true
end
function FanSlow.prototype.DeclareFunctions(self)
    return {MODIFIER_PROPERTY_MOVESPEED_BONUS_PERCENTAGE}
end
function FanSlow.prototype.GetModifierMoveSpeedBonus_Percentage(self)
    local ____opt_0 = self:GetAbility()
    return ____opt_0 and ____opt_0:GetSpecialValueFor("frost_arrows_movement_speed") or 0
end
____exports.DrowLegends = __TS__Class()
local DrowLegends = ____exports.DrowLegends
DrowLegends.name = "DrowLegends"
__TS__ClassExtends(DrowLegends, ModBase)
function DrowLegends.prototype.____constructor(self, ...)
    ModBase.prototype.____constructor(self, ...)
    self.ready = -100
    self.gustUntil = -100
    self.waves = {}
    self.frost = __TS__New(Map)
end
function DrowLegends.prototype.IsHidden(self)
    return true
end
function DrowLegends.prototype.IsPurgable(self)
    return false
end
function DrowLegends.prototype.RemoveOnDeath(self)
    return false
end
function DrowLegends.prototype.OnCreated(self)
    if IsServer() then
        self:StartIntervalThink(0.03)
    end
end
function DrowLegends.prototype.owned(self, id)
    return (bonusesOf(
        self:GetParent():GetPlayerOwnerID(),
        true,
        now()
    ).code[id] or 0) > 0
end
function DrowLegends.prototype.awake(self)
    return bonusesOf(
        self:GetParent():GetPlayerOwnerID(),
        true,
        now()
    ).awake
end
function DrowLegends.prototype.OnDeath(self, e)
    if IsServer() and e.unit == self:GetParent() then
        self:reset()
    end
end
function DrowLegends.prototype.OnDestroy(self)
    if IsServer() then
        self:reset()
    end
end
function DrowLegends.prototype.DeclareFunctions(self)
    return {
        MODIFIER_EVENT_ON_ABILITY_EXECUTED,
        MODIFIER_EVENT_ON_ATTACK,
        MODIFIER_EVENT_ON_ATTACK_LANDED,
        MODIFIER_EVENT_ON_ATTACK_RECORD_DESTROY,
        MODIFIER_PROPERTY_TOTAL_CONSTANT_BLOCK,
        MODIFIER_EVENT_ON_DEATH,
        MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL,
        MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL_VALUE
    }
end
function DrowLegends.prototype.GetPriority(self)
    return MODIFIER_PRIORITY_SUPER_ULTRA
end
function DrowLegends.prototype.onArc(self, h)
    local a = self.arc
    return not not a and now() < a["until"] and distance(
        h:GetAbsOrigin(),
        a.point
    ) <= (self:owned("drow_p_range") and 76 or 56) and enemy(h, a.target) and self:enabled(h, a.target)
end
function DrowLegends.prototype.GetModifierOverrideAbilitySpecial(self, e)
    if not IsServer() or not e.ability then
        return 0
    end
    local key = e.ability_special_value
    local name = e.ability:GetAbilityName()
    if name == E and (key == "arrow_range_base" or key == "arrow_range_multiplier") and self:owned(fan) then
        return 1
    end
    if name == R and key == "chance" and self.arc and self:GetParent():GetAttackTarget() == self.arc.target and self:onArc(self:GetParent()) then
        return 1
    end
    return 0
end
function DrowLegends.prototype.GetModifierOverrideAbilitySpecialValue(self, e)
    return (e and e.ability_special_value) == "chance" and 100 or ((e and e.ability_special_value) == "arrow_range_base" and 1 or 0)
end
function DrowLegends.prototype.OnAbilityExecuted(self, e)
    if not IsServer() or e.unit ~= self:GetParent() then
        return
    end
    local h = e.unit
    local a = e.ability
    local name = a:GetAbilityName()
    local p = h:GetAbsOrigin()
    local t = now()
    if name == Q then
        self.manual = e.target
        return
    end
    if name ~= W and name ~= E then
        return
    end
    local cursor = a:GetCursorPosition()
    local axis = distance(p, cursor) > 1 and dir(p, cursor) or h:GetForwardVector()
    if name == W then
        self.gustUntil = t + 1.3
        if not self:owned(shield) then
            return
        end
        local window = self:owned("drow_p_gale") and 0.7 or 0.5
        self.guard = {axis = axis, ["until"] = t + window, skill = a}
        legendCue(
            h,
            "drow_ranger_w",
            move(p, axis, 90),
            window
        )
        for ____, u in ipairs(nearby(h, p, 275)) do
            do
                if not enemy(h, u) or dot(
                    axis,
                    dir(
                        p,
                        u:GetAbsOrigin()
                    )
                ) < 0 then
                    goto __continue45
                end
                if u:IsAttacking() then
                    u:Interrupt()
                end
                self:reflect(
                    u,
                    h:GetAverageTrueAttackDamage(u)
                )
                break
            end
            ::__continue45::
        end
    elseif self:owned(fan) then
        local total = math.max(
            2,
            a:GetSpecialValueFor("wave_count")
        )
        local channel = a:GetChannelTime()
        local duration = channel > 0 and channel or a:GetSpecialValueFor("AbilityChannelTime")
        self.cast = {
            axis = axis,
            total = total,
            next = 0,
            at = t + 0.08,
            interval = math.max(0.1, (duration - 0.22) / (total - 1)),
            skill = a
        }
        legendCue(h, "drow_ranger_e", p, duration)
    end
end
function DrowLegends.prototype.reflect(self, u, raw)
    if not self.guard then
        return
    end
    local h = self:GetParent()
    local from = h:GetAbsOrigin()
    local start = now()
    local ____clear_8 = clear
    local ____opt_6 = self.counter
    ____clear_8(____opt_6 and ____opt_6.fx)
    self.counter = {
        target = u,
        start = start,
        from = from,
        at = start + distance(
            from,
            u:GetAbsOrigin()
        ) / 1600,
        skill = self.guard.skill,
        damage = math.min(
            self:awake() and 550 or 400,
            100 + raw
        ) + (self:owned("drow_p_silent") and 50 or 0),
        fx = mark(from, 22)
    }
    self.guard = nil
    h:EmitSound("Hero_DrowRanger.Attack")
end
function DrowLegends.prototype.GetModifierTotal_ConstantBlock(self, e)
    if not IsServer() or not self.guard or now() > self.guard["until"] or e.inflictor or e.damage_category ~= DOTA_DAMAGE_CATEGORY_ATTACK or e.damage <= 0 then
        return 0
    end
    local h = self:GetParent()
    local u = e.attacker
    if not enemy(h, u) or dot(
        self.guard.axis,
        dir(
            h:GetAbsOrigin(),
            u:GetAbsOrigin()
        )
    ) < 0 then
        return 0
    end
    self:reflect(u, e.original_damage or e.damage)
    return e.damage
end
function DrowLegends.prototype.enabled(self, h, u)
    local r = h:FindAbilityByName(R)
    if not r or not r:GetLevel() or h:PassivesDisabled() then
        return false
    end
    local range = r:GetSpecialValueFor("disable_range")
    return distance(
        h:GetAbsOrigin(),
        u:GetAbsOrigin()
    ) > range and not __TS__ArraySome(
        nearby(
            h,
            h:GetAbsOrigin(),
            range
        ),
        function(____, v) return enemy(h, v) end
    )
end
function DrowLegends.prototype.OnAttack(self, e)
    if not IsServer() or e.attacker ~= self:GetParent() or e.no_attack_cooldown then
        return
    end
    local h = e.attacker
    local u = e.target
    local q = h:FindAbilityByName(Q)
    local p = h:GetAbsOrigin()
    local frost = self.manual == u or q and q:GetAutoCastState() and not h:IsSilenced() and q:IsOwnersManaEnough()
    self.manual = nil
    self.moving = nil
    if not enemy(h, u) then
        return
    end
    if q and q:GetLevel() > 0 and frost and self:owned(ice) then
        self.frost:set(e.record, p)
    end
    if not self:owned(sight) or not self:enabled(h, u) then
        return
    end
    local a = self.arc
    local hit = (a and a.target) == u and self:onArc(h)
    if a and now() < a["until"] and not hit then
        return
    end
    if hit then
        local at = now() + h:GetSecondsPerAttack(false)
        self.moving = {target = u, at = at, ["until"] = at + 0.65}
        legendCue(h, "drow_ranger_r", p, 0.4)
        h:EmitSound("Hero_DrowRanger.Marksmanship.Target")
    end
    self:clearArc()
    local side = hit and a and a.side or 1
    local axis = dir(
        p,
        u:GetAbsOrigin()
    )
    do
        local i = 0
        while i < 2 do
            local point = move(
                p,
                turn(axis, side * math.pi / 2),
                120
            )
            if GridNav:IsTraversable(point) and not GridNav:IsBlocked(point) then
                self.arc = {
                    point = point,
                    side = side,
                    target = u,
                    ["until"] = now() + (self:awake() and 2 or 1.5) + (self:owned("drow_p_precise") and 0.3 or 0),
                    fx = __TS__ArrayMap(
                        {-35, 0, 35},
                        function(____, n) return mark(
                            move(point, axis, n),
                            27
                        ) end
                    )
                }
                break
            end
            side = -side
            i = i + 1
        end
    end
end
function DrowLegends.prototype.OnAttackRecordDestroy(self, e)
    if IsServer() and e.attacker == self:GetParent() then
        self.frost:delete(e.record)
    end
end
function DrowLegends.prototype.OnAttackLanded(self, e)
    if not IsServer() or e.attacker ~= self:GetParent() then
        return
    end
    local h = e.attacker
    local u = e.target
    local from = self.frost:get(e.record)
    local q = h:FindAbilityByName(Q)
    if not from or not q or not enemy(h, u) or u:IsDebuffImmune() or not h:IsAlive() then
        return
    end
    self.frost:delete(e.record)
    local p = u:GetAbsOrigin()
    local axis = dir(from, p)
    local r = self.ridge
    if not r and now() >= self.ready then
        local point = move(p, axis, 160)
        self.ready = now() + 6
        self.ridge = {
            point = point,
            axis = axis,
            unit = u,
            ["until"] = now() + 3,
            skill = q,
            marks = __TS__ArrayMap(
                self:owned("drow_p_chill") and ({
                    -140,
                    -70,
                    0,
                    70,
                    140
                }) or ({-90, 0, 90}),
                function(____, n) return mark(
                    move(
                        point,
                        turn(axis, math.pi / 2),
                        n
                    ),
                    42
                ) end
            )
        }
        self.ridge.cue = legendCue(h, "drow_ranger_q", point, 3)
        h:EmitSound("Hero_DrowRanger.FrostArrows")
    elseif r and r.unit == u and not r.attempt and now() < r["until"] then
        r.attempt = now() + 0.3
        local center = move(p, axis, -100)
        u:AddNewModifier(
            h,
            q,
            "modifier_knockback",
            {
                center_x = center.x,
                center_y = center.y,
                center_z = center.z,
                knockback_distance = ridgePush(
                    p,
                    axis,
                    r.point,
                    r.axis,
                    self:owned("drow_p_chill")
                ),
                knockback_height = 0,
                duration = 0.22,
                knockback_duration = 0.22,
                should_stun = 0
            }
        )
    end
end
function DrowLegends.prototype.volley(self, h, t)
    local c = self.cast
    if not c or c.next == 0 and t < c.at then
        return
    end
    local active = h:HasModifier("modifier_drow_ranger_multishot")
    if not active and (not h:IsChanneling() or h:GetCurrentActiveAbility() ~= c.skill) then
        self.cast = nil
        return
    end
    if t < c.at then
        return
    end
    if c.next == 0 and active then
        local ____this_16
        ____this_16 = h
        local ____opt_15 = ____this_16.FindModifierByName
        local ____opt_13 = ____opt_15 and ____opt_15(____this_16, "modifier_drow_ranger_multishot")
        local remaining = ____opt_13 and ____opt_13:GetRemainingTime()
        if remaining ~= nil and remaining > 0 then
            c.at = t
            c.interval = math.max(0.03, (remaining - 0.09) / (c.total - 1))
        end
    end
    local skill = c.skill
    local origin = h:GetAbsOrigin()
    local last = c.next == c.total - 1
    local angle = skill:GetSpecialValueFor("arrow_angle") * math.pi / 180 * (1 - 0.64 * c.next / (c.total - 1))
    local count = math.max(
        3,
        skill:GetSpecialValueFor("arrow_count_per_wave")
    )
    local arrows = {}
    do
        local i = 0
        while i < count do
            arrows[#arrows + 1] = mark(origin, 17)
            i = i + 1
        end
    end
    local ____self_waves_17 = self.waves
    ____self_waves_17[#____self_waves_17 + 1] = {
        origin = origin,
        axis = c.axis,
        last = last,
        count = count,
        angle = angle,
        skill = skill,
        arrows = arrows,
        start = t,
        hits = __TS__New(Set),
        heroArrows = last and __TS__New(Map) or nil,
        range = skill:GetLevelSpecialValueNoOverride(
            "arrow_range_base",
            skill:GetLevel() - 1
        ) + h:Script_GetAttackRange() * skill:GetLevelSpecialValueNoOverride(
            "arrow_range_multiplier",
            skill:GetLevel() - 1
        ),
        speed = skill:GetSpecialValueFor("arrow_speed") + (last and self:owned("drow_p_hunter") and 150 or 0),
        width = skill:GetSpecialValueFor("arrow_width") + (last and self:owned("drow_p_hunt") and 10 or 0),
        damage = h:GetAverageTrueAttackDamage(h) * skill:GetSpecialValueFor("arrow_damage_pct") / 100
    }
    h:EmitSound("Hero_DrowRanger.Attack")
    c.next = c.next + 1
    c.at = c.at + c.interval
    if last then
        self.cast = nil
    end
end
function DrowLegends.prototype.fly(self, h, w, t)
    local length = math.min(w.range, (t - w.start) * w.speed)
    local center = move(w.origin, w.axis, length)
    local units = nearby(h, center, w.width + length * w.angle / 2 + 40, true)
    local damage = __TS__New(Map)
    do
        local i = 0
        while i < w.count do
            local central = w.last and i < 3
            local angle = not w.last and w.angle * (i / (w.count - 1) - 0.5) or (central and (i - 1) * 0.024 or (i % 2 == 0 and 1 or -1) * w.angle / 2)
            local point = move(
                w.origin,
                turn(w.axis, angle),
                length
            )
            ParticleManager:SetParticleControl(w.arrows[i + 1], 0, point)
            for ____, u in ipairs(units) do
                do
                    if distance(
                        point,
                        u:GetAbsOrigin()
                    ) > w.width then
                        goto __continue86
                    end
                    local amount = not w.last and 1 or (central and 1 or 0.5)
                    if w.heroArrows and u:IsRealHero() then
                        local seen = w.heroArrows:get(u)
                        if not seen then
                            seen = __TS__New(Set)
                            w.heroArrows:set(u, seen)
                        end
                        if seen:has(i) then
                            goto __continue86
                        end
                        seen:add(i)
                        damage:set(
                            u,
                            (damage:get(u) or 0) + amount
                        )
                    elseif not w.hits:has(u) then
                        damage:set(
                            u,
                            math.max(
                                damage:get(u) or 0,
                                amount
                            )
                        )
                    end
                end
                ::__continue86::
            end
            i = i + 1
        end
    end
    for ____, ____value in __TS__Iterator(damage) do
        local u = ____value[1]
        local mult = ____value[2]
        if not w.hits:has(u) then
            w.hits:add(u)
            local q = h:FindAbilityByName(Q)
            if q and q:GetLevel() > 0 and not u:IsDebuffImmune() then
                u:AddNewModifier(
                    h,
                    q,
                    "modifier_orb_drow_fan_slow",
                    {duration = q:GetSpecialValueFor("AbilityDuration") * (1 - u:GetStatusResistance())}
                )
            end
        end
        ApplyDamage({
            attacker = h,
            victim = u,
            ability = w.skill,
            damage_type = DAMAGE_TYPE_PHYSICAL,
            damage = w.damage * mult * (w.last and self:awake() and 1.25 or 1)
        })
    end
    if length < w.range then
        return true
    end
    for ____, id in ipairs(w.arrows) do
        clear(id)
    end
    return false
end
function DrowLegends.prototype.checkRidge(self, h, t)
    local r = self.ridge
    if not r then
        return
    end
    local u = r.unit
    if t >= r["until"] or not enemy(h, u) then
        self:clearRidge()
        return
    end
    if u:IsDebuffImmune() or t > (r.attempt or -1) and t > self.gustUntil and not u:HasModifier("modifier_drow_ranger_wave_of_silence_knockback") then
        return
    end
    local p = u:GetAbsOrigin()
    local delta = Vector(p.x - r.point.x, p.y - r.point.y, 0)
    local wide = self:owned("drow_p_chill")
    if math.abs(dot(delta, r.axis)) > (wide and 55 or 40) or math.abs(dot(
        delta,
        turn(r.axis, math.pi / 2)
    )) > (wide and 180 or 130) then
        return
    end
    self:clearRidge()
    local stun = self:owned("drow_p_grip") and 1.15 or 0.8
    u:AddNewModifier(
        h,
        r.skill,
        "modifier_stunned",
        {duration = stun * (1 - u:GetStatusResistance())}
    )
    u:EmitSound("Hero_Crystal.CrystalNova")
    ApplyDamage({
        attacker = h,
        victim = u,
        ability = r.skill,
        damage_type = DAMAGE_TYPE_MAGICAL,
        damage = self:awake() and 360 or 240
    })
end
function DrowLegends.prototype.OnIntervalThink(self)
    local h = self:GetParent()
    local t = now()
    if not h:IsAlive() then
        return
    end
    self:checkRidge(h, t)
    self:volley(h, t)
    if #self.waves > 0 then
        self.waves = __TS__ArrayFilter(
            self.waves,
            function(____, w) return self:fly(h, w, t) end
        )
    end
    local c = self.counter
    if c then
        if not enemy(h, c.target) or t >= c.at then
            self.counter = nil
            clear(c.fx)
            if enemy(h, c.target) then
                ApplyDamage({
                    attacker = h,
                    victim = c.target,
                    ability = c.skill,
                    damage_type = DAMAGE_TYPE_PHYSICAL,
                    damage = c.damage
                })
            end
        else
            local ____end = c.target:GetAbsOrigin()
            ParticleManager:SetParticleControl(
                c.fx,
                0,
                move(
                    c.from,
                    dir(c.from, ____end),
                    distance(c.from, ____end) * (t - c.start) / (c.at - c.start)
                )
            )
        end
    end
    if self.arc and (t >= self.arc["until"] or not enemy(h, self.arc.target)) then
        self:clearArc()
    end
    local m = self.moving
    if not m then
        return
    end
    local u = m.target
    if t >= m["until"] or not enemy(h, u) then
        self.moving = nil
        return
    end
    if t < m.at or not h:IsMoving() or not h:AttackReady() or h:IsStunned() or h:IsDisarmed() or h:IsChanneling() or h:IsHexed() or not h:CanEntityBeSeenByMyTeam(u) or u:IsAttackImmune() or not self:enabled(h, u) or distance(
        h:GetAbsOrigin(),
        u:GetAbsOrigin()
    ) > h:Script_GetAttackRange() then
        return
    end
    self.moving = nil
    h:PerformAttack(
        u,
        true,
        true,
        false,
        false,
        true,
        false,
        false
    )
end
function DrowLegends.prototype.clearRidge(self)
    local ____opt_20 = self.ridge
    local ____opt_18 = ____opt_20 and ____opt_20.cue
    if ____opt_18 ~= nil then
        ____opt_18:remove()
    end
    if self.ridge then
        for ____, id in ipairs(self.ridge.marks) do
            clear(id)
        end
    end
    self.ridge = nil
end
function DrowLegends.prototype.clearArc(self)
    if self.arc then
        for ____, id in ipairs(self.arc.fx) do
            clear(id)
        end
    end
    self.arc = nil
end
function DrowLegends.prototype.reset(self)
    self:clearRidge()
    self:clearArc()
    self.frost:clear()
    self.manual = nil
    for ____, w in ipairs(self.waves) do
        for ____, id in ipairs(w.arrows) do
            clear(id)
        end
    end
    local ____clear_24 = clear
    local ____opt_22 = self.counter
    ____clear_24(____opt_22 and ____opt_22.fx)
    self.waves = {}
    self.cast = nil
    self.counter = nil
    self.guard = nil
    self.moving = nil
end
____exports.modifier_orb_drow_ranger_legend = ____exports.DrowLegends
modifier_orb_drow_ranger_legend = registerModifier("modifier_orb_drow_ranger_legend", ____exports.DrowLegends)
modifier_orb_drow_fan_slow = registerModifier("modifier_orb_drow_fan_slow", FanSlow)
return ____exports
