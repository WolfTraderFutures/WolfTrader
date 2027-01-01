"use strict";
// CSV bars use absolute close instants. Never fabricate a price at a lunar crossing.
const lunar=require("./lunar-engine"),exchange=require("./exchange-sessions");
const DAY=86400000,MIN=60000,MAX_ROWS=500000,EASTERN="America/New_York";
const norm=x=>((x%360)+360)%360,iso=t=>new Date(t).toISOString(),date=t=>iso(t).slice(0,10);
const partsCache=new Map(),offsetCache=new Map();
function formatter(zone){
 if(typeof zone!=="string"||zone.length>80)throw Error("Invalid source time zone.");
 if(!partsCache.has(zone)){
  try{if(partsCache.size>=100){partsCache.clear();offsetCache.clear();}partsCache.set(zone,new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}));}
  catch{throw Error("Invalid source time zone.");}
 }
 return partsCache.get(zone);
}
function wallAt(t,zone){
 const p=Object.fromEntries(formatter(zone).formatToParts(new Date(t)).map(p=>[p.type,p.value]));
 return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
}
function localInstant(wall,zone){
 formatter(zone);
 if(["UTC","Etc/UTC","Etc/GMT"].includes(zone))return wall;
 const key=zone+"|"+date(wall);
 if(!offsetCache.has(key)){
  if(offsetCache.size>=50000)offsetCache.clear();
  const noon=Math.floor(wall/DAY)*DAY+DAY/2;
  offsetCache.set(key,[...new Set([-DAY,0,DAY].map(n=>wallAt(noon+n,zone)-(noon+n)))]);
 }
 const matches=offsetCache.get(key).map(offset=>wall-offset).filter(t=>wallAt(t,zone)===wall);
 if(matches.length!==1)throw Error(matches.length?"Ambiguous daylight-saving timestamp; include a UTC offset or export UTC.":"Nonexistent local timestamp; check the source time zone.");
 return matches[0];
}
function splitCSV(line,sep){
 let v="",quoted=false,result=[];
 for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){v+='"';i++;}else quoted=!quoted;}else if(c===sep&&!quoted){result.push(v.trim());v="";}else v+=c;}
 if(quoted)throw Error("Unclosed quote or unsupported multiline CSV cell.");
 result.push(v.trim());return result;
}
const header=s=>s.replace(/[\uFEFF"'<>\[\](){}\s_-]/g,"").toLowerCase();
function rowsOf(csv){
 if(typeof csv!=="string"||csv.length>24*1024*1024)throw Error("CSV exceeds the 24 MB text limit.");
 const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/).filter(x=>x.trim());
 if(lines.length<3||lines.length>MAX_ROWS+1)throw Error("CSV must contain 2–500,000 data rows.");
 const head=lines.shift();let sep,d,t,c,s;
 for(const delimiter of [",","\t",";"]){
  const h=splitCSV(head,delimiter).map(header);
  d=h.findIndex(x=>["date","datetime","timestamp","day","time"].includes(x));
  t=h.findIndex((x,i)=>i!==d&&["time","bartime"].includes(x));c=h.findIndex(x=>["close","closingprice","last"].includes(x));s=h.findIndex(x=>["symbol","ticker","instrument","contract","underlying"].includes(x));
  if(d>=0&&c>=0){sep=delimiter;break;}
 }
 if(!sep)throw Error("CSV needs Date or Timestamp and Close columns; separate Date and Time columns are supported.");
 return {lines,read:line=>{const a=splitCSV(line,sep);return {stamp:String(a[d]||"")+(t>=0?" "+String(a[t]||""):""),price:a[c],symbol:s>=0?a[s]:""};}};
}
function parseStamp(raw,zone){
 const v=String(raw).trim();
 let m=v.match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})(.*)$/),y,mo,d,tail;
 if(m){[,y,mo,d,tail]=m;}
 else{m=v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})(.*)$/);if(!m)throw Error("Unsupported date. Use YYYY-MM-DD or MM/DD/YYYY.");[,mo,d,y,tail]=m;if(y.length===2)y=String(+y+(+y>=70?1900:2000));}
 y=+y;mo=+mo;d=+d;const day=Date.UTC(y,mo-1,d);
 if(y<1900||y>2050||date(day)!==String(y).padStart(4,"0")+"-"+String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0"))throw Error("Invalid date or date outside 1900–2050.");
 tail=tail.trim().replace(/^T/,"").trim();
 if(!tail)return {date:date(day),wall:day,time:null,dateOnly:true};
 const p=tail.match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:\s*(AM|PM))?\s*(Z|[+-]\d{2}:?\d{2})?$/i)||tail.match(/^(\d{2})(\d{2})(\d{2})?$/);
 if(!p)throw Error("Unsupported time. Use HH:MM[:SS] or ISO timestamp.");
 let h=+p[1],mi=+p[2],sec=+(p[3]||0);const frac=+(p[4]||"").padEnd(3,"0"),ap=p[5],offset=p[6];
 if(ap){if(h<1||h>12)throw Error("Invalid AM/PM hour.");h=h%12+(ap.toUpperCase()==="PM"?12:0);}
 if(h>23||mi>59||sec>59)throw Error("Invalid clock time.");
 const wall=day+h*3600000+mi*MIN+sec*1000+frac;
 let time;if(offset){if(offset.toUpperCase()==="Z")time=wall;else{const z=offset.replace(":",""),oh=+z.slice(1,3),om=+z.slice(3);if(oh>23||om>59)throw Error("Invalid UTC offset.");time=wall-(z[0]==="-"?-1:1)*(oh*60+om)*MIN;}}
 else time=localInstant(wall-frac,zone)+frac;
 return {date:date(day),wall,time,dateOnly:false,explicitOffset:!!offset};
}
function detectInterval(stamps){
 if(stamps.every(s=>s.dateOnly))return "daily";
 if(stamps.some(s=>s.dateOnly))throw Error("Cannot mix date-only and timed records.");
 const delta=new Map();for(let i=1;i<stamps.length;i++){const d=Math.abs(stamps[i].time-stamps[i-1].time)/MIN;if(d>=1&&d<=1440&&Number.isInteger(d))delta.set(d,(delta.get(d)||0)+1);}
 const sorted=[...delta].sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
 if(!sorted.length)throw Error("Could not detect bar interval. Enter an explicit interval.");
 const n=sorted[0][0];return n>=1440?"daily":String(n);
}
function inspect(csv,zone=EASTERN){
 const {lines,read}=rowsOf(csv),samples=lines.slice(0,5000).map((line,i)=>{try{return parseStamp(read(line).stamp,zone);}catch(e){throw Error("CSV row "+(i+2)+": "+e.message);}});
 return {rows:lines.length,interval:detectInterval(samples),dateOnly:samples[0].dateOnly};
}
function barSchedule(start,end,minutes,daily){
 const first=[date(start-DAY),exchange.coverage.start].sort().at(-1),last=[date(end+DAY),exchange.coverage.end].sort()[0];if(first>last)return [];const sessions=exchange.schedule(first,last),out=[];
 for(const s of sessions){
  const a=Date.parse(s.open),b=Date.parse(s.close);
  if(daily){if(b>=start&&b<=end)out.push(b);continue;}
  for(let t=a+minutes*MIN;t<b;t+=minutes*MIN)if(t>=start&&t<=end)out.push(t);
  if(b>=start&&b<=end)out.push(b);
  if(out.length>MAX_ROWS)throw Error("Expected session grid exceeds 500,000 bars; shorten the history or use a coarser interval.");
 }
 return out;
}
function parseUpload(csv,opts={},now=new Date()){
 const zone=String(opts.sourceZone||EASTERN),convention=opts.timestampConvention||"close",session=opts.session||"observed";
 if(!["close","open"].includes(convention)||!["observed","nyse"].includes(session))throw Error("Invalid CSV import settings.");
 formatter(zone);
 const {lines,read}=rowsOf(csv),records=[],symbols=new Set();
 let explicitOffsets=0;
 for(let i=0;i<lines.length;i++){
  try{const r=read(lines[i]),stamp=parseStamp(r.stamp,zone),close=Number(r.price);if(!r.price||!Number.isFinite(close)||close<=0)throw Error("Close must be a finite positive price.");if(r.symbol)symbols.add(r.symbol.toUpperCase());if(stamp.explicitOffset)explicitOffsets++;records.push({...stamp,close});}
  catch(e){throw Error("CSV row "+(i+2)+": "+e.message);}
 }
 if(symbols.size>1)throw Error("CSV contains multiple symbols; upload one market at a time.");
 const dateOnly=records.every(r=>r.dateOnly);if(!dateOnly&&records.some(r=>r.dateOnly))throw Error("Cannot mix date-only and timed rows.");
 const detected=()=>detectInterval(records.slice(0,5000));
 const interval=String(opts.interval||"auto")==="auto"?detected():String(opts.interval);
 const daily=interval==="daily",minutes=daily?1440:Number(interval);
 if(!daily&&(!Number.isInteger(minutes)||minutes<1||minutes>720))throw Error("Choose daily or an intraday interval from 1 to 720 minutes.");
 if(dateOnly&&!daily)throw Error("Date-only CSV must use the daily interval.");
 const closeClock=String(opts.dailyClose||"16:00");if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(closeClock))throw Error("Invalid daily close time.");
 const [h,m]=closeClock.split(":").map(Number);
 let sessionByDay=null;if(session==="nyse"){
  const dates=records.map(r=>r.date).sort();
  const start=[date(Date.parse(dates[0])-DAY),exchange.coverage.start].sort().at(-1),end=[date(Date.parse(dates.at(-1))+DAY),exchange.coverage.end].sort()[0];sessionByDay=new Map(exchange.schedule(start,end).map(s=>[s.date,s]));
 }
 if(daily&&convention==="open"&&session!=="nyse")throw Error("For observed-only daily uploads supply closing timestamps or choose the daily close convention.");
 const actual=records.map(r=>{
  let time=r.time;
  if(daily&&(r.dateOnly||convention==="open")){
   if(session==="nyse"){const s=sessionByDay.get(r.date);if(!s)throw Error("Daily bar on a non-NYSE session: "+r.date);time=Date.parse(s.close);}
   else time=localInstant(r.wall+h*3600000+m*MIN,zone);
  }else if(convention==="open"){
   time+=minutes*MIN;
   // A regular NYSE session can finish with a shorter final bar (e.g., hourly bars).
   if(session==="nyse"){const s=sessionByDay.get(lunar.local(r.time,EASTERN).date);if(s&&r.time>=Date.parse(s.open)&&r.time<Date.parse(s.close))time=Math.min(time,Date.parse(s.close));}
  }
  return {time,close:r.close};
 }).sort((a,b)=>a.time-b.time);
 for(let i=1;i<actual.length;i++)if(actual[i].time===actual[i-1].time)throw Error("Duplicate bar close timestamp: "+iso(actual[i].time));
 let bars=actual.filter(b=>b.time<=+now);
 const requested=String(opts.uploadYears||"all");if(requested!=="all"){const n=Number(requested);if(!Number.isInteger(n)||n<1||n>20)throw Error("Invalid CSV lookback.");const d=new Date(bars.at(-1)?.time||+now);d.setUTCFullYear(d.getUTCFullYear()-n);bars=bars.filter(b=>b.time>=+d);}
 if(bars.length<2)throw Error("CSV needs at least two completed bars in the selected history.");
 let timeline,missing=0,gaps=0;
 if(session==="nyse"){
  const expected=barSchedule(bars[0].time,bars.at(-1).time,minutes,daily),found=new Map(bars.map(b=>[b.time,b.close])),allowed=new Set(expected);
  if(bars.some(b=>!allowed.has(b.time)))throw Error("A bar is outside the NYSE grid. Choose Observed bars for partial, extended-hour, or differently aligned data.");
  timeline=expected.map(time=>({time,close:found.get(time)}));missing=timeline.length-bars.length;
 }else{
  timeline=bars.map((b,i)=>{const delta=i?b.time-bars[i-1].time:0;if(delta>minutes*MIN*1.5)gaps++;return {...b,gap:delta>7*DAY};});
 }
 return {timeline,bars,interval,minutes,daily,session,zone,convention,missing,gaps,explicitOffsets,futureExcluded:actual.length-actual.filter(b=>b.time<=+now).length,requested,sourceSymbol:[...symbols][0]||null};
}
function lowerBound(list,t){let a=0,b=list.length;while(a<b){const m=(a+b)>>1;if(list[m].time<t)a=m+1;else b=m;}return a;}
const eventCache=new Map();
function events(start,end,mode,step){
 const field=mode==="phase"?"phaseAngle":"longitude",out=[];let lo=start,a=lunar.position(lo)[field],u=a;
 while(lo<end){
  const hi=Math.min(end,lo+DAY/4),b=lunar.position(hi)[field],v=u+norm(b-a);
  for(let k=Math.floor(u/step)+1;k<=Math.floor(v/step);k++){
   const target=norm(k*step);let l=lo,h=hi,fl=u-k*step,fh=v-k*step;
   // Secant interpolation on the smooth, monotonic ephemeris, with a bracketed fallback.
   while(h-l>1){const m=Math.max(l+1,Math.min(h-1,Math.round(l+(h-l)*(-fl)/(fh-fl))));const f=norm(lunar.position(m)[field]-target+180)-180;if(f<0){l=m;fl=f;}else{h=m;fh=f;}}
   out.push({k,angle:target,time:h});
  }
  lo=hi;a=b;u=v;
 }
 return out;
}
// Reuse ephemeris across symbols and full/training samples. Cache only public astronomy.
function cachedEvents(start,end,mode,step){
 const a=Date.UTC(new Date(start).getUTCFullYear(),0,1),b=Date.UTC(new Date(end).getUTCFullYear()+1,0,1),key=[a,b,mode,step].join("|");
 if(!eventCache.has(key)){if(eventCache.size>=4)eventCache.delete(eventCache.keys().next().value);eventCache.set(key,events(a,b,mode,step));}
 return eventCache.get(key).filter(e=>e.time>=start&&e.time<=end);
}
// Daily NYSE crossings use the close on the crossing's Eastern calendar day;
 // weekends/holidays use the preceding session. Intraday remains prior-bar.
