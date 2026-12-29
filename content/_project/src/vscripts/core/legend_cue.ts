// Literal paths also feed the resource list built by tools/gen.js.
const models: Record<string, string> = {
    queenofpain_q: "models/orbthrow/duel/queenofpain_q.vmdl",
    queenofpain_w: "models/orbthrow/duel/queenofpain_w.vmdl",
    queenofpain_e: "models/orbthrow/duel/queenofpain_e.vmdl",
    queenofpain_r: "models/orbthrow/duel/queenofpain_r.vmdl",
    faceless_void_q: "models/orbthrow/duel/faceless_void_q.vmdl",
    faceless_void_w: "models/orbthrow/duel/faceless_void_w.vmdl",
    faceless_void_e: "models/orbthrow/duel/faceless_void_e.vmdl",
    faceless_void_r: "models/orbthrow/duel/faceless_void_r.vmdl",
    bloodseeker_q: "models/orbthrow/duel/bloodseeker_q.vmdl",
    bloodseeker_w: "models/orbthrow/duel/bloodseeker_w.vmdl",
    bloodseeker_e: "models/orbthrow/duel/bloodseeker_e.vmdl",
    bloodseeker_r: "models/orbthrow/duel/bloodseeker_r.vmdl",
    drow_ranger_q: "models/orbthrow/duel/drow_ranger_q.vmdl",
    drow_ranger_w: "models/orbthrow/duel/drow_ranger_w.vmdl",
    drow_ranger_e: "models/orbthrow/duel/drow_ranger_e.vmdl",
    drow_ranger_r: "models/orbthrow/duel/drow_ranger_r.vmdl",
    luna_q: "models/orbthrow/duel/luna_q.vmdl",
    luna_w: "models/orbthrow/duel/luna_w.vmdl",
    luna_e: "models/orbthrow/duel/luna_e.vmdl",
    luna_r: "models/orbthrow/duel/luna_r.vmdl",
};

// Several victims of an area hit share its sound and prop.
const nextCue: Record<string, number> = {};
export function legendCue(caster: CDOTA_BaseNPC, key: string, position: Vector, duration: number) {
    if (!IsServer() || !IsValidEntity(caster) || !models[key]) return;
    const id = key + ":" + caster.entindex();
    const now = GameRules.GetGameTime();
    if ((nextCue[id] ?? -1) > now) return;
    nextCue[id] = now + 0.25;
    EmitSoundOnLocationWithCaster(position, "Orbthrow.Duel." + key, caster);
    const prop = SpawnEntityFromTableSynchronous("prop_dynamic", {
        model: models[key], solid: 0, disableshadows: 1, origin: position
    });
    if (!prop || !IsValidEntity(prop)) return;
    prop.SetAbsOrigin(position);
    let removed = false;
    const cleanup = () => {
        if (!removed && IsValidEntity(prop)) UTIL_Remove(prop);
        removed = true;
    };
    GameRules.GetGameModeEntity().SetContextThink(DoUniqueString("orb_duel_"), () => {
        cleanup();
        return undefined;
    }, Math.max(0.1, duration));
    return {
        remove() { cleanup(); },
        moveTo(p: Vector, axis: Vector) {
            if (removed || !IsValidEntity(prop)) return;
            prop.SetAbsOrigin(p);
            prop.SetAngles(0, Math.atan2(axis.y, axis.x) * 180 / Math.PI - 90, 0);
        }
    };
}
