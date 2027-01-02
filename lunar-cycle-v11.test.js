"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const csv=require("./lunar-cycle-csv"),display=require("./lunar-cycle-display"),{report}=require("./lunar-cycle-service"),{study}=require("./lunar-cycle-study");
const lunar=require("./lunar-engine"),exchange=require("./exchange-sessions");
const ms=s=>Date.parse(s),now=new Date("2027-01-01T14:00:00Z");
test("bracketed headings, split date/time, interval detection, source zone and explicit UTC offsets",()=>{
 const raw="<Date>,<Time>,<Close>\n01/05/26,09:30,100\n01/05/26,09:45,101";
 assert.equal(csv.inspect(raw).interval,"15");
 const d=csv.parseUpload(raw,{interval:"auto"},now);
 assert.equal(d.bars[0].time,ms("2026-01-05T14:30:00Z"));
 assert.equal(d.bars[1].time,ms("2026-01-05T14:45:00Z"));
 assert.equal(csv.parseStamp("2026-07-01T09:30:00-04:00","Asia/Tokyo").time,ms("2026-07-01T13:30:00Z"));
 assert.equal(csv.parseStamp("2026-07-01 09:30","America/New_York").time,ms("2026-07-01T13:30:00Z"));
 assert.throws(()=>csv.parseStamp("2026-11-01 01:30","America/New_York"),/Ambiguous/);
 assert.throws(()=>csv.parseStamp("2026-03-08 02:30","America/New_York"),/Nonexistent/);
});
test("CSV validates timestamp convention, duplicate/malformed rows, mixed symbols and incomplete future bars",()=>{
 const raw="Date,Time,Close\n2026-01-05,09:30,100\n2026-01-05,09:45,102";
 const x=csv.parseUpload(raw,{interval:"15",timestampConvention:"open"},now);
 assert.equal(x.bars[0].time,ms("2026-01-05T14:45:00Z"));
 assert.throws(()=>csv.parseUpload(raw+"\n2026-01-05,09:45,101",{interval:"15"},now),/Duplicate/);
 assert.throws(()=>csv.parseUpload(raw+"\n2026-02-30,09:45,101",{interval:"15"},now),/Invalid date/);
 assert.throws(()=>csv.parseUpload(raw+"\n2026-01-05,09:55,0",{interval:"15"},now),/positive price/);
 assert.throws(()=>csv.parseUpload("Timestamp,Close,Symbol\n2026-01-05T15:00Z,100,AA\n2026-01-05T15:15Z,101,BB",{interval:"15"},now),/multiple symbols/);
 const f=csv.parseUpload(raw+"\n2027-01-02,09:45,101",{interval:"15"},now);assert.equal(f.futureExcluded,1);
});
test("date-only daily import uses market close and NYSE shortened session",()=>{
 const raw="Date,Close\n2026-11-25,100\n2026-11-27,101",d=csv.parseUpload(raw,{session:"nyse",interval:"daily"},now);
 assert.equal(d.bars[0].time,ms("2026-11-25T21:00Z"));assert.equal(d.bars[1].time,ms("2026-11-27T18:00Z"));assert.equal(d.missing,0);
 const e=csv.parseUpload(raw,{session:"observed",interval:"daily",dailyClose:"14:30"},now);
 assert.equal(e.bars[0].time,ms("2026-11-25T19:30Z"));
});
test("NYSE expected gaps vs observed partial hours and futures",()=>{
 const raw="Timestamp,Close\n2026-01-05T14:45Z,100\n2026-01-05T15:15Z,101";
 const n=csv.parseUpload(raw,{session:"nyse",interval:"15",sourceZone:"UTC"},now);assert.equal(n.missing,1);assert.equal(n.timeline.length,3);
 const p=csv.parseUpload(raw,{session:"observed",interval:"15",sourceZone:"UTC"},now);assert.equal(p.timeline.length,2);assert.equal(p.gaps,1);
 const overnight="Timestamp,Close\n2026-01-05T02:15Z,100\n2026-01-05T02:30Z,101";
 assert.equal(csv.parseUpload(overnight,{session:"observed",interval:"15",sourceZone:"UTC"},now).bars.length,2);
 assert.throws(()=>csv.parseUpload(overnight,{session:"nyse",interval:"15",sourceZone:"UTC"},now),/outside the NYSE grid/);
});
test("exact angular crossings map to first actual completed close, including wrapped events and no same-close trades",()=>{
 const t0=ms("2026-01-01"),t1=ms("2026-02-01"),ev=csv.events(t0,t1,"phase",15);
 assert(ev.length>=24);const x=ev[2];
 assert(Math.abs(((lunar.position(x.time).phaseAngle-x.angle+540)%360)-180)<.00001);
 const grid=[{time:t0,close:100},{time:x.time-1,close:101},{time:x.time,close:102},{time:x.time+1,close:103},{time:t1,close:104}];
 const mapped=csv.mapCycles(grid,"phase",15),slot=mapped.cycles.get(Math.floor(x.k/24))[x.k%24];assert.equal(slot?.price,102);
 const tiny=study(null,"phase",15,10,{mapped});assert(Object.values(tiny.efficiency).every(v=>v===null));
});
test("partial intraday data produces both cycle reports and holdout; future crossing times are not fabricated trade closes",async()=>{
 const rows=["Timestamp,Close"],start=ms("2024-01-01"),end=ms("2026-12-30");
 for(let t=start,i=0;t<=end;t+=86400000){const d=new Date(t);if(d.getUTCDay()===0||d.getUTCDay()===6)continue;for(const offset of [14*60+45,15*60,15*60+15]){rows.push(new Date(t+offset*60000).toISOString()+","+(100+0.001*i+3*Math.sin(i++/40)).toFixed(4));}}
 const r=await report({source:"csv",symbol:"ES PARTIAL",csv:rows.join("\n"),sourceZone:"UTC",session:"observed",interval:"15",step:15},{now,getCandles:()=>{throw Error("CSV must not call provider");}});
 assert.equal(r.results.length,2);assert.equal(r.priceCount,rows.length-1);assert.equal(r.holdingUnit,"bars");assert.equal(r.missingSessions,null);assert(r.gapCount>0);
 for(const x of r.results){assert(x.completeCycles>=30);assert(x.validation.holdoutCycles>=5);for(const w of Object.values(x.efficiency)){assert(w.samples>=10);assert(w.upcoming.length>0);assert(w.upcoming.every(p=>p.entryCloseUTC===null&&p.entryUTC));assert(Math.abs(w.path.at(-1).averageReturn-w.averageReturn)<1e-9);}}
});
test("full-cycle normalization removes drift, preserves raw returns, handles flat and wrap",()=>{
 const path=[{angle:0,averageReturn:0},{angle:90,averageReturn:5},{angle:180,averageReturn:1},{angle:270,averageReturn:6},{angle:360,averageReturn:4}];
 const out=display.normalizePath(path);assert.equal(out[0].normalized,out.at(-1).normalized);assert.equal(Math.min(...out.map(p=>p.normalized)),0);assert.equal(Math.max(...out.map(p=>p.normalized)),100);assert.equal(path[1].normalized,undefined);assert.equal(out[1].averageReturn,5);
 assert.deepEqual(display.normalizePath([{angle:0,averageReturn:1},{angle:180,averageReturn:2},{angle:360,averageReturn:3}]).map(x=>x.normalized),[50,50,50]);
 assert.deepEqual(display.windowRanges(330,60),[[330,360],[0,30]]);assert.deepEqual(display.windowRanges(30,60),[[30,90]]);
 assert.match(display.formatInstant("2026-07-01T20:00:00Z","America/New_York"),/4:00:00 PM EDT/);
 assert.match(display.formatInstant("2026-01-01T21:00:00Z","America/New_York"),/4:00:00 PM EST/);
 assert.match(display.formatInstant("2026-01-01T21:00:00Z","Asia/Tokyo"),/2026-01-02 6:00:00 AM/);
});

