"use strict";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pct=v=>typeof v==="number"&&Number.isFinite(v)?(100*v).toFixed(2)+"%":"—";
const off=k=>k===0?"T0":k>0?"T+"+k:"T"+k;
const color=v=>v>0?"pos":v<0?"neg":"";
let reportIdentity=null,priceCache=null,eventCSV=null,lastReport=null,requestVersion=0;
const title=(name)=>esc(reportIdentity.symbol+" — "+name);
function table(name,headers,rows,note=""){
 const cells=rows.map(r=>'<tr'+(r.current?' class="current"':'')+'>'+r.values.map(c=>'<td class="'+(c.color||'')+'">'+esc(c.value??c)+'</td>').join('')+'</tr>').join("");
 return '<section class="panel"><h2>'+title(name)+'</h2>'+(note?'<p>'+esc(note)+'</p>':'')+'<table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+cells+'</tbody></table></section>';
}
const val=(v,fmt=pct)=>({value:fmt(v),color:color(v)});
const row=(values,current=false)=>({values,current});
function chart(name,points,{note="",min=null,max=null,overlay=[],probability=false}={}){
 const W=980,H=330,L=76,R=25,T=24,B=54;
 const all=[...points,...overlay].filter(x=>typeof x[1]==="number"&&Number.isFinite(x[1]));
 const first=points[0]?.[0]??-20,last=points.at(-1)?.[0]??20;
 let low=min??Math.min(0,...all.map(x=>x[1])),high=max??Math.max(0,...all.map(x=>x[1]));
 if(high===low){high+=.01;low-=.01;}
 const X=k=>L+(W-L-R)*(k-first)/(last-first||1),Y=v=>T+(H-T-B)*(high-v)/(high-low);
 const svg=[];
 for(let i=0;i<=4;i++){const v=low+(high-low)*i/4;svg.push('<line x1="'+L+'" y1="'+Y(v)+'" x2="'+(W-R)+'" y2="'+Y(v)+'" stroke="#687a8d" opacity=".45"/><text x="'+(L-9)+'" y="'+(Y(v)+4)+'" text-anchor="end" fill="currentColor" font-size="12">'+pct(v)+'</text>');}
 for(let k=first;k<=last;k++)if(k===first||k===last||k===0||k%5===0)svg.push('<text x="'+X(k)+'" y="'+(H-25)+'" text-anchor="middle" font-size="12" fill="currentColor">'+off(k)+'</text>');
 function series(arr,stroke){let path="",previous=false;for(const [k,v] of arr){if(typeof v!=="number"||!Number.isFinite(v)){previous=false;continue;}path+=(previous?" L":" M")+X(k)+" "+Y(v);previous=true;}if(path)svg.push('<path d="'+path+'" fill="none" stroke="'+stroke+'" stroke-width="3"/>');}
 if(probability)svg.push('<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(.5)+'" y2="'+Y(.5)+'" stroke="#8093aa" stroke-dasharray="4 5"/>');
 svg.push('<line x1="'+X(0)+'" x2="'+X(0)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#40aa76" stroke-width="2" stroke-dasharray="5 4"/>');
 const today=Object.entries(lastReport.study.roadmap).find(([,v])=>v===lastReport.study.today);
 if(today)svg.push('<line x1="'+X(Number(today[0]))+'" x2="'+X(Number(today[0]))+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#d3a01b" stroke-width="2"/><text x="'+Math.min(W-100,X(Number(today[0]))+5)+'" y="16" fill="#d3a01b" font-size="12">Today</text>');
 series(points,"#4f94ff");series(overlay,"#e8a53b");
 return '<section class="panel"><h2>'+title(name)+'</h2>'+(note?'<p>'+esc(note)+'</p>':'')+'<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="'+title(name)+'" xmlns="http://www.w3.org/2000/svg">'+svg.join("")+'</svg></section>';
}
function cohort(name,data){
 const st=lastReport.study,dayRows=data.daily.map(([k,s,rev,n])=>row([off(k),st.roadmap[k]||"—",s.n,val(s.up),val(s.mean),pct(rev),n],st.roadmap[k]===st.today));
 const horizon=data.ladder.map(([label,s])=>row([label,s.n,val(s.up),val(s.mean),val(s.median),val(s.low),val(s.high)]));
 const current=Object.entries(st.overlay).map(([k,v])=>[+k,v]).sort((a,b)=>a[0]-b[0]);
 return '<h1>'+esc(name)+' · '+data.n+' usable releases</h1>'+
 table(name+" — Daily Roadmap",["Session","Calendar date","N","Up","Average return","Reversal","Reversal N"],dayRows,"T0 = reaction session. Yellow row marks today. Reversal requires two nonzero consecutive returns.")+
 chart(name+" — Average Cumulative Path",data.curve.map(([k,v])=>[k,v.mean]),{note:data.full_n+" complete-window releases · blue = historical average; gold = current price path (completed sessions only)",overlay:current})+
 chart(name+" — Daily Up Probability",data.daily.map(([k,v])=>[k,v.up]),{min:0,max:1,probability:true})+
 chart(name+" — Mean Daily Return",data.daily.map(([k,v])=>[k,v.mean]))+
 chart(name+" — Reversal Probability",data.daily.map(([k,v,rev])=>[k,rev]),{min:0,max:1,probability:true})+
 table(name+" — Run-up and Return Horizons",["Horizon","N","Up","Average return","Median","Low","High"],horizon,"Pre-event windows end at T−1; post-event windows begin at the T0 close. Overnight gaps are attributed only to timed before-open and after-close releases.");
}
function render(result,symbol,priceSource){
 lastReport=result;
 const st=result.study,p=st.focus_event,actual=result.coverage,position=Object.entries(st.roadmap).find(([,d])=>d===st.today);
 reportIdentity={symbol,period:"Earnings Report",type:"Earnings Research",source:symbol+" · "+priceSource+" · "+st.start+" to "+st.latest,coverage:st.valid_bars+" daily prices · "+st.rows.length+" usable events · "+result.calendarSource};
 const exclude=new Map(st.excluded.map(e=>[e.date,e.reason]));
 const calendarRows=st.calendar.map(e=>row([e.date,e.reaction||"—",e.timing,e.status,e.sources?.join(", ")||e.source,exclude.get(e.date)||((e.date_conflict||e.timing_conflict)?"Disputed; review required":e.status==="reported"&&st.rows.some(r=>r.date===e.date)?"Used":"Not in study")]));
 let html='<div class="cards">'+[["Usable releases",st.rows.length],["Confirmed dated releases",actual.reported],["Timed releases",actual.timed],["Proxy dates",actual.proxies]].map(([k,v])=>'<div class="metric">'+esc(k)+'<b>'+esc(v)+'</b></div>').join("")+'</div>';
 if(result.approximateFallback||st.include_unknown)html+='<section class="panel methodology"><h2>Approximate event study</h2><p>Includes date-only releases or filing-date proxies. They are not verified release reactions. Disputed dates remain excluded; earnings-attributed overnight gaps are suppressed for proxies.</p></section>';
 html+='<section class="panel"><h2>'+title("Roadmap Focus")+'</h2><p>'+esc(p?p.date+" · "+p.status+" · "+p.timing+" · reaction "+p.reaction:"No verified or estimated focus date")+'</p><p>'+esc(position?"WE ARE HERE — "+off(+position[0]):"Current trading session outside the focus window")+'</p></section>';
 if(st.rows.length)html+=cohort("All earnings",result.all)+cohort("Most recent 10",result.recent);
 else html+='<section class="panel"><h2>No usable earnings releases</h2><p>No statistical results are available—not zero returns. See Provider Status and the calendar audit below; use Refresh Sources to retry or import verified earnings dates.</p></section>';
 html+=table("Earnings Calendar and Release Audit",["Release date","Reaction session","Timing","Status","Source(s)","Disposition"],calendarRows,"Dates are deduplicated and labelled by provenance. Filing-date proxies and estimates are not verified announcements.");
 html+=table("Source and Conflict Audit",["Date","Decision","Matched date","Source"],result.calendarAudit.map(e=>row([e.date,e.reason,e.matched||"—",e.source||e.sources?.join(", ")||"Multiple sources"])));
 html+=table("Provider Status",["Provider","Status","Observations"],result.providerNotes.map(x=>row([x.provider,x.status,x.count])),"Source coverage may be incomplete. Filing dates are proxies, not confirmed release times.");
 html+='<section class="panel methodology"><h2>'+title("Methodology")+'</h2><p>Actual exchange sessions, including holidays and early closes. After-close releases move to the next session. Unknown timing and proxy dates are excluded unless an explicitly approximate study is selected. Missing daily bars are never shifted forward. No future prices are fabricated.</p><p>Data source: <a href="https://xoomar.com/markets/earnings" target="_blank" rel="noopener" style="color:inherit">XOOMAR</a> when listed in the audit.</p></section>';
 $('report').innerHTML=html;$('status').textContent=reportIdentity.source+" · "+reportIdentity.coverage;
}
function parseEvents(text,ticker){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(l=>l.trim()),head=lines.shift()||"";
 const sep=[",","\t",";"].find(s=>csvFields(head,s).map(csvHeader).includes("date"));
 if(!sep)throw Error("Earnings CSV requires Date, with optional Symbol, Timing, Status.");
 const columns=csvFields(head,sep).map(csvHeader),d=columns.indexOf("date"),t=columns.indexOf("timing"),s=columns.indexOf("status"),sym=columns.findIndex(x=>["ticker","symbol"].includes(x));
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const out=[];
 for(const line of lines){const a=csvFields(line,sep);if(sym>=0&&a[sym]&&normalizedSymbol(a[sym])!==ticker)continue;const date=csvDate(a[d]);let timing=(a[t]||"unknown").toLowerCase(),status=(a[s]||(date>=today?"scheduled":"reported")).toLowerCase();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!["before","after","during","unknown","bmo","amc","dmh"].includes(timing)||!["reported","scheduled","proxy","estimated"].includes(status))throw Error("Invalid earnings CSV date, timing or status.");
  out.push({date,timing,status});
 }
 if(!out.length)throw Error("No earnings CSV entries for "+ticker);return out;
}
async function run(refresh=false,useImport=false){
 const id=++requestVersion;$('load').disabled=true;$('refresh').disabled=true;
 try{
  const symbol=normalizedSymbol($('symbol').value),years=$('years').value,window=Number($('window').value);
  if(!useImport&&(!priceCache||priceCache.imported||priceCache.symbol!==symbol||priceCache.years!==years)){
   const result=await loadDailyPrice(symbol,years,{scope:"earnings",onProgress:s=>$('status').textContent=s,isCurrent:()=>id===requestVersion});
   if(!result||id!==requestVersion)return;
   priceCache={symbol,years,loadedYears:result.loadedYears,bars:result.data,source:(result.provider||"Market data")+" · "+result.loadedYears+" requested years"};
  }
  if(!priceCache||priceCache.symbol!==symbol)throw Error("Load a symbol or import matching daily prices.");
  const events=eventCSV?parseEvents(eventCSV,symbol):[];
  $('status').textContent="Loading earnings dates and aligning trading sessions…";
  const bars=priceCache.bars.filter(b=>b.time!=null&&Number(b.close)>0&&Number.isFinite(Number(b.close))).map(b=>({time:b.time,close:Number(b.close),open:b.open==null?undefined:Number(b.open)}));
  const r=await fetch("/api/earnings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol,years:years==="max"?20:Number(years),window,includeUnknown:$('approx').checked,autoFallback:$('fallback').checked,refresh,bars,events})});
  const answer=await r.json();if(!r.ok)throw Error(answer.error||"Earnings report unavailable.");if(id!==requestVersion)return;
  render(answer,symbol,priceCache.source);
 }catch(e){if(id===requestVersion){lastReport=null;reportIdentity=null;$('report').innerHTML="";$('status').textContent=e.message;}}
 finally{if(id===requestVersion){$('load').disabled=false;$('refresh').disabled=false;}}
}
$('load').onclick=()=>run();$('refresh').onclick=()=>run(true);$('symbol').addEventListener('keydown',e=>{if(e.key==="Enter")$('load').click();});
$('years').onchange=()=>{if(lastReport)run()};for(const k of ["window","approx","fallback"])$(k).onchange=()=>{if(priceCache)run(false,Boolean(priceCache.imported))};
$('csv').onchange=async()=>{try{const file=$('csv').files[0];if(!file)return;const rows=parseCSV(await file.text()),symbol=csvReportSymbol(rows,file.name);if(symbol===null)return;$('symbol').value=normalizedSymbol(symbol);priceCache={symbol:$('symbol').value,years:$('years').value,source:"IMPORTED CSV — "+file.name,bars:rows,imported:true};await run(false,true);}catch(e){$('status').textContent=e.message;}finally{$('csv').value="";}};
$('eventCsv').onchange=async()=>{try{const f=$('eventCsv').files[0];if(!f)return;const text=await f.text();parseEvents(text,normalizedSymbol($('symbol').value));eventCSV=text;await run(false,Boolean(priceCache?.imported));}catch(e){$('status').textContent=e.message;}finally{$('eventCsv').value="";}};
$('clearEvents').onclick=()=>{eventCSV=null;if(priceCache)run(false,Boolean(priceCache.imported))};
function reportFilename(){return reportIdentity.symbol.replace(/[^A-Z0-9._-]/g,"_")+"_WolfTrader_Earnings_Research_Report"}
initReportControls();
