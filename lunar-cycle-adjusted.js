"use strict";
const {study}=require("./lunar-cycle-study");
const DAY=86400000,CENTER=29.53,norm=x=>((x%360)+360)%360;
function epochFor(sessions){if(!sessions?.length)throw Error("Lunar Adjusted needs a dated session grid.");return Date.parse(sessions[0].date+"T16:00:00Z");}
function mappedFor(sessions,cycleDays,step,epoch,phaseShiftDays=0){
 const n=360/step,cycles=new Map(),missing=[0],anchor=epoch+phaseShiftDays*DAY;
 for(let i=0;i<sessions.length;i++)missing.push(missing[i]+(s sessions[i].close===undefined?1:0));
 const first=Date.parse(sessions[0].date+"T16:00:00Z"),last=Date.parse(sessions.at(-1).date+"T16:00:00Z");
 const k0=Math.floor(((first-anchor)/DAY)/cycleDays*n)-1,k1=Math.ceil(((last-anchor)/DAY)/cycleDays*n)+1;
 for(let k=k0;k<=k1;k++){
  const t=anchor+(k/n)*cycleDays*DAY,idx=sessions.findIndex(s=>Date.parse(s.date+"T16:00:00Z")>=t);
  if(idx<0)continue;
  const c=Math.floor(k/n),bin=((k%n)+n)%n,s=sessions[idx];
  if(c<0||!Number.isFinite(s.close))continue;
  if(!cycles.has(c))cycles.set(c,Array(n).fill(null));
  if(!cycles.get(c)[bin])cycles.get(c)[bin]={price:Number(s.close),date:s.date,angle:bin*step,index:idx};
 }
 return {cycles,missing};
}
function score(r,criterion){const vals=Object.values(r.efficiency||{}).filter(Boolean);if(!vals.length)return -Infinity;return Math.max(...vals.map(v=>criterion==="profitability"?Number(v.averageReturn)||-Infinity:Number(v.winRate)||-Infinity));}
function scanAdjusted(bars,sessions,{step=15,minSamples=10,maximumSpan=359,criterion="probability"}={}){
 if(!Array.isArray(sessions)||sessions.length<minSamples*2)throw Error("Insufficient history for Lunar Adjusted sensitivity scan.");
 const epoch=epochFor(sessions),lengths=Array.from({length:21},(_,i)=>Number((CENTER-1+i*.1).toFixed(2))),shifts=Array.from({length:9},(_,i)=>Number((-1+i*.25).toFixed(2))),split=Math.max(minSamples,Math.floor(sessions.length*.8)),train=sessions.slice(0,split),hold=sessions.slice(split),rows=[];
 for(const length of lengths)for(const shift of shifts){const trainStudy=study(null,"phase",step,minSamples,{mapped:mappedFor(train,length,step,epoch,shift),maximumSpan,skipValidation:true}),fullStudy=study(null,"phase",step,minSamples,{mapped:mappedFor(sessions,length,step,epoch,shift),maximumSpan,skipValidation:true}),holdStudy=hold.length>=minSamples?study(null,"phase",step,minSamples,{mapped:mappedFor(hold,length,step,epoch,shift),maximumSpan,skipValidation:true}):null;rows.push({length,phaseShiftDays:shift,trainingScore:score(trainStudy,criterion),holdoutScore:score(holdStudy,criterion),trainingCycles:trainStudy.completeCycles,holdoutCycles:holdStudy?.completeCycles||0,model:fullStudy});}
 rows.sort((a,b)=>(b.trainingScore-a.trainingScore)||(b.holdoutScore-a.holdoutScore)||(a.length-b.length)||(a.phaseShiftDays-b.phaseShiftDays));const winner=rows[0],near=rows.filter(x=>Math.abs(x.length-winner.length)<=.2&&Math.abs(x.phaseShiftDays-winner.phaseShiftDays)<=.25);
 return {mode:"adjusted",name:"Lunar Adjusted Phase",cycleDays:winner.length,phaseShiftDays:winner.phaseShiftDays,epoch:new Date(epoch).toISOString(),center:CENTER,radius:1,resolution:.1,phaseShiftRange:[-1,1],phaseShiftStep:.25,candidates:lengths,phaseShifts:shifts,criterion,trainingCycles:winner.trainingCycles,holdoutCycles:winner.holdoutCycles,stableNearby:near.length>=3,sensitivity:rows.map(x=>({length:x.length,phaseShiftDays:x.phaseShiftDays,trainingScore:x.trainingScore,holdoutScore:x.holdoutScore,trainingCycles:x.trainingCycles,holdoutCycles:x.holdoutCycles})),model:winner.model,warning:"Lunar Adjusted Phase is a synthetic elapsed-time cycle selected in-sample; it is not an astronomical new/full moon model."};
}
module.exports={scanAdjusted,mappedFor,epochFor};