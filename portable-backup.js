/* Portable local backup: records and document blobs; never exports API secrets. */
(function(){
 const collections=['projects','people','transactions','contracts','daily','documents'];
 async function files(){const rows=new Map(memoryFiles);const idb=await openFileDB();const stored=await new Promise((resolve,reject)=>{const r=idb.transaction(FILE_STORE,'readonly').objectStore(FILE_STORE).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});stored.forEach(r=>rows.set(r.id,r));return [...rows.values()]}
 function encode(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})}
 async function pack({rawBlobs=false,remoteFiles=[]}={}){const data=JSON.parse(JSON.stringify(db)),rows=await files();const attachments=[];for(const r of rows)attachments.push({id:r.id,name:r.name||'',type:r.type||r.blob.type||'',...(rawBlobs?{blob:r.blob}:{data:await encode(r.blob)})});const available=new Set([...rows,...remoteFiles].map(r=>String(r.id)));const refs=[...(data.documents||[]).map(r=>({id:r.id,name:r.name})),...(data.correspondence||[]).flatMap(r=>[...(r.attachments||[]),...(r.audioIds||[]).map(id=>({id,name:'صدای مکاتبه '+(r.number||r.title)}))]),...(data.daily||[]).flatMap(r=>(r.audioIds||[]).map(id=>({id,name:'صدای گزارش '+r.date}))),...(data.commandDrafts||[]).flatMap(r=>(r.audioIds||[]).map(id=>({id,name:'صدای درخواست ناقص'})))];const missing=refs.filter(r=>!available.has(String(r.id))).map(r=>r.name||String(r.id));return {format:'peymanyar-portable',version:1,createdAt:new Date().toISOString(),revision:document.querySelector('meta[name="app-revision"]')?.content,data,files:attachments,missingFiles:missing}}
 function validate(input){const portable=input.format==='peymanyar-portable';if(portable&&input.version!==1)throw Error('نسخهٔ فایل پشتیبان پشتیبانی نمی‌شود.');const data=portable?input.data:input;if(!data||!collections.every(k=>Array.isArray(data[k])))throw Error('این فایل پشتیبان معتبر پیمان‌یار نیست.');for(const k of ['inventoryItems','inventoryMoves','correspondence','commandDrafts'])if(data[k]!==undefined&&!Array.isArray(data[k]))throw Error('فهرست انبار در پشتیبان معتبر نیست.');const rows=portable?input.files:[];if(!Array.isArray(rows))throw Error('فهرست فایل‌ها معتبر نیست.');const ids=new Set();const decoded=rows.map(r=>{if(r.id===undefined||ids.has(String(r.id))||typeof r.data!=='string')throw Error('فایل‌های پشتیبان معتبر نیستند.');ids.add(String(r.id));const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));return {id:r.id,name:r.name||'',type:r.type||'',blob:new Blob([bytes],{type:r.type||''})}});return {data,decoded,portable,missing:input.missingFiles||[]}}
 async function preserveLegacyRestoreCopy(){const key=STORAGE+':before-restore';let value;try{value=localStorage.getItem(key)}catch(e){throw Error('خواندن نسخهٔ بازیابی قبلی ممکن نشد؛ اطلاعات فعلی دست‌نخورده ماند.')};if(value===null)return false;await new Promise((resolve,reject)=>{const request=indexedDB.open('peymanyar-restore-recovery-v1',1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('recovery'))request.result.createObjectStore('recovery')};request.onerror=()=>reject(request.error||Error('بازکردن فضای بازیابی امن ناموفق بود.'));request.onsuccess=()=>{const recoveryDB=request.result;let tx;try{tx=recoveryDB.transaction('recovery','readwrite');tx.objectStore('recovery').put(value,key);tx.oncomplete=()=>{recoveryDB.close();resolve()};tx.onerror=()=>{recoveryDB.close();reject(tx.error||Error('انتقال نسخهٔ بازیابی ناموفق بود.'))};tx.onabort=()=>{recoveryDB.close();reject(tx.error||Error('انتقال نسخهٔ بازیابی لغو شد.'))}}catch(error){recoveryDB.close();reject(error)}}});let verified=await new Promise((resolve,reject)=>{const request=indexedDB.open('peymanyar-restore-recovery-v1',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const recoveryDB=request.result,tx=recoveryDB.transaction('recovery','readonly'),get=tx.objectStore('recovery').get(key);get.onsuccess=()=>{recoveryDB.close();resolve(get.result)};get.onerror=()=>{recoveryDB.close();reject(get.error)}}});if(verified!==value)throw Error('تأیید نسخهٔ بازیابی منتقل‌شده انجام نشد؛ نسخهٔ قبلی حذف نشد.');localStorage.removeItem(key);return true}
 async function restore(input,ask=true,guard=()=>{},options={}){
 let stage='اعتبارسنجی نسخهٔ پشتیبان';
 try{
  const parsed=validate(input);
  const count=collections.map(k=>`${k==='projects'?'پروژه':k==='people'?'نفر':k==='transactions'?'تراکنش':k==='documents'?'سند':k==='contracts'?'قرارداد':'گزارش'}: ${fa(parsed.data[k].length)}`).join('\n');
  if(ask&&!confirm(`بازگردانی پشتیبان:\n${count}\nفایل پیوست: ${fa(parsed.decoded.length)}\n${parsed.portable?'':'پشتیبان قدیمی است؛ فایل‌های پیوست را ندارد.\n'}اطلاعات فعلی این مرورگر جایگزین می‌شود. ادامه می‌دهی؟`))return false;
  stage='بازکردن پایگاه فایل‌های پیوست';
  const old=(window.PeymanyarRecords||localStorage).getItem(STORAGE),oldDb=db,idb=await openFileDB();
  stage='خواندن فهرست فایل‌های فعلی';
  const previous=await files();
  guard();
  stage='ذخیرهٔ فایل‌های پیوست در IndexedDB';
  const preserveExistingFiles=options?.preserveExistingFiles===true,previousIds=new Set(previous.map(r=>String(r.id))),previousById=new Map(previous.map(r=>[String(r.id),r])),writtenIds=[],storedDecoded=[],skippedFiles=[];
  // Write attachments one at a time. A full browser quota must not cancel the
  // whole restore or overwrite existing records; files that do not fit are reported.
  for(const r of parsed.decoded){
   if(preserveExistingFiles&&previousIds.has(String(r.id)))continue;
   try{
    await new Promise((resolve,reject)=>{
     let tx,request;
     try{tx=idb.transaction(FILE_STORE,'readwrite');request=tx.objectStore(FILE_STORE).put(r)}
     catch(error){reject(error);return}
     tx.oncomplete=resolve;
     tx.onerror=()=>reject(tx.error||request?.error||Error('ذخیرهٔ فایل انجام نشد.'));
     tx.onabort=()=>reject(tx.error||request?.error||Error('ذخیرهٔ فایل لغو شد.'));
    });
    writtenIds.push(r.id);storedDecoded.push(r);
   }catch(error){
    if(error?.name==='QuotaExceededError'||/quotaexceeded|quota exceeded/i.test(error?.message||'')){skippedFiles.push(r.name||String(r.id));continue}
    // Roll back earlier successful writes if a non-quota storage error occurs.
    try{await new Promise((resolve,reject)=>{const rollback=idb.transaction(FILE_STORE,'readwrite'),store=rollback.objectStore(FILE_STORE);for(const id of writtenIds)store.delete(id);if(!preserveExistingFiles){for(const id of writtenIds){const prior=previousById.get(String(id));if(prior)store.put(prior)}}rollback.oncomplete=resolve;rollback.onerror=()=>reject(rollback.error);rollback.onabort=()=>reject(rollback.error||Error('بازیابی فایل‌های قبلی ناموفق بود.'))})}catch(rollbackError){throw Error((error?.message||String(error))+'؛ بازیابی فایل‌های قبلی هم ناموفق بود: '+(rollbackError?.message||String(rollbackError)))}
    throw error;
   }
  }
  try{
   if(options.filesOnly&&preserveExistingFiles){
    storedDecoded.forEach(r=>memoryFiles.set(r.id,r));
    if(skippedFiles.length)toast('فضای دستگاه برای دریافت همهٔ پیوست‌ها کافی نیست.');
    return true;
   }
   guard();stage='انتقال نسخهٔ بازیابی قبلی به فضای امن';await preserveLegacyRestoreCopy();
   guard();stage='نوشتن اطلاعات اصلی در حافظهٔ مرورگر (localStorage)';(window.PeymanyarRecords||localStorage).setItem(STORAGE,JSON.stringify(parsed.data));
  }catch(error){
   const failedStage=stage,originalDetail=error?.message||String(error);
   try{
    stage='بازگردانی فایل‌های قبلی پس از خطا';
    await new Promise((resolve,reject)=>{const t=idb.transaction(FILE_STORE,'readwrite'),s=t.objectStore(FILE_STORE);for(const id of writtenIds)s.delete(id);if(!preserveExistingFiles){for(const id of writtenIds){const prior=previousById.get(String(id));if(prior)s.put(prior)}}t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('بازیابی فایل‌های قبلی ناموفق بود.'))});
   }catch(rollbackError){
    const wrapped=new Error('مرحلهٔ بازگردانی: '+stage+'؛ خطای اصلی در «'+failedStage+'»: '+originalDetail+'؛ خطای بازیابی: '+(rollbackError?.message||String(rollbackError)));
    wrapped.name=error?.name||rollbackError?.name||'Error';throw wrapped;
   }
   const wrapped=new Error('مرحلهٔ بازگردانی: '+failedStage+'؛ '+originalDetail);
   wrapped.name=error?.name||'Error';throw wrapped;
  }
  db=parsed.data;storedDecoded.forEach(r=>memoryFiles.set(r.id,r));render();if(skippedFiles.length){const names=skippedFiles.slice(0,12).join('، ');alert('اطلاعات اصلی بازگردانی شد، اما به‌دلیل پر بودن فضای مرورگر، '+fa(skippedFiles.length)+' فایل پیوست ذخیره نشد. فایل‌های قبلی دست‌نخورده ماندند. برای افزودن فایل‌های جاافتاده، پس از آزاد شدن فضای دستگاه آن‌ها را دوباره پیوست کن.\n'+names+(skippedFiles.length>12?' و موارد دیگر.':''));toast('اطلاعات بازگردانی شد؛ بعضی پیوست‌ها به‌علت محدودیت فضا جا ماندند.')}else if(!options.background)toast('اطلاعات و فایل‌ها بازگردانی شد');return true;
 }catch(error){
  const wrapped=new Error('مرحلهٔ بازگردانی: '+stage+'؛ '+(error?.message||String(error)));
  wrapped.name=error?.name||'Error';throw wrapped;
 }
 }
 window.PeymanyarBackup={pack,restore,validate};
 backup=async function(){try{toast('در حال آماده‌سازی پشتیبان کامل…');const p=await pack();if(p.missingFiles.length)alert('این فایل‌ها در حافظه پیدا نشدند و داخل پشتیبان نیستند:\n'+p.missingFiles.join('\n'));download('peymanyar-backup-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(p),'application/json');localStorage.setItem(STORAGE+':last-export',p.createdAt);toast('پشتیبان کامل آماده شد؛ فایل را در Files ذخیره کن.')}catch(e){alert('پشتیبان ساخته نشد؛ اطلاعات فعلی حفظ شده است. '+e.message)}};
 window.importPeymanyarBackup=async function(input){const file=input.files?.[0];if(!file)return;try{await restore(JSON.parse(await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsText(file)})))}catch(e){alert('بازگردانی انجام نشد: '+e.message)}finally{input.value=''}};
 const baseSettings=settings;settings=function(){const html=baseSettings();return html.replace('دانلود پشتیبان</button>','دانلود پشتیبان کامل</button><label class="btn" style="margin-top:12px;display:inline-block;cursor:pointer">بازگردانی پشتیبان<input type="file" accept=".json,application/json" hidden onchange="importPeymanyarBackup(this)"></label><p style="line-height:1.9">پشتیبان کامل شامل جدول‌ها و فایل رسیدهاست. آن را در Files یا iCloud Drive نگه دار؛ سپس در مرورگر جدید همین‌جا بازگردانی کن. اطلاعات فعلاً فقط در همین مرورگر ذخیره می‌شود؛ ذخیرهٔ مرکزی و ورود کاربران هنوز فعال نیست.</p>')};
 const baseDashboard=dashboard;dashboard=function(){return baseDashboard().replace('<main class="phone-content">','<main class="phone-content"><div class="card" style="margin-bottom:14px"><strong>حفظ اطلاعات و انتقال به گوشی</strong><p>اطلاعات فعلاً در همین مرورگر است. برای انتقال، پشتیبان کامل بگیر و در مرورگر جدید بازگردانی کن.</p><button class="btn" onclick="backup()">پشتیبان کامل</button> <button class="btn" onclick="go(\'settings\')">بازگردانی و تنظیمات</button></div>')};
 navigator.storage?.persist?.().catch(()=>{});
 render();
})();

