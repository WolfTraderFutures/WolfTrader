"use strict";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pct=v=>typeof v==="number"&&Number.isFinite(v)?(100*v).toFixed(2)+"%":"—";
const off=k=>k===0?"T0":k>0?"T+"+k:"T"+k;
const timingLabel=t=>({before:"Before market open",after:"After market close",during:"During market hours",unknown:"Unknown announcement time"}[t]||"Unknown announcement time");
const color=v=>v>0?"pos":v<0?"neg":"";
let reportIdentity=null,priceCache=null,eventCSV=null,lastReport=null,requestVersion=0;
const title=(name)=>esc(reportIdentity.symbol+" — "+name);
function table(name,headers,rows,note=""){
 const cells=rows.map(r=>'<tr'+(r.current?' class="current"':'')+'>'+r.values.map(c=>'<td class="'+(c.color||'')+'">'+(c.highlight?'<strong style="display:inline-block;border:1px solid currentColor;border-radius:4px;padding:3px 7px">':'')+esc(c.value??c)+(c.highlight?'</strong>':'')+'</td>').join('')+'</tr>').join("");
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
function chart(name,points,{note="",min=null,max=null,overlay=[],probability=false,bars=false,reversal=false,trade=null}={}){
 const st=lastReport.study,count=points.length,wide=count>21;
 const dual=!bars&&overlay.some(x=>typeof x[1]==="number"&&Number.isFinite(x[1]));
 const W=Math.max(980,count*(wide?(bars?42:31):48)+170),H=wide?490:420,L=86,R=dual?92:46,T=trade?112:bars?88:76,B=wide?143:79;
 let [low,high]=axisRange(points,min,max);const [rightLow,rightHigh]=axisRange(overlay);
 if(trade){const pad=(high-low)*.28;low-=pad;high+=pad;}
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
 // A vertical session grid aligns every point and date. Stronger lines at
 // five-session increments help users orient without hiding individual dates.
 for(let k=first;k<=last;k++){
  const d=dateLabel(st.roadmap[k]),x=X(k),y=H-B+17,major=k%5===0;
  svg.push('<line class="session-grid" x1="'+x+'" x2="'+x+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#8397ac" stroke-width="'+(major?1.15:.7)+'" opacity="'+(major?.57:.26)+'"/>');
  if(wide)svg.push('<g transform="translate('+x+' '+y+') rotate(-90)"><title>'+esc(st.roadmap[k]||off(k))+'</title><text text-anchor="end" font-size="13" font-weight="650" fill="currentColor">'+esc(d)+'</text><text y="14" text-anchor="end" font-size="11" fill="currentColor" opacity=".85">'+off(k)+'</text></g>');
  else svg.push('<g><title>'+esc(st.roadmap[k]||off(k))+'</title><text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="13" font-weight="650" fill="currentColor">'+esc(d==="—"?d:d.split("/").slice(0,2).join("/"))+'</text><text x="'+x+'" y="'+(y+16)+'" text-anchor="middle" font-size="11" fill="currentColor" opacity=".85">'+off(k)+'</text></g>');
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
   const rotate=count>21?' transform="rotate(-90 '+x+' '+labelY+')"':'';
   svg.push('<text class="bar-value" x="'+x+'" y="'+labelY+'"'+rotate+' text-anchor="'+(count>21?"start":"middle")+'" font-size="'+(count>21||count<=11?13:11)+'" font-weight="650" fill="currentColor">'+pct(v)+'</text>');
  }
 }else{
  function series(arr,stroke,scale){let path="",previous=false;for(const [k,v] of arr){if(typeof v!=="number"||!Number.isFinite(v)){previous=false;continue;}path+=(previous?" L":" M")+X(k)+" "+scale(v);previous=true;}if(path)svg.push('<path d="'+path+'" fill="none" stroke="'+stroke+'" stroke-width="3"/>');}
  series(points,blue,Y);if(dual)series(overlay,gold,Y2);
  if(trade){
   const lookup=new Map(points);
   for(const [k,action] of [[trade.entry,trade.short?"SHORT":"BUY"],[trade.exit,trade.short?"COVER":"SELL"]]){
    const v=lookup.get(k);if(typeof v!=="number"||!Number.isFinite(v))continue;
    const x=X(k),y=Y(v),up=action==="BUY"||action==="COVER",ink=up?"#26b087":"#d85867";
    const tip=y+(up?3:-3),tail=y+(up?28:-28),base=tip+(up?9:-9);
    const anchor=x<L+80?"start":x>W-R-80?"end":"middle";
    svg.push('<g class="trade-arrow"><title>'+esc(action+" "+(st.roadmap[k]||off(k)))+'</title><circle cx="'+x+'" cy="'+y+'" r="4" fill="'+ink+'" stroke="currentColor" stroke-width="1"/><line x1="'+x+'" x2="'+x+'" y1="'+tail+'" y2="'+base+'" stroke="'+ink+'" stroke-width="3"/><path d="M'+x+' '+tip+' L'+(x-7)+' '+base+' L'+(x+7)+' '+base+' Z" fill="'+ink+'"/><text x="'+x+'" y="'+(tail+(up?13:-5))+'" text-anchor="'+anchor+'" font-size="13" font-weight="750" fill="'+ink+'">'+esc(action+" "+(st.roadmap[k]?dateLabel(st.roadmap[k]):off(k)))+'</text></g>');
   }
  }
  svg.push('<text x="'+L+'" y="17" font-size="13" font-weight="600" fill="'+blue+'">Historical average price (%)'+(dual?" — left axis":"")+'</text>');
  if(dual)svg.push('<text x="'+(W-R)+'" y="17" text-anchor="end" font-size="13" font-weight="600" fill="'+gold+'">Current price path (%) — right axis</text>');
  if(trade){svg.push('<text x="'+L+'" y="43" font-size="19" font-weight="750" fill="currentColor">'+esc("Win rate: "+pct(trade.win))+'</text>');svg.push('<text x="'+L+'" y="66" font-size="19" font-weight="750" fill="currentColor">'+esc("Average trade return: "+pct(trade.mean))+'</text>');}
 }
 if(st.focus_event&&first<=0&&last>=0)svg.push('<text x="'+X(0)+'" y="'+(T-8)+'" text-anchor="middle" font-size="12" font-weight="700" fill="#40aa76">Earnings reaction (T0)</text>');
 if(today){const x=X(Number(today[0]));svg.push('<line x1="'+x+'" x2="'+x+'" y1="'+T+'" y2="'+(H-B)+'" stroke="'+gold+'" stroke-width="2"/><text x="'+x+'" y="'+(T-24)+'" text-anchor="middle" fill="'+gold+'" font-size="12" font-weight="700">Today</text>');}
 return '<section class="panel"><h2>'+title(name)+'</h2>'+(note?'<p>'+esc(note)+'</p>':'')+(st.focus_event?'<p><strong>Announcement:</strong> '+esc(st.focus_event.date+' · '+timingLabel(st.focus_event.timing))+' | <strong>Reaction (T0):</strong> '+esc(st.focus_event.reaction||'Unknown')+'</p>':'')+(bars&&wide?'<p>Scroll horizontally to read every session and value at full size.</p>':'')+'<svg viewBox="0 0 '+W+' '+H+'" width="100%" style="min-width:'+(bars&&wide?W:0)+'px" role="img" aria-label="'+title(name)+'" xmlns="http://www.w3.org/2000/svg">'+svg.join("")+'</svg></section>';
}
function efficiencyPanel(name,data,st){
 const e=data.efficiency;if(!e)return "";
 const day=k=>st.roadmap[k]?st.roadmap[k]+" ("+off(k)+")":off(k);
 const definitions=[["Best average return · Long","returnLong"],["Best average return · Short","returnShort"],["Highest probability · Long","probabilityLong"],["Highest probability · Short","probabilityShort"]];
 const rows=definitions.map(([label,key])=>{const w=e.winners[key];return row(w?[label,day(w.entry),day(w.exit),{value:pct(w.win),highlight:key.startsWith("probability")},{...val(w.mean),highlight:key.startsWith("return")},val(w.best),val(w.worst),w.n]:[label,"—","—","—","—","—","—",0]);});
 return table(name+" — Earnings Efficiency Test",["Ranking","Entry close","Exit close","Win %","Average return","Best trade","Worst trade","N"],rows,e.pairs+" entry/exit pairs tested on "+e.n+" identical complete historical windows. Dates align to the displayed earnings reaction date. Long = buy then sell; short = short then cover. Return rankings favor earlier entry when average returns differ from the exact best by no more than 0.01 percentage point (one basis point). Probability ranks retain their exact win-rate ordering. In-sample rankings, not forecasts; before fees and borrow costs.");
}
function efficiencyCharts(name,data,st){
 const e=data.efficiency;if(!e||!e.n)return "";
 const definitions=[["Most profitable long","returnLong",false],["Most profitable short","returnShort",true],["Highest probability long","probabilityLong",false],["Highest probability short","probabilityShort",true]];
 const date=k=>st.roadmap[k]?st.roadmap[k]+" ("+off(k)+")":off(k);
 return definitions.map(([label,key,short])=>{
  const w=e.winners[key];if(!w||!w.path)return "";
  const action=short?"SHORT":"BUY",exit=short?"COVER":"SELL";
  const tieNote=w.tiedCount>1?" · Near-tie rule: "+w.tiedCount+" combinations within 0.01 percentage point of the exact best ("+pct(w.strictBestMean)+"); earliest entry selected.":"";
  return chart(name+" — "+label,w.path,{trade:{entry:w.entry,exit:w.exit,short,win:w.win,mean:w.mean,n:w.n},note:action+" "+date(w.entry)+" → "+exit+" "+date(w.exit)+" · Win rate "+pct(w.win)+" · Average trade return "+pct(w.mean)+" · N="+w.n+tieNote+". Historical average price rebased to the entry close; dates mapped to the displayed earnings reaction. In-sample ranking, not a forecast."});
 }).join("");
}
function cohort(name,data){
 const st=lastReport.study,dayRows=data.daily.map(([k,s,rev,n])=>row([st.roadmap[k]||"—",off(k),s.n,val(s.up),val(s.mean),pct(rev),n],st.roadmap[k]===st.today));
 const horizon=data.ladder.map(([label,s])=>row([label,s.n,val(s.up),val(s.mean),val(s.median),val(s.low),val(s.high)]));
 const current=Object.entries(st.overlay).map(([k,v])=>[+k,v]).sort((a,b)=>a[0]-b[0]);
 return '<h1>'+esc(name)+' · '+data.n+' usable releases</h1>'+
 chart(name+" — Average Cumulative Path",data.curve.map(([k,v])=>[k,v.mean]),{note:data.full_n+" complete-window releases · Blue = historical average (left axis); gold = current completed price path (right axis when present). Independent scales; compare shapes, not relative magnitudes."+(current.length?"":" No completed actual price path is available in the selected event window."),overlay:current})+
 chart(name+" — Daily Up Probability",data.daily.map(([k,v])=>[k,v.up]),{min:0,max:1,probability:true,bars:true,note:"Green = at least 50% up; red = below 50%. Values printed on every available bar."})+
 chart(name+" — Mean Daily Return",data.daily.map(([k,v])=>[k,v.mean]),{bars:true,note:"Green = positive; red = negative. Values printed on every available bar."})+
 efficiencyCharts(name,data,st)+
 efficiencyPanel(name,data,st)+
 table(name+" — Daily Roadmap",["Trading date","Session","N","Up","Average return","Reversal","Reversal N"],dayRows,"Dates are for the displayed earnings reaction. T0 = reaction session: same session for before-open releases, next trading session for after-close releases. Highlight marks today. Reversal requires two nonzero consecutive returns.")+
 chart(name+" — Reversal Probability",data.daily.map(([k,v,rev])=>[k,rev]),{min:0,max:1,probability:true,bars:true,reversal:true})+
 table(name+" — Run-up and Return Horizons",["Horizon","N","Up","Average return","Median","Low","High"],horizon,"Pre-event windows end at T−1; post-event windows begin at the T0 close. Overnight gaps are attributed only to timed before-open and after-close releases.");
}
function render(result,symbol,priceSource){
 lastReport=result;
 const st=result.study,p=st.focus_event,actual=result.coverage,position=Object.entries(st.roadmap).find(([,d])=>d===st.today);
 const recent=st.calendar.filter(e=>["reported","proxy"].includes(e.status)&&!e.date_conflict&&!e.timing_conflict&&e.reaction&&e.date<=st.today).at(-1);
 const upcoming=st.upcoming[0];
 $('focus').querySelector('[value="recent"]').textContent="Most recent earnings"+(recent?" — "+recent.date:"");
 $('focus').querySelector('[value="upcoming"]').textContent="Upcoming earnings"+(upcoming?" — "+upcoming.date:"");
 reportIdentity={symbol,period:"Earnings Report",type:"Earnings Research",source:symbol+" · "+priceSource+" · "+st.start+" to "+st.latest,coverage:st.valid_bars+" daily prices · "+st.rows.length+" usable events · "+result.calendarSource};
 const exclude=new Map(st.excluded.map(e=>[e.date,e.reason]));
 const calendarRows=st.calendar.map(e=>row([e.date,e.reaction||"—",timingLabel(e.timing),e.status,e.sources?.join(", ")||e.source,exclude.get(e.date)||((e.date_conflict||e.timing_conflict)?"Disputed; review required":e.status==="reported"&&st.rows.some(r=>r.date===e.date)?"Used":"Not in study")]));
 let html='<div class="cards">'+[["Usable releases",st.rows.length],["Confirmed dated releases",actual.reported],["Timed releases",actual.timed],["Proxy dates",actual.proxies]].map(([k,v])=>'<div class="metric">'+esc(k)+'<b>'+esc(v)+'</b></div>').join("")+'</div>';
 if(result.approximateFallback||st.include_unknown)html+='<section class="panel methodology"><h2>Approximate event study</h2><p>Includes date-only releases or filing-date proxies. They are not verified release reactions. Disputed dates remain excluded; earnings-attributed overnight gaps are suppressed for proxies.</p></section>';
 html+='<section class="panel"><h2>'+title("Roadmap Focus")+'</h2><p>'+esc(p?"Earnings release: "+p.date+" · "+p.status+" · "+timingLabel(p.timing)+" · Reaction session (T0): "+p.reaction:"No earnings date available for the selected focus")+'</p><p>'+esc(position?"WE ARE HERE — "+st.today+" ("+off(+position[0])+")":"Current trading session outside the focus window")+'</p></section>';
 if(st.rows.length){html+=cohort("All earnings",result.all);if(st.rows.length>10)html+=cohort("Most recent 10 earnings",result.recent);}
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
  const r=await fetch("/api/earnings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol,years:years==="max"?20:Number(years),window,focusMode:$('focus').value,includeUnknown:$('approx').checked,autoFallback:$('fallback').checked,refresh,bars,events})});
  const answer=await r.json();if(!r.ok)throw Error(answer.error||"Earnings report unavailable.");if(id!==requestVersion)return;
  render(answer,symbol,priceCache.source);
 }catch(e){if(id===requestVersion){lastReport=null;reportIdentity=null;$('report').innerHTML="";$('status').textContent=e.message;}}
 finally{if(id===requestVersion){$('load').disabled=false;$('refresh').disabled=false;}}
}
$('load').onclick=()=>run();$('refresh').onclick=()=>run(true);$('symbol').addEventListener('keydown',e=>{if(e.key==="Enter")$('load').click();});
$('years').onchange=()=>{if(lastReport)run()};for(const k of ["window","focus","approx","fallback"])$(k).onchange=()=>{if(priceCache)run(false,Boolean(priceCache.imported))};
$('csv').onchange=async()=>{try{const file=$('csv').files[0];if(!file)return;const rows=parseCSV(await file.text()),symbol=csvReportSymbol(rows,file.name);if(symbol===null)return;$('symbol').value=normalizedSymbol(symbol);priceCache={symbol:$('symbol').value,years:$('years').value,source:"IMPORTED CSV — "+file.name,bars:rows,imported:true};await run(false,true);}catch(e){$('status').textContent=e.message;}finally{$('csv').value="";}};
$('eventCsv').onchange=async()=>{try{const f=$('eventCsv').files[0];if(!f)return;const text=await f.text();parseEvents(text,normalizedSymbol($('symbol').value));eventCSV=text;await run(false,Boolean(priceCache?.imported));}catch(e){$('status').textContent=e.message;}finally{$('eventCsv').value="";}};
$('clearEvents').onclick=()=>{eventCSV=null;if(priceCache)run(false,Boolean(priceCache.imported))};
function reportFilename(){return reportIdentity.symbol.replace(/[^A-Z0-9._-]/g,"_")+"_WolfTrader_Earnings_Research_Report"}
initReportControls();
