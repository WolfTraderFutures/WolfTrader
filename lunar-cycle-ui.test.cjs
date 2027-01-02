const fs=require("fs"),vm=require("vm"),assert=require("assert/strict"),path=require("path"),dir=__dirname,svc=require(path.join(dir,"lunar-cycle-service.js")),lunar=require(path.join(dir,"lunar-engine.js")),display=require(path.join(dir,"lunar-cycle-display.js"));
const ss=lunar.tradingPositions("2016-12-30","2026-12-30"),raw=ss.map((s,i)=>({time:Date.parse(s.date)/1000,close:100*Math.exp(.0003*i+.03*Math.sin(s.phaseAngle*Math.PI/180))})),now=new Date("2026-12-30T19:00:00Z");
class Elem{
 constructor(tag){this.tag=tag;this.children=[];this.events={};this.style={};this.attrs={};this.value="";this.classList={contains:()=>false,add(){},toggle(){}};this.textContent="";this.hidden=false;this.checked=false;}
 append(...n){this.children.push(...n);}
 replaceChildren(...n){this.children=n;}
 setAttribute(k,v){this.attrs[k]=v;}
 getAttribute(k){return this.attrs[k];}
 querySelectorAll(q){return this.children.flatMap(c=>[...(c.attrs["data-method"]?[c]:[]),...c.querySelectorAll(q)]);}
 toBlob(cb){cb(new Blob([JSON.stringify({drawn:this.drawn,width:this.width,height:this.height})],{type:"image/png"}));}
 addEventListener(k,v){this.events[k]=v;}
 get options(){return this.children;}
 get firstChild(){return this.children[0];}
 getContext(){const e=this;e.drawn=[];return new Proxy({},{get:(t,k)=>k==="fillText"?(value,x,y)=>e.drawn.push({value,x,y}):k==="measureText"?(v)=>({width:String(v).length*8}):()=>{},set:()=>true});}
 click(){}
}
const nodes=new Map();for(const m of fs.readFileSync(path.join(dir,"lunar-cycle.html"),"utf8").matchAll(/id="([^"]+)"/g))nodes.set(m[1],new Elem(m[1]));
nodes.get("symbol-label").append(new Elem("text"));nodes.get("symbol").value="MU";nodes.get("source").value="provider";nodes.get("current").checked=true;nodes.get("cycle-display").value="historical";nodes.get("report").hidden=true;
let copiedBlob=null;let form={source:"provider",symbol:"MU",years:"10",step:"15",minSamples:"10",maximumSpan:"359",count:"6"},lastBlob=null;
const sandbox={console,navigator:{clipboard:{write:async items=>{copiedBlob=items[0].data["image/png"];},writeText:async()=>{}}},ClipboardItem:class{constructor(data){this.data=data;}},LunarCycleDisplay:display,AbortController,TextDecoder,setInterval,clearInterval,Intl,Date,Math,Number,Set,Map,Array,Object,String,Promise,Blob,URL:{createObjectURL:b=>{lastBlob=b;return "blob:url";},revokeObjectURL(){}},setTimeout:()=>{},localStorage:{getItem:()=>null,setItem(){}},document:{getElementById:id=>nodes.get(id),createElement:tag=>new Elem(tag),createTextNode:txt=>Object.assign(new Elem("text"),{textContent:txt}),body:new Elem("body")},window:{addEventListener(){},print(){}},FormData:class{*[Symbol.iterator](){yield*Object.entries(form);}},fetch:async(url,opts)=>{let input=JSON.parse(opts.body);try{const result=input.action==="inspect"?svc.inspectCSV(input.csv,input.sourceZone):await svc.report(input,{now,getCandles:async()=>raw});if(input.stream){const enc=new TextEncoder(),frames=enc.encode([{type:"progress",stage:"Testing streamed progress",percent:50},{type:"result",result}].map(x=>JSON.stringify(x)+"\n").join(""));let at=0;return {ok:true,body:{getReader:()=>({read:async()=>at>=frames.length?{done:true}:{done:false,value:frames.slice(at,at+=4096)},releaseLock(){}})}};}return {ok:true,json:async()=>result};}catch(e){return {ok:false,json:async()=>({error:e.message})};}}};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(dir,"lunar-cycle-ui.js"),"utf8"),sandbox);
(async()=>{await nodes.get("settings").events.submit({preventDefault(){},currentTarget:nodes.get("settings")});assert.equal(nodes.get("report").hidden,false,nodes.get("status").textContent);
 nodes.get("cycle-display").value="normalized";nodes.get("cycle-display").onchange();nodes.get("display-zone").value="Asia/Tokyo";nodes.get("display-zone").onchange();nodes.get("zodiac-tab").onclick();assert.equal(nodes.get("zodiac-report").hidden,false);nodes.get("csv").onclick();assert.match(await lastBlob.text(),/Normalized cycle \(0–100\)/);assert.match(await lastBlob.text(),/Asia\/Tokyo/);
 const inspect=(e,fn)=>[...(fn(e)?[e]:[]),...e.children.flatMap(c=>inspect(c,fn))];
 let overview=nodes.get("method-overview");assert.equal(inspect(overview,e=>e.className==="lc-method-card").length,2);assert(!inspect(overview,e=>/adjusted|combination matrix/i.test(e.textContent||"")).length);assert(inspect(nodes.get("phase-report"),e=>/True Lunar Phase · Historical behavior/.test(e.textContent||"")).length);assert(inspect(nodes.get("phase-report"),e=>/Top distinct trading opportunities/.test(e.textContent||"")).length);
 assert(!nodes.has("composite-tab"));assert(!nodes.has("overlap-tab"));assert(!nodes.has("reconciliation-report"));
 for(const mode of ["phase","zodiac"]){
  const sections=inspect(nodes.get(mode+"-report"),e=>e.className==="lc-setup-detail");assert.equal(sections.length,4);
  for(const section of sections){
   assert.equal(section.children[0].tag,"section");assert.equal(section.children[1].tag,"section");assert.equal(section.children[2].className,"lc-timeline");
   const labels=inspect(section,e=>e.tag==="th").map(e=>e.textContent);assert(labels.includes("Historical win rate"));assert(labels.includes("Avg. gross return"));
   const canvas=inspect(section.children[2],e=>e.tag==="canvas")[0];assert(canvas.drawn.some(x=>/Historical setup: Win .*Avg/.test(x.value)));
   const copy=inspect(section.children[2],e=>e.tag==="button"&&e.textContent==="Copy image")[0];await copy.events.click();assert(copiedBlob);const copied=JSON.parse(await copiedBlob.text());assert(copied.drawn.some(x=>String(x.value).includes("Win rate")));assert(copied.drawn.some(x=>String(x.value).includes("Avg. gross return")));
   assert.equal(inspect(section.children[0],e=>e.tag==="canvas")[0].width,1600);
  }
 }
 const master=nodes.get("master-report");assert(inspect(master,e=>/Combined Trading Opportunities Calendar/.test(e.textContent||"")).length);
 assert(inspect(master,e=>e.tag==="canvas").length===1);
 const masterCanvas=inspect(master,e=>e.tag==="canvas")[0];
 for(const label of ["Historical week of month","Weekday · last 2 months","Historical calendar date","1","2","3","30"])assert(masterCanvas.drawn.some(v=>v.value===label),label);
 const dateSlider=inspect(master,e=>e.type==="range")[0];dateSlider.value="15";dateSlider.oninput();assert(inspect(master,e=>/2026-12-15/.test(e.textContent||"")).length);

 for(const direction of ["long","short"]){
  assert(inspect(nodes.get("phase-report"),e=>e.className==="lc-next-"+direction).length);
  const monthSelect=inspect(master,e=>e.tag==="select")[0];
  monthSelect.value=monthSelect.options[1].value;monthSelect.onchange();
  const directionSelect=inspect(master,e=>e.tag==="select")[1];directionSelect.value=direction;directionSelect.onchange();
  const next=inspect(master,e=>e.className==="lc-next-"+direction);assert.equal(next.length,1);
  assert(inspect(next[0],e=>e.textContent==="Upcoming · Next trade").length);
 }
 const dir=inspect(master,e=>e.tag==="select")[1];dir.value="all";dir.onchange();
 const tradeRows=inspect(master,e=>e.tag==="tr"&&e.getAttribute("data-selectable")==="true");
 const longRow=tradeRows.find(e=>e.children[0].textContent==="Long"),shortRow=tradeRows.find(e=>e.children[0].textContent==="Short");
 assert(longRow&&shortRow);assert.equal(inspect(master,e=>e.tag==="th")[0].textContent,"Direction");assert.equal(inspect(master,e=>e.tag==="th")[1].textContent,"Status");
 shortRow.events.click();assert.equal(inspect(master,e=>e.type==="range")[0].value,String(+shortRow.children[2].textContent.slice(8,10)));assert.equal(shortRow.className,"lc-next-short");assert.equal(shortRow.getAttribute("aria-current"),"true");assert.equal(longRow.className,"");
 longRow.events.keydown({key:"Enter",preventDefault(){}});assert.equal(inspect(master,e=>e.type==="range")[0].value,String(+longRow.children[2].textContent.slice(8,10)));assert.equal(longRow.className,"lc-next-long");assert.equal(shortRow.className,"");assert.equal(inspect(master,e=>e.getAttribute("aria-current")==="true").length,1);assert(inspect(master,e=>e.textContent==="Upcoming · Next trade").length);
 const scrub=inspect(master,e=>e.type==="range")[0],shortDay=+shortRow.children[2].textContent.slice(8,10),longDay=+longRow.children[2].textContent.slice(8,10);
 const different=tradeRows.find(r=>+r.children[2].textContent.slice(8,10)!==longDay&&+r.children[2].textContent.slice(8,10)<=+scrub.max);assert(different);
 const day=+different.children[2].textContent.slice(8,10);scrub.value=String(day);scrub.oninput();const chosen=tradeRows.find(r=>r.getAttribute("aria-current")==="true");assert(chosen);assert.equal(+chosen.children[2].textContent.slice(8,10),day);assert.equal(chosen.className,"lc-next-"+chosen.children[0].textContent.toLowerCase());
 const empty=Array.from({length:+scrub.max},(_,i)=>i+1).find(i=>!tradeRows.some(r=>+r.children[2].textContent.slice(8,10)===i));
 if(empty){scrub.value=String(empty);scrub.oninput();assert(!tradeRows.some(r=>r.getAttribute("aria-current")==="true"));assert(inspect(master,e=>/No trade starts on this date/.test(e.textContent||"")).length);}
 const setup=inspect(nodes.get("phase-report"),e=>e.className==="lc-setup-detail")[0];const setupRows=inspect(setup,e=>e.tag==="tr"&&e.getAttribute("data-selectable")==="true");assert(setupRows.length>=2);assert.equal(setupRows[0].children[0].textContent,"Long");setupRows[0].events.click();assert.equal(setupRows[0].className,"lc-next-long");assert.equal(setupRows[1].className,"");
 const setupReadout=inspect(setup,e=>e.className==="lc-timeline-readout")[0];assert.equal(setupReadout.children[0].textContent,setupRows[0].children[3].textContent);
 const setupJump=inspect(setup,e=>e.tag==="select")[0];const upcoming=setupJump.options.find(o=>/(BUY|SHORT) \d+ · Upcoming • trade close/.test(o.textContent));assert(upcoming);setupJump.value=upcoming.value;setupJump.onchange();assert.equal(setupRows[0].className,"");assert(setupRows.some(r=>r.attrs["aria-current"]==="true"&&r.children[1].textContent.includes("Upcoming")));
 const ordinalToggle=inspect(master,e=>e.attrs["aria-label"]==="Trading day of month")[0];assert(ordinalToggle&&!ordinalToggle.checked);ordinalToggle.checked=true;ordinalToggle.onchange();assert(inspect(master,e=>e.tag==="canvas")[0].drawn.some(v=>v.value==="Trading day of month"));
 nodes.get("csv").onclick();assert.match(await lastBlob.text(),/Trading day ordinal/);
 const exported=await lastBlob.text();assert.match(exported,/Combined Trading Opportunities Calendar/);assert.match(exported,/Seasonality date basis/);assert.match(exported,/Historical win rate \(%\)/);assert(!/Lunar Cycle Reconciliation|50\/50 composite/.test(exported));
 const dropdown=inspect(overview,e=>e.tag==="select")[0];dropdown.value="profitable";dropdown.onchange();nodes.get("phase-tab").onclick();assert.equal(nodes.get("phase-report").hidden,false);
 const imgs=inspect(nodes.get("phase-report"),e=>e.tag==="button"&&e.textContent==="PNG");assert.equal(imgs.length,23);
 for(const png of imgs){png.events.click();const data=JSON.parse(await lastBlob.text());assert(data.drawn.some(x=>String(x.value).includes("MU  ·  Lunar phase")));assert(data.drawn.some(x=>String(x.value).includes("History:")));assert(data.drawn.some(x=>String(x.value).includes("As of:")));}
 nodes.get("source").value="csv";nodes.get("source").onchange();assert.equal(nodes.get("csv-import").hidden,false);
 nodes.get("interval").append(...["auto","15","daily","custom"].map(value=>Object.assign(new Elem("option"),{value})));
 const rows=["Date,Time,Close"];for(let t=Date.parse("2024-01-01"),i=0;t<Date.parse("2026-12-30");t+=86400000){const day=new Date(t);if(day.getUTCDay()===0||day.getUTCDay()===6)continue;for(const time of ["09:45","10:00","10:15"])rows.push(day.toISOString().slice(0,10)+","+time+","+(100+i++*.001+3*Math.sin(i/40)).toFixed(4));}
 const contents=rows.join("\n");nodes.get("csv-input").files=[{name:"ES 15-minute.csv",size:contents.length,text:async()=>contents}];nodes.get("csv-input").onchange();await new Promise(r=>setTimeout(r,200));assert.match(nodes.get("csv-info").textContent,/detected 15 minute bars/);
 form={...form,source:"csv",symbol:"ES 15-MINUTE",session:"observed",interval:"15",sourceZone:"America/New_York"};await nodes.get("settings").events.submit({preventDefault(){},currentTarget:nodes.get("settings")});assert.match(nodes.get("status").textContent,/ES 15-MINUTE report complete/);
 function find(el,fn){return [...(fn(el)?[el]:[]),...el.children.flatMap(c=>find(c,fn))];}
 const timelines=find(nodes.get("phase-report"),el=>el.className==="lc-timeline");
 assert.equal(timelines.length,4);
 for(const tl of timelines){
 const canvas=find(tl,el=>el.tag==="canvas")[0],select=find(tl,el=>el.tag==="select")[0],slider=find(tl,el=>el.type==="range")[0],readout=find(tl,el=>el.className==="lc-timeline-readout")[0];
 assert(canvas.drawn.some(x=>x.value==="NOW"));assert(canvas.drawn.some(x=>/PAST (BUY|SHORT)|(BUY|SHORT) 1/.test(x.value)));assert(canvas.drawn.some(x=>/\d+\/\d+ \d+:\d+:\d+ [AP]M/.test(x.value)));
 const jump=select.options.find(o=>/(BUY|SHORT) \d+ · Session unverified/.test(o.textContent));assert(jump);select.value=jump.value;select.onchange();assert.match(readout.children.at(-1).textContent,/not available without a known session schedule/);
 const current=select.options.find(o=>o.textContent.startsWith("NOW"));assert(current);select.value=current.value;select.onchange();assert.match(readout.children[0].textContent,/2026-12-31|2026-12-30/);
 slider.value="900";slider.oninput();assert.match(readout.children[0].textContent,/\d{2}:\d{2}/);
 }
 nodes.get("csv").onclick();assert.match(await lastBlob.text(),/Session unverified/);console.log("DOM simulation passed: two method views, chart-table-timeline sections, setup percentages, image headers, timezone and CSV.");})().catch(e=>{console.error(e);process.exitCode=1;});