function executionIndex(grid,t,timing="prior"){
 if(!grid.length)return -1;
 let i=lowerBound(grid,t);
 if(timing==="session"){
  const d=lunar.local(t,EASTERN).date;
  i=lowerBound(grid,Date.parse(d+"T00:00:00Z"));
  if(grid[i]&&date(grid[i].time)===d)return i;
  if(i===grid.length){
   const last=date(grid.at(-1).time);
   if(d>exchange.coverage.end||Date.parse(d)-Date.parse(last)>7*DAY)return -1;
   if(d>last&&exchange.schedule(last,d).some(s=>s.date>last))return -1;
  }
  i--;
 }else if(timing==="prior"&&grid[i]?.time!==t)i--;
 return grid[i]&&Math.abs(grid[i].time-t)<=7*DAY?i:-1;
}
function occurrencePairs(w,list,step){
 const pairs=[],span=w.span||norm(w.exit-w.entry);
 for(let i=0;i<list.length;i++){
  const a=list[i];if(a.angle!==w.entry)continue;
  const b=list[i+span/step];if(b?.angle===w.exit)pairs.push([a,b]);
 }
 return pairs;
}
function eligiblePair(w,grid,a,b,timing){
 const i=executionIndex(grid,a.time,timing),j=executionIndex(grid,b.time,timing);
 if(i<0||j<=i)return null;
 const sessions=Math.max(1,(grid[j].sessionIndex??j)-(grid[i].sessionIndex??i));
 if(Number.isFinite(w.holdingLimit)&&sessions>w.holdingLimit)return null;
 return {i,j,sessions};
}
function mapCycles(timeline,mode,step,{eventList,timing="next"}={}){
 const n=360/step,cycles=new Map(),missing=[0];
 timeline.forEach(b=>missing.push(missing.at(-1)+(b.close===undefined||b.gap?1:0)));
 for(const ev of eventList||events(timeline[0].time,timeline.at(-1).time,mode,step)){
  if(ev.time<timeline[0].time||ev.time>timeline.at(-1).time)continue;
  let idx=executionIndex(timeline,ev.time,timing);const b=timeline[idx],c=Math.floor(ev.k/n),i=ev.k%n;
  if(!cycles.has(c))cycles.set(c,Array(n).fill(null));
  if(b&&b.close!==undefined&&Math.abs(b.time-ev.time)<=7*DAY)cycles.get(c)[i]={price:b.close,date:iso(b.time),angle:ev.angle,index:idx,sessionIndex:b.sessionIndex??idx};
 }
 return {cycles,missing};
}
function upcoming(w,mode,step,now,count,info,eventList){
 if(!w)return [];
 const end=+now+400*DAY,list=eventList||events(+now-70*DAY,end,mode,step);
 let expected=info.futureGrid??null;if(info.session==="nyse"&&!expected){
  const until=Math.min(end,Date.parse(exchange.coverage.end+"T23:59:59Z"));
  if(until>+now)expected=barSchedule(+now-70*DAY,until,info.minutes,info.daily).map(time=>({time}));
 }
 const timing=info.session==="nyse"&&info.daily?"session":"prior",out=[];
 let upcomingCount=0;
 for(const [a,b] of occurrencePairs(w,list,step)){
  if(b.time<+now-7*DAY)continue;
  const pair=expected?eligiblePair(w,expected,a,b,timing):null;
  if(expected&&!pair)continue;
  const ac=pair?expected[pair.i].time:null,bc=pair?expected[pair.j].time:null;
  if((bc??b.time)<=+now)continue;
  const status=!expected?"Session unverified":ac<=+now?"Entry passed":"Upcoming";
  if(status!=="Entry passed"&&upcomingCount>=count)break;
  out.push({entryUTC:iso(a.time),exitUTC:iso(b.time),entryCloseUTC:ac===null?null:iso(ac),exitCloseUTC:bc===null?null:iso(bc),status,sessions:pair?.sessions??null});
  if(status!=="Entry passed")upcomingCount++;
 }
 return out;
}
function recent(w,step,timeline,list,now,timing,missing){
 const out=[],pairs=occurrencePairs(w,list,step);
 for(let k=pairs.length-1;k>=0&&out.length<2;k--){
  const [a,b]=pairs[k];if(b.time>+now+(timing==="session"?7*DAY:0)||a.time<timeline[0].time||(timing!=="session"&&b.time>timeline.at(-1).time))continue;
  const pair=eligiblePair(w,timeline,a,b,timing);if(!pair)continue;
  const {i,j,sessions}=pair;if(missing[j+1]!==missing[i]||timeline[j].time>+now)continue;
  out.push({entryUTC:iso(a.time),exitUTC:iso(b.time),entryCloseUTC:iso(timeline[i].time),exitCloseUTC:iso(timeline[j].time),status:"Completed",sessions,actualReturn:(w.direction==="long"?1:-1)*100*(timeline[j].close/timeline[i].close-1)});
 }
 return out.reverse();
}
module.exports={parseStamp,inspect,parseUpload,events,cachedEvents,mapCycles,upcoming,recent,executionIndex,eligiblePair,occurrencePairs,lowerBound,barSchedule,MAX_ROWS};
