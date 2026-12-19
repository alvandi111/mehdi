/* Send only changed fields and contiguous edits to ordered collections. */
(function(){
 let unavailable=false;
 function diff(base,next){
  const fields=Object.create(null),edits=Object.create(null);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const [key,value] of Object.entries(next)){
   const old=base[key];
   if(same(old,value))continue;
   if(Array.isArray(old)&&Array.isArray(value)){
    let start=0,end=0,n=Math.min(old.length,value.length);
    while(start<n&&same(old[start],value[start]))start++;
    while(end<n-start&&same(old[old.length-end-1],value[value.length-end-1]))end++;
    edits[key]={length:old.length,start,count:old.length-start-end,items:value.slice(start,value.length-end)};
   }else fields[key]=value;
  }
  return {fields,edits,removed:Object.keys(base).filter(k=>!Object.hasOwn(next,k))};
 }
 async function send(client,args,baseline,files){
  // The patch RPC can reject a valid local baseline with invalid_patch_base.
  // Until its server-side base contract is reconciled, use the established
  // revision-checked full-snapshot RPC. It still refuses stale revisions and
  // never overwrites a newer server snapshot.
  return client.rpc('peymanyar_save_personal_snapshot',args);
 }
 window.PeymanyarDelta={diff,send};
})();
