"use strict";
const $=id=>document.getElementById(id),signs=["♈ Aries","♉ Taurus","♊ Gemini","♋ Cancer","♌ Leo","♍ Virgo","♎ Libra","♏ Scorpio","♐ Sagittarius","♑ Capricorn","♒ Aquarius","♓ Pisces"],phases=["New Moon","First Quarter","Full Moon","Third Quarter"],keys=["profitableLong","profitableShort","probabilityLong","probabilityShort"],titles=["Most profitable long","Most profitable short","Highest probability long","Highest probability short"];
let report=null,selected="phase",charts=[],projectionCharts=[],masterChart=null,masterMonth=null,masterCursor=null,masterSelection=null,masterFilter="all",showTradingDay=false,comparisonCriterion="probability",printing=false,csvText=null,fileVersion=0,providerSymbol="MU",uploadSymbol="IMPORTED_CSV",sourceMode="provider",analysisController=null;
const {cycleShape,normalizePath,windowRanges,formatInstant,tradeArrowGeometry,windowMarker,compactTimelineStamp,buildProjection,projectionAt,planningRows}=LunarCycleDisplay;
const EASTERN="America/New_York",displayZone=()=>$("display-zone").value||EASTERN,normalized=()=>$("cycle-display").value==="normalized";
const phaseGlyphs=["🌑","🌒","🌓","🌔","🌕","🌖","🌗","🌘"];
const fmt=v=>formatInstant(v,displayZone()),holding=()=>report.holdingUnit==="bars"?"bars":"sessions";
const closeLabel=v=>v?fmt(v):"Session unverified";
const pct=x=>Number.isFinite(x)?x.toFixed(2)+"%":"—",num=x=>Number.isFinite(x)?x.toFixed(1):"—",angle=x=>((x%360)+360)%360,lab=(mode,x)=>mode==="zodiac"?signs[Math.floor(angle(x)/30)]+" "+(angle(x)%30).toFixed(0)+"°":(x===360?"360° / New Moon":x%90===0?x+"° / "+phases[x/90]:x+"°"),datestr=x=>x?x.date+" "+x.time+" "+x.zone:"—";
function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
function add(p,tag,cls,text){const node=el(tag,cls,text);p.append(node);return node;}
function btn(p,label,fn){const b=add(p,"button","",label);b.type="button";b.addEventListener("click",fn);return b;}
function download(blob,name){const url=URL.createObjectURL(blob),a=el("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function notice(msg,error=false){$("status").textContent=msg;$("status").classList.toggle("lc-error",error);}
async function copyText(text){try{await navigator.clipboard.writeText(text);notice("Copied to clipboard.");}catch{notice("Clipboard unavailable in this browser. Use Download CSV instead.",true);}}
function panel(parent,title,subtitle){const p=add(parent,"section","panel"),head=add(p,"div","lc-heading"),labels=add(head,"div");add(labels,"h2","",title);if(subtitle)add(labels,"small","",subtitle);return {p,head};}
function cycleName(mode){return mode==="phase"?"Lunar phase (True Lunar Phase)":mode==="combined"?"True Lunar Phase + Zodiac":"Lunar zodiac";}
function criterionName(){return comparisonCriterion==="probability"?"Highest probability":"Most profitable";}
function reportHistory(){return (report.source==="csv"?fmt(report.start):report.start)+" → "+(report.source==="csv"?fmt(report.end):report.end);}
function reportInterval(){return report.source==="csv"?(report.interval==="daily"?"Daily":report.interval+"-minute")+" bars · "+(report.session==="nyse"?"NYSE regular":"Observed sessions"):"Daily bars · NYSE regular";}
function setupText(mode,w){return lab(mode,w.entry)+" → "+lab(mode,w.exit)+" · "+w.span+"° · "+w.samples+" trades · Win rate "+pct(w.winRate)+" · Avg. gross return "+pct(w.averageReturn);}
const directionLabel=d=>d==="long"?"Long":d==="short"?"Short":"—";
const occurrenceSelections=new WeakMap();
const occurrenceColumns=["Direction","Status","Entry crossing","Entry trade close","Exit crossing","Exit trade close","Historical win rate","Avg. gross return","Trading sessions"];
function occurrences(w){return [...(w.recent||[]),...(w.upcoming||[])];}
function occurrenceRows(w){return occurrences(w).map(v=>[directionLabel(w.direction),v.status||"Upcoming",fmt(v.entryUTC),closeLabel(v.entryCloseUTC),fmt(v.exitUTC),closeLabel(v.exitCloseUTC),pct(w.winRate),pct(w.averageReturn),v.sessions??"—"]);}
function nextRowClass(direction){return direction==="long"?"lc-next-long":"lc-next-short";}
function occurrenceTable(p,w,onSelect){
 const next=occurrences(w).findIndex(v=>v.status==="Upcoming"||v.status==="Session unverified"),rows=occurrenceRows(w);if(next>=0)rows[next][1]=rows[next][1]+" · Next trade";
 return table(p,occurrenceColumns,rows,null,{initial:occurrenceSelections.get(w)??next,direction:()=>w.direction,onSelect:i=>{occurrenceSelections.set(w,i);onSelect?.(i);}});
}
function setupHeading(title,w){return title+" · Win rate "+pct(w.winRate)+" · Avg. return "+pct(w.averageReturn);}
function exportPalette(){const light=printing||document.body.classList.contains("light");return {bg:light?"#ffffff":"#111d2e",fg:light?"#28384d":"#e6ebf4",muted:light?"#526174":"#b3c1d4",grid:light?"#dbe3ec":"#314259",blue:light?"#2269bd":"#67aaf7",gold:light?"#a36b00":"#f0bf5f",green:light?"#147c55":"#5bd1a5",red:light?"#b73e4b":"#fb8b98",purple:light?"#7a348f":"#bf9cf2",amber:light?"#9b6700":"#eeb759"};}
function composeExport(c,meta){
 const out=el("canvas"),W=c.width,P=exportPalette(),pad=30,rows=[
  "WolfTrader Futures  |  Lunar Cycle Analysis",
  report.symbol+"  ·  "+cycleName(meta.mode)+"  ·  "+meta.title,
  "History: "+reportHistory()+"  |  "+reportInterval(),
  "As of: "+fmt(report.now)+"  |  Zone: "+displayZone()+"  |  Source: "+report.provider,
  ...meta.lines.filter(Boolean)
 ],line=25,head=rows.length*line+26,legendRows=meta.legends||[],foot=legendRows.length*25+36;
 out.width=W;out.height=head+c.height+foot;const ctx=out.getContext("2d");ctx.fillStyle=P.bg;ctx.fillRect(0,0,W,out.height);ctx.textAlign="left";ctx.textBaseline="middle";
 rows.forEach((s,i)=>{ctx.font=i===0?"bold 18px system-ui":i===1?"bold 27px system-ui":"18px system-ui";ctx.fillStyle=i===0?P.blue:i===1?P.fg:P.muted;ctx.fillText(s,pad,20+i*line,W-2*pad);});
 ctx.fillStyle=P.grid;ctx.fillRect(pad,head-8,W-2*pad,1);ctx.drawImage(c,0,head);
 legendRows.forEach((items,i)=>{let x=pad;for(const [color,label] of items){ctx.fillStyle=P[color]||color;ctx.fillRect(x,head+c.height+10+i*25,18,5);ctx.textAlign="left";ctx.font="16px system-ui";ctx.fillStyle=P.fg;ctx.fillText(label,x+25,head+c.height+13+i*25);x+=35+ctx.measureText(label).width;}});
 ctx.fillStyle=P.muted;ctx.font="15px system-ui";ctx.textAlign="center";ctx.fillText(meta.note||"Historical study · gross returns before costs · not a prediction",W/2,out.height-13,W-2*pad);return out;
}
function imageActions(controls,c,meta,filename){
 btn(controls,"Copy image",async()=>{try{const b=await new Promise(resolve=>composeExport(c,meta()).toBlob(resolve,"image/png"));if(!b)throw Error("Image export failed");await navigator.clipboard.write([new ClipboardItem({"image/png":b})]);notice("Chart with report header copied.");}catch{notice("Clipboard unavailable. Use PNG instead.",true);}});
 btn(controls,"PNG",()=>composeExport(c,meta()).toBlob(b=>{if(b)download(b,filename());else notice("Image export failed.",true);},"image/png"));
}
function chartMetadata(o){
 const w=o.window||o.setupWindow,r=report.results.find(r=>r.mode===o.mode),line=o.kind==="line",mode=o.normalized?"Normalized detrended profile (0–100)":o.kind==="probability"?"Positive underlying segment frequency (%)":o.kind==="bar"?"Mean underlying segment return (%)":o.kind==="window"?"Selected-cohort mean gross return (%)":"Historical cumulative mean return (%)";
 const base=[mode+"  ·  "+r.step+"° boundaries  ·  "+r.completeCycles+" complete cycles",w?setupText(o.mode,w):null];
 const legend=line?[[["blue",o.normalized?"Normalized historical profile":"Historical average"],...(o.series.some(s=>s.color==="gold")?[["gold","Current raw return (right axis)"]]:[]),...(o.marker!==undefined?[["gold","Current lunar position"]]:[])]]:o.kind==="window"?[[[o.direction==="long"?"green":"red","Selected-cohort mean return"]]]:[];
 if(w&&line)legend.push([["green","Buy / cover"],["red","Sell / short"]]);
 return {mode:o.mode,title:o.title,lines:base,legends:legend};
}
function makeChart(parent,head,opts,small=false){const c=add(parent,"canvas","lc-chart");c.width=small?1000:1600;c.height=small?610:620;c.setAttribute("role","img");c.setAttribute("aria-label",opts.title);const controls=add(head,"div","chart-actions");const filename=()=>report.symbol+"_"+opts.mode+"_"+opts.title.replace(/[^a-z0-9]+/gi,"_")+".png";
 imageActions(controls,c,()=>chartMetadata(opts),filename);charts.push({c,opts,small});draw(c,opts,small);return c;}
function drawTradeArrow(ctx,action,xx,yy,L,R,T,B,head=20,shaft=12,width=9){
 const g=tradeArrowGeometry(action,yy,T,B,head,shaft);
 // Keep each arrow centered on the exact data point, including extrema.
 const ax=xx;
 ctx.beginPath();ctx.moveTo(ax,g.tip);ctx.lineTo(ax-width,g.base);ctx.lineTo(ax+width,g.base);ctx.closePath();ctx.fill();
 ctx.fillRect(ax-3,Math.min(g.base,g.tail),6,Math.abs(g.tail-g.base));
 return {...g,x:ax};
}
function draw(c,o,small){const light=printing||document.body.classList.contains("light"),ctx=c.getContext("2d"),W=c.width,H=c.height,bg=light?"#ffffff":"#111d2e",fg=light?"#28384d":"#d5deeb",muted=light?"#526174":"#aab8cb",grid=light?"#dbe3ec":"#314259",blue=light?"#2269bd":"#67aaf7",gold=light?"#a36b00":"#f0bf5f",green=light?"#147c55":"#5bd1a5",red=light?"#b73e4b":"#fb8b98";
 ctx.clearRect(0,0,W,H);ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 const dual=o.kind==="line"&&o.series.some(s=>s.color==="gold"),L=small?100:105,R=W-(dual?112:42),trade=!!o.window||o.kind==="window",T=trade?100:55,B=H-(trade?169:112),tickPad=trade?64:0,span=o.span||360,x=a=>L+a/span*(R-L);
 const values=o.series.filter(s=>!dual||s.color!=="gold").flatMap(s=>s.values.map(p=>p.y)).filter(Number.isFinite),force=o.kind==="probability",fixed=force||o.normalized;
 let lo=fixed?0:Math.min(0,...values),hi=fixed?100:Math.max(0,...values);if(lo===hi){lo-=1;hi+=1;}if(!fixed){const pad=(hi-lo)*.13;lo-=pad;hi+=pad;}
 const y=v=>B-(v-lo)/(hi-lo)*(B-T);let yg=y;
 if(dual){const v=o.series.find(s=>s.color==="gold").values.map(p=>p.y).filter(Number.isFinite);let gl=Math.min(0,...v),gh=Math.max(0,...v);if(gl===gh){gl-=1;gh+=1;}const pad=(gh-gl)*.13;gl-=pad;gh+=pad;yg=v=>B-(v-gl)/(gh-gl)*(B-T);ctx.font="22px system-ui";ctx.fillStyle=gold;ctx.textAlign="left";ctx.textBaseline="middle";for(let i=0;i<=5;i++){const val=gl+(gh-gl)*i/5;ctx.fillText(val.toFixed(1)+"%",R+9,yg(val));}ctx.font="bold 22px system-ui";ctx.textAlign="right";ctx.fillText("Current %",W-12,24);ctx.textAlign="left";ctx.fillStyle=blue;ctx.fillText(o.normalized?"Normalized 0–100":"Historical %",L,24);}
 ctx.font="22px system-ui";ctx.textAlign="right";ctx.textBaseline="middle";
 for(let i=0;i<=5;i++){const v=lo+(hi-lo)*i/5,yy=y(v);ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,yy);ctx.lineTo(R,yy);ctx.stroke();ctx.fillStyle=dual?blue:muted;ctx.fillText(v.toFixed(fixed?0:1)+(o.normalized?"":"%"),L-10,yy);}
 if(lo<=0&&hi>=0){ctx.strokeStyle=muted;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(L,y(0));ctx.lineTo(R,y(0));ctx.stroke();}
 const tick=o.kind==="window"?Math.max(o.step,Math.ceil(span/o.step/5)*o.step):o.mode==="zodiac"?30:90;
 const ticks=[];for(let a=0;a<=span;a+=tick)ticks.push(a);if(ticks.at(-1)!==span){if(span-ticks.at(-1)<tick*.45)ticks.pop();ticks.push(span);}
 for(const a of ticks){const xx=x(a);ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.textAlign=a===0?"left":a===span?"right":"center";ctx.fillStyle=fg;ctx.font=(small?21:24)+"px system-ui";const absolute=(o.start||0)+a;if(o.mode==="zodiac"){const s=signs[Math.floor(angle(absolute)/30)].split(" ");ctx.fillText(s[0],xx,B+23+tickPad);ctx.font=(small?16:18)+"px system-ui";ctx.fillText(s[1],xx,B+48+tickPad);}else{ctx.fillText((o.kind==="window"?angle(absolute):absolute)+"°",xx,B+22+tickPad);const z=angle(absolute);if(z%90===0){ctx.font=(small?17:20)+"px system-ui";ctx.fillText(phaseGlyphs[z/45]+" "+phases[z/90],xx,B+48+tickPad);}}}
 if(o.window){ctx.save();ctx.globalAlpha=.14;ctx.fillStyle=o.window.direction==="long"?green:red;for(const [a,b] of windowRanges(o.window.entry,o.window.span))ctx.fillRect(x(a),T,x(b)-x(a),B-T);ctx.restore();}
 if(o.kind==="bar"||force){const vals=o.series[0].values,bw=(R-L)/vals.length*.70;vals.forEach(p=>{if(!Number.isFinite(p.y))return;const xx=x(p.a+o.step/2),top=Math.min(y(0),y(p.y)),h=Math.max(2,Math.abs(y(p.y)-y(0)));ctx.fillStyle=force?(p.y>=50?green:red):(p.y>=0?green:red);ctx.fillRect(xx-bw/2,top,bw,h);if(vals.length<=36){ctx.font=(vals.length>24?14:18)+"px system-ui";ctx.textAlign="center";ctx.fillStyle=fg;ctx.fillText(p.y.toFixed(force?0:1)+"%",xx,p.y>=0?top-12:top+h+12);}});if(force){ctx.strokeStyle=muted;ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(L,y(50));ctx.lineTo(R,y(50));ctx.stroke();ctx.setLineDash([]);}}
 else for(const s of o.series){ctx.strokeStyle=s.color==="gold"?gold:s.color==="red"?red:s.color==="green"?green:blue;ctx.lineWidth=s.color==="gold"?3:4;ctx.beginPath();let started=false;for(const p of s.values){if(!Number.isFinite(p.y)){started=false;continue;}const py=s.color==="gold"?yg(p.y):y(p.y);if(started)ctx.lineTo(x(p.a),py);else ctx.moveTo(x(p.a),py);started=true;}ctx.stroke();}
 if(o.marker!==undefined&&Number.isFinite(o.marker)){const xx=x(o.marker);ctx.strokeStyle=gold;ctx.lineWidth=2;ctx.setLineDash([8,6]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=gold;ctx.textAlign=xx>R-110?"right":xx<L+110?"left":"center";ctx.font="bold 23px system-ui";ctx.fillText("Now",xx,B+83+tickPad);}
 if(o.window&&values.length){
  const w=o.window,points=o.series[0].values,labels=[[w.entry,w.direction==="long"?"BUY":"SHORT",w.direction==="long"?green:red],[w.exit,w.direction==="long"?"SELL":"COVER",w.direction==="long"?red:green]];
  for(const [i,[a,label,color]] of labels.entries()){
   const point=points.find(p=>p.a===a),xx=x(a);ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash([7,5]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);
   ctx.fillStyle=color;ctx.textAlign=xx>L+(R-L)/2?"right":"left";ctx.font="bold 20px system-ui";ctx.fillText(label+" "+a+"°",xx+(ctx.textAlign==="right"?-8:8),i===0?15:39);
   if(Number.isFinite(point?.y)){const yy=y(point.y);ctx.beginPath();ctx.arc(xx,yy,6,0,Math.PI*2);ctx.fill();drawTradeArrow(ctx,label,xx,yy,L,R,T,B);}
  }
 }
 if(o.kind==="window"&&values.length){const points=o.series[0].values,entry=points[0],exit=points.at(-1);for(const [point,label,color,left] of [[entry,o.direction==="long"?"BUY":"SHORT",o.direction==="long"?green:red,true],[exit,o.direction==="long"?"SELL":"COVER",o.direction==="long"?red:green,false]]){const xx=x(point.a),yy=y(point.y);ctx.fillStyle=color;ctx.beginPath();ctx.arc(xx,yy,7,0,Math.PI*2);ctx.fill();const arrow=drawTradeArrow(ctx,label,xx,yy,L,R,T,B,34,20,10);ctx.font="bold 22px system-ui";ctx.textAlign=left?"left":"right";ctx.fillText(label,arrow.x+(left?14:-14),arrow.base);}}
 if(!values.length){ctx.fillStyle=muted;ctx.font="24px system-ui";ctx.textAlign="center";ctx.fillText("Insufficient historical observations",W/2,H/2);}
}
function table(parent,headings,rows,highlight,selection){
 const wrap=add(parent,"div","lc-table"),t=add(wrap,"table"),h=add(add(t,"thead"),"tr");headings.forEach(v=>add(h,"th","",v));const body=add(t,"tbody"),trs=[];
 function chooseRow(i,notify=true,reveal=false){
  if(!selection||i< -1||i>=trs.length)return;
  trs.forEach((tr,j)=>{tr.className=j===i?nextRowClass(selection.direction(j)):"";tr.setAttribute("aria-current",j===i?"true":"false");});
  if(reveal&&i>=0&&wrap.scrollHeight>wrap.clientHeight){
   const row=trs[i].getBoundingClientRect(),viewport=wrap.getBoundingClientRect(),header=h.getBoundingClientRect().height;
   if(row.top<viewport.top+header)wrap.scrollTop+=row.top-viewport.top-header;
   else if(row.bottom>viewport.bottom)wrap.scrollTop+=row.bottom-viewport.bottom;
  }
  if(notify&&i>=0)selection.onSelect?.(i);
 }
 rows.forEach((row,i)=>{
  const tr=add(body,"tr");trs.push(tr);
  if(selection){
   tr.setAttribute("data-selectable","true");tr.tabIndex=0;tr.setAttribute("aria-current","false");
   tr.addEventListener("click",()=>chooseRow(i));
   tr.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseRow(i);}});
  }
  row.forEach((v,j)=>add(tr,"td",highlight?.(i,j)?"lc-highlight":selection&&j===0?(selection.direction(i)==="long"?"lc-direction-long":"lc-direction-short"):"",String(v??"—")));
 });
 if(selection?.initial>=0&&selection.initial<trs.length){const i=selection.initial;trs[i].className=nextRowClass(selection.direction(i));trs[i].setAttribute("aria-current","true");}
 return {text:[headings,...rows].map(r=>r.join("\t")).join("\n"),rows:[headings,...rows],wrap,selectRow:(i,reveal=false)=>chooseRow(i,false,reveal)};
}
function tableTools(head,t){const actions=add(head,"div","chart-actions");btn(actions,"Copy table",()=>copyText(t.text));}
function legend(p,items){const box=add(p,"div","lc-legend");items.forEach(([color,label])=>{const s=add(box,"span");const mark=add(s,"i","swatch");mark.style.background=color;s.append(document.createTextNode(label));});}
// Calendar-time timeline: x coordinates are absolute UTC instants, not
// equal-length phases or a fixed synthetic lunar month.
function drawProjection(c,p){
 const light=printing||document.body.classList.contains("light"),ctx=c.getContext("2d"),W=c.width,L=100,R=W-35;
 // Allocate entry and exit rows independently so date/time labels don't overlap.
 const toX=t=>L+(t-p.start)/(p.end-p.start)*(R-L),groups=[[],[]],labels=[];
 ctx.font="bold 16px system-ui";
 const all=[...p.markers,...p.contextMarkers].sort((a,b)=>a.time-b.time);
 for(const m of all){
  const entry=m.action==="BUY"||m.action==="SHORT",group=groups[entry?0:1],title=m.context?(entry?(m.context==="Past context"?"PAST ":"NO TRADE "):"")+m.action:m.action+" "+m.index+(m.status==="Completed"?" · completed sample":"")+(entry&&p.setupMetrics?" · "+p.setupMetrics:""),date=compactTimelineStamp(m,displayZone());
  const width=Math.max(title.length,date.length)*9+12,xx=toX(m.time),center=Math.max(L+width/2,Math.min(R-width/2,xx));
  let lane=group.findIndex(end=>end+4<=center-width/2);if(lane<0)lane=group.length;group[lane]=center+width/2;
  labels.push({m,title,date,center,lane,entry});
 }
 const entryRows=groups[0].length,T=Math.max(94,(entryRows+groups[1].length)*42+64),height=T+430;
 if(c.height!==height)c.height=height;const H=c.height,B=H-132;
 const bg=light?"#fff":"#111d2e",fg=light?"#28384d":"#d5deeb",grid=light?"#dbe3ec":"#314259",blue=light?"#2269bd":"#67aaf7",gold=light?"#986c00":"#f0bf5f",green=light?"#147c55":"#5bd1a5",red=light?"#b73e4b":"#fb8b98";
 const muted=light?"#717d8b":"#8494a7",nowColor=light?"#7a348f":"#d0a0f4";
 const x=t=>L+(t-p.start)/(p.end-p.start)*(R-L),values=p.points.map(q=>q.value).filter(Number.isFinite);
 let lo=p.normalized?0:Math.min(0,...values),hi=p.normalized?100:Math.max(0,...values);
 if(!p.normalized){if(hi===lo){hi+=1;lo-=1;}const pad=(hi-lo)*.12;hi+=pad;lo-=pad;}
 const y=v=>B-(v-lo)/(hi-lo)*(B-T);
 ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);ctx.textBaseline="middle";ctx.font="21px system-ui";
 if(Number.isFinite(p.now)){ctx.save();ctx.globalAlpha=.10;ctx.fillStyle=muted;ctx.fillRect(L,T,x(p.now)-L,B-T);ctx.restore();}
 for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,yy=y(v);ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,yy);ctx.lineTo(R,yy);ctx.stroke();ctx.fillStyle=fg;ctx.textAlign="right";ctx.fillText(v.toFixed(p.normalized?0:1)+(p.normalized?"":"%"),L-12,yy);}
 const dateLabel=new Intl.DateTimeFormat("en-US",{timeZone:displayZone(),month:"short",day:"numeric",year:"2-digit"});
 for(let i=0;i<=6;i++){const t=p.start+(p.end-p.start)*i/6,xx=x(t);ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.fillStyle=fg;ctx.textAlign=i===0?"left":i===6?"right":"center";ctx.font="20px system-ui";ctx.fillText(dateLabel.format(new Date(t)),xx,B+47);}
 for(let i=0;i<p.markers.length;i+=2){const a=p.markers[i],b=p.markers[i+1];ctx.save();ctx.globalAlpha=.12;ctx.fillStyle=a.action==="BUY"?green:red;ctx.fillRect(x(a.time),T,x(b.time)-x(a.time),B-T);ctx.restore();}
 for(let i=0;i<p.contextMarkers.length;i+=2){const a=p.contextMarkers[i],b=p.contextMarkers[i+1];ctx.save();ctx.globalAlpha=.12;ctx.fillStyle=a.context==="Past context"?muted:gold;ctx.fillRect(x(a.time),T,x(b.time)-x(a.time),B-T);ctx.restore();}
 ctx.strokeStyle=blue;ctx.lineWidth=4;for(const seg of p.segments){ctx.beginPath();let started=false;for(const q of seg){if(!Number.isFinite(q.value)){started=false;continue;}if(started)ctx.lineTo(x(q.time),y(q.value));else ctx.moveTo(x(q.time),y(q.value));started=true;}ctx.stroke();}
 for(const [i,m] of p.markers.entries()){
  const xx=x(m.time),up=m.action==="BUY"||m.action==="COVER",color=up?green:red,s=projectionAt(p,m.time);
  ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash([7,5]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=color;
  if(Number.isFinite(s?.value)){const yy=y(s.value);ctx.beginPath();ctx.arc(xx,yy,5,0,Math.PI*2);ctx.fill();drawTradeArrow(ctx,m.action,xx,yy,L,R,T,B,18,10,8);}
  if(Number.isFinite(m.close)){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x(m.close),B-5);ctx.lineTo(x(m.close)+5,B);ctx.lineTo(x(m.close),B+5);ctx.lineTo(x(m.close)-5,B);ctx.closePath();ctx.stroke();}
 }
 for(const [i,m] of p.contextMarkers.entries()){
  const xx=x(m.time),v=projectionAt(p,m.time);
  ctx.strokeStyle=m.context==="Past context"?muted:gold;ctx.lineWidth=2;ctx.setLineDash([4,6]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=m.context==="Past context"?muted:gold;
  if(Number.isFinite(v?.value)){ctx.beginPath();ctx.arc(xx,y(v.value),4,0,2*Math.PI);ctx.fill();}
 }
 for(const label of labels){
  const {m,title,date,center,lane,entry}=label,yy=10+(lane+(entry?0:entryRows))*42;
  ctx.fillStyle=m.context?(m.context==="Past context"?muted:gold):m.action==="BUY"||m.action==="COVER"?green:red;ctx.textAlign="center";
  ctx.font="bold 17px system-ui";ctx.fillText(title,center,yy);ctx.font="16px system-ui";ctx.fillText(date,center,yy+18);
 }
 if(p.setupMetrics){ctx.font="bold 18px system-ui";ctx.fillStyle=fg;ctx.textAlign="center";ctx.fillText("Historical setup: "+p.setupMetrics,(L+R)/2,T-42);}
 if(Number.isFinite(p.now)){
  const xx=x(p.now);ctx.strokeStyle=nowColor;ctx.lineWidth=3;ctx.setLineDash([10,5]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=nowColor;ctx.font="bold 18px system-ui";ctx.textAlign="left";ctx.fillText("NOW",Math.min(xx+5,R-55),B+75);
 }
 if(Number.isFinite(p.cursor)){
  const xx=x(p.cursor);ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);
  const v=projectionAt(p,p.cursor);if(Number.isFinite(v?.value)){ctx.fillStyle=gold;ctx.beginPath();ctx.arc(xx,y(v.value),6,0,Math.PI*2);ctx.fill();}
 }
 ctx.fillStyle=fg;ctx.font="20px system-ui";ctx.textAlign="center";ctx.fillText("Calendar time · "+displayZone()+" · labels: trade close if known; otherwise crossing",(L+R)/2,H-34);ctx.font="16px system-ui";ctx.fillText("Repeated historical shape, not a price forecast · gray: past context · amber: no eligible trade",(L+R)/2,H-13);
}
function makeProjection(parent,r,w,setup,tradeTable){
 const listed=occurrences(w),p=buildProjection(r.path,r.futureBoundaries,listed,w.entry,w.direction,normalized(),Date.parse(report.now),w.exit);
 if(!p){add(parent,"p","lc-caption","No repeating-cycle timeline is available for these occurrences.");return;}
 p.setupMetrics="Win "+pct(w.winRate)+" · Avg "+pct(w.averageReturn);
 const box=add(parent,"div","lc-timeline"),heading=add(box,"div","lc-heading"),labels=add(heading,"div");
 add(labels,"h3","",report.symbol+" · "+cycleName(r.mode)+" · "+setup+" · Repeating cycle timeline");
 add(labels,"small","",setupText(r.mode,w));
 add(labels,"small","",(w.upcoming||[]).length+" upcoming occurrences · previous and current cycle context · "+(p.normalized?"Normalized 0–100 profile":"Historical return profile; resets each cycle")+(p.complete?"":" · final cycle limited by calendar coverage"));
 const controls=add(heading,"div","chart-actions"),c=add(box,"canvas","lc-chart lc-timeline-chart");c.width=1600;c.height=440;c.setAttribute("role","img");c.setAttribute("aria-label",setup+" historical cycle repeated across past and future calendar time");
 const file=()=>report.symbol.replace(/[^A-Z0-9._-]/gi,"_")+"_"+r.mode+"_"+setup.replace(/[^a-z0-9]+/gi,"_")+"_timeline.png";
 imageActions(controls,c,()=>({mode:r.mode,title:setup+" · Repeating cycle timeline",lines:[(p.normalized?"Normalized detrended profile (0–100)":"Historical cumulative mean return (%)")+" · "+r.step+"° boundaries · "+r.completeCycles+" complete cycles",setupText(r.mode,w),"Timeline: "+fmt(new Date(p.start).toISOString())+" → "+fmt(new Date(p.end).toISOString()),"Cursor: "+fmt(new Date(p.cursor??p.now??p.start).toISOString())],legends:[[["blue","Historical profile"],["green","Buy / cover"],["red","Sell / short"],["purple","Report time"]],[["#8494a7","Past context"],["amber","No eligible trade"],["gold","Scan cursor"]]],note:"Repeated historical shape, not a price forecast · scheduled closes shown when known"}),file);
 const scan=add(box,"div","lc-timeline-controls"),readout=add(scan,"div","lc-timeline-readout"),row=add(scan,"div","lc-timeline-row"),range=add(row,"input"),select=add(row,"select");
 range.type="range";range.min="0";range.max=String(Math.ceil((p.end-p.start)/1000));range.step="1";range.setAttribute("aria-label","Scan previous and future dates and times");
 select.setAttribute("aria-label","Jump to exact entry or exit");const first=add(select,"option","","Jump to entry / exit…");first.value="";
 const choices=[];for(const m of p.markers){choices.push({time:m.time,label:m.action+" "+m.index+" · "+m.status+" • crossing • "+fmt(new Date(m.time).toISOString()),marker:m});if(Number.isFinite(m.close))choices.push({time:m.close,label:m.action+" "+m.index+" · "+m.status+" • trade close • "+fmt(new Date(m.close).toISOString()),marker:m});}
 if(Number.isFinite(p.now))choices.push({time:p.now,label:"NOW • "+fmt(new Date(p.now).toISOString())});
 for(const m of p.contextMarkers)choices.push({time:m.time,label:m.context+" • "+m.action+" crossing • "+fmt(new Date(m.time).toISOString()),marker:m});
 choices.sort((a,b)=>a.time-b.time);
 for(const [i,q] of choices.entries()){const o=add(select,"option","",q.label);o.value=String(i);}
 add(box,"p","lc-caption","Move across the chart or use the slider to scan date and time. Purple NOW marks the report time. Gray windows show past context; amber windows have no eligible upcoming trade. Neither represents an executed trade. Date/time labels use the scheduled trade close if known; otherwise the exact crossing. Colored arrows mark listed exact crossings; diamonds mark scheduled execution closes when known. The repeating curve is historical, not projected price.");
 function update(t,chosen=null,fromTable=false){
  p.cursor=Math.max(p.start,Math.min(p.end,t));range.value=String(Math.round((p.cursor-p.start)/1000));drawProjection(c,p);const state=projectionAt(p,p.cursor);
  const date=fmt(new Date(p.cursor).toISOString());readout.replaceChildren();add(readout,"strong","",date);
  if(state)add(readout,"span","", " · "+state.angle.toFixed(1)+"° (interpolated between crossings) · "+(p.normalized?"Cycle: "+num(state.value):"Historical profile: "+pct(state.value)));
  const event=chosen||[...p.markers,...p.contextMarkers].find(m=>Math.abs(m.time-p.cursor)<1000||Number.isFinite(m.close)&&Math.abs(m.close-p.cursor)<1000);
  let index=event&&!event.context?event.index-1:-1;
  const entryTime=o=>Date.parse(o.entryCloseUTC||o.entryUTC),exitTime=o=>Date.parse(o.exitCloseUTC||o.exitUTC);
  if(index<0&&!event?.context)index=listed.findIndex(o=>p.cursor>=entryTime(o)&&p.cursor<=exitTime(o));
  if(!fromTable){tradeTable?.selectRow(index,true);occurrenceSelections.set(w,index);}
  if(index<0&&listed.length){
   const nearest=listed.reduce((a,b)=>Math.abs(entryTime(a)-p.cursor)<=Math.abs(entryTime(b)-p.cursor)?a:b);
   add(readout,"div","lc-caption","No listed trade active · Nearest entry: "+fmt(new Date(entryTime(nearest)).toISOString())+" ("+(nearest.status||"Upcoming")+")");
  }
  if(event)add(readout,"div","lc-caption",event.context?event.context+" · "+event.action+" crossing "+fmt(new Date(event.time).toISOString())+" · no execution shown":event.action+" "+event.index+" · "+event.status+" · crossing "+fmt(new Date(event.time).toISOString())+" · trade close "+(Number.isFinite(event.close)?fmt(new Date(event.close).toISOString()):"not available without a known session schedule"));
 }
 function pointer(e){const rect=c.getBoundingClientRect();if(!rect.width)return;const px=(e.clientX-rect.left)/rect.width*c.width,portion=Math.max(0,Math.min(1,(px-100)/(c.width-135))),target=p.start+portion*(p.end-p.start),snap=choices.reduce((best,q)=>Math.abs(q.time-target)/(p.end-p.start)*(c.width-135)<8&&(!best||Math.abs(q.time-target)<Math.abs(best.time-target))?q:best,null);select.value="";update(snap?snap.time:Math.round(target/1000)*1000,snap?.marker);}
 c.style.touchAction="none";c.addEventListener("pointermove",e=>{if(e.pointerType==="mouse"||e.buttons||c.hasPointerCapture?.(e.pointerId))pointer(e);});c.addEventListener("pointerdown",e=>{c.setPointerCapture?.(e.pointerId);pointer(e);});
 range.oninput=()=>{select.value="";update(p.start+Number(range.value)*1000);};select.onchange=()=>{if(select.value!==""){const q=choices[Number(select.value)];if(q)update(q.time,q.marker);}};
 const jumpToRow=i=>{const m=p.markers[i*2];if(!m)return;select.value="";update(Number.isFinite(m.close)?m.close:m.time,m,true);};
 projectionCharts.push({c,p});
 const initial=occurrenceSelections.get(w)??listed.findIndex(o=>o.status==="Upcoming"||o.status==="Session unverified");if(initial>=0)jumpToRow(initial);else update(p.now??p.start);
 return jumpToRow;
}
function renderBehavior(root,r){
 const a=panel(root,r.mode==="phase"?"True Lunar Phase · Historical behavior":"Zodiac · Historical behavior","Detrended historical average cycle (0–100); descriptions are derived from the displayed sample, not predictions.");
 const shape=cycleShape(r.path);
 if(!shape){add(a.p,"p","","Insufficient variation or observations for meaningful turning points.");return;}
 const {high,low,decline,rise,secondaryHigh,secondaryLow,phaseDirections}=shape;
 const label=x=>lab(r.mode,x.angle),symbol=report.symbol;
 const plain=x=>{if(r.mode==="phase")return label(x);const a=angle(x.angle),sign=signs[Math.floor(a/30)].split(" ")[1],degree=a%30;return degree===0?"the Moon’s entry into "+sign:degree===15?"mid-"+sign:"around "+sign+" "+degree+"°";};
 const rallies=decline.filter(v=>v.type==="high");
 let narrative=symbol+" historically reaches its absolute peak around "+plain(high)+", then generally declines toward its absolute low around "+plain(low)+(rallies.length?", with intermediate rallies near "+rallies.map(plain).join(" and "):"")+".";
 narrative+=" From the absolute low, the cycle broadly rises"+(secondaryHigh?" to a secondary peak around "+plain(secondaryHigh):" toward its absolute peak")+".";
 if(secondaryHigh)narrative+=(secondaryLow?" It then declines to a secondary trough around "+plain(secondaryLow)+" and rallies back toward its absolute peak.":" It then continues toward the absolute peak, with possible intermediate reversals.");
 add(a.p,"p","lc-overview-lead",narrative);
 add(a.p,"p","lc-note",["Absolute peak: "+label(high),"Absolute trough: "+label(low),secondaryHigh?"Secondary peak: "+label(secondaryHigh):null,secondaryLow?"Secondary trough: "+label(secondaryLow):null].filter(Boolean).join(" · "));
 if(rise.length)add(a.p,"p","lc-note","Turning points on the rising arc: "+rise.map(v=>v.type+" at "+label(v)).join(" → ")+".");
 if(r.mode==="phase")for(const [i,d] of phaseDirections.entries()){
  const description=d.before==="unavailable"||d.after==="unavailable"?"Immediate direction unavailable at this resolution.":symbol+" "+d.before+" into this phase and "+d.after+" afterward"+(d.before===d.after&&d.before==="rises"?" — the rise continues past the phase":d.before===d.after&&d.before==="falls"?" — the decline continues past the phase":"")+".";
  add(a.p,"p","lc-note",phaseGlyphs[i*2]+" "+phases[i]+": "+description);
 }
 add(a.p,"p","lc-caption","Turning points are sampled at "+r.step+"° intervals. The exact turning point between sampled boundaries is unknown.");

}
function renderOpportunities(root,r){
 if(!r.opportunities)return;
 const a=panel(root,"Top distinct trading opportunities","Probability: "+(report.maxHolding?"1–"+report.maxHolding+" trading sessions":"full cycle")+" · profitability: "+(report.maxProfitHolding?"1–"+report.maxProfitHolding+" trading sessions":"full cycle")+" (also return per session). Training-selected windows with separate holdout when sufficient.");
 const groups=[["probabilityLong","Probability · long"],["probabilityShort","Probability · short"],["profitableLong","Profitability · long"],["profitableShort","Profitability · short"],["efficientLong","Return/session · long"],["efficientShort","Return/session · short"]];
 for(const [key,title] of groups){
  const d=add(a.p,"details","lc-context");d.open=key.startsWith("probability");add(d,"summary","",title);
  const list=r.opportunities[key]||[];
  if(!list.length){add(d,"p","lc-caption","No eligible windows for this setting. Try a longer history or holding period.");continue;}
  add(d,"p","lc-caption",list[0].selection==="training"?"Selected using training cycles only; holdout is independent.":"Full-history selection only; insufficient independent holdout.");
  table(d,["Rank","Entry → exit","Win rate","Avg return","Avg / max sessions","Return/session","Avg win / loss","Positive years","N","Holdout win / return / N"],list.map((w,i)=>[i+1,lab(r.mode,w.entry)+" → "+lab(r.mode,w.exit),pct(w.winRate),pct(w.averageReturn),num(w.averageSessions)+" / "+w.maxSessions,pct(w.returnPerSession),pct(w.averageWin)+" / "+pct(w.averageLoss),w.positiveYears+" / "+w.years,w.samples,w.holdout&&w.holdout.samples?pct(w.holdout.winRate)+" / "+pct(w.holdout.averageReturn)+" / "+w.holdout.samples:"Unavailable"]));
  for(const [i,w] of list.entries()){const q=add(d,"details","lc-context");add(q,"summary","",title+" #"+(i+1)+" · next dates");if(occurrences(w).length)occurrenceTable(q,w);else add(q,"p","lc-caption","No eligible upcoming dates within the schedule and holding limit.");}
 }
}
function renderCycle(r){const root=$(r.mode+"-report");root.replaceChildren();const mode=r.mode,phase=mode==="phase",heading=phase?"Lunar phase cycle":"Lunar zodiac cycle";
 const position=phase?report.position.phaseAngle:report.position.longitude,subNow=$("subchart-now").checked?position:undefined;
 const norm=normalized(),displayPath=normalizePath(r.path),historicalPoints=displayPath.map(p=>({a:p.angle,y:norm?p.normalized:p.averageReturn})),unit=holding();
 const main=panel(root,report.symbol+" · "+heading+" — "+(norm?"Normalized cycle (0–100)":"Average cumulative path"),"N = "+r.completeCycles+" complete cycles · "+r.step+"° boundaries · "+(norm?"Detrended historical path; trading statistics unchanged":"Gross close-to-close returns"));
 const current=$("current").checked&&r.currentPath.some(p=>Number.isFinite(p.averageReturn)),vs=[{color:"blue",values:historicalPoints}];if(current)vs.push({color:"gold",values:r.currentPath.map(p=>({a:p.angle,y:p.averageReturn}))});
 makeChart(main.p,main.head,{kind:"line",mode,step:r.step,series:vs,normalized:norm,title:norm?"Normalized cycle":"Average cumulative path",marker:position});legend(main.p,[["var(--cyan)",norm?"Normalized historical cycle (left axis)":"Historical average (left axis)"],...(current?[["var(--gold)","Current raw return from "+(report.source==="csv"?fmt(r.currentCycleStart):r.currentCycleStart)+" (right axis)"]]:[]),["var(--gold)","Current astronomical position"]]);
 if(norm){const p=displayPath.filter(x=>Number.isFinite(x.normalized));if(p.length){const hi=p.reduce((a,b)=>a.normalized>=b.normalized?a:b),lo=p.reduce((a,b)=>a.normalized<=b.normalized?a:b);add(main.p,"p","lc-caption","Normalized peak: "+lab(mode,hi.angle)+" ("+num(hi.normalized)+") · trough: "+lab(mode,lo.angle)+" ("+num(lo.normalized)+"). Detrended cycle, not RSI.");}}
 else if(r.peak&&r.trough)add(main.p,"p","lc-caption","Historical peak: "+lab(mode,r.peak.angle)+" ("+pct(r.peak.averageReturn)+") · trough: "+lab(mode,r.trough.angle)+" ("+pct(r.trough.averageReturn)+")");
 renderBehavior(root,r);renderOpportunities(root,r);
 const g=add(root,"div","lc-bar-grid");
 for(const [kind,metric,title] of [["probability","winRate","Probability of an upward segment"],["bar","averageReturn","Mean segment return"]]){const a=panel(g,title,"Between adjacent angular boundaries");makeChart(a.p,a.head,{mode,kind,step:r.step,title,marker:subNow,series:[{values:r.intervals.map(i=>({a:i.angle,y:i[metric]}))}]});}
 add(root,"h2","lc-subhead","Strongest historical segments");const four=add(root,"div","lc-grid");
 function historicalSetup(parent,k,j,small){const w=r.efficiency[k],a=panel(parent,small?titles[j]:report.symbol+" · "+cycleName(mode)+" · "+titles[j]+" · Historical segment",w?lab(mode,w.entry)+" → "+lab(mode,w.exit)+" · "+w.span+"°"+(w.exit<=w.entry?" · crosses cycle boundary":""):"Not enough eligible trades");if(!w){add(a.p,"p","lc-message","Try a longer history or lower minimum trades.");return;}
 makeChart(a.p,a.head,{mode,kind:"line",span:360,step:r.step,normalized:norm,window:w,marker:subNow,markerLabelBottom:true,title:titles[j]+(norm?" normalized context":" historical context"),series:[{color:"blue",values:historicalPoints}]},small);add(a.p,"p","lc-caption","Full historical cycle; highlighted window is the optimized setup (N = "+w.samples+" trades). The context line is not strategy profit.");
 const detail=add(a.p,"details","lc-context"),ds=add(detail,"summary","","View original selected-cohort trade path"),dh=add(detail,"div","lc-heading");makeChart(detail,dh,{mode,kind:"window",start:w.entry,span:w.span,step:r.step,direction:w.direction,setupWindow:w,marker:windowMarker(subNow,w.entry,w.span),markerLabelBottom:true,title:titles[j]+" cohort trade path",series:[{color:w.direction==="long"?"green":"red",values:w.path.map(p=>({a:p.angle,y:p.averageReturn}))}]},small);
 const stats=add(a.p,"div","lc-stats");for(const [label,v,focus] of [["Win rate",pct(w.winRate),j>=2],["Average return",pct(w.averageReturn),j<2],["Trades / avg. "+unit,w.samples+" / "+num(w.averageHolding),false]]){const n=add(stats,"div",focus?"focus":"");add(n,"small","",label);add(n,"b","",v);}return a;}
 keys.forEach((k,j)=>historicalSetup(four,k,j,true));
 const eff=panel(root,"Efficiency Test","Ranked by average return or win rate. Each ranking obeys its own selected holding limit; ties favor shorter holds.");const er=keys.map((k,i)=>{const w=r.efficiency[k];return w?[titles[i],lab(mode,w.entry),lab(mode,w.exit),pct(w.averageReturn),pct(w.winRate),w.samples,num(w.averageHolding)]:[titles[i],"—","—","—","—","—","—"];});tableTools(eff.head,table(eff.p,["Setup","Entry boundary","Exit boundary","Average return","Win rate","Trades","Avg. "+unit],er,(i,j)=>i<2?j===3:j===4));
 add(root,"h2","lc-subhead","Upcoming segment occurrences");
 keys.forEach((k,i)=>{const w=r.efficiency[k],d=add(root,"div","lc-setup-detail");
  historicalSetup(d,k,i,false);
  if(!w)return;
  const a=panel(d,report.symbol+" · "+cycleName(mode)+" · "+titles[i]+" · Upcoming segment occurrences",setupText(mode,w)+" · "+displayZone());
  if(!occurrences(w).length){add(a.p,"p","lc-message","No eligible occurrences in the available calendar.");return;}
  let jump;const t=occurrenceTable(a.p,w,i=>jump?.(i));tableTools(a.head,t);
  jump=makeProjection(d,r,w,titles[i],t);
 });
 const road=panel(root,"Segment roadmap","Per-boundary historical statistics; all returns are long-direction underlying returns.");tableTools(road.head,table(road.p,["From","To","Average return","Up probability","Trades","Avg. "+unit],r.intervals.map(i=>[lab(mode,i.angle),lab(mode,i.exit),pct(i.averageReturn),pct(i.winRate),i.samples,num(i.averageHolding)])));
 const v=panel(root,"Chronological holdout","Training: "+r.validation.trainingCycles+" cycles · holdout: "+r.validation.holdoutCycles+" cycles. These are independent training-selected windows, not the full-history winners.");tableTools(v.head,table(v.p,["Setup","Entry","Exit","Train return","Train wins","Holdout return","Holdout wins","Holdout trades"],keys.map((k,i)=>{const w=r.validation.results[k];return w?[titles[i],lab(mode,w.entry),lab(mode,w.exit),pct(w.training.averageReturn),pct(w.training.winRate),pct(w.holdout.averageReturn),pct(w.holdout.winRate),w.holdout.samples]:[titles[i],"—","—","—","—","—","—","—"];})));
}
const methodNames={phase:"True Lunar Phase",zodiac:"Zodiac"};
const reportModes=["phase","zodiac"];
function criterionControl(parent){
 const label=add(parent,"label","lc-check","Comparison selection ");const s=add(label,"select");
 for(const [v,caption] of [["probability","Highest probability"],["profitable","Most profitable"]]){const o=add(s,"option","",caption);o.value=v;}
 s.value=comparisonCriterion;s.onchange=()=>{comparisonCriterion=s.value;renderOverview();choose(selected);};return s;
}
function renderOverview(){
 const root=$("method-overview");root.replaceChildren();const r=report.comparison;
 const a=panel(root,"Which approach performed better?","Common out-of-sample holdout · models selected on earlier history · gross returns before costs.");
 if(!r){add(a.p,"p","lc-caption","Insufficient shared history for a comparison.");return;}
 criterionControl(a.head);const m=r.byCriterion[comparisonCriterion],eligible=m.holdout.filter(v=>v.trades>=report.minSamples&&v.totalReturn>0).sort((a,b)=>b.totalReturn-a.totalReturn),leader=eligible[0];
 add(a.p,"p","lc-overview-lead",leader?"Holdout leader: "+methodNames[leader.method]+" · "+pct(leader.totalReturn)+" gross return":"No positive result with the requested minimum number of trades");
 const cards=add(a.p,"div","lc-method-cards");
 for(const row of [...m.holdout].sort((a,b)=>(b.totalReturn??-Infinity)-(a.totalReturn??-Infinity))){
  const card=add(cards,"button","lc-method-card");card.type="button";card.setAttribute("data-method",row.method);card.setAttribute("aria-pressed",String(selected===row.method));card.onclick=()=>choose(row.method);
  add(card,"span","",""+methodNames[row.method]);add(card,"strong",row.totalReturn>0?"lc-positive":row.totalReturn<0?"lc-negative":"",pct(row.totalReturn));add(card,"small","",pct(row.winRate)+" wins · "+(row.trades??"—")+" trades");add(card,"small","","Drawdown "+pct(row.maxDrawdown)+" · Exposure "+pct(row.exposure));
 }
 add(a.p,"p","lc-caption","Holdout: "+fmt(r.holdoutStart)+" → "+fmt(r.end)+". Choose any method below or select its result above. Drawdown is closed-trade only. Past performance is not predictive.");
}
function monthKey(t){return fmt(new Date(t).toISOString()).slice(0,7);}
function wallDay(t){const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:displayZone(),year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(t)).map(p=>[p.type,p.value]));return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)/86400000;}
function monthBounds(month){const [y,m]=month.split("-").map(Number);return [Date.UTC(y,m-1,1)/86400000,Date.UTC(y,m,1)/86400000];}
function selectedMasterRows(){const [a,b]=monthBounds(masterMonth);return planningRows(report.results).filter(r=>wallDay(r.start)<b&&wallDay(r.end)>a&&(masterFilter==="all"||r.direction===masterFilter));}
function overlapText(list){return [...new Set(list.map(v=>fmt(new Date(v.start).toISOString())+" → "+fmt(new Date(v.end).toISOString())+(v.verified?"":" (unverified)")))].join("; ")||"—";}
function masterRowKey(r){return [r.mode,r.key,r.start,r.end].join("|");}
function masterRows(rows){return rows.map(r=>[directionLabel(r.direction),r.status,fmt(new Date(r.start).toISOString()),fmt(new Date(r.end).toISOString()),methodNames[r.mode],titles[keys.indexOf(r.key)],pct(r.winRate),pct(r.averageReturn),overlapText(r.agreements),overlapText(r.conflicts)]);}
const masterColumns=["Direction","Status","Entry / crossing","Exit / crossing","Method","Setup","Historical win rate","Avg. gross return","Agreement intervals","Conflict intervals"];
function seasonalRows(month){
 const s=report.seasonality;if(!s)return null;
 const [a,b]=monthBounds(month),dates=Array.from({length:b-a},(_,i)=>new Date((a+i)*86400000).toISOString().slice(0,10)),sessionSet=new Set(s.sessions||[]),m=month.slice(5);
 const weeks=[];for(let i=0;i<dates.length;i+=7)weeks.push({start:i,end:Math.min(i+7,dates.length),label:"Week "+(1+i/7),stats:s.weekly[m+"-"+(1+i/7)]});
 let ordinal=0;const covered=s.session==="nyse"&&dates[0]>=s.calendarStart;
 const days=dates.map((date,i)=>{const verified=covered&&date<=s.calendarEnd&&sessionSet.has(date),n=verified?++ordinal:null;return {date,start:i,end:i+1,closed:s.session==="nyse"&&date>=s.calendarStart&&date<=s.calendarEnd&&!sessionSet.has(date),weekday:s.weekdays[new Date(date+"T00:00:00Z").getUTCDay()],calendar:s.daily[date.slice(5)],ordinal:n,tradingDay:n?s.ordinal?.[m+"-"+n]:null};});
 return {weeks,days,source:s};
}
function drawSeasonalStrips(ctx,P,month,L,R,T,dy){
 const data=seasonalRows(month);if(!data)return;
 const width=(R-L)/data.days.length,light=printing||document.body.classList.contains("light");
 function block(start,end,y,stat,closed=false,weekly=false){
  const exact=stat?.upRate,valid=Number.isFinite(exact)&&!closed,positive=valid&&exact>50,negative=valid&&exact<50,xx=L+start*width,w=(end-start)*width;
  ctx.fillStyle=positive?(light?"#bde9cb":"#216948"):negative?(light?"#fac2c9":"#843a4a"):P.grid;ctx.fillRect(xx+1,y+4,Math.max(1,w-2),dy-8);
  ctx.fillStyle=positive?(light?"#143e26":"#e8fff0"):negative?(light?"#621925":"#fff0f1"):P.muted;
  ctx.textAlign="center";ctx.font="bold 15px system-ui";ctx.fillText(closed?"—":valid?(Math.round(exact)===50&&exact!==50?exact.toFixed(1):Math.round(exact))+"%":"—",xx+w/2,y+19,Math.max(1,w-4));
  if(valid){ctx.font="12px system-ui";ctx.fillText(weekly?"N="+stat.samples+" · "+(stat.averageReturn>=0?"+":"")+stat.averageReturn.toFixed(2)+"%":"n="+stat.samples,xx+w/2,y+34,Math.max(1,w-4));}
 }
 const rows=[["Historical week of month",data.weeks,"stats"],["Weekday · last 2 months",data.days,"weekday"],["Historical calendar date",data.days,"calendar"],...(showTradingDay?[["Trading day of month",data.days,"tradingDay"]]:[])];
 for(const [i,[label,blocks,key]] of rows.entries()){
  const y=T+i*dy;ctx.fillStyle=P.fg;ctx.font="bold 17px system-ui";ctx.textAlign="right";ctx.fillText(label,L-12,y+26);
  for(const v of blocks)block(v.start,v.end,y,v[key],v.closed,i===0);
 }
}
function renderSeasonalDetails(parent,month){
 const data=seasonalRows(month);if(!data)return;
 const d=add(parent,"details","lc-context"),s=data.source;
 add(d,"summary","","Seasonality values and sample sizes");
 add(d,"p","lc-caption","Weekly blocks are calendar days 1–7, 8–14, 15–21, 22–28 and 29–month end. Colors use historical positive-return frequency, not return magnitude. Exact date uses the same month/day across the selected history. Weekday dates: "+s.recentStart+" through the day before "+s.recentEnd+". "+(s.session==="nyse"?"Scheduled NYSE closures are gray.":"Observed-session data; exchange closures cannot be verified.")+" Date basis: "+s.zone+". Trading-day ordinal is the scheduled NYSE session number within the month; its up frequency uses close-to-close returns. Observed-only schedules have no verified ordinal. Flat returns count as nonpositive. N is the number of completed observations; no data is gray.");
 const stats=v=>v?[pct(v.upRate),pct(v.averageReturn),v.samples]:["—","—","—"];
 table(d,["Week","Up %","Avg. return","N"],data.weeks.map(v=>[v.label+" ("+(v.start+1)+"–"+v.end+")",...stats(v.stats)]));
 table(d,["Date","Session","Weekday up %","Weekday avg. return","N","Calendar-date up %","Calendar-date avg. return","N",...(showTradingDay?["Trading day #","Trading day up %","Trading day avg. return","N"]:[])],data.days.map(v=>[v.date,v.closed?"Closed":s.session==="nyse"?"Scheduled / outside calendar coverage":"Unverified",...stats(v.weekday),...stats(v.calendar),...(showTradingDay?[v.ordinal??"—",...stats(v.tradingDay)]:[])]));
}
function drawMaster(c,rows,month){
 const ctx=c.getContext("2d"),P=exportPalette(),W=c.width,H=c.height,L=305,R=W-42,T=52,dy=48,[a,b]=monthBounds(month),x=t=>L+(Math.max(a,Math.min(b,wallDay(t)))-a)/(b-a)*(R-L);
 ctx.fillStyle=P.bg;ctx.fillRect(0,0,W,H);ctx.font="18px system-ui";ctx.textAlign="center";
 const days=seasonalRows(month)?.days||[],spacing=(R-L)/(b-a);
 ctx.globalAlpha=.23;ctx.fillStyle=P.grid;for(const d of days)if(d.closed)ctx.fillRect(L+d.start*spacing,T,spacing,dy*9);ctx.globalAlpha=1;
 for(let d=0;d<b-a;d++){const xx=L+d/(b-a)*(R-L);ctx.fillStyle=P.grid;ctx.fillRect(xx,T,1,dy*(report.seasonality?12+(showTradingDay?1:0):9));ctx.fillStyle=P.muted;ctx.font="15px system-ui";ctx.fillText(String(d+1),xx+(R-L)/(b-a)/2,T-15);}
 for(const [i,mode] of reportModes.entries())for(const [j,k] of keys.entries()){
  const y=T+(i*4+j)*dy;ctx.fillStyle=P.fg;ctx.textAlign="right";ctx.fillText((mode==="phase"?"Phase":"Zodiac")+" · "+titles[j],L-12,y+27);ctx.fillStyle=P.grid;ctx.fillRect(L,y+dy-1,R-L,1);
  for(const row of rows.filter(r=>r.mode===mode&&r.key===k)){const left=x(row.start),right=x(row.end);if(right<=left)continue;ctx.fillStyle=row.direction==="long"?P.green:P.red;ctx.globalAlpha=row.verified?1:.55;ctx.fillRect(left,y+8,Math.max(3,right-left),31);ctx.globalAlpha=1;}
 }
 const y=T+8*dy;ctx.fillStyle=P.fg;ctx.textAlign="right";ctx.fillText("Agreement / conflict",L-12,y+27);
 for(const [field,color] of [["agreements",P.blue],["conflicts",P.amber]])for(const row of rows)for(const o of row[field]){const left=x(o.start),right=x(o.end);if(right>left){ctx.fillStyle=color;ctx.fillRect(left,y+8,Math.max(2,right-left),31);}}
 if(report.seasonality)drawSeasonalStrips(ctx,P,month,L,R,T+9*dy,dy);
 if(Number.isInteger(masterCursor)&&masterCursor>=1&&masterCursor<=b-a){
  const xx=L+(masterCursor-.5)*spacing;ctx.strokeStyle=P.gold;ctx.lineWidth=3;ctx.setLineDash([6,4]);ctx.beginPath();ctx.moveTo(xx,T-5);ctx.lineTo(xx,T+dy*(report.seasonality?12+(showTradingDay?1:0):9));ctx.stroke();ctx.setLineDash([]);
 }
 ctx.fillStyle=P.muted;ctx.font="16px system-ui";ctx.textAlign="center";ctx.fillText(month+" · "+displayZone()+" · scheduled closes when verified"+(report.seasonality?" · seasonality date basis: "+report.seasonality.zone:""), (L+R)/2,H-18);
}
function renderMaster(preserveDay=null){
 const root=$("master-report");root.replaceChildren();const all=planningRows(report.results),current=monthKey(Date.parse(report.now));
 const months=[];let cursor=all.length?[current,monthKey(Math.min(...all.map(r=>r.start)))].sort()[0]:current,last=all.length?monthKey(Math.max(...all.map(r=>r.end))):current;
 while(cursor<=last&&months.length<18){months.push(cursor);const [y,m]=cursor.split("-").map(Number);cursor=new Date(Date.UTC(y,m,1)).toISOString().slice(0,7);}
 if(!months.includes(masterMonth))masterMonth=months.includes(current)?current:months[0]||current;
 const [monthStart,monthEnd]=monthBounds(masterMonth),numDays=monthEnd-monthStart;
 if(!Number.isInteger(masterCursor)||masterCursor<1||masterCursor>numDays)masterCursor=masterMonth===current?+fmt(report.now).slice(8,10):1;
 const a=panel(root,report.symbol+" · Combined Trading Opportunities Calendar","Both cycle methods · four primary historical setups each · planning view only, not a combined strategy.");
 const ctl=add(a.head,"div","chart-actions"),month=add(ctl,"select");month.setAttribute("aria-label","Planning month");for(const m of months){const o=add(month,"option","",m);o.value=m;}month.value=masterMonth;month.onchange=()=>{masterMonth=month.value;masterCursor=null;masterSelection=null;renderMaster();};
 const sel=add(ctl,"select");sel.setAttribute("aria-label","Trade direction");for(const [v,t] of [["all","All trades"],["long","Longs"],["short","Shorts"]]){const o=add(sel,"option","",t);o.value=v;}sel.value=masterFilter;sel.onchange=()=>{masterFilter=sel.value;masterCursor=null;masterSelection=null;renderMaster();};
 if(report.seasonality){const label=add(ctl,"label","lc-check","");const check=add(label,"input");check.type="checkbox";check.checked=showTradingDay;check.setAttribute("aria-label","Trading day of month");label.append(document.createTextNode("Trading day of month"));check.onchange=()=>{showTradingDay=check.checked;const day=masterCursor;renderMaster(day);};}
 const rows=selectedMasterRows(),next=rows.findIndex(r=>r.status==="Upcoming"),manual=rows.findIndex(r=>masterRowKey(r)===masterSelection);
 const entryDay=r=>Math.floor(wallDay(r.start))-monthStart+1,startsHere=r=>entryDay(r)>=1&&entryDay(r)<=numDays;
 let selectedIndex=manual>=0?manual:masterSelection===""?-1:next;
 if(preserveDay!==null)masterCursor=preserveDay;else if(selectedIndex>=0&&startsHere(rows[selectedIndex]))masterCursor=entryDay(rows[selectedIndex]);
 let tradeTable=null;
 const c=add(a.p,"canvas","lc-chart");c.width=1600;c.height=report.seasonality?685+(showTradingDay?48:0):535;c.setAttribute("role","img");c.setAttribute("aria-label","Monthly trade opportunities, overlaps, and historical seasonality strips");masterChart=[c,rows,masterMonth];drawMaster(...masterChart);
 const scan=add(a.p,"div","lc-timeline-controls"),readout=add(scan,"div","lc-timeline-readout"),range=add(scan,"input");range.type="range";range.min="1";range.max=String(numDays);range.step="1";range.style.width="100%";range.setAttribute("aria-label","Scan calendar day");
 function updateDay(v,fromChart=false){
  masterCursor=Math.max(1,Math.min(numDays,Math.round(v)));range.value=String(masterCursor);
  const matches=rows.map((r,i)=>entryDay(r)===masterCursor?i:-1).filter(i=>i>=0);
  if(fromChart){
   const chosen=matches.includes(selectedIndex)?selectedIndex:(matches[0]??-1),changed=chosen!==selectedIndex;selectedIndex=chosen;masterSelection=chosen>=0?masterRowKey(rows[chosen]):"";
   if(changed)tradeTable?.selectRow(chosen,true);
  }
  drawMaster(...masterChart);
  const date=new Date((monthStart+masterCursor-1)*86400000),dayISO=date.toISOString().slice(0,10),weekday=new Intl.DateTimeFormat("en-US",{weekday:"long",timeZone:"UTC"}).format(date),season=seasonalRows(masterMonth),stats=season?.days[masterCursor-1];
  readout.replaceChildren();add(readout,"strong","",weekday+" · "+dayISO+(stats?.closed?" · NYSE closed":""));
  const fmtStat=v=>v?pct(v.upRate)+" up (N="+v.samples+")":"Unavailable";
  if(season){const week=season.weeks[Math.floor((masterCursor-1)/7)];add(readout,"span",""," · Week: "+fmtStat(week?.stats)+" · Recent weekday: "+fmtStat(stats?.weekday)+" · Historical date: "+fmtStat(stats?.calendar));if(showTradingDay)add(readout,"span",""," · Trading day "+(stats?.ordinal??"unverified")+": "+fmtStat(stats?.tradingDay));}
  if(selectedIndex>=0){const r=rows[selectedIndex];add(readout,"span",""," · Selected: "+directionLabel(r.direction)+" · "+methodNames[r.mode]+" · "+titles[keys.indexOf(r.key)]+" · Entry "+fmt(new Date(r.start).toISOString()));}
  else if(!matches.length)add(readout,"span",""," · No trade starts on this date");
  if(matches.length>1)add(readout,"span",""," · "+matches.length+" entries on this date; click a row to choose");
 }
 range.oninput=()=>updateDay(Number(range.value),true);
 function fromPointer(e){const r=c.getBoundingClientRect(),px=(e.clientX-r.left)*c.width/r.width;updateDay(1+Math.floor((px-305)/(c.width-42-305)*numDays),true);}
 c.style.touchAction="none";c.addEventListener("pointerdown",e=>{c.setPointerCapture?.(e.pointerId);fromPointer(e);});c.addEventListener("pointermove",e=>{if(e.buttons===1||c.hasPointerCapture?.(e.pointerId))fromPointer(e);});
 updateDay(masterCursor);

 legend(a.p,[["#5bd1a5","Long"],["#fb8b98","Short"],["#67aaf7","Two-method agreement"],["#eeb759","Conflict (takes priority)"],["#216948","Historical up >50%"],["#843a4a","Historical up <50%"],["var(--muted)","50% / no data / closed"]]);
 imageActions(ctl,c,()=>({mode:"combined",title:"Combined Trading Opportunities · "+masterMonth,lines:["Four primary setups per method · "+masterFilter+" · exact overlap dates in table",...(report.seasonality?["Historical week of month / calendar date · full lookback",...(showTradingDay?["Trading day of month · scheduled session ordinal · close-to-close up frequency"]:[]),"Recent weekdays: "+report.seasonality.recentStart+" to before "+report.seasonality.recentEnd+" · "+report.seasonality.zone]:[])],legends:[[["green","Long"],["red","Short"],["blue","Agreement"],["amber","Conflict"]]],note:"Historical statistics, not a forecast. Faded bars: unverified schedule."}),()=>report.symbol+"_opportunities_"+masterMonth+".png");
 add(a.p,"p","lc-caption","Drag the gold date cursor or its slider to inspect any numbered calendar day. Gray session columns indicate NYSE closures when known. Click a trade row to move the cursor to its entry date; dragging the cursor selects the first trade beginning that day (if several start together, click to choose). The next-trade status stays marked. Chronological by entry. Conflict = opposing directions at the same time; agreement = both methods share the same direction. Exact intersections are listed, including signals hidden by the direction filter. These are historical setups, not measured joint probabilities. Unverified schedule bars use astronomical crossing times.");
 if(!rows.length)add(a.p,"p","lc-message","No eligible opportunities in this month and direction.");
 else {
  const values=masterRows(rows);if(next>=0)values[next][1]="Upcoming · Next trade";
  tradeTable=table(a.p,masterColumns,values,(i,j)=>j===9&&rows[i].conflicts.length>0,{initial:selectedIndex,direction:i=>rows[i].direction,onSelect:i=>{
   selectedIndex=i;const row=rows[i];masterSelection=masterRowKey(row);const entryMonth=monthKey(row.start);
   if(entryMonth!==masterMonth&&months.includes(entryMonth)){masterMonth=entryMonth;masterCursor=null;renderMaster();return;}
   updateDay(entryDay(row));
  }});
  tradeTable.wrap.className+=" lc-master-trades";tableTools(a.head,tradeTable);
 }
 renderSeasonalDetails(a.p,masterMonth);
}
function render(){charts=[];projectionCharts=[];const sum=$("summary");sum.replaceChildren();const csv=report.source==="csv";
 const fields=[["Symbol",report.symbol],["Execution timing",report.executionTiming||"Prior eligible close"],["Probability window",report.maxHolding?("1–"+report.maxHolding+" sessions"):"Full cycle"],["Profitability window",report.maxProfitHolding?("1–"+report.maxProfitHolding+" sessions"):"Full cycle"],["Top windows",String(report.topCount??2)],["Zodiac resolution",String(report.results.find(r=>r.mode==="zodiac")?.step||"—")+"°"],["Actual price history",csv?fmt(report.start)+" → "+fmt(report.end):report.start+" → "+report.end],[csv?"Completed bars":"Daily closes / missing",csv?String(report.priceCount):report.priceCount+" / "+report.missingSessions],["Source",report.provider],["Display time zone",displayZone()],["Moon now",report.position.glyph+" "+report.position.degree.toFixed(1)+"° "+report.position.sign],["Phase now",report.position.phaseAngle.toFixed(1)+"°"]];
 if(csv)fields.push(["Bar interval",report.interval==="daily"?"Daily":report.interval+" min"],["Source time zone",report.sourceZone],["Session",report.session==="nyse"?"NYSE regular":"Observed bars"],[report.session==="nyse"?"Missing expected bars":"Observed time gaps",report.session==="nyse"?String(report.missingSessions):String(report.gapCount)],["Future bars excluded",String(report.futureExcluded)]);
 for(const [label,value] of fields){const item=add(sum,"div","summary-item");add(item,"small","",label);add(item,"strong","",value);}add(sum,"p","lc-report-note",report.warning);
 report.results.forEach(renderCycle);renderOverview();renderMaster();choose(selected);$("report").hidden=false;}
