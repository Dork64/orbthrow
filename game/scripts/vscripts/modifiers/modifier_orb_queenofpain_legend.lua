local ____lualib = require("lualib_bundle")
local __TS__Class = ____lualib.__TS__Class
local __TS__ClassExtends = ____lualib.__TS__ClassExtends
local Map = ____lualib.Map
local __TS__New = ____lualib.__TS__New
local __TS__ArrayFind = ____lualib.__TS__ArrayFind
local Set = ____lualib.Set
local __TS__Iterator = ____lualib.__TS__Iterator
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
local Q = "queenofpain_shadow_strike"
local W = "queenofpain_blink"
local E = "queenofpain_scream_of_pain"
local R = "queenofpain_sonic_wave"
local WING = "modifier_orb_queenofpain_wing"
____exports.RazorWing = __TS__Class()
local RazorWing = ____exports.RazorWing
RazorWing.name = "RazorWing"
__TS__ClassExtends(RazorWing, ModBase)
function RazorWing.prototype.____constructor(self, ...)
    ModBase.prototype.____constructor(self, ...)
    self.spent = false
    self.extra = false
end
function RazorWing.prototype.IsHidden(self)
    return false
end
function RazorWing.prototype.IsPurgable(self)
    return true
end
function RazorWing.prototype.GetTexture(self)
    return W
end
function RazorWing.prototype.DeclareFunctions(self)
    return {MODIFIER_PROPERTY_MISS_PERCENTAGE, MODIFIER_EVENT_ON_ATTACK, MODIFIER_EVENT_ON_ATTACK_RECORD}
end
function RazorWing.prototype.OnAttackRecord(self, e)
    if e.attacker == self:GetParent() then
        self.extra = e.no_attack_cooldown
    end
end
function RazorWing.prototype.GetModifierMiss_Percentage(self)
    return (self.extra or self.spent) and 0 or 100
end
function RazorWing.prototype.OnAttack(self, e)
    if not IsServer() or self.spent or e.attacker ~= self:GetParent() or e.no_attack_cooldown then
        return
    end
    self.spent = true
    local h = self:GetCaster()
    if live(h) and enemy(h, e.attacker) then
        EmitSoundOn("DOTA_Item.LinkensSphere.Activate", e.attacker)
        ApplyDamage({
            attacker = h,
            victim = e.attacker,
            ability = self:GetAbility(),
            damage = h:GetAverageTrueAttackDamage(e.attacker),
            damage_type = DAMAGE_TYPE_PHYSICAL
        })
    end
    self:Destroy()
end
____exports.QueenLegends = __TS__Class()
local QueenLegends = ____exports.QueenLegends
QueenLegends.name = "QueenLegends"
__TS__ClassExtends(QueenLegends, ModBase)
function QueenLegends.prototype.____constructor(self, ...)
    ModBase.prototype.____constructor(self, ...)
    self.pending = __TS__New(Map)
    self.threads = __TS__New(Map)
    self.primingUntil = -math.huge
    self.echo = false
    self.reading = false
    self.cuts = __TS__New(Map)
end
function QueenLegends.prototype.IsHidden(self)
    return true
end
function QueenLegends.prototype.IsPurgable(self)
    return false
end
function QueenLegends.prototype.RemoveOnDeath(self)
    return false
end
function QueenLegends.prototype.GetPriority(self)
    return MODIFIER_PRIORITY_SUPER_ULTRA
end
function QueenLegends.prototype.OnCreated(self)
    if IsServer() then
        self:StartIntervalThink(0.03)
    end
end
function QueenLegends.prototype.stats(self)
    return bonusesOf(
        self:GetParent():GetPlayerOwnerID(),
        true,
        now()
    )
end
function QueenLegends.prototype.has(self, id)
    return (self:stats().code[id] or 0) > 0
