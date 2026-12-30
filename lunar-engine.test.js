"use strict";
const assert=require("node:assert/strict"),test=require("node:test"),e=require("./lunar-engine.js");
const fixtures=[
["Scorpio","2027-01-01T10:15:53Z"],["Sagittarius","2027-01-03T20:57:00Z"],["Capricorn","2027-01-06T09:17:15Z"],["New Moon","2027-01-07T20:24:25Z"],["Aquarius","2027-01-08T22:10:54Z"],["Pisces","2027-01-11T10:35:46Z"],["Aries","2027-01-13T21:13:34Z"],["First Quarter","2027-01-15T20:34:32Z"],["Taurus","2027-01-16T04:43:49Z"],["Gemini","2027-01-18T08:32:49Z"],["Cancer","2027-01-20T09:21:01Z"],["Leo","2027-01-22T08:45:16Z"],["Full Moon","2027-01-22T12:17:21Z"],["Virgo","2027-01-24T08:44:59Z"],["Libra","2027-01-26T11:12:21Z"],["Scorpio","2027-01-28T17:21:15Z"],["Third Quarter","2027-01-29T10:55:29Z"],["Sagittarius","2027-01-31T03:13:40Z"]];
test("January 2027 approved reference events: order and 60-second tolerance",()=>{
 const c=e.calendar("2027-01-01","2027-01-31");assert.equal(c.events.length,fixtures.length);c.events.forEach((x,i)=>{assert.equal(x.name,fixtures[i][0]);assert.ok(Math.abs(Date.parse(x.utc)-Date.parse(fixtures[i][1]))<60000,x.name);});
 assert.equal(c.days.length,31);assert.equal(c.days[2].sign,"Scorpio");assert.ok(Math.abs(c.days[2].degree-28.01)<.02);assert.equal(c.events[1].sign,"Sagittarius");assert.equal(c.events.filter(x=>x.date==="2027-01-15").length,2);
});
test("Eastern noon, DST, timezone display and date roll",()=>{
 assert.equal(new Date(e.atLocal("2027-03-13")).toISOString(),"2027-03-13T17:00:00.000Z");
 assert.equal(new Date(e.atLocal("2027-03-14")).toISOString(),"2027-03-14T16:00:00.000Z");
 assert.equal(e.local(Date.parse("2027-03-14T16:00:00Z")).zone,"EDT");
 assert.equal(e.calendar("2027-01-15","2027-01-15","UTC").events.length,1);
 assert.equal(e.calendar("2027-01-15","2027-01-15","America/New_York").events.length,2);
 assert.equal(e.calendar("2028-02-01","2028-02-29").days.length,29);
});
test("solar and lunar eclipses at separate maximum instants",()=>{
 const c=e.calendar("2027-02-01","2027-02-28");const es=c.events.filter(x=>x.type==="Eclipse");assert.equal(es.length,2);assert.equal(es[0].name,"Solar Eclipse");assert.equal(es[0].subtype,"Annular");assert.equal(es[1].name,"Lunar Eclipse");assert.equal(es[1].subtype,"Penumbral");assert.ok(es.every(x=>x.maximum));assert.equal(c.events.filter(x=>x.type==="Phase").length,4);
});
test("exchange sessions are actual closes; weekends and holidays absent",()=>{
 const r=e.tradingPositions("2026-11-25","2026-11-30");assert.deepEqual(r.map(x=>x.date),["2026-11-25","2026-11-27","2026-11-30"]);assert.equal(r[0].localClose.clock,"16:00:00");assert.equal(r[1].localClose.clock,"13:00:00");assert.ok(r.every(x=>x.phaseAngle>=0&&x.phaseAngle<360));
});
test("bounded request and validated dates",()=>{
 assert.throws(()=>e.calendar("2027-02-30","2027-03-01"));assert.throws(()=>e.calendar("2027-01-01","2028-01-02"));assert.throws(()=>e.calendar("2027-01-01","2027-01-31","Invalid/Zone"));
});
