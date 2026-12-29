"use strict";
const {event,parseXoomar,parseFinnhub,parseSec,parseLicensed,gatherSources}=require("./earnings-calendar");
const {execFile}=require("node:child_process");
const path=require("node:path"),fs=require("node:fs");
const {promisify}=require("node:util");
const runFile=promisify(execFile);
const HOUR=3600000,cache=new Map(),pending=new Map();
const MAX_CACHE=200;
let secNext=0,xoomarNext=0;
function startSlot(name,spacing){
 const now=Date.now(),next=Math.max(now,name==="SEC"?secNext:xoomarNext);
 if(next-now>15000)throw Error("Provider request queue is busy.");
 if(name==="SEC")secNext=next+spacing;else xoomarNext=next+spacing;
 return new Promise(r=>setTimeout(r,next-now));
}
async function json(url,headers={},signal){
 const res=await fetch(url,{headers:{Accept:"application/json",...headers},signal:signal||AbortSignal.timeout(12000)});
 if(!res.ok)throw Error("Provider request failed.");
 const body=await res.text();if(body.length>8*1024*1024)throw Error("Provider response too large.");
 return JSON.parse(body);
}
function cacheProvider(name,symbol,cutoff,worker,refresh){
 const key=JSON.stringify([name,symbol,cutoff]),old=cache.get(key);
 if(!refresh&&old&&Date.now()-old.time<6*HOUR)return Promise.resolve(old.rows);
 if(pending.has(key))return pending.get(key);
 const task=Promise.resolve().then(worker).then(rows=>{if(!Array.isArray(rows))throw Error("Invalid results.");cache.set(key,{time:Date.now(),rows});if(cache.size>MAX_CACHE)cache.delete(cache.keys().next().value);return rows;}).finally(()=>pending.delete(key));
 pending.set(key,task);return task;
}
function licensedProvider(key,label){
 const url=process.env[key+"_URL"];
 if(!url)return null;
 return {name:label,fetch:async(symbol,{today,cutoff})=>{
  const u=new URL(url);if(u.protocol!=="https:")throw Error("Licensed endpoint must use HTTPS.");
  u.searchParams.set("symbol",symbol);u.searchParams.set("from",cutoff);u.searchParams.set("to",today);
  const token=process.env[key+"_TOKEN"];return parseLicensed(await json(u,token?{Authorization:"Bearer "+token}:{}),symbol,label);
 }};
}
function xoomarSource(){
 return {name:"XOOMAR",fetch:async(symbol,{today})=>{
  const token=process.env.XOOMAR_API_KEY;await startSlot("XOOMAR",token?2200:6200);
  const rows=parseXoomar(await json("https://xoomar.com/api/markets/earnings/"+encodeURIComponent(symbol),token?{"X-API-Key":token}:{}),symbol,today);
  if(!rows.length)throw Error("No XOOMAR earnings dates.");
  return rows;
 }};
}
function yahooSource(){
 return {name:"Yahoo Finance (via yfinance)",fetch:async(symbol)=>{
  const local=path.join(__dirname,".earnings-venv",process.platform==="win32"?"Scripts/python.exe":"bin/python");
  const python=process.env.EARNINGS_PYTHON|| (fs.existsSync(local)?local:"python3");
  // No account or market-data secrets are needed by this subprocess.
  const env={};for(const k of ["PATH","HOME","USERPROFILE","SYSTEMROOT","LANG","LC_ALL","TMPDIR","SSL_CERT_FILE","SSL_CERT_DIR","HTTPS_PROXY","HTTP_PROXY","NO_PROXY"])if(process.env[k])env[k]=process.env[k];
  const {stdout}=await runFile(python,[path.join(__dirname,"earnings-yahoo.py"),symbol],{timeout:35000,maxBuffer:1024*1024,env});
  const rows=JSON.parse(stdout.trim().split(/\r?\n/).at(-1));
  if(!Array.isArray(rows)||!rows.length)throw Error("No Yahoo earnings dates.");
  return rows.map(r=>event(r.date,r.timing,"Yahoo Finance (via yfinance)",r.status,r.timestamp,r.eps));
 }};
}
function sources(){
 const providers=[];
 // Subscriber data sources require permission for the intended use.
 if(process.env.EARNINGS_XOOMAR_ENABLED==="true")providers.push(xoomarSource());
 if(process.env.FINNHUB_API_KEY&&process.env.EARNINGS_FINNHUB_ENABLED==="true"){
  providers.push({name:"Finnhub",fetch:async(symbol,{today,cutoff})=>{
   const future=new Date(Date.parse(today)+120*86400000).toISOString().slice(0,10);
   const q=new URLSearchParams({symbol,from:cutoff,to:future});
   return parseFinnhub(await json("https://finnhub.io/api/v1/calendar/earnings?"+q,{"X-Finnhub-Token":process.env.FINNHUB_API_KEY}),symbol,today);
  }});
 }
 const contact=process.env.WOLFTRADER_SEC_CONTACT;
 if(contact&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)){
  providers.push({name:"SEC EDGAR",fetch:async(symbol,{today,cutoff})=>{
   const signal=AbortSignal.timeout(25000),headers={"User-Agent":"WolfTrader Futures "+contact};
   async function get(url){await startSlot("SEC",300);return json(url,headers,signal);}
   const mapping=await get("https://www.sec.gov/files/company_tickers.json");
   const row=Object.values(mapping).find(r=>String(r.ticker).toUpperCase().replace(/\./g,"-")===symbol);
   if(!row)return [];
   const cik=String(row.cik_str).padStart(10,"0");
   if(!/^\d{10}$/.test(cik))throw Error("Invalid SEC mapping.");
   const payload=await get("https://data.sec.gov/submissions/CIK"+cik+".json");
   const filings=payload.filings||{},all=parseSec(filings.recent,cutoff,today);
   for(const archive of filings.files??[]){
    if(archive.filingTo<cutoff||!/^CIK\d+-submissions-\d+\.json$/.test(archive.name))continue;
    all.push(...parseSec(await get("https://data.sec.gov/submissions/"+archive.name),cutoff,today));
   }
   return all;
  }});
 }
 // Admin supplies authorized endpoints in the documented normalized format.
 for(const [key,label] of [["EARNINGS_YAHOO","Yahoo Finance (licensed feed)"],["EARNINGS_NASDAQ","Nasdaq (licensed feed)"],["EARNINGS_IR","Verified company IR"]]){
  const p=licensedProvider(key,label);if(p)providers.push(p);
 }
 return providers;
}
// Mirror desktop v10.55: Yahoo first, XOOMAR when timed historical coverage
// is sparse or the next release is missing. Personal research is admin-only.
// Licensed providers remain available to authorized subscriber groups as before.
async function earningsEvents(symbol,options,{configured=sources(),desktopYahoo=yahooSource(),desktopXoomar=xoomarSource()}={}){
 const wrap=src=>({name:src.name,fetch:(s,ctx)=>cacheProvider(src.name,s,ctx.cutoff,()=>src.fetch(s,ctx),options.refresh)});
 const p=configured.map(wrap);
 if(options.allowDesktopSources===true){
  const yahoo=wrap(desktopYahoo),ctx={today:options.today,cutoff:options.cutoff};
  let rows=[],failure;
  try{rows=await yahoo.fetch(symbol.replace(/\./g,"-"),ctx);}catch(e){failure=e;}
  p.push({name:yahoo.name,fetch:async()=>{if(failure)throw failure;return rows;}});
  const timed=rows.filter(r=>r.status==="reported"&&r.timing!=="unknown"&&r.date>=options.cutoff).length;
  const upcoming=rows.some(r=>["scheduled","estimated"].includes(r.status)&&r.date>=options.today);
  if((timed<(options.years||1)*3||!upcoming)&&!p.some(src=>src.name===desktopXoomar.name))p.push(wrap(desktopXoomar));
 }
 const out=await gatherSources(symbol,p,options);
 if(!p.length)out.notes.push({provider:"Automatic sources",status:"No permitted provider configured; import a verified earnings-date CSV or ask the administrator to enable a licensed source.",count:0});
 return out;
}
module.exports={earningsEvents,sources};