end
function QueenLegends.prototype.DeclareFunctions(self)
    return {
        MODIFIER_EVENT_ON_ABILITY_START,
        MODIFIER_EVENT_ON_ABILITY_EXECUTED,
        MODIFIER_EVENT_ON_ABILITY_FULLY_CAST,
        MODIFIER_EVENT_ON_TAKEDAMAGE,
        MODIFIER_PROPERTY_TOTAL_CONSTANT_BLOCK,
        MODIFIER_EVENT_ON_ORDER,
        MODIFIER_EVENT_ON_DEATH,
        MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL,
        MODIFIER_PROPERTY_OVERRIDE_ABILITY_SPECIAL_VALUE
    }
end
function QueenLegends.prototype.OnAbilityStart(self, e)
    if not IsServer() or e.unit ~= self:GetParent() then
        return
    end
    local name = e.ability:GetAbilityName()
    if name == W then
        self.blink = e.unit:GetAbsOrigin()
    end
    if name == E and self:has("qop_l_scream") then
        self.primingUntil = now() + 0.1
    end
end
function QueenLegends.prototype.OnAbilityExecuted(self, e)
    if not IsServer() or e.unit ~= self:GetParent() then
        return
    end
    local name = e.ability:GetAbilityName()
    if name == E and self:has("qop_l_scream") then
        self.primingUntil = now() + 0.1
    end
    if name == W and not self.blink then
        self.blink = e.unit:GetAbsOrigin()
    end
end
function QueenLegends.prototype.GetModifierOverrideAbilitySpecial(self, e)
    if not IsServer() or not e.ability or self.reading then
        return 0
    end
    local name = e.ability:GetAbilityName()
    local k = e.ability_special_value
    if name == E and k == "area_of_effect" and (now() <= self.primingUntil or self.echo) then
        return 1
    end
    if name == R and (k == "damage" or k == "knockback_distance" or k == "distance" or k == "starting_aoe" or k == "final_aoe") and self:has("qop_l_wave") then
        return 1
    end
    return 0
end
function QueenLegends.prototype.GetModifierOverrideAbilitySpecialValue(self, e)
    if e.ability_special_value == "area_of_effect" and self.echo then
        return self:value(e.ability, "area_of_effect") + 150
    end
    return e.ability_special_value == "distance" and 0.01 or 0
end
function QueenLegends.prototype.value(self, a, k)
    self.reading = true
    local n = a:GetSpecialValueFor(k)
    self.reading = false
    return n
end
function QueenLegends.prototype.OnAbilityFullyCast(self, e)
    local h = self:GetParent()
    if not IsServer() or e.unit ~= h or not live(h) or not real(h) then
        return
    end
    local a = e.ability
    local n = a:GetAbilityName()
    local p = h:GetAbsOrigin()
    if n == Q and self:has("qop_l_strike") then
        local u = e.target or a:GetCursorTarget()
        if not u and a:GetSpecialValueFor("aoe_radius") > 0 then
            u = __TS__ArrayFind(
                FindUnitsInRadius(
                    h:GetTeamNumber(),
                    a:GetCursorPosition(),
                    nil,
                    a:GetSpecialValueFor("aoe_radius"),
                    2,
                    1,
                    0,
                    1,
                    false
                ),
                function(____, unit) return real(unit) end
            )
        end
        if enemy(h, u) and real(u) then
            self.pending:set(
                u,
                now() + distance(
                    p,
                    u:GetAbsOrigin()
                ) / math.max(
                    1,
                    a:GetSpecialValueFor("projectile_speed")
                ) + 1.5
            )
        end
    end
    if n == W then
        if self.blink and self:has("qop_l_blink") then
            self:slice(a, self.blink, p)
        end
        self.blink = nil
    end
    if n == E and now() <= self.primingUntil then
        self.primingUntil = -math.huge
        if self.breath then
            self:scream()
        end
        local fx = ParticleManager:CreateParticle("particles/ui_mouseactions/range_display.vpcf", PATTACH_ABSORIGIN_FOLLOW, h)
        ParticleManager:SetParticleControl(
            fx,
            1,
            Vector(125, 0, 0)
        )
        self.breath = {
            skill = a,
            ["end"] = now() + 0.45,
            fx = fx,
            amount = 0
        }
        legendCue(h, "queenofpain_e", p, 0.45)
    end
    if n == R and self:has("qop_l_wave") then
        self:closeWave()
        local aim = a:GetCursorPosition()
        local angle = math.atan2(aim.y - p.y, aim.x - p.x)
        self.wave = {
            skill = a,
            pos = p,
            start = now(),
            last = now(),
            riding = true,
            angle = angle,
            budget = ((self:stats().awake and 85 or 55) + (self:has("qop_p_deafen") and 15 or 0)) * math.pi / 180,
            damage = self:value(a, "damage"),
            range = self:value(a, "distance"),
            width = self:value(a, "starting_aoe"),
            endWidth = self:value(a, "final_aoe"),
            hit = __TS__New(Set),
            finish = __TS__New(Map),
            fx = beam(p, p),
            done = false
        }
        legendCue(h, "queenofpain_r", p, 0.95)
    end
