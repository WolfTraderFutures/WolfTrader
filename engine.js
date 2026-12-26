"use strict";
const Astronomy = require("./astronomy.cjs");
const DAY=86400000, BODIES=["Sun","Mercury","Venus","Mars","Jupiter","Saturn","Uranus","Neptune","Pluto"];
// Positive conjunctions in Bradley's valency table; all other unique pairs are negative.
const PLUS_CONJ=new Set(["0:1","0:2","0:4","0:6","1:2","1:4","1:6","1:7","2:4","2:6","2:7","2:8","4:7"]);
const ASPECTS=[{angle:0,name:"Conjunction",sign:0},{angle:60,name:"Sextile",sign:1},{angle:90,name:"Square",sign:-1},{angle:120,name:"Trine",sign:1},{angle:180,name:"Opposition",sign:-1}];
const geomCache=new Map();
const angular=(a,b)=>Math.abs(((a-b+540)%360)-180);
function ephemeris(t){
 if(geomCache.has(t))return geomCache.get(t);
 const d=new Date(t), rotate=Astronomy.Rotation_EQJ_EQD(d);
 const result=BODIES.map(body=>{
  const vector=Astronomy.GeoVector(Astronomy.Body[body],d,true);
  const ecl=Astronomy.Ecliptic(vector);
  const decl=Astronomy.EquatorFromVector(Astronomy.RotateVector(rotate,vector)).dec;
  return {lon:ecl.elon,dec:decl};
 });
 if(geomCache.size>12000)geomCache.clear();
 geomCache.set(t,result);return result;
}
function scoreDay(t,s,details=false){
 const pos=ephemeris(t), rows=[];let long=0,middle=0;
 for(let i=0;i<9;i++)for(let j=i+1;j<9;j++){
  const weight=s.weights[i]*s.weights[j];if(weight===0)continue;
  const sep=angular(pos[i].lon,pos[j].lon);
  let closest=ASPECTS[0],delta=Math.abs(sep-closest.angle);
  for(let k=1;k<ASPECTS.length;k++){const diff=Math.abs(sep-ASPECTS[k].angle);if(diff<delta){delta=diff;closest=ASPECTS[k]}}
  if(delta>=s.orb)continue;
  const sign=closest.angle===0?(PLUS_CONJ.has(i+":"+j)?1:-1):closest.sign;
  const score=sign*5*(1+Math.cos(Math.PI*delta/s.orb))*weight;
  const group=i>=4&&j>=4?"Long":"Middle";
  if(group==="Long")long+=score;else middle+=score;
  if(details)rows.push({pair:BODIES[i]+" – "+BODIES[j],aspect:closest.name,group,orb:delta,score,weighted:score*(group==="Long"?s.longWeight:s.midWeight)});
 }
 const decl=s.includeDecl&&s.weights[2]>0&&s.weights[3]>0?(pos[2].dec*s.weights[2]+pos[3].dec*s.weights[3])/2:0;
 const total=s.longWeight*(long+s.declWeight*decl)+s.midWeight*middle;
 return {t,total,long,middle,decl,rows,pos};
}
function detectTurns(arr){
 const result=[];
 for(let i=2;i<arr.length-2;i++){
  const x=arr[i].total,around=arr.slice(i-2,i+3).map(p=>p.total);
  const peak=x===Math.max(...around)&&x>arr[i-1].total&&x>arr[i+1].total;
  const trough=x===Math.min(...around)&&x<arr[i-1].total&&x<arr[i+1].total;
  if(!peak&&!trough)continue;
  const b=arr.slice(Math.max(0,i-14),i+1).map(p=>p.total),a=arr.slice(i,Math.min(arr.length,i+15)).map(p=>p.total);
  const swing=peak?Math.min(x-Math.min(...b),x-Math.min(...a)):Math.min(Math.max(...b)-x,Math.max(...a)-x);
  result.push({number:result.length+1,i,t:arr[i].t,value:x,kind:peak?"peak":"trough",swing});
 }
 return result;
}

module.exports={scoreDay,detectTurns};
