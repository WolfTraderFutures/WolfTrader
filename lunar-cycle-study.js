"use strict";
const lunar=require("./lunar-engine.js");
const norm=x=>((x%360)+360)%360, mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
function study(bars,mode="phase",step=15,minSamples=10,{sessions,maximumSpan=359,mapped,skipValidation=false}={}){
 if(!["phase","zodiac"].includes(mode))throw Error("Invalid cycle.");
 if(mode==="zodiac")step=30;
 if(![5,10,15,30,45,90].includes(step)||!Number.isInteger(minSamples)||minSamples<10||minSamples>100)throw Error("Invalid research settings.");
 const n=360/step;let cycles,missing;
 if(mapped){({cycles,missing}=mapped);}else{
 if(!Array.isArray(bars)||bars.length<2||bars.length>15000)throw Error("Insufficient daily price history.");
 const prices=new Map();let last="";
 for(const b of bars){if(!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||!Number.isFinite(b.close)||b.close<=0||b.date<=last)throw Error("Daily prices must be sorted, unique and positive.");prices.set(b.date,b.close);last=b.date;}
 sessions=sessions||lunar.tradingPositions(bars[0].date,bars.at(-1).date);
 const field=mode==="phase"?"phaseAngle":"longitude";cycles=new Map();missing=[0];
 let prev=null,u=0;
 for(let idx=0;idx<sessions.length;idx++){
  const s=sessions[idx],angle=s[field],price=prices.get(s.date);missing.push(missing[idx]+(price===undefined?1:0));
  if(!Number.isFinite(angle))throw Error("Invalid lunar position.");
  if(prev===null){u=angle;prev=angle;continue;}
  const old=u;u+=norm(angle-prev);prev=angle;
  for(let k=Math.floor(old/step)+1;k<=Math.floor(u/step);k++){
   const c=Math.floor(k/n),i=k%n;
   if(!cycles.has(c))cycles.set(c,Array(n).fill(null));
   cycles.get(c)[i]=price===undefined?null:{price,date:s.date,angle,index:idx};
  }
 }
 }
 const clean=(a,b)=>!!(a&&b&&a.index<=b.index&&missing[b.index+1]===missing[a.index]);
 const complete=[...cycles.keys()].filter(c=>{const p=cycles.get(c),next=cycles.get(c+1)?.[0];return p.every(Boolean)&&clean(p[0],next)&&next.index>p[0].index;});
 const get=(c,i)=>cycles.get(c+Math.floor(i/n))?.[i%n];
 function samples(i,length,cohort,stop=Infinity){
  const out=[];for(const c of cohort){const a=get(c,i),b=get(c,i+length);if(clean(a,b)&&b.index>a.index&&b.index<stop)out.push({r:100*(b.price/a.price-1),hold:b.index-a.index,entry:a.date,exit:b.date});}return out;
 }
 function metrics(rows,direction){
  if(!rows.length)return {samples:0,winRate:null,averageReturn:null,averageHolding:null};
  const v=rows.map(s=>direction==="long"?s.r:-s.r);
  return {samples:v.length,winRate:100*v.filter(r=>r>0).length/v.length,averageReturn:mean(v),averageHolding:mean(rows.map(s=>s.hold))};
 }
 const configs=[["profitableLong","long","averageReturn"],["profitableShort","short","averageReturn"],["probabilityLong","long","winRate"],["probabilityShort","short","winRate"]];
 function rank(cohort,stop=Infinity){
  const best=Object.fromEntries(configs.map(([k])=>[k,null]));
  for(let i=0;i<n;i++)for(let length=1;length<n&&length*step<=maximumSpan;length++){
   const rows=samples(i,length,cohort,stop);if(rows.length<minSamples)continue;
   for(const [key,direction,metric] of configs){
    const w={entry:i*step,exit:((i+length)%n)*step,span:length*step,direction,...metrics(rows,direction)};
    const b=best[key],secondary=metric==="averageReturn"?"winRate":"averageReturn";
    if(!b||w[metric]>b[metric]+1e-10||(Math.abs(w[metric]-b[metric])<=1e-10&&(w[secondary]>b[secondary]+1e-10||(Math.abs(w[secondary]-b[secondary])<=1e-10&&(w.samples>b.samples||(w.samples===b.samples&&(w.span<b.span||(w.span===b.span&&w.entry<b.entry))))))))best[key]=w;
   }
  }
  return best;
 }
 const efficiency=rank(complete);
 for(const w of Object.values(efficiency).filter(Boolean)){
  const i=w.entry/step,len=w.span/step,cohort=complete.filter(c=>{const a=get(c,i),b=get(c,i+len);return clean(a,b)&&b.index>a.index;});
  w.path=Array.from({length:len+1},(_,k)=>({angle:k*step,averageReturn:mean(cohort.map(c=>(w.direction==="long"?1:-1)*100*(get(c,i+k).price/get(c,i).price-1)))}));
 }
 // Independent chronological holdout: select on first 80%, purge train trades crossing into holdout.
 const split=Math.floor(complete.length*.8),train=complete.slice(0,split),test=complete.slice(split),testStart=test.length?get(test[0],0).index:Infinity;
 const validation={trainingCycles:train.length,holdoutCycles:test.length,results:{}};
 if(!skipValidation&&train.length>=minSamples&&test.length>=5)for(const [key,w] of Object.entries(rank(train,testStart))){
  if(w)validation.results[key]={entry:w.entry,exit:w.exit,span:w.span,direction:w.direction,training:w,holdout:metrics(samples(w.entry/step,w.span/step,test),w.direction)};
 }
 const path=Array.from({length:n+1},(_,i)=>{
  const values=complete.map(c=>100*(get(c,i).price/get(c,0).price-1));
  return {angle:i*step,averageReturn:mean(values),samples:values.length};
 });
 const intervals=Array.from({length:n},(_,i)=>({angle:i*step,exit:((i+1)%n)*step,...metrics(samples(i,1,complete),"long")}));
 // Latest observed cycle: actual boundary execution closes; null for as-yet unobserved boundaries.
 const latest=[...cycles.keys()].at(-1),base=get(latest,0);
 const currentPath=base?Array.from({length:n+1},(_,i)=>{const p=get(latest,i);return {angle:i*step,averageReturn:clean(base,p)?100*(p.price/base.price-1):null,date:p?.date||null};}):[];
 const peaks=path.filter(x=>x.averageReturn!==null);
 return {mode,step,completeCycles:complete.length,path,intervals,efficiency,validation,currentPath,currentCycleStart:base?.date||null,peak:peaks.length?peaks.reduce((a,b)=>a.averageReturn>=b.averageReturn?a:b):null,trough:peaks.length?peaks.reduce((a,b)=>a.averageReturn<=b.averageReturn?a:b):null};
}
module.exports={study};
