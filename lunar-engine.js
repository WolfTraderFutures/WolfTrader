"use strict";
// WolfTrader Lunar Engine V1.0.0 — shared by calendar and future trading research.
// Tropical, geocentric, ecliptic-of-date positions; all event instants internally UTC.
const A = require("./astronomy.cjs");
const VERSION="1.0.0", DAY=86400000, STEP=DAY/4, EASTERN="America/New_York";
const SIGNS=["Aries","Taurus","Gemini","Cancer","Leo","Virgo","Libra","Scorpio","Sagittarius","Capricorn","Aquarius","Pisces"];
const GLYPHS=Array.from("♈♉♊♋♌♍♎♏♐♑♒♓");
const PHASES=["New Moon","First Quarter","Full Moon","Third Quarter"];
const norm=x=>((x%360)+360)%360;
const formatters=new Map();
function formatter(zone){
 if(typeof zone!=="string"||zone.length>80)throw Error("Invalid time zone.");
 if(!formatters.has(zone)){const f=new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZoneName:"short"});if(formatters.size>=100)formatters.clear();formatters.set(zone,f);}
 return formatters.get(zone);
}
function local(t,zone=EASTERN){
 const p=Object.fromEntries(formatter(zone).formatToParts(new Date(t)).map(p=>[p.type,p.value]));
 const h=Number(p.hour),date=p.year+"-"+p.month+"-"+p.day;
 return {date,time:(h%12||12)+":"+p.minute+":"+p.second+" "+(h<12?"AM":"PM"),zone:p.timeZoneName,clock:p.hour+":"+p.minute+":"+p.second};
}
function parseDate(d){
 if(typeof d!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error("Invalid date.");
 const t=Date.parse(d+"T00:00:00Z");if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==d)throw Error("Invalid date.");return t;
}
const isoDate=t=>new Date(t).toISOString().slice(0,10);
function atLocal(d,hour=12,zone=EASTERN){
 const wanted=parseDate(d)+hour*3600000;let t=wanted;
 for(let i=0;i<5;i++){const p=local(t,zone),actual=parseDate(p.date)+Number(p.clock.slice(0,2))*3600000+Number(p.clock.slice(3,5))*60000+Number(p.clock.slice(6))*1000;const delta=wanted-actual;if(!delta)return t;t+=delta;}
 throw Error("Local time not available in this time zone.");
}
function zodiac(longitude){
 const lon=norm(longitude),index=Math.floor(lon/30);return {longitude:lon,sign:SIGNS[index],glyph:GLYPHS[index],signIndex:index,degree:lon-index*30};
}
function position(t){
 const date=new Date(t);if(!Number.isFinite(+date))throw Error("Invalid instant.");
 const moon=A.EclipticGeoMoon(date).lon,sun=A.SunPosition(date).elon;
 return {utc:date.toISOString(),...zodiac(moon),sunLongitude:norm(sun),phaseAngle:norm(moon-sun)};
}
function root(lo,hi,field,target){
 const delta=t=>norm(position(t)[field]-target+180)-180;
 while(hi-lo>20){const m=Math.floor((lo+hi)/2);if(delta(m)<0)lo=m;else hi=m;}
 return Math.round((lo+hi)/2);
}
function crossings(start,end){
 const events=[];let lo=start,p=position(lo);
 while(lo<end){const hi=Math.min(end,lo+STEP),q=position(hi);
  for(const [field,step,type] of [["longitude",30,"Ingress"],["phaseAngle",90,"Phase"]]){
   const a=p[field],endAngle=a+norm(q[field]-a);
   for(let boundary=(Math.floor(a/step)+1)*step;boundary<=endAngle;boundary+=step){
    const angle=norm(boundary),t=root(lo,hi,field,angle),pos=position(t);
    if(type==="Ingress"){const z=zodiac(angle);events.push({...pos,...z,type,name:z.sign,angle,utc:new Date(t).toISOString()});}
    else events.push({...pos,type,name:PHASES[Math.round(angle/90)],angle,phaseIndex:Math.round(angle/90)});
   }
  }
  lo=hi;p=q;
 }
 return events;
}
function eclipses(start,end){
 const out=[];
 for(const [kind,search,next] of [["Solar",A.SearchGlobalSolarEclipse,A.NextGlobalSolarEclipse],["Lunar",A.SearchLunarEclipse,A.NextLunarEclipse]]){
  // Start one day before requested interval so an eclipse close to midnight is not missed.
  let e=search(new Date(start-DAY));let guard=0;
  while(+e.peak.date<end&&guard++<100){if(+e.peak.date>=start){const subtype=e.kind[0].toUpperCase()+e.kind.slice(1);out.push({...position(e.peak.date),type:"Eclipse",name:kind+" Eclipse",subtype,angle:null,maximum:true});}e=next(e.peak);}
 }
 return out;
}
const cache=new Map();
function calendar(start,end,zone=EASTERN){
 const s=parseDate(start),e=parseDate(end);formatter(zone);
 if(start<"1900-01-01"||end>"2050-12-31"||e<s||e-s>=366*DAY)throw Error("Choose up to 366 days between 1900 and 2050.");
 const key=start+"|"+end+"|"+zone;if(cache.has(key))return cache.get(key);
 // Use padded UTC bounds, then assign events to civil dates in the selected timezone.
 const events=[...crossings(s-2*DAY,e+3*DAY),...eclipses(s-2*DAY,e+3*DAY)]
  .map(event=>({...event,...local(Date.parse(event.utc),zone)})).filter(event=>event.date>=start&&event.date<=end).sort((a,b)=>a.utc.localeCompare(b.utc));
 const days=[];for(let t=s;t<=e;t+=DAY){const date=isoDate(t),noon=atLocal(date,12,zone);days.push({date,...position(noon),...{referenceTime:local(noon,zone)}});}
 const result={version:VERSION,zone,start,end,reference:"12:00 noon in selected calendar time zone",days,events};
 if(cache.size>=24)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
}
// Trading records are only actual exchange sessions (including shortened days).
// Intentionally no fixed 29.53-day approximation, interpolation, or holiday/weekend rows.
function tradingPositions(start,end){
 const {schedule}=require("./exchange-sessions.js");
 return schedule(start,end).map(s=>({date:s.date,close:s.close,...position(s.close),localClose:local(Date.parse(s.close),EASTERN)}));
}
module.exports={VERSION,EASTERN,SIGNS,GLYPHS,PHASES,position,calendar,tradingPositions,atLocal,local};
