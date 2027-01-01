"use strict";
const http=require("node:http"), fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const {scoreDay,detectTurns}=require("./engine.js");
const password=process.env.ACCESS_PASSWORD;
if(!password||password.length<12){console.error("Set ACCESS_PASSWORD to a private password with at least 12 characters.");process.exit(1);}
const accounts=require("./accounts.js");
const market=require("./market-data.js");
const historical=fs.readFileSync(path.join(__dirname,"historical.html"));
const earnings=fs.readFileSync(path.join(__dirname,"earnings.html"));
const lunar=fs.readFileSync(path.join(__dirname,"lunar.html"));
const lunarEngine=require("./lunar-engine.js");
const cyclePage=fs.readFileSync(path.join(__dirname,"lunar-cycle.html"));
const cycleService=require("./lunar-cycle-service.js");
const earningsService=require("./earnings-service.js");
const reportAssets={
 "/report-shared.js":["application/javascript; charset=utf-8","report-shared.js"],
 "/report-shared.css":["text/css; charset=utf-8","report-shared.css"],
 "/earnings-ui.js":["application/javascript; charset=utf-8","earnings-ui.js"],
 "/lunar-ui.js":["application/javascript; charset=utf-8","lunar-ui.js"],
 "/lunar.css":["text/css; charset=utf-8","lunar.css"],
 "/lunar-cycle-display.js":["application/javascript; charset=utf-8","lunar-cycle-display.js"],
 "/lunar-cycle-ui.js":["application/javascript; charset=utf-8","lunar-cycle-ui.js"],
 "/lunar-cycle.css":["text/css; charset=utf-8","lunar-cycle.css"]
};
const charts=fs.readFileSync(path.join(__dirname,"charts.html"));
const html=fs.readFileSync(path.join(__dirname,"index.html"));
const bradley=fs.readFileSync(path.join(__dirname,"bradley.html"));
function branded(html){
 const tag='<div style="padding:8px 16px"><img src="/wolftrader_logo.png" alt="Wolf Trader Futures" style="width:160px;max-width:100%;height:auto;display:block"></div>';
 return html.toString().replace(/<body\b[^>]*>/i,m=>m+tag);
}
const brandLogo=fs.readFileSync(path.join(__dirname,"wolftrader_logo.png"));
function homeFor(req){
 let h=html.toString();
 if(!req.wtAdmin&&!req.wtPreview)h=h.replace('<form action="/logout"', '<a href="/change-password" style="color:#eabc67;margin-right:8px">Change Password</a> <form action="/logout"');
 if(!req.wtAdmin)h=h.replace(/<a href="\/admin"[^>]*>Admin<\/a>/g,'');
 if(!req.wtBradley)h=h.replace(/<a class="tool" href="\/bradley">[\s\S]*?<\/a>/g,'');
 if(req.wtHistorical)h=h.replace('<div class="tools">','<div class="tools"><a class="tool" href="/historical"><div class="preview" aria-hidden="true"><svg viewBox="0 0 500 110" preserveAspectRatio="none"><path d="M0 83 L35 75 L65 80 L95 55 L125 62 L155 43 L185 58 L215 69 L245 46 L275 51 L305 30 L335 40 L365 20 L395 35 L425 24 L455 32 L500 9 L500 110 L0 110 Z" fill="#36c895" opacity=".10"/><path d="M0 83 L35 75 L65 80 L95 55 L125 62 L155 43 L185 58 L215 69 L245 46 L275 51 L305 30 L335 40 L365 20 L395 35 L425 24 L455 32 L500 9" stroke="#36c895" stroke-width="2.5" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/></svg></div><h3>Historical Report</h3><p>Seasonality analysis and printable research reports.</p><span class="open">Open Historical Report <span aria-hidden="true">→</span></span></a>');
 if(req.wtEarnings)h=h.replace('<div class="tools">','<div class="tools"><a class="tool" href="/earnings"><div class="preview" aria-hidden="true"><svg viewBox="0 0 500 110" preserveAspectRatio="none"><path d="M0 89 L45 82 L90 86 L135 65 L180 54 L220 31 L250 12 L275 67 L320 82 L365 69 L410 85 L455 77 L500 90" fill="none" stroke="#eabc67" stroke-width="4"/><path d="M250 0 V110" stroke="#64bb8d" stroke-width="2" stroke-dasharray="6 5"/></svg></div><h3>Earnings Report</h3><p>Historical stock reactions to earnings, announcements and trading-session roadmaps.</p><span class="open">Open tool <span>→</span></span></a>');
 if(req.wtLunar)h=h.replace('<div class="tools">','<div class="tools"><a class="tool" href="/lunar"><div class="preview" aria-hidden="true"><svg viewBox="0 0 500 110" preserveAspectRatio="xMidYMid meet"><g fill="none" stroke="#9b87ed" stroke-width="3"><circle cx="90" cy="55" r="22" fill="#211b3c"/><circle cx="170" cy="55" r="22"/><path d="M170 33 A22 22 0 0 1 170 77 Z" fill="#b8a5fa"/><circle cx="250" cy="55" r="22" fill="#b8a5fa"/><circle cx="330" cy="55" r="22"/><path d="M330 33 A22 22 0 0 0 330 77 Z" fill="#b8a5fa"/><circle cx="410" cy="55" r="22" fill="#211b3c"/></g></svg></div><h3>Lunar Calendar</h3><p>Moon signs, exact ingresses, lunar phases and eclipses. Printable calendars and event reports.</p><span class="open">Open Lunar Calendar <span aria-hidden="true">→</span></span></a>');
 if(req.wtLunarCycle)h=h.replace('<div class="tools">','<div class="tools"><a class="tool" href="/lunar-cycle"><div class="preview" aria-hidden="true"><svg viewBox="0 0 500 110" preserveAspectRatio="xMidYMid meet"><path d="M18 70 C64 70 72 19 130 19 S205 93 250 93 S326 23 370 23 S430 72 482 72" fill="none" stroke="#e98caa" stroke-width="4"/><g fill="#e98caa"><circle cx="130" cy="19" r="6"/><circle cx="250" cy="93" r="6"/><circle cx="370" cy="23" r="6"/></g><path d="M130 27V97M250 13V85M370 31V97" stroke="#e98caa" opacity=".45" stroke-dasharray="5 6"/></svg></div><h3>Lunar Cycle Analysis</h3><p>Stock performance by lunar phases and zodiac signs, strongest historical segments and upcoming dates.</p><span class="open">Open Lunar Cycle Analysis <span aria-hidden="true">→</span></span></a>');
 if(!req.wtCharts)h=h.replace(/<a class="tool" href="\/charts">[\s\S]*?<\/a>/g,'');
 if(!req.wtBradley&&!req.wtCharts&&!req.wtHistorical&&!req.wtEarnings&&!req.wtLunar&&!req.wtLunarCycle)h=h.replace('<div class="tools">','<div class="tools"><p>No research tools assigned yet.</p>');
 if(req.wtPreview){
  const p=req.wtPreview;
  h=h.replace('<body>','<body><div style="padding:16px;background:#31304b;color:#fff;text-align:center"><strong>Tester dashboard preview: '+p.name+' ('+p.email+')</strong><p>'+(p.status||'Showing the modules assigned to this user.')+' · Preview only; administrator session unchanged.</p><a href="/admin" style="color:#eabc67">Return to Admin</a></div>');
  h=h.replace(/<a class="tool" href="[^"]+">([\s\S]*?)<\/a>/g,'<div class="tool">$1</div>');
  h=h.replace(/<form action="\/logout"[\s\S]*?<\/form>/g,'');
 }
 return h;
}
const DAY=86400000;
function date(s){
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error("Invalid date.");
 const t=Date.parse(s+"T12:00:00Z");
 if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==s||s<"1900-01-01"||s>"2050-12-31")throw Error("Choose dates from 1900 through 2050.");
 return t;
}
function settings(s){
 const ok=(v,a,b)=>typeof v==="number"&&Number.isFinite(v)&&v>=a&&v<=b;
 if(!s||typeof s.includeDecl!=="boolean"||!["longWeight","midWeight","declWeight"].every(k=>ok(s[k],0,10))||!ok(s.orb,.5,15)||!Array.isArray(s.weights)||s.weights.length!==9||!s.weights.every(v=>ok(v,0,3))||s.weights.filter(v=>v>0).length<2)throw Error("Invalid calculation settings.");
 return s;
}
function summary(p,s){return {t:p.t,total:p.total,long:p.long,middle:p.middle,decl:p.decl,weightedLong:s.longWeight*(p.long+s.declWeight*p.decl),weightedMiddle:s.midWeight*p.middle};}
const send=(res,status,obj)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(obj));};
async function body(req,maxBytes=16384){
 if(!/^application\/json(?:;|$)/i.test(req.headers["content-type"]||""))throw Error("JSON body required.");
 let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>maxBytes)throw Error("Request too large.");parts.push(chunk);}
 return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
