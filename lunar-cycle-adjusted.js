"use strict";
const lunar=require("./lunar-engine");
const {study}=require("./lunar-cycle-study");
const DAY=86400000, CENTER=29.53, norm=x=>((x%360)+360)%360;
function epochFor(sessions){
  if(!sessions?.length) throw Error("Lunar Adjusted needs a dated session grid.");
  // Fixed, reproducible epoch: first available completed session in the selected history.
  return Date.parse(sessions[0].date+"T16:00:00Z");
}
function mappedFor(sessions,cycleDays,step,epoch){
  const n=360/step, cycles=new Map(), missing=[0];
  for(let i=0;i<sessions.length;i++){
    const s=sessions[i], t=Date.parse(s.date+"T16:00:00Z");
    const deg=norm((t-epoch)/DAY/cycleDays*360), k=Math.floor((t-epoch)/DAY/cycleDays*n), c=Math.floor(k/n), bin=k%n;
    missing.push(missing[i]+(s.close===undefined?1:0));
    if(c<0||!Number.isFinite(s.close)) continue;
    if(!cycles.has(c)) cycles.set(c,Array(n).fill(null));
    if(!cycles.get(c)[bin]) cycles.get(c)[bin]={price:Number(s.close),date:s.date,angle:deg,index:i};
  }
  return {cycles,missing};
}
function score(r,criterion){
  const vals=Object.values(r.efficiency||{}).filter(Boolean);
  if(!vals.length)return -Infinity;
  return Math.max(...vals.map(v=>criterion==="profitability"?Number(v.averageReturn)||-Infinity:Number(v.winRate)||-Infinity));
}
function scanAdjusted(bars,sessions,{step=15,minSamples=10,maximumSpan=359,criterion="probability"}={}){
  if(!Array.isArray(sessions)||sessions.length<minSamples*2) throw Error("Insufficient history for Lunar Adjusted sensitivity scan.");
  const epoch=epochFor(sessions), candidates=Array.from({length:21},(_,i)=>Number((CENTER-1+i*.1).toFixed(2)));
  const all=[], split=Math.max(minSamples,Math.floor(sessions.length*.8));
  const trainSessions=sessions.slice(0,split), holdSessions=sessions.slice(split);
  for(const length of candidates){
    const mapped=mappedFor(trainSessions,length,step,epoch);
    const r=study(null,"phase",step,minSamples,{mapped,maximumSpan,skipValidation:true});
    const fullMapped=mappedFor(sessions,length,step,epoch);
    const full=study(null,"phase",step,minSamples,{mapped:fullMapped,maximumSpan,skipValidation:true});
    const trainScore=score(r,criterion), holdScore=score(study(null,"phase",step,minSamples,{mapped:mappedFor(holdSessions,length,step,epoch),maximumSpan,skipValidation:true}),criterion);
    all.push({length,trainScore,holdScore,trainingCycles:r.completeCycles,holdoutCycles:full.completeCycles,full});
  }
  all.sort((a,b)=>(b.trainScore-a.trainScore)||(b.holdScore-a.holdScore)||(a.length-b.length));
  const winner=all[0], near=all.filter(x=>Math.abs(x.length-winner.length)<=.2);
  return {mode:"adjusted",cycleDays:winner.length,epoch:new Date(epoch).toISOString(),center:CENTER,radius:1,resolution:.1,candidates,criterion,trainingCycles:winner.trainingCycles,holdoutCycles:winner.holdoutCycles,sensitivity:all.map(x=>({length:x.length,trainingScore:x.trainScore,holdoutScore:x.holdScore,trainingCycles:x.trainingCycles,holdoutCycles:x.holdoutCycles})),stableNearby:near.length>=3,model:winner.full,warning:"Lunar Adjusted is a synthetic elapsed-time cycle selected in-sample; it is not an astronomical new/full moon model."};
}
module.exports={scanAdjusted,mappedFor,epochFor};