test("directional trade arrows at peaks and troughs, and wrapped Now marker",()=>{
 for(const action of ["BUY","COVER","SELL","SHORT"]){
  for(const y of [55,250,510]){
   const g=display.tradeArrowGeometry(action,y,55,510);
   const up=action==="BUY"||action==="COVER";
   assert.equal(g.up,up);
   assert(up?g.tip<g.base&&g.base<g.tail:g.tip>g.base&&g.base>g.tail);
   assert.equal(g.tip,y+(up?7:-7));
   assert(Math.min(g.tip,g.tail)>=55-39&&Math.max(g.tip,g.tail)<=510+39);
  }
 }
 assert.equal(display.windowMarker(5,330,60),35);assert.equal(display.windowMarker(330,330,60),0);
 assert.equal(display.windowMarker(120,330,60),undefined);assert.equal(display.windowMarker(undefined,330,60),undefined);
});

test("future timelines preserve exact intraday crossing and scheduled bar closes, for both lunar modes",()=>{
 for(const [mode,step] of [["phase",15],["zodiac",30]]){
  const end=+now+400*86400000,events=csv.events(+now,end,mode,step);
  const path=Array.from({length:360/step+1},(_,i)=>({angle:i*step,averageReturn:i*.1+Math.sin(i/2)}));
  const win={entry:0,exit:90,direction:"long"};
  const actual=csv.upcoming(win,mode,step,now,6,{session:"nyse",minutes:15,daily:false},events);
  const grid=csv.barSchedule(+now,Math.min(end,Date.parse(exchange.coverage.end+"T00:00:00Z")-86400000),15,false).map(time=>({time}));
  assert.equal(actual.length,6);
  const p=display.buildProjection(path,events,actual,win.entry,win.direction,true);
  assert.equal(p.count,6);assert.equal(p.markers.length,12);assert.equal(p.complete,true);assert.equal(p.segments.length,6);
  for(const [i,m] of p.markers.entries()){
   const row=actual[Math.floor(i/2)],crossing=ms(i%2?row.exitUTC:row.entryUTC),close=ms(i%2?row.exitCloseUTC:row.entryCloseUTC);
   assert.equal(m.time,crossing);assert.equal(m.close,close);
   const idx=csv.lowerBound(grid,crossing);assert.equal(close,grid[idx]?.time===crossing?grid[idx].time:grid[idx-1].time);
   assert.equal(display.projectionAt(p,m.time).angle,i%2?90:0);
  }
  assert(p.markers.some(m=>lunar.local(m.close).time!=="16:00"));
  const observed=csv.upcoming(win,mode,step,now,12,{session:"observed",minutes:15,daily:false},events);
  const raw=display.buildProjection(path,events,observed,win.entry,"short",false);
  assert.equal(raw.count,12);assert(raw.markers.every(m=>m.close===null));assert.equal(raw.markers[0].action,"SHORT");assert.equal(raw.markers[1].action,"COVER");
  assert(raw.segments.every(s=>s[0].angle===0&&s.at(-1).angle===360));
  const mid=(raw.points[0].time+raw.points[1].time)/2;
  assert(Math.abs(display.projectionAt(raw,mid).angle-step/2)<1e-9);
 }
});

