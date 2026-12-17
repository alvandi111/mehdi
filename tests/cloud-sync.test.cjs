const fs=require('fs'),assert=require('node:assert/strict');const {webcrypto}=require('crypto');const {JSDOM}=require('../../voice-test-runtime/node_modules/jsdom');const {indexedDB}=require(process.env.CLOUD_FAKE_IDB||'/tmp/peymanyar-cloud-build/node_modules/fake-indexeddb');const w=new JSDOM('<div id="app"></div><div id="toast"></div>',{url:'https://alvandi111.github.io/mehdi/',runScripts:'dangerously'}).window;Object.defineProperty(w,'crypto',{value:{subtle:{digest:(alg,bytes)=>webcrypto.subtle.digest(alg,Buffer.from(new Uint8Array(bytes)))}}});const nativeClone=structuredClone;global.structuredClone=function clone(v){if(v instanceof w.Blob)return v;if(Array.isArray(v))return v.map(clone);if(v&&v.constructor?.name==='Object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,clone(x)]));return nativeClone(v)};w.indexedDB=indexedDB;w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.scrollTo=()=>{};w.confirm=()=>true;w.alert=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){}});
for(const f of ['workspace-engine.js','collaboration-engine.js','command-engine.js','contract-engine.js','receipt-date.js','app.js','portable-backup.js']){const s=w.document.createElement('script');s.textContent=fs.readFileSync(f,'utf8');w.document.body.appendChild(s)}
let uid='user-a',snapshot=null,rpcError=null,rpcCalls=0,queryError=null;const blobs=new Map();const client={auth:{getSession:async()=>({data:{session:{user:{id:uid}}}}),getUser:async()=>({data:{user:{id:uid,email:uid+'@example.com'}}}),onAuthStateChange(fn){client.auth.callback=fn},signOut:async()=>({}),signInWithOtp:async()=>({}),verifyOtp:async()=>({})},from(){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:snapshot?structuredClone(snapshot):null,error:queryError})}},rpc:async(name,arg)=>{rpcCalls++;assert.equal(arg.expected_user_id,uid);if(rpcError)return {error:rpcError};if((snapshot?.revision||0)!==arg.expected_revision)return {error:{message:'revision_conflict'}};snapshot={revision:arg.expected_revision+1,payload:structuredClone(arg.new_payload),files:arg.new_files};return {data:snapshot.revision}},storage:{from(){return {upload:async(p,b)=>{blobs.set(p,b);return {}},download:async(p)=>({data:blobs.get(p)})}}}};w.PeymanyarSupabase={createClient:()=>client};const s=w.document.createElement('script');s.textContent=fs.readFileSync(process.env.CLOUD_ACCOUNT_SOURCE||'cloud-account.js','utf8');w.document.body.appendChild(s);
(async()=>{
await w.PeymanyarCloud.boot();w.PeymanyarCloud.stop();
assert.equal(await w.PeymanyarCloud.sync(),false);
w.eval('db.projects=[{id:1,name:"پروژه گوشی"}];save()');
// Existing empty cloud seed must not prevent explicit phone migration.
const emptyPayload=JSON.parse(w.eval('JSON.stringify(db)'));emptyPayload.projects=[];
snapshot={revision:1,payload:emptyPayload,files:[]};
assert.equal(await w.PeymanyarCloud.pull(),false);assert.equal(w.eval('db.projects.length'),1);
const unboundLocal=JSON.parse(w.eval('JSON.stringify(db)'));snapshot.payload=unboundLocal; snapshot.payload.projects[0].name='سرور دارای اطلاعات';
assert.equal(await w.PeymanyarCloud.push(true),false);assert.equal(rpcCalls,0);
snapshot.payload=emptyPayload;w.confirm=()=>false;assert.equal(await w.PeymanyarCloud.push(true),false);assert.equal(rpcCalls,0);w.confirm=()=>true;
assert.equal(await w.PeymanyarCloud.push(true),true);
const key=w.eval('STORAGE'),base=key+':cloud-baseline';
// A desktop edit arriving at the server is received without a confirmation.
snapshot.payload.projects[0].name='ویرایش دسکتاپ';snapshot.revision++;
w.confirm=()=>{throw Error('automatic sync must not confirm')};
assert.equal(await w.PeymanyarCloud.sync(),true);
assert.equal(w.eval('db.projects[0].name'),'ویرایش دسکتاپ');
// Local phone edit travels back to the same account.
w.eval('db.projects[0].name="ویرایش گوشی";save()');
assert.equal(await w.PeymanyarCloud.sync(),true);
assert.equal(snapshot.payload.projects[0].name,'ویرایش گوشی');
// Active input defers remote updates until editing ends.
const input=w.document.createElement('input');w.document.body.append(input);input.focus();
snapshot.payload.projects[0].name='بعد از ویرایش';snapshot.revision++;
assert.equal(await w.PeymanyarCloud.sync(),false);
assert.equal(w.eval('db.projects[0].name'),'ویرایش گوشی');input.blur();input.remove();
assert.equal(await w.PeymanyarCloud.sync(),true);
assert.equal(w.eval('db.projects[0].name'),'بعد از ویرایش');
// Concurrent edits preserve both copies instead of overwriting either.
w.eval('db.projects[0].name="تغییر محلی";save()');
snapshot.payload.projects[0].name='تغییر دستگاه دوم';snapshot.revision++;
const calls=rpcCalls;
assert.equal(await w.PeymanyarCloud.sync(),false);assert.equal(rpcCalls,calls);
assert.equal(w.eval('db.projects[0].name'),'تغییر محلی');
assert.equal(snapshot.payload.projects[0].name,'تغییر دستگاه دوم');
w.eval("go('settings')");assert.ok(w.document.getElementById('cloudUseDeviceButton'));
const conflictedLocal=w.localStorage.getItem(key),conflictedBinding=w.localStorage.getItem(key+':cloud-binding');
w.confirm=()=>false;assert.equal(await w.cloudUseThisDevice(),false);assert.equal(snapshot.payload.projects[0].name,'تغییر دستگاه دوم');assert.equal(w.localStorage.getItem(key),conflictedLocal);assert.equal(w.localStorage.getItem(key+':cloud-binding'),conflictedBinding);
w.confirm=()=>true;rpcError={message:'revision_conflict'};assert.equal(await w.cloudUseThisDevice(),false);assert.equal(w.localStorage.getItem(key+':cloud-binding'),conflictedBinding);assert.equal(snapshot.payload.projects[0].name,'تغییر دستگاه دوم');rpcError=null;
// Since revision 158 the baseline is in IndexedDB to avoid exhausting localStorage.
async function baselineDB(remove=false){
 const db=await new Promise((ok,fail)=>{const r=indexedDB.open('peymanyar-cloud-baseline-v1',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)});
 try{return await new Promise((ok,fail)=>{
   const tx=db.transaction('snapshots',remove?'readwrite':'readonly'),store=tx.objectStore('snapshots');
   const request=remove?store.delete(base):store.get(base);
   tx.oncomplete=()=>ok(request.result);tx.onabort=()=>fail(tx.error);
 })}finally{db.close()}
}
const chosenRevision=snapshot.revision;assert.equal(await w.cloudUseThisDevice(),true);assert.equal(snapshot.revision,chosenRevision+1);assert.equal(snapshot.payload.projects[0].name,'تغییر محلی');assert.equal(snapshot.payload.projects[0].id,1);assert.equal(snapshot.payload.projects.length,1);assert.equal(await baselineDB(),conflictedLocal);
w.eval('db.projects[0].name="ویرایش پس از انتخاب";save()');assert.equal(await w.PeymanyarCloud.sync(),true);assert.equal(snapshot.payload.projects[0].name,'ویرایش پس از انتخاب');
snapshot.payload.projects[0].name='تغییر دستگاه دوم';snapshot.revision++;
w.confirm=()=>true;assert.equal(await w.PeymanyarCloud.pull(),true);
const authorityCalls=rpcCalls;const previousOwner=w.localStorage.getItem(key+':cloud-owner');w.localStorage.setItem(key+':cloud-owner','other-user');assert.equal(await w.cloudUseThisDevice(),false);assert.equal(rpcCalls,authorityCalls);w.localStorage.setItem(key+':cloud-owner',previousOwner);
// Manual actions show a persistent, dismissible result; background sync stays quiet.
w.eval("go('settings')");await w.cloudSyncNow();assert.ok(w.document.getElementById('cloudFeedback'));assert.equal(w.document.getElementById('cloudFeedbackIcon').textContent,'✓');const feedbackResult=w.document.getElementById('cloudFeedbackText').textContent;await w.PeymanyarCloud.sync();assert.equal(w.document.getElementById('cloudFeedbackText').textContent,feedbackResult);w.document.getElementById('cloudFeedbackOK').click();assert.equal(w.document.getElementById('cloudFeedback'),null);await w.PeymanyarCloud.sync();assert.equal(w.document.getElementById('cloudFeedback'),null);
w.eval('db.projects[0].name="تغيير تجريبي";save()');rpcError={message:'revision_conflict'};await w.cloudUploadPersonal();assert.equal(w.document.getElementById('cloudFeedbackIcon').textContent,'!');assert.match(w.document.getElementById('cloudFeedbackText').textContent,/نسخه/);assert.equal(w.document.getElementById('cloudFeedbackOK').disabled,false);w.closeCloudFeedback();rpcError=null;
const originalRPC=client.rpc;let release,arrived;const gate=new Promise(r=>release=r),started=new Promise(r=>arrived=r);client.rpc=async(...args)=>{arrived();await gate;return originalRPC(...args)};const pendingUpload=w.cloudUploadPersonal();await started;assert.equal(w.document.getElementById('cloudFeedbackOK').disabled,true);assert.ok(w.document.getElementById('cloudFeedbackIcon').classList.contains('is-working'));const rpcBeforeRepeat=rpcCalls;assert.equal(await w.cloudUploadPersonal(),false);assert.equal(rpcCalls,rpcBeforeRepeat);release();assert.equal(await pendingUpload,true);assert.equal(w.document.getElementById('cloudFeedbackOK').disabled,false);client.rpc=originalRPC;w.closeCloudFeedback();w.eval('db.projects[0].name="تغییر دستگاه دوم";save()');await w.PeymanyarCloud.sync();
// Legacy migration survives JSONB key order normalization.
w.localStorage.removeItem(base);await baselineDB(true);
snapshot.payload=Object.fromEntries(Object.entries(snapshot.payload).reverse());
assert.equal(await w.PeymanyarCloud.sync(),true);assert.equal(await baselineDB(),w.localStorage.getItem(key));
// Fresh desktop receives cloud records automatically on login, no confirmation.
const bindingKey=key+':cloud-binding';
w.localStorage.removeItem(bindingKey);w.localStorage.removeItem(base);await baselineDB(true);w.localStorage.removeItem(key+':cloud-owner');
w.eval("db.projects=[];db.people=[];db.transactions=[];db.contracts=[];db.daily=[];db.documents=[];save()");
w.confirm=()=>{throw Error('fresh device should fetch automatically')};
assert.equal(await w.PeymanyarCloud.sync(),true);
assert.equal(w.eval('db.projects[0].name'),'تغییر دستگاه دوم');
assert.equal(w.PeymanyarCloud.getBinding().revision,snapshot.revision);
// Unbound local records are not overwritten by a different server copy.
w.localStorage.removeItem(bindingKey);w.localStorage.removeItem(base);await baselineDB(true);
w.eval('db.projects[0].name="موجود روی گوشی";save()');
assert.equal(await w.PeymanyarCloud.sync(),false);
assert.equal(w.eval('db.projects[0].name'),'موجود روی گوشی');
w.confirm=()=>true;await w.PeymanyarCloud.pull();
// Guard rechecks during async file restoration, before committing local records.
const original=w.eval('JSON.stringify(db)');
let checks=0;
await assert.rejects(w.PeymanyarBackup.restore({format:'peymanyar-portable',version:1,data:snapshot.payload,files:[]},false,()=>{if(++checks===2)throw Error('changed during restore')}));
assert.equal(w.eval('JSON.stringify(db)'),original);
const rs=w.document.createElement('script');rs.textContent=fs.readFileSync('responsive-layout.js','utf8');w.document.body.append(rs);
assert.equal(w.document.querySelectorAll('.desktop-sidebar nav button').length,8);
w.document.querySelector('.desktop-sidebar nav button[onclick="go(\'projects\')"]').click();
assert.equal(w.eval('page'),'projects');assert.equal(w.document.querySelectorAll('.phone-nav').length,1);
w.eval("go('dashboard')");
assert.equal(w.document.querySelector('[data-cloud-login]').textContent,'حساب من');
assert.ok(!w.document.querySelector('.phone-content').textContent.includes('حفظ اطلاعات و انتقال به گوشی'));
assert.equal(w.document.querySelectorAll('.phone-nav button').length,6);
client.auth.getSession=async()=>({data:{session:null}});
await w.PeymanyarCloud.boot();
assert.equal(w.document.querySelector('[data-cloud-login]').textContent,'ورود / Sign In');
w.eval("go('settings')");assert.ok(w.document.getElementById('cloudUploadButton'));assert.ok(w.document.getElementById('cloudUploadButton').textContent.includes('این دستگاه'));assert.equal(await w.cloudUploadPersonal(),false);assert.ok(w.document.getElementById('cloudLoginModal'));w.document.getElementById('cloudLoginModal').remove();w.eval("go('dashboard')");
w.document.querySelector('[data-cloud-login]').click();
assert.ok(w.document.querySelector('#cloudLoginModal #cloudEmail'));
assert.ok(w.document.getElementById('cloudPassword'));
w.openCloudOTP(true);
let sentEmail=null;
client.auth.resetPasswordForEmail=async (email,options)=>{sentEmail={email,options};return {}};
w.document.getElementById('cloudEmail').value='test@example.com';
await w.cloudSendEmail();
assert.equal(sentEmail.email,'test@example.com');
assert.equal(sentEmail.options.redirectTo,'https://alvandi111.github.io/mehdi/');
client.auth.verifyOtp=async()=>({error:{message:'invalid code'}});
w.document.getElementById('cloudCode').value='123456';
await w.cloudVerifyCode();assert.ok(w.document.getElementById('cloudLoginModal'));assert.ok(w.document.getElementById('cloudLoginStatus').textContent.includes('invalid code'));
let verifiedType;client.auth.verifyOtp=async arg=>{verifiedType=arg.type;return {}};client.auth.getSession=async()=>({data:{session:{user:{id:uid}}}});
await w.cloudVerifyCode();assert.equal(w.document.getElementById('cloudLoginModal'),null);
assert.ok(w.document.getElementById('cloudPasswordModal'));assert.equal(verifiedType,'recovery');
let updatedPassword=null,updates=0;
client.auth.updateUser=async arg=>{updatedPassword=arg.password;updates++;return {}};
w.document.getElementById('cloudNewPassword').value='test-password-123';
w.document.getElementById('cloudRepeatPassword').value='mismatch';await w.cloudSetPassword();assert.equal(updates,0);
w.document.getElementById('cloudRepeatPassword').value='test-password-123';await w.cloudSetPassword();assert.equal(updates,1);assert.equal(updatedPassword,'test-password-123');assert.equal(w.document.getElementById('cloudPasswordModal'),null);
assert.ok(!Object.values(w.localStorage).some(x=>String(x).includes('test-password-123')));
client.auth.getSession=async()=>({data:{session:null}});await w.PeymanyarCloud.boot();w.openCloudLogin();
let passwordAttempt=null;
client.auth.signInWithPassword=async arg=>{passwordAttempt=arg;return {error:{message:'Invalid login credentials'}}};
w.document.getElementById('cloudEmail').value='test@example.com';w.document.getElementById('cloudPassword').value='test-password-123';await w.cloudPasswordLogin();assert.ok(w.document.getElementById('cloudLoginModal'));assert.ok(w.document.getElementById('cloudLoginStatus').textContent.includes('صحیح نیست'));
client.auth.signInWithPassword=async arg=>{passwordAttempt=arg;client.auth.getSession=async()=>({data:{session:{user:{id:uid}}}});return {}};
await w.cloudPasswordLogin();assert.equal(passwordAttempt.email,'test@example.com');assert.equal(w.document.getElementById('cloudLoginModal'),null);

w.eval("go('settings')");assert.ok(w.document.getElementById('cloudAccount'));
// Persisted session remains an account in the UI when online verification is unavailable.
const originalGetUser=client.auth.getUser;
client.auth.getSession=async()=>({data:{session:{user:{id:uid,email:'session@example.com'}}}});
client.auth.getUser=async()=>({error:{message:'Failed to fetch'}});
await w.PeymanyarCloud.boot();w.eval("go('dashboard')");
assert.equal(w.document.querySelector('[data-cloud-login]').textContent,'حساب من');
w.document.querySelector('[data-cloud-login]').click();assert.ok(w.document.getElementById('cloudAccountModal').textContent.includes('session@example.com'));
w.openCloudOTP(true);assert.equal(w.document.getElementById('cloudLoginModal'),null);
client.auth.getUser=originalGetUser;
client.auth.callback('TOKEN_REFRESHED',{user:{id:uid,email:'refreshed@example.com'}});
assert.equal(w.document.querySelector('[data-cloud-login]').textContent,'حساب من');
client.auth.signOut=async()=>({error:{message:'network error'}});
assert.equal(await w.cloudSignOut(),false);assert.equal(w.document.querySelector('[data-cloud-login]').textContent,'حساب من');
client.auth.signOut=async()=>{client.auth.callback('SIGNED_OUT',null);client.auth.getSession=async()=>({data:{session:null}});return {}};
const localCopy=w.localStorage.getItem(key),bindingCopy=w.localStorage.getItem(key+':cloud-binding');
await w.cloudSwitchAccount();assert.ok(w.document.getElementById('cloudLoginModal'));assert.equal(w.localStorage.getItem(key),localCopy);assert.equal(w.localStorage.getItem(key+':cloud-binding'),bindingCopy);
assert.equal(w.document.querySelector('[data-cloud-login]').textContent,'ورود / Sign In');
w.document.getElementById('cloudLoginModal').remove();
// Signup stores the password with Supabase and verifies a signup code, never a recovery code.
w.localStorage.removeItem(key+':auth-mail-retry');w.openCloudRegister();
let signupAttempt=null,resendAttempt=null,signupCalls=0;
client.auth.signUp=async arg=>{signupAttempt=arg;signupCalls++;return {data:{session:null}}};
w.document.getElementById('cloudEmail').value='new@example.com';w.document.getElementById('cloudSignupPassword').value='new-password-123';w.document.getElementById('cloudSignupRepeat').value='wrong';
await w.cloudRegister();assert.equal(signupCalls,0);
w.document.getElementById('cloudSignupRepeat').value='new-password-123';await w.cloudRegister();assert.equal(signupCalls,1);assert.equal(signupAttempt.email,'new@example.com');assert.equal(signupAttempt.password,'new-password-123');assert.ok(w.document.getElementById('cloudCode'));assert.equal(w.document.getElementById('cloudSignupPassword'),null);
client.auth.resend=async arg=>{resendAttempt=arg;return {}};
await w.cloudSendEmail();assert.equal(resendAttempt,null);assert.ok(w.document.getElementById('cloudLoginStatus').textContent.includes('ثانیه'));
w.localStorage.removeItem(key+':auth-mail-retry');await w.cloudSendEmail();assert.equal(resendAttempt.type,'signup');
client.auth.verifyOtp=async arg=>{verifiedType=arg.type;return {error:{message:'invalid code'}}};w.document.getElementById('cloudCode').value='۱۲۳۴۵۶';await w.cloudVerifyCode();assert.equal(verifiedType,'signup');
assert.ok(!Object.values(w.localStorage).some(x=>String(x).includes('new-password-123')));
w.localStorage.removeItem(key+':auth-mail-retry');w.openCloudOTP(false);w.document.getElementById('cloudEmail').value='new@example.com';
client.auth.signInWithOtp=async arg=>{assert.equal(arg.options.shouldCreateUser,false);return {error:{code:'over_email_send_rate_limit',status:429,message:'email rate limit exceeded'}}};await w.cloudSendEmail();assert.ok(w.document.getElementById('cloudLoginStatus').textContent.includes('سهمیه'));assert.ok(!w.document.getElementById('cloudLoginStatus').textContent.includes('کمی بعد'));
w.document.getElementById('cloudLoginModal').remove();

console.log('PASS dashboard Sign In, email verification and invalid-code handling, Settings tab, successful login closes modal; bidirectional sync, deferred editing, concurrent conflict preservation, legacy JSONB migration, async restore guard, desktop routes and retained mobile navigation');
w.PeymanyarCloud.stop();w.close();
})().catch(e=>{console.error(e);w.PeymanyarCloud.stop();w.close();process.exitCode=1});