end
function QueenLegends.prototype.OnTakeDamage(self, e)
    local ____temp_2 = not IsServer() or e.attacker ~= self:GetParent() or not self.pending:has(e.unit)
    if not ____temp_2 then
        local ____opt_0 = e.inflictor
        ____temp_2 = (____opt_0 and ____opt_0:GetAbilityName()) ~= Q
    end
    if ____temp_2 then
        return
    end
    self.pending:delete(e.unit)
    local ____stop_5 = stop
    local ____opt_3 = self.threads:get(e.unit)
    ____stop_5(____opt_3 and ____opt_3.fx)
    self.threads:set(
        e.unit,
        {
            target = e.unit,
            skill = e.inflictor,
            wait = now() + 0.1
        }
    )
end
function QueenLegends.prototype.stitch(self, t)
    local h = self:GetParent()
    local u = t.target
    local a = t.skill
    local ____live_result_6
    if live(u) then
        ____live_result_6 = u:FindModifierByNameAndCaster("modifier_queenofpain_shadow_strike", h)
    else
        ____live_result_6 = nil
    end
    local debuff = ____live_result_6
    if not debuff then
        return now() < t.wait
    end
    local p = h:GetAbsOrigin()
    local q = u:GetAbsOrigin()
    local d = distance(p, q)
    if t.fx == nil then
        t.fx = beam(p, q)
    end
    ParticleManager:SetParticleControl(
        t.fx,
        0,
        Vector(p.x, p.y, p.z + 85)
    )
    ParticleManager:SetParticleControl(
        t.fx,
        1,
        Vector(q.x, q.y, q.z + 75)
    )
    local near = d <= (self:has("qop_p_sip") and 375 or 300)
    if not near and d <= 800 then
        return true
    end
    local interval = math.max(
        0.1,
        a:GetSpecialValueFor("damage_interval")
    )
    local left = debuff:GetRemainingTime()
    local elapsed = math.max(
        0,
        debuff:GetDuration() - left
    )
    local ticks = math.min(
        near and not self:stats().awake and 2 or 3,
        math.floor((left + elapsed) / interval) - math.floor(elapsed / interval)
    )
    if ticks <= 0 then
        return false
    end
    debuff:SetDuration(
        math.max(0.01, left - interval * ticks),
        true
    )
    legendCue(h, "queenofpain_q", q, 0.55)
    local dealt = 0
    do
        local i = 0
        while i < ticks and live(u) do
            dealt = dealt + ApplyDamage({
                attacker = h,
                victim = u,
                ability = a,
                damage = a:GetSpecialValueFor("duration_damage"),
                damage_type = DAMAGE_TYPE_MAGICAL
            })
            i = i + 1
        end
    end
    if near and live(h) then
        h:Heal(dealt, a)
    end
    if not near and live(h) and self:has("qop_p_sip") then
        h:Heal(dealt * 0.3, a)
    end
    if not near and live(u) and self:has("qop_p_venom") then
        ApplyDamage({
            attacker = h,
            victim = u,
            ability = a,
            damage = math.min(
                120,
                u:GetMaxHealth() * 0.04
            ),
            damage_type = DAMAGE_TYPE_MAGICAL
        })
    end
    return false
