"use strict";
const db=require("./nyse-sessions.json");
const day=86400000;
function iso(v){return new Date(v).toISOString().slice(0,10);}
const first=Date.parse(db.start),packed=Buffer.from(db.sessions,"base64");
if(packed.length!==db.count*6)throw Error("NYSE session calendar is corrupt.");
const time=(date,m)=>new Date(date+m*60000).toISOString();
const all=Array.from({length:db.count},(_,i)=>{
 const n=i*6,date=first+packed.readUInt16BE(n)*day;
 return {date:iso(date),open:time(date,packed.readUInt16BE(n+2)),close:time(date,packed.readUInt16BE(n+4))};
});
function schedule(start,end){
 if(start<db.start||end>db.end||start>end)throw Error("Requested period exceeds the packaged exchange calendar. Refresh the calendar.");
 return all.filter(s=>s.date>=start&&s.date<=end);
}
module.exports={schedule,source:db.source,coverage:{start:db.start,end:db.end}};
