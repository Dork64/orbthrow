--[[ Generated with https://github.com/TypeScriptToLua/TypeScriptToLua ]]
local ____exports = {}
local ____orbs = require("core.orbs")
local upDef = ____orbs.upDef
local ITEM_ICONS = {
    g_health = "item_vitality_booster",
    g_damage = "item_broadsword",
    g_armor = "item_chainmail",
    g_attack_speed = "item_gloves",
    g_spell_amp = "item_kaya",
    g_magic_resist = "item_cloak",
    g_move_speed = "item_boots",
    g_hp_regen = "item_ring_of_regen",
    g_mana = "item_energy_booster",
    g_primary = "item_ultimate_orb",
    g_cdr = "item_octarine_core",
    g_status = "item_sange",
    g_lifesteal = "item_lifesteal",
    p_bloodsucker = "item_satanic",
    p_crit = "item_greater_crit",
    p_burn_aura = "item_radiance",
    p_cleave = "item_bfury",
    p_unstoppable = "item_black_king_bar",
    p_battle_shield = "item_aeon_disk",
    p_executioner = "item_abyssal_blade",
    p_ferocity = "item_armlet",
    p_grave = "item_aegis",
    p_feast = "item_satanic",
    p_meteor = "item_meteor_hammer",
    p_hunter = "item_gem",
    p_martyr = "item_blade_mail",
    p_vanish = "item_invis_sword",
    l_double_ult = "item_refresher",
    l_master = "item_octarine_core",
    l_second_wind = "item_heart",
    l_defiance = "item_armlet"
}
local DUEL_ICONS = {
    qop_l_strike = "queenofpain_q",
    qop_l_blink = "queenofpain_w",
    qop_l_scream = "queenofpain_e",
    qop_l_wave = "queenofpain_r",
    void_l_walk = "faceless_void_q",
    void_l_dilation = "faceless_void_w",
    void_l_lock = "faceless_void_e",
    void_l_chrono = "faceless_void_r",
    bs_l_rage = "bloodseeker_q",
    bs_l_rite = "bloodseeker_w",
    bs_l_thirst = "bloodseeker_e",
    bs_l_rupture = "bloodseeker_r",
    drow_l_blizzard = "drow_ranger_q",
    drow_l_tempest = "drow_ranger_w",
    drow_l_volley = "drow_ranger_e",
    drow_l_eagle = "drow_ranger_r",
    luna_l_beam = "luna_q",
    luna_l_orbit = "luna_w",
    luna_l_glaive = "luna_e",
    luna_l_moonhunt = "luna_r"
}
--- Иконка сферы для интерфейса.
function ____exports.orbIcon(id)
    if DUEL_ICONS[id] ~= nil then
        return "d:" .. DUEL_ICONS[id]
    end
    local item = ITEM_ICONS[id]
    if item ~= nil then
        return "i:" .. item
    end
    local d = upDef(id)
    if d ~= nil and d.ability ~= "" then
        return "a:" .. d.ability
    end
    return "i:item_ultimate_orb"
end
return ____exports
