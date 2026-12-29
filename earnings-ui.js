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
function dateLabel(date){if(!date)return "—";const [y,m,d]=date.split("-");return Number(m)+"/"+Number(d)+"/"+y.slice(2);}
function axisRange(data,min=null,max=null){
 const nums=data.map(x=>x[1]).filter(v=>typeof v==="number"&&Number.isFinite(v));
 let lo=min??Math.min(0,...nums),hi=max??Math.max(0,...nums);
 if(hi===lo){lo-=.01;hi+=.01;}
 const pad=(hi-lo)*.10;
 if(min===null&&lo<0)lo-=pad;
 if(max===null&&hi>0)hi+=pad;
 return [lo,hi];
}
function chart(name,points,{note="",min=null,max=null,overlay=[],probability=false,bars=false,reversal=false}={}){
 const st=lastReport.study,count=points.length,wide=count>21;
 const dual=!bars&&overlay.some(x=>typeof x[1]==="number"&&Number.isFinite(x[1]));
 const W=Math.max(980,count*(wide?27:48)+170),H=wide?445:400,L=86,R=dual?92:46,T=bars?80:58,B=wide?114:79;
 const [low,high]=axisRange(points,min,max),[rightLow,rightHigh]=axisRange(overlay);
 const first=points[0]?.[0]??-20,last=points.at(-1)?.[0]??20;
 const step=(W-L-R)/Math.max(1,last-first+1);
 const X=k=>L+step*(k-first+.5),Y=v=>T+(H-T-B)*(high-v)/(high-low),Y2=v=>T+(H-T-B)*(rightHigh-v)/(rightHigh-rightLow);
 const svg=[];
 const blue="#4f94ff",gold="#d3a01b";
 for(let i=0;i<=4;i++){
  const v=low+(high-low)*i/4;
  svg.push('<line x1="'+L+'" y1="'+Y(v)+'" x2="'+(W-R)+'" y2="'+Y(v)+'" stroke="#687a8d" opacity=".40"/><text x="'+(L-9)+'" y="'+(Y(v)+4)+'" text-anchor="end" fill="'+(dual?blue:"currentColor")+'" font-size="12">'+pct(v)+'</text>');
  if(dual){const q=rightLow+(rightHigh-rightLow)*i/4;svg.push('<text x="'+(W-R+9)+'" y="'+(Y2(q)+4)+'" text-anchor="start" fill="'+gold+'" font-size="12">'+pct(q)+'</text>');}
 }
 // Every bar has an actual trading date; session offsets are secondary.
 for(let k=first;k<=last;k++){
  const d=dateLabel(st.roadmap[k]),x=X(k),y=H-B+16;
  if(wide)svg.push('<g transform="translate('+x+' '+y+') rotate(-60)"><text text-anchor="end" font-size="12" font-weight="600" fill="currentColor">'+esc(d)+'</text><text y="13" text-anchor="end" font-size="10" fill="currentColor" opacity=".8">'+off(k)+'</text></g>');
  else svg.push('<text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="12" font-weight="600" fill="currentColor">'+esc(d)+'</text><text x="'+x+'" y="'+(y+15)+'" text-anchor="middle" font-size="10" fill="currentColor" opacity=".8">'+off(k)+'</text>');
 }
 if(probability)svg.push('<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(.5)+'" y2="'+Y(.5)+'" stroke="#8093aa" stroke-dasharray="4 5"/>');
 else if(low<=0&&high>=0)svg.push('<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(0)+'" y2="'+Y(0)+'" stroke="#8093aa" stroke-width="1.2"/>');
 if(first<=0&&last>=0)svg.push('<line x1="'+X(0)+'" x2="'+X(0)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#40aa76" stroke-width="2" stroke-dasharray="5 4"/>');
 const today=Object.entries(st.roadmap).find(([,v])=>v===st.today);
 if(bars){
  const zero=Y(0),bw=Math.min(44,step*.72);
  for(const [k,v] of points){
   if(typeof v!=="number"||!Number.isFinite(v))continue;
   const x=X(k),y=Y(v),negative=v<0,ink=reversal?"#718cc6":(probability?v>=.5:v>=0)?"#26b087":"#d85867";
   svg.push('<rect class="earnings-bar" x="'+(x-bw/2)+'" y="'+Math.min(y,zero)+'" width="'+bw+'" height="'+Math.max(1,Math.abs(zero-y))+'" rx="1.5" fill="'+ink+'"><title>'+esc(dateLabel(st.roadmap[k])+" · "+off(k)+" · "+pct(v))+'</title></rect>');
   const labelY=negative?y+13:y-6;
   const rotate=count>31?' transform="rotate(-65 '+x+' '+labelY+')"':'';
   svg.push('<text class="bar-value" x="'+x+'" y="'+labelY+'"'+rotate+' text-anchor="'+(count>31?"start":"middle")+'" font-size="11" font-weight="600" fill="currentColor">'+pct(v)+'</text>');
  }
 }else{
  function series(arr,stroke,scale){let path="",previous=false;for(const [k,v] of arr){if(typeof v!=="number"||!Number.isFinite(v)){previous=false;continue;}path+=(previous?" L":" M")+X(k)+" "+scale(v);previous=true;}if(path)svg.push('<path d="'+path+'" fill="none" stroke="'+stroke+'" stroke-width="3"/>');}
  series(points,blue,Y);if(dual)series(overlay,gold,Y2);
  svg.push('<text x="'+L+'" y="17" font-size="13" font-weight="600" fill="'+blue+'">Historical average (%)'+(dual?" — left axis":"")+'</text>');
  if(dual)svg.push('<text x="'+(W-R)+'" y="17" text-anchor="end" font-size="13" font-weight="600" fill="'+gold+'">Current price path (%) — right axis</text>');
 }
 if(today){const x=X(Number(today[0]));svg.push('<line x1="'+x+'" x2="'+x+'" y1="'+T+'" y2="'+(H-B)+'" stroke="'+gold+'" stroke-width="2"/><text x="'+Math.min(W-R-46,x+5)+'" y="'+(bars?17:44)+'" fill="'+gold+'" font-size="12" font-weight="700">Today</text>');}
 return '<section class="panel"><h2>'+title(name)+'</h2>'+(note?'<p>'+esc(note)+'</p>':'')+'<svg viewBox="0 0 '+W+' '+H+'" width="100%" style="min-width:'+(bars&&count>41?Math.min(W,1550):0)+'px" role="img" aria-label="'+title(name)+'" xmlns="http://www.w3.org/2000/svg">'+svg.join("")+'</svg></section>';
}
function efficiencyPanel(name,data,st){
 const e=data.efficiency;if(!e)return "";
 const day=k=>st.roadmap[k]?st.roadmap[k]+" ("+off(k)+")":off(k);
 const definitions=[["Highest probability · Long","probabilityLong"],["Highest probability · Short","probabilityShort"],["Best average return · Long","returnLong"],["Best average return · Short","returnShort"]];
 const rows=definitions.map(([label,key])=>{const w=e.winners[key];return row(w?[label,day(w.entry),day(w.exit),pct(w.win),val(w.mean),val(w.best),val(w.worst),w.n]:[label,"—","—","—","—","—","—",0]);});
 return table(name+" — Earnings Efficiency Test",["Ranking","Entry close","Exit close","Win %","Average return","Best trade","Worst trade","N"],rows,e.pairs+" entry/exit pairs tested on "+e.n+" identical complete historical windows. Dates align to the displayed earnings reaction date. Long = buy then sell; short = short then cover. In-sample rankings, not forecasts; before fees and borrow costs.");
}
function cohort(name,data){
 const st=lastReport.study,dayRows=data.daily.map(([k,s,rev,n])=>row([st.roadmap[k]||"—",off(k),s.n,val(s.up),val(s.mean),pct(rev),n],st.roadmap[k]===st.today));
 const horizon=data.ladder.map(([label,s])=>row([label,s.n,val(s.up),val(s.mean),val(s.median),val(s.low),val(s.high)]));
 const current=Object.entries(st.overlay).map(([k,v])=>[+k,v]).sort((a,b)=>a[0]-b[0]);
 return '<h1>'+esc(name)+' · '+data.n+' usable releases</h1>'+
 efficiencyPanel(name,data,st)+
 table(name+" — Daily Roadmap",["Trading date","Session","N","Up","Average return","Reversal","Reversal N"],dayRows,"Dates are for the displayed earnings reaction. T0 = reaction session. Highlight marks today. Reversal requires two nonzero consecutive returns.")+
 chart(name+" — Average Cumulative Path",data.curve.map(([k,v])=>[k,v.mean]),{note:data.full_n+" complete-window releases · Blue = historical average (left axis); gold = current completed price path (right axis when present). Independent scales; compare shapes, not relative magnitudes.",overlay:current})+
 chart(name+" — Daily Up Probability",data.daily.map(([k,v])=>[k,v.up]),{min:0,max:1,probability:true,bars:true,note:"Green = at least 50% up; red = below 50%. Values printed on every available bar."})+
 chart(name+" — Mean Daily Return",data.daily.map(([k,v])=>[k,v.mean]),{bars:true,note:"Green = positive; red = negative. Values printed on every available bar."})+
 chart(name+" — Reversal Probability",data.daily.map(([k,v,rev])=>[k,rev]),{min:0,max:1,probability:true,bars:true,reversal:true})+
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
 html+='<section class="panel"><h2>'+title("Roadmap Focus")+'</h2><p>'+esc(p?"Earnings release: "+p.date+" · "+p.status+" · "+p.timing+" · Reaction session: "+p.reaction:"No verified or estimated focus date")+'</p><p>'+esc(position?"WE ARE HERE — "+st.today+" ("+off(+position[0])+")":"Current trading session outside the focus window")+'</p></section>';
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
