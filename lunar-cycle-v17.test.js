"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),market=require("./market-data"),svc=require("./lunar-cycle-service"),csv=require("./lunar-cycle-csv"),exchange=require("./exchange-sessions"),lunar=require("./lunar-engine");
const now=new Date("2027-01-01T19:00Z");
const raw=exchange.schedule("2017-01-01","2026-12-31").map((s,i)=>({time:Date.parse(s.date)/1000,close:100*Math.exp(.0004*i+.035*Math.sin(i/3.3)+.02*Math.sin(i/4.1))}));
test("V1.9.4 complete reports, distinct opportunities, real milestones, shared worker/cache, and cancellation",async()=>{
 const old=market.candles;let calls=0;market.candles=async()=>{calls++;return raw;};
 try{
  const stages=[],input={symbol:"MU",years:10,step:15,maxHolding:5,topCount:2};
  const started=Date.now(),r=await svc.report(input,{now,onProgress:p=>stages.push(p)});
  const cold=Date.now()-started;assert.equal(calls,1);assert.equal(r.version,"1.9.4");assert(!Object.hasOwn(r,"adjusted"));assert.equal(r.results.length,2);
  assert(stages.length>=7);assert.equal(stages.at(-1).percent,100);assert(stages.every((p,i)=>i===0||p.percent>=stages[i-1].percent));
  for(const x of r.results){
   assert.equal(x.step,15);assert(x.completeCycles>100);
   for(const key of ["probabilityLong","probabilityShort","profitableLong","profitableShort","efficientLong","efficientShort"]){
    const list=x.opportunities[key];assert(list.length>=1&&list.length<=2);
    const used=new Set();for(const w of list){assert(w.samples>=10);assert(Number.isFinite(w.returnPerSession));assert(w.holdout.samples>0);assert.equal(w.selection,"training");if(key.startsWith("probability"))assert(w.maxSessions<=5);
     for(let k=0;k<w.span;k+=x.step){const bin=(w.entry+k)%360;assert(!used.has(bin));used.add(bin);}
     for(const event of w.upcoming){for(const [cross,close] of [[event.entryUTC,event.entryCloseUTC],[event.exitUTC,event.exitCloseUTC]]){const d=lunar.local(Date.parse(cross)).date,expected=exchange.schedule(new Date(Date.parse(d)-7*86400000).toISOString().slice(0,10),d).at(-1);assert.equal(close,expected.close);}assert(Date.parse(event.entryCloseUTC)<Date.parse(event.exitCloseUTC));}
    }
   }
  }
  for(const c of ["probability","profitable"])for(const row of r.comparison.byCriterion[c].holdout){assert(Number.isFinite(row.totalReturn));assert(Number.isFinite(row.trades));}
  const cached=[],t=Date.now();const repeat=await svc.report(input,{now,onProgress:p=>cached.push(p)});assert.deepEqual(repeat,r);assert.equal(calls,1);assert.equal(cached[0].cached,true);console.log("Cold 10-year synthetic report:",cold,"ms; cached:",Date.now()-t,"ms");
  const changed=await svc.report({...input,maxHolding:3,topCount:3},{now});assert.equal(calls,1);assert.equal(changed.maxHolding,3);assert(changed.results.every(x=>x.opportunities.probabilityLong.every(w=>w.maxSessions<=3)));
  const control=new AbortController();await assert.rejects(svc.report({...input,step:5},{now,signal:control.signal,onProgress:p=>{if(p.percent>=22)control.abort();}}),/cancelled/i);
  const recovered=await svc.report({...input,maxHolding:10},{now});assert.equal(recovered.maxHolding,10);assert.equal(calls,1);
 }finally{market.candles=old;}
});
test("prior mapping chooses real bar, not the next one",()=>{
 const start=Date.parse("2026-01-01"),end=Date.parse("2026-02-01"),ev=csv.events(start,end,"phase",15)[2];
 const grid=[{time:start,close:100},{time:ev.time-3600000,close:101},{time:ev.time+3600000,close:102},{time:end,close:103}];
 const mapped=csv.mapCycles(grid,"phase",15,{eventList:[ev],timing:"prior"});assert.equal(mapped.cycles.get(Math.floor(ev.k/24))[ev.k%24].price,101);
});
