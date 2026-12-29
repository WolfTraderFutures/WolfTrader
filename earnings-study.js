"use strict";
// Port of WolfTrader Stock Analyzer v10.55 earnings_study.py.
// The caller supplies the actual exchange session calendar (including early closes)
// and daily price bars. An absent price bar is not treated as an absent session.
const HORIZONS=[1,3,5,10,14,20];
const DAY=86400000;
const finite=x=>typeof x==="number"&&Number.isFinite(x);
const valid=x=>finite(x)&&x>0;
function change(a,b){return valid(a)&&valid(b)?b/a-1:NaN;}
function stats(values){
 const a=values.filter(finite).sort((x,y)=>x-y),n=a.length;
 if(!n)return {n:0,mean:NaN,median:NaN,up:NaN,down:NaN,flat:NaN,std:NaN,low:NaN,high:NaN};
 const mean=a.reduce((x,y)=>x+y,0)/n;
 return {n,mean,median:(a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2,up:a.filter(x=>x>0).length/n,down:a.filter(x=>x<0).length/n,flat:a.filter(x=>x===0).length/n,std:n>1?Math.sqrt(a.reduce((s,x)=>s+(x-mean)**2,0)/(n-1)):NaN,low:a[0],high:a[n-1]};
}
function etDate(value){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(value);
 const get=type=>parts.find(x=>x.type===type).value;
 return get("year")+"-"+get("month")+"-"+get("day");
}
function isoDay(value){
 if(typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const n=typeof value==="number"&&value<1e11?value*1000:value;
 const d=new Date(n);return Number.isFinite(+d)?d.toISOString().slice(0,10):null;
}
function shiftYears(day,n){
 const [y,m,d]=day.split("-").map(Number);const year=y+n;const last=new Date(Date.UTC(year,m,0)).getUTCDate();
 return [year,String(m).padStart(2,"0"),String(Math.min(d,last)).padStart(2,"0")].join("-");
}
function range(start,end,fn){const out={};for(let k=start;k<=end;k++)out[k]=fn(k);return out;}
function sessionForEvent(e,schedule){
 let timing=e.timing||"unknown";
 const session=schedule.find(x=>x.date===e.date);
 if(e.timestamp&&session&&Number.isFinite(Date.parse(e.timestamp))&&/(Z|[+-]\d\d:\d\d)$/.test(e.timestamp)){
  const ts=Date.parse(e.timestamp);
  timing=ts>=Date.parse(session.close)?"after":ts<Date.parse(session.open)?"before":"during";
 }
 return {reaction:schedule.find(x=>timing==="after"?x.date>e.date:x.date>=e.date)?.date??null,timing};
}
function buildStudy(bars,events,{years=5,window=20,includeUnknown=false,now=new Date(),schedule,focusMode="auto"}={}){
 if(!Number.isInteger(years)||years<1||years>20||!Number.isInteger(window)||window<1||window>60)throw Error("Invalid study range.");
 if(!Array.isArray(schedule)||!schedule.length)throw Error("An actual US exchange calendar is required.");
 schedule=[...schedule].sort((a,b)=>a.date.localeCompare(b.date));
 if(schedule.some(s=>!s.date||!Number.isFinite(Date.parse(s.open))||!Number.isFinite(Date.parse(s.close))))throw Error("Invalid exchange sessions.");
 now=new Date(now);if(!Number.isFinite(+now))throw Error("Invalid study time.");
 const today=etDate(now),cutoff=shiftYears(today,-years),prices=new Map();
 for(const b of bars){const d=isoDay(b.date??b.time);if(d)prices.set(d,{close:Number(b.close??b.Close),open:Number(b.open??b.Open)});}
 if(!prices.size)throw Error("No daily price bars returned.");
 const completed=schedule.filter(s=>Date.parse(s.close)<=+now);
 if(!completed.length)throw Error("No completed US trading sessions.");
 const keys=[...prices.keys()].sort(),start=keys[0],end=keys.at(-1);
 const dates=completed.map(s=>s.date).filter(d=>d>=start&&d<=end);
 if(!dates.length)throw Error("No completed daily price bars.");
 const latest=dates.at(-1),pos=new Map(dates.map((d,i)=>[d,i])),allPos=new Map(schedule.map((s,i)=>[s.date,i]));
 const rows=[],excluded=[],upcoming=[],calendar=[],used=new Set();
 for(const e of [...events].sort((a,b)=>a.date.localeCompare(b.date))){
  if(e.date<cutoff)continue;
  const record={...e,...sessionForEvent(e,schedule)}, {reaction,timing}=record;
  calendar.push(record);
  if(e.date_conflict||e.timing_conflict){excluded.push({...record,reason:"Disputed earnings date or release timing; review required"});continue;}
  if(["scheduled","estimated"].includes(e.status)){if(e.date>=today)upcoming.push(record);continue;}
  if(e.date>today||!reaction)continue;
  const exclude=reason=>excluded.push({...record,reason});
  if((timing==="unknown"||e.status==="proxy")&&!includeUnknown){exclude("Unverified release timing");continue;}
  if(!pos.has(reaction)||used.has(reaction)){exclude("Reaction session unavailable or duplicate");continue;}
  const i=pos.get(reaction),at=(k,key="close")=>prices.get(dates[i+k])?.[key]??NaN;
  if(!finite(change(at(-1),at(0)))){exclude("Missing reaction or preceding close");continue;}
  used.add(reaction);
  const daily=range(-window-1,window,k=>change(at(k-1),at(k)));
  const relative=range(-window,window,k=>k<0?change(at(k),at(0)):k>0?change(at(0),at(k)):daily[0]);
  const path=range(-window,window,k=>change(at(-window),at(k)));
  const pre=range(1,window,k=>change(at(-k-1),at(-1)));
  const post=Object.fromEntries(HORIZONS.filter(k=>k<=window).map(k=>[k,change(at(0),at(k))]));
  rows.push({...record,daily,relative,path,pre,post,event:daily[0],gap:["before","after"].includes(timing)&&e.status!=="proxy"?change(at(-1),at(0,"open")):NaN,intraday:change(at(0,"open"),at(0)),next:daily[1],full:change(at(-window-1),at(window))});
 }
 rows.sort((a,b)=>a.reaction.localeCompare(b.reaction));upcoming.sort((a,b)=>a.date.localeCompare(b.date));
 let nextEvent=upcoming[0]??null;
 const nearCutoff=new Date(Date.parse(today)-4*DAY).toISOString().slice(0,10);
 const pending=calendar.filter(e=>e.status==="reported"&&!e.date_conflict&&!e.timing_conflict&&e.date<=today&&e.reaction>latest&&e.date>=nearCutoff).at(-1);
 if(pending&&(!nextEvent||pending.date<=nextEvent.date))nextEvent=pending;
 const previous=calendar.filter(e=>["reported","proxy"].includes(e.status)&&!e.date_conflict&&!e.timing_conflict&&e.reaction&&e.date<=today).at(-1);
 const offset=e=>e&&allPos.has(today)&&allPos.has(e.reaction)?allPos.get(today)-allPos.get(e.reaction):null;
 const pk=offset(previous),nk=offset(nextEvent);
 const automaticFocus=previous&&(!nextEvent||(pk!==null&&Math.abs(pk)<=window&&(nk===null||Math.abs(pk)<Math.abs(nk))))?previous:nextEvent;
 const focus=focusMode==="recent"?previous:focusMode==="upcoming"?(upcoming[0]??null):automaticFocus;
 const roadmap={},overlay={};
 if(focus&&allPos.has(focus.reaction)){
  const center=allPos.get(focus.reaction);
  for(let k=-window;k<=window;k++)if(schedule[center+k])roadmap[k]=schedule[center+k].date;
  const base=prices.get(roadmap[-window])?.close;
  if(valid(base))for(const [k,d] of Object.entries(roadmap))if(d<=latest&&valid(prices.get(d)?.close))overlay[k]=change(base,prices.get(d).close);
 }
 return {rows,excluded,calendar,upcoming,next_event:nextEvent,focus_event:focus??null,roadmap,overlay,today,latest,start:dates[0],years,window,include_unknown:includeUnknown,valid_bars:dates.filter(d=>valid(prices.get(d)?.close)).length};
}
function summarize(rows,window){
 const ladder=[];
 for(const phase of ["pre","post"]){
  for(const n of HORIZONS)if(n<=window)ladder.push([n+" sessions "+(phase==="pre"?"into T-1":"after T0"),stats(rows.map(r=>r[phase][n]))]);
  if(phase==="pre")for(const [key,label] of [["gap","T0 overnight gap (BMO/AMC)"],["event","T0 close-to-close"],["intraday","T0 open-to-close"],["next","T+1 close-to-close"]])ladder.push([label,stats(rows.map(r=>r[key]))]);
 }
 const daily=[],curve=[],full=rows.filter(r=>Object.values(r.path).every(finite));
 for(let k=-window;k<=window;k++){
  const rev=rows.filter(r=>finite(r.daily[k])&&finite(r.daily[k-1])&&r.daily[k]!==0&&r.daily[k-1]!==0).map(r=>Number(Math.sign(r.daily[k])===-Math.sign(r.daily[k-1])));
  daily.push([k,stats(rows.map(r=>r.daily[k])),rev.length?rev.reduce((s,x)=>s+x,0)/rev.length:NaN,rev.length]);
  curve.push([k,stats(full.map(r=>r.path[k]))]);
 }
 return {ladder,daily,curve,n:rows.length,full_n:full.length,relative:range(-window,window,k=>stats(rows.map(r=>r.relative[k])))};
}
// Compare all close-to-close entry/exit pairs using the same complete-window
// cohort. A short uses simple price P&L relative to entry (no fees/borrow).
// All results are in-sample descriptive rankings, not forward-tested signals.
function efficiency(rows,window){
 const full=rows.filter(r=>{for(let k=-window;k<=window;k++)if(!finite(r.path[k])||1+r.path[k]<=0)return false;return true;});
 const winners={probabilityLong:null,probabilityShort:null,returnLong:null,returnShort:null};
 // One basis point of return = 0.01 percentage point. Evaluate against the
 // exact global maximum, never against a chain of successively weaker trades.
 const returnTolerance=.0001,returnCandidates={Long:[],Short:[]};
 const better=(a,b,primary)=>!b||a[primary]>b[primary]+1e-12||Math.abs(a[primary]-b[primary])<=1e-12&&(a[primary==="win"?"mean":"win"]>b[primary==="win"?"mean":"win"]+1e-12||Math.abs(a[primary==="win"?"mean":"win"]-b[primary==="win"?"mean":"win"])<=1e-12&&(a.exit-a.entry<b.exit-b.entry||a.exit-a.entry===b.exit-b.entry&&a.entry<b.entry));
 if(!full.length)return {n:0,pairs:0,winners};
 let pairs=0;
 for(let entry=-window;entry<window;entry++)for(let exit=entry+1;exit<=window;exit++){
  pairs++;
  const changes=full.map(r=>(1+r.path[exit])/(1+r.path[entry])-1);
  for(const [name,sign] of [["Long",1],["Short",-1]]){
   const s=stats(changes.map(v=>Math.abs(v)<1e-12?0:sign*v));
   const item={entry,exit,n:s.n,win:s.up,mean:s.mean,median:s.median,best:s.high,worst:s.low,flat:s.flat};
   const key="probability"+name;if(better(item,winners[key],"win"))winners[key]=item;
   returnCandidates[name].push(item);
  }
 }
 for(const name of ["Long","Short"]){
  const candidates=returnCandidates[name];
  const strict=candidates.reduce((best,item)=>better(item,best,"mean")?item:best,null);
  // If dollars-first rankings are effectively tied, choose the earlier entry.
  // At the same entry, favor the larger return, then win rate / shorter hold.
  const tied=candidates.filter(w=>w.mean>=strict.mean-returnTolerance-1e-12);
  tied.sort((a,b)=>a.entry-b.entry||b.mean-a.mean||b.win-a.win||a.exit-b.exit);
  const chosen=tied[0];
  winners["return"+name]={...chosen,strictBestMean:strict.mean,strictBestEntry:strict.entry,strictBestExit:strict.exit,tiedCount:tied.length,returnTolerance};
 }
 // Rebase each selected underlying-price composite at its own entry close.
 // The long exit value equals its average trade return; for short it is the
 // negative of the average short return. No new samples are introduced.
 for(const item of Object.values(winners))if(item){
  item.path=[];
  for(let k=-window;k<=window;k++)item.path.push([k,full.reduce((sum,r)=>sum+(1+r.path[k])/(1+r.path[item.entry])-1,0)/full.length]);
 }
 return {n:full.length,pairs,winners};
}
module.exports={sessionForEvent,buildStudy,summarize,stats,efficiency};
