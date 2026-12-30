"use strict";
const lunar=require("./lunar-engine"), exchange=require("./exchange-sessions"), market=require("./market-data"), {study}=require("./lunar-cycle-study");
const norm=x=>((x%360)+360)%360, day=86400000;
function project(window,mode,now=new Date(),count=6){
 if(!window)return [];
 const field=mode==="phase"?"phaseAngle":"longitude";
 const start=+now,end=start+250*day;
 const sessions=exchange.schedule(lunar.local(start).date,lunar.local(end).date);
 const out=[];let entry=null,lo=start,a=lunar.position(lo)[field],u=a;
 const crossing=(l,h,target)=>{while(h-l>1000){const m=Math.floor((l+h)/2);if(norm(lunar.position(m)[field]-target+180)-180<0)l=m;else h=m;}return h;};
 const session=t=>sessions.find(s=>Date.parse(s.close)>=t);
 while(lo<end&&out.length<count){
  const hi=Math.min(end,lo+day/4),b=lunar.position(hi)[field],v=u+norm(b-a);
  for(const [target,kind] of [[window.entry,"entry"],[window.exit,"exit"]].sort((x,y)=>norm(x[0]-u)-norm(y[0]-u))){
   const d=norm(target-u);if(d===0||u+d>v)continue;
   const t=crossing(lo,hi,target);
   if(kind==="entry")entry=t;
   else if(entry!==null){const e=session(entry),x=session(t);if(e&&x&&e.date<x.date)out.push({entryUTC:new Date(entry).toISOString(),exitUTC:new Date(t).toISOString(),entryLocal:lunar.local(entry),exitLocal:lunar.local(t),entrySession:e.date,exitSession:x.date});entry=null;}
  }
  lo=hi;a=b;u=v;
 }
 return out;
}
async function report(input,now=new Date()){
 const symbol=String(input.symbol||"").trim().toUpperCase(),years=Number(input.years||10),step=Number(input.step||15);
 if(!/^[A-Z][A-Z0-9.\-]{0,14}$/.test(symbol)||!Number.isInteger(years)||years<1||years>20||![5,10,15,30,45,90].includes(step))throw Error("Invalid report settings");
 const raw=await market.candles(symbol,"Y"+years);
 const today=lunar.local(+now).date,cutoff=new Date(+now-years*365.25*day).toISOString().slice(0,10);
 const start=cutoff<exchange.coverage.start?exchange.coverage.start:cutoff;
 const completed=new Set(exchange.schedule(start,today).filter(s=>Date.parse(s.close)<=+now).map(s=>s.date));
 const bars=raw.map(r=>({date:new Date(r.time*1000).toISOString().slice(0,10),close:r.close})).filter(r=>completed.has(r.date)).sort((a,b)=>a.date.localeCompare(b.date));
 const results=["phase","zodiac"].map(mode=>{const r=study(bars,mode,step,10);for(const w of Object.values(r.efficiency))if(w)w.upcoming=project(w,mode,now);return r;});
 return {symbol,years,provider:raw.provider||"Historical provider",start:bars[0].date,end:bars.at(-1).date,results,warning:"In-sample historical optimization; excludes fees and slippage. Provider price adjustments may vary."};
}
module.exports={report,project};
