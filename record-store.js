/* Synchronous, account-scoped storage for the existing save/restore guards.
   A failed setItem is atomic. Never remove the old value to make room. */
(function(){
 'use strict';
 const prefix='PY164:gzip:', limit=256*1024;
 let cache=null;
 function checksum(s){
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return (h>>>0).toString(16);
 }
 function encode(text){
  const bytes=PeymanCodec.gzipSync(PeymanCodec.strToU8(text),{level:3});
  let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return prefix+checksum(text)+':'+btoa(binary);
 }
 function unpack(raw){
  if(!raw?.startsWith(prefix))return raw;
  const [signature,payload]=raw.slice(prefix.length).split(':');
  const bytes=Uint8Array.from(atob(payload),c=>c.charCodeAt(0));
  const text=PeymanCodec.strFromU8(PeymanCodec.gunzipSync(bytes));
  if(checksum(text)!==signature)throw Error('خطای اعتبارسنجی اطلاعات محلی');
  return text;
 }
 function getItem(key){
  const raw=localStorage.getItem(key);
  if(cache?.key===key&&cache.raw===raw)return cache.text;
  const text=unpack(raw);
  cache={key,raw,text};
  return text;
 }
 function setItem(key,text){
  const old=getItem(key);
  const compressed=cache.raw?.startsWith(prefix);
  if(old===text&&(compressed||text.length<limit))return;
  function commit(raw){
   localStorage.setItem(key,raw);
   cache={key,raw,text};
   window.PeymanyarLocalCheckpoint?.checkpoint(key,text);
  }
  if(!compressed&&text.length<limit){
   try{return commit(text)}catch(e){if(e.name!=='QuotaExceededError'&&e.code!==22)throw e}
  }
  const compact=encode(text);
  if(unpack(compact)!==text)throw Error('تأیید اطلاعات فشرده ممکن نشد؛ نسخهٔ قبلی حفظ شد.');
  try{commit(compact.length<text.length?compact:text)}
  catch(e){
   if(e.name!=='QuotaExceededError'&&e.code!==22)throw e;
   throw new DOMException('فضای مرورگر حتی برای نسخهٔ فشرده کافی نیست. اطلاعات قبلی محفوظ است. داده‌های مرورگر را پاک نکن.','QuotaExceededError');
  }
 }
 window.PeymanyarRecords={getItem,setItem};
})();
