"use strict";
const lunar=require("./lunar-engine"),exchange=require("./exchange-sessions"),market=require("./market-data"),{study}=require("./lunar-cycle-study");
const norm=x=>((x%360)+360)%360,day=86400000;
const shift=(d,n)=>new Date(Date.parse(d)+n*day).toISOString().slice(0,10);
const dateBefore=(date,years)=>{const [y,m,d]=date.split("-").map(Number);return new Date(Date.UTC(y-years,m-1,Math.min(d,new Date(Date.UTC(y-years,m,0)).getUTCDate()))).toISOString().slice(0,10);};
const positionCache=new Map();
function positions(start,end){const k=start+"|"+end;if(positionCache.has(k))return positionCache.get(k);const p=lunar.tradingPositions(start,end);if(positionCache.size>=8)positionCache.delete(positionCache.keys().next().value);positionCache.set(k,p);return p;}
// Calculate all needed boundary events once per cycle type from the shared lunar ephemeris.
function futureEvents(mode,angles,now,count=6){
 const field=mode==="phase"?"phaseAngle":"longitude",start=+now,end=Math.min(start+400*day,Date.parse(exchange.coverage.end+"T23:59:59Z"));
 if(end<=start)return {events:new Map(),sessions:[]};
 const sessions=exchange.schedule(lunar.local(start).date,lunar.local(end).date),events=new Map(angles.map(a=>[a,[]]));
 let lo=start,a=lunar.position(lo)[field],u=a;
 function cross(l,h,target){while(h-l>100){const m=Math.floor((l+h)/2);if(norm(lunar.position(m)[field]-target+180)-180<0)l=m;else h=m;}return h;}
 while(lo<end){
  const hi=Math.min(end,lo+day/4),b=lunar.position(hi)[field],v=u+norm(b-a);
  for(const angle of angles){const d=norm(angle-u);if(d>1e-10&&u+d<=v+1e-10)events.get(angle).push(cross(lo,hi,angle));}
  lo=hi;a=b;u=v;
 }
 return {events,sessions};
}
function project(w,mode,now=new Date(),count=6,prepared){
 if(!w)return [];
 const {events,sessions}=prepared||futureEvents(mode,[...new Set([w.entry,w.exit])],now,count);
 const out=[],exits=events.get(w.exit)||[];
 const session=t=>sessions.find(s=>Date.parse(s.close)>=t);
 for(const t of events.get(w.entry)||[]){
  const x=exits.find(v=>v>t);if(x===undefined)continue;
  const a=session(t),b=session(x);if(!a||!b||a.date>=b.date)continue;
  out.push({entryUTC:new Date(t).toISOString(),exitUTC:new Date(x).toISOString(),entryLocal:lunar.local(t),exitLocal:lunar.local(x),entrySession:a.date,exitSession:b.date,entryClose:lunar.local(Date.parse(a.close)),exitClose:lunar.local(Date.parse(b.close))});
  if(out.length===count)break;
 }
 return out;
}
let active=0;
async function report(input,{now=new Date(),getCandles=market.candles}={}){
 const symbol=String(input?.symbol||"").trim().toUpperCase(),years=Number(input?.years??10),step=Number(input?.step??15),minSamples=Number(input?.minSamples??10),maximumSpan=Number(input?.maximumSpan??359),count=Number(input?.count??6);
 if(!/^[A-Z][A-Z0-9.\-]{0,14}$/.test(symbol)||!Number.isInteger(years)||years<1||years>20||![5,10,15,30,45,90].includes(step)||![10,20,30,50].includes(minSamples)||![90,180,270,330,359].includes(maximumSpan)||![3,6,12].includes(count))throw Error("Invalid report settings.");
 if(active>=3)throw Object.assign(Error("Lunar research server busy; retry shortly."),{status:503});
 active++;
 try{
  const raw=await getCandles(symbol,"Y"+years);
  const today=lunar.local(+now).date,cutoff=dateBefore(today,years),start=cutoff<exchange.coverage.start?exchange.coverage.start:cutoff;
  const schedule=exchange.schedule(start,today).filter(s=>Date.parse(s.close)<=+now),completed=new Set(schedule.map(s=>s.date));
  const bars=raw.map(r=>({date:new Date(r.time*1000).toISOString().slice(0,10),close:Number(r.close)})).filter(r=>completed.has(r.date)&&Number.isFinite(r.close)&&r.close>0).sort((a,b)=>a.date.localeCompare(b.date));
  if(bars.length<2)throw Error("No usable completed daily prices returned.");
  const ss=positions(bars[0].date,bars.at(-1).date),results=[];
  for(const mode of ["phase","zodiac"]){
   const r=study(bars,mode,step,minSamples,{sessions:ss,maximumSpan}),wins=Object.values(r.efficiency).filter(Boolean),angles=[...new Set(wins.flatMap(w=>[w.entry,w.exit]))];
   if(angles.length){const prep=futureEvents(mode,angles,now,count);for(const w of wins)w.upcoming=project(w,mode,now,count,prep);}
   results.push(r);
  }
  const last=ss.at(-1);
  return {symbol,years,provider:raw.provider||"Historical provider",start:bars[0].date,end:bars.at(-1).date,priceCount:bars.length,missingSessions:ss.length-bars.length,requestedStart:start,minSamples,maximumSpan,count,now:now.toISOString(),position:lunar.position(now),lastClose:last,results,warning:"Historical in-sample optimizations are not forecasts. Gross close-to-close price returns exclude fees, borrow costs, slippage and dividends; provider corporate-action adjustments may vary. Holdout results are separately labeled."};
 }finally{active--;}
}
module.exports={report,project,futureEvents};