end
function QueenLegends.prototype.slice(self, a, p, q)
    local h = self:GetParent()
    local len = distance(p, q)
    if len < 1 then
        return
    end
    local width = self:has("qop_p_rush") and 140 or 105
    legendCue(h, "queenofpain_w", q, 0.5)
    for ____, sign in ipairs({-1, 1}) do
        local dx = sign * width * (p.y - q.y) / len
        local dy = sign * width * (q.x - p.x) / len
        self.cuts:set(
            beam(
                point(p, dx, dy),
                point(q, -dx, -dy)
            ),
            now() + 0.28
        )
    end
    for ____, u in ipairs(FindUnitsInLine(
        h:GetTeamNumber(),
        p,
        q,
        nil,
        width,
        DOTA_UNIT_TARGET_TEAM_ENEMY,
        bit.bor(DOTA_UNIT_TARGET_HERO, DOTA_UNIT_TARGET_BASIC),
        DOTA_UNIT_TARGET_FLAG_NONE
    )) do
        do
            local x = u:GetAbsOrigin()
            local along = ((x.x - p.x) * (q.x - p.x) + (x.y - p.y) * (q.y - p.y)) / len
            if along < 0 or along > len then
                goto __continue71
            end
            ApplyDamage({
                attacker = h,
                victim = u,
                ability = a,
                damage = h:GetAverageTrueAttackDamage(u),
                damage_type = DAMAGE_TYPE_PHYSICAL
            })
            if live(u) and real(u) and distance(q, x) <= (self:stats().awake and 400 or 250) + (self:has("qop_p_rush") and 75 or 0) then
                u:AddNewModifier(
                    h,
                    a,
                    WING,
                    {duration = self:has("qop_p_masquerade") and 1.9 or 1.4}
                )
            end
        end
        ::__continue71::
    end
end
function QueenLegends.prototype.GetModifierTotal_ConstantBlock(self, e)
    local h = self:GetParent()
    local b = self.breath
    if not IsServer() or not b or b.source or now() > b["end"] or e.damage <= 0 or e.inflictor or e.no_attack_cooldown or e.damage_category ~= DOTA_DAMAGE_CATEGORY_ATTACK or bit.band(
        e.damage_flags,
        bit.bor(DOTA_DAMAGE_FLAG_REFLECTION, DOTA_DAMAGE_FLAG_HPLOSS)
    ) ~= 0 or not enemy(h, e.attacker) or not real(e.attacker) then
        return 0
    end
    b.source = e.attacker
    b.amount = math.min(
        e.damage,
        h:GetMaxHealth() * (self:stats().awake and 0.35 or 0.25)
    )
    b["end"] = now()
    return b.amount
end
function QueenLegends.prototype.scream(self)
    local h = self:GetParent()
    local b = self.breath
    self.breath = nil
    stop(b.fx)
    self.echo = not not b.source and self:has("qop_p_echo")
    local radius = b.skill:GetSpecialValueFor("area_of_effect")
    b.skill:OnSpellStart()
    self.echo = false
    if b.source and self:has("qop_p_haste") then
        local w = h:FindAbilityByName(W)
        if w and w:GetCooldownTimeRemaining() > 0 then
            local left = w:GetCooldownTimeRemaining() - 1.5
            w:EndCooldown()
            if left > 0 then
                w:StartCooldown(left)
            end
        end
    end
    if enemy(h, b.source) and distance(
        h:GetAbsOrigin(),
        b.source:GetAbsOrigin()
    ) <= radius then
        ApplyDamage({
            attacker = h,
            victim = b.source,
            ability = b.skill,
            damage = b.amount,
            damage_type = DAMAGE_TYPE_MAGICAL
        })
    end
