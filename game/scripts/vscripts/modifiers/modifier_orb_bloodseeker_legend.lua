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
local ____mapinfo = require("core.mapinfo")
local MAP = ____mapinfo.MAP
local Q = "bloodseeker_bloodrage"
local W = "bloodseeker_blood_bath"
local E = "bloodseeker_thirst"
local R = "bloodseeker_rupture"
local function now()
    return GameRules:GetGameTime()
end
local ring = "particles/ui_mouseactions/range_display.vpcf"
local flame = "particles/units/heroes/hero_bloodseeker/bloodseeker_bloodritual_candle_flame_medium.vpcf"
local function dist(a, b)
    return math.sqrt((a.x - b.x) ^ 2 + (a.y - b.y) ^ 2)
end
local function alive(u)
    return not not u and IsValidEntity(u) and u:IsAlive()
end
local function real(h, u)
    return alive(u) and u:IsRealHero() and not u:IsIllusion() and u:GetTeamNumber() ~= h:GetTeamNumber()
end
local function mark(path, p, size)
    if size == nil then
        size = 0
    end
    local fx = ParticleManager:CreateParticle(path, PATTACH_WORLDORIGIN, nil)
    ParticleManager:SetParticleControl(fx, 0, p)
    if size > 0 then
        ParticleManager:SetParticleControl(
            fx,
            1,
            Vector(size, size, size)
        )
    end
    return fx
end
local function clear(fx)
    ParticleManager:DestroyParticle(fx, true)
    ParticleManager:ReleaseParticleIndex(fx)
end
local function shove(h, u, p, length, time, height)
    local o = u:GetAbsOrigin()
    local d = dist(o, p)
    if d < 1 or length < 1 or u:IsCurrentlyHorizontalMotionControlled() then
        return 0
    end
    local m = u:AddNewModifier(h, nil, "modifier_knockback", {
        center_x = o.x + (o.x - p.x) * 50 / d,
        center_y = o.y + (o.y - p.y) * 50 / d,
        center_z = o.z,
        duration = time,
        knockback_duration = time,
        knockback_distance = length,
        knockback_height = height,
        should_stun = 0
    })
    return m ~= nil and length or 0
end
____exports.BloodseekerLegends = __TS__Class()
local BloodseekerLegends = ____exports.BloodseekerLegends
BloodseekerLegends.name = "BloodseekerLegends"
__TS__ClassExtends(BloodseekerLegends, ModBase)
function BloodseekerLegends.prototype.____constructor(self, ...)
    ModBase.prototype.____constructor(self, ...)
    self.ready = 0
    self.rites = {}
    self.pulse = 0
    self.armed = false
    self.wounds = __TS__New(Map)
    self.clots = {}
    self.harvest = 0
end
function BloodseekerLegends.prototype.IsHidden(self)
    return true
end
function BloodseekerLegends.prototype.IsPurgable(self)
    return false
end
function BloodseekerLegends.prototype.RemoveOnDeath(self)
    return false
end
function BloodseekerLegends.prototype.OnCreated(self)
    if IsServer() then
        self:StartIntervalThink(0.03)
    end
end
function BloodseekerLegends.prototype.bonuses(self)
    return bonusesOf(
        self:GetParent():GetPlayerOwnerID(),
        true,
        now()
    )
end
function BloodseekerLegends.prototype.owns(self, id)
    return (self:bonuses().code[id] or 0) > 0
end
function BloodseekerLegends.prototype.purple(self, id)
    local ____opt_0 = self:bonuses().code
    return (____opt_0 and ____opt_0[id] or 0) > 0
end
function BloodseekerLegends.prototype.beat(self, u)
    return u:GetHealthPercent() < (self:purple("bs_p_scent") and 60 or 50) and 1.8 or 3
