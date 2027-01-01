"use strict";
const lunar=require("./lunar-engine"),exchange=require("./exchange-sessions"),market=require("./market-data"),{study}=require("./lunar-cycle-study");
const csv=require("./lunar-cycle-csv"),{compareCycles}=require("./lunar-cycle-reconcile");
const {Worker,isMainThread,workerData,parentPort}=require("node:worker_threads");
const norm=x=>((x%360)+360)%360,day=86400000;
const shift=(d,n)=>new Date(Date.parse(d)+n*day).toISOString().slice(0,10);
const dateBefore=(date,years)=>{const [y,m,d]=date.split("-").map(Number);return new Date(Date.UTC(y-years,m-1,Math.min(d,new Date(Date.UTC(y-years,m,0)).getUTCDate()))).toISOString().slice(0,10);};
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
  out.push({entryUTC:new Date(t).toISOString(),exitUTC:new Date(x).toISOString(),entryLocal:lunar.local(t),exitLocal:lunar.local(x),entrySession:a.date,exitSession:b.date,entryClose:lunar.local(Date.parse(a.close)),exitClose:lunar.local(Date.parse(b.close)),entryCloseUTC:a.close,exitCloseUTC:b.close});
  if(out.length===count)break;
 }
 return out;
}
const VERSION="1.9.0",LIMIT=120000;
let active=false,worker=null,sequence=0;
const priceCache=new Map(),reportCache=new Map();
function remember(cache,key,value,max){if(cache.size>=max)cache.delete(cache.keys().next().value);cache.set(key,value);}
function settingsFor(input,now){
 const symbol=String(input?.symbol||"").trim().toUpperCase(),years=Number(input?.years??10),step=Number(input?.step??15),minSamples=Number(input?.minSamples??10),maximumSpan=Number(input?.maximumSpan??359),count=Number(input?.count??6),maxHolding=input?.maxHolding==="full"?Infinity:Number(input?.maxHolding??5),maxProfitHolding=input?.maxProfitHolding==="full"?Infinity:Number(input?.maxProfitHolding??5),topCount=Number(input?.topCount??2);
 const isCSV=input?.source==="csv";
 if(!(isCSV?/^[A-Z0-9@.$/^:_+=#&() -]{1,64}$/.test(symbol)&&/[A-Z0-9]/.test(symbol):/^[A-Z][A-Z0-9.\-]{0,14}$/.test(symbol))||!Number.isInteger(years)||years<1||years>20||![5,10,15,30,45,90].includes(step)||![10,20,30,50].includes(minSamples)||![90,180,270,330,359].includes(maximumSpan)||![3,6,12].includes(count)||!(maxHolding===Infinity||Number.isInteger(maxHolding)&&maxHolding>=1&&maxHolding<=30)||!(maxProfitHolding===Infinity||Number.isInteger(maxProfitHolding)&&maxProfitHolding>=1&&maxProfitHolding<=30)||![1,2,3,5].includes(topCount))throw Error("Invalid report settings.");
 return {symbol,years,step,minSamples,maximumSpan,count,maxHolding,maxProfitHolding,topCount,now,isCSV};
}
function fetchBounded(fn,signal){
 return new Promise((resolve,reject)=>{
  let settled=false;const done=(err,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener("abort",cancel);err?reject(err):resolve(value);};
  const cancel=()=>done(aborted()),timer=setTimeout(()=>done(busy("Price history request timed out. Retry shortly.")),90000);
  if(signal?.aborted){cancel();return;}signal?.addEventListener("abort",cancel,{once:true});
  Promise.resolve().then(fn).then(v=>done(null,v),done);
 });
}
function busy(message){return Object.assign(Error(message),{status:503});}
function aborted(){return Object.assign(Error("Analysis cancelled."),{name:"AbortError",status:499});}
function stopWorker(w){if(worker===w)worker=null;w.terminate().catch(()=>{});}
function runWorker(payload,progress,signal){
 if(signal?.aborted)return Promise.reject(aborted());
 if(!worker){worker=new Worker(__filename,{workerData:{kind:"lunar-report"},resourceLimits:{maxOldGenerationSizeMb:192,maxYoungGenerationSizeMb:32}});worker.unref();}
 const w=worker,id=++sequence;
 w.ref();
 return new Promise((resolve,reject)=>{
  let settled=false;const done=(err,result,terminate=false)=>{if(settled)return;settled=true;clearTimeout(timer);w.off("message",message);w.off("error",error);w.off("exit",exit);signal?.removeEventListener("abort",cancel);if(terminate)stopWorker(w);else w.unref();err?reject(err):resolve(result);};
  const message=msg=>{if(msg.id!==id)return;if(msg.progress)progress(msg.progress);else if(msg.error)done(Error(msg.error));else done(null,msg.result);};
  const error=e=>done(e,undefined,true),exit=code=>done(Error("Lunar analysis worker stopped ("+code+")."),undefined,true),cancel=()=>done(aborted(),undefined,true);
  const timer=setTimeout(()=>done(busy("Analysis exceeded 120 seconds. Try a shorter history or coarser resolution."),undefined,true),LIMIT);
  w.on("message",message);w.once("error",error);w.once("exit",exit);signal?.addEventListener("abort",cancel,{once:true});
  try{w.postMessage({id,...payload});}catch(e){done(e,undefined,true);}
 });
}
async function report(input,{now=new Date(),getCandles=market.candles,onProgress=()=>{},signal}={}){
 const s=settingsFor(input,now),emit=(stage,percent,extra={})=>onProgress({stage,percent,...extra});
 if(signal?.aborted)throw aborted();
 const useCache=!s.isCSV&&getCandles===market.candles,dayKey=lunar.local(+now).date,lastSession=useCache?exchange.schedule(shift(dayKey,-10),dayKey).filter(x=>Date.parse(x.close)<=+now).at(-1)?.date:null,cacheKey=JSON.stringify([VERSION,s.symbol,s.years,s.step,s.minSamples,s.maximumSpan,s.count,s.maxHolding,s.maxProfitHolding,s.topCount,lastSession,Math.floor(+now/300000)]);
 if(useCache&&reportCache.has(cacheKey)){emit("Cached report",100,{cached:true});return reportCache.get(cacheKey);}
 if(active)throw busy("Another lunar analysis is running. Please retry shortly.");
 active=true;
 try{
  let raw=null,providerName=null;
  if(!s.isCSV){
   emit("Loading price history",5);
   const pk=[s.symbol,s.years,lastSession].join("|"),hit=useCache&&priceCache.get(pk);
   if(hit&&Date.now()-hit.loaded<15*60000){
    raw=hit.raw;providerName=hit.provider;emit("Using cached price history",15,{cached:true});
   }else{
    // One fetch per analysis, never one fetch per candidate or model.
    raw=await fetchBounded(()=>getCandles(s.symbol,"Y"+s.years),signal);providerName=raw.provider||"Historical provider";
    if(useCache)remember(priceCache,pk,{raw,provider:providerName,loaded:Date.now()},12);
    emit("Price history loaded",15);
   }
  }else emit("Validating uploaded prices",5);
  if(signal?.aborted)throw aborted();
  const result=await runWorker({input:s.isCSV?input:null,settings:s,raw,providerName},onProgress,signal);
  if(useCache)remember(reportCache,cacheKey,result,4);
  emit("Report complete",100);return result;
 }finally{active=false;}
}
// The worker owns ephemeris caches; the web thread never evaluates candidate windows.
function addSessionIndices(timeline,daily,zone){
 let last=null,index=-1;const f=zone==="UTC"?null:new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
 for(const b of timeline){const d=daily||!f?new Date(b.time).toISOString().slice(0,10):f.format(b.time);if(d!==last){index++;last=d;}b.sessionIndex=index;}
 return timeline;
}
function calculate(input,s,raw,providerName,progress){
 const {symbol,years,step,minSamples,maximumSpan,count,now,maxHolding,maxProfitHolding,topCount,isCSV}=s;
 let info,timeline,meta;
 if(isCSV){
  info=csv.parseUpload(input.csv,input,now);timeline=info.timeline;
  meta={source:"csv",provider:"Uploaded CSV",sourceZone:info.zone,session:info.session,interval:info.interval,holdingUnit:"bars",start:new Date(info.bars[0].time).toISOString(),end:new Date(info.bars.at(-1).time).toISOString(),priceCount:info.bars.length,missingSessions:info.session==="nyse"?info.missing:null,gapCount:info.gaps,futureExcluded:info.futureExcluded,requestedStart:info.requested,lastClose:null};
 }else{
  const today=lunar.local(+now).date,cutoff=dateBefore(today,years),start=cutoff<exchange.coverage.start?exchange.coverage.start:cutoff;
  const schedule=exchange.schedule(start,today).filter(s=>Date.parse(s.close)<=+now),completed=new Set(schedule.map(s=>s.date));
  const prices=new Map(raw.map(r=>[new Date(r.time*1000).toISOString().slice(0,10),Number(r.close)]).filter(([date,close])=>completed.has(date)&&Number.isFinite(close)&&close>0));
  const dates=[...prices.keys()].sort();if(dates.length<2)throw Error("No usable completed daily prices returned.");
  const ss=schedule.filter(x=>x.date>=dates[0]&&x.date<=dates.at(-1));timeline=ss.map(x=>({time:Date.parse(x.close),close:prices.get(x.date)}));
  info={session:"nyse",daily:true,minutes:1440,zone:"UTC"};
  meta={source:"provider",provider:providerName,holdingUnit:"sessions",start:dates[0],end:dates.at(-1),priceCount:prices.size,missingSessions:ss.length-prices.size,requestedStart:start,lastClose:{...ss.at(-1),...lunar.position(ss.at(-1).close)}};
 }
 addSessionIndices(timeline,info.daily,info.session==="nyse"?"UTC":info.zone);
 progress({stage:"Prices prepared; calculating true lunar phase boundaries",percent:22});
 const start=Math.min(timeline[0].time-40*day,+now-70*day),end=Math.max(timeline.at(-1).time,+now+400*day);
 const bounds=[],results=[],timing=info.daily&&info.session==="nyse"?"session":"prior";
 if(info.session==="nyse")info.futureGrid=addSessionIndices(csv.barSchedule(+now-70*day,Math.min(end,Date.parse(exchange.coverage.end+"T23:59:59Z")),info.minutes,info.daily).map(time=>({time})),info.daily,"UTC");
 for(const [i,mode] of ["phase","zodiac"].entries()){
  progress({stage:"Calculating "+(mode==="phase"?"true lunar phase":"zodiac")+" boundaries",percent:22+i*27});
  const eventList=csv.cachedEvents(start,end,mode,step);bounds.push(eventList);
  progress({stage:"Ranking "+(mode==="phase"?"true lunar phase":"zodiac")+" trading windows",percent:35+i*27});
  const mapped=csv.mapCycles(timeline,mode,step,{eventList,timing});
  const r=study(null,mode,step,minSamples,{mapped,maximumSpan,maxHolding,maxProfitHolding,topCount});
  const future=eventList.filter(e=>e.time>=+now-70*day);
  for(const w of [...Object.values(r.efficiency).filter(Boolean),...Object.values(r.opportunities).flat()]){w.upcoming=csv.upcoming(w,mode,step,now,count,info,future);w.recent=csv.recent(w,step,timeline,eventList,now,timing,mapped.missing);}
  r.futureBoundaries=future.map(({angle,time})=>({angle,time}));results.push(r);
 }
 progress({stage:"Comparing the two cycles on a common holdout",percent:80});
 const comparison=compareCycles(timeline,results,{step,minSamples,maximumSpan,maxHolding,maxProfitHolding,boundaries:bounds,timing,enforceHolding:true});
 progress({stage:"Preparing charts, trade dates and exports",percent:95});
 const warning="Historical results are not forecasts. Gross returns exclude fees, borrow, slippage and dividends. Same-close windows cannot be traded. Daily NYSE uses crossing-date close or preceding close on nontrading dates; other imports use prior eligible bars. "+(isCSV&&info.session==="observed"?"Observed bars only: gaps over seven days invalidate affected cycles; future trade closes are unverified. ":"")+"Holdout results are separately labeled.";
 return {version:VERSION,symbol,years,...meta,step,minSamples,maximumSpan,count,maxHolding:Number.isFinite(maxHolding)?maxHolding:null,maxProfitHolding:Number.isFinite(maxProfitHolding)?maxProfitHolding:null,topCount,executionTiming:timing==="session"?"Trading-date close / prior close on closures":"Prior eligible bar close",now:now.toISOString(),position:lunar.position(now),results,comparison,warning};
}
if(!isMainThread&&workerData?.kind==="lunar-report")parentPort.on("message",({id,input,settings,raw,providerName})=>{
 try{parentPort.postMessage({id,result:calculate(input,settings,raw,providerName,progress=>parentPort.postMessage({id,progress}))});}
 catch(e){parentPort.postMessage({id,error:e.message||"Lunar analysis failed."});}
});
module.exports={report,project,futureEvents,inspectCSV:csv.inspect};