test("previous and current cycles remain visible even if first eligible daily trade is in March",()=>{
 const {futureEvents,project}=require("./lunar-cycle-service"),mode="phase",step=15,win={entry:105,exit:120,direction:"short"};
 const future=futureEvents(mode,Array.from({length:24},(_,i)=>i*15),now,6);
 const upcoming=project(win,mode,now,6,future);
 assert.equal(upcoming[0].entryUTC.slice(0,10),"2027-03-16");
 const bounds=csv.events(+now-70*86400000,+now,mode,step).concat([...future.events].flatMap(([angle,times])=>times.map(time=>({angle,time})))).sort((a,b)=>a.time-b.time);
 const path=Array.from({length:25},(_,i)=>({angle:i*15,averageReturn:Math.sin(i)}));
 const p=display.buildProjection(path,bounds,upcoming,win.entry,win.direction,true,+now,win.exit);
 assert(p.start<+now-30*86400000);assert.equal(p.now,+now);assert(display.projectionAt(p,+now));
 assert.equal(p.markers.length,12);assert.equal(p.markers[0].time,ms(upcoming[0].entryUTC));
 for(const day of ["2027-01-17","2027-02-15","2027-06-12"]){
  assert(p.contextMarkers.some(m=>new Date(m.time).toISOString().slice(0,10)===day&&m.context==="Not eligible in upcoming list"));
 }
 assert(p.contextMarkers.some(m=>m.context==="Past context"));
 assert(p.contextMarkers.every(m=>m.close===null));
 assert.equal(display.compactTimelineStamp(p.markers[0],"America/New_York"),"3/16 4:00 PM");
 assert.equal(display.compactTimelineStamp({time:ms("2027-01-07T20:24:18Z"),close:null},"America/New_York"),"1/7 3:24:18 PM");
 assert.equal(display.compactTimelineStamp({time:ms("2027-01-07T20:24:18Z"),close:ms("2027-01-07T20:30:00Z")},"America/New_York"),"1/7 3:30 PM");
});

