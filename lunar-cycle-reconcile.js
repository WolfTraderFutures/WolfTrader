"use strict";
const csv=require("./lunar-cycle-csv");
const {study}=require("./lunar-cycle-study");
const {normalizePath}=require("./lunar-cycle-display");
const DAY=86400000,MOD=n=>((n%360)+360)%360;
const METHODS=["phase","zodiac","overlap","composite"];
const iso=t=>new Date(t).toISOString();
const valid=n=>Number.isFinite(n);
function inWindow(angle,w){return !!w&&MOD(angle-w.entry)<w.span-1e-8;}
function signal(angle,model,criterion){
 if(!model?.efficiency)return null;
 const l=model.efficiency[criterion+"Long"],s=model.efficiency[criterion+"Short"];
 if(!l||!s)return null;
 const a=inWindow(angle,l),b=inWindow(angle,s);
 return a&&b?"conflict":a?"long":b?"short":"neutral";
}
function agreement(a,b){
 if(a===null||b===null)return "unavailable";
 if(a==="conflict"||b==="conflict"||a==="long"&&b==="short"||a==="short"&&b==="long")return "conflict";
 return a===b&&(a==="long"||a==="short")?a:"neutral";
}
function makeSampler(events,model){
 const normalized=normalizePath(model.path),values=new Map(normalized.map(p=>[p.angle,p.normalized]));
 let i=0;
 return t=>{
  while(i+1<events.length&&events[i+1].time<=t)i++;
  const a=events[i],b=events[i+1];if(!a||!b||t<a.time||t>b.time)return null;
  const f=(t-a.time)/(b.time-a.time),end=b.angle===0?360:b.angle;
  const angle=MOD(a.angle+(end-a.angle)*f),v1=values.get(a.angle),v2=values.get(end);
  return {angle,value:valid(v1)&&valid(v2)?v1+(v2-v1)*f:null};
 };
}
// Shared calendar-time knots. Every transition is known from the ephemeris
// and the fitted profiles; no future market price enters a signal.
function series(models,boundaries,start,end,criterion){
 if(!models?.[0]||!models?.[1]||!boundaries[0].length||!boundaries[1].length)return [];
 const samplers=models.map((m,i)=>makeSampler(boundaries[i],m)),knots=[...new Set([start,end,...boundaries.flatMap(b=>b.filter(x=>x.time>start&&x.time<end).map(x=>x.time))])].sort((a,b)=>a-b),out=[];
 for(let i=0;i<knots.length;i++){
  const t=knots[i],a=samplers[0](t),b=samplers[1](t);if(!a||!b)continue;
  const pa=signal(a.angle,models[0],criterion),za=signal(b.angle,models[1],criterion);
  out.push({time:t,phase:a.value,zodiac:b.value,composite:valid(a.value)&&valid(b.value)?(a.value+b.value)/2:null,phaseSignal:pa,zodiacSignal:za,overlap:agreement(pa,za)});
 }
 for(let i=0;i<out.length;i++){
  const a=out[i],b=out[i+1];
  a.compositeSignal=valid(a.composite)&&valid(b?.composite)?b.composite>a.composite+1e-9?"long":b.composite<a.composite-1e-9?"short":"neutral":"unavailable";
 }
 return out;
}
function windows(points,key="overlap"){
 const out=[];let active=null;
 for(let i=0;i<points.length-1;i++){
  const p=points[i],end=points[i+1].time,s=p[key];
  if(active&&active.direction===s&&active.end===p.time){active.end=end;continue;}
  if(active)out.push(active);active=s==="long"||s==="short"?{direction:s,start:p.time,end}:null;
 }
 if(active)out.push({...active,truncated:points.at(-1)?.[key]===active.direction||key==="compositeSignal"});
 return out;
}
// State switches execute at the configured eligible completed close. Same-close
// switches net to the closing-bar state. A missing price invalidates the
// affected trade; do not invent a price or hold a stale position through gaps.
function simulate(timeline,points,key,available,timing="next"){
 if(!available||timeline.length<2||points.length<2)return null;
 const signalKey={phase:"phaseSignal",zodiac:"zodiacSignal",overlap:"overlap",composite:"compositeSignal"}[key];
 let at=0,state="neutral",entry=null,missing=0,invalid=0,n=0,win=0,sum=0,equity=1,peak=1,dd=0,exposure=0;
 for(let i=0;i<timeline.length;i++){
  const b=timeline[i];if(!valid(b.close)||b.gap)missing++;
  const instant=timing==="prior"&&timeline[i+1]?timeline[i+1].time-1:b.time;
  while(at+1<points.length&&points[at+1].time<=instant)at++;
  const v=points[at],s=i===timeline.length-1||!v||v.time>instant?"neutral":v[signalKey],next=s==="long"||s==="short"?s:"neutral";
  if(next===state)continue;
  if(entry){
   if(i>entry.idx&&valid(b.close)&&entry.missing===missing){
    const r=(state==="long"?1:-1)*(b.close/entry.price-1);
    n++;if(r>0)win++;sum+=r;exposure+=i-entry.idx;equity*=Math.max(0,1+r);peak=Math.max(peak,equity);dd=Math.max(dd,1-equity/peak);
   }else invalid++;
   entry=null;
  }
  state=next;
  if(next!=="neutral"){
   if(valid(b.close)&&!b.gap)entry={idx:i,price:b.close,missing};
   else invalid++;
  }
 }
 return {trades:n,winRate:n?100*win/n:null,averageReturn:n?100*sum/n:null,totalReturn:100*(equity-1),maxDrawdown:100*dd,exposure:100*exposure/(timeline.length-1),invalid};
}
function availability(models,criterion){
 const both=m=>!!m?.efficiency?.[criterion+"Long"]&&!!m?.efficiency?.[criterion+"Short"];
 const a=both(models[0]),b=both(models[1]),c=models.every(m=>m?.completeCycles>=10&&m.path.every(p=>valid(p.averageReturn)));
 return {phase:a,zodiac:b,overlap:a&&b,composite:c};
}
function compare(timeline,models,boundaries,criterion,timing){
 const pts=series(models,boundaries,timeline[0].time,timeline.at(-1).time,criterion),ok=availability(models,criterion);
 return METHODS.map(method=>({method,...(simulate(timeline,pts,method,ok[method],timing)??{trades:null,totalReturn:null,winRate:null,averageReturn:null,maxDrawdown:null,exposure:null,invalid:null})}));
}
function trainModels(timeline,step,minSamples,maximumSpan,bounds,maxHolding,timing,maxProfitHolding=Infinity){
 return ["phase","zodiac"].map((mode,i)=>{
  const res=step;
  return study(null,mode,res,minSamples,{mapped:csv.mapCycles(timeline,mode,res,{eventList:bounds[i],timing}),maximumSpan,maxHolding,maxProfitHolding,topCount:1,skipValidation:true});
 });
}
function scheduledWindows(points,now,grid,key){
 const lookup=t=>{if(!grid)return null;const i=csv.lowerBound(grid,t);return grid[i]?.time===t?grid[i].time:grid[i-1]?.time??null;};
 return windows(points,key).filter(w=>w.end>now).map(w=>{
  const a=lookup(w.start),b=w.truncated?null:lookup(w.end);
  return {...w,entryUTC:iso(w.start),exitUTC:iso(w.end),entryCloseUTC:a===null?null:iso(a),exitCloseUTC:b===null?null:iso(b),status:w.truncated?"Horizon ends — exit unverified":!grid?"Session unverified":a===null||b===null?"Schedule unavailable":a>=b?"No trade — same bar close":w.start<now?"Window underway":"Scheduled window"};
 });
}
function reconcile(timeline,models,{now,count,step,minSamples,maximumSpan,session,minutes,daily,boundaries,maxHolding=Infinity,timing="next"}){
 if(timeline.length<3)return null;
 const start=timeline[0].time,end=timeline.at(-1).time,split=Math.floor(timeline.length*.8);
 const cut=timeline[split].time,history=timeline.slice(0,split),holdout=timeline.slice(split);
 const bounds=boundaries||["phase","zodiac"].map(mode=>csv.cachedEvents(start-40*DAY,Math.max(end,+now+400*DAY),mode,step));
 const phaseZeros=bounds[0].filter(b=>b.angle===0),prior=phaseZeros.filter(b=>b.time<=+now),future=phaseZeros.filter(b=>b.time>+now);
 const chartStart=prior.at(-2)?.time??+now-40*DAY,chartEnd=future[count]?.time??future.at(-1)?.time;
 if(!chartEnd)return null;
 const trained=trainModels(history,step,minSamples,maximumSpan,bounds,maxHolding,timing),grid=session==="observed"?null:csv.barSchedule(chartStart,chartEnd+7*DAY,minutes,daily).map(time=>({time}));
 const byCriterion={};
 for(const criterion of ["probability","profitable"]){
  const points=series(models,bounds,chartStart,chartEnd,criterion);
  const current=points.findLast(p=>p.time<=+now)||null;
  byCriterion[criterion]={points,current,upcoming:scheduledWindows(points,+now,grid,"overlap"),compositeWindows:scheduledWindows(points,+now,grid,"compositeSignal"),historical:compare(timeline,models,bounds,criterion,timing),holdout:compare(holdout,trained,bounds,criterion,timing)};
 }
 return {start:iso(start),end:iso(end),holdoutStart:iso(cut),holdoutBars:holdout.length,chartStart,chartEnd,now:+now,criterion:"probability",byCriterion,warning:"Historical gross returns before costs and slippage; one unlevered position at a time; long/short overlap within either cycle is neutral. Equally weighted detrended shapes are not prices. Holdout uses models fitted only to the first 80% of the same chronological bar grid. Closed-trade drawdown. No guaranteed predictive edge."};
}
function compareCycles(timeline,models,{step,minSamples,maximumSpan,boundaries,maxHolding=Infinity,maxProfitHolding=Infinity,timing="prior",enforceHolding=false}){
 if(timeline.length<3)return null;
 const split=Math.floor(timeline.length*.8),history=timeline.slice(0,split),holdout=timeline.slice(split),trained=trainModels(history,step,minSamples,maximumSpan,boundaries,maxHolding,timing,maxProfitHolding);
 const direct=(bars,ms,criterion)=>["phase","zodiac"].map((mode,i)=>{
  const model=ms[i],events=boundaries[i],sampler=makeSampler(events,model),start=bars[0].time,end=bars.at(-1).time;
  if(enforceHolding){
   const l=model?.efficiency?.[criterion+"Long"],r=model?.efficiency?.[criterion+"Short"],delta=[new Int32Array(bars.length),new Int32Array(bars.length)];
   for(const [d,w] of [l,r].entries())if(w)for(const [a,b] of csv.occurrencePairs(w,events,step)){
    if(a.time<start||b.time>end)continue;
    const pair=csv.eligiblePair(w,bars,a,b,timing);if(!pair)continue;
    delta[d][pair.i]++;delta[d][pair.j]--;
   }
   const points=[],active=[0,0];let last;
   for(let j=0;j<bars.length;j++){
    active[0]+=delta[0][j];active[1]+=delta[1][j];
    const state=active[0]&&active[1]?"conflict":active[0]?"long":active[1]?"short":"neutral";
    if(state!==last||j===bars.length-1)points.push({time:bars[j].time,[mode+"Signal"]:state});
    last=state;
   }
   return {method:mode,...(simulate(bars,points,mode,!!l&&!!r,"next")??{trades:null,totalReturn:null,winRate:null,averageReturn:null,maxDrawdown:null,exposure:null,invalid:null})};
  }

  const knots=[start,...events.filter(e=>e.time>start&&e.time<end).map(e=>e.time),end];
  const points=knots.map(time=>{const a=sampler(time);return {time,[mode+"Signal"]:a?signal(a.angle,model,criterion):null};});
  const available=!!model?.efficiency?.[criterion+"Long"]&&!!model?.efficiency?.[criterion+"Short"];
  return {method:mode,...(simulate(bars,points,mode,available,timing)??{trades:null,totalReturn:null,winRate:null,averageReturn:null,maxDrawdown:null,exposure:null,invalid:null})};
 });
 const byCriterion={};
 for(const criterion of ["probability","profitable"])byCriterion[criterion]={historical:direct(timeline,models,criterion),holdout:direct(holdout,trained,criterion)};
 return {holdoutStart:iso(holdout[0].time),end:iso(timeline.at(-1).time),byCriterion,warning:"Gross compounded returns before costs; identical selection criteria and chronological holdout. Closed-trade drawdown."};
}
module.exports={signal,agreement,series,windows,simulate,scheduledWindows,reconcile,compareCycles};

