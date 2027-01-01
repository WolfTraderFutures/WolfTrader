"use strict";
const $=id=>document.getElementById(id),signs=["♈ Aries","♉ Taurus","♊ Gemini","♋ Cancer","♌ Leo","♍ Virgo","♎ Libra","♏ Scorpio","♐ Sagittarius","♑ Capricorn","♒ Aquarius","♓ Pisces"],phases=["New Moon","First Quarter","Full Moon","Third Quarter"],keys=["profitableLong","profitableShort","probabilityLong","probabilityShort"],titles=["Most profitable long","Most profitable short","Highest probability long","Highest probability short"];
let report=null,selected="phase",charts=[],projectionCharts=[],reconciliationCharts=[],reconciliationCriterion="probability",printing=false,csvText=null,fileVersion=0,providerSymbol="MU",uploadSymbol="IMPORTED_CSV",sourceMode="provider",analysisController=null;
const {normalizePath,windowRanges,formatInstant,tradeArrowGeometry,windowMarker,compactTimelineStamp,buildProjection,projectionAt}=LunarCycleDisplay;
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
function cycleName(mode){return mode==="phase"?"Lunar phase (True Lunar Phase)":mode==="zodiac"?"Lunar zodiac":mode==="composite"?"50/50 composite":mode==="overlap"?"Overlap (both agree)":"Phase + zodiac reconciliation";}
function criterionName(){return reconciliationCriterion==="probability"?"Highest probability":"Most profitable";}
function reportHistory(){return (report.source==="csv"?fmt(report.start):report.start)+" → "+(report.source==="csv"?fmt(report.end):report.end);}
function reportInterval(){return report.source==="csv"?(report.interval==="daily"?"Daily":report.interval+"-minute")+" bars · "+(report.session==="nyse"?"NYSE regular":"Observed sessions"):"Daily bars · NYSE regular";}
function setupText(mode,w){return lab(mode,w.entry)+" → "+lab(mode,w.exit)+" · "+w.span+"° · "+w.samples+" trades · Win rate "+pct(w.winRate)+" · Avg. gross return "+pct(w.averageReturn);}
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
 // Move the icon sideways only when a boundary clamp would cover its data point.
 const ax=Math.abs(g.tip-yy)>10?xx+(xx>R-22?-18:18):xx;
 ctx.beginPath();ctx.moveTo(ax,g.tip);ctx.lineTo(ax-width,g.base);ctx.lineTo(ax+width,g.base);ctx.closePath();ctx.fill();
 ctx.fillRect(ax-3,Math.min(g.base,g.tail),6,Math.abs(g.tail-g.base));
 return {...g,x:ax};
}
function draw(c,o,small){const light=printing||document.body.classList.contains("light"),ctx=c.getContext("2d"),W=c.width,H=c.height,bg=light?"#ffffff":"#111d2e",fg=light?"#28384d":"#d5deeb",muted=light?"#526174":"#aab8cb",grid=light?"#dbe3ec":"#314259",blue=light?"#2269bd":"#67aaf7",gold=light?"#a36b00":"#f0bf5f",green=light?"#147c55":"#5bd1a5",red=light?"#b73e4b":"#fb8b98";
 ctx.clearRect(0,0,W,H);ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 const dual=o.kind==="line"&&o.series.some(s=>s.color==="gold"),L=small?100:105,R=W-(dual?112:42),T=55,B=H-100,span=o.span||360,x=a=>L+a/span*(R-L);
 const values=o.series.filter(s=>!dual||s.color!=="gold").flatMap(s=>s.values.map(p=>p.y)).filter(Number.isFinite),force=o.kind==="probability",fixed=force||o.normalized;
 let lo=fixed?0:Math.min(0,...values),hi=fixed?100:Math.max(0,...values);if(lo===hi){lo-=1;hi+=1;}if(!fixed){const pad=(hi-lo)*.13;lo-=pad;hi+=pad;}
 const y=v=>B-(v-lo)/(hi-lo)*(B-T);let yg=y;
 if(dual){const v=o.series.find(s=>s.color==="gold").values.map(p=>p.y).filter(Number.isFinite);let gl=Math.min(0,...v),gh=Math.max(0,...v);if(gl===gh){gl-=1;gh+=1;}const pad=(gh-gl)*.13;gl-=pad;gh+=pad;yg=v=>B-(v-gl)/(gh-gl)*(B-T);ctx.font="22px system-ui";ctx.fillStyle=gold;ctx.textAlign="left";ctx.textBaseline="middle";for(let i=0;i<=5;i++){const val=gl+(gh-gl)*i/5;ctx.fillText(val.toFixed(1)+"%",R+9,yg(val));}ctx.font="bold 22px system-ui";ctx.textAlign="right";ctx.fillText("Current %",W-12,24);ctx.textAlign="left";ctx.fillStyle=blue;ctx.fillText(o.normalized?"Normalized 0–100":"Historical %",L,24);}
 ctx.font="22px system-ui";ctx.textAlign="right";ctx.textBaseline="middle";
 for(let i=0;i<=5;i++){const v=lo+(hi-lo)*i/5,yy=y(v);ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,yy);ctx.lineTo(R,yy);ctx.stroke();ctx.fillStyle=dual?blue:muted;ctx.fillText(v.toFixed(fixed?0:1)+(o.normalized?"":"%"),L-10,yy);}
 if(lo<=0&&hi>=0){ctx.strokeStyle=muted;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(L,y(0));ctx.lineTo(R,y(0));ctx.stroke();}
 const tick=o.kind==="window"?Math.max(o.step,Math.ceil(span/o.step/5)*o.step):o.mode==="zodiac"?30:90;
 const ticks=[];for(let a=0;a<=span;a+=tick)ticks.push(a);if(ticks.at(-1)!==span){if(span-ticks.at(-1)<tick*.45)ticks.pop();ticks.push(span);}
 for(const a of ticks){const xx=x(a);ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.textAlign=a===0?"left":a===span?"right":"center";ctx.fillStyle=fg;ctx.font=(small?21:24)+"px system-ui";const absolute=(o.start||0)+a;if(o.mode==="zodiac"){const s=signs[Math.floor(angle(absolute)/30)].split(" ");ctx.fillText(s[0],xx,B+23);ctx.font=(small?16:18)+"px system-ui";ctx.fillText(s[1],xx,B+48);}else{ctx.fillText((o.kind==="window"?angle(absolute):absolute)+"°",xx,B+22);const z=angle(absolute);if(z%90===0){ctx.font=(small?17:20)+"px system-ui";ctx.fillText(phaseGlyphs[z/45]+" "+phases[z/90],xx,B+48);}}}
 if(o.window){ctx.save();ctx.globalAlpha=.14;ctx.fillStyle=o.window.direction==="long"?green:red;for(const [a,b] of windowRanges(o.window.entry,o.window.span))ctx.fillRect(x(a),T,x(b)-x(a),B-T);ctx.restore();}
 if(o.kind==="bar"||force){const vals=o.series[0].values,bw=(R-L)/vals.length*.70;vals.forEach(p=>{if(!Number.isFinite(p.y))return;const xx=x(p.a+o.step/2),top=Math.min(y(0),y(p.y)),h=Math.max(2,Math.abs(y(p.y)-y(0)));ctx.fillStyle=force?(p.y>=50?green:red):(p.y>=0?green:red);ctx.fillRect(xx-bw/2,top,bw,h);if(vals.length<=36){ctx.font=(vals.length>24?14:18)+"px system-ui";ctx.textAlign="center";ctx.fillStyle=fg;ctx.fillText(p.y.toFixed(force?0:1)+"%",xx,p.y>=0?top-12:top+h+12);}});if(force){ctx.strokeStyle=muted;ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(L,y(50));ctx.lineTo(R,y(50));ctx.stroke();ctx.setLineDash([]);}}
 else for(const s of o.series){ctx.strokeStyle=s.color==="gold"?gold:s.color==="red"?red:s.color==="green"?green:blue;ctx.lineWidth=s.color==="gold"?3:4;ctx.beginPath();let started=false;for(const p of s.values){if(!Number.isFinite(p.y)){started=false;continue;}const py=s.color==="gold"?yg(p.y):y(p.y);if(started)ctx.lineTo(x(p.a),py);else ctx.moveTo(x(p.a),py);started=true;}ctx.stroke();}
 if(o.marker!==undefined&&Number.isFinite(o.marker)){const xx=x(o.marker);ctx.strokeStyle=gold;ctx.lineWidth=2;ctx.setLineDash([8,6]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=gold;ctx.textAlign=xx>R-110?"right":xx<L+110?"left":"center";ctx.font="bold 23px system-ui";ctx.fillText("Now",xx,o.markerLabelBottom?B-14:T-23);}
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
function table(parent,headings,rows,highlight){const wrap=add(parent,"div","lc-table"),t=add(wrap,"table"),h=add(add(t,"thead"),"tr");headings.forEach(v=>add(h,"th","",v));const body=add(t,"tbody");rows.forEach((row,i)=>{const tr=add(body,"tr");row.forEach((v,j)=>add(tr,"td",highlight?.(i,j)?"lc-highlight":"",String(v??"—")));});return {text:[headings,...rows].map(r=>r.join("\t")).join("\n"),rows:[headings,...rows]};}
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
  const entry=m.action==="BUY"||m.action==="SHORT",group=groups[entry?0:1],title=m.context?(entry?(m.context==="Past context"?"PAST ":"NO TRADE "):"")+m.action:m.action+" "+m.index,date=compactTimelineStamp(m,displayZone());
  const width=Math.max(title.length,date.length)*9+12,xx=toX(m.time),center=Math.max(L+width/2,Math.min(R-width/2,xx));
  let lane=group.findIndex(end=>end+4<=center-width/2);if(lane<0)lane=group.length;group[lane]=center+width/2;
  labels.push({m,title,date,center,lane,entry});
 }
 const entryRows=groups[0].length,T=Math.max(94,(entryRows+groups[1].length)*42+10),height=T+370;
 if(c.height!==height)c.height=height;const H=c.height,B=H-80;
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
 for(let i=0;i<=6;i++){const t=p.start+(p.end-p.start)*i/6,xx=x(t);ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.fillStyle=fg;ctx.textAlign=i===0?"left":i===6?"right":"center";ctx.font="20px system-ui";ctx.fillText(dateLabel.format(new Date(t)),xx,B+27);}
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
 if(Number.isFinite(p.now)){
  const xx=x(p.now);ctx.strokeStyle=nowColor;ctx.lineWidth=3;ctx.setLineDash([10,5]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=nowColor;ctx.font="bold 18px system-ui";ctx.textAlign="left";ctx.fillText("NOW",Math.min(xx+5,R-55),T+16);
 }
 if(Number.isFinite(p.cursor)){
  const xx=x(p.cursor);ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B);ctx.stroke();ctx.setLineDash([]);
  const v=projectionAt(p,p.cursor);if(Number.isFinite(v?.value)){ctx.fillStyle=gold;ctx.beginPath();ctx.arc(xx,y(v.value),6,0,Math.PI*2);ctx.fill();}
 }
 ctx.fillStyle=fg;ctx.font="20px system-ui";ctx.textAlign="center";ctx.fillText("Calendar time · "+displayZone()+" · labels: trade close if known; otherwise crossing",(L+R)/2,H-34);ctx.font="16px system-ui";ctx.fillText("Repeated historical shape, not a price forecast · gray: past context · amber: no eligible trade",(L+R)/2,H-13);
}
function makeProjection(parent,r,w,setup){
 const p=buildProjection(r.path,r.futureBoundaries,w.upcoming,w.entry,w.direction,normalized(),Date.parse(report.now),w.exit);
 if(!p){add(parent,"p","lc-caption","No repeating-cycle timeline is available for these occurrences.");return;}
 const box=add(parent,"div","lc-timeline"),heading=add(box,"div","lc-heading"),labels=add(heading,"div");
 add(labels,"h3","",setup+" · Repeating cycle timeline");
 add(labels,"small","",p.count+" upcoming occurrences · previous and current cycle context · "+(p.normalized?"Normalized 0–100 profile":"Historical return profile; resets each cycle")+(p.complete?"":" · final cycle limited by calendar coverage"));
 const controls=add(heading,"div","chart-actions"),c=add(box,"canvas","lc-chart lc-timeline-chart");c.width=1600;c.height=440;c.setAttribute("role","img");c.setAttribute("aria-label",setup+" historical cycle repeated across past and future calendar time");
 const file=()=>report.symbol.replace(/[^A-Z0-9._-]/gi,"_")+"_"+r.mode+"_"+setup.replace(/[^a-z0-9]+/gi,"_")+"_timeline.png";
 imageActions(controls,c,()=>({mode:r.mode,title:setup+" · Repeating cycle timeline",lines:[(p.normalized?"Normalized detrended profile (0–100)":"Historical cumulative mean return (%)")+" · "+r.step+"° boundaries · "+r.completeCycles+" complete cycles",setupText(r.mode,w),"Timeline: "+fmt(new Date(p.start).toISOString())+" → "+fmt(new Date(p.end).toISOString()),"Cursor: "+fmt(new Date(p.cursor??p.now??p.start).toISOString())],legends:[[["blue","Historical profile"],["green","Buy / cover"],["red","Sell / short"],["purple","Report time"]],[["#8494a7","Past context"],["amber","No eligible trade"],["gold","Scan cursor"]]],note:"Repeated historical shape, not a price forecast · scheduled closes shown when known"}),file);
 const scan=add(box,"div","lc-timeline-controls"),readout=add(scan,"div","lc-timeline-readout"),row=add(scan,"div","lc-timeline-row"),range=add(row,"input"),select=add(row,"select");
 range.type="range";range.min="0";range.max=String(Math.ceil((p.end-p.start)/1000));range.step="1";range.setAttribute("aria-label","Scan previous and future dates and times");
 select.setAttribute("aria-label","Jump to exact entry or exit");const first=add(select,"option","","Jump to entry / exit…");first.value="";
 const choices=[];for(const m of p.markers){choices.push({time:m.time,label:m.action+" "+m.index+" • crossing • "+fmt(new Date(m.time).toISOString()),marker:m});if(Number.isFinite(m.close))choices.push({time:m.close,label:m.action+" "+m.index+" • trade close • "+fmt(new Date(m.close).toISOString()),marker:m});}
 if(Number.isFinite(p.now))choices.push({time:p.now,label:"NOW • "+fmt(new Date(p.now).toISOString())});
 for(const m of p.contextMarkers)choices.push({time:m.time,label:m.context+" • "+m.action+" crossing • "+fmt(new Date(m.time).toISOString()),marker:m});
 choices.sort((a,b)=>a.time-b.time);
 for(const [i,q] of choices.entries()){const o=add(select,"option","",q.label);o.value=String(i);}
 add(box,"p","lc-caption","Move across the chart or use the slider to scan date and time. Purple NOW marks the report time. Gray windows show past context; amber windows have no eligible upcoming trade. Neither represents an executed trade. Date/time labels use the scheduled trade close if known; otherwise the exact crossing. Colored arrows mark listed exact crossings; diamonds mark scheduled execution closes when known. The repeating curve is historical, not projected price.");
 function update(t,chosen=null){
  p.cursor=Math.max(p.start,Math.min(p.end,t));range.value=String(Math.round((p.cursor-p.start)/1000));drawProjection(c,p);const state=projectionAt(p,p.cursor);
  const date=fmt(new Date(p.cursor).toISOString());readout.replaceChildren();add(readout,"strong","",date);
  if(state)add(readout,"span","", " · "+state.angle.toFixed(1)+"° (interpolated between crossings) · "+(p.normalized?"Cycle: "+num(state.value):"Historical profile: "+pct(state.value)));
  const event=chosen||[...p.markers,...p.contextMarkers].find(m=>Math.abs(m.time-p.cursor)<1000||Number.isFinite(m.close)&&Math.abs(m.close-p.cursor)<1000);
  if(event)add(readout,"div","lc-caption",event.context?event.context+" · "+event.action+" crossing "+fmt(new Date(event.time).toISOString())+" · no execution shown":event.action+" "+event.index+" · crossing "+fmt(new Date(event.time).toISOString())+" · trade close "+(Number.isFinite(event.close)?fmt(new Date(event.close).toISOString()):"not available without a known session schedule"));
 }
 function pointer(e){const rect=c.getBoundingClientRect();if(!rect.width)return;const px=(e.clientX-rect.left)/rect.width*c.width,portion=Math.max(0,Math.min(1,(px-100)/(c.width-135))),target=p.start+portion*(p.end-p.start),snap=choices.find(q=>Math.abs(q.time-target)/(p.end-p.start)*(c.width-135)<8);select.value="";update(snap?snap.time:Math.round(target/1000)*1000,snap?.marker);}
 c.addEventListener("pointermove",e=>{if(e.pointerType==="mouse"||e.buttons)pointer(e);});c.addEventListener("pointerdown",pointer);
 range.oninput=()=>{select.value="";update(p.start+Number(range.value)*1000);};select.onchange=()=>{if(select.value!==""){const q=choices[Number(select.value)];if(q)update(q.time,q.marker);}};
 projectionCharts.push({c,p});update(p.now??p.start);
}
function renderBehavior(root,r){
 const a=panel(root,r.mode==="phase"?"True Lunar Phase · Historical behavior":"Zodiac · Historical behavior","Detrended historical average cycle (0–100); descriptions are derived from the displayed sample, not predictions.");
 const p=normalizePath(r.path).slice(0,-1),valid=p.filter(x=>Number.isFinite(x.normalized));
 if(valid.length<3||Math.max(...valid.map(x=>x.normalized))-Math.min(...valid.map(x=>x.normalized))<1e-8){add(a.p,"p","","Insufficient variation or observations for meaningful turning points.");return;}
 const hi=valid.reduce((x,y)=>x.normalized>=y.normalized?x:y),lo=valid.reduce((x,y)=>x.normalized<=y.normalized?x:y);
 const label=x=>lab(r.mode,x.angle),highs=[],lows=[];
 for(let i=0;i<p.length;i++){const prev=p[(i+p.length-1)%p.length],cur=p[i],next=p[(i+1)%p.length];if(![prev,cur,next].every(x=>Number.isFinite(x.normalized)))continue;if(cur.normalized>prev.normalized&&cur.normalized>next.normalized)highs.push(cur);if(cur.normalized<prev.normalized&&cur.normalized<next.normalized)lows.push(cur);}
 highs.sort((x,y)=>y.normalized-x.normalized);lows.sort((x,y)=>x.normalized-y.normalized);
 add(a.p,"p","lc-overview-lead",report.symbol+" reaches its historical cycle low at "+label(lo)+" and its peak at "+label(hi)+".");
 const secondHigh=highs.find(x=>x.angle!==hi.angle),secondLow=lows.find(x=>x.angle!==lo.angle);
 if(secondHigh||secondLow)add(a.p,"p","lc-note",[secondHigh?"Secondary high: "+label(secondHigh):null,secondLow?"Secondary low: "+label(secondLow):null].filter(Boolean).join(" · "));
 add(a.p,"p","lc-note","Net historical rise: "+label(lo)+" → "+label(hi)+". Net decline: "+label(hi)+" → "+label(lo)+" (cyclic order; intermediate reversals may occur).");
 if(r.mode==="phase"){
  const value=x=>{const z=angle(x),i=Math.floor(z/r.step),f=(z-i*r.step)/r.step;return p[i]?.normalized+(p[(i+1)%p.length]?.normalized-p[i]?.normalized)*f;};
  const dir=(x,y)=>Math.abs(y-x)<.5?"is roughly flat":y>x?"rises":"falls";
  for(let i=0;i<4;i++){const x=i*90,v=value(x),before=value(x-45),after=value(x+45);if(![v,before,after].every(Number.isFinite))continue;add(a.p,"p","lc-note",phaseGlyphs[i*2]+" "+phases[i]+": "+report.symbol+" "+dir(before,v)+" into this phase and "+dir(v,after)+" afterward"+(before<v&&after>v?" — the rise continues past the phase.":before>v&&after<v?" — the decline continues past the phase.":".") );}
 }else add(a.p,"p","lc-caption","Turning points are sampled at "+r.step+"° intervals. Sign labels include degrees within the sign; the exact turning point between sampled boundaries is unknown.");
}
function renderOpportunities(root,r){
 if(!r.opportunities)return;
 const a=panel(root,"Top distinct trading opportunities","Probability: "+(report.maxHolding?"1–"+report.maxHolding+" trading sessions":"full cycle")+" · profitability and return per session use the full allowed segment. Training-selected windows with separate holdout when sufficient.");
 const groups=[["probabilityLong","Probability · long"],["probabilityShort","Probability · short"],["profitableLong","Profitability · long"],["profitableShort","Profitability · short"],["efficientLong","Return/session · long"],["efficientShort","Return/session · short"]];
 for(const [key,title] of groups){
  const d=add(a.p,"details","lc-context");d.open=key.startsWith("probability");add(d,"summary","",title);
  const list=r.opportunities[key]||[];
  if(!list.length){add(d,"p","lc-caption","No eligible windows for this setting. Try a longer history or holding period.");continue;}
  add(d,"p","lc-caption",list[0].selection==="training"?"Selected using training cycles only; holdout is independent.":"Full-history selection only; insufficient independent holdout.");
  table(d,["Rank","Entry → exit","Win rate","Avg return","Avg / max sessions","Return/session","Avg win / loss","Positive years","N","Holdout win / return / N"],list.map((w,i)=>[i+1,lab(r.mode,w.entry)+" → "+lab(r.mode,w.exit),pct(w.winRate),pct(w.averageReturn),num(w.averageSessions)+" / "+w.maxSessions,pct(w.returnPerSession),pct(w.averageWin)+" / "+pct(w.averageLoss),w.positiveYears+" / "+w.years,w.samples,w.holdout&&w.holdout.samples?pct(w.holdout.winRate)+" / "+pct(w.holdout.averageReturn)+" / "+w.holdout.samples:"Unavailable"]));
  for(const [i,w] of list.entries()){const q=add(d,"details","lc-context");add(q,"summary","",title+" #"+(i+1)+" · next dates");if(w.upcoming?.length)table(q,["Entry crossing","Entry close","Exit crossing","Exit close"],w.upcoming.map(v=>[fmt(v.entryUTC),closeLabel(v.entryCloseUTC),fmt(v.exitUTC),closeLabel(v.exitCloseUTC)]));else add(q,"p","lc-caption","No eligible upcoming dates within the schedule and holding limit.");}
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
 keys.forEach((k,j)=>{const w=r.efficiency[k],a=panel(four,titles[j],w?lab(mode,w.entry)+" → "+lab(mode,w.exit)+" · "+w.span+"°"+(w.exit<=w.entry?" · crosses cycle boundary":""):"Not enough eligible trades");if(!w){add(a.p,"p","lc-message","Try a longer history or lower minimum trades.");return;}
 makeChart(a.p,a.head,{mode,kind:"line",span:360,step:r.step,normalized:norm,window:w,marker:subNow,markerLabelBottom:true,title:titles[j]+(norm?" normalized context":" historical context"),series:[{color:"blue",values:historicalPoints}]},true);add(a.p,"p","lc-caption","Full historical cycle; highlighted window is the optimized setup (N = "+w.samples+" trades). The context line is not strategy profit.");
 const detail=add(a.p,"details","lc-context"),ds=add(detail,"summary","","View original selected-cohort trade path"),dh=add(detail,"div","lc-heading");makeChart(detail,dh,{mode,kind:"window",start:w.entry,span:w.span,step:r.step,direction:w.direction,setupWindow:w,marker:windowMarker(subNow,w.entry,w.span),markerLabelBottom:true,title:titles[j]+" cohort trade path",series:[{color:w.direction==="long"?"green":"red",values:w.path.map(p=>({a:p.angle,y:p.averageReturn}))}]},true);
 const stats=add(a.p,"div","lc-stats");for(const [label,v,focus] of [["Win rate",pct(w.winRate),j>=2],["Average return",pct(w.averageReturn),j<2],["Trades / avg. "+unit,w.samples+" / "+num(w.averageHolding),false]]){const n=add(stats,"div",focus?"focus":"");add(n,"small","",label);add(n,"b","",v);}});
 const eff=panel(root,"Efficiency Test","Ranked by average return or win rate. Probability windows obey the selected holding limit; ties favor shorter holds.");const er=keys.map((k,i)=>{const w=r.efficiency[k];return w?[titles[i],lab(mode,w.entry),lab(mode,w.exit),pct(w.averageReturn),pct(w.winRate),w.samples,num(w.averageHolding)]:[titles[i],"—","—","—","—","—","—"];});tableTools(eff.head,table(eff.p,["Setup","Entry boundary","Exit boundary","Average return","Win rate","Trades","Avg. "+unit],er,(i,j)=>i<2?j===3:j===4));
 const proj=panel(root,"Upcoming segment occurrences","Display time zone: "+displayZone()+". "+(report.source==="csv"&&report.session==="observed"?"Exact crossings only; future trade closes require a known session schedule.":"Exact crossing and prior eligible scheduled trade close."));proj.p.classList.add("lc-projections");keys.forEach((k,i)=>{const w=r.efficiency[k],d=add(proj.p,"details");d.open=true;add(d,"summary","",titles[i]+(w?" · "+lab(mode,w.entry)+" → "+lab(mode,w.exit):""));if(!w?.upcoming?.length){add(d,"p","lc-message","No eligible upcoming occurrences in the available calendar.");return;}table(d,["Entry crossing","Entry trade close","Exit crossing","Exit trade close"],w.upcoming.map(v=>[fmt(v.entryUTC),closeLabel(v.entryCloseUTC),fmt(v.exitUTC),closeLabel(v.exitCloseUTC)]));makeProjection(d,r,w,titles[i]);});
 const road=panel(root,"Segment roadmap","Per-boundary historical statistics; all returns are long-direction underlying returns.");tableTools(road.head,table(road.p,["From","To","Average return","Up probability","Trades","Avg. "+unit],r.intervals.map(i=>[lab(mode,i.angle),lab(mode,i.exit),pct(i.averageReturn),pct(i.winRate),i.samples,num(i.averageHolding)])));
 const v=panel(root,"Chronological holdout","Training: "+r.validation.trainingCycles+" cycles · holdout: "+r.validation.holdoutCycles+" cycles. These are independent training-selected windows, not the full-history winners.");tableTools(v.head,table(v.p,["Setup","Entry","Exit","Train return","Train wins","Holdout return","Holdout wins","Holdout trades"],keys.map((k,i)=>{const w=r.validation.results[k];return w?[titles[i],lab(mode,w.entry),lab(mode,w.exit),pct(w.training.averageReturn),pct(w.training.winRate),pct(w.holdout.averageReturn),pct(w.holdout.winRate),w.holdout.samples]:[titles[i],"—","—","—","—","—","—","—"];})));
}
const reconciliationNames={phase:"True Lunar Phase",zodiac:"Zodiac",overlap:"Overlap (both agree)",composite:"50/50 composite"};
const reconciliationState=s=>({long:"Long",short:"Short",conflict:"Conflict",neutral:"No trade",unavailable:"Unavailable"}[s]||"Unavailable");
const reconciliationColors=light=>({long:light?"#167b50":"#5bd1a5",short:light?"#b53a50":"#fb8b98",conflict:light?"#9b6700":"#eeb759",neutral:light?"#d4dce6":"#38495e",unavailable:light?"#a7b0ba":"#536276"});
const reportModes=["phase","zodiac","composite","overlap"];
const methodLegend=focus=>[...(focus==="composite"?[[["gold","50/50 composite"]]]:focus==="overlap"?[[["blue","Lunar phase"],["purple","Zodiac"]]]:[[["blue","Lunar phase"],["purple","Zodiac"],["gold","50/50 composite"]]]),[["green","Long"],["red","Short"],["amber","Conflict"],["#8494a7","Neutral / unavailable"]]];
function combinedMetadata(focus,r,t){
 const m=r.byCriterion[reconciliationCriterion],state=m.points.findLast(p=>p.time<=t),title=focus==="composite"?"Equal-weight normalized profile · slope direction":focus==="overlap"?"Shared directional trading windows":"Phase, zodiac & 50/50 composite";
 const status=focus==="composite"?"Direction: "+reconciliationState(state?.compositeSignal):focus==="overlap"?"Agreement: "+reconciliationState(state?.overlap):"Overlap: "+reconciliationState(state?.overlap)+" · Composite: "+reconciliationState(state?.compositeSignal);
 const metric=m.holdout.find(m=>m.method===focus);
 return {mode:focus,title,lines:["Selection: "+criterionName()+" · normalized historical profiles (0–100)"+(focus==="composite"?" · slope rule independent of window criterion":""),"Timeline: "+fmt(new Date(r.chartStart).toISOString())+" → "+fmt(new Date(r.chartEnd).toISOString()),"Cursor: "+fmt(new Date(t).toISOString())+" · "+status,metric?"Holdout: "+pct(metric.totalReturn)+" gross · Win rate "+pct(metric.winRate)+" · "+(metric.trades??"—")+" trades · Closed-trade drawdown "+pct(metric.maxDrawdown):null],legends:methodLegend(focus),note:"Historical profile, not a price forecast · prior eligible completed close; no invented prices"};
}
function criterionControl(parent){
 const label=add(parent,"label","lc-check","Comparison selection ");const s=add(label,"select");
 for(const [v,caption] of [["probability","Highest probability"],["profitable","Most profitable"]]){const o=add(s,"option","",caption);o.value=v;}
 s.value=reconciliationCriterion;s.onchange=()=>{reconciliationCriterion=s.value;renderOverview();renderCombinedViews();renderReconciliation();choose(selected);};return s;
}
function renderOverview(){
 const root=$("method-overview");root.replaceChildren();const r=report.reconciliation;
 const a=panel(root,"Which approach performed better?","Common out-of-sample holdout · models selected on earlier history · gross returns before costs.");
 if(!r){add(a.p,"p","lc-caption","Insufficient shared history for a comparison.");return;}
 criterionControl(a.head);const m=r.byCriterion[reconciliationCriterion],eligible=m.holdout.filter(v=>v.trades>=report.minSamples&&v.totalReturn>0).sort((a,b)=>b.totalReturn-a.totalReturn),leader=eligible[0];
 add(a.p,"p","lc-overview-lead",leader?"Holdout leader: "+reconciliationNames[leader.method]+" · "+pct(leader.totalReturn)+" gross return":"No positive result with the requested minimum number of trades");
 const cards=add(a.p,"div","lc-method-cards");
 for(const row of [...m.holdout].sort((a,b)=>(b.totalReturn??-Infinity)-(a.totalReturn??-Infinity))){
  const card=add(cards,"button","lc-method-card");card.type="button";card.setAttribute("data-method",row.method);card.setAttribute("aria-pressed",String(selected===row.method));card.onclick=()=>choose(row.method);
  add(card,"span","",""+reconciliationNames[row.method]);add(card,"strong",row.totalReturn>0?"lc-positive":row.totalReturn<0?"lc-negative":"",pct(row.totalReturn));add(card,"small","",pct(row.winRate)+" wins · "+(row.trades??"—")+" trades");add(card,"small","","Drawdown "+pct(row.maxDrawdown));
 }
 add(a.p,"p","lc-caption","Holdout: "+fmt(r.holdoutStart)+" → "+fmt(r.end)+". Choose any method below or select its result above. Drawdown is closed-trade only. Past performance is not predictive.");
}
function renderCombinedViews(){
 reconciliationCharts=reconciliationCharts.filter(c=>!c.focus||c.focus==="reconciliation");
 for(const mode of ["composite","overlap"]){
  const root=$(mode+"-report");root.replaceChildren();const r=report.reconciliation,comp=mode==="composite";
  const a=panel(root,report.symbol+" · "+cycleName(mode),comp?"Equal-weight mean of the two normalized historical profiles; long on rising segments, short on falling segments.":"Long or short only when both selected lunar windows agree in direction; flat otherwise.");
  if(!r){add(a.p,"p","lc-message","Insufficient shared price history.");continue;}
  const m=r.byCriterion[reconciliationCriterion],signalKey=comp?"compositeSignal":"overlap",list=comp?m.compositeWindows:m.upcoming;
  const current=m.current?.[signalKey],h=m.holdout.find(x=>x.method===mode),fit=m.historical.find(x=>x.method===mode);
  const stats=add(a.p,"div","lc-reconcile-summary");
  for(const [label,value,note] of [["Current historical bias",reconciliationState(current),comp?"Normalized slope":"Phase + zodiac agreement"],["Holdout gross return",pct(h?.totalReturn),(h?.trades??"—")+" trades · "+pct(h?.winRate)+" wins"],["Closed-trade drawdown",pct(h?.maxDrawdown),"Exposure "+pct(h?.exposure)]]){
   const card=add(stats,"div","lc-reconcile-result");add(card,"small","",label);add(card,"strong","",value);add(card,"p","lc-caption",note);
  }
  add(a.p,"p","lc-caption","Window selection: "+criterionName()+(comp?" (composite slope does not depend on this selection)":"")+". Calendar-aligned normalized profiles; no standalone angular optimization for these combined methods.");
  const box=add(a.p,"div","lc-timeline"),head=add(box,"div","lc-heading");add(head,"h3","",comp?"Composite direction timeline":"Shared-window timeline");
  const actions=add(head,"div","chart-actions"),c=add(box,"canvas","lc-chart lc-timeline-chart");c.width=1600;c.height=460;c.setAttribute("role","img");c.setAttribute("aria-label",cycleName(mode)+" historical profile and directional trading windows");
  const chart={c,r,m,t:r.now,focus:mode};reconciliationCharts.push(chart);imageActions(actions,c,()=>combinedMetadata(mode,r,chart.t),()=>report.symbol.replace(/[^A-Z0-9._-]/gi,"_")+"_"+mode+"_"+reconciliationCriterion+".png");
  const pal=exportPalette();for(const row of methodLegend(mode))legend(box,row.map(([color,label])=>[pal[color]||color,label]));
  const readout=add(box,"p","lc-timeline-readout"),slider=add(box,"input","lc-reconcile-slider");slider.type="range";slider.min="0";slider.max=String(Math.ceil((r.chartEnd-r.chartStart)/1000));slider.step="1";slider.setAttribute("aria-label","Scan date and time");
  function update(t){chart.t=Math.max(r.chartStart,Math.min(r.chartEnd,t));slider.value=String(Math.round((chart.t-r.chartStart)/1000));drawReconciliation(c,r,m,chart.t,mode);const p=m.points.findLast(v=>v.time<=chart.t);readout.textContent=fmt(new Date(chart.t).toISOString())+" · "+reconciliationState(p?.[signalKey])+(comp?" · Composite "+num(p?.composite):" · Phase "+reconciliationState(p?.phaseSignal)+" · Zodiac "+reconciliationState(p?.zodiacSignal));}
  slider.oninput=()=>update(r.chartStart+Number(slider.value)*1000);const pointer=e=>{const rect=c.getBoundingClientRect();if(rect.width)update(r.chartStart+Math.max(0,Math.min(1,((e.clientX-rect.left)/rect.width*1600-88)/(1600-123)))*(r.chartEnd-r.chartStart));};c.addEventListener("pointermove",e=>{if(e.pointerType==="mouse"||e.buttons)pointer(e);});c.addEventListener("pointerdown",pointer);update(r.now);
  const windows=panel(root,comp?"Upcoming composite windows":"Upcoming overlap windows","Crossings and eligible trade closes. Unknown schedules show crossings only; same-close windows remain visible as no trade.");
  const cols=["Direction","Entry crossing","Entry close","Exit crossing","Exit close","Status"],rows=list.map(w=>[reconciliationState(w.direction),fmt(w.entryUTC),closeLabel(w.entryCloseUTC),w.truncated?"Beyond horizon":fmt(w.exitUTC),closeLabel(w.exitCloseUTC),w.status]);if(rows.length){table(windows.p,cols,rows.slice(0,6));if(rows.length>6){const detail=add(windows.p,"details","lc-reconcile-details");add(detail,"summary","","All "+rows.length+" windows (including skipped windows)");tableTools(windows.head,table(detail,cols,rows));}else tableTools(windows.head,{text:[cols,...rows].map(r=>r.join("\t")).join("\n")});}else add(windows.p,"p","lc-caption","No windows in this horizon.");
  const performance=panel(root,"Historical performance","Same common holdout as the four-method comparison. Full history is fitted in-sample.");
  tableTools(performance.head,table(performance.p,["Period","Gross return","Win rate","Avg. trade","Trades","Closed-trade drawdown","Exposure"],[[ "Holdout",h],["Full-history fitted",fit]].map(([label,v])=>[label,pct(v?.totalReturn),pct(v?.winRate),pct(v?.averageReturn),v?.trades??"—",pct(v?.maxDrawdown),pct(v?.exposure)])));
 }
}
function drawReconciliation(c,r,m,t,focus="reconciliation"){
 const light=printing||document.body.classList.contains("light"),ctx=c.getContext("2d"),W=c.width,H=c.height,L=88,R=W-35,T=38,B=H-126;
 const bg=light?"#fff":"#111d2e",fg=light?"#28384d":"#d5deeb",grid=light?"#dbe3ec":"#314259",colors=reconciliationColors(light),lines={phase:light?"#2269bd":"#67aaf7",zodiac:light?"#7a348f":"#bf9cf2",composite:light?"#ad6b00":"#ffd16b"};
 const x=v=>L+(v-r.chartStart)/(r.chartEnd-r.chartStart)*(R-L),y=v=>B-(v/100)*(B-T);
 ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);ctx.font="20px system-ui";ctx.textBaseline="middle";
 for(let k=0;k<=100;k+=25){const yy=y(k);ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,yy);ctx.lineTo(R,yy);ctx.stroke();ctx.fillStyle=fg;ctx.textAlign="right";ctx.fillText(String(k),L-10,yy);}
 const dateFmt=new Intl.DateTimeFormat("en-US",{timeZone:displayZone(),month:"short",day:"numeric",year:"2-digit"});
 for(let i=0;i<=6;i++){const tt=r.chartStart+(r.chartEnd-r.chartStart)*i/6,xx=x(tt);ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B+48);ctx.stroke();ctx.fillStyle=fg;ctx.textAlign=i===0?"left":i===6?"right":"center";ctx.fillText(dateFmt.format(new Date(tt)),xx,B+69);}
 for(let i=0;i<m.points.length-1;i++){const a=m.points[i],b=m.points[i+1],xx=x(a.time),w=x(b.time)-xx;if(focus!=="composite"){ctx.fillStyle=colors[a.overlap]||colors.unavailable;ctx.fillRect(xx,B+10,w,16);}if(focus!=="overlap"){ctx.fillStyle=colors[a.compositeSignal]||colors.unavailable;ctx.fillRect(xx,B+(focus==="composite"?10:32),w,16);}}
 ctx.fillStyle=fg;ctx.textAlign="right";ctx.font="15px system-ui";if(focus!=="composite")ctx.fillText("Overlap",L-8,B+18);if(focus!=="overlap")ctx.fillText("Composite",L-8,B+(focus==="composite"?18:40));
 for(const key of (focus==="composite"?["composite"]:focus==="overlap"?["phase","zodiac"]:["phase","zodiac","composite"])){ctx.strokeStyle=lines[key];ctx.lineWidth=key==="composite"?4:2;ctx.beginPath();let started=false;for(const p of m.points){if(!Number.isFinite(p[key])){started=false;continue;}if(started)ctx.lineTo(x(p.time),y(p[key]));else ctx.moveTo(x(p.time),y(p[key]));started=true;}ctx.stroke();}
 for(const [tt,color,text] of [[r.now,light?"#783995":"#c7a1f5","NOW"],[t,light?"#34465b":"#edf4fc",""]]){if(!Number.isFinite(tt))continue;const xx=x(tt);ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash([7,5]);ctx.beginPath();ctx.moveTo(xx,T);ctx.lineTo(xx,B+48);ctx.stroke();ctx.setLineDash([]);if(text){ctx.fillStyle=color;ctx.textAlign="left";ctx.fillText(text,Math.min(xx+5,R-48),T-14);}}
 ctx.fillStyle=fg;ctx.textAlign="center";ctx.font="16px system-ui";ctx.fillText("Normalized historical profiles · "+(focus==="overlap"?"Shared directional windows":"50/50 composite")+" · "+displayZone()+" · not a price forecast",(L+R)/2,H-15);
}
function renderReconciliation(){
 const root=$("reconciliation-report");root.replaceChildren();reconciliationCharts=reconciliationCharts.filter(c=>c.focus&&c.focus!=="reconciliation");
 add(root,"h2","lc-reconciliation-heading","Lunar Cycle Reconciliation");const r=report.reconciliation,section=panel(root,"Where do the methods agree?","Independent comparison of phase, zodiac, overlap and composite.");
 if(!r){add(section.p,"p","lc-message","Insufficient shared price history for reconciliation.");return;}
 const model=r.byCriterion[reconciliationCriterion],current=model.current;
 criterionControl(section.head);
 const summary=add(section.p,"div","lc-reconcile-summary"),state=current?.overlap??"unavailable",status=state==="long"?"Both favor long":state==="short"?"Both favor short":state==="conflict"?"Cycles in conflict":state==="neutral"?"No shared trade window":"Insufficient data";
 const main=add(summary,"div","lc-reconcile-result lc-state-"+state);add(main,"small","","Current cycle agreement");add(main,"strong","",status);add(main,"p","lc-caption","Phase: "+reconciliationState(current?.phaseSignal)+" · Zodiac: "+reconciliationState(current?.zodiacSignal)+" · Composite: "+reconciliationState(current?.compositeSignal));
 const next=model.upcoming.find(w=>w.status!=="No trade — same bar close"&&w.status!=="Schedule unavailable"&&w.status!=="Horizon ends — exit unverified"),up=add(summary,"div","lc-reconcile-result");add(up,"small","","Next shared window");add(up,"strong","",next?(next.start<=r.now?"Underway · ":"")+reconciliationState(next.direction):"None in horizon");if(next)add(up,"p","lc-caption",fmt(next.entryCloseUTC||next.entryUTC)+" → "+fmt(next.exitCloseUTC||next.exitUTC)+(next.entryCloseUTC?" · scheduled closes":" · crossings only"));
 const best=model.holdout.filter(m=>m.trades>=report.minSamples&&m.totalReturn>0).sort((a,b)=>b.totalReturn-a.totalReturn)[0],leader=add(summary,"div","lc-reconcile-result");add(leader,"small","","Holdout performance leader");add(leader,"strong","",best?reconciliationNames[best.method]:"No qualified positive result");if(best)add(leader,"p","lc-caption",pct(best.totalReturn)+" gross return · "+best.trades+" trades");
 const chartbox=add(section.p,"div","lc-timeline"),head=add(chartbox,"div","lc-heading");add(head,"h3","","Phase, zodiac & composite");const actions=add(head,"div","chart-actions"),c=add(chartbox,"canvas","lc-chart lc-timeline-chart");c.width=1600;c.height=460;c.setAttribute("role","img");c.setAttribute("aria-label","Three normalized profiles and colored overlap and composite direction rows");
 const name=()=>report.symbol.replace(/[^A-Z0-9._-]/gi,"_")+"_"+reconciliationCriterion+"_reconciliation.png";imageActions(actions,c,()=>combinedMetadata("reconciliation",r,chart.t),name);
 legend(chartbox,[[ "#67aaf7","Lunar phase" ],["#bf9cf2","Zodiac"],["#ffd16b","50/50 composite"],["#5bd1a5","Long"],["#fb8b98","Short"],["#eeb759","Conflict"],["#8494a7","Neutral"]]);
 const readout=add(chartbox,"p","lc-timeline-readout"),slider=add(chartbox,"input","lc-reconcile-slider");slider.type="range";slider.min="0";slider.max=String(Math.ceil((r.chartEnd-r.chartStart)/1000));slider.step="1";slider.setAttribute("aria-label","Scan reconciliation date and time");
 const chart={c,r,m:model,t:r.now,focus:"reconciliation"};reconciliationCharts.push(chart);
 function update(t){chart.t=Math.max(r.chartStart,Math.min(r.chartEnd,t));slider.value=String(Math.round((chart.t-r.chartStart)/1000));drawReconciliation(c,r,model,chart.t);const p=model.points.findLast(v=>v.time<=chart.t);readout.textContent=fmt(isoDate(chart.t))+" · Phase "+reconciliationState(p?.phaseSignal)+" · Zodiac "+reconciliationState(p?.zodiacSignal)+" · Overlap "+reconciliationState(p?.overlap)+" · Composite "+reconciliationState(p?.compositeSignal);}
 function isoDate(t){return new Date(t).toISOString();}
 slider.oninput=()=>update(r.chartStart+Number(slider.value)*1000);const pointer=e=>{const rect=c.getBoundingClientRect();if(rect.width)update(r.chartStart+Math.max(0,Math.min(1,((e.clientX-rect.left)/rect.width*1600-88)/(1600-123)))*(r.chartEnd-r.chartStart));};c.addEventListener("pointermove",e=>{if(e.pointerType==="mouse"||e.buttons)pointer(e);});c.addEventListener("pointerdown",pointer);update(r.now);
 add(section.p,"h3","","Upcoming shared trading windows");const columns=["Direction","Entry crossing","Entry close","Exit crossing","Exit close","Status"],rows=list=>list.map(w=>[reconciliationState(w.direction),fmt(w.entryUTC),closeLabel(w.entryCloseUTC),w.truncated?"Beyond horizon":fmt(w.exitUTC),closeLabel(w.exitCloseUTC),w.status]);
 const good=model.upcoming.filter(w=>w.status!=="No trade — same bar close"&&w.status!=="Schedule unavailable"&&w.status!=="Horizon ends — exit unverified");
 if(good.length)table(section.p,columns,rows(good.slice(0,6)));else add(section.p,"p","lc-caption","No eligible overlapping window in this horizon.");
 const extra=add(section.p,"details","lc-reconcile-details");add(extra,"summary","","All shared and composite windows (including skipped windows)");add(extra,"h3","","Shared trade windows");table(extra,columns,rows(model.upcoming));add(extra,"h3","","Composite rising / falling windows");table(extra,columns,rows(model.compositeWindows));
 add(section.p,"h3","","Which approach performed better?");add(section.p,"p","lc-caption","Common holdout: "+fmt(r.holdoutStart)+" → "+fmt(r.end)+". Models selected only on earlier history; gross, not net returns. The display is independent of the single-cycle holdout tables.");
 const metCols=["Method","Total gross return","Win rate","Avg. trade","Closed-trade drawdown","Trades","Exposure","Invalid"];
 const metRows=list=>[...list].sort((a,b)=>(b.totalReturn??-Infinity)-(a.totalReturn??-Infinity)).map(m=>[reconciliationNames[m.method],pct(m.totalReturn),pct(m.winRate),pct(m.averageReturn),pct(m.maxDrawdown),m.trades??"—",pct(m.exposure),m.invalid??"—"]);
 tableTools(section.head,table(section.p,metCols,metRows(model.holdout),(i,j)=>j===1));
 const full=add(section.p,"details","lc-reconcile-details");add(full,"summary","","Full-history fitted comparison (in-sample)");table(full,metCols,metRows(model.historical));
 add(section.p,"p","lc-caption",r.warning+" Conflict and neutral are flat for overlap; composite is long on rising curve segments and short on falling segments. All future dates are conditional research windows, not orders.");
}