end
function QueenLegends.prototype.OnOrder(self, e)
    local w = self.wave
    if not IsServer() or not (w and w.riding) or e.unit ~= self:GetParent() then
        return
    end
    if e.order_type == DOTA_UNIT_ORDER_STOP or e.order_type == DOTA_UNIT_ORDER_HOLD_POSITION then
        self:dismount(w)
    end
    if e.order_type == DOTA_UNIT_ORDER_MOVE_TO_POSITION then
        w.aim = e.new_pos
    end
end
function QueenLegends.prototype.dismount(self, w)
    if not w.riding then
        return
    end
    w.riding = false
    local h = self:GetParent()
    if live(h) then
        FindClearSpaceForUnit(
            h,
            h:GetAbsOrigin(),
            true
        )
    end
end
function QueenLegends.prototype.closeWave(self)
    if not self.wave then
        return
    end
    self:dismount(self.wave)
    stop(self.wave.fx)
    self.wave = nil
end
function QueenLegends.prototype.ride(self, w)
    local h = self:GetParent()
    local t = now()
    for ____, ____value in __TS__Iterator(w.finish) do
        local u = ____value[1]
        local ____end = ____value[2]
        do
            if t < ____end then
                goto __continue92
            end
            w.finish:delete(u)
            if enemy(h, u) then
                local scale = self:has("qop_p_encore") and (real(u) and u:GetHealth() < u:GetMaxHealth() / 2 and 0.6 or 0.5) or 0.35
                ApplyDamage({
                    attacker = h,
                    victim = u,
                    ability = w.skill,
                    damage = w.damage * scale,
                    damage_type = DAMAGE_TYPE_PURE
                })
            end
        end
        ::__continue92::
    end
    if w.done then
        if w.finish.size == 0 then
            self:closeWave()
        end
        return
    end
    local dt = math.min(t, w.start + 0.95) - w.last
    if dt <= 0 then
        return
    end
    w.last = t
    if w.riding and (h:IsStunned() or h:IsHexed() or h:IsOutOfGame()) then
        self:dismount(w)
    end
    if w.riding and w.aim then
        local da = math.atan2(w.aim.y - w.pos.y, w.aim.x - w.pos.x) - w.angle
        local turn = math.atan2(
            math.sin(da),
            math.cos(da)
        )
        local limit = math.min(w.budget, dt * 2.7)
        local delta = math.min(
            limit,
            math.max(-limit, turn)
        )
        w.angle = w.angle + delta
        w.budget = w.budget - math.abs(delta)
    end
    local x = math.cos(w.angle)
    local y = math.sin(w.angle)
    local p = w.pos
    w.pos = GetGroundPosition(
        point(p, x * dt * w.range / 0.95, y * dt * w.range / 0.95),
        h
    )
    local width = w.width + (w.endWidth - w.width) * math.min(1, (t - w.start) / 0.95)
    ParticleManager:SetParticleControl(
        w.fx,
        0,
        point(w.pos, -y * width, x * width)
    )
    ParticleManager:SetParticleControl(
        w.fx,
        1,
        point(w.pos, y * width, -x * width)
    )
    if w.riding then
        h:SetAbsOrigin(Vector(w.pos.x, w.pos.y, w.pos.z + 65))
    end
    local units = FindUnitsInRadius(
        h:GetTeamNumber(),
        w.pos,
        nil,
        width + distance(p, w.pos) + 64,
        DOTA_UNIT_TARGET_TEAM_ENEMY,
        bit.bor(DOTA_UNIT_TARGET_HERO, DOTA_UNIT_TARGET_BASIC),
        DOTA_UNIT_TARGET_FLAG_MAGIC_IMMUNE_ENEMIES,
        FIND_ANY_ORDER,
        false
    )
    for ____, u in ipairs(units) do
        do
            if w.hit:has(u) then
                goto __continue102
            end
            local q = u:GetAbsOrigin()
            local side = (q.y - p.y) * x - (q.x - p.x) * y
            local along = (q.x - p.x) * x + (q.y - p.y) * y
            if math.abs(side) > width or along < -32 or along > distance(p, w.pos) + 32 then
                goto __continue102
            end
            w.hit:add(u)
            ApplyDamage({
                attacker = h,
                victim = u,
                ability = w.skill,
                damage = w.damage,
                damage_type = DAMAGE_TYPE_PURE
            })
            if not live(u) then
                goto __continue102
            end
            local center = math.abs(side) <= 95 + (self:has("qop_p_deafen") and 35 or 0)
            local sign = side < 0 and -1 or 1
            local origin = center and point(q, -100 * x, -100 * y) or point(q, sign * y * 100, -sign * x * 100)
            local duration = center and 0.32 or w.skill:GetSpecialValueFor("knockback_duration")
            u:AddNewModifier(
                h,
                w.skill,
                "modifier_knockback",
                {
                    center_x = origin.x,
                    center_y = origin.y,
                    center_z = origin.z,
                    duration = duration,
                    knockback_duration = duration,
                    knockback_distance = center and 300 or w.skill:GetSpecialValueFor("knockback_distance"),
                    knockback_height = 0,
                    should_stun = 0
                }
            )
            if center then
                w.finish:set(u, t + duration)
            end
        end
        ::__continue102::
    end
    if t >= w.start + 0.95 then
        self:dismount(w)
        w.done = true
        ParticleManager:SetParticleControl(w.fx, 0, w.pos)
        ParticleManager:SetParticleControl(w.fx, 1, w.pos)
    end
