/* PDF rendering stays in the browser. The pinned renderer receives no uploaded report. */
(function(){
'use strict';
// Financial ledger: draw complete RTL strings, one A4 canvas at a time.
async function ledgerPdf(doc,table){
 const canvas=document.createElement('canvas'), scale=3, W=1122,H=793;
 canvas.width=W*scale;canvas.height=H*scale;
 const c=canvas.getContext('2d');
 if(!c)throw Error('حافظه کافی نیست. از چاپ استفاده کن.');
 c.scale(scale,scale);
 const pages=[],widths=[48,102,124,132,195,152,152,89];
 const ink='#143b34',green='#115b4e';
 const font=(size,bold=false)=>{c.font=(bold?'bold ':'')+size+'px Tahoma,Arial,sans-serif'};
 function label(text,x,y,width,size,bold=false,color=ink,numeric=false){
  font(size,bold);c.direction=numeric?'ltr':'rtl';c.textAlign='center';c.textBaseline='middle';
  c.fillStyle=color;c.fillText(text,x,y,width);
 }
 function wrap(text,width,size){
  font(size);const lines=[];
  for(const para of text.split(/\r?\n/)){
   let line='';
   for(const word of para.trim().split(/\s+/)){
    const joined=line?line+' '+word:word;
    if(c.measureText(joined).width<=width){line=joined;continue}
    if(line)lines.push(line);
    line='';
    for(const ch of word){
     if(c.measureText(line+ch).width>width){lines.push(line);line=''}
     line+=ch;
    }
   }
   lines.push(line);
  }
  return lines;
 }
 let y,numbers;
 function number(v,x,mid,width,size){
  const t=v.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16)).replace(/٬/g,',').replace(/٫/g,'.').replace(/−/g,'-').replace(/[\s\u200e\u200f\u061c]/g,'');
  if(!/^-?[0-9][0-9,.]*$/.test(t))return false;
  const units=[...t].reduce((n,ch)=>n+(',.'.includes(ch)?.278:ch==='-'?.333:.556),0);
  const pt=Math.min(size,(width-18)*841.89/W/units);
  const left=x*841.89/W-units*pt/2, bottom=595.28*(1-mid/H)-pt*.345;
  numbers+='\nBT /F '+pt.toFixed(3)+' Tf 0.04 0.17 0.15 rg '+left.toFixed(2)+' '+bottom.toFixed(2)+' Td ('+t+') Tj ET';
  return true;
 }
 const title=doc.querySelector('h1')?.textContent||doc.title;
 const info=doc.querySelector('h1 + p')?.textContent||'';
 function start(){
  numbers='';
  c.fillStyle='white';c.fillRect(0,0,W,H);
  label(title,W/2,31,1040,21,true);
  label(info,W/2,59,1040,14);
  y=80;draw([...table.tHead.rows[0].cells].map(cell=>[cell.textContent]),1,'head');
 }
 function draw(cols,count,kind){
  const h=12+count*23,head=kind==='head',total=kind==='total';
  if(total){
   for(const i of [5,6]){
    const x=i===5?W*.75:W*.25;
    c.fillStyle='#dcefe7';c.fillRect(x-269,y,538,h);
    label(i===5?'جمع دریافتی (تومان)':'جمع پرداختی (تومان)',x+145,y+h/2,215,15,true);
    const v=cols[i][0]||'';
    if(!number(v,x-114,y+h/2,300,14))label(v,x-114,y+h/2,280,16,true);
   }
   y+=h;return;
  }
  let x=W-14;
  for(let i=0;i<8;i++){
   const w=widths[i];x-=w;
   c.fillStyle=head?green:total?'#dcefe7':kind?'#f2f7f5':'white';
   c.fillRect(x,y,w,h);c.strokeStyle='#b8cec6';c.lineWidth=.65;c.strokeRect(x,y,w,h);
   const lines=cols[i],amount=i===5||i===6;
   if(!head&&amount&&lines.length&&number(lines[0],x+w/2,y+h/2,w,12))continue;
   lines.forEach((v,j)=>label(v,x+w/2,y+h/2+(j-(lines.length-1)/2)*23,w-10,
    head?14:amount?16:14,head||total||amount,head?'white':ink,!head&&(amount||i===1)));
  }
  y+=h;
 }
 async function finish(){
  label('پیمان‌یار   •   صفحه '+(pages.length+1).toLocaleString('fa-IR'),W/2,771,500,13);
  const img=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.97));
  if(!img||img.type!=='image/jpeg')throw Error('ساخت صفحه ممکن نشد. از چاپ استفاده کن.');
  pages.push({img,numbers});
 }
 try{
  start();
  for(const row of [...table.tBodies[0].rows,...table.tFoot.rows]){
   const total=row.parentNode===table.tFoot;
   const cols=[...row.cells].map((cell,i)=>[0,1,5,6].includes(i)?[cell.textContent]:wrap(cell.textContent,widths[i]-14,14));
   let n=Math.max(...cols.map(a=>a.length)),offset=0;
   if(y+12+n*23>747&&y>115){await finish();start()}
   while(n){
    const count=Math.min(n,Math.floor((747-y-12)/23));
    draw(cols.map(a=>a.slice(offset,offset+count)),count,total?'total':row.rowIndex%2);
    offset+=count;n-=count;
    if(n){await finish();start()}
   }
  }
  await finish();
  return packPages(pages,canvas.width,canvas.height);
 }finally{canvas.width=canvas.height=1}
}
// Only ASCII syntax and JPEG blobs enter this PDF. Offsets count bytes.
function packPages(images,width,height){
 const parts=[],offsets=[0];let pos=0;
 function add(v){parts.push(v);pos+=typeof v==='string'?v.length:v.size}
 function obj(id,body,data){
  offsets[id]=pos;add(id+' 0 obj\n<< '+body+' >>\n');
  if(data){add('stream\n');add(data);add('\nendstream\n')}
  add('endobj\n');
 }
 add('%PDF-1.4\n');
 obj(1,'/Type /Catalog /Pages 2 0 R');
 obj(2,'/Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+']');
 const fontId=3+images.length*3;
 obj(fontId,'/Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold');
 images.forEach(({img,numbers},i)=>{
  const id=3+i*3,cmd='q 841.89 0 0 595.28 0 0 cm /Im Do Q'+numbers;
  obj(id,'/Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /Font << /F '+fontId+' 0 R >> /XObject << /Im '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R');
  obj(id+1,'/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+img.size,img);
  obj(id+2,'/Length '+cmd.length,cmd);
 });
 const start=pos;
 add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(const off of offsets.slice(1))add(String(off).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
window.PeymanyarPdfExport=async function(source,landscape=false){
 const parsed=new DOMParser().parseFromString(source.documentElement.outerHTML,'text/html');
 parsed.querySelectorAll('script,iframe,object,embed,button,.print-help,base').forEach(n=>n.remove());
 parsed.querySelectorAll('*').forEach(n=>{for(const a of [...n.attributes])if(/^on/i.test(a.name)||(/^(href|src)$/i.test(a.name)&&/^\s*javascript:/i.test(a.value)))n.removeAttribute(a.name)});
 const table=parsed.querySelector('table');
 if(table?.tHead?.rows[0]?.cells.length===8 && table.tBodies.length && table.tFoot &&
    (table.hasAttribute?.('data-ledger') || table.tHead.textContent.includes('دریافتی') && table.tHead.textContent.includes('پرداختی')) &&
    [...table.rows].every(r=>r.cells.length===8))return ledgerPdf(parsed,table);
 if(table?.hasAttribute('data-ledger')||table?.tHead?.textContent.includes('وضعیت سند')&&table.tHead.textContent.includes('دریافتی'))throw Error('ساختار گزارش مالی تغییر کرده است. برای خروجی از چاپ استفاده کن.');
 const style=parsed.createElement('style');style.textContent='html{width:100%;overflow:visible!important;background:white;-webkit-text-size-adjust:100%}body{box-sizing:border-box;width:100%!important;max-width:none!important;margin:0!important;padding:16px!important;background:white;color:#17362f}table{max-width:100%;table-layout:auto}td,th{overflow-wrap:anywhere}tr,img{break-inside:avoid}';
 parsed.head.append(style);
 const frame=document.createElement('iframe');frame.setAttribute('aria-hidden','true');frame.setAttribute('sandbox','allow-same-origin allow-scripts');frame.style.cssText='position:fixed;left:-100000px;top:0;width:'+(landscape?1123:794)+'px;height:900px;border:0;pointer-events:none';
 document.body.append(frame);
 let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('آماده‌سازی PDF طول کشید؛ از چاپ سیستم استفاده کن.')),45000)});
 const work=async()=>{
 const w=frame.contentWindow,d=w.document;
 d.open();d.write('<!doctype html>'+parsed.documentElement.outerHTML);d.close();
 await new Promise((resolve,reject)=>{const script=d.createElement('script');script.src='https://cdn.jsdelivr.net/gh/eKoopmans/html2pdf.js@f6c5e835f420af58bc09262cf2ab310fb0190a79/dist/html2pdf.bundle.min.js';script.crossOrigin='anonymous';script.referrerPolicy='no-referrer';script.onload=resolve;script.onerror=()=>reject(Error('ابزار PDF دریافت نشد؛ اتصال اینترنت را بررسی کن یا چاپ را بزن.'));d.head.append(script)});
 await d.fonts?.ready;
 await Promise.all([...d.images].map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=img.onerror=resolve;setTimeout(resolve,5000)})));
 const width=d.body.scrollWidth,height=d.body.scrollHeight;
 const scale=Math.min(1.5,Math.sqrt(10000000/Math.max(1,width*height)),14000/Math.max(1,height));
 if(scale<0.6)throw Error('این گزارش طولانی است؛ برای حفظ همهٔ سطرها از دکمهٔ چاپ استفاده کن.');
 const blob=await w.html2pdf().set({margin:8,image:{type:'jpeg',quality:0.96},pagebreak:{mode:['css','legacy'],avoid:['tr']},html2canvas:{scale,backgroundColor:'#ffffff',useCORS:true,logging:false,windowWidth:landscape?1123:794,scrollX:0,scrollY:0},jsPDF:{unit:'mm',format:'a4',orientation:landscape?'landscape':'portrait'}}).from(d.body).outputPdf('blob');
 if(!blob?.size)throw Error('فایل PDF ساخته نشد؛ از چاپ سیستم استفاده کن.');
 return blob;
 };
 try{return await Promise.race([work(),deadline])}finally{clearTimeout(timer);frame.remove()}
};
})();