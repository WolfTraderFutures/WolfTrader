"use strict";
(function(root){
 function normalizePath(path){
  const a=path[0]?.averageReturn,b=path.at(-1)?.averageReturn;
  if(!Number.isFinite(a)||!Number.isFinite(b))return path.map(p=>({...p,normalized:null}));
  const vals=path.map(p=>Number.isFinite(p.averageReturn)?p.averageReturn-a-(b-a)*(p.angle/360):null);
  const finite=vals.filter(Number.isFinite),min=Math.min(...finite),max=Math.max(...finite);
  return path.map((p,i)=>({...p,normalized:vals[i]===null?null:max-min<1e-10?50:100*(vals[i]-min)/(max-min)}));
 }
 function windowRanges(entry,span){
  const end=entry+span;return end<=360?[[entry,end]]:[[entry,360],[0,end-360]];
 }
 function formatInstant(value,zone){
  if(!value)return "—";
  const date=new Date(value);if(!Number.isFinite(+date))return "—";
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true,timeZoneName:"short"}).formatToParts(date).map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day+" "+p.hour+":"+p.minute+":"+p.second+" "+p.dayPeriod+" "+p.timeZoneName;
 }
 const api={normalizePath,windowRanges,formatInstant};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 else root.LunarCycleDisplay=api;
})(typeof globalThis!=="undefined"?globalThis:this);
