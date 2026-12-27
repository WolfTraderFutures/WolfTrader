"use strict";
// Server-only connection, matching Stock Analyzer v10.55.
// Hosted data access is opt-in after permission has been confirmed.
const ENDPOINT="https://demo.dxfeed.com/webservice/rest/events.json";
const NASDAQ_ENDPOINT="https://api.nasdaq.com/api/quote/";
const intervals={"1D":["1d",730],"1W":["1d",1825],"1M":["1d",3650],"15m":["15m",30],"1h":["1h",90]};
for(let y=1;y<=20;y++) intervals["Y"+y]=["1d",Math.ceil(y*365.2425)];
const dxEnabled=()=>process.env.DXFEED_ENABLED==="true";
// Independent permission gate: enable only with authorization for hosted data use.
const yahooEnabled=()=>process.env.YAHOO_FINANCE_ENABLED==="true";
const nasdaqEnabled=()=>process.env.NASDAQ_HISTORY_ENABLED==="true";
const enabled=()=>nasdaqEnabled()||dxEnabled()||yahooEnabled();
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
 upstream(r.symbol,j.code,j.days,{...historicalSettings},2).then(rows=>{saveCache(j.key,rows);recordDone(r,rows.fallbackReason?'Fallback success':'Success',rows.fallbackReason||'',rows.length);j.resolve(rows);},e=>{const error=normalizeError(e);recordDone(r,'Error',error.publicMessage);j.reject(error);}).finally(()=>{historicalActive.delete(r.id);pending.delete(j.key);pump();});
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
async function requestJSON(url,timeoutMs,provider){
 const response=await fetch(url,{signal:AbortSignal.timeout(Math.max(1,Math.floor(timeoutMs))),redirect:"error",headers:{"User-Agent":"DelayedStockChart/1.0","Accept":"application/json"}});
 if(!response.ok)throw publicError(provider+" returned HTTP "+response.status+". Check access and symbol availability.",502,"provider_http");
 let parts=[],size=0;for await(const chunk of response.body){size+=chunk.length;if(size>20_000_000)throw publicError("Historical response exceeds size limit. Select a shorter history.",502,"size_limit");parts.push(Buffer.from(chunk))}
 return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
async function dxUpstream(symbol,code,days,timeoutMs,providerTimeoutSeconds){
 const now=new Date(),start=new Date(now.getTime()-days*86400000);
 const params=new URLSearchParams({event:"Candle",symbol:symbol+"{="+code+",tho=true}",fromTime:fmt(start),toTime:fmt(now),timeout:String(providerTimeoutSeconds)});
 return parseCandles(await requestJSON(ENDPOINT+"?"+params,timeoutMs,"Market data provider"),code);
}
function parseYahooCandles(payload,code){
 const chart=payload?.chart;
 if(chart?.error){const type=String(chart.error.code||"").toLowerCase();throw publicError(type.includes("not found")?"No usable historical prices returned for this symbol and interval.":"Fallback data provider reported an unsuccessful request.",type.includes("not found")?404:502,type.includes("not found")?"no_data":"provider_status");}
 const result=chart?.result?.[0],timestamps=result?.timestamp,quote=result?.indicators?.quote?.[0];
 if(!Array.isArray(timestamps)||!quote)throw publicError("No usable historical prices returned for this symbol and interval.",404,"no_data");
 const rows=new Map();
 timestamps.forEach((raw,i)=>{
  if(raw==null||raw===""||!Number.isFinite(Number(raw)))return;
  const values=["open","high","low","close"].map(key=>quote[key]?.[i]);
  if(values.some(v=>v==null||v===""))return;
  const [open,high,low,close]=values.map(Number);
  if(![open,high,low,close].every(Number.isFinite)||high<Math.max(open,close)||low>Math.min(open,close))return;
  let time=Math.floor(Number(raw));if(code==="1d")time=Math.floor(time/86400)*86400;
  const v=Number(quote.volume?.[i]);rows.set(time,{time,open,high,low,close,volume:Number.isFinite(v)&&v>=0?v:0});
 });
 if(!rows.size)throw publicError("No usable historical prices returned for this symbol and interval.",404,"no_data");
 return [...rows.values()].sort((a,b)=>a.time-b.time);
}
function parseNasdaqCandles(payload){
 const table=payload?.data?.tradesTable, input=table?.rows;
 if(!Array.isArray(input)||!input.length)throw publicError("Nasdaq returned no historical prices for this symbol.",404,"no_data");
 const rows=new Map(),number=value=>value==null||String(value).trim()===""?NaN:Number(String(value).replace(/[$,]/g,""));
 for(const row of input){
  const match=String(row.date||"").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!match)continue;
  const date=match[3]+"-"+match[1]+"-"+match[2],ms=Date.parse(date+"T00:00:00Z");
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)continue;
  const [open,high,low,close]=["open","high","low","close"].map(k=>number(row[k]));
  if(![open,high,low,close].every(Number.isFinite)||high<Math.max(open,close)||low>Math.min(open,close))continue;
  const time=ms/1000,v=number(row.volume);rows.set(time,{time,open,high,low,close,volume:Number.isFinite(v)&&v>=0?v:0});
 }
 if(!rows.size)throw publicError("Nasdaq returned no usable daily prices.",404,"no_data");
 return [...rows.values()].sort((a,b)=>a.time-b.time);
}
async function nasdaqUpstream(symbol,days,timeoutMs){
 const now=new Date(),start=new Date(now.getTime()-Math.min(days,3653)*86400000),date=d=>d.toISOString().slice(0,10);
 const decade=new Date(now);decade.setUTCFullYear(decade.getUTCFullYear()-10);
 const from=date(start<decade?decade:start),to=date(now),deadline=Date.now()+timeoutMs;
 // Nasdaq's public daily quote-history service offers up to 10 years.
 // Try ETF assetclass if the stock lookup has no rows.
 let last;
 for(const assetclass of ["stocks","etf"]){
  const remaining=deadline-Date.now();if(remaining<=0)throw publicError("Nasdaq history request timed out.",504,"timeout");
  try{
   const q=new URLSearchParams({assetclass,fromdate:from,todate:to,limit:"5000"});
   return parseNasdaqCandles(await requestJSON(NASDAQ_ENDPOINT+encodeURIComponent(symbol)+"/historical?"+q,remaining,"Nasdaq"));
  }catch(e){last=normalizeError(e);if(last.code!=="no_data")throw last;}
 }
 throw last;
}
async function yahooUpstream(symbol,code,days,timeoutMs){
 // Desktop v10.55 uses the raw quote OHLC arrays, not adjusted close.
 // Preserve UTC session dates for daily bars; intraday Unix timestamps stay UTC.
 const range=Math.min(days,{"15m":60,"1h":730,"1d":18250}[code]);
 const now=Math.floor(Date.now()/1000),params=new URLSearchParams({period1:String(now-range*86400),period2:String(now),interval:code==="1h"?"60m":code,includePrePost:"false",events:"div,splits"});
 let yahooSymbol=symbol; // Provider-specific ticker names are not silently remapped.
 return parseYahooCandles(await requestJSON("https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(yahooSymbol)+"?"+params,timeoutMs,"Fallback data provider"),code);
}
function identified(rows,provider,fallbackReason=""){
 Object.defineProperties(rows,{provider:{value:provider},fallbackReason:{value:fallbackReason}});return rows;
}
async function upstream(symbol,code,days,config={timeoutSeconds:25,providerTimeoutSeconds:5},minimum=1){
 const budget=config.timeoutSeconds*1000,deadline=Date.now()+budget,allowYahoo=yahooEnabled();
 let primaryError;
 if(code==="1d"&&nasdaqEnabled()){
  const reserve=dxEnabled()?Math.min(20000,Math.floor(budget/2)):0;
  try{
   const rows=await nasdaqUpstream(symbol,days,Math.min(20000,budget-reserve));
   if(rows.length<minimum)throw publicError("Insufficient Nasdaq historical prices.",404,"no_data");
   return identified(rows,"Nasdaq");
  }catch(e){primaryError=normalizeError(e);if(!dxEnabled()&&!allowYahoo)throw primaryError;}
 }
 if(dxEnabled()){
  // Reserve time for the secondary provider without extending the configured total timeout.
  const reserved=allowYahoo?Math.min(12000,Math.floor(budget/3)):0;
  const dxBudget=deadline-Date.now()-reserved;
  try{
   const rows=await dxUpstream(symbol,code,days,dxBudget,Math.max(1,Math.min(config.providerTimeoutSeconds,Math.floor(dxBudget/1000)-1)));
   if(rows.length<minimum)throw publicError("Insufficient historical prices.",404,"no_data");
   return identified(rows,"dxFeed",primaryError?.publicMessage||"");
  }catch(e){const dxError=normalizeError(e);if(primaryError)primaryError=publicError("Nasdaq: "+primaryError.publicMessage+" dxFeed: "+dxError.publicMessage,dxError.status,dxError.code);else primaryError=dxError;if(!allowYahoo)throw primaryError;}
 }
 if(allowYahoo){
  try{
   const remaining=deadline-Date.now();if(remaining<=0)throw publicError("Market data request timed out.",504,"timeout");
   const rows=await yahooUpstream(symbol,code,days,Math.min(12000,remaining));
   if(rows.length<minimum)throw publicError("Insufficient historical prices.",404,"no_data");
   return identified(rows,"Yahoo Finance",primaryError?.publicMessage||"");
  }catch(e){
   const secondary=normalizeError(e);
   if(!primaryError)throw secondary;
   // Preserve shorter-history retries if either provider genuinely returned insufficient data.
   const retry=["no_data","size_limit"].includes(secondary.code)?secondary:primaryError;
   throw publicError("Primary: "+primaryError.publicMessage+" Fallback: "+secondary.publicMessage,retry.status,retry.code);
  }
 }
 throw publicError("Historical data is not enabled.",503,"disabled");
}
async function candles(symbol,interval){
 if(!enabled())throw publicError("Historical data is not enabled.",503,"disabled");
 symbol=String(symbol||"").trim().toUpperCase();
 if(!/^[A-Z0-9.$/^:_+=@\-]{1,24}$/.test(symbol)||!Object.hasOwn(intervals,interval))throw publicError("Invalid symbol or interval.",400,"invalid");
 const isHistorical=/^Y(?:[1-9]|1[0-9]|20)$/.test(interval);
 const [code,days]=intervals[interval];
 if(code!=="1d"&&!dxEnabled()&&!yahooEnabled())throw publicError("Intraday data is not enabled.",503,"disabled");
 const key=(isHistorical?"historical:":"charts:")+symbol+":"+code+":"+days,existing=cache.get(key);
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
module.exports={candles,parseCandles,parseYahooCandles,parseNasdaqCandles,enabled,DEFAULTS,validateSettings,applyHistoricalSettings,snapshot};
