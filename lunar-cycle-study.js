"use strict";
const lunar=require("./lunar-engine.js");
const norm=x=>((x%360)+360)%360;
// Input: ascending daily closes, {date:"YYYY-MM-DD",close:number}.
// Use first exchange close at or after each angular boundary, never interpolate prices.
function study(bars,mode="phase",step=15,minSamples=10){
 if(!["phase","zodiac"].includes(mode))throw Error("Invalid cycle");
 if(mode==="zodiac")step=30;
 if(![5,10,15,30,45,90].includes(step))throw Error("Invalid angular resolution");
 if(!Array.isArray(bars)||bars.length<2||bars.length>15000)throw Error("Invalid price history");
 const field=mode==="phase"?"phaseAngle":"longitude",n=360/step;
 const sessions=lunar.tradingPositions(bars[0].date,bars[bars.length-1].date);
 const prices=new Map();
 for(const b of bars){if(!Number.isFinite(b.close)||b.close<=0||prices.has(b.date))throw Error("Invalid or duplicate close");prices.set(b.date,b.close);}
 const cycles=new Map();let prev=null,unwrapped=0;
 for(const s of sessions){
  const angle=s[field],price=prices.get(s.date);
  if(prev===null){unwrapped=angle;prev=angle;continue;}
  const old=unwrapped;unwrapped+=norm(angle-prev);prev=angle;
  for(let k=Math.floor(old/step)+1;k<=Math.floor(unwrapped/step);k++){
   const c=Math.floor(k/n),i=k%n;
   if(!cycles.has(c))cycles.set(c,Array(n).fill(null));
   cycles.get(c)[i]=price===undefined?null:{price,date:s.date,angle};
  }
 }
 const complete=[...cycles.keys()].filter(c=>cycles.get(c).every(Boolean)&&cycles.get(c+1)?.[0]);
 const windows=[];
 for(let i=0;i<n;i++)for(let length=1;length<n;length++){
  const j=i+length,returns=[];
  for(const c of complete){
   const a=cycles.get(c)[i],b=cycles.get(c+Math.floor(j/n))?.[j%n];
   if(a&&b&&b.date>a.date)returns.push(100*(b.price/a.price-1));
  }
  if(returns.length<minSamples)continue;
  for(const direction of ["long","short"]){
   const rs=returns.map(v=>direction==="long"?v:-v);
   windows.push({entry:i*step,exit:(j%n)*step,span:length*step,direction,samples:rs.length,winRate:100*rs.filter(v=>v>0).length/rs.length,averageReturn:rs.reduce((a,b)=>a+b,0)/rs.length});
  }
 }
 const best=(direction,metric)=>windows.filter(w=>w.direction===direction).sort((a,b)=>b[metric]-a[metric]||b.samples-a.samples||a.entry-b.entry||a.span-b.span)[0]||null;
 const path=Array.from({length:n+1},(_,i)=>{
  const values=complete.map(c=>100*((i===n?cycles.get(c+1)[0]:cycles.get(c)[i]).price/cycles.get(c)[0].price-1));
  return {angle:i*step,averageReturn:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,samples:values.length};
 });
 return {mode,step,path,completeCycles:complete.length,efficiency:{profitableLong:best("long","averageReturn"),profitableShort:best("short","averageReturn"),probabilityLong:best("long","winRate"),probabilityShort:best("short","winRate")}};
}
module.exports={study};
