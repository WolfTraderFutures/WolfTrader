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
 // Chart coordinates increase downward. Trade actions, never point height,
 // determine the arrow direction. Clamp the shaft within the plotting area.
 function tradeArrowGeometry(action,y,top,bottom,head=20,shaft=12){
  const up=action==="BUY"||action==="COVER";
  if(!up&&action!=="SELL"&&action!=="SHORT")throw Error("Invalid trade action.");
  const length=head+shaft,direction=up?1:-1;
  const wanted=y+(up?7:-7);
  const lo=top+4+(up?0:length),hi=bottom-4-(up?length:0);
  const tip=Math.max(lo,Math.min(hi,wanted)),base=tip+direction*head,tail=base+direction*shaft;
  return {up,tip,base,tail};
 }
 function windowMarker(position,entry,span){
  if(!Number.isFinite(position))return undefined;
  const offset=((position-entry)%360+360)%360;
  return offset<=span?offset:undefined;
 }
 const api={normalizePath,windowRanges,formatInstant,tradeArrowGeometry,windowMarker};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 else root.LunarCycleDisplay=api;
})(typeof globalThis!=="undefined"?globalThis:this);
