"""Run from repository root with Playwright, CHROMIUM optional. No external traffic."""
from pathlib import Path
from urllib.parse import urlparse
import os
from playwright.sync_api import sync_playwright
mock="""
const testUser={id:'demo',email:'demo@example.invalid'};
localStorage.setItem('peymanyar-auth',JSON.stringify({user:testUser}));
window.PeymanyarSupabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:{user:testUser}}}),getUser:async()=>({data:{user:testUser}}),onAuthStateChange(){}},
 from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>{await new Promise(r=>setTimeout(r,window.testReadDelay||0));return {data:await readTest()}}}),
 rpc:async(name,args)=>name==='peymanyar_access'?{data:{read:true,write:true,status:'active'}}:name==='peymanyar_patch_ledger'?{error:{code:'PGRST202'}}:(window.savingTest=true,await new Promise(resolve=>setTimeout(resolve,window.testDelay||0)),window.savingTest=false,writeTest(args))
})};
"""
row=None
def write(arg):
 global row
 assert arg['expected_user_id']=='demo'
 if arg['expected_revision']!=(row or {}).get('revision',0):return {'error':{'message':'revision_conflict'}}
 row=dict(revision=arg['expected_revision']+1,payload=arg['new_payload'],files=arg['new_files'])
 return {'data':row['revision']}
def route(r):
 u=urlparse(r.request.url)
 f=Path(u.path.lstrip('/') or 'index.html')
 if u.hostname!='localhost' or not f.resolve().is_relative_to(Path.cwd()):r.abort()
 elif f.name.startswith('supabase-'):r.fulfill(body=mock,content_type='application/javascript')
 elif f.is_file():r.fulfill(path=f)
 else:r.abort()