let running=0;
const server=http.createServer(async(req,res)=>{
 res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("X-Frame-Options","DENY");res.setHeader("Referrer-Policy","no-referrer");
 const url=new URL(req.url,"http://localhost").pathname;
 if(req.method==="GET"&&url==="/wolftrader_logo.png"){res.writeHead(200,{"Content-Type":"image/png"});return res.end(brandLogo);}
 if(req.method==="GET"&&url==="/health")return send(res,200,{ok:true});
 try{if(!await accounts.handle(req,res,url))return;}catch(e){console.error("Account request failed",e.code||"request error");if(!res.headersSent)return send(res,400,{error:"Account request could not be completed."});return res.end();}
 if(req.method==="GET"&&Object.hasOwn(reportAssets,url)){const [type,file]=reportAssets[url];res.writeHead(200,{"Content-Type":type});return res.end(fs.readFileSync(path.join(__dirname,file)));}
 if(req.method==="GET"&&(url==="/"||url==="/index.html"||url==="/admin/preview"||url==="/bradley"||url==="/bradley.html"||url==="/charts"||url==="/charts.html"||url==="/historical"||url==="/historical.html"||url==="/earnings"||url==="/earnings.html"||url==="/lunar"||url==="/lunar.html"||url==="/lunar-cycle"||url==="/lunar-cycle.html")){
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"});if(url==="/lunar-cycle"||url==="/lunar-cycle.html")return res.end(cyclePage);if(url==="/lunar"||url==="/lunar.html")return res.end(lunar);if(url==="/earnings"||url==="/earnings.html")return res.end(earnings);if(url==="/historical"||url==="/historical.html")return res.end(historical);return res.end(branded(url==="/bradley"||url==="/bradley.html"?(req.wtAdmin?bradley:bradley.toString().replace(/<a href="\/admin"[^>]*>Admin<\/a>/g,'')):(url==="/charts"||url==="/charts.html")?charts:homeFor(req)));
 }
 if(req.method==="GET"&&url==="/api/lunar"){
  if(req.headers["sec-fetch-site"]==="cross-site")return send(res,403,{error:"Cross-site request denied."});
  const q=new URL(req.url,"http://localhost").searchParams;
  try{return send(res,200,lunarEngine.calendar(q.get("start"),q.get("end"),q.get("zone")||"America/New_York"));}
  catch(e){return send(res,400,{error:e instanceof RangeError?"Invalid time zone.":e.message||"Invalid calendar request."});}
 }
 if(req.method==="POST"&&url==="/api/lunar-cycle"){
  if(req.headers["sec-fetch-site"]==="cross-site")return send(res,403,{error:"Cross-site request denied."});
  try{
   const input=await body(req,32*1024*1024);if(input.action==="inspect")return send(res,200,cycleService.inspectCSV(input.csv,input.sourceZone));
   if(!input.stream)return send(res,200,await cycleService.report(input));
   const control=new AbortController();res.on("close",()=>control.abort());
   res.writeHead(200,{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store, no-transform","X-Accel-Buffering":"no"});res.flushHeaders();
   const write=message=>{if(!res.destroyed)res.write(JSON.stringify(message)+"\n");};
   try{const result=await cycleService.report(input,{signal:control.signal,onProgress:progress=>write({type:"progress",...progress})});write({type:"result",result});}
   catch(e){write({type:"error",error:e.publicMessage||e.message||"Lunar cycle report unavailable."});}
   if(!res.destroyed)res.end();return;
  }
  catch(e){return send(res,e.status||400,{error:e.publicMessage||e.message||"Lunar cycle report unavailable."});}
 }
 if(req.method==="POST"&&url==="/api/earnings"){
  if(req.headers["sec-fetch-site"]==="cross-site")return send(res,403,{error:"Cross-site request denied."});
  try{const input=await body(req,1500000);return send(res,200,await earningsService.makeReport(input,{allowDesktopSources:req.wtAdmin===true}));}
  catch(e){return send(res,e.status||400,{error:e.message||"Earnings report unavailable."});}
 }
 if(req.method==="GET"&&url==="/api/candles"){
  if(req.headers["sec-fetch-site"]==="cross-site")return send(res,403,{error:"Cross-site request denied."});
  const q=new URL(req.url,"http://localhost").searchParams;
  try{const rows=await market.candles(q.get("symbol"),q.get("interval"));res.setHeader("X-Market-Data-Source",rows.provider||"dxFeed");return send(res,200,rows);}
  catch(e){const status=e.status||502;return send(res,status,{error:e.publicMessage||"Market data unavailable. Check provider access and retry.",code:e.publicMessage?e.code:"unknown"});}
 }
 if(req.method!=="POST"||!["/api/calculate","/api/day"].includes(url))return send(res,404,{error:"Not found."});
 if(req.headers["sec-fetch-site"]==="cross-site")return send(res,403,{error:"Cross-site request denied."});
 try{
  const input=await body(req),s=settings(input.settings);
  if(url==="/api/day"){const p=scoreDay(date(input.date),s,true);return send(res,200,{rows:p.rows});}
  const start=date(input.start),end=date(input.end),count=(end-start)/DAY+1;
  if(count<1||count>3660)throw Error("Choose a date range of 10 years or less.");
  if(running>=2)return send(res,503,{error:"Server busy. Try again shortly."});
  running++;
  try{const data=[];for(let i=0;i<count;i++){data.push(summary(scoreDay(start+i*DAY,s),s));if(i%50===0)await new Promise(setImmediate);}
   return send(res,200,{data,turns:detectTurns(data)});
  }finally{running--;}
 }catch(e){if(!res.headersSent)send(res,400,{error:e.message||"Invalid request."});}
});
server.requestTimeout=30000;
accounts.init().then(()=>server.listen(Number(process.env.PORT||3000),"0.0.0.0",()=>console.log("Wolf Trader Portal ready"))).catch(e=>{console.error("Database initialization failed",e.code||"configuration error");process.exit(1)});


