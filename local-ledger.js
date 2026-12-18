/* IndexedDB checkpoint per account. Keep synchronous saves durable until the
   async commit completes. Never replace a newer journal with an older copy. */
(function(){
 let connection,tail=Promise.resolve(),warned=false;
 function open(){
  if(!connection)connection=new Promise((resolve,reject)=>{
   const r=indexedDB.open('peymanyar-ledger-171',1);
   r.onupgradeneeded=()=>r.result.createObjectStore('ledgers');
   r.onsuccess=()=>resolve(r.result);
   r.onerror=()=>reject(r.error);
  });
  return connection;
 }
 function owner(){return JSON.stringify([window.PeymanyarInitialUser,window.PeymanyarAccountStorage])}
 async function read(key){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const r=db.transaction('ledgers').objectStore('ledgers').get(key);
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
 }
 function checkpoint(key,text){
  if(key!==window.PeymanyarAccountStorage||!window.PeymanyarInitialUser||!text)return;
  const account=owner();
  tail=tail.then(async()=>{
   const db=await open();
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('ledgers','readwrite'),store=tx.objectStore('ledgers');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    const r=store.get(account);
    r.onsuccess=()=>{
     try{
      if(account!==owner()||PeymanyarRecords.getItem(key)!==text||r.result?.text===text)return;
      const data=JSON.parse(text);
      if(!['projects','transactions','people','contracts','daily','documents'].every(k=>Array.isArray(data[k])))return;
      store.put({text,at:Date.now()},account);
     }catch{tx.abort()}
    };
   });
   return true;
  }).catch(()=>{
   connection=null;
   if(!warned){warned=true;window.toast?.('نسخهٔ دوم دفتر روی دستگاه ذخیره نشد. پشتیبان کامل بگیر.')}
   return false;
  });
 }
 window.PeymanyarLocalCheckpoint={checkpoint,flush:()=>tail,read:()=>read(owner())};
 try{const key=window.PeymanyarAccountStorage;checkpoint(key,PeymanyarRecords.getItem(key))}catch{}
})();