function choose(mode){selected=mode;for(const m of reportModes){$(m+"-report").hidden=m!==mode;$(m+"-tab").setAttribute("aria-pressed",String(m===mode));}for(const c of $("method-overview").querySelectorAll("[data-method]"))c.setAttribute("aria-pressed",String(c.getAttribute("data-method")===mode));}
function redraw(){charts.forEach(({c,opts,small})=>draw(c,opts,small));projectionCharts.forEach(({c,p})=>drawProjection(c,p));if(masterChart)drawMaster(...masterChart);}
function exportCSV(){
 const unit=holding(),z=displayZone(),rows=[["Symbol",report.symbol],["Provider",report.provider],["Price history",report.source==="csv"?fmt(report.start):report.start,report.source==="csv"?fmt(report.end):report.end],["Display time zone",z],["Warning",report.warning]];
 if(report.source==="csv")rows.push(["Source time zone",report.sourceZone],["Session",report.session],["Bar interval",report.interval]);
 for(const r of report.results){
  rows.push([],["Cycle",r.mode],["Average path angle","Mean cumulative return (%)","Samples","Normalized cycle (0–100)"],...normalizePath(r.path).map(p=>[p.angle,p.averageReturn,p.samples,p.normalized]),[],["Segment entry","Segment exit","Mean return (%)","Win rate (%)","Trades","Average "+unit],...r.intervals.map(i=>[i.angle,i.exit,i.averageReturn,i.winRate,i.samples,i.averageHolding]),[],["Setup","Entry","Exit","Span","Mean return (%)","Win rate (%)","Trades","Average "+unit]);
  keys.forEach((k,j)=>{const w=r.efficiency[k];if(w)rows.push([titles[j],w.entry,w.exit,w.span,w.averageReturn,w.winRate,w.samples,w.averageHolding]);});
  rows.push([],["Distinct windows","Rank","Selection","Entry","Exit","Win rate","Avg return","Avg sessions","Max sessions","Return/session","Avg win","Avg loss","Positive years","Years","Trades","Holdout win","Holdout return","Holdout trades"]);
  for(const [key,list] of Object.entries(r.opportunities||{}))list.forEach((w,i)=>{rows.push([key,i+1,w.selection,w.entry,w.exit,w.winRate,w.averageReturn,w.averageSessions,w.maxSessions,w.returnPerSession,w.averageWin,w.averageLoss,w.positiveYears,w.years,w.samples,w.holdout?.winRate,w.holdout?.averageReturn,w.holdout?.samples]);for(const d of occurrences(w))rows.push([directionLabel(w.direction),key+" #"+(i+1),d.status||"Upcoming",fmt(d.entryUTC),closeLabel(d.entryCloseUTC),fmt(d.exitUTC),closeLabel(d.exitCloseUTC),w.winRate,w.averageReturn]);});
  rows.push([],["Direction","Status","Setup","Entry crossing ("+z+")","Entry close ("+z+")","Exit crossing ("+z+")","Exit close ("+z+")","Entry crossing UTC","Entry close UTC","Exit crossing UTC","Exit close UTC","Historical win rate (%)","Average gross return (%)"]);keys.forEach((k,j)=>r.efficiency[k]&&occurrences(r.efficiency[k]).forEach(p=>rows.push([directionLabel(r.efficiency[k].direction),p.status||"Upcoming",titles[j],fmt(p.entryUTC),closeLabel(p.entryCloseUTC),fmt(p.exitUTC),closeLabel(p.exitCloseUTC),p.entryUTC,p.entryCloseUTC,p.exitUTC,p.exitCloseUTC,r.efficiency[k].winRate,r.efficiency[k].averageReturn])));
 }
 if(report.comparison){const r=report.comparison;rows.push([],["Two-cycle comparison"],["Holdout starts",r.holdoutStart],["Methodology",r.warning]);for(const [criterion,m] of Object.entries(r.byCriterion)){rows.push([],["Selection",criterion],["Period","Method","Gross return (%)","Win rate (%)","Average trade (%)","Closed-trade max drawdown (%)","Trades","Exposure (%)","Invalid"]);for(const [period,list] of [["Holdout",m.holdout],["Full history fitted",m.historical]])for(const a of list)rows.push([period,methodNames[a.method],a.totalReturn,a.winRate,a.averageReturn,a.maxDrawdown,a.trades,a.exposure,a.invalid]);}}
 if(masterMonth){rows.push([],["Combined Trading Opportunities Calendar",masterMonth,masterFilter],masterColumns,...masterRows(selectedMasterRows()));
 const d=seasonalRows(masterMonth);if(d){const stats=v=>v?[v.upRate,v.averageReturn,v.samples]:["","",""];rows.push([],["Seasonality date basis",d.source.zone],["Recent weekdays",d.source.recentStart,"Before",d.source.recentEnd],["Calendar week","Up %","Average return %","N"],...d.weeks.map(v=>[v.label,...stats(v.stats)]),[],["Date","Closed","Weekday Up %","Average return %","N","Calendar date Up %","Average return %","N",...(showTradingDay?["Trading day ordinal","Trading day Up %","Average return %","N"]:[])],...d.days.map(v=>[v.date,v.closed?"Yes":"",...stats(v.weekday),...stats(v.calendar),...(showTradingDay?[v.ordinal??"—",...stats(v.tradingDay)]:[])]));}
 }
 const cell=v=>{let x=String(v??"");if(typeof v==="string"&&/^[=+@-]/.test(x))x="'"+x;return '"'+x.replace(/"/g,'""')+'"';};
 const csv=rows.map(r=>r.map(cell).join(",")).join("\r\n");download(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}),report.symbol.replace(/[^A-Z0-9._-]/gi,"_")+"_lunar_cycles.csv");
}
function setZones(){
 let zones=[];try{zones=Intl.supportedValuesOf("timeZone");}catch{}
 zones=[...new Set([EASTERN,"UTC","America/Chicago","America/Los_Angeles","Europe/London","Europe/Berlin","Asia/Tokyo","Asia/Hong_Kong","Australia/Sydney",...zones])];
 for(const id of ["source-zone","display-zone"]){const select=$(id);for(const z of zones){const option=add(select,"option","",z===EASTERN?"Eastern Time (EST/EDT)":z);option.value=z;}select.value=EASTERN;}
 try{const z=localStorage.getItem("wolftrader-lunar-cycle-zone");if(z&&zones.includes(z))$("display-zone").value=z;}catch{}
}
setZones();
$("display-zone").onchange=()=>{try{localStorage.setItem("wolftrader-lunar-cycle-zone",displayZone());}catch{}if(report)render();};
$("cycle-display").onchange=()=>{if(report)render();};
$("source").onchange=()=>{const isCSV=$("source").value==="csv";if(sourceMode==="provider")providerSymbol=$("symbol").value;else uploadSymbol=$("symbol").value;sourceMode=$("source").value;$("symbol").value=isCSV?uploadSymbol:providerSymbol;$("csv-import").hidden=!isCSV;$("provider-history").hidden=isCSV;$("symbol").maxLength=isCSV?64:15;$("symbol-label").firstChild.textContent=isCSV?"Market name":"Stock symbol";notice(isCSV?"Upload your own price CSV and confirm its settings.":"Enter a U.S. stock or ETF ticker.");};
$("interval").onchange=()=>$("custom-interval").hidden=$("interval").value!=="custom";
async function request(data,signal,onProgress){
 const response=await fetch("/api/lunar-cycle",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal});
 if(!response.ok||!data.stream||!response.body?.getReader){const result=await response.json();if(!response.ok)throw Error(result.error||"Report unavailable.");return result;}
 const reader=response.body.getReader(),decoder=new TextDecoder();let pending="",result;
 function accept(line){if(!line.trim())return;const message=JSON.parse(line);if(message.type==="progress")onProgress(message);else if(message.type==="error")throw Error(message.error);else if(message.type==="result")result=message.result;}
 try{for(;;){const {done,value}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});const lines=pending.split("\n");pending=lines.pop();lines.forEach(accept);}pending+=decoder.decode();accept(pending);}finally{reader.releaseLock();}
 if(!result)throw Error("Connection ended before the report completed. Please retry.");return result;
}
async function preview(){
 const version=++fileVersion,f=$("csv-input").files[0];csvText=null;if(!f)return;try{if(f.size>24*1024*1024)throw Error("CSV file exceeds 24 MB.");const raw=await f.text();if(version!==fileVersion)return;csvText=raw;const lines=raw.split(/\r?\n/).filter(x=>x.trim());const sample=lines.slice(0,5001).join("\n");
 const result=await request({action:"inspect",csv:sample,sourceZone:$("source-zone").value});if(version!==fileVersion)return;const sel=$("interval"),v=result.interval;if([...sel.options].some(o=>o.value===v))sel.value=v;else{sel.value="custom";$("minutes").value=v;}sel.onchange();$("csv-info").textContent=f.name+" · "+(lines.length-1).toLocaleString()+" rows · detected "+(v==="daily"?"daily bars":v+" minute bars")+". Confirm the interval, source time zone and session.";
 }catch(e){if(version!==fileVersion)return;$("csv-info").textContent="Preview: "+e.message+" Confirm or correct the import settings before running.";notice(e.message,true);}
}
$("csv-input").onchange=()=>{const f=$("csv-input").files[0];if(f){uploadSymbol=f.name.replace(/\.[^.]+$/,"").replace(/[^A-Z0-9@.$/^:_+=#&() -]/gi," ").trim().slice(0,64).toUpperCase()||"IMPORTED_CSV";$("symbol").value=uploadSymbol;}preview();};
$("source-zone").onchange=()=>{if($("csv-input").files.length)preview();};
$("max-holding").onchange=()=>$("custom-holding").hidden=$("max-holding").value!=="custom";
$("max-profit-holding").onchange=()=>$("custom-profit-holding").hidden=$("max-profit-holding").value!=="custom";
$("cancel-analysis").onclick=()=>analysisController?.abort();
$("settings").addEventListener("submit",async e=>{
 e.preventDefault();if(analysisController)return;const b=$("run"),controller=new AbortController();analysisController=controller;b.disabled=true;
 $("analysis-progress").hidden=false;$("progress-meter").value=0;const start=Date.now();let stage="Starting analysis",percent=0;
 const update=()=>{$("progress-label").textContent=stage+" · "+percent+"% · "+Math.floor((Date.now()-start)/1000)+"s";};
 update();const timer=setInterval(update,1000);notice("Calculating true lunar phase and zodiac…");
 try{const data=Object.fromEntries(new FormData(e.currentTarget));if(data.maxHolding==="custom")data.maxHolding=$("holding-days").value;if(data.maxProfitHolding==="custom")data.maxProfitHolding=$("profit-holding-days").value;if(data.source==="csv"){if(!csvText)throw Error("Select and finish loading a CSV first.");data.csv=csvText;if(data.interval==="custom")data.interval=$("minutes").value;}
 const result=await request({...data,stream:true},controller.signal,m=>{stage=m.stage;percent=m.percent;$("progress-meter").value=percent;update();});report=result;masterMonth=null;masterCursor=null;masterSelection=null;render();$("progress-meter").value=100;notice(report.symbol+" report complete. "+report.priceCount+" completed "+(report.source==="csv"?"bars":"daily closes")+"; "+report.results.map(r=>r.completeCycles+" "+r.mode+" cycles").join(" · ")+".");
 }catch(e){notice(controller.signal.aborted?"Analysis cancelled. Previous report retained.":e.message,!controller.signal.aborted);}finally{clearInterval(timer);analysisController=null;b.disabled=false;$("analysis-progress").hidden=true;}
});
$("phase-tab").onclick=()=>choose("phase");$("zodiac-tab").onclick=()=>choose("zodiac");$("current").onchange=()=>{if(report)render();};$("subchart-now").onchange=()=>{try{localStorage.setItem("wolftrader-lunar-subchart-now",String($("subchart-now").checked));}catch{}if(report)render();};
try{$("subchart-now").checked=localStorage.getItem("wolftrader-lunar-subchart-now")!=="false";}catch{}$("csv").onclick=exportCSV;$("print").onclick=()=>window.print();
try{document.body.classList.toggle("light",localStorage.getItem("wolftrader-lunar-cycle-theme")==="light");}catch{}
function themeLabel(){$("theme").textContent=document.body.classList.contains("light")?"Dark mode":"Light mode";}themeLabel();$("theme").onclick=()=>{document.body.classList.toggle("light");try{localStorage.setItem("wolftrader-lunar-cycle-theme",document.body.classList.contains("light")?"light":"dark");}catch{}themeLabel();redraw();};
window.addEventListener("beforeprint",()=>{printing=true;redraw();});window.addEventListener("afterprint",()=>{printing=false;redraw();});

