/* Three-way merge with a durable conflict archive.
   Independent fields/records merge automatically. If the same value was changed
   differently (or deleted on one device and edited on the other), local wins in
   the live record and the complete remote alternative is retained for review. */
(function(root){
 const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.keys(x).sort().reduce((o,k)=>(o[k]=x[k],o),{}):x);
 const equal=(a,b)=>stable(a)===stable(b);
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 function mergeNode(base,local,remote,path,conflicts){
  if(equal(local,remote))return local;
  if(equal(local,base))return remote;
  if(equal(remote,base))return local;
  if(object(base)&&object(local)&&object(remote)){
   const out={};
   for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
    const v=mergeNode(base[k],local[k],remote[k],path+'/'+k,conflicts);
    if(v!==undefined)out[k]=v;
   }
   return out;
  }
  if([base,local,remote].every(Array.isArray)){
   // Categories are names, not records. Only combine additions, never undo a deletion.
   if(path==='/categories' && [base,local,remote].every(a=>a.every(x=>typeof x==='string'))
      && base.every(x=>local.includes(x)&&remote.includes(x))){
    return [...new Set([...remote,...local])];
   }
   const keyed=a=>a.every(x=>object(x)&&x.id!==undefined)&&new Set(a.map(x=>String(x.id))).size===a.length;
   if([base,local,remote].every(keyed)){
    const maps=[base,local,remote].map(a=>new Map(a.map(x=>[String(x.id),x]))),out=[];
    for(const id of new Set([...maps[2].keys(),...maps[1].keys(),...maps[0].keys()])){
     const v=mergeNode(maps[0].get(id),maps[1].get(id),maps[2].get(id),path+'/'+id,conflicts);
     if(v!==undefined)out.push(v);
    }
    return out;
   }
  }
  conflicts.push({path:path||'/',base:{exists:base!==undefined,value:base===undefined?null:base},local:{exists:local!==undefined,value:local===undefined?null:local},remote:{exists:remote!==undefined,value:remote===undefined?null:remote}});
  return local;
 }
 function mergeDetailed(base,local,remote){
  const conflicts=[];
  return {data:mergeNode(base,local,remote,'',conflicts),conflicts};
 }
 function merge(base,local,remote){
  const result=mergeDetailed(base,local,remote);
  if(result.conflicts.length)throw Error('sync_conflict:'+result.conflicts.map(x=>x.path).join(','));
  return result.data;
 }
 root.PeymanyarMerge={merge,mergeDetailed};
})(typeof window==='undefined'?globalThis:window);
