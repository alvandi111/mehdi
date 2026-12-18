// Dev dependencies: @electric-sql/pglite and fake-indexeddb
const {PGlite}=require('@electric-sql/pglite'),assert=require('node:assert/strict'),fs=require('fs');
global.window=global;global.indexedDB=require('fake-indexeddb').indexedDB;
global.PeymanyarInitialUser='a';global.PeymanyarAccountStorage='a';
const records=new Map();global.localStorage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
require('../record-store.js');require('../ledger-delta.js');
(async()=>{
 const base={projects:[],people:[],contracts:[],daily:[],documents:[],transactions:Array.from({length:300},(_,id)=>({id,amount:200})),old:true};
 const next=structuredClone(base);next.transactions[30].amount=123;next.projects.push({name:'تست'});delete next.old;
 localStorage.setItem('a',JSON.stringify(base));require('../local-ledger.js');
 await PeymanyarLocalCheckpoint.flush();assert.deepEqual(JSON.parse((await PeymanyarLocalCheckpoint.read()).text),base);
 PeymanyarRecords.setItem('a',JSON.stringify(next));await PeymanyarLocalCheckpoint.flush();
 assert.deepEqual(JSON.parse((await PeymanyarLocalCheckpoint.read()).text),next);
 global.PeymanyarInitialUser='b';assert.equal(await PeymanyarLocalCheckpoint.read(),undefined);
 delete global.window;
 const db=new PGlite(),id='00000000-0000-4000-8000-000000000001';
 await db.exec(`create role anon;create role authenticated;create schema auth;create function auth.uid() returns uuid language sql as $$select '${id}'::uuid$$;create table public.peymanyar_personal_snapshots(user_id uuid,revision bigint,payload jsonb,files jsonb,updated_at timestamptz);`);
 await db.exec(fs.readFileSync('supabase/005_patch_ledger.sql','utf8'));
 await db.query("insert into peymanyar_personal_snapshots values ($1,1,$2,'[1]',now())",[id,JSON.stringify(base)]);
 const args={expected_revision:1,expected_user_id:id,new_payload:next,new_files:[1]};
 const client={rpc:async(name,a)=>{
  assert.equal(name,'peymanyar_patch_ledger');assert.equal(a.new_files,null);
  console.log('bytes',Buffer.byteLength(JSON.stringify(args)),Buffer.byteLength(JSON.stringify(a)));
  return (await db.query('select public.peymanyar_patch_ledger($1,$2,$3,$4) as rev',[a.expected_user_id,a.expected_revision,JSON.stringify(a.patch),a.new_files])).rows[0];
 }};
 const send=()=>PeymanyarDelta.send(client,args,JSON.stringify(base),[1]);
 assert.equal((await send()).rev,2);assert.deepEqual((await db.query('select payload,files from peymanyar_personal_snapshots')).rows[0],{payload:next,files:[1]});
 await assert.rejects(send,/revision_conflict/);args.expected_user_id=id.replace(/1$/,'2');await assert.rejects(send,/authentication_required/);
 await db.close();console.log('PASS');
})().catch(e=>{console.error(e.message);process.exit(1)});