function render(){charts=[];projectionCharts=[];const sum=$("summary");sum.replaceChildren();const csv=report.source==="csv";
 const fields=[["Symbol",report.symbol],["Execution timing",report.executionTiming||"Prior eligible close"],["Probability window",report.maxHolding?("1–"+report.maxHolding+" sessions"):"Full cycle"],["Top windows",String(report.topCount??2)],["Zodiac resolution",String(report.results.find(r=>r.mode==="zodiac")?.step||"—")+"°"],["Actual price history",csv?fmt(report.start)+" → "+fmt(report.end):report.start+" → "+report.end],[csv?"Completed bars":"Daily closes / missing",csv?String(report.priceCount):report.priceCount+" / "+report.missingSessions],["Source",report.provider],["Display time zone",displayZone()],["Moon now",report.position.glyph+" "+report.position.degree.toFixed(1)+"° "+report.position.sign],["Phase now",report.position.phaseAngle.toFixed(1)+"°"]];
 if(csv)fields.push(["Bar interval",report.interval==="daily"?"Daily":report.interval+" min"],["Source time zone",report.sourceZone],["Session",report.session==="nyse"?"NYSE regular":"Observed bars"],[report.session==="nyse"?"Missing expected bars":"Observed time gaps",report.session==="nyse"?String(report.missingSessions):String(report.gapCount)],["Future bars excluded",String(report.futureExcluded)]);
 for(const [label,value] of fields){const item=add(sum,"div","summary-item");add(item,"small","",label);add(item,"strong","",value);}add(sum,"p","lc-report-note",report.warning);
 report.results.forEach(renderCycle);renderOverview();renderCombinedViews();renderReconciliation();choose(selected);$("report").hidden=false;}
