"use strict";
const {buildStudy,summarize,efficiency}=require("./earnings-study");
const {event}=require("./earnings-calendar");
const {earningsEvents}=require("./earnings-providers");
const exchange=require("./exchange-sessions");
const DAY=86400000;
function dateShift(d,days){return new Date(Date.parse(d)+DAY*days).toISOString().slice(0,10);}
function etDate(now){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);}
function yearsBefore(date,years){const [y,m,d]=date.split("-").map(Number);return new Date(Date.UTC(y-years,m-1,Math.min(d,new Date(Date.UTC(y-years,m,0)).getUTCDate()))).toISOString().slice(0,10);}
let active=0;
async function makeReport(input,{now=new Date(),getEvents=earningsEvents,allowDesktopSources=false}={}){
 if(!input||typeof input!=="object")throw Error("Invalid earnings report.");
 const {years,window,includeUnknown,autoFallback=true,refresh=false,focusMode="auto"}=input;
 const symbol=String(input.symbol??"").trim().toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9.\-^=]{0,24}$/.test(symbol))throw Error("Enter a US-listed stock ticker.");
 if(!["auto","recent","upcoming"].includes(focusMode))throw Error("Invalid earnings roadmap focus.");
 if(!Number.isInteger(years)||years<1||years>20||!Number.isInteger(window)||window<1||window>60||typeof includeUnknown!=="boolean"||typeof autoFallback!=="boolean"||typeof refresh!=="boolean")throw Error("Invalid report settings.");
 if(!Array.isArray(input.bars)||input.bars.length<2||input.bars.length>10000)throw Error("Provide between 2 and 10,000 daily price bars.");
 const bars=input.bars.map(r=>{
  if(!r||typeof r!=="object")throw Error("Invalid price bar.");
  const time=r.time??r.date;
  if(typeof time!=="number"&&!(typeof time==="string"&&time.length<=40))throw Error("Invalid price date.");
  if(!Number.isFinite(Number(r.close))||Number(r.close)<=0)throw Error("Invalid closing price.");
  return {time,close:Number(r.close),open:r.open!=null&&r.open!==""&&Number.isFinite(Number(r.open))&&Number(r.open)>0?Number(r.open):undefined};
 });
 const csv=Array.isArray(input.events)?input.events:[];
 if(csv.length>500)throw Error("Too many CSV event rows.");
 const corrections=csv.map(r=>event(r.date,r.timing,"User CSV",r.status,"",null));
 const today=etDate(now),cutoff=yearsBefore(today,years);
 if(active>=4)throw Object.assign(Error("Earnings report server busy; retry shortly."),{status:503});
 active++;
 try{
  const calendar=await getEvents(symbol,{csv:corrections,today,cutoff,refresh,years,allowDesktopSources});
  const sessions=exchange.schedule(dateShift(cutoff,-120),dateShift(today,400));
  let study=buildStudy(bars,calendar.events,{years,window,includeUnknown,now,schedule:sessions,focusMode});
  let approximateFallback=false;
  if(autoFallback&&!includeUnknown&&!study.rows.length&&calendar.events.some(e=>(e.timing==="unknown"||e.status==="proxy")&&!e.date_conflict&&!e.timing_conflict)){
   study=buildStudy(bars,calendar.events,{years,window,includeUnknown:true,now,schedule:sessions,focusMode});approximateFallback=study.rows.length>0;
  }
  // Never silently blend approximate and strict results. Complete cohort/path
  // stats and recent 10 use the same v10.55 engine.
  return {study,focusMode,all:{...summarize(study.rows,window),efficiency:efficiency(study.rows,window)},recent:{...summarize(study.rows.slice(-10),window),efficiency:efficiency(study.rows.slice(-10),window)},approximateFallback,calendarAudit:calendar.audit,providerNotes:calendar.notes,coverage:calendar.coverage,calendarSource:exchange.source};
 }finally{active--;}
}
module.exports={makeReport};