test("reconciliation distinguishes shared direction, one-sided signals and conflict",()=>{
 const r=require("./lunar-cycle-reconcile");
 assert.equal(r.agreement("long","long"),"long");
 assert.equal(r.agreement("short","short"),"short");
 assert.equal(r.agreement("long","short"),"conflict");
 assert.equal(r.agreement("neutral","long"),"neutral");
 assert.equal(r.agreement("conflict","long"),"conflict");
 assert.equal(r.agreement(null,"long"),"unavailable");
 const timeline=[100,110,120,100,90,100].map((close,i)=>({time:i*100,close}));
 const points=[
  {time:0,overlap:"neutral",compositeSignal:"long"},
  {time:100,overlap:"long",compositeSignal:"long"},
  {time:200,overlap:"short",compositeSignal:"neutral"},
  {time:400,overlap:"neutral",compositeSignal:"neutral"},
  {time:500,overlap:"neutral",compositeSignal:"unavailable"}];
 const o=r.simulate(timeline,points,"overlap",true),c=r.simulate(timeline,points,"composite",true);
 assert.equal(o.trades,2);assert.equal(c.trades,1);assert.equal(o.winRate,100);assert(Math.abs(c.totalReturn-20)<1e-8);
 assert.notEqual(o.totalReturn,c.totalReturn);
});

test("reconciliation does not fabricate a trade when crossings share a close or the exit is outside the horizon",()=>{
 const r=require("./lunar-cycle-reconcile"),points=[
  {time:0,overlap:"neutral"},{time:110,overlap:"long"},{time:190,overlap:"neutral"},
  {time:210,overlap:"short"},{time:400,overlap:"short"}];
 const grid=[0,100,200,300,400].map(time=>({time,close:100}));
 const ws=r.scheduledWindows(points,0,grid,"overlap");
 assert.equal(ws[0].status,"No trade — same bar close");
 assert.equal(ws[1].status,"Horizon ends — exit unverified");assert.equal(ws[1].exitCloseUTC,null);
 assert.equal(r.scheduledWindows(points,0,null,"overlap")[0].status,"Session unverified");
 assert.equal(r.simulate(grid,points,"overlap",true).trades,1);
});


test("V1.8 direct comparison preserves the individual V1.7 results without combined methods",()=>{
 const {compareCycles,reconcile}=require("./lunar-cycle-reconcile");
 const sessions=exchange.schedule("2023-01-01","2026-12-31");
 const timeline=sessions.map((s,i)=>({time:ms(s.close),sessionIndex:i,close:100+0.025*i+4*Math.sin(i/4)+2*Math.cos(i/11)}));
 const start=timeline[0].time-40*86400000,end=+now+400*86400000,step=15;
 const boundaries=["phase","zodiac"].map(mode=>csv.cachedEvents(start,end,mode,step));
 const models=["phase","zodiac"].map((mode,i)=>study(null,mode,step,10,{mapped:csv.mapCycles(timeline,mode,step,{eventList:boundaries[i],timing:"prior"}),maxHolding:5}));
 const settings={now,count:3,step,minSamples:10,maximumSpan:359,maxHolding:5,session:"nyse",minutes:1440,daily:true,boundaries,timing:"prior"};
 const previous=reconcile(timeline,models,settings),current=compareCycles(timeline,models,settings);
 for(const criterion of ["probability","profitable"])for(const period of ["historical","holdout"]){
  const expected=previous.byCriterion[criterion][period].filter(x=>["phase","zodiac"].includes(x.method));
  assert.deepEqual(current.byCriterion[criterion][period],expected);
 }
});