end
function BloodseekerLegends.prototype.DeclareFunctions(self)
    return {
        MODIFIER_PROPERTY_TOTAL_CONSTANT_BLOCK,
        MODIFIER_PROPERTY_MIN_HEALTH,
        MODIFIER_PROPERTY_DISABLE_HEALING,
        MODIFIER_EVENT_ON_TAKEDAMAGE,
        MODIFIER_EVENT_ON_ORDER,
        MODIFIER_EVENT_ON_ABILITY_FULLY_CAST,
        MODIFIER_EVENT_ON_DEATH
    }
end
function BloodseekerLegends.prototype.GetMinHealth(self)
    return self.heart and 1 or 0
end
function BloodseekerLegends.prototype.GetDisableHealing(self)
    return self.heart and 1 or 0
end
function BloodseekerLegends.prototype.GetModifierTotal_ConstantBlock(self, e)
    if not IsServer() or self.heart or now() < self.ready or e.report_max then
        return 0
    end
    local h = self:GetParent()
    if e.damage < h:GetHealth() or not alive(h) or not e.attacker or e.attacker:GetTeamNumber() == h:GetTeamNumber() or bit.band(e.damage_flags, DOTA_DAMAGE_FLAG_NON_LETHAL) ~= 0 or not h:FindModifierByNameAndCaster("modifier_bloodseeker_bloodrage", h) or not self:owns("bs_l_rage") then
        return 0
    end
    self.ready = now() + (self:bonuses().awake and 45 or 60)
    local fx = ParticleManager:CreateParticle("particles/units/heroes/hero_bloodseeker/bloodseeker_bloodrage_overhead.vpcf", PATTACH_OVERHEAD_FOLLOW, h)
    self.heart = {
        ["until"] = now() + (self:purple("bs_p_frenzy") and 2.4 or 2),
        killer = e.attacker,
        skill = e.inflictor,
        hits = 0,
        fx = fx
    }
    legendCue(
        h,
        "bloodseeker_q",
        h:GetAbsOrigin(),
        1
    )
    return e.damage - h:GetHealth() + 1
end
function BloodseekerLegends.prototype.endHeart(self)
    local s = self.heart
    if s then
        clear(s.fx)
        self.heart = nil
    end
end
function BloodseekerLegends.prototype.damage(self, u, n, skill)
    if alive(u) then
        ApplyDamage({
            attacker = self:GetParent(),
            victim = u,
            damage = n,
            damage_type = DAMAGE_TYPE_MAGICAL,
            ability = skill
        })
    end
end
function BloodseekerLegends.prototype.strike(self, u)
    local h = self:GetParent()
    local s = self.heart
    local t = now()
    if s and t < s["until"] then
        legendCue(
            h,
            "bloodseeker_q",
            h:GetAbsOrigin(),
            0.55
        )
        local ____s_2, ____hits_3 = s, "hits"
        local ____s_hits_4 = ____s_2[____hits_3] + 1
        ____s_2[____hits_3] = ____s_hits_4
        if ____s_hits_4 == 2 then
            self:endHeart()
            h:Heal(
                h:GetMaxHealth() * (self:purple("bs_p_redrhythm") and 0.27 or 0.2),
                h:FindAbilityByName(Q)
            )
            self:damage(
                u,
                180,
                h:FindAbilityByName(Q)
            )
        end
    end
    local w = self.wounds:get(u)
    if w and t >= self.harvest and t - w.still >= (self:purple("bs_p_hemorrhage") and 0.4 or 0.6) and dist(
        w.p,
        u:GetAbsOrigin()
    ) < 3 and self:ruptured(u) then
        self.harvest = t + 1
        w.damage = 0
        local n = self:bonuses().awake and 200 or 140
        legendCue(
            h,
            "bloodseeker_r",
            u:GetAbsOrigin(),
            0.5
        )
        local beam = mark(
            "particles/items_fx/dagon.vpcf",
            u:GetAbsOrigin()
        )
        ParticleManager:SetParticleControlEnt(
            beam,
            0,
            u,
            PATTACH_POINT_FOLLOW,
            "attach_hitloc",
            u:GetAbsOrigin(),
            true
        )
        ParticleManager:SetParticleControlEnt(
            beam,
            1,
            h,
            PATTACH_POINT_FOLLOW,
            "attach_hitloc",
            h:GetAbsOrigin(),
            true
        )
        ParticleManager:SetParticleControl(
            beam,
            2,
            Vector(150, 0, 0)
        )
        ParticleManager:ReleaseParticleIndex(beam)
        h:Heal(n, w.skill)
        self:damage(u, n)
    end