function choose(mode){selected=mode;for(const m of reportModes){$(m+"-report").hidden=m!==mode;$(m+"-tab").setAttribute("aria-pressed",String(m===mode));}for(const c of $("method-overview").querySelectorAll("[data-method]"))c.setAttribute("aria-pressed",String(c.getAttribute("data-method")===mode));}
function redraw(){charts.forEach(({c,opts,small})=>draw(c,opts,small));projectionCharts.forEach(({c,p})=>drawProjection(c,p));reconciliationCharts.forEach(({c,r,m,t,focus})=>drawReconciliation(c,r,m,t,focus));}
function exportCSV(){
 const unit=holding(),z=displayZone(),rows=[["Symbol",report.symbol],["Provider",report.provider],["Price history",report.source==="csv"?fmt(report.start):report.start,report.source==="csv"?fmt(report.end):report.end],["Display time zone",z],["Warning",report.warning]];
 if(report.source==="csv")rows.push(["Source time zone",report.sourceZone],["Session",report.session],["Bar interval",report.interval]);
 for(const r of report.results){
  rows.push([],["Cycle",r.mode],["Average path angle","Mean cumulative return (%)","Samples","Normalized cycle (0–100)"],...normalizePath(r.path).map(p=>[p.angle,p.averageReturn,p.samples,p.normalized]),[],["Segment entry","Segment exit","Mean return (%)","Win rate (%)","Trades","Average "+unit],...r.intervals.map(i=>[i.angle,i.exit,i.averageReturn,i.winRate,i.samples,i.averageHolding]),[],["Setup","Entry","Exit","Span","Mean return (%)","Win rate (%)","Trades","Average "+unit]);
  keys.forEach((k,j)=>{const w=r.efficiency[k];if(w)rows.push([titles[j],w.entry,w.exit,w.span,w.averageReturn,w.winRate,w.samples,w.averageHolding]);});
  rows.push([],["Distinct windows","Rank","Selection","Entry","Exit","Win rate","Avg return","Avg sessions","Max sessions","Return/session","Avg win","Avg loss","Positive years","Years","Trades","Holdout win","Holdout return","Holdout trades"]);
  for(const [key,list] of Object.entries(r.opportunities||{}))list.forEach((w,i)=>{rows.push([key,i+1,w.selection,w.entry,w.exit,w.winRate,w.averageReturn,w.averageSessions,w.maxSessions,w.returnPerSession,w.averageWin,w.averageLoss,w.positiveYears,w.years,w.samples,w.holdout?.winRate,w.holdout?.averageReturn,w.holdout?.samples]);for(const d of w.upcoming||[])rows.push([key+" #"+(i+1),"Upcoming",fmt(d.entryUTC),closeLabel(d.entryCloseUTC),fmt(d.exitUTC),closeLabel(d.exitCloseUTC)]);});
  rows.push([],["Setup","Entry crossing ("+z+")","Entry close ("+z+")","Exit crossing ("+z+")","Exit close ("+z+")","Entry crossing UTC","Entry close UTC","Exit crossing UTC","Exit close UTC"]);keys.forEach((k,j)=>r.efficiency[k]?.upcoming?.forEach(p=>rows.push([titles[j],fmt(p.entryUTC),closeLabel(p.entryCloseUTC),fmt(p.exitUTC),closeLabel(p.exitCloseUTC),p.entryUTC,p.entryCloseUTC,p.exitUTC,p.exitCloseUTC])));
 }
 if(report.reconciliation){const r=report.reconciliation;rows.push([],["Lunar Cycle Reconciliation"],["Holdout starts",r.holdoutStart],["Methodology",r.warning]);for(const [criterion,m] of Object.entries(r.byCriterion)){rows.push([],["Selection",criterion],["Period","Method","Gross return (%)","Win rate (%)","Average trade (%)","Closed-trade max drawdown (%)","Trades","Exposure (%)","Invalid"]);for(const [period,list] of [["Holdout",m.holdout],["Full history fitted",m.historical]])for(const a of list)rows.push([period,reconciliationNames[a.method],a.totalReturn,a.winRate,a.averageReturn,a.maxDrawdown,a.trades,a.exposure,a.invalid]);rows.push(["Shared or composite","Direction","Entry crossing (UTC)","Entry close (UTC)","Exit crossing (UTC)","Exit close (UTC)","Status"]);for(const [name,list] of [["Overlap",m.upcoming],["Composite",m.compositeWindows]])for(const w of list)rows.push([name,w.direction,w.entryUTC,w.entryCloseUTC,w.exitUTC,w.exitCloseUTC,w.status]);}}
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
$("cancel-analysis").onclick=()=>analysisController?.abort();
$("settings").addEventListener("submit",async e=>{
 e.preventDefault();if(analysisController)return;const b=$("run"),controller=new AbortController();analysisController=controller;b.disabled=true;
 $("analysis-progress").hidden=false;$("progress-meter").value=0;const start=Date.now();let stage="Starting analysis",percent=0;
 const update=()=>{$("progress-label").textContent=stage+" · "+percent+"% · "+Math.floor((Date.now()-start)/1000)+"s";};
 update();const timer=setInterval(update,1000);notice("Calculating true lunar phase and zodiac…");
 try{const data=Object.fromEntries(new FormData(e.currentTarget));if(data.maxHolding==="custom")data.maxHolding=$("holding-days").value;if(data.source==="csv"){if(!csvText)throw Error("Select and finish loading a CSV first.");data.csv=csvText;if(data.interval==="custom")data.interval=$("minutes").value;}
 const result=await request({...data,stream:true},controller.signal,m=>{stage=m.stage;percent=m.percent;$("progress-meter").value=percent;update();});report=result;render();$("progress-meter").value=100;notice(report.symbol+" report complete. "+report.priceCount+" completed "+(report.source==="csv"?"bars":"daily closes")+"; "+report.results.map(r=>r.completeCycles+" "+r.mode+" cycles").join(" · ")+".");
 }catch(e){notice(controller.signal.aborted?"Analysis cancelled. Previous report retained.":e.message,!controller.signal.aborted);}finally{clearInterval(timer);analysisController=null;b.disabled=false;$("analysis-progress").hidden=true;}
});
$("phase-tab").onclick=()=>choose("phase");$("zodiac-tab").onclick=()=>choose("zodiac");$("composite-tab").onclick=()=>choose("composite");$("overlap-tab").onclick=()=>choose("overlap");$("current").onchange=()=>{if(report)render();};$("subchart-now").onchange=()=>{try{localStorage.setItem("wolftrader-lunar-subchart-now",String($("subchart-now").checked));}catch{}if(report)render();};
try{$("subchart-now").checked=localStorage.getItem("wolftrader-lunar-subchart-now")!=="false";}catch{}$("csv").onclick=exportCSV;$("print").onclick=()=>window.print();
try{document.body.classList.toggle("light",localStorage.getItem("wolftrader-lunar-cycle-theme")==="light");}catch{}
function themeLabel(){$("theme").textContent=document.body.classList.contains("light")?"Dark mode":"Light mode";}themeLabel();$("theme").onclick=()=>{document.body.classList.toggle("light");try{localStorage.setItem("wolftrader-lunar-cycle-theme",document.body.classList.contains("light")?"light":"dark");}catch{}themeLabel();redraw();};
window.addEventListener("beforeprint",()=>{printing=true;redraw();});window.addEventListener("afterprint",()=>{printing=false;redraw();});