test("V1.9 daily weekend and holiday execution uses prior close and next trading-date close; no closure-only trade",()=>{
 const grid=csv.barSchedule(ms("2027-01-07"),ms("2027-01-22T23:59:59Z"),1440,true).map((time,i)=>({time,sessionIndex:i,close:100+i}));
 const e=(angle,time)=>({angle,time:ms(time)}),w={entry:0,exit:15,span:15,direction:"long",holdingLimit:5};
 const weekend=[e(0,"2027-01-09T15:00:00Z"),e(15,"2027-01-11T14:00:00Z")];
 const closure=[e(0,"2027-01-09T15:00:00Z"),e(15,"2027-01-10T14:00:00Z")];
 const holiday=[e(0,"2027-01-18T15:00:00Z"),e(15,"2027-01-19T14:00:00Z")];
 const info={session:"nyse",daily:true,minutes:1440,futureGrid:grid};
 const rows=csv.upcoming(w,"phase",15,new Date("2027-01-08T15:00:00Z"),6,info,weekend);
 assert.equal(rows.length,1);assert.equal(rows[0].entryCloseUTC.slice(0,10),"2027-01-08");assert.equal(rows[0].exitCloseUTC.slice(0,10),"2027-01-11");assert.equal(rows[0].status,"Upcoming");
 assert.equal(csv.upcoming(w,"phase",15,new Date("2027-01-10"),6,info,weekend)[0].status,"Entry passed");
 assert.equal(csv.upcoming(w,"phase",15,new Date("2027-01-08"),6,info,closure).length,0);
 const h=csv.upcoming(w,"phase",15,new Date("2027-01-15T12:00:00Z"),6,info,holiday)[0];
 assert.equal(h.entryCloseUTC.slice(0,10),"2027-01-15");assert.equal(h.exitCloseUTC.slice(0,10),"2027-01-19");
 assert.equal(csv.eligiblePair({...w,holdingLimit:1},grid,...[e(0,"2027-01-09"),e(15,"2027-01-12T15:00:00Z")],"session"),null);
 assert.equal(csv.executionIndex(grid,ms("2027-01-25T14:00:00Z"),"session"),-1);
 const recent=csv.recent(w,15,grid,weekend,new Date("2027-01-12"),"session",Array(grid.length+1).fill(0));assert.equal(recent[0].status,"Completed");assert.equal(recent[0].sessions,1);
});
test("V1.9 master calendar detects only real interval overlaps and cross-method agreement",()=>{
 const w=(direction,start,end)=>({direction,winRate:60,averageReturn:1,upcoming:[{entryCloseUTC:start,exitCloseUTC:end,status:"Upcoming"}]});
 const rows=display.planningRows([{mode:"phase",efficiency:{profitableLong:w("long","2027-01-04","2027-01-08"),probabilityLong:w("long","2027-01-04","2027-01-06")}},{mode:"zodiac",efficiency:{profitableLong:w("long","2027-01-06","2027-01-09"),probabilityShort:w("short","2027-01-07","2027-01-10")}}]);
 assert.equal(rows.length,4);const main=rows.find(r=>r.mode==="phase"&&r.key==="profitableLong");assert.equal(main.agreements.length,1);assert.equal(main.agreements[0].start,ms("2027-01-06"));assert.equal(main.conflicts[0].start,ms("2027-01-07"));assert.equal(rows.find(r=>r.key==="probabilityLong").agreements.length,0);
});

