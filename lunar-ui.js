"use strict";
const $=id=>document.getElementById(id), E="America/New_York", navy="#10202e", ink="#193247", teal="#087e95", gold="#eabc67", muted="#50657a";
let data=null,pages=[],current=0,sequence=0,logo=$("brand");
const fmtMonth=d=>new Date(d+"T12:00:00Z").toLocaleString("en-US",{month:"long",year:"numeric",timeZone:"UTC"});
const shortDate=d=>new Date(d+"T12:00:00Z").toLocaleString("en-US",{weekday:"short",month:"short",day:"2-digit",timeZone:"UTC"});
const deg=x=>Number(x).toFixed(2)+"°";
const monthStart=d=>d.slice(0,7)+"-01";
const canvasBlob=(c,type="image/png",quality)=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("Could not export image.")),type,quality));
function status(s){$("status").textContent=s;}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function newCanvas(portrait){const c=document.createElement("canvas");const w=portrait?850:1100,h=portrait?1100:850;c.width=w*2;c.height=h*2;c.className=portrait?"portrait":"";const ctx=c.getContext("2d");ctx.scale(2,2);ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);return {c,ctx,w,h,portrait};}
function rect(ctx,x,y,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}
function line(ctx,x,y,X,Y,color="#dce4eb",width=1){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();}
function text(ctx,s,x,y,size=13,color=ink,weight=400,max=Infinity,align="left",family="Arial, sans-serif"){
 s=String(s);ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline="top";ctx.font=weight+" "+size+"px "+family;
 if(ctx.measureText(s).width>max){size=Math.max(8,size*max/ctx.measureText(s).width);ctx.font=weight+" "+size+"px "+family;}
 if(max===Infinity)ctx.fillText(s,x,y);else ctx.fillText(s,x,y,max);ctx.textAlign="left";
}
function glyph(ctx,g,x,y,size,color=ink){text(ctx,g+"\uFE0E",x,y,size,color,500,Infinity,"left","DejaVu Sans, Segoe UI Symbol, Noto Sans Symbols 2, sans-serif");}
function phaseIcon(ctx,i,x,y,r,color=ink){
 ctx.save();ctx.beginPath();ctx.arc(x+r,y+r,r,0,Math.PI*2);ctx.fillStyle=i===0?color:"#fff";ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=1.4;ctx.stroke();
 if(i===1||i===3){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arc(x+r,y+r,r,i===1?Math.PI/2:-Math.PI/2,i===1?3*Math.PI/2:Math.PI/2);ctx.closePath();ctx.fillStyle=color;ctx.fill();}
 ctx.restore();
}
function header(p,title,subtitle){
 const {ctx,w}=p,hh=91;rect(ctx,0,0,w,hh,navy);rect(ctx,0,hh-2,w,2,gold);
 text(ctx,"WOLF TRADER FUTURES",30,12,15,gold,700);
 text(ctx,title,30,32,p.portrait?28:32,"#fff",700,w-130);
 text(ctx,subtitle,30,69,12,"#c2cfdd",400,w-130);
 if(logo.complete&&logo.naturalWidth){let f=Math.min(73/logo.naturalWidth,73/logo.naturalHeight),ww=logo.naturalWidth*f,hh2=logo.naturalHeight*f;ctx.drawImage(logo,w-30-ww,(hh-hh2)/2,ww,hh2);}
}
function footer(p,note){text(p.ctx,"WolfTraderFutures.com  |  Lunar Calendar V1.0.0",30,p.h-23,11,ink,600);text(p.ctx,note,p.w-30,p.h-23,10,muted,400,p.w-380,"right");}
function zoneLabel(days){const z=[...new Set(days.map(d=>d.referenceTime.zone))];return z.join(" / ");}
function calendarPage(month,days,events,style,portrait){
 const p=newCanvas(portrait),{ctx,w,h}=p;const label=fmtMonth(month);header(p,label+" | Lunar Calendar","Tropical zodiac • "+zoneLabel(days)+" • Noon positions • → enters sign at stated time");
 const m=30,top=128,bottom=h-40,cw=(w-m*2)/7,first=new Date(month+"T00:00:00Z").getUTCDay(),n=days.length,weeks=Math.ceil((first+n)/7),ch=(bottom-top)/weeks;
 ["SUN","MON","TUE","WED","THU","FRI","SAT"].forEach((d,i)=>text(ctx,d,m+i*cw+8,106,13,muted,700));
 for(let k=0;k<weeks*7;k++){
  const x=m+k%7*cw,y=top+Math.floor(k/7)*ch,day=days[k-first];
  rect(ctx,x,y,cw,ch,day?"#ffffff":"#f1f4f6");ctx.strokeStyle="#d9e2e9";ctx.lineWidth=.8;ctx.strokeRect(x,y,cw,ch);
  if(!day)continue;
  const ev=events.filter(e=>e.date===day.date),ing=ev.find(e=>e.type==="Ingress"),sign=ing||day;
  const date=Number(day.date.slice(-2)),pad=6,limit=cw-pad*2,bodySize=portrait?10:11.5;
  text(ctx,date,x+pad,y+6,15,ink,700,25);
  let gsize=style==="A"?16:style==="B"?24:30,gcol=style==="A"?ink:teal;
  if(portrait||style!=="A"){
   if(ing)text(ctx,"→",x+28,y+7,15,ink,700);
   glyph(ctx,sign.glyph,x+(ing?45:29),y+3,gsize,gcol);
   text(ctx,sign.sign,x+pad,y+Math.max(25,gsize+5),portrait?12:13,ink,700,limit);
  }else{
   let sx=x+28;if(ing){text(ctx,"→",sx,y+8,13,ink,700);sx+=17;}
   glyph(ctx,sign.glyph,sx,y+5,gsize,gcol);sx+=20;text(ctx,sign.sign,sx,y+8,12,ink,700,x+cw-5-sx);
  }
  let yy=y+(portrait||style!=="A"?Math.max(25,gsize+5)+15:26);
  // Fit even days with ingress, phase and eclipse; never repeat the daily sign as a second header.
  const detail=ev.filter(e=>e.type!=="Ingress");
  const rows=(ing?1:0)+1+detail.length*3;
  const available=y+ch-4-yy,step=Math.min(15,available/rows),size=Math.max(8,Math.min(bodySize,step-1));
  if(ing){text(ctx,ing.time,x+pad,yy,size,ink,400,limit);yy+=step;}
  text(ctx,"Noon: "+deg(day.degree)+" "+day.sign,x+pad,yy,size,ink,400,limit);yy+=step;
  for(const item of detail){
   if(item.type==="Phase"){phaseIcon(ctx,item.phaseIndex,x+pad,yy+1,Math.min(5,size/2),ink);text(ctx,item.name,x+pad+13,yy,size,ink,700,limit-13);}
   else{text(ctx,item.name,x+pad,yy,size,"#9b5b18",700,limit);}
   yy+=step;
   text(ctx,(item.type==="Eclipse"?item.subtype+" · ":"")+deg(item.degree)+" "+item.sign,x+pad,yy,size,ink,400,limit);yy+=step;
   text(ctx,(item.type==="Eclipse"?"Max ":"")+item.time,x+pad,yy,size,ink,400,limit);yy+=step;
  }
 }
 footer(p,"Phase degrees at event time • Eclipse times = global maximum");return p.c;
}
function eventPage(month,days,events){
 const p=newCanvas(true),{ctx,w,h}=p;
 header(p,fmtMonth(month)+" | Lunar Events","Chronological ingress, phase and eclipse report • "+zoneLabel(days));
 const cols=[30,145,290,503,620],labels=["DATE","TIME","EVENT","TYPE","MOON POSITION"];
 labels.forEach((v,i)=>text(ctx,v,cols[i]+5,112,12,muted,700));
 const top=135,row=Math.min(42,(h-220)/Math.max(1,events.length));
 events.forEach((e,i)=>{const y=top+i*row;rect(ctx,30,y,w-60,row-2,i%2===0?"#eef3f6":"#fff");let size=Math.min(14,row*.42),Y=y+(row-size)/2-1;
  text(ctx,shortDate(e.date),cols[0]+5,Y,size,ink,400,108);text(ctx,e.time+" "+e.zone,cols[1]+5,Y,size,ink,400,139);
  if(e.type==="Phase")phaseIcon(ctx,e.phaseIndex,cols[2]+5,Y,Math.min(8,size*.55));else glyph(ctx,e.glyph,cols[2]+5,Y-2,20,teal);
  text(ctx,e.name,cols[2]+28,Y,size,ink,700,180);
  text(ctx,e.type==="Eclipse"?e.subtype+" · Max":e.type+" · "+e.angle+"°",cols[3]+5,Y,size,e.type==="Ingress"?teal:ink,500,110);
  text(ctx,deg(e.degree)+" "+e.sign,cols[4]+5,Y,size,ink,400,190);
 });
 const end=top+events.length*row+14;const count=t=>events.filter(e=>e.type===t).length;
 text(ctx,count("Ingress")+" zodiac ingresses  •  "+count("Phase")+" major phases  •  "+count("Eclipse")+" eclipses",30,end,15,ink,700,w-60);
 text(ctx,"Phase degrees are Moon–Sun longitude boundaries (0°, 90°, 180°, 270°); position is zodiac degree.",30,end+25,11,muted,400,w-60);
 text(ctx,"Eclipse times are global maximum; not a local visibility forecast.",30,end+42,11,muted,400,w-60);
 footer(p,"Astronomical estimates • "+data.zone);return p.c;
}
function buildPages(){
 if(!data)return;const months=[...new Set(data.days.map(d=>monthStart(d.date)))],view=$("view").value,portrait=$("orientation").value==="portrait",style=$("style").value;
 $("style").disabled=$("orientation").disabled=view==="events";
 pages=months.map(month=>{const days=data.days.filter(d=>monthStart(d.date)===month),events=data.events.filter(e=>monthStart(e.date)===month);
 return {month,canvas:view==="events"?eventPage(month,days,events):calendarPage(month,days,events,style,portrait)};});
 current=Math.min(current,pages.length-1);$("page").replaceChildren(...pages.map((p,i)=>new Option(fmtMonth(p.month),i)));show();
}
function show(){const p=pages[current];if(!p)return;$("preview").replaceChildren(p.canvas);$("page").value=current;$("previous").disabled=current===0;$("next").disabled=current===pages.length-1;status(fmtMonth(p.month)+" · Page "+(current+1)+" of "+pages.length);}
function metrics(){const count=t=>data.events.filter(e=>e.type===t).length;$("summary").replaceChildren(...[["Calendar days",data.days.length],["Zodiac ingresses",count("Ingress")],["Major lunar phases",count("Phase")],["Solar / lunar eclipses",count("Eclipse")]].map(([k,v])=>{const div=document.createElement("div");div.className="metric";div.textContent=k;const b=document.createElement("strong");b.textContent=v;div.append(b);return div;}));}
function dates(){const [y,m]=$("month").value.split("-").map(Number),n=Number($("range").value),end=new Date(Date.UTC(y,m-1+n,0)).toISOString().slice(0,10);return {start:$("month").value+"-01",end};}
async function generate(event){
 event?.preventDefault();let token=++sequence;status("Calculating lunar positions and events…");try{
 const {start,end}=dates(),q=new URLSearchParams({start,end,zone:$("zone").value});const res=await fetch("/api/lunar?"+q);if(!res.ok){let message="Calendar request failed.";try{message=(await res.json()).error||message;}catch{}throw Error(message);}
 const result=await res.json();if(token!==sequence)return;await logo.decode().catch(()=>{});if(token!==sequence)return;
 data=result;current=0;metrics();buildPages();
 }catch(e){if(token===sequence)status(e.message);}
}
function fname(ext,pageOnly=false){const report=$("view").value==="events"?"Lunar_Events":"Lunar_Calendar_"+$("style").value+"_"+$("orientation").value;return "WolfTrader_"+report+"_"+(pageOnly?pages[current].month.slice(0,7):data.start+"_"+data.end)+"."+ext;}
function csv(rows,keys){return "\uFEFF"+[keys.join(","),...rows.map(r=>keys.map(k=>'"'+String(r[k]??"").replaceAll('"','""')+'"').join(","))].join("\r\n");}
function exportCSV(type){
 if(!data)return;const rows=type==="days"?data.days.map(d=>({...d,localTime:d.referenceTime.time,zone:d.referenceTime.zone})):data.events;
 const keys=type==="days"?["date","utc","localTime","zone","sign","glyph","degree","longitude","sunLongitude","phaseAngle"]:["date","time","zone","utc","type","name","subtype","angle","sign","glyph","degree","longitude","phaseAngle","maximum"];
 download(new Blob([csv(rows,keys)],{type:"text/csv;charset=utf-8"}),"WolfTrader_Lunar_"+type+"_"+data.start+"_"+data.end+".csv");
}
// Self-contained PDF with full-page high-resolution JPEGs; no remote scripts or dependencies.
async function makePDF(canvases){
 const encoder=new TextEncoder(),parts=[],offsets=[0];let len=0;
 const write=v=>{const b=typeof v==="string"?encoder.encode(v):v;parts.push(b);len+=b.length;};
 const obj=(id,body)=>{offsets[id]=len;write(id+" 0 obj\n");write(body);write("\nendobj\n");};
 write("%PDF-1.4\n%WolfTrader\n");
 obj(1,"<< /Type /Catalog /Pages 2 0 R >>");obj(2,"<< /Type /Pages /Count "+canvases.length+" /Kids ["+canvases.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
 for(let i=0;i<canvases.length;i++){
  const c=canvases[i],id=3+i*3,W=c.width>c.height?792:612,H=c.width>c.height?612:792,img=new Uint8Array(await (await canvasBlob(c,"image/jpeg",.95)).arrayBuffer()),stream="q\n"+W+" 0 0 "+H+" 0 0 cm\n/Im0 Do\nQ\n";
  obj(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+W+" "+H+"] /Resources << /XObject << /Im0 "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");
  offsets[id+1]=len;write((id+1)+" 0 obj\n<< /Type /XObject /Subtype /Image /Width "+c.width+" /Height "+c.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+img.length+" >>\nstream\n");write(img);write("\nendstream\nendobj\n");
  obj(id+2,"<< /Length "+encoder.encode(stream).length+" >>\nstream\n"+stream+"endstream");
 }
 const start=len;write("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");for(let i=1;i<offsets.length;i++)write(String(offsets[i]).padStart(10,"0")+" 00000 n \n");write("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n");return new Blob(parts,{type:"application/pdf"});
}
$("controls").addEventListener("submit",generate);for(const id of ["view","style","orientation"])$(id).addEventListener("change",buildPages);
$("page").addEventListener("change",()=>{current=Number($("page").value);show();});$("previous").onclick=()=>{if(current>0){current--;show();}};$("next").onclick=()=>{if(current+1<pages.length){current++;show();}};
$("pdf").onclick=async()=>{if(!pages.length)return;const cs=pages.map(p=>p.canvas),name=fname("pdf");try{$("pdf").disabled=true;status("Creating PDF…");download(await makePDF(cs),name);status("PDF ready.");}catch(e){status(e.message);}finally{$("pdf").disabled=false;}};
$("png").onclick=async()=>{if(pages.length)try{download(await canvasBlob(pages[current].canvas),fname("png",true));}catch(e){status(e.message);}};
$("copy").onclick=async()=>{if(!pages.length)return;try{await navigator.clipboard.write([new ClipboardItem({"image/png":canvasBlob(pages[current].canvas)})]);status("Image copied.");}catch{status("Clipboard unavailable. Use Download PNG instead.");}};
$("daily").onclick=()=>exportCSV("days");$("events").onclick=()=>exportCSV("events");
$("print").onclick=()=>{if(!pages.length)return;const style=document.createElement("style");style.textContent="@page {size: letter "+(pages[0].canvas.width>pages[0].canvas.height?"landscape":"portrait")+"; margin:0}";document.head.append(style);$("preview").replaceChildren(...pages.map(p=>p.canvas));try{window.print();}finally{style.remove();show();}};
$("theme").onclick=()=>{let light=document.body.classList.toggle("light");$("theme").textContent=light?"Dark mode":"Light mode";};
const nowParts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:E,year:"numeric",month:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));$("month").value=nowParts.year+"-"+nowParts.month;generate();