with sync_playwright() as a:
 b=a.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--disable-gpu'])
 errors=[]
 def device(width):
  p=b.new_page(viewport={'width':width,'height':844},service_workers='block')
  p.route('**/*',route);p.on('pageerror',lambda e: errors.append(str(e)))
  p.expose_function('readTest',lambda:row);p.expose_function('writeTest',write)
  p.add_init_script("localStorage.setItem('peymanyar-auth',JSON.stringify({user:{id:'demo'}}))")
  p.goto('http://localhost/')
  p.wait_for_function("!document.querySelector('#peymanyarIntro') && !document.body.classList.contains('access-checking')")
  print(width,round(p.evaluate('performance.now()')),errors,flush=True)
  return p
 d=device(1440)
 d.evaluate('db.projects.push({name:"آزمایشی",id:1});save()')
 d.wait_for_function("PeymanyarCloud.getBinding()?.revision>=1",timeout=6000)
 m=device(390)
 m.wait_for_function('db.projects.some(x=>x.id===1)',timeout=5000)
 if os.getenv('CONCURRENT_SYNC'):
  # Independent receipts with new categories on two devices, one in the background.
  m.evaluate("PeymanyarCloud.stop();db.categories.push('mobile');db.transactions.push({id:9001,kind:'expense',amount:20,projectId:1,project:'آزمایشی',category:'mobile'});save()")
  d.evaluate("db.categories.push('desktop');db.transactions.push({id:9002,kind:'income',amount:1234,projectId:1,project:'آزمایشی',category:'desktop'});save();Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'))")
  d.wait_for_timeout(1200)
  background=any(t['id']==9002 for t in row['payload']['transactions'])
  print('background',background,flush=True)
  d.evaluate("delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'))")
  d.wait_for_function("PeymanyarCloud.getBinding()?.revision>=2",timeout=6000)
  assert m.evaluate('PeymanyarCloud.sync()'),m.evaluate("PeymanyarCloud.card().match(/.{0,30}اختلاف.{0,100}/)?.[0]")
  assert background
  assert m.evaluate('PeymanyarFunding.projectSummary(1).received')==1234
  assert sorted(t['id'] for t in row['payload']['transactions'])==[9001,9002]
  d.reload()
  d.wait_for_function("db.transactions.some(x=>x.id===9001)",timeout=6000)
  assert d.evaluate('PeymanyarFunding.projectSummary(1).received')==1234
  assert not errors,errors
  print('PASS concurrent categories, background save and project receipt')
  # A third write commits while the desktop's RPC is in flight.
  d.evaluate("window.testDelay=500;db.transactions.push({id:9003,kind:'expense',amount:40,projectId:1});save()")
  d.wait_for_function('window.savingTest===true',timeout=3000)
  row['payload']['transactions'].append(dict(id=9004,kind='income',amount=100,projectId=1))
  row['revision']+=1
  d.wait_for_function('db.transactions.some(x=>x.id===9004)',timeout=3500)
  d.wait_for_function('!window.savingTest && PeymanyarCloud.getBinding()?.revision>=5',timeout=3000)
  assert sorted(t['id'] for t in row['payload']['transactions'])==[9001,9002,9003,9004]
  assert d.evaluate('PeymanyarFunding.projectSummary(1).received')==1334
  assert not errors,errors
  print('PASS racing server write reconciled without manual sync')
  b.close()
  raise SystemExit(0)
 d.evaluate('db.transactions.push({id:42,amount:1234,project:"آزمایشی"});save()')
 d.wait_for_function("PeymanyarCloud.getBinding()?.revision>=2",timeout=6000);assert row['payload']['transactions']
 m.reload()
 m.wait_for_function('db.transactions.some(x=>x.id===42)',timeout=5000)
 print('refresh',round(m.evaluate('performance.now()')),errors,flush=True)
 # A refresh while the other device is still saving must also converge.
 m.evaluate("window.testDelay=850;db.transactions.push({id:43,amount:2345});save()")
 d.reload()
 d.wait_for_function("db.transactions.some(x=>x.id===43)",timeout=5500)
 print('reverse refresh',round(d.evaluate('performance.now()')),flush=True)
 # A save made during an earlier upload should not wait for the next polling interval.
 d.evaluate('window.testDelay=500;db.transactions.push({id:44,amount:99});save()')
 d.wait_for_function('window.savingTest===true',timeout=3000)
 d.evaluate('db.transactions.push({id:45,amount:88});save()')
 d.wait_for_function('PeymanyarCloud.getBinding()?.revision>=5',timeout=4000)
 assert sorted(x['id'] for x in row['payload']['transactions'])==[42,43,44,45]
 m.reload()
 m.wait_for_function('db.transactions.length===4',timeout=4000)
 print('PASS queued writes and both directions without manual cloud actions')
 # Fill the phone's origin, leaving under 100 KiB for an incoming large snapshot.
 m.evaluate('''() => {
   let i=0;
   try{while(i<100)localStorage.setItem('test-fill-'+i++,'x'.repeat(100000))}catch(e){if(e.name!=='QuotaExceededError')throw e}
   localStorage.removeItem('test-fill-'+(i-2));
 }''')
 row['payload']['testNote']='گردش مالی و هزینه پروژه 👷🏾‍♂️ ' * 35000
 row['revision']+=1
 assert m.evaluate('''async()=>{const r=await readTest();try{localStorage.setItem('probe',JSON.stringify(r.payload));return false}catch(e){return e.name==='QuotaExceededError'}}''')
 m.evaluate("go('settings')")
 assert m.evaluate("cloudSyncNow()"),m.evaluate("document.getElementById('cloudFeedbackText')?.textContent")
 assert m.evaluate("localStorage.getItem(STORAGE).startsWith('PY164:gzip:')")
 assert m.evaluate("db.testNote") == row['payload']['testNote']
 m.add_init_script('window.testReadDelay=1200')
 m.reload()
 m.wait_for_timeout(650)
 assert m.locator('#peymanyarIntroMark').is_visible()
 assert m.evaluate("document.getElementById('app').inert")
 m.wait_for_function("!document.getElementById('peymanyarIntro')",timeout=5500)
 assert m.evaluate("db.testNote") == row['payload']['testNote']
 assert m.evaluate("localStorage.getItem('test-fill-0').length") == 100000
 print('PASS quota, manual sync, Persian/emoji roundtrip, branded refresh during server delay')
 assert m.evaluate('''() => {
   const previous=localStorage.getItem(STORAGE);
   const blocks=Array.from({length:10},()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(45000)))));
   try{PeymanyarRecords.setItem(STORAGE,JSON.stringify({blocks}));return false}
   catch(e){return e.name==='QuotaExceededError' && localStorage.getItem(STORAGE)===previous}
 }''')
 print('PASS incompressible oversized write leaves previous records intact')
 assert not errors
 b.close()
