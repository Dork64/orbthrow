--[[ Generated with https://github.com/TypeScriptToLua/TypeScriptToLua ]]
local ____exports = {}
local models = {
    queenofpain_q = "models/orbthrow/duel/queenofpain_q.vmdl",
    queenofpain_w = "models/orbthrow/duel/queenofpain_w.vmdl",
    queenofpain_e = "models/orbthrow/duel/queenofpain_e.vmdl",
    queenofpain_r = "models/orbthrow/duel/queenofpain_r.vmdl",
    faceless_void_q = "models/orbthrow/duel/faceless_void_q.vmdl",
    faceless_void_w = "models/orbthrow/duel/faceless_void_w.vmdl",
    faceless_void_e = "models/orbthrow/duel/faceless_void_e.vmdl",
    faceless_void_r = "models/orbthrow/duel/faceless_void_r.vmdl",
    bloodseeker_q = "models/orbthrow/duel/bloodseeker_q.vmdl",
    bloodseeker_w = "models/orbthrow/duel/bloodseeker_w.vmdl",
    bloodseeker_e = "models/orbthrow/duel/bloodseeker_e.vmdl",
    bloodseeker_r = "models/orbthrow/duel/bloodseeker_r.vmdl",
    drow_ranger_q = "models/orbthrow/duel/drow_ranger_q.vmdl",
    drow_ranger_w = "models/orbthrow/duel/drow_ranger_w.vmdl",
    drow_ranger_e = "models/orbthrow/duel/drow_ranger_e.vmdl",
    drow_ranger_r = "models/orbthrow/duel/drow_ranger_r.vmdl",
    luna_q = "models/orbthrow/duel/luna_q.vmdl",
    luna_w = "models/orbthrow/duel/luna_w.vmdl",
    luna_e = "models/orbthrow/duel/luna_e.vmdl",
    luna_r = "models/orbthrow/duel/luna_r.vmdl"
}
local nextCue = {}
function ____exports.legendCue(caster, key, position, duration)
    if not IsServer() or not IsValidEntity(caster) or not models[key] then
        return
    end
    local id = (key .. ":") .. tostring(caster:entindex())
    local now = GameRules:GetGameTime()
    if (nextCue[id] or -1) > now then
        return
    end
    nextCue[id] = now + 0.25
    EmitSoundOnLocationWithCaster(position, "Orbthrow.Duel." .. key, caster)
    local prop = SpawnEntityFromTableSynchronous("prop_dynamic", {model = models[key], solid = 0, disableshadows = 1, origin = position})
    if not prop or not IsValidEntity(prop) then
        return
    end
    prop:SetAbsOrigin(position)
    local removed = false
    local function cleanup()
        if not removed and IsValidEntity(prop) then
            UTIL_Remove(prop)
        end
        removed = true
    end
    GameRules:GetGameModeEntity():SetContextThink(
        DoUniqueString("orb_duel_"),
        function()
            cleanup()
            return nil
        end,
        math.max(0.1, duration)
    )
    return {
        remove = function(self)
            cleanup()
        end,
        moveTo = function(self, p, axis)
            if removed or not IsValidEntity(prop) then
                return
            end
            prop:SetAbsOrigin(p)
            prop:SetAngles(
                0,
                math.atan2(axis.y, axis.x) * 180 / math.pi - 90,
                0
            )
        end
    }
end
return ____exports
