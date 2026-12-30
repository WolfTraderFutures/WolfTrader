"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{study}=require("./lunar-cycle-study"),{report,project}=require("./lunar-cycle-service"),lunar=require("./lunar-engine"),exchange=require("./exchange-sessions");
const ss=lunar.tradingPositions("2016-12-30","2026-12-30");
const bars=ss.map((s,i)=>({date:s.date,close:100*Math.exp(.0003*i+.03*Math.sin(s.phaseAngle*Math.PI/180))}));
test("both cycles: full paths, rank, actual samples, wrap, selected path agrees with return",()=>{
 for(const mode of ["phase","zodiac"]){const r=study(bars,mode,15,10,{sessions:ss});assert(r.completeCycles>100);assert.equal(r.path.length,360/r.step+1);assert.equal(r.path[0].averageReturn,0);for(const w of Object.values(r.efficiency)){assert(w.samples>=10);assert(w.span>0&&w.span<360);assert(w.winRate>=0&&w.winRate<=100);assert(w.averageHolding>0);assert(Math.abs(w.path.at(-1).averageReturn-w.averageReturn)<1e-9);assert.equal(w.path[0].averageReturn,0);}assert(r.validation.holdoutCycles>20);}
});
test("missing sessions invalidate affected complete cycles; thin history returns unavailable setup",()=>{
 const full=study(bars,"phase",15,10,{sessions:ss});const missing=study(bars.filter((_,i)=>i!==1100),"phase",15,10,{sessions:ss});assert(missing.completeCycles<full.completeCycles);
 const tiny=study(bars.slice(0,10),"phase",15,10,{sessions:ss.slice(0,10)});assert(Object.values(tiny.efficiency).every(x=>x===null));assert.throws(()=>study([bars[1],bars[0]],"phase"),/sorted/);
});
test("upcoming crossing times map to real first closes, including wrap",()=>{
 for(const [mode,w] of [["phase",{entry:270,exit:90}],["zodiac",{entry:330,exit:30}]]){
  const out=project(w,mode,new Date("2026-12-30T18:00:00Z"),6);assert.equal(out.length,6);
  for(const p of out){const field=mode==="phase"?"phaseAngle":"longitude";const norm=a=>((a%360)+360)%360;for(const [time,expected,session] of [[p.entryUTC,w.entry,p.entrySession],[p.exitUTC,w.exit,p.exitSession]]){const pos=lunar.position(time)[field];assert(Math.abs(norm(pos-expected+180)-180)<.001);const first=exchange.schedule(lunar.local(Date.parse(time)).date,session).find(s=>Date.parse(s.close)>=Date.parse(time));assert.equal(first.date,session);}assert(p.entrySession<p.exitSession);}
 }
});
test("report fetches existing daily provider and excludes incomplete current session",async()=>{
 const raw=bars.map(b=>({time:Date.parse(b.date)/1000,close:b.close}));const r=await report({symbol:"MU",years:10},{now:new Date("2026-12-30T19:00:00Z"),getCandles:async(s,i)=>{assert.equal(s,"MU");assert.equal(i,"Y10");return raw;}});assert(r.end<"2026-12-30");assert.equal(r.results.length,2);assert(r.results.every(x=>Object.values(x.efficiency).every(w=>w.upcoming.length>0)));
 await assert.rejects(report({symbol:"<bad>"},{getCandles:async()=>raw}),/Invalid/);
});