end
function QueenLegends.prototype.OnIntervalThink(self)
    for ____, ____value in __TS__Iterator(self.pending) do
        local u = ____value[1]
        local ____end = ____value[2]
        if now() > ____end or not live(u) then
            self.pending:delete(u)
        end
    end
    for ____, ____value in __TS__Iterator(self.threads) do
        local u = ____value[1]
        local t = ____value[2]
        if not self:stitch(t) then
            stop(t.fx)
            self.threads:delete(u)
        end
    end
    for ____, ____value in __TS__Iterator(self.cuts) do
        local fx = ____value[1]
        local ____end = ____value[2]
        if now() >= ____end then
            stop(fx)
            self.cuts:delete(fx)
        end
    end
    if self.breath and now() >= self.breath["end"] then
        self:scream()
    end
    if self.wave then
        self:ride(self.wave)
    end
end
function QueenLegends.prototype.reset(self)
    self:closeWave()
    self.primingUntil = -math.huge
    self.blink = nil
    self.pending:clear()
    local ____stop_11 = stop
    local ____opt_9 = self.breath
    ____stop_11(____opt_9 and ____opt_9.fx)
    self.breath = nil
    for ____, ____value in __TS__Iterator(self.threads) do
        local t = ____value[2]
        stop(t.fx)
    end
    self.threads:clear()
    for ____, ____value in __TS__Iterator(self.cuts) do
        local fx = ____value[1]
        stop(fx)
    end
    self.cuts:clear()
end
function QueenLegends.prototype.OnDeath(self, e)
    if IsServer() and e.unit == self:GetParent() then
        self:reset()
    end
end
function QueenLegends.prototype.OnDestroy(self)
    if IsServer() then
        self:reset()
    end
end
____exports.modifier_orb_queenofpain_legend = ____exports.QueenLegends
modifier_orb_queenofpain_legend = registerModifier("modifier_orb_queenofpain_legend", ____exports.QueenLegends)
modifier_orb_queenofpain_wing = registerModifier("modifier_orb_queenofpain_wing", ____exports.RazorWing)
return ____exports
