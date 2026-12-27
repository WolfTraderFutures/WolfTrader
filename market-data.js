"use strict";
// Server-only connection, matching Stock Analyzer v10.55.
// Hosted data access is opt-in after permission has been confirmed.
const ENDPOINT="https://demo.dxfeed.com/webservice/rest/events.json";
const intervals={"1D":["1d",730],"1W":["1d",1825],"1M":["1d",3650],"15m":["15m",30],"1h":["1h",90]};
for(let y=1;y<=20;y++) intervals["Y"+y]=["1d",Math.ceil(y*365.2425)];
const enabled=()=>process.env.DXFEED_ENABLED==="true";
const cache=new Map(),pending=new Map();let active=0;
const DEFAULTS=Object.freeze({concurrency:10,timeoutSeconds:90,providerTimeoutSeconds:30});
let historicalSettings={...DEFAULTS};
const historicalQueue=[],historicalActive=new Map(),history=[];let serial=0;
const publicError=(message,status=502,code='provider')=>Object.assign(Error(message),{status,publicMessage:message,code});
function validateSettings(v){
 const result={};for(const [key,min,max] of [['concurrency',1,20],['timeoutSeconds',10,180],['providerTimeoutSeconds',1,90]]){
  const n=Number(v[key]);if(!Number.isInteger(n)||n<min||n>max)throw Error(key+' must be an integer from '+min+' to '+max+'.');result[key]=n;
 }
 if(result.providerTimeoutSeconds>=result.timeoutSeconds)throw Error('Provider timeout must be shorter than the server timeout.');
 return result;
}
function applyHistoricalSettings(v){historicalSettings=validateSettings(v);pump();}
function snapshot(){const now=Date.now();return {settings:{...historicalSettings},active:[...historicalActive.values()].map(r=>({...r,durationMs:now-r.at})),queued:historicalQueue.map(j=>({...j.record,durationMs:now-j.record.at})),history:history.slice(0,100),enabled:enabled()};}
function recordDone(record,status,error='',count=0){history.unshift({...record,status,error,count,durationMs:Date.now()-record.at});if(history.length>100)history.pop();}
function pump(){while(historicalQueue.length&&historicalActive.size<historicalSettings.concurrency){
 const j=historicalQueue.shift();clearTimeout(j.timer);
 const r=j.record;historicalActive.set(r.id,r);r.started=Date.now();
 upstream(r.symbol,j.code,j.days,{...historicalSettings}).then(rows=>{saveCache(j.key,rows);recordDone(r,'Success','',rows.length);j.resolve(rows);},e=>{const error=normalizeError(e);recordDone(r,'Error',error.publicMessage);j.reject(error);}).finally(()=>{historicalActive.delete(r.id);pending.delete(j.key);pump();});
}}
function saveCache(key,rows){if(cache.size>=64)cache.delete(cache.keys().next().value);cache.set(key,{at:Date.now(),rows});}
function normalizeError(e){
 if(e.publicMessage)return e;
 if(e.name==='TimeoutError'||e.name==='AbortError')return publicError('Market data request timed out. Try a shorter history or contact the administrator.',504,'timeout');
 if(e instanceof SyntaxError)return publicError('Data provider returned an invalid response.',502,'invalid_response');
 return publicError('Could not connect to the market data provider. Retry shortly.',502,'connection');
}
function* walk(obj){if(Array.isArray(obj)){for(const x of obj)yield* walk(x)}else if(obj&&typeof obj==="object"){yield obj;for(const x of Object.values(obj))yield* walk(x)}}
function parseCandles(payload,code){
 if(payload?.status&&!["OK","SUCCESS"].includes(String(payload.status).toUpperCase()))throw publicError("The data provider reported an unsuccessful request.",502,"provider_status");
 const rows=new Map();
 for(const item of walk(payload)){
  const d=Object.fromEntries(Object.entries(item).map(([k,v])=>[k.toLowerCase(),v]));
  if(!["open","high","low","close"].every(k=>d[k]!=null&&d[k]!==""))continue;
  const raw=d.time??d.eventtime??d.event_time;if(raw==null||raw==="")continue;
  const n=Number(raw);let time=Number.isFinite(n)?Math.floor(Math.abs(n)>1e10?n/1000:n):Math.floor(Date.parse(raw)/1000);
  if(!Number.isFinite(time))continue;if(code==="1d")time=Math.floor(time/86400)*86400;
  const [open,high,low,close]=["open","high","low","close"].map(k=>Number(d[k]));
  if(![open,high,low,close].every(Number.isFinite)||high<Math.max(open,close)||low>Math.min(open,close))continue;
  const v=Number(d.volume);rows.set(time,{time,open,high,low,close,volume:Number.isFinite(v)&&v>=0?v:0});
 }
 if(!rows.size)throw publicError("No usable historical prices returned for this symbol and interval.",404,"no_data");
 return [...rows.values()].sort((a,b)=>a.time-b.time);
}
const fmt=d=>d.toISOString().replace(/[-:]/g,"").replace("T","-").replace(/\.\d+Z$/,"Z");
async function upstream(symbol,code,days,config={timeoutSeconds:25,providerTimeoutSeconds:5}){
 const now=new Date(),start=new Date(now.getTime()-days*86400000);
 const params=new URLSearchParams({event:"Candle",symbol:symbol+"{="+code+",tho=true}",fromTime:fmt(start),toTime:fmt(now),timeout:String(config.providerTimeoutSeconds)});
 const response=await fetch(ENDPOINT+"?"+params,{signal:AbortSignal.timeout(config.timeoutSeconds*1000),redirect:"error",headers:{"User-Agent":"DelayedStockChart/1.0","Accept":"application/json"}});
 if(!response.ok)throw publicError("Market data provider returned HTTP "+response.status+". Check access and symbol availability.",502,"provider_http");
 let parts=[],size=0;for await(const chunk of response.body){size+=chunk.length;if(size>20_000_000)throw publicError("Historical response exceeds size limit. Select a shorter history.",502,"size_limit");parts.push(Buffer.from(chunk))}
 return parseCandles(JSON.parse(Buffer.concat(parts).toString("utf8")),code);
}
async function candles(symbol,interval){
 if(!enabled())throw publicError("Historical data is not enabled.",503,"disabled");
 symbol=String(symbol||"").trim().toUpperCase();
 if(!/^[A-Z0-9.$/^:_+\-]{1,24}$/.test(symbol)||!Object.hasOwn(intervals,interval))throw publicError("Invalid symbol or interval.",400,"invalid");
 const isHistorical=/^Y(?:[1-9]|1[0-9]|20)$/.test(interval);
 const [code,days]=intervals[interval],key=(isHistorical?"historical:":"charts:")+symbol+":"+code+":"+days,existing=cache.get(key);
 const record={id:++serial,symbol,interval,at:Date.now()};
 if(existing&&Date.now()-existing.at<60000){if(isHistorical)recordDone(record,'Cache hit','',existing.rows.length);return existing.rows;}
 if(pending.has(key))return pending.get(key);
 if(isHistorical){
  if(historicalQueue.length>=30){const e=publicError("Historical request queue is full. Retry shortly.",503,"busy");recordDone(record,'Error',e.publicMessage);throw e;}
  let job;const p=new Promise((resolve,reject)=>{job={record,code,days,key,resolve,reject};job.timer=setTimeout(()=>{const i=historicalQueue.indexOf(job);if(i>=0){historicalQueue.splice(i,1);pending.delete(key);const e=publicError("Historical request queue timed out. Retry shortly.",503,"busy");recordDone(record,'Error',e.publicMessage);reject(e);}},30000);historicalQueue.push(job);});
  pending.set(key,p);pump();return p;
 }
 if(active>=2)throw publicError("Market data server is busy. Retry shortly.",503,"busy");
 active++;
 const p=upstream(symbol,code,days).then(rows=>{saveCache(key,rows);return rows}).catch(e=>{throw normalizeError(e)}).finally(()=>{active--;pending.delete(key)});
 pending.set(key,p);return p;
}
module.exports={candles,parseCandles,enabled,DEFAULTS,validateSettings,applyHistoricalSettings,snapshot};
