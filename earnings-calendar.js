"use strict";
// Multiple permitted sources are queried independently. No credentials exposed.
const DAY=86400000;
const timings=new Set(["before","after","during","unknown"]);
const statuses=new Set(["reported","scheduled","proxy","estimated"]);
const aliases={bmo:"before",amc:"after",dmh:"during"};
const rank={proxy:0,estimated:1,scheduled:2,reported:3};
const normSymbol=s=>String(s).trim().toUpperCase().replace(/\./g,"-");
function dateOnly(v){const s=String(v??"");if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw Error("Invalid earnings date.");return s;}
function event(date,timing="unknown",source="",status="reported",timestamp="",eps=null){
 date=dateOnly(date);timing=aliases[timing]??timing;
 if(!timings.has(timing)||!statuses.has(status))throw Error("Invalid earnings timing or status.");
 const number=eps===null||eps===""?null:Number(eps);
 return {date,timing,source:String(source),status,timestamp:String(timestamp??""),eps:Number.isFinite(number)?number:null};
}
function days(a,b){return Math.abs(Date.parse(a)-Date.parse(b))/DAY;}
function authoritative(e){return e.source==="User CSV"||e.source==="Verified company IR";}
function score(e){return [Number(authoritative(e)),rank[e.status],Number(e.timing!=="unknown"),Number(Boolean(e.timestamp))];}
function wins(a,b){const sa=score(a),sb=score(b);for(let i=0;i<sa.length;i++)if(sa[i]!==sb[i])return sa[i]>sb[i];return false;}
function mergeEvents(all){
 const unique=new Map(),audit=[];
 for(const raw of all){
  let e;try{e=event(raw.date,raw.timing,raw.source,raw.status,raw.timestamp,raw.eps);}catch{continue;}
  if(!unique.has(e.date)){unique.set(e.date,{winner:e,observations:[e]});continue;}
  const group=unique.get(e.date);group.observations.push(e);
  if(wins(e,group.winner))group.winner=e;
 }
 const groups=[...unique.values()],reported=groups.filter(g=>g.winner.status==="reported").map(g=>g.winner);
 const selected=[];
 for(const g of groups){
  const e=g.winner;
  const stronger=e.status==="proxy"?reported.find(r=>days(e.date,r.date)<=7):e.status==="estimated"?groups.map(x=>x.winner).find(r=>["reported","scheduled"].includes(r.status)&&days(e.date,r.date)<=14):null;
  if(stronger){audit.push({date:e.date,reason:"Superseded nearby lower-confidence date",source:e.source,matched:stronger.date,observations:g.observations});continue;}
  const known=g.observations.filter(r=>["reported","scheduled"].includes(r.status)&&r.timing!=="unknown");
  const manual=g.observations.filter(authoritative);
  const conflict=new Set((manual.length?manual:known).filter(r=>r.timing!=="unknown").map(r=>r.timing)).size>1;
  const value={...e,source: e.source, sources:[...new Set(g.observations.map(r=>r.source))], timing_conflict:conflict};
  if(conflict){value.timing="unknown";value.timestamp="";}
  selected.push(value);
  if(g.observations.length>1)audit.push({date:e.date,reason:conflict?"Conflicting release timing; excluded by strict mode":"Duplicate date consolidated",observations:g.observations});
 }
 // Distinct providers can disagree on nearby dates for the same release.
 // Keep the original observations for auditing. Without a verified override
 // do not silently pool both dates as independent earnings events.
 const removed=new Set();
 for(let i=0;i<selected.length;i++)for(let j=i+1;j<selected.length;j++){
  const a=selected[i],b=selected[j];
  if(a.status!==b.status||!["reported","scheduled"].includes(a.status))continue;
  if(days(a.date,b.date)>(a.status==="reported"?7:14))continue;
  if(a.source===b.source&&!authoritative(a)&&!authoritative(b))continue;
  if(authoritative(a)!==authoritative(b)){
   const loser=authoritative(a)?b:a,winner=authoritative(a)?a:b;
   removed.add(loser.date);
   audit.push({date:loser.date,reason:"Disputed nearby date superseded by verified override",matched:winner.date,source:loser.source});
  }else{
   a.date_conflict=true;b.date_conflict=true;
   audit.push({date:a.date,reason:"Conflicting nearby earnings dates: review required",matched:b.date,sources:[a.source,b.source]});
  }
 }
 return {events:selected.filter(e=>!removed.has(e.date)).sort((a,b)=>a.date.localeCompare(b.date)),audit:audit.sort((a,b)=>a.date.localeCompare(b.date))};
}
function parseXoomar(payload,symbol,today){
 const data=payload?.data;if(!data||normSymbol(data.ticker)!==normSymbol(symbol))throw Error("Provider returned a different ticker.");
 const out=[];
 for(const item of data.history??[]){try{if(dateOnly(item.date)<=today)out.push(event(item.date,"unknown","XOOMAR / SEC 8-K (filing-date proxy)","proxy"));}catch{}}
 try{if(data.next?.status==="estimated"&&dateOnly(data.next.date)>=today)out.push(event(data.next.date,"unknown","XOOMAR (estimated date)","estimated"));}catch{}
 return out;
}
function parseFinnhub(payload,symbol,today){
 const out=[];
 for(const row of payload?.earningsCalendar??[]){
  if(normSymbol(row.symbol)!==normSymbol(symbol))continue;
  try{const date=dateOnly(row.date),actual=row.epsActual!==null&&row.epsActual!==undefined&&row.epsActual!==""&&Number.isFinite(Number(row.epsActual));if(date<today&&!actual)continue;out.push(event(date,aliases[row.hour]??"unknown","Finnhub",date<=today&&actual?"reported":"scheduled","",actual?row.epsActual:null));}catch{}
 }
 return out;
}
function parseSec(columns,cutoff,today){
 const out=[];
 for(let i=0;i<(columns?.form??[]).length;i++){
  if(columns.form[i]!=="8-K"||!String(columns.items?.[i]).split(/[,;\s]+/).includes("2.02"))continue;
  try{const d=dateOnly(columns.reportDate?.[i]);if(d>=cutoff&&d<=today)out.push(event(d,"unknown","SEC EDGAR 8-K Item 2.02 (report-date proxy)","proxy"));}catch{}
 }
 return out;
}
// Accept data supplied by a licensed source adapter in canonical date/timing/status
// format, not arbitrary public website scraping or assumed Yahoo/Nasdaq API routes.
function parseLicensed(payload,symbol,source){
 if(normSymbol(payload?.symbol)!==normSymbol(symbol))throw Error("Provider returned a different ticker.");
 if(!Array.isArray(payload.events))throw Error("Provider returned invalid events.");
 return payload.events.map(e=>event(e.date,e.timing,source,e.status,e.timestamp,e.eps));
}
async function gatherSources(symbol,providers,{csv=[],today=new Date().toISOString().slice(0,10),cutoff="1900-01-01"}={}){
 const normalized=normSymbol(symbol);
 if(!/^[A-Z0-9][A-Z0-9\-^=]{0,24}$/.test(normalized))throw Error("Enter a valid US-listed stock ticker.");
 const outcomes=await Promise.allSettled(providers.map(p=>Promise.resolve().then(()=>p.fetch(normalized,{today,cutoff}))));
 const all=[...csv],notes=[];
 outcomes.forEach((r,i)=>{
  const name=providers[i].name;
  if(r.status==="fulfilled"&&Array.isArray(r.value)){all.push(...r.value);notes.push({provider:name,status:"ok",count:r.value.length});}
  else notes.push({provider:name,status:"unavailable",count:0});
 });
 const merged=mergeEvents(all),events=merged.events.filter(e=>e.date>=cutoff&&(e.date>=today||!["estimated","scheduled"].includes(e.status)));
 return {...merged,events,notes,coverage:{reported:events.filter(e=>e.status==="reported"&&!e.date_conflict&&!e.timing_conflict).length,timed:events.filter(e=>e.status==="reported"&&e.timing!=="unknown"&&!e.date_conflict&&!e.timing_conflict).length,proxies:events.filter(e=>e.status==="proxy").length,earliest:events[0]?.date??null}};
}
module.exports={event,mergeEvents,parseXoomar,parseFinnhub,parseSec,parseLicensed,gatherSources};
