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
 // determine the arrow direction. The caller reserves margin outside the plot.
 function tradeArrowGeometry(action,y,top,bottom,head=20,shaft=12){
  const up=action==="BUY"||action==="COVER";
  if(!up&&action!=="SELL"&&action!=="SHORT")throw Error("Invalid trade action.");
  const length=head+shaft,direction=up?1:-1;
  const wanted=y+(up?7:-7);
  const tip=wanted,base=tip+direction*head,tail=base+direction*shaft;
  return {up,tip,base,tail};
 }
 // Compact labels use the actual scheduled execution when known, otherwise
 // the exact astronomical crossing. The year remains on the timeline axis.
 function compactTimelineStamp(m,zone){
  const close=Number.isFinite(m.close),date=new Date(close?m.close:m.time);
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:zone,month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true}).formatToParts(date).map(p=>[p.type,p.value]));
  return parts.month+"/"+parts.day+" "+parts.hour+":"+parts.minute+((!close||parts.second!=="00")?":"+parts.second:"")+" "+parts.dayPeriod;
 }
 function windowMarker(position,entry,span){
  if(!Number.isFinite(position))return undefined;
  const offset=((position-entry)%360+360)%360;
  return offset<=span?offset:undefined;
 }
 // Repeat the historical shape on actual astronomical instants. Keep the
 // raw path's 360→0 reset as a break, not a fictitious price jump.
 function buildProjection(path,boundaries,occurrences,entry,direction,normalized=false,now=null,exit=null){
  if(!path?.length||!boundaries?.length||!occurrences?.length)return null;
  const raw=normalized?normalizePath(path):path;
  const vals=new Map(raw.map(p=>[p.angle,normalized?p.normalized:p.averageReturn]));
  const first=Date.parse(occurrences[0].entryUTC),last=Date.parse(occurrences.at(-1).entryUTC),lastExit=Date.parse(occurrences.at(-1).exitUTC);
  if(!Number.isFinite(first)||!Number.isFinite(lastExit)||first>=lastExit)return null;
  const after=boundaries.find(b=>b.angle===entry&&b.time>last);
  const end=after?.time??lastExit;
  const past=Number.isFinite(now)?boundaries.filter(b=>b.angle===entry&&b.time<now):[];
  // Begin with the complete cycle immediately preceding the current cycle.
  const earliest=Math.min(first,...occurrences.map(o=>Date.parse(o.entryCloseUTC||o.entryUTC)).filter(Number.isFinite));
  const start=Math.min(past.at(-2)?.time??past.at(-1)?.time??first,earliest),markers=[],contextMarkers=[],segments=[];let section=[],points=[];
  function addPoint(b,angle){const v=vals.get(angle),point={time:b.time,angle,value:Number.isFinite(v)?v:null};section.push(point);points.push(point);}
  for(const b of boundaries){
   if(b.time<start||b.time>end)continue;
   if(b.angle===0&&section.length){addPoint(b,360);segments.push(section);section=[];}
   if(b.time!==end||b.angle!==0||!segments.length)addPoint(b,b.angle);
  }
  if(section.length)segments.push(section);
  if(!points.length)return null;
  const entryAction=direction==="long"?"BUY":"SHORT",exitAction=direction==="long"?"SELL":"COVER";
  occurrences.forEach((o,i)=>{
   markers.push({time:Date.parse(o.entryUTC),close:o.entryCloseUTC?Date.parse(o.entryCloseUTC):null,action:entryAction,index:i+1,angle:entry,status:o.status||"Upcoming"});
   markers.push({time:Date.parse(o.exitUTC),close:o.exitCloseUTC?Date.parse(o.exitCloseUTC):null,action:exitAction,index:i+1,angle:null,status:o.status||"Upcoming"});
  });
  // Keep unlisted astronomical windows visible without calling them trades.
  if(Number.isFinite(now)&&Number.isFinite(exit)){
   for(const b of boundaries){
    if(b.angle!==entry||b.time<start||b.time>last||markers.some(m=>m.action===entryAction&&Math.abs(m.time-b.time)<1))continue;
    const x=boundaries.find(v=>v.angle===exit&&v.time>b.time);
    if(!x||x.time>end)continue;
    const context=b.time<now?"Past context":"Not eligible in upcoming list";
    contextMarkers.push({time:b.time,close:null,action:entryAction,context},{time:x.time,close:null,action:exitAction,context});
   }
  }
  const dateEnd=Math.max(end,...markers.map(m=>Number.isFinite(m.close)?m.close:m.time));
  return {start,end:dateEnd,shapeEnd:end,complete:!!after,markers,contextMarkers,now:Number.isFinite(now)&&now>=start&&now<=dateEnd?now:null,segments,points,normalized,count:occurrences.length};
 }
 function projectionAt(projection,t){
  const points=projection?.points||[];
  if(!points.length||t<points[0].time||t>points.at(-1).time)return null;
  let lo=0,hi=points.length;
  while(lo<hi){const m=(lo+hi)>>1;if(points[m].time<=t)lo=m+1;else hi=m;}
  const a=points[Math.max(0,lo-1)],b=points[lo];
  if(!b||a.time===t)return {angle:a.angle===360?0:a.angle,value:a.value};
  const f=(t-a.time)/(b.time-a.time),end=b.angle===0&&a.angle>0?360:b.angle;
  const angle=(a.angle+(end-a.angle)*f)%360;
  const value=Number.isFinite(a.value)&&Number.isFinite(b.value)?a.value+(b.value-a.value)*f:null;
  return {angle,value};
 }
 // Planning view: only opposite directions conflict; same-direction agreement
 // requires two distinct cycle methods. Intervals are half-open execution windows.
 function planningRows(results){
  const out=[];
  for(const r of results)for(const key of ["profitableLong","profitableShort","probabilityLong","probabilityShort"]){
   const w=r.efficiency[key];if(!w)continue;
   for(const o of w.upcoming||[]){
    const start=Date.parse(o.entryCloseUTC||o.entryUTC),end=Date.parse(o.exitCloseUTC||o.exitUTC);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)continue;
    out.push({mode:r.mode,key,direction:w.direction,start,end,verified:!!(o.entryCloseUTC&&o.exitCloseUTC),status:o.status||"Upcoming",winRate:w.winRate,averageReturn:w.averageReturn,agreements:[],conflicts:[]});
   }
  }
  out.sort((a,b)=>a.start-b.start||a.end-b.end||a.mode.localeCompare(b.mode));
  for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length&&out[j].start<out[i].end;j++){
   const a=out[i],b=out[j],start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
   if(start>=end)continue;
   const type=a.direction!==b.direction?"conflicts":a.mode!==b.mode?"agreements":null;
   if(type){const v={start,end,verified:a.verified&&b.verified};a[type].push(v);b[type].push(v);}
  }
  return out;
 }
 // Describe the sampled cyclical path, including meaningful reversals on each arc.
 function cycleShape(path){
  const p=normalizePath(path).slice(0,-1),valid=p.filter(v=>Number.isFinite(v.normalized));
  if(valid.length<3||Math.max(...valid.map(v=>v.normalized))-Math.min(...valid.map(v=>v.normalized))<1e-8)return null;
  const high=valid.reduce((a,b)=>a.normalized>=b.normalized?a:b),low=valid.reduce((a,b)=>a.normalized<=b.normalized?a:b);
  const extrema=[];
  for(let i=0;i<p.length;i++){
   const cur=p[i],prev=p[(i+p.length-1)%p.length],next=p[(i+1)%p.length];
   if(![cur,prev,next].every(v=>Number.isFinite(v.normalized)))continue;
   if(cur.normalized>prev.normalized&&cur.normalized>next.normalized)extrema.push({...cur,type:"high"});
   if(cur.normalized<prev.normalized&&cur.normalized<next.normalized)extrema.push({...cur,type:"low"});
  }
  const distance=(from,to)=>(to-from+360)%360;
  const arc=(a,b)=>extrema.filter(v=>distance(a.angle,v.angle)>0&&distance(a.angle,v.angle)<distance(a.angle,b.angle)).sort((x,y)=>distance(a.angle,x.angle)-distance(a.angle,y.angle));
  const decline=arc(high,low),rise=arc(low,high);
  const secondaryHigh=rise.filter(v=>v.type==="high").sort((a,b)=>b.normalized-a.normalized)[0];
  const secondaryLow=secondaryHigh?rise.filter(v=>v.type==="low"&&distance(low.angle,v.angle)>distance(low.angle,secondaryHigh.angle)).sort((a,b)=>a.normalized-b.normalized)[0]:null;
  const phaseDirections=[0,90,180,270].map(x=>{
   const seq=[...p.map(v=>({...v,angle:v.angle-360})),...p,...p.map(v=>({...v,angle:v.angle+360}))];
   const before=seq.filter(v=>v.angle<x).at(-1),after=seq.find(v=>v.angle>x),exact=seq.find(v=>v.angle===x);
   const a=before?.normalized,b=after?.normalized,v=exact?exact.normalized:Number.isFinite(a)&&Number.isFinite(b)?a+(b-a)*(x-before.angle)/(after.angle-before.angle):null;
   const dir=(from,to)=>!Number.isFinite(from)||!Number.isFinite(to)?"unavailable":Math.abs(to-from)<.5?"is roughly flat":to>from?"rises":"falls";
   return {angle:x,before:dir(a,v),after:dir(v,b)};
  });
  return {high,low,decline,rise,secondaryHigh,secondaryLow,phaseDirections};
 }
 const api={cycleShape,normalizePath,windowRanges,formatInstant,tradeArrowGeometry,windowMarker,compactTimelineStamp,buildProjection,projectionAt,planningRows};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 else root.LunarCycleDisplay=api;
})(typeof globalThis!=="undefined"?globalThis:this);
