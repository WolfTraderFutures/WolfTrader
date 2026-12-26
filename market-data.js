"use strict";
// Server-only connection, matching Stock Analyzer v10.55.
// Hosted data access is opt-in after permission has been confirmed.
const ENDPOINT="https://demo.dxfeed.com/webservice/rest/events.json";
const intervals={"1D":["1d",730],"1W":["1d",1825],"1M":["1d",3650],"15m":["15m",30],"1h":["1h",90]};
for(let y=1;y<=20;y++) intervals["Y"+y]=["1d",Math.ceil(y*365.2425)];
const enabled=()=>process.env.DXFEED_ENABLED==="true";
const cache=new Map(),pending=new Map();let active=0;
function* walk(obj){if(Array.isArray(obj)){for(const x of obj)yield* walk(x)}else if(obj&&typeof obj==="object"){yield obj;for(const x of Object.values(obj))yield* walk(x)}}
function parseCandles(payload,code){
 if(payload?.status&&!["OK","SUCCESS"].includes(String(payload.status).toUpperCase()))throw Error("The data provider reported an unsuccessful request.");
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
 if(!rows.size)throw Error("No usable historical candles returned for this symbol and interval.");
 return [...rows.values()].sort((a,b)=>a.time-b.time);
}
const fmt=d=>d.toISOString().replace(/[-:]/g,"").replace("T","-").replace(/\.\d+Z$/,"Z");
async function upstream(symbol,code,days){
 const now=new Date(),start=new Date(now.getTime()-days*86400000);
 const params=new URLSearchParams({event:"Candle",symbol:symbol+"{="+code+",tho=true}",fromTime:fmt(start),toTime:fmt(now),timeout:"5"});
 const response=await fetch(ENDPOINT+"?"+params,{signal:AbortSignal.timeout(25000),redirect:"error",headers:{"User-Agent":"DelayedStockChart/1.0","Accept":"application/json"}});
 if(!response.ok)throw Error("Market data provider returned HTTP "+response.status+". Check access and symbol availability.");
 let parts=[],size=0;for await(const chunk of response.body){size+=chunk.length;if(size>20_000_000)throw Error("Historical response exceeds size limit.");parts.push(Buffer.from(chunk))}
 return parseCandles(JSON.parse(Buffer.concat(parts).toString("utf8")),code);
}
async function candles(symbol,interval){
 if(!enabled())throw Object.assign(Error("Historical data is not enabled."),{status:503});
 symbol=String(symbol||"").trim().toUpperCase();
 if(!/^[A-Z0-9.$/^:_+\-]{1,24}$/.test(symbol)||!Object.hasOwn(intervals,interval))throw Object.assign(Error("Invalid symbol or interval."),{status:400});
 const [code,days]=intervals[interval],key=symbol+":"+code+":"+days,existing=cache.get(key);
 if(existing&&Date.now()-existing.at<60000)return existing.rows;
 if(pending.has(key))return pending.get(key);
 if(active>=2)throw Object.assign(Error("Market data server is busy. Retry shortly."),{status:503});
 active++;
 const p=upstream(symbol,code,days).then(rows=>{if(cache.size>=64)cache.delete(cache.keys().next().value);cache.set(key,{at:Date.now(),rows});return rows}).finally(()=>{active--;pending.delete(key)});
 pending.set(key,p);return p;
}
module.exports={candles,parseCandles,enabled};
