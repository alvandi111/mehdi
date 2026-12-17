/* Enhance only a working copy. The archive always receives pendingSmartFile. */
(function(){
 'use strict';
 const el=id=>document.getElementById(id);
 let generation=0, touched=new Set(),suggested=new Map();
 const current=()=>el('smartUploadModal');
 const open=openSmartUpload;
 openSmartUpload=function(...args){
  generation++;smartAiReceiptBusy=false;clearTimeout(window.smartDocTimer);
  const result=open(...args);
  touched=new Set();suggested=new Map();
  const mark=e=>{if(e.target.id!=='smartFile')touched.add(e.target.id)};
  current()?.addEventListener('input',mark,true);
  current()?.addEventListener('change',mark,true);
  return result;
 };
 const close=closeSmartUpload;
 closeSmartUpload=function(...args){
  generation++;clearTimeout(window.smartDocTimer);smartAiReceiptBusy=false;
  return close(...args);
 };
 function canvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('حافظهٔ پردازش تصویر کافی نیست.');
  return ctx;
 }
 async function improve(file){
  const source=new Image(),url=URL.createObjectURL(file);
  try{
   source.src=url;await source.decode();
   const w=source.naturalWidth,h=source.naturalHeight;
   if(!w||!h)throw Error('تصویر خالی است');
   const longest=Math.max(w,h),scale=Math.min(2,Math.max(1,1450/longest),2200/longest);
   const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale));
   const ctx=canvas(W,H),c=ctx.canvas;
   ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.imageSmoothingQuality='high';
   ctx.drawImage(source,0,0,W,H);
   const pixels=ctx.getImageData(0,0,W,H),d=pixels.data;
   const lum=new Uint8Array(W*H),hist=new Uint32Array(256);
   for(let i=0,j=0;i<lum.length;i++,j+=4){
    lum[i]=(77*d[j]+150*d[j+1]+29*d[j+2])>>8;hist[lum[i]]++;
   }
   function percentile(p){let n=lum.length*p;for(let i=0;i<256;i++)if((n-=hist[i])<=0)return i;return 255}
   const black=percentile(.012),white=percentile(.98),range=white-black;
   const weak=range<100||white<192;
   // Estimate the paper's lighting with a low-resolution copy, retaining coloured stamps.
   const small=canvas(Math.max(1,Math.ceil(W/72)),Math.max(1,Math.ceil(H/72)));
   small.imageSmoothingQuality='high';small.drawImage(c,0,0,small.canvas.width,small.canvas.height);
   ctx.drawImage(small.canvas,0,0,W,H);
   const bg=ctx.getImageData(0,0,W,H).data;
   const gain=Math.min(3.3,Math.max(1,222/Math.max(1,range)));
   for(let i=0,j=0;i<lum.length;i++,j+=4){
    const y=lum[i],paper=(bg[j]+2*bg[j+1]+bg[j+2])/4;
    const edge=i>=W&&i<lum.length-W&&i%W&&i%W<W-1?
     y-(lum[i-1]+lum[i+1]+lum[i-W]+lum[i+W])/4:0;
    const adjust=weak?Math.min(38,Math.max(0,white-paper)*.55):0;
    const target=weak?245-(white-y-adjust)*gain:y;
    const delta=target-y+Math.min(22,Math.max(-22,edge*.65));
    d[j]+=delta;d[j+1]+=delta;d[j+2]+=delta;
   }
   ctx.putImageData(pixels,0,0);
   const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.95));
   c.width=1;small.canvas.width=1;
   if(!blob)throw Error('آماده‌سازی تصویر انجام نشد');
   return {file:new File([blob],'receipt-review.jpg',{type:blob.type}),weak,tiny:longest<620};
  }finally{URL.revokeObjectURL(url)}
 }
 function show(message,retry=false){
  let box=el('scanStatus');
  if(!box){
   box=document.createElement('section');box.id='scanStatus';box.setAttribute('role','status');
   box.style.cssText='padding:12px 14px;margin:12px 0;background:#f0f5f2;color:#17362f;border-radius:14px;line-height:1.9;font-size:14px';
   el('smartFileName')?.closest('label')?.after(box);
  }
  box.textContent=message;
  if(retry){
   const b=document.createElement('button');b.type='button';b.className='btn';b.style.margin='6px';
   b.textContent='خواندن دوباره';b.onclick=()=>{if(!smartAiReceiptBusy&&pendingSmartFile){clearSuggestions();scan(pendingSmartFile)}};
   box.append(b);
  }
 }
 function clearSuggestions(){
  for(const [id,value] of suggested){
   const node=el(id);if(node&&!touched.has(id)&&node.value===value)node.value='';
  }
  suggested.clear();smartReceiptFields={};smartOcrText='';
  if(el('smartOcrRaw'))el('smartOcrRaw').value='';
  if(el('smartOcrReview'))el('smartOcrReview').hidden=true;
  el('smartOcrFields')?.replaceChildren();
 }
 function put(id,value){
  const node=el(id);
  if(!node||!value||node.value.trim()||touched.has(id))return;
  setSelectValue(id,String(value));
  if(node.value)suggested.set(id,node.value);
 }
 function apply(fields,local){
  const clean=x=>typeof x==='string'?x.trim().slice(0,500):'';
  const note=clean(fields.note),origin=clean(fields.origin),destination=clean(fields.destination);
  let amount=Number(v22NormalizeOcr(fields.amount??''));
  if(!Number.isSafeInteger(amount)||amount<=0)amount=0;
  const date=PeymanyarReceiptDate.date(fields.date)||PeymanyarReceiptDate.extract(note);
  smartReceiptFields={origin,destination,amount,date,note};
  const text=v22NormalizeOcr(local?smartOcrText:note);
  const projects=db.projects.filter(p=>p.name&&text.includes(v22NormalizeOcr(p.name)));
  if(projects.length===1)put('smartProject',projects[0].name);
  if(/فاکتور|صورتحساب|صورت حساب/.test(text))put('smartType','فاکتور خرید');
  else if(/دریافت وجه|واریز به حساب من/.test(text))put('smartType','رسید واریزی');
  else if(/پرداخت|برداشت از حساب/.test(text))put('smartType','رسید پرداخت');
  const incoming=el('smartType')?.value==='رسید واریزی';
  put('smartAmount',amount?fa(amount):'');put('smartDate',date);
  put('smartPerson',incoming?origin:destination);
  put('smartDocCommand',note);put('smartTitle',note);
  if(note)put('smartCategory',costCategoryFromNote(note));
  renderReceiptFields(smartReceiptFields);
  const missing=[];
  for(const [id,name] of [['smartAmount','مبلغ'],['smartDate','تاریخ'],['smartPerson','طرف حساب'],['smartType','نوع سند']]){
   if(!el(id)?.value.trim())missing.push(name);
  }
  return (local?'متن‌خوانی روی دستگاه انجام شد. ':'تصویر بررسی شد. ')+
   (missing.length?'نیاز به بررسی دارد — '+missing.join('، ')+'. ':'')+'قبل از ثبت، مبلغ به تومان و تاریخ را با اصل سند تطبیق بده.';
 }
 async function offline(file,active){
  const OCR=await loadTesseract();if(!active())return;
  const worker=await OCR.createWorker('fas+eng',1);
  try{
   if(!active())return;
   await worker.setParameters?.({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
   const {data}=await worker.recognize(file);if(!active())return;
   smartOcrText=(data.text||'').trim();
   if(el('smartOcrRaw'))el('smartOcrRaw').value=smartOcrText;
   if(el('smartOcrReview'))el('smartOcrReview').hidden=false;
   if(!(data.confidence>=65)||!smartOcrText)return null;
   const result=parseBankReceipt(smartOcrText);
   const uncertain=(data.words||[]).filter(w=>Number(w.confidence)<70).map(w=>v22NormalizeOcr(w.text));
   const containsDoubt=s=>uncertain.some(w=>w&&s.includes(w));
   if(containsDoubt(result.destination))result.destination='';
   if(containsDoubt(result.origin))result.origin='';
   if(containsDoubt(result.date))result.date='';
   const headline=smartOcrText.split(/\n/).find(x=>/فاکتور|صورت حساب/.test(x));
   if(!result.note&&headline)result.note=headline.trim();
   const totals=smartOcrText.split(/\n/).map(v22NormalizeOcr)
    .filter(x=>!containsDoubt(x)&&/مبلغ|جمع کل|قابل پرداخت/.test(x)&&!/مانده|کارمزد|تخفیف/.test(x))
    .flatMap(x=>[...x.matchAll(/(?<![\d.])(\d+)\s*(تومان|تومن|ریال)/g)].map(m=>Number(m[1])/(m[2]==='ریال'?10:1)));
   result.amount=totals.length===1?totals[0]:0;
   return result;
  }finally{await worker.terminate()}
 }
 async function scan(file){
  const token=++generation,modal=current();
  let expired=false,timeout,serviceError='';
  const active=()=>!expired&&generation===token&&modal&&modal===current()&&pendingSmartFile===file;
  smartAiReceiptBusy=true;
  el('receiptTransportNotice')?.remove();
  show('بررسی نور، کنتراست و وضوح تصویر…');
  try{
   const copy=await improve(file);if(!active())return;
   const quality=copy.tiny?'وضوح عکس پایین است. ':copy.weak?'نور و کنتراست اصلاح شد. ':'';
   show(quality+'در حال خواندن اطلاعات سند…');
   let fields,local=false;
   try{fields=await aiReceipt(copy.file,{silent:true})}
   catch(error){if(!active())return;local=true;serviceError='سرویس خواندن سند پاسخ معتبر نداد. '}
   if(!active())return;
   if(!fields||!(fields.amount||fields.date||fields.destination||fields.origin||fields.note)){
    local=true;show('در حال بررسی متن روی دستگاه…');
    fields=await Promise.race([offline(copy.file,active),new Promise((_,reject)=>{
     timeout=setTimeout(()=>reject(Error('ocr_timeout')),30000);
    })]);
   }
   if(!active())return;
   if(!fields){show('متن قابل اعتماد نبود. عکس واضح‌تری بگیر یا اطلاعات را دستی وارد کن.',true);return}
   el('receiptTransportNotice')?.remove();
   show(quality+apply(fields,local),true);
  }catch(error){
   if(active())show(serviceError+'اطلاعات کافی خوانده نشد. یک عکس روشن‌تر و مستقیم انتخاب کن یا فرم را دستی تکمیل کن.',true);
  }finally{
   clearTimeout(timeout);
   if(active()){smartAiReceiptBusy=false;updateSmartQuestions()}
   expired=true;
  }
 }
 const original=smartFileSelected;
 smartFileSelected=function(input){
  generation++;smartAiReceiptBusy=false;clearTimeout(window.smartDocTimer);
  clearSuggestions();el('scanStatus')?.remove();el('receiptTransportNotice')?.remove();
  const file=input.files?.[0];
  if(!file||!(/^image\//i.test(file.type)||/\.(jpe?g|png|heic|heif|webp)$/i.test(file.name)))return original(input);
  pendingSmartFile=file;
  el('smartFileName').textContent=file.name;
  if(!linkingTransactionId&&!touched.has('smartDate'))el('smartDate').value='';
  return scan(file);
 };
})();