end
function BloodseekerLegends.prototype.OnTakeDamage(self, e)
    local h = self:GetParent()
    local u = e.unit
    if not IsServer() or e.attacker ~= h or e.damage <= 0 or not alive(h) or not u:IsRealHero() or u:IsIllusion() or u:GetTeamNumber() == h:GetTeamNumber() then
        return
    end
    if e.damage_category == DOTA_DAMAGE_CATEGORY_ATTACK and not e.inflictor and not e.no_attack_cooldown then
        self:strike(u)
    end
    local w = self.wounds:get(u)
    if not w or e.inflictor ~= w.skill or now() <= w.since or not self:ruptured(u) then
        return
    end
    local p = u:GetAbsOrigin()
    local d = dist(w.last, p)
    w.last = p
    if d > 0 and d <= 600 then
        w.damage = w.damage + e.damage
    end
    if d > 600 then
        w.damage = 0
    end
end
function BloodseekerLegends.prototype.OnAbilityFullyCast(self, e)
    local h = self:GetParent()
    if not IsServer() or e.unit ~= h or not e.ability then
        return
    end
    local a = e.ability
    local name = a:GetAbilityName()
    local t = now()
    if name == R and self:owns("bs_l_rupture") then
        local u = e.target or a:GetCursorTarget()
        if real(h, u) then
            local p = u:GetAbsOrigin()
            self.wounds:set(u, {
                p = p,
                last = p,
                still = t,
                since = t,
                damage = 0,
                skill = a
            })
        end
    end
    if name ~= W then
        return
    end
    local jaws = self:owns("bs_l_rite")
    local gather = self:owns("bs_m_gather")
    if not jaws and not gather then
        return
    end
    local center = a:GetCursorPosition()
    local p = h:GetAbsOrigin()
    local d = dist(center, p)
    local facing = d < 1 and h:GetForwardVector() or Vector((p.x - center.x) / d, (p.y - center.y) / d, 0)
    local radius = a:GetSpecialValueFor("radius")
    local ____end = t + a:GetSpecialValueFor("delay")
    local r = {
        center = center,
        facing = facing,
        radius = radius,
        ["end"] = ____end,
        gather = gather and t + 0.5 or nil,
        jaws = jaws,
        skill = a,
        teeth = {},
        hit = __TS__New(Set),
        pulled = __TS__New(Map),
        previous = radius
    }
    local ____self_rites_5 = self.rites
    ____self_rites_5[#____self_rites_5 + 1] = r
    if not jaws then
        return
    end
    legendCue(h, "bloodseeker_w", center, ____end - t)
    do
        local i = 0
        while i <= 16 do
            local angle = math.pi * (0.25 + 1.5 * i / 16)
            local c = math.cos(angle)
            local s = math.sin(angle)
            local x = facing.x * c - facing.y * s
            local y = facing.x * s + facing.y * c
            local point = Vector(center.x + x * radius, center.y + y * radius, center.z)
            local ____r_teeth_6 = r.teeth
            ____r_teeth_6[#____r_teeth_6 + 1] = {
                x = x,
                y = y,
                fx = (i == 0 or i == 16) and mark(ring, point, 42) or mark(flame, point)
            }
            i = i + 1
        end
    end
end
function BloodseekerLegends.prototype.rite(self, r, t)
    local h = self:GetParent()
    local p = r.center
    local left = r["end"] - t
    local gather = r.gather ~= nil and t >= r.gather
    if not gather and (not r.jaws or left > 1) then
        return
    end
    local radius = r.radius * math.max(
        0,
        math.min(1, left)
    )
    if gather then
        r.gather = nil
        ParticleManager:ReleaseParticleIndex(mark("particles/units/heroes/hero_dark_seer/dark_seer_vacuum.vpcf", p, r.radius))
        EmitSoundOnLocationWithCaster(p, "Hero_Dark_Seer.Vacuum", h)
    end
    if r.jaws and left <= 1 then
        if r.previous == r.radius then
            EmitSoundOnLocationWithCaster(p, "Hero_Bloodseeker.BloodRite", h)
        end
        for ____, tooth in ipairs(r.teeth) do
            ParticleManager:SetParticleControl(
                tooth.fx,
                0,
                Vector(p.x + radius * tooth.x, p.y + radius * tooth.y, p.z)
            )
        end
    end
    for ____, u in ipairs(FindUnitsInRadius(
        h:GetTeamNumber(),
        p,
        nil,
        r.radius,
        DOTA_UNIT_TARGET_TEAM_ENEMY,
        DOTA_UNIT_TARGET_HERO + DOTA_UNIT_TARGET_BASIC,
        DOTA_UNIT_TARGET_FLAG_NONE,
        FIND_ANY_ORDER,
        false
    )) do
        do
            local o = u:GetAbsOrigin()
            local d = dist(p, o)
            if gather then
                r.pulled:set(
                    u,
                    shove(
                        h,
                        u,
                        p,
                        math.min(300, d - 50),
                        0.3,
                        20
                    )
                )
            end
            if not r.jaws or left > 1 or r.hit:has(u) or d < radius - 24 or d > r.previous + 24 or (o.x - p.x) * r.facing.x + (o.y - p.y) * r.facing.y >= d * 0.70710678 then
                goto __continue55
            end
            r.hit:add(u)
            shove(
                h,
                u,
                p,
                math.min(
                    self:purple("bs_p_curse") and 280 or 220,
                    300 - (r.pulled:get(u) or 0),
                    d - 25
                ),
                0.22,
                15
            )
            local damage = (self:bonuses().awake and 120 or 0) + (self:purple("bs_p_sacrifice") and 60 or 0)
            if damage > 0 then
                self:damage(u, damage, r.skill)
            end
        end
        ::__continue55::
    end
    r.previous = radius
end
function BloodseekerLegends.prototype.canHunt(self, u)
    local h = self:GetParent()
    if not real(h, u) or not alive(h) or h:PassivesDisabled() or u:IsInvulnerable() or u:IsOutOfGame() or u:IsAttackImmune() or not h:CanEntityBeSeenByMyTeam(u) or u:GetHealthPercent() >= 100 then
        return false
    end
    local d = dist(
        h:GetAbsOrigin(),
        u:GetAbsOrigin()
    )
    return d >= 300 and d <= (self:bonuses().awake and 900 or 750)
end
function BloodseekerLegends.prototype.cancelWarning(self)
    if self.warning ~= nil then
        clear(self.warning)
    end
    self.warning = nil
    self.armed = false
end
function BloodseekerLegends.prototype.OnOrder(self, e)
    local h = self:GetParent()
    if not IsServer() or e.unit ~= h or self.leap or not self:owns("bs_l_thirst") then
        return
    end
    local u = e.target
    local ____temp_9 = e.order_type ~= DOTA_UNIT_ORDER_ATTACK_TARGET or not self:canHunt(u)
    if not ____temp_9 then
        local ____opt_7 = h:FindAbilityByName(E)
        ____temp_9 = (____opt_7 and ____opt_7:GetLevel() or 0) < 1
    end
    if ____temp_9 then
        self.prey = nil
        self:cancelWarning()
        return
    end
    local t = now()
    if self.prey ~= u then
        self:cancelWarning()
        self.prey = u
        if self.lastPulse == nil then
            self.lastPulse = t
        end
        self.pulse = self.lastPulse + self:beat(u)
        if t > self.pulse then
            self.lastPulse = t
            self.pulse = t + self:beat(u)
        end
    elseif t >= self.pulse - 0.35 and t <= self.pulse and not h:IsRooted() then
        self.armed = true
    end
end
function BloodseekerLegends.prototype.hunt(self, t)
    local h = self:GetParent()
    local l = self.leap
    if l then
        if t < l["end"] then
            return
        end
        self.leap = nil
        local u = l.target
        if real(h, u) and not u:IsAttackImmune() and not u:IsInvulnerable() and not u:IsOutOfGame() and h:CanEntityBeSeenByMyTeam(u) and not h:IsStunned() and not h:IsDisarmed() and not h:IsHexed() and dist(
            u:GetAbsOrigin(),
            l.point
        ) <= (self:purple("bs_p_hamstring") and 190 or 140) and dist(
            h:GetAbsOrigin(),
            l.point
        ) <= 140 then
            h:PerformAttack(
                u,
                false,
                true,
                true,
                false,
                false,
                false,
                false
            )
        end
        return
    end
    local u = self.prey
    if not u then
        return
    end
    if not self:canHunt(u) then
        self.prey = nil
        self:cancelWarning()
        return
    end
    self.pulse = (self.lastPulse or t) + self:beat(u)
    if t < self.pulse - 0.35 then
        self:cancelWarning()
        return
    end
    if self.warning == nil then
        self.warning = ParticleManager:CreateParticle("particles/units/heroes/hero_bloodseeker/bloodseeker_thirst_owner.vpcf", PATTACH_ABSORIGIN_FOLLOW, h)
        local owner = h:GetPlayerOwner()
        if owner ~= nil then
            EmitSoundOnClient("Hero_Bloodseeker.Thirst", owner)
        end
        local player = u:GetPlayerOwner()
        if player ~= nil then
            EmitSoundOnClient("Hero_Bloodseeker.Thirst", player)
        end
    end
    if t < self.pulse then
        return
    end
    local jump = self.armed
    self:cancelWarning()
    self.lastPulse = t
    self.pulse = t + self:beat(u)
    if not jump or h:IsRooted() or h:IsStunned() or h:IsHexed() or h:IsDisarmed() or h:IsCommandRestricted() or h:IsChanneling() then
        return
    end
    local point = u:GetAbsOrigin()
    if math.abs(point.x) > MAP.bounds - 32 or math.abs(point.y) > MAP.bounds - 32 or not GridNav:IsTraversable(point) or GridNav:IsBlocked(point) then
        return
    end
    if shove(
        h,
        h,
        point,
        dist(
            h:GetAbsOrigin(),
            point
        ),
        0.3,
        90
    ) > 0 then
        self.leap = {point = point, target = u, ["end"] = t + 0.3}
        legendCue(h, "bloodseeker_e", point, 0.4)
    end
end
function BloodseekerLegends.prototype.ruptured(self, u)
    return alive(u) and not not u:FindModifierByNameAndCaster(
        "modifier_bloodseeker_rupture",
        self:GetParent()
    )
end
function BloodseekerLegends.prototype.transfusion(self, t)
    local h = self:GetParent()
    for ____, ____value in __TS__Iterator(self.wounds) do
        local u = ____value[1]
        local w = ____value[2]
        do
            if not self:ruptured(u) then
                if t - w.since > 0.15 then
                    self.wounds:delete(u)
                end
                goto __continue87
            end
            local p = u:GetAbsOrigin()
            local d = dist(p, w.p)
            if d > 600 then
                w.damage = 0
                w.last = p
            end
            if d >= 3 then
                w.still = t
                w.p = p
            end
            if t - w.still >= 0.6 then
                w.damage = 0
            end
            if w.damage <= 0 or t < self.harvest or t - w.still > 0.15 then
                goto __continue87
            end
            self.harvest = t + 1
            local ____self_clots_10 = self.clots
            ____self_clots_10[#____self_clots_10 + 1] = {
                p = p,
                fx = mark(flame, p),
                victim = u,
                amount = w.damage * (self:bonuses().awake and 0.75 or 0.5),
                start = t,
                last = t + (self:purple("bs_p_trophy") and 0.25 or 0.5),
                left = false
            }
            w.damage = 0
            legendCue(h, "bloodseeker_r", p, 0.5)
        end
        ::__continue87::
    end
    local dest = h:GetAbsOrigin()
    do
        local i = #self.clots - 1
        while i >= 0 do
            local c = self.clots[i + 1]
            local u = c.victim
            local d = dist(c.p, dest)
            local gap = alive(u) and dist(
                c.p,
                u:GetAbsOrigin()
            ) or 9999
            if gap > 90 then
                c.left = true
            end
            local trampled = c.left and gap <= 75
            local step = math.max(0, t - c.last) * 520
            if trampled or t - c.start >= 5 or t >= c.last and d <= step + 60 then
                if not trampled and t - c.start < 5 then
                    h:Heal(
                        c.amount,
                        h:FindAbilityByName(R)
                    )
                end
                clear(c.fx)
                __TS__ArraySplice(self.clots, i, 1)
            elseif step > 0 then
                c.last = t
                c.p = GetGroundPosition(
                    Vector(c.p.x + (dest.x - c.p.x) * step / d, c.p.y + (dest.y - c.p.y) * step / d, c.p.z),
                    h
                )
                ParticleManager:SetParticleControl(c.fx, 0, c.p)
            end
            i = i - 1
        end
    end
end
function BloodseekerLegends.prototype.OnIntervalThink(self)
    local h = self:GetParent()
    local t = now()
    local s = self.heart
    if s and t >= s["until"] then
        self:endHeart()
        if alive(h) then
            h:Kill(
                s.skill and IsValidEntity(s.skill) and s.skill or nil,
                IsValidEntity(s.killer) and s.killer or h
            )
        end
    end
    do
        local i = #self.rites - 1
        while i >= 0 do
            local r = self.rites[i + 1]
            self:rite(r, t)
            if t >= r["end"] then
                for ____, tooth in ipairs(r.teeth) do
                    clear(tooth.fx)
                end
                __TS__ArraySplice(self.rites, i, 1)
            end
            i = i - 1
        end
    end
    if not alive(h) then
        return
    end
    if self.prey or self.leap then
        self:hunt(t)
    end
    if self.wounds.size > 0 or #self.clots > 0 then
        self:transfusion(t)
    end
end
function BloodseekerLegends.prototype.resetLife(self)
    self:endHeart()
    self:cancelWarning()
    self.prey = nil
    self.leap = nil
    self.lastPulse = nil
    self.wounds:clear()
    for ____, c in ipairs(self.clots) do
        clear(c.fx)
    end
    self.clots = {}
end
function BloodseekerLegends.prototype.OnDeath(self, e)
    if not IsServer() then
        return
    end
    if e.unit == self:GetParent() then
        self:resetLife()
    else
        self.wounds:delete(e.unit)
    end
end
function BloodseekerLegends.prototype.OnDestroy(self)
    if not IsServer() then
        return
    end
    self:resetLife()
    for ____, r in ipairs(self.rites) do
        for ____, tooth in ipairs(r.teeth) do
            clear(tooth.fx)
        end
    end
    self.rites = {}
end
modifier_orb_bloodseeker_legend = registerModifier("modifier_orb_bloodseeker_legend", ____exports.BloodseekerLegends)
return ____exports
