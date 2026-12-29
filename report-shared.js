function normalizedSymbol(value){const v=String(value||'').trim().toUpperCase();if(!/^[A-Z0-9.$/^:_+=@\-]{1,24}$/.test(v))throw Error('Enter a valid symbol (e.g. SPY).');return v;}
function normalizedReportSymbol(value){const v=String(value||'').trim().replace(/\s+/g,' ').toUpperCase();if(!/^[A-Z0-9@.$/^:_+=#&() -]{1,64}$/.test(v)||!/[A-Z0-9]/.test(v))throw Error('Enter a report symbol or description (up to 64 characters, spaces allowed; e.g. US Dollar Index).');return v;}
function csvFilenameSymbol(name){
 let base=String(name||'').replace(/\.[^.]+$/,'').replace(/\s*\(\d+\)$/,'').trim();
 const match=base.match(/^([@^/]?[A-Z0-9][A-Z0-9.+=#:@/^_-]{0,23}?)(?:[ _-]+(?:daily|histor(?:y|ical)|ohlc|prices|data|1d|\d+\s*(?:days?|weeks?|months?|minutes?|mins?|hours?|hrs?)|\d{4}(?:[-_]\d{2}){0,2})(?:[ _-].*)?)?$/i);
 if(!match)return null;
 const candidate=match[1];
 if(/^(?:export|data|history|historical|prices|price|report|download|daily|ohlc|chart|sample|test|quotes|file|stock|stocks|market|sheet)(?:[-_.]?[0-9]+)?$/i.test(candidate)||!/^[A-Z0-9@^/.$_+=#:-]+$/.test(candidate)||!/[A-Z]/.test(candidate))return null;
 return normalizedReportSymbol(candidate);
}
function csvReportSymbol(rows,filename,ask=(message,value)=>window.prompt(message,value)){
 const suggested=rows.csvSymbol||csvFilenameSymbol(filename)||'IMPORTED_CSV';
 let value=suggested,message='Report symbol or description for '+filename+' (spaces allowed; leave blank to use '+suggested+'):';
 for(;;){
  const entered=ask(message,value);
  if(entered===null)return null;
  try{return normalizedReportSymbol(entered.trim()||suggested);}
  catch(e){message=e.message+' Try again, or leave blank to use '+suggested+'.';value=entered;}
 }
}
function csvFields(line,delimiter){let out=[],v='',quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){v+='"';i++;}else quoted=!quoted;}else if(ch===delimiter&&!quoted){out.push(v.trim());v='';}else v+=ch;}out.push(v.trim());return out;}
function csvHeader(v){return v.replace(/[\uFEFF"'<>\[\](){}]/g,'').trim().toLowerCase().replace(/\s+/g,'');}
function csvDate(v){v=String(v||'').trim();let m=v.match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})$/)||null;if(m)return m[1]+'-'+m[2]+'-'+m[3];m=v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);if(m){let y=Number(m[3]);if(y<100)y+=y>=70?1900:2000;return y+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0');}return v;}
function parseCSV(text){const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(l=>l.trim());const head=lines.shift()||'';let delimiter,di,ci,si,oi;for(const sep of [',','\t',';']){const h=csvFields(head,sep).map(csvHeader);di=h.findIndex(x=>['date','datetime','timestamp','time','day'].includes(x));ci=h.indexOf('close');oi=h.indexOf('open');si=h.findIndex(x=>['symbol','ticker','instrument','contract','underlying'].includes(x));if(di>=0&&ci>=0){delimiter=sep;break;}}if(!delimiter)throw Error('CSV requires Date and Close columns.');const symbols=new Set();const rows=lines.map(l=>{let a=csvFields(l,delimiter);if(si>=0&&a[si]&&a[di]&&a[ci]!==''&&Number.isFinite(Number(a[ci])))symbols.add(normalizedReportSymbol(a[si]));return {time:csvDate(a[di]),close:a[ci],open:oi>=0?a[oi]:undefined}});if(symbols.size>1)throw Error('CSV contains multiple symbols. Import one symbol per report.');rows.csvSymbol=[...symbols][0]||null;return rows;}
function openResearchReport(autoPrint){
 if(!$('report').children.length){alert('Load a symbol or import a CSV first.');return;}
 const w=window.open('','_blank');if(!w){alert('Allow pop-ups to open the report preview.');return;}
 const doc=w.document;doc.title=reportFilename();
 const css=`@page{size:letter portrait;margin:15mm 12mm 16mm;@bottom-right{content:'Page ' counter(page) ' of ' counter(pages);font:9pt Arial;color:#526174}@bottom-left{content:'WOLF TRADER FUTURES | RESEARCH';font:8pt Arial;color:#526174}}*{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#172638;background:#e9edf2;margin:0}main{max-width:816px;margin:20px auto;background:white;padding:36px}header{display:flex;align-items:center;gap:20px;border-bottom:3px solid #233b56;padding-bottom:12px}header img{width:85px;height:85px;object-fit:contain;background:#111d2e;border-radius:5px}h1{font-size:24px;margin:5px 0}h2{font-size:15px;color:#233b56;margin:12px 0 8px}p{line-height:1.5}.meta{color:#526174;font-size:11px}.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:15px 0}.metric{border:1px solid #ccd5df;padding:8px}.metric b{display:block;font-size:16px;margin-top:5px}.panel{margin:12px 0;overflow:visible}table{width:100%;border-collapse:collapse;font-size:9px;table-layout:auto}th,td{padding:5px 3px;text-align:right;border-bottom:1px solid #dce3eb;white-space:nowrap}th:first-child,td:first-child{text-align:left}th{background:#e8eef5;color:#233b56}thead{display:table-header-group}tr{break-inside:avoid}.current{background:#fff4d5}.pos{color:#126849}.neg{color:#a32b32}svg{width:100%!important;min-width:0!important;height:auto;display:block}small{color:#526174}.chart{break-inside:avoid;page-break-inside:avoid}h2{break-after:avoid;page-break-after:avoid}thead{break-after:avoid}.toolbar{position:sticky;top:0;background:#233b56;padding:12px;text-align:center}button{padding:9px 18px;cursor:pointer} .seasonal-pick{margin:6px 0;line-height:1.4}.seasonal-ranking td:last-child,.seasonal-ranking th:last-child{text-align:left;white-space:normal}.seasonal-ranking td:first-child{white-space:normal}.methodology p{margin:6px 0;line-height:1.4} @media print{body{background:white}main{margin:0;padding:0;max-width:none}.toolbar{display:none}header{padding-bottom:8px;gap:14px}header img{width:70px;height:70px}h1{font-size:22px;margin:3px 0}h2{font-size:14px;margin:6px 0 4px}p{margin:5px 0;line-height:1.35}.cards{margin:8px 0;gap:5px}.metric{padding:6px}.metric b{margin-top:3px}.panel{margin:8px 0}.chart{break-inside:avoid;page-break-inside:avoid}.chart img{display:block;max-width:100%;height:auto}.chart svg{display:block}th,td{padding:4px 3px}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
 doc.head.appendChild(Object.assign(doc.createElement('style'),{textContent:css}));
 const toolbar=doc.createElement('div');toolbar.className='toolbar';const btn=doc.createElement('button');btn.textContent='Print / Save as PDF';btn.onclick=()=>w.print();toolbar.append(btn);doc.body.append(toolbar);
 const main=doc.createElement('main'),head=doc.createElement('header'),logo=doc.importNode(document.querySelector('header img'),true);logo.removeAttribute('style');head.append(logo);const title=doc.createElement('div');title.innerHTML='<small>WOLF TRADER FUTURES · RESEARCH</small><h1>Historical Statistics &amp; Seasonality</h1>';head.append(title);main.append(head);
 const meta=doc.createElement('p');meta.className='meta';meta.textContent=reportIdentity.source+' | Report generated '+new Date().toLocaleDateString('en-US');main.append(meta);
 const copy=doc.importNode($('report'),true);copy.querySelectorAll('.chart-actions').forEach(n=>n.remove());for(const section of copy.querySelectorAll('section')){if(section.querySelector('svg,canvas'))section.classList.add('chart');}const duplicateHeading=copy.querySelector(':scope > h1');if(duplicateHeading)duplicateHeading.remove();
 for(const [i,cv] of [...copy.querySelectorAll('canvas')].entries()){const original=$('report').querySelectorAll('canvas')[i];const im=doc.createElement('img');im.src=original.toDataURL();im.style.width='100%';cv.replaceWith(im);} title.querySelector('h1').textContent=reportIdentity.symbol+' · '+reportIdentity.period;main.append(copy);const note=doc.createElement('p');note.className='meta';note.textContent='Historical tendencies are descriptive, not forecasts. Price returns may exclude dividends and corporate-action adjustments.';main.append(note);doc.body.append(main);if(autoPrint){Promise.all([...doc.images].map(i=>i.decode().catch(()=>{}))).then(()=>w.print());}
}

async function chartImage(panel,chart){
 const title=panel.querySelector('h2').textContent, symbol=reportIdentity?.symbol||'';
 let img=chart, url=null, ratio=chart.width/chart.height;
 if(chart.tagName.toLowerCase()==='svg'){
 const clone=chart.cloneNode(true);const vb=chart.viewBox.baseVal;ratio=vb.width/vb.height;clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width',vb.width);clone.setAttribute('height',vb.height);clone.setAttribute('color','#172638');clone.removeAttribute('style');
 url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}));img=new Image();img.src=url;try{await img.decode()}finally{URL.revokeObjectURL(url)}
 }
 const c=document.createElement('canvas');c.width=2000;c.height=Math.ceil(190+1880/ratio+90+(panel.querySelector('.expectancy-note')?45:0));const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.fillStyle='#172638';g.fillRect(0,0,c.width,180);const logo=document.querySelector('header img');if(logo.complete&&logo.naturalWidth)g.drawImage(logo,30,20,140,140);g.fillStyle='white';g.font='bold 42px Arial';g.fillText((title.startsWith(symbol+' —')?title:symbol+' | '+(monthlyExport?months[monthlyExport.m]+' | ':'')+title),200,78,1750);g.font='26px Arial';g.fillText('WolfTrader Futures • Historical Research',200,125);g.drawImage(img,60,190,1880,1880/ratio);g.fillStyle='#526174';g.font='22px Arial';if(panel.querySelector('.expectancy-note'))g.fillText(panel.querySelector('.expectancy-note').textContent,60,c.height-83,1880);g.fillText(reportIdentity?.coverage||$('status').textContent,60,c.height-45,1880);return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG creation failed')),'image/png'));
}
function addChartActions(){for(const panel of $('report').querySelectorAll('.panel')){const chart=panel.querySelector('svg,canvas');if(!chart||panel.querySelector('.chart-actions'))continue;const box=document.createElement('div');box.className='chart-actions';box.style.cssText='display:flex;gap:8px;margin-top:10px';for(const copy of [true,false]){const b=document.createElement('button');b.textContent=copy?'Copy Chart':'Download PNG';b.onclick=async()=>{try{if(copy){if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('Clipboard unavailable. Use Download PNG instead.');await navigator.clipboard.write([new ClipboardItem({'image/png':chartImage(panel,chart)})]);b.textContent='Copied';setTimeout(()=>b.textContent='Copy Chart',1500)}else{const blob=await chartImage(panel,chart),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=(panel.querySelector('h2').textContent).replace(/[^a-z0-9]+/gi,'-')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}}catch(e){alert(e.message+' You can use Download PNG and insert it into Google Docs.')}};box.append(b)}panel.append(box)}}


function addTableActions(){for(const panel of $('report').querySelectorAll('.panel')){const t=panel.querySelector('table');if(!t||panel.querySelector('.table-copy'))continue;const b=document.createElement('button');b.className='table-copy chart-actions';b.textContent='Copy Table';b.onclick=async()=>{try{const heading=panel.querySelector('h2').textContent, context=reportIdentity?.coverage||$('status').textContent;const plain=heading+'\n'+context+'\n'+[...t.rows].map(r=>[...r.cells].map(c=>c.innerText).join('\t')).join('\n');if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([(()=>{const d=document.createElement('div'),h=document.createElement('h3'),p=document.createElement('p');h.textContent=heading;p.textContent=context;d.append(h,p,t.cloneNode(true));return d.outerHTML})()],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]);}else await navigator.clipboard.writeText(plain);b.textContent='Copied';setTimeout(()=>b.textContent='Copy Table',1500)}catch(e){alert('Clipboard unavailable: '+e.message)}};panel.append(b)}}


function wrapGraphicText(ctx,value,maxWidth){
 const lines=[];let line='';
 for(const word of String(value??'').trim().split(/\s+/).filter(Boolean)){
  if(ctx.measureText(line?line+' '+word:word).width<=maxWidth){line=line?line+' '+word:word;continue;}
  if(line){lines.push(line);line='';}
  if(ctx.measureText(word).width<=maxWidth){line=word;continue;}
  for(const ch of Array.from(word)){if(line&&ctx.measureText(line+ch).width>maxWidth){lines.push(line);line='';}line+=ch;}
 }
 if(line)lines.push(line);
 return lines.length?lines:[''];
}
function panelGraphic(panel){
 const title=panel.querySelector('h2')?.textContent||'WolfTrader Research',table=panel.querySelector('table'),method=panel.classList.contains('methodology');
 const W=2000,pad=54,bodyW=W-2*pad,canvas=document.createElement('canvas');canvas.width=W;
 let g=canvas.getContext('2d');if(!g)throw Error('Graphics unavailable');
 const commands=[];
 const rect=(x,y,w,h,color)=>commands.push(c=>{c.fillStyle=color;c.fillRect(x,y,w,h)});
 const txt=(text,x,y,font,color,align='left')=>commands.push(c=>{c.font=font;c.fillStyle=color;c.textAlign=align;c.textBaseline='top';c.fillText(text,x,y)});
 const wrap=(text,width,font)=>{g.font=font;return wrapGraphicText(g,text,width)};
 function paragraph(text,y,font='29px Arial',color='#26384d',lineH=40,gap=14){
  const lines=wrap(text,bodyW,font);lines.forEach((line,i)=>txt(line,pad,y+i*lineH,font,color));return y+lines.length*lineH+gap;
 }
 const titleX=210,titleFont='bold 43px Arial',titleLines=wrap(title,W-titleX-pad,titleFont);
 const headerH=Math.max(180,38+titleLines.length*52+48);
 rect(0,0,W,headerH,'#172638');
 const logo=document.querySelector('header img');
 if(logo?.complete&&logo.naturalWidth){commands.push(c=>{const scale=Math.min(135/logo.naturalWidth,135/logo.naturalHeight);c.drawImage(logo,30+(135-logo.naturalWidth*scale)/2,22+(135-logo.naturalHeight*scale)/2,logo.naturalWidth*scale,logo.naturalHeight*scale)});}
 titleLines.forEach((line,i)=>txt(line,titleX,29+i*52,titleFont,'#fff'));
 txt('WolfTrader Futures · '+(reportIdentity?.type||'Historical Research'),titleX,headerH-45,'27px Arial','#dce6f1');
 let y=headerH+32;
 const coverage=panel.querySelector('.report-context')?.textContent||reportIdentity?.coverage||'';
 if(coverage)y=paragraph(coverage,y,'26px Arial','#526174',34,15);
 for(const p of panel.querySelectorAll(':scope > p')){
  const v=p.textContent.trim();if(!v)continue;
  const bold=p.querySelector('b');
  if(method&&bold&&v.startsWith(bold.textContent)){
   y=paragraph(bold.textContent,y,'bold 32px Arial','#172638',40,5);
   y=paragraph(v.slice(bold.textContent.length).trim(),y,'30px Arial','#26384d',42,21);
  }else{
   const color=p.querySelector('.pos')?'#126849':p.querySelector('.neg')?'#a32b32':'#26384d';
   y=paragraph(v,y,p.classList.contains('rank-method')?'bold 27px Arial':'28px Arial',color,38,12);
  }
 }
 if(table){
  const rows=[...table.rows],cols=Math.max(0,...rows.map(r=>r.cells.length));
  if(cols){
   // Size columns to the observed text, allowing long labels to wrap instead of shrinking type.
   const bodyFont='27px Arial',headFont='bold 26px Arial';
   const weights=Array.from({length:cols},(_,i)=>{
    let max=0;for(const row of rows){const cell=row.cells[i];if(!cell)continue;g.font=cell.tagName==='TH'?headFont:bodyFont;max=Math.max(max,g.measureText(cell.textContent.trim()).width);}
    return Math.max(112,Math.min(i===0||i===cols-1?380:245,max+34));
   });
   const total=weights.reduce((a,b)=>a+b,0),widths=weights.map(w=>bodyW*w/total);
   let idx=0;
   for(const row of rows){
    const isHead=[...row.cells].some(c=>c.tagName==='TH'),font=isHead?headFont:bodyFont;
    const cells=Array.from({length:cols},(_,i)=>{const c=row.cells[i];return {c,lines:wrap(c?.textContent.trim()||'',widths[i]-28,font)}});
    const lineH=34,rowH=Math.max(53,Math.max(...cells.map(c=>c.lines.length))*lineH+20);
    const current=row.classList.contains('current');
    rect(pad,y,bodyW,rowH,isHead?'#dfE8f1':current?'#fff1c7':idx%2?'#f5f8fb':'#fff');
    let x=pad;
    cells.forEach(({c,lines},i)=>{
     const left=i===0||(c&&/[^0-9.,%+−\-\s—]/.test(c.textContent.trim())&&!isHead&&i===cols-1);
     const color=isHead?'#233b56':c?.classList.contains('pos')?'#126849':c?.classList.contains('neg')?'#a32b32':'#172638';
     lines.forEach((line,j)=>txt(line,left?x+14:x+widths[i]-14,y+10+j*lineH,font,color,left?'left':'right'));
     x+=widths[i];
    });
    rect(pad,y+rowH-1,bodyW,1,'#d0dbe5');y+=rowH;idx++;
   }
  }
 }
 y+=24;y=paragraph('Historical tendencies are descriptive, not forecasts.',y,'24px Arial','#526174',32,6);
 canvas.height=Math.ceil(y+24);
 g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,W,canvas.height);for(const draw of commands)draw(g);
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Graphic creation failed; try a smaller report table.')),'image/png'));
}
function addPanelGraphicActions(){
 for(const panel of $('report').querySelectorAll('.panel')){
  if((!panel.querySelector('table')&&!panel.classList.contains('methodology'))||panel.querySelector('.graphic-actions'))continue;
  const actions=document.createElement('span');actions.className='graphic-actions chart-actions';actions.style.cssText='display:inline-flex;gap:8px;margin:10px 0 0 8px;flex-wrap:wrap';
  for(const copy of [true,false]){
   const b=document.createElement('button');b.type='button';const caption=copy?'Copy Graphic':'Download PNG';b.textContent=caption;
   b.onclick=async()=>{
    try{
     if(copy){
      if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('Image clipboard unavailable. Use Download PNG instead.');
      await navigator.clipboard.write([new ClipboardItem({'image/png':panelGraphic(panel)})]);b.textContent='Copied';setTimeout(()=>b.textContent=caption,1500);
     }else{
      const blob=await panelGraphic(panel),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=panel.querySelector('h2').textContent.replace(/[^a-z0-9]+/gi,'-')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
     }
    }catch(e){alert(e.message+(copy?' You can download the graphic as a PNG instead.':''));}
   };actions.append(b);
  }
  panel.append(actions);
 }
}

function rtfEscape(s){return Array.from(s).map(c=>{let n=c.charCodeAt(0);return c==='\\'||c==='{'||c==='}'?'\\'+c:n>127?'\\u'+(n>32767?n-65536:n)+'?':c==='\n'?'\\line ':c}).join('')}
async function exportWord(){if(!$('report').children.length)return alert('Load a report first.');let out='{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\paperw12240\\paperh15840\\margl720\\margr720\\fs22 ';out+='\\b\\fs32 '+rtfEscape('WolfTrader Futures | '+reportIdentity.symbol+' | '+reportIdentity.period)+'\\b0\\fs22\\par '+rtfEscape(reportIdentity.source)+'\\par ';for(const el of $('report').children){if(!el.matches('section')){out+=rtfEscape(el.innerText)+'\\par ';continue;}out+='\\b '+rtfEscape(el.querySelector('h2').innerText)+'\\b0\\par ';for(const p of el.querySelectorAll(':scope > p'))out+=rtfEscape(p.innerText)+'\\par ';const t=el.querySelector('table');if(t){for(const row of t.rows){let cells=[...row.cells],step=Math.floor(10800/cells.length);out+='\\trowd\\trgaph60 '+cells.map((_,i)=>'\\cellx'+((i+1)*step)).join('')+' ';out+=cells.map(c=>'\\intbl '+rtfEscape(c.innerText)+'\\cell ').join('')+'\\row ';}}const chart=el.querySelector('svg,canvas');if(chart){const blob=await chartImage(el,chart),bytes=new Uint8Array(await blob.arrayBuffer()),v=new DataView(bytes.buffer),w=v.getUint32(16),h=v.getUint32(20);let goal=Math.min(10500,Math.floor(12500*w/h));out+='{\\pict\\pngblip\\picw'+w+'\\pich'+h+'\\picwgoal'+goal+'\\pichgoal'+Math.round(goal*h/w)+' '+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')+'}\\par ';}out+='\\par ';}out+=rtfEscape('Historical tendencies are descriptive, not forecasts.')+'}';let u=URL.createObjectURL(new Blob([out],{type:'application/rtf'})),a=document.createElement('a');a.href=u;a.download=reportFilename()+'.rtf';a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}
function initReportControls(){
 const report=$('report');
 for(const fn of [addChartActions,addTableActions,addPanelGraphicActions]){
  new MutationObserver(fn).observe(report,{childList:true,subtree:true});fn();
 }
 $('theme').onclick=()=>{let light=document.body.classList.toggle('light');$('theme').textContent=light?'Dark mode':'Light mode'};
 const button=document.createElement('button');button.textContent='Export Word / RTF';button.onclick=()=>exportWord().catch(e=>alert(e.message));
 const printButton=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Export PDF'));if(printButton)printButton.after(button);
}
async function loadDailyPrice(symbol,years,{scope='',onProgress=()=>{},isCurrent=()=>true}={}){
 let data,lastError,loadedYears,provider;
 for(const y of (years==='max'?[20,15,10,5,2,1]:[Number(years)])){
  if(!isCurrent())return null;
  try{onProgress('Loading '+symbol+' · '+y+' years…');
   const params=new URLSearchParams({symbol,interval:'Y'+y});if(scope)params.set('report',scope);
   const r=await fetch('/api/candles?'+params);const result=await r.json();
   if(!r.ok){const e=Error(result.error||'Data unavailable');e.code=result.code;throw e;}
   if(!Array.isArray(result)||result.length<2){const e=Error('Insufficient historical prices');e.code='no_data';throw e;}
   data=result;loadedYears=y;provider=r.headers.get('X-Market-Data-Source');break;
  }catch(e){lastError=e;if(!['no_data','size_limit'].includes(e.code))break;}
 }
 if(!isCurrent())return null;
 if(!data)throw lastError||Error('Data unavailable');return {data,loadedYears,provider};
}