test("V1.9.1 seasonal strips use full-history week/date and only the last two completed months of weekday returns",()=>{
 const {marketSeasonality}=require("./lunar-cycle-service"),ss=exchange.schedule("2025-11-01","2026-12-31");let close=100;
 const bars=ss.map(v=>({time:ms(v.close),close:close*=v.date>="2026-11-01"?1.01:.99}));
 const out=marketSeasonality(bars,{session:"nyse",daily:true,zone:"UTC"},new Date("2027-01-01T21:00:00Z"));
 assert.equal(out.recentStart,"2026-11-01");assert.equal(out.recentEnd,"2027-01-01");
 for(const [k,v] of Object.entries(out.weekdays)){assert.equal(v.upRate,100);assert.equal(v.samples,ss.filter(x=>x.date>="2026-11-01"&&new Date(x.date+"T00:00Z").getUTCDay()===+k).length);}
 assert.equal(out.weekly["12-1"].samples,2);assert.equal(out.weekly["12-1"].upRate,50);
 assert.equal(out.daily["12-15"].samples,2);assert.equal(out.daily["12-15"].upRate,50);
 assert(!out.sessions.includes("2027-01-01"));assert(out.sessions.includes("2027-01-04"));
 const missing=bars.map(b=>b.time===ms("2026-12-15T21:00:00Z")?{...b,close:undefined}:b);
 const gap=marketSeasonality(missing,{session:"nyse",daily:true,zone:"UTC"},new Date("2027-01-01T21:00:00Z"));
 assert.equal(gap.daily["12-15"].samples,1);assert.equal(gap.weekly["12-3"].samples,1);
});

test("V1.9.4 NVDA-style historical behavior uses immediate phase slopes and cyclic zodiac context",()=>{
 const from=values=>values.map((averageReturn,i)=>({angle:i*15,averageReturn}));
 const phase=display.cycleShape(from([98,80,71,65,40,40,56,50,25,0,8,24,38,53,42,45,69,75,80,87,86,100,94,95,98]));
 assert.equal(phase.high.angle,315);assert.equal(phase.low.angle,135);
 assert.deepEqual(phase.phaseDirections.map(x=>[x.before,x.after]),[["rises","falls"],["rises","falls"],["rises","rises"],["rises","rises"]]);
 const zodiac=display.cycleShape(from([35,61,69,100,85,77,79,48,60,75,50,38,38,35,0,9,11,16,22,32,59,65,70,52,35]));
 assert.equal(zodiac.high.angle,45);assert.equal(zodiac.low.angle,210);
 assert.equal(zodiac.secondaryHigh.angle,330);assert.equal(zodiac.secondaryLow.angle,0);
 assert.deepEqual(zodiac.decline.filter(x=>x.type==="high").map(x=>x.angle),[90,135]);
 assert.equal(display.cycleShape(from(Array(25).fill(10))),null);
});
test("V1.9.4 ordinal seasonality respects NYSE sessions and missing closes",()=>{
 const {marketSeasonality}=require("./lunar-cycle-service"),ss=exchange.schedule("2025-12-30","2026-02-28");
 const bars=ss.map((v,i)=>({time:ms(v.close),close:100+i}));const info={session:"nyse",daily:true,zone:"UTC"};
 const out=marketSeasonality(bars,info,new Date("2027-01-01T21:00:00Z"));
 assert.equal(out.ordinal["01-1"].samples,1);assert.equal(out.ordinal["01-1"].upRate,100);assert(!out.sessions.includes("2027-01-01"));
 const missing=bars.map(b=>b.time===ms("2026-01-02T21:00:00Z")?{...b,close:undefined}:b);
 const gap=marketSeasonality(missing,info,new Date("2027-01-01T21:00:00Z"));
 assert.equal(gap.ordinal["01-1"],undefined);assert.equal(gap.ordinal["01-2"],undefined);assert.equal(gap.ordinal["01-3"].samples,1);
 assert.equal(marketSeasonality(bars,{session:"observed",daily:true,zone:"UTC"},new Date("2027-01-01T21:00:00Z")).ordinal,null);
});
