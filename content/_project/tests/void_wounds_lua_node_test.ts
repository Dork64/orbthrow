import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { LuaLibImportKind, LuaTarget, transpileString } from "typescript-to-lua";
import { expect, it } from "vitest";

// Node считает 0 ложью. Выполняем метод из текущего исходника в LuaJIT даже до сборки аддона.
const lua = process.env.LUAJIT || "luajit";
const available = !!process.env.LUAJIT || spawnSync(lua, ["-v"]).status === 0;
it.skipIf(!available)("Void OnIntervalThink survives an empty queue and expiring the last wound in LuaJIT",()=>{
    const path = "src/vscripts/modifiers/modifier_orb_faceless_void_legend.ts";
    const source = ts.createSourceFile(path,readFileSync(path,"utf8"),ts.ScriptTarget.Latest,true);
    const cls = source.statements.find((s): s is ts.ClassDeclaration =>
        ts.isClassDeclaration(s) && s.name?.text==="VoidLegends");
    const tick = cls?.members.find(m=>ts.isMethodDeclaration(m) && m.name.getText(source)==="OnIntervalThink");
    if (!tick) throw new Error("Missing VoidLegends.OnIntervalThink");

    // У героя нет активных меток или куполов. Время раны ровно на границе ещё допустимо.
    const probe = `
        declare function live(u:any):boolean;
        declare function stop(fx:any):void;
        declare const ParticleManager:any;
        declare function print(s:string):void;
        let time=10;
        const now=()=>time;
        class Probe {
            wounds:{at:number,damage:number}[]=[];
            charge?:{end:number};
            marks=new Map<any,any>();
            spheres:never[]=[];
            shatter(_:never){return false;}
            ${tick.getText(source)}
        }
        const v=new Probe();
        v.OnIntervalThink();
        v.wounds.push({at:4,damage:50},{at:5,damage:70});
        v.OnIntervalThink();
        if(v.wounds.length!==1 || v.wounds[0].damage!==70) throw "wrong cutoff";
        time=10.1;
        v.OnIntervalThink();
        v.OnIntervalThink();
        if(Number(v.wounds.length)!==0) throw "last wound retained";
        print("queue OK");
    `;
    const {file,diagnostics} = transpileString(probe,{
        target:ts.ScriptTarget.ESNext, lib:["lib.esnext.d.ts"], types:[],
        luaTarget:LuaTarget.LuaJIT, luaLibImport:LuaLibImportKind.Inline,
        noImplicitSelf:true, skipLibCheck:true,
    });
    expect(diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>d.messageText)).toEqual([]);
    if (!file?.lua) throw new Error("No Lua emitted for VoidLegends.OnIntervalThink");
    expect(execFileSync(lua,["-"],{input:file.lua,encoding:"utf8"}).trim()).toBe("queue OK");
},20000);
