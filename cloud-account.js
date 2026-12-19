/* Personal cloud bridge. Accounts stay isolated; migration is explicit, never automatic. */
(function(){
 const URL='https://egmvpbrqmbbwhkbyvahp.supabase.co',KEY='sb_publishable_QL-cqYgnsjiuuyp6kELUiw_Mob8hLKQ';
 const BIND=STORAGE+':cloud-binding',OWNER=STORAGE+':cloud-owner',BUCKET='peymanyar-private',BASE=STORAGE+':cloud-baseline';
 const BASE_DB='peymanyar-cloud-baseline-v1';
 function baselineStore(mode,value){return new Promise((resolve,reject)=>{if(!('indexedDB' in window))return reject(Error('IndexedDB unavailable'));const request=indexedDB.open(BASE_DB,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('snapshots'))request.result.createObjectStore('snapshots');};request.onerror=()=>reject(request.error||Error('Baseline database open failed'));request.onsuccess=()=>{const db=request.result;let tx;try{tx=db.transaction('snapshots',mode);const store=tx.objectStore('snapshots'),req=mode==='readonly'?store.get(BASE):store.put(value,BASE);req.onerror=()=>reject(req.error||Error('Baseline storage failed'));tx.oncomplete=()=>{db.close();resolve(mode==='readonly'?(req.result??null):true)};tx.onabort=()=>{db.close();reject(tx.error||Error('Baseline aborted'))};tx.onerror=()=>{db.close();reject(tx.error||Error('Baseline transaction failed'));};}catch(e){db.close();reject(e);}};});}
 async function readBaseline(){try{const value=await baselineStore('readonly');if(value!==null)return value;}catch{}const legacy=localStorage.getItem(BASE);if(legacy!==null){try{await baselineStore('readwrite',legacy);try{localStorage.removeItem(BASE);}catch{} }catch{}return legacy;}return null;}
 async function writeBaseline(value){try{await baselineStore('readwrite',value);try{localStorage.removeItem(BASE);}catch{}return true;}catch{return false;}}
 const client=window.PeymanyarSupabase?.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'peymanyar-auth'}});
 let user=null,busy=false,note='ورود حساب برای ذخیرهٔ مرکزی',timer=null,lastJSON='',epoch=0,authPhase='loading',booting=null,volatileBinding=null,volatileOwner=null;
 const getBinding=()=>{if(user&&volatileBinding?.userId===user.id)return volatileBinding;try{return JSON.parse(localStorage.getItem(BIND)||'null')||volatileBinding}catch{return volatileBinding}};
 const fail=e=>{const m=e?.message||String(e);if(noContent(e))return 'مرحلهٔ «'+cloudOperationStage+'» پاسخ خالی داشت. همگام‌سازی تأیید نشد.';return /sync_conflict/.test(m)?'یک مورد در دو دستگاه متفاوت ویرایش شده است؛ هیچ نسخه‌ای حذف نشد. پیش از ادامه، اختلاف این مورد باید بررسی شود.':/revision_conflict/.test(m)?'نسخهٔ سرور در دستگاه دیگری تغییر کرده است. ابتدا پشتیبان کامل بگیر، سپس نسخهٔ سرور را بررسی و بازگردانی کن.':/schema cache|does not exist|PGRST202|PGRST205/.test(m)?'راه‌اندازی دیتابیس هنوز تکمیل نشده است؛ فایل SQL اتصال باید در Supabase اجرا شود.':/Failed to fetch|network|fetch/i.test(m)?'ارتباط با سرور برقرار نشد. اطلاعات در این مرورگر محفوظ است؛ دوباره تلاش کن.':/email.*rate|rate.*limit/i.test(m)?'محدودیت ارسال ایمیل؛ کمی بعد دوباره تلاش کن.':m};
 function status(text){note=text;statusSequence++;updateCloudFeedback(text);document.querySelectorAll('#cloudStatus,#cloudLoginStatus,#cloudAccountStatus').forEach(el=>el.textContent=text);const badge=document.getElementById('cloudBadge');if(badge)badge.textContent=text}

 let feedbackTicket=null,feedbackBusy=false,statusSequence=0;
 function updateCloudFeedback(text){const t=feedbackTicket;if(!t||t.settled)return;const box=document.getElementById('cloudFeedbackText');if(box)box.textContent=text}
 window.closeCloudFeedback=function(){if(feedbackBusy)return;document.getElementById('cloudFeedback')?.remove();feedbackTicket=null};
 async function cloudFeedbackAction(action,title){
  if(feedbackBusy)return false;
  if(busy||checking){toast('عملیات قبلی هنوز در حال انجام است؛ کمی صبر کن.');return false}
  document.getElementById('cloudFeedback')?.remove();
  const ticket={settled:false};feedbackTicket=ticket;feedbackBusy=true;
  document.body.insertAdjacentHTML('beforeend',`<div class="cloud-feedback-overlay" id="cloudFeedback"><section class="cloud-feedback-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cloudFeedbackTitle" aria-describedby="cloudFeedbackText"><div class="cloud-feedback-icon is-working" id="cloudFeedbackIcon" aria-hidden="true">↻</div><h2 id="cloudFeedbackTitle">${esc(title)}</h2><p id="cloudFeedbackText" role="status" aria-live="polite">در حال انجام عملیات؛ لطفاً صبر کن…</p><button class="btn primary" id="cloudFeedbackOK" onclick="closeCloudFeedback()" disabled>در حال انجام…</button></section></div>`);
  const initial=statusSequence;
  let ok=false;
  try{ok=await action()}catch(e){status(fail(e))}
  finally{feedbackBusy=false}
  if(feedbackTicket!==ticket)return ok;
  ticket.settled=true;
  const changed=statusSequence!==initial;
  const message=changed?note:'عملیات لغو شد؛ اطلاعات تغییر نکرد.';
  const box=document.getElementById('cloudFeedbackText'),icon=document.getElementById('cloudFeedbackIcon'),button=document.getElementById('cloudFeedbackOK');
  if(box)box.textContent=message;
  if(icon){icon.textContent=ok?'✓':changed?'!':'—';icon.className='cloud-feedback-icon '+(ok?'is-success':changed?'is-error':'is-cancelled')}
  const heading=document.getElementById('cloudFeedbackTitle');if(heading)heading.textContent=ok?'عملیات موفق بود':changed?'عملیات کامل نشد':'عملیات لغو شد';
  if(button){button.disabled=false;button.textContent='باشه';button.focus()}
  document.getElementById('cloudFeedback')?.addEventListener('click',event=>{if(event.target.id==='cloudFeedback')closeCloudFeedback()});
  return ok;
 }
 const feedbackStyle=document.createElement('style');
 feedbackStyle.textContent='.cloud-feedback-overlay{position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(12,35,29,.62);direction:rtl}.cloud-feedback-dialog{width:100%;max-width:500px;max-height:85dvh;overflow:auto;background:#fffdf8;border-radius:24px;padding:28px 22px;box-shadow:0 18px 70px #0005;text-align:center}.cloud-feedback-dialog h2{font-size:23px;margin:14px 0;color:#17362f}.cloud-feedback-dialog p{font-size:18px;font-weight:600;line-height:1.9;white-space:pre-wrap;overflow-wrap:anywhere;margin:16px 0 24px}.cloud-feedback-dialog button{width:100%;min-height:52px;font-size:18px}.cloud-feedback-icon{width:64px;height:64px;margin:auto;border-radius:50%;display:grid;place-items:center;font-size:36px;font-weight:700;background:#e8f2ed;color:#17362f}.cloud-feedback-icon.is-working{animation:cloud-feedback-spin 1.2s linear infinite}.cloud-feedback-icon.is-error{background:#fff0da;color:#955c0b}.cloud-feedback-icon.is-cancelled{background:#eee;color:#666}@keyframes cloud-feedback-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.cloud-feedback-icon.is-working{animation:none}}';
 document.head.append(feedbackStyle);

 function card(){const binding=getBinding(),active=user&&binding?.userId===user.id;return `<section class="card" id="cloudAccount" style="margin-bottom:16px"><h3>حساب و ذخیرهٔ مرکزی</h3><details style="margin-bottom:12px"><summary>راه‌اندازی اولیهٔ اتصال</summary><p>فایل راه‌اندازی را در SQL Editor پروژهٔ Supabase اجرا کن؛ سپس وارد حساب شو.</p><button class="btn" onclick="openCloudSetup()">نمایش کد راه‌اندازی</button><button class="btn" onclick="openCloudOTPSetup()">راه‌اندازی کد ایمیل</button></details><p id="cloudStatus" role="status" style="line-height:1.9">${esc(note)}</p><button class="btn primary" id="cloudUploadButton" onclick="cloudUploadPersonal()" ${busy?'disabled':''}>ذخیرهٔ اطلاعات این دستگاه در حساب</button><p class="muted">این دکمه را در همان گوشی یا مرورگری بزن که پروژه‌ها و پرداخت‌هایت در آن دیده می‌شوند. برای انتقال، باید وارد حساب خودت باشی.</p>${!client?'<p>کتابخانهٔ اتصال بارگذاری نشده است؛ صفحه را تازه‌سازی کن.</p>':!user?`<p>برای دسترسی به دفتر خودت روی گوشی و دسکتاپ، با ایمیل تأییدشده وارد شو.</p><button class="btn primary" onclick="openCloudLogin()">ورود / Sign In</button>`:`<p dir="ltr">${esc(user.email||'')}</p><p>${active?'همگام‌سازی گوشی و دسکتاپ فعال است؛ تغییرات دستگاه دیگر هر ۱۵ ثانیه بررسی می‌شود.':'اتصال اولیه در حال بررسی است؛ اطلاعات ذخیره‌شدهٔ حساب روی دستگاه خالی خودکار دریافت می‌شود.'}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" onclick="cloudRestorePersonal()" ${busy?'disabled':''}>دریافت اطلاعات از حساب</button><button class="btn" onclick="cloudSyncNow()">همگام‌سازی اکنون</button><button class="btn" id="cloudUseDeviceButton" onclick="cloudUseThisDevice()" ${busy?'disabled':''}>نسخهٔ این دستگاه را اصلی کن</button><button class="btn" onclick="openCloudPassword()">تعیین رمز عبور</button><button class="btn" onclick="cloudSignOut()">خروج حساب</button><button class="btn" onclick="cloudSwitchAccount()">ورود با ایمیل دیگر</button></div>`}<p style="font-size:13px;line-height:1.9">این مرحله دفتر خصوصی هر حساب است؛ اشتراک دفتر بین همکاران هنوز فعال نیست. فایل رسیدها خصوصی ذخیره می‌شوند. تا پیام موفقیت سرور نمایش داده نشود، پشتیبان محلی را نگه دار.</p></section>`}
 function accountLabel(){return authPhase==='loading'?'بررسی حساب…':user?'حساب من':'ورود / Sign In'}
 function refresh(){status(note);document.querySelectorAll('[data-cloud-login]').forEach(el=>{el.textContent=accountLabel();el.disabled=authPhase==='loading';el.setAttribute('onclick',user?'openCloudAccountMenu()':'openCloudLogin()');el.setAttribute('aria-label',user?'حساب من، خروج و تغییر حساب':'ورود به حساب')})}
 function sessionUI(session){const next=session?.user||null;if(window.PeymanyarInitialUser!==undefined&&(next?.id||null)!==window.PeymanyarInitialUser){document.body.classList.add('access-checking');location.reload();return;}if(next?.id!==user?.id){epoch++;volatileBinding=null;volatileOwner=null;}user=next;authPhase=next?'signed-in':'signed-out';if(next)document.getElementById('cloudLoginModal')?.remove();else{document.getElementById('cloudAccountModal')?.remove();document.getElementById('cloudPasswordModal')?.remove()}refresh()}
 window.openCloudAccountMenu=function(){if(!user)return openCloudLogin();document.getElementById('cloudAccountModal')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="modal" id="cloudAccountModal"><div class="dialog cloud-login-dialog" role="dialog" aria-modal="true" aria-labelledby="cloudAccountTitle"><div class="dialog-head"><h2 id="cloudAccountTitle">حساب من</h2><button class="close" aria-label="بستن" onclick="document.getElementById('cloudAccountModal').remove()">×</button></div><p>وارد این حساب شده‌ای:</p><p id="cloudAccountStatus" role="status"></p><p dir="ltr">${esc(user.email||'')}</p><div style="display:grid;gap:12px"><button class="btn" onclick="document.getElementById('cloudAccountModal').remove();go('settings')">تنظیمات و پشتیبان</button><button class="btn" onclick="document.getElementById('cloudAccountModal').remove();openCloudPassword()">تعیین یا تغییر رمز</button><button class="btn" onclick="cloudSignOut()">خروج از حساب</button><button class="btn" onclick="cloudSwitchAccount()">خروج و ورود با ایمیل دیگر</button></div><p class="muted">برای استفاده از همین حساب، نیازی به دریافت کد یا ورود دوباره نیست.</p></div></div>`)};
 window.cloudSwitchAccount=async function(){if(await cloudSignOut())openCloudLogin()};
 let authBusy=false,passwordAfterOTP=false,requestedEmail='',otpType='email';
 function authNote(text){status(text);const el=document.getElementById('cloudPasswordStatus');if(el)el.textContent=text}
 function authModal(body){document.getElementById('cloudLoginModal')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="modal" id="cloudLoginModal"><div class="dialog cloud-login-dialog" role="dialog" aria-modal="true" aria-labelledby="cloudLoginTitle"><div class="dialog-head"><h2 id="cloudLoginTitle">ورود به پیمان‌یار</h2><button class="close" aria-label="بستن" onclick="document.getElementById('cloudLoginModal').remove()">×</button></div>${body}<p id="cloudLoginStatus" role="status" aria-live="polite"></p></div></div>`)}
 window.openCloudLogin=async function(){if(authPhase==='loading')await boot();if(user){openCloudAccountMenu();return}passwordAfterOTP=false;authModal(`<form onsubmit="event.preventDefault();cloudPasswordLogin()"><label for="cloudEmail">ایمیل</label><input id="cloudEmail" type="email" dir="ltr" autocomplete="username" required placeholder="name@example.com"><label for="cloudPassword">رمز عبور</label><input id="cloudPassword" type="password" autocomplete="current-password" required><button class="btn primary" type="submit">ورود</button></form><button class="btn" onclick="openCloudRegister()">ثبت‌نام حساب جدید</button><button class="btn" onclick="openCloudOTP(true)">فراموشی رمز عبور</button><button class="btn" onclick="openCloudOTP(false)">ورود با کد ایمیل</button><p class="muted">با همان ایمیل وارد شو تا دفتر ذخیره‌شدهٔ خودت روی گوشی و دسکتاپ دریافت شود.</p>`);document.getElementById('cloudEmail').focus()};
 window.openCloudOTP=function(setPassword=true){if(user)return openCloudAccountMenu();const email=document.getElementById('cloudEmail')?.value.trim()||requestedEmail;passwordAfterOTP=setPassword;otpType=setPassword?'recovery':'email';authModal(`<p>${setPassword?'ایمیل حساب فعلی را بنویس؛ کد بازیابی را وارد کن و رمز جدید تعیین کن.':'کد تأیید ایمیل را اینجا وارد کن.'}</p><form onsubmit="event.preventDefault();cloudSendEmail()"><label for="cloudEmail">ایمیل</label><input id="cloudEmail" type="email" dir="ltr" autocomplete="email" required value="${esc(email)}"><button class="btn primary" data-auth-mail type="submit">ارسال کد تأیید</button></form><form onsubmit="event.preventDefault();cloudVerifyCode()"><label for="cloudCode">کد ۶ رقمی ایمیل</label><input id="cloudCode" dir="ltr" inputmode="numeric" autocomplete="one-time-code" required maxlength="10"><button class="btn primary" type="submit">تأیید کد</button></form><p class="muted">آخرین کد دریافتی را بنویس؛ نیازی به باز کردن لینک نیست.</p>`)};
 const MAIL_WAIT=STORAGE+':auth-mail-retry';
 function emailError(e){if(e?.code==='auth_request_timeout'||/auth_request_timeout/.test(e?.message||''))return 'پاسخ ثبت‌نام در مهلت ۳۰ ثانیه دریافت نشد. ممکن است درخواست به سرور رسیده باشد؛ ایمیل و پوشهٔ Spam را بررسی کن. اگر کدی نیامد، پس از بررسی اتصال دوباره تلاش کن.';if(/Error sending confirmation email/i.test(e?.message||''))return 'سرور نتوانست ایمیل تأیید را ارسال کند. تنظیمات سرویس ایمیل باید توسط مدیر بررسی شود؛ رمز انتخابی تو علت این خطا نیست.';if(e?.code==='over_email_send_rate_limit'||/email.*rate.*limit/i.test(e?.message||''))return 'سهمیهٔ ارسال ایمیل سرور تمام شده است. تکرار درخواست مشکل را حل نمی‌کند؛ تنظیمات سرویس ایمیل و سهمیهٔ ارسال باید در Supabase بررسی شود.';if(e?.status===429||/rate.*limit/i.test(e?.message||''))return 'سرور درخواست‌های بیش از حد دریافت کرده است؛ بعداً دوباره تلاش کن.';return fail(e)}
 function mailAllowed(){const seconds=Math.ceil((Number(localStorage.getItem(MAIL_WAIT)||0)-Date.now())/1000);if(seconds>0){authNote('برای درخواست دوباره '+fa(seconds)+' ثانیه صبر کن.');return false}return true}
 function mailWait(){localStorage.setItem(MAIL_WAIT,String(Date.now()+60000))}
 window.openCloudRegister=function(){if(user)return openCloudAccountMenu();const email=document.getElementById('cloudEmail')?.value.trim()||'';authModal(`<p>حساب جدید بساز؛ بعد از تأیید ایمیل، با همین ایمیل و رمز روی گوشی و دسکتاپ وارد شو.</p><form onsubmit="event.preventDefault();cloudRegister()"><label for="cloudEmail">ایمیل</label><input id="cloudEmail" type="email" dir="ltr" autocomplete="email" required value="${esc(email)}"><label for="cloudSignupPassword">رمز عبور؛ حداقل ۸ نویسه</label><input id="cloudSignupPassword" type="password" autocomplete="new-password" minlength="8" required><label for="cloudSignupRepeat">تکرار رمز</label><input id="cloudSignupRepeat" type="password" autocomplete="new-password" minlength="8" required><button class="btn primary" data-auth-mail type="submit">ثبت‌نام و ارسال کد تأیید</button></form><button class="btn" onclick="openCloudLogin()">حساب دارم؛ ورود</button>`)};
 function signupCodeForm(email){passwordAfterOTP=false;otpType='signup';requestedEmail=email;authModal(`<p>کد تأیید ثبت‌نام را از ایمیل در این فرم وارد کن.</p><label for="cloudEmail">ایمیل</label><input id="cloudEmail" type="email" dir="ltr" value="${esc(email)}" readonly><form onsubmit="event.preventDefault();cloudVerifyCode()"><label for="cloudCode">کد ایمیل</label><input id="cloudCode" dir="ltr" inputmode="numeric" autocomplete="one-time-code" required maxlength="10"><button class="btn primary" type="submit">تأیید و ورود</button></form><button class="btn" data-auth-mail onclick="cloudSendEmail()">ارسال مجدد کد ثبت‌نام</button>`)}
 async function signupRequest(payload){
  let timeout;
  try{return await Promise.race([client.auth.signUp(payload),new Promise((_,reject)=>{timeout=setTimeout(()=>{const e=Error('auth_request_timeout');e.code='auth_request_timeout';reject(e)},30000)})])}
  finally{clearTimeout(timeout)}
 }
 function signupBusy(value){authBusy=value;const button=document.querySelector('#cloudLoginModal button[data-auth-mail]');if(button&&document.getElementById('cloudSignupPassword')){button.disabled=value;button.textContent=value?'در حال ثبت‌نام…':'ثبت‌نام و ارسال کد تأیید'}}
 window.cloudRegister=async function(){if(!client||authBusy)return;if(user)return openCloudAccountMenu();const email=document.getElementById('cloudEmail')?.value.trim(),password=document.getElementById('cloudSignupPassword')?.value,repeat=document.getElementById('cloudSignupRepeat')?.value;if(!email||!/^\S+@\S+\.\S+$/.test(email))return authNote('ایمیل معتبر بنویس.');if(!password||password.length<8)return authNote('رمز حداقل ۸ نویسه داشته باشد.');if(password!==repeat)return authNote('تکرار رمز یکسان نیست.');if(!mailAllowed())return;signupBusy(true);try{authNote('در حال ثبت‌نام…');const {data,error}=await signupRequest({email,password,options:{emailRedirectTo:'https://alvandi111.github.io/mehdi/'}});if(error)throw error;mailWait();if(data?.session){await boot()}else{signupCodeForm(email);authNote('درخواست ثبت‌نام پذیرفته شد. اگر این ایمیل از قبل حساب دارد، از ورود یا فراموشی رمز استفاده کن.')}}catch(e){authNote(emailError(e))}finally{signupBusy(false)}};

 window.openCloudPassword=function(){if(!user)return openCloudOTP(true);document.getElementById('cloudPasswordModal')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="modal" id="cloudPasswordModal"><div class="dialog cloud-login-dialog" role="dialog" aria-modal="true" aria-labelledby="cloudPasswordTitle"><div class="dialog-head"><h2 id="cloudPasswordTitle">تعیین رمز عبور</h2><button class="close" aria-label="بستن" onclick="document.getElementById('cloudPasswordModal').remove()">×</button></div><p dir="ltr">${esc(user.email||'')}</p><form onsubmit="event.preventDefault();cloudSetPassword()"><label for="cloudNewPassword">رمز جدید؛ حداقل ۸ نویسه</label><input id="cloudNewPassword" type="password" autocomplete="new-password" minlength="8" required><label for="cloudRepeatPassword">تکرار رمز</label><input id="cloudRepeatPassword" type="password" autocomplete="new-password" minlength="8" required><button class="btn primary" type="submit">ذخیرهٔ رمز</button></form><p id="cloudPasswordStatus" role="status" aria-live="polite"></p></div></div>`)};
 window.cloudPasswordLogin=async function(){if(!client||authBusy)return;const email=document.getElementById('cloudEmail')?.value.trim(),password=document.getElementById('cloudPassword')?.value;if(!email||!/^\S+@\S+\.\S+$/.test(email)||!password)return authNote('ایمیل و رمز را وارد کن.');authBusy=true;try{authNote('در حال ورود…');const {error}=await client.auth.signInWithPassword({email,password});if(error)throw error;await boot()}catch(e){authNote(/invalid.*credentials/i.test(e.message||'')?'ایمیل یا رمز صحیح نیست. برای حساب جدید «ثبت‌نام» و برای حساب فعلی «فراموشی رمز عبور» را بزن.':fail(e))}finally{authBusy=false}};
 window.cloudSetPassword=async function(){if(!client||authBusy)return;const password=document.getElementById('cloudNewPassword')?.value,repeat=document.getElementById('cloudRepeatPassword')?.value;if(!password||password.length<8)return authNote('رمز حداقل ۸ نویسه داشته باشد.');if(password!==repeat)return authNote('تکرار رمز با رمز جدید یکسان نیست.');authBusy=true;try{await identity();const {error}=await client.auth.updateUser({password});if(error)throw error;document.getElementById('cloudPasswordModal')?.remove();status('رمز ذخیره شد؛ از این پس با ایمیل و رمز وارد شو.');refresh();toast('رمز عبور ذخیره شد')}catch(e){authNote(fail(e))}finally{authBusy=false}};
 window.openCloudOTPSetup=async function(){try{const r=await fetch('./supabase/email-otp.html');if(!r.ok)throw Error('قالب ایمیل دریافت نشد');const html=await r.text();document.getElementById('cloudOTPSetup')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="modal" id="cloudOTPSetup"><div class="dialog cloud-login-dialog"><div class="dialog-head"><h2>راه‌اندازی ارسال کد ایمیل</h2><button class="close" onclick="document.getElementById('cloudOTPSetup').remove()">×</button></div><p>مالک برنامه ابتدا SMTP اختصاصی و سهمیهٔ ایمیل را در Authentication ← Email تنظیم کند؛ سپس این قالب را ذخیره کند. در Supabase، بخش Authentication ← Email Templates، متن قالب Confirm Signup، Reset Password و Magic Link را با این کد جایگزین و ذخیره کن. کاربران این تنظیم را انجام نمی‌دهند.</p><a class="btn" href="https://supabase.com/dashboard/project/egmvpbrqmbbwhkbyvahp/auth/templates" target="_blank" rel="noopener">باز کردن قالب‌های ایمیل</a><textarea id="cloudOTPTemplate" readonly dir="ltr" style="width:100%;height:180px">${esc(html)}</textarea><button class="btn" onclick="copyCloudOTPTemplate()">کپی قالب</button></div></div>`)}catch(e){authNote(fail(e))}};
 window.copyCloudOTPTemplate=async function(){const field=document.getElementById('cloudOTPTemplate');try{await navigator.clipboard.writeText(field.value);toast('قالب کپی شد')}catch{field.focus();field.select();toast('متن انتخاب شد؛ Copy را بزن')}};

 async function identity(){cloudOperationStage='تأیید حساب';if(!client)throw Error('کتابخانهٔ اتصال در دسترس نیست');const {data,error}=await client.auth.getUser();if(error||!data.user)throw error||Error('ابتدا وارد حساب شو');if(user?.id!==data.user.id)epoch++;user=data.user;return data.user}
 async function remote(id,columns="revision,payload,files,updated_at"){cloudOperationStage='خواندن اطلاعات حساب';const {data,error}=await client.from('peymanyar_personal_snapshots').select(columns).eq('user_id',id).maybeSingle();if(error)throw error;return data}
 function readBytes(blob){
  return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(reader.error);
   reader.onabort=()=>reject(Error('خواندن فایل متوقف شد'));
   reader.readAsArrayBuffer(blob);
  });
 }
 async function digest(bytes){
  const value=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(value)].map(x=>x.toString(16).padStart(2,'0')).join('');
 }
 async function hash(blob){return digest(await readBytes(blob))}
 const noContent=e=>/no content provided/i.test(e?.message||String(e));
 async function uploadBytes(path,bytes,type,token){
  const store=client.storage.from(BUCKET);
  const contentType=type||'application/octet-stream';
  const options={contentType,upsert:false};
  const source=bytes instanceof ArrayBuffer?new Uint8Array(bytes):new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(!source.byteLength)throw Error('فایل پیوست خالی است و ارسال نشد.');
  // Use fresh Blob/FormData bodies for every attempt. Safari can send a detached
  // ArrayBuffer from IndexedDB as an empty request body in some storage uploads.
  const bodies=[
   ()=>new Blob([source.slice()],{type:contentType}),
   ()=>{const form=new FormData();form.append('cacheControl','3600');form.append('',new Blob([source.slice()],{type:contentType}));return form},
   ()=>new File([source.slice()],'attachment.bin',{type:contentType})
  ];
  let lastError=null;
  for(let attempt=0;attempt<bodies.length;attempt++){
   if(token!==epoch)throw Error('حساب هنگام ارسال تغییر کرد');
   try{
    const body=bodies[attempt]();
    const {error}=await store.upload(path,body,options);
    if(error)throw error;
    return;
   }catch(e){
    lastError=e;
    if(/already exists|Duplicate|409/i.test(e?.message||'')||Number(e?.statusCode)===409){
     const result=await store.download(path);
     if(!result.error&&result.data?.size===source.byteLength&&path.endsWith('/'+await hash(result.data)))return;
     throw Error('محتوای فایل موجود روی سرور تأیید نشد؛ اطلاعات محلی حفظ شده است.');
    }
    if(!noContent(e)||attempt===bodies.length-1)break;
   }
  }
  if(noContent(lastError))throw Error('سرور پس از سه روش ارسال، محتوای پیوست را دریافت نکرد. اطلاعات محلی حفظ شده است؛ ذخیرهٔ حساب تأیید نشد.');
  throw lastError||Error('ارسال پیوست ناموفق بود.');
 }
 function hasReference(value,id){
  if(value===null||value===undefined)return false;
  if(typeof value!=='object')return String(value)===String(id);
  return Object.values(value).some(v=>hasReference(v,id));
 }
 function blobOf(r){return new Blob([Uint8Array.from(atob(r.data),c=>c.charCodeAt(0))],{type:r.type||'application/octet-stream'})}
 function encode(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})}
 const recordCollections=['projects','people','transactions','contracts','daily','documents'];
 function emptyRecords(data){return !!data&&recordCollections.every(k=>Array.isArray(data[k])&&data[k].length===0)}
 function emptySnapshot(row){return !!row&&emptyRecords(row.payload)&&Array.isArray(row.files)&&row.files.length===0}
 async function push(confirmed=false,replaceRemote=false,checked=null){if(busy)return false;busy=true;let token;try{const u=await identity();token=epoch;let owner=null;try{owner=localStorage.getItem(OWNER)}catch{}owner=owner||volatileOwner;if(owner&&owner!==u.id)throw Error('اطلاعات این مرورگر متعلق به حساب دیگری است. برای این حساب ابتدا «دریافت اطلاعات از حساب» را انجام بده.');const binding=getBinding();if(!confirmed&&binding?.userId!==u.id)return false;
 if(checked && (checked.id!==u.id || checked.token!==epoch))return false;
 const existing=checked?checked.row:await remote(u.id);let expected=binding?.userId===u.id?Number(binding.revision):0;const seedEmpty=confirmed&&binding?.userId!==u.id&&emptySnapshot(existing)&&!emptyRecords(db);if(seedEmpty){if(!confirm('نسخهٔ حساب خالی است. اطلاعات و فایل‌های موجود این گوشی در حساب ذخیره شود؟'))return false;expected=Number(existing.revision)}if(replaceRemote){
 if(!confirmed)throw Error('جایگزینی نسخهٔ حساب فقط با انتخاب صریح انجام می‌شود.');
 if(emptyRecords(db)&&!emptyRecords(existing?.payload))throw Error('اطلاعات این دستگاه خالی است؛ جایگزینی حساب متوقف شد.');
 const message='اطلاعات همین دستگاه نسخهٔ اصلی حساب شود؟\n\nنسخهٔ فعلی حساب جایگزین می‌شود و اطلاعات دو دستگاه ادغام نمی‌شوند.\n'+db.projects.length+' پروژه، '+db.transactions.length+' تراکنش و '+db.daily.length+' گزارش از این دستگاه منتقل می‌شود.\n\nپشتیبان کامل این دستگاه را گرفته‌ای و این نسخه را انتخاب می‌کنی؟';
 if(!confirm(message))return false;
 expected=Number(existing?.revision||0);
}else if(Number(existing?.revision||0)!==expected)throw Error('revision_conflict');if(confirmed&&!replaceRemote&&!binding&&!seedEmpty&&!confirm('اطلاعات و فایل‌های این مرورگر به حساب خودت در Supabase منتقل شود؟'))return false;
 status('در حال ذخیرهٔ اطلاعات و فایل‌ها…');const remoteFiles=replaceRemote?[]:(existing?.files||[]).filter(f=>typeof f.path==='string'&&f.path.startsWith(u.id+'/'));
 const pack=await PeymanyarBackup.pack({rawBlobs:true,remoteFiles});if(pack.missingFiles.length)throw Error('این فایل‌ها در مرورگر پیدا نشدند؛ انتقال کامل انجام نشد: '+pack.missingFiles.join('، '));const manifest=[],known=new Set((existing?.files||[]).map(r=>r.path));
 for(const r of pack.files){
  const name=String(r.name||r.id).slice(0,100);
  const blob=r.blob||blobOf(r);
  cloudOperationStage='خواندن پیوست «'+name+'»';
  if(blob.size===0){
   // An empty local copy must never replace a remote attachment.
   if(remoteFiles.some(f=>String(f.id)===String(r.id)))continue;
   if(!hasReference(pack.data,r.id))continue;
   throw Error('پیوست «'+name+'» خالی است. اصل فایل را دوباره پیوست کن. ذخیره در حساب تأیید نشد.');
  }
  if(blob.size>52428800)throw Error('اندازهٔ فایل بیش از ۵۰ مگابایت است: '+name);
  let path;
  try{
   const bytes=await readBytes(blob);
   if(!bytes?.byteLength||bytes.byteLength!==blob.size)throw Error('فایل کامل خوانده نشد');
   path=u.id+'/'+await digest(bytes);
   if(!known.has(path)){
    cloudOperationStage='ارسال پیوست «'+name+'»';
    await uploadBytes(path,bytes,r.type||blob.type,token);
    known.add(path);
   }
  }catch(e){
   const reason=noContent(e)?'سرور محتوای فایل را دریافت نکرد. اصل فایل را بررسی کن.':fail(e);
   throw Error(cloudOperationStage+' ناموفق بود. '+reason);
  }
  manifest.push({id:r.id,name:r.name,type:r.type,path});
 }
 // A second device may have the records before it has downloaded every attachment.
 const present=new Set(manifest.map(f=>String(f.id)));
 for(const f of remoteFiles)if(!present.has(String(f.id)))manifest.push(f);
 if(token!==epoch)throw Error('حساب هنگام ذخیره تغییر کرده است.');cloudOperationStage='ثبت اطلاعات اصلی روی سرور';const args={expected_user_id:u.id,expected_revision:expected,new_payload:pack.data,new_files:manifest};
 const {data,error}=window.PeymanyarDelta&&checked?.baseline
  ?await window.PeymanyarDelta.send(client,args,checked.baseline,existing?.files)
  :await client.rpc('peymanyar_save_personal_snapshot',args);if(error)throw error;
 if(token!==epoch)return false;
 if(!Number.isSafeInteger(Number(data))||Number(data)!==expected+1)throw Error('سرور شماره نسخهٔ جدید را تأیید نکرد. وضعیت حساب دوباره بررسی می‌شود.');
 const confirmedBinding={userId:u.id,revision:Number(data)};volatileBinding=confirmedBinding;volatileOwner=u.id;let localStateSaved=true;try{localStorage.setItem(BIND,JSON.stringify(confirmedBinding));localStorage.setItem(OWNER,u.id);volatileBinding=null}catch{localStateSaved=false}lastJSON=JSON.stringify(pack.data);const baselineSaved=await writeBaseline(lastJSON);
 if(lastJSON===(window.PeymanyarRecords||localStorage).getItem(STORAGE)){pendingSaveFor=null;retryRace=false}
 status('سرور ذخیره را تأیید کرد • '+new Date().toLocaleTimeString('fa-IR')+(!localStateSaved?'؛ ثبت وضعیت همگام‌سازی در این مرورگر انجام نشد.':'')+(!baselineSaved?'؛ مبنای همگام‌سازی نیاز به بازسازی دارد.':''));return true
 }catch(e){
  // If another device won the write race, re-read once and use normal three-way merge.
  if(!stopped&&!document.getElementById('cloudFeedback')&&!confirmed&&retryRace&&token===epoch&&/revision_conflict/.test(e?.message||'')){
   retryRace=false;queued=true;status('ثبت هم‌زمان در دستگاه دیگر شناسایی شد؛ در حال بررسی مجدد…');
  }else status(fail(e));
  return false
 }finally{busy=false;refresh();drain()}}
 async function pull(automatic=false,expectedLocal,expectedUser,checkedRow){if(busy)return false;busy=true;try{const u=await identity(),token=epoch,localBefore=(window.PeymanyarRecords||localStorage).getItem(STORAGE);if(automatic&&((expectedLocal!==undefined&&localBefore!==expectedLocal)||(expectedUser&&u.id!==expectedUser)))throw Error('اطلاعات یا حساب هنگام دریافت تغییر کرد؛ تغییرات محلی حفظ شد.');const row=checkedRow||await remote(u.id);if(!row||!row.revision)throw Error('این حساب هنوز اطلاعاتی در سرور ندارد.');PeymanyarBackup.validate(row.payload);if(emptyRecords(row.payload)&&!emptyRecords(db))throw Error('نسخهٔ حساب خالی است؛ دریافت متوقف شد تا اطلاعات این دستگاه حفظ شود. برای انتقال اطلاعات این دستگاه، دکمهٔ ذخیره در حساب را بزن.');if(!automatic&&!confirm(`نسخهٔ سرور شامل ${fa(row.payload.projects.length)} پروژه و ${fa(row.payload.transactions.length)} تراکنش است. اطلاعات اصلی فعلی این مرورگر جایگزین می‌شود؛ ابتدا پشتیبان کامل گرفته‌ای؟ پیوست‌ها پس از آن جداگانه دریافت می‌شوند.`))return false;
if(token!==epoch||(window.PeymanyarRecords||localStorage).getItem(STORAGE)!==localBefore)throw Error('هنگام دریافت، اطلاعات محلی تغییر کرد؛ دریافت متوقف شد و تغییراتت حفظ شد.');if(automatic&&editing())return false;
status('در حال دریافت اطلاعات اصلی از سرور…');
if(!automatic||!localBefore||canonical(JSON.parse(localBefore))!==canonical(row.payload))await PeymanyarBackup.restore({format:'peymanyar-portable',version:1,data:row.payload,files:[]},false,()=>{if(token!==epoch||(window.PeymanyarRecords||localStorage).getItem(STORAGE)!==localBefore||(automatic&&editing()))throw Error('هنگام دریافت، ویرایش یا حساب تغییر کرد؛ اطلاعات محلی حفظ شد.')},{preserveExistingFiles:true,background:automatic});
volatileBinding={userId:u.id,revision:Number(row.revision)};volatileOwner=u.id;
localStorage.setItem(BIND,JSON.stringify(volatileBinding));localStorage.setItem(OWNER,u.id);volatileBinding=null;
lastJSON=(window.PeymanyarRecords||localStorage).getItem(STORAGE);await writeBaseline(lastJSON);window.peymanyarInitialSyncDone?.();
if(!row.files?.length){status('اطلاعات حساب به‌روز شد • '+new Date().toLocaleTimeString('fa-IR'));return true}
status('اطلاعات اصلی دریافت شد؛ در حال دریافت پیوست‌ها…');
const manifest=row.files||[],files=new Array(manifest.length),localPack=await PeymanyarBackup.pack({rawBlobs:true}),localFiles=new Map((localPack.files||[]).map(f=>[String(f.id),f]));let completed=0,downloadedCount=0,cursor=0,failed=[];
const worker=async()=>{while(true){const index=cursor++;if(index>=manifest.length)return;const f=manifest[index];try{if(typeof f.path!=='string'||!f.path.startsWith(u.id+'/'))throw Error('مسیر فایل معتبر نیست.');const localFile=localFiles.get(String(f.id));if(localFile&&u.id+'/'+await hash(localFile.blob||blobOf(localFile))===f.path){completed++;status('اطلاعات اصلی آماده است؛ بررسی پیوست‌ها '+fa(completed)+' از '+fa(manifest.length));continue}cloudOperationStage='دریافت پیوست از فضای ابری';let downloaded=null,lastError=null;for(let attempt=0;attempt<3;attempt++){try{const result=await client.storage.from(BUCKET).download(f.path);if(result.error)throw result.error;downloaded=result.data;break}catch(error){lastError=error;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,700*(attempt+1)))}}if(!downloaded)throw lastError||Error('دانلود ناموفق');files[index]={...f,data:await encode(downloaded)};downloadedCount++;completed++;status('اطلاعات اصلی آماده است؛ دریافت پیوست‌ها '+fa(completed)+' از '+fa(manifest.length))}catch(error){failed.push(f.name||f.id);completed++;status('اطلاعات اصلی آماده است؛ پیوست‌های بررسی‌شده '+fa(completed)+' از '+fa(manifest.length))}}};
await Promise.all(Array.from({length:Math.min(3,manifest.length)},()=>worker()));
if(token!==epoch)throw Error('حساب هنگام دریافت تغییر کرد؛ اطلاعات اصلی دریافت‌شده حفظ شد.');
if(files.some(Boolean)){const latest=await remote(u.id,'revision');if(latest?.revision!==row.revision){queued=true;throw Error('revision_conflict')}const beforeFiles=(window.PeymanyarRecords||localStorage).getItem(STORAGE);const packed={format:'peymanyar-portable',version:1,data:db,files:files.filter(Boolean)};await PeymanyarBackup.restore(packed,false,()=>{if(token!==epoch||beforeFiles!==(window.PeymanyarRecords||localStorage).getItem(STORAGE)||editing())throw Error('دریافت پیوست‌ها برای حفظ ویرایش جاری متوقف شد.')},{preserveExistingFiles:true,background:true,filesOnly:true})}
status(failed.length?'اطلاعات اصلی دریافت شد؛ '+fa(downloadedCount)+' پیوست دریافت شد و '+fa(failed.length)+' پیوست ناموفق ماند.':'اطلاعات و همهٔ پیوست‌های حساب دریافت شد • '+new Date().toLocaleTimeString('fa-IR'));return true
}catch(e){status(fail(e));return false}finally{busy=false;refresh();drain()}}
 window.openCloudSetup=async function(){try{const response=await fetch('./supabase/004_personal_cloud.sql');if(!response.ok)throw Error('فایل راه‌اندازی دریافت نشد');const sql=await response.text();document.getElementById('cloudSetup')?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="modal" id="cloudSetup"><div class="dialog" role="dialog" aria-modal="true" aria-label="راه‌اندازی ذخیرهٔ مرکزی"><div class="dialog-head"><h2>راه‌اندازی ذخیرهٔ مرکزی</h2><button class="close" onclick="document.getElementById('cloudSetup').remove()">×</button></div><p>در Supabase وارد SQL Editor شو، یک Query جدید باز کن، این کد را بچسبان و Run بزن. این کد جدول خصوصی جدید می‌سازد و اطلاعات جدول‌های قبلی را پاک نمی‌کند.</p><textarea id="cloudSetupCode" readonly dir="ltr" style="width:100%;height:240px">${esc(sql)}</textarea><button class="btn primary" onclick="copyCloudSetup()">کپی کد</button></div></div>`)}catch(e){status(fail(e))}};
 window.copyCloudSetup=async function(){const field=document.getElementById('cloudSetupCode');try{await navigator.clipboard.writeText(field.value);toast('کد کپی شد')}catch{field.focus();field.select();toast('متن انتخاب شد؛ گزینهٔ Copy را بزن')}};
 window.cloudUploadPersonal=async function(){if(!user){await openCloudLogin();authNote('ابتدا با حساب خودت وارد شو؛ سپس در تنظیمات «ذخیرهٔ اطلاعات این دستگاه در حساب» را بزن.');return false}const binding=getBinding();if(binding?.userId===user.id)return sync();return push(true)};window.cloudRestorePersonal=()=>pull(false);window.cloudUseThisDevice=async function(){if(!user)return cloudUploadPersonal();return push(true,true)};
 window.cloudSendEmail=async function(){if(user)return openCloudAccountMenu();if(!client||authBusy)return;const email=document.getElementById('cloudEmail')?.value.trim();if(!email||!/^\S+@\S+\.\S+$/.test(email))return authNote('ایمیل معتبر بنویس.');if(!mailAllowed())return;authBusy=true;try{authNote('در حال درخواست کد…');let result;if(otpType==='recovery')result=await client.auth.resetPasswordForEmail(email,{redirectTo:'https://alvandi111.github.io/mehdi/'});else if(otpType==='signup')result=await client.auth.resend({type:'signup',email});else result=await client.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:'https://alvandi111.github.io/mehdi/'}});if(result.error)throw result.error;mailWait();requestedEmail=email;authNote(otpType==='recovery'?'اگر این ایمیل حساب داشته باشد، درخواست بازیابی ارسال می‌شود. کد آخرین ایمیل را وارد کن؛ اگر ایمیل فقط لینک دارد، قالب Reset Password باید تنظیم شود.':'درخواست کد ارسال شد؛ کد آخرین ایمیل را وارد کن. اگر ایمیل فقط لینک دارد، قالب ارسال کد باید در Supabase تنظیم شود.');document.getElementById('cloudCode')?.focus()}catch(e){authNote(emailError(e))}finally{authBusy=false}};

 window.cloudVerifyCode=async function(){if(!client||authBusy)return;const email=document.getElementById('cloudEmail')?.value.trim(),token=document.getElementById('cloudCode')?.value.trim().replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));if(!email||!/^\d{6,10}$/.test(token||''))return authNote('کد کامل ایمیل را وارد کن؛ کد معمولاً ۶ رقمی است.');if(requestedEmail&&email!==requestedEmail)return authNote('ایمیل تغییر کرده است؛ برای این ایمیل کد تازه درخواست کن.');const wantsPassword=passwordAfterOTP;authBusy=true;try{const {error}=await client.auth.verifyOtp({email,token,type:otpType});if(error)throw error;await boot();if(user&&wantsPassword)openCloudPassword()}catch(e){authNote(/expired|invalid.*otp|token/i.test(e.message||'')?'کد نامعتبر یا منقضی است؛ آخرین کد را وارد کن یا کد جدید بگیر.':fail(e))}finally{authBusy=false}};

 window.cloudSignOut=async function(){if(busy){status('ذخیره یا دریافت در حال انجام است؛ پس از پایان خارج شو.');return false}try{const {error}=await client.auth.signOut();if(error)throw error;sessionUI(null);document.getElementById('cloudAccountModal')?.remove();document.getElementById('cloudPasswordModal')?.remove();requestedEmail='';status('از حساب خارج شدی؛ اطلاعات محلی روی این مرورگر باقی است و به ایمیل دیگری منتقل نمی‌شود.');refresh();return true}catch(e){status(fail(e));return false}};

 function canonical(value){return JSON.stringify(value,function(key,item){return item&&typeof item==='object'&&!Array.isArray(item)?Object.keys(item).sort().reduce((out,k)=>(out[k]=item[k],out),{}):item})}
 // A first connection has no common ancestor. Use an empty structural base:
 // independent records are unioned by id; conflicting fields keep local live
 // and archive the complete remote alternative through mergeRemote().
 function emptyMergeBase(value){
  if(Array.isArray(value))return [];
  if(value&&typeof value==='object'){const out={};for(const k of Object.keys(value))out[k]=emptyMergeBase(value[k]);return out}
  return undefined;
 }
 function completeLocalShape(local,remote){
  if(Array.isArray(remote))return Array.isArray(local)?local:[];
  if(remote&&typeof remote==='object'){
   const out=local&&typeof local==='object'&&!Array.isArray(local)?{...local}:{};
   for(const k of Object.keys(remote)){
    if(!Object.prototype.hasOwnProperty.call(out,k))out[k]=emptyMergeBase(remote[k]);
    else if(remote[k]&&typeof remote[k]==='object')out[k]=completeLocalShape(out[k],remote[k]);
   }
   return out;
  }
  return local;
 }
 // Desktop inline fields can lose focus while a draft is still on screen.
 const drafts=new Set(),fieldSelector='input:not([type="hidden"]),textarea,select,[contenteditable]:not([contenteditable="false"])';
 function trackDraft(event){
  const field=event.target?.closest?.(fieldSelector);
  if(field)drafts.add(field);
 }
 for(const type of ['input','change','compositionstart'])document.addEventListener(type,trackDraft,true);
 function editing(){
  for(const field of drafts)if(!field.isConnected)drafts.delete(field);
  return drafts.size>0||!!document.activeElement?.closest?.(fieldSelector)||
   !!document.querySelector('.modal,.voice-fullscreen,dialog[open],[role="dialog"]:not(#accessGate):not(#peymanyarIntro)');
 }
 let pendingSaveFor=null,retryRace=false,queued=false,stopped=false,followup;
 function schedule(delay=80){
  if(stopped)return;
  clearTimeout(timer);
  timer=setTimeout(()=>{if(busy||checking){queued=true;return}sync()},delay);
 }
 function drain(){
  if(!checking&&!busy&&queued){queued=false;schedule(0)}
 }
 let checking=false,cloudOperationStage='آماده‌سازی همگام‌سازی';
 async function sync(){
  if(!user||busy||checking||(document.visibilityState==='hidden'&&pendingSaveFor!==user.id)||window.PeymanyarAccess?.state?.read===false)return false;
  checking=true;try{
   cloudOperationStage='دریافت وضعیت حساب از سرور';
   const id=user.id,token=epoch,binding=getBinding();
   // Only a changed revision needs the ledger. A local save needs the file manifest.
   const bound=binding?.userId===id && Number(binding.revision)>0;
   const columns=bound?(pendingSaveFor===id?'revision,files':'revision'):undefined;
   let row=await remote(id,columns);
   if(token!==epoch||busy)return false;
   cloudOperationStage='خواندن اطلاعات و مبنای محلی';const baseline=await readBaseline();
   const current=()=>(window.PeymanyarRecords||localStorage).getItem(STORAGE);
   let local=current();
   // JSONB can reorder object keys. Never reorder ledger arrays.
   const dirty=()=>local!==baseline&&(!local||!baseline||canonical(JSON.parse(local))!==canonical(JSON.parse(baseline)));
   if(token!==epoch||busy)return false;
   if(bound&&row){
    const changed=Number(row.revision)!==Number(binding.revision);
    if(changed&&editing()&&Number(row.revision)>Number(binding.revision)){
     status('تغییرات دستگاه دیگر پس از پایان ویرایش دریافت می‌شود.');return false;
    }
    if(changed||!baseline||(columns==='revision'&&dirty())){
     // Use the newly fetched revision too, in case another writer just committed.
     row=await remote(id);
     if(token!==epoch||busy)return false;
     local=current();
    }
   }
   // A pending save can finish after a tab switch. Defer applying remote changes
   // to the foreground, where the user can see the result and any conflicts.
   if(document.visibilityState==='hidden'){
    if(pendingSaveFor!==id)return false;
    pendingSaveFor=null;
    if(local!==JSON.stringify(db))return false;
    if(row&&(binding?.userId!==id||Number(binding.revision)!==Number(row.revision)))return false;
   }
   if(binding?.userId!==id){
    const empty=['projects','people','transactions','contracts','daily','documents'].every(k=>Array.isArray(db[k])&&db[k].length===0);
    const owner=localStorage.getItem(OWNER)||volatileOwner;
    if(owner&&owner!==id&&!empty){status('اطلاعات محلی متعلق به حساب دیگری است؛ برای جایگزینی از «دریافت اطلاعات از حساب» استفاده کن.');return false}
    if(!row){
     if(empty){status('حساب هنوز اطلاعاتی ندارد؛ با اولین ثبت، اطلاعات به‌صورت خودکار در حساب ذخیره می‌شود.');return false}
     // First device with data seeds the empty account automatically.
     const initial=JSON.stringify(db),base=JSON.stringify(emptyMergeBase(JSON.parse(initial)));
     volatileBinding={userId:id,revision:0};volatileOwner=id;
     await writeBaseline(base);lastJSON=base;status('در حال ثبت خودکار اطلاعات این دستگاه در حساب…');return await push();
    }
    if(empty){if(editing())return false;return await pull(true,local,id,row)}
    if(canonical(row.payload)===canonical(JSON.parse(local))){volatileBinding={userId:id,revision:Number(row.revision)};volatileOwner=id;try{localStorage.setItem(BIND,JSON.stringify(volatileBinding));localStorage.setItem(OWNER,id);volatileBinding=null}catch{}await writeBaseline(local);lastJSON=local;status('اطلاعات این دستگاه با حساب یکسان است؛ ذخیره و دریافت خودکار فعال شد.');return true}
    // An unbound device with existing local records is reconciled automatically.
    // The empty base lets independent IDs merge; same-field conflicts are archived.
    if(editing()){status('اطلاعات این دستگاه و حساب متفاوت است؛ پس از پایان ویرایش، ادغام امن خودکار انجام می‌شود.');return false}
    status('در حال ادغام امن اطلاعات این دستگاه با نسخهٔ حساب…');cloudOperationStage='ادغام اطلاعات و پیوست‌ها';
    return await mergeRemote(row,local,JSON.stringify(emptyMergeBase(row.payload)),id,token);
   }
   if(!baseline){
    // If the server still has our acknowledged revision it is the missing ancestor.
    if(row && Number(row.revision)===Number(binding.revision) && canonical(row.payload)!==canonical(JSON.parse(local))){
     await writeBaseline(JSON.stringify(row.payload));
     return await push(false,false,{id,token,row});
    }
    if(row&&canonical(row.payload)===canonical(JSON.parse(local))){lastJSON=local;await writeBaseline(local);volatileBinding={userId:id,revision:Number(row.revision)};try{localStorage.setItem(BIND,JSON.stringify(volatileBinding));volatileBinding=null}catch{}status('گوشی و دسکتاپ به حساب متصل‌اند؛ همگام‌سازی فعال است.');return true}
    status('برای شروع همگام‌سازی، نسخهٔ حساب را دریافت کن یا اطلاعات فعلی را بررسی و به حساب منتقل کن.');return false;
   }
   lastJSON=baseline;
   if(Number(row?.revision||0)>Number(binding.revision)){
    if(dirty())return await mergeRemote(row,local,baseline,id,token);
    if(editing()){status('تغییرات دستگاه دیگر آمادهٔ دریافت است؛ پس از پایان ویرایش دریافت می‌شود.');return false}
    return await pull(true,local,id,row);
   }
   if(Number(row?.revision||0)!==Number(binding.revision))throw Error('revision_conflict');
   if(dirty())return await push(false,false,{id,token,row,baseline});
   pendingSaveFor=null;retryRace=false;status('همگام‌سازی فعال • آخرین بررسی '+new Date().toLocaleTimeString('fa-IR'));return true;
  }catch(e){status(e?.name==='QuotaExceededError'?'خطای ظرفیت در مرحلهٔ «'+cloudOperationStage+'» رخ داد؛ '+(e.message||'جزئیات مرحله در دسترس نیست')+'؛ هیچ اقدامی برای پاک‌کردن اطلاعات انجام نشد.':fail(e));return false}finally{checking=false;refresh();drain();window.peymanyarInitialSyncDone?.()}
 }
 async function mergeRemote(row,local,baseline,id,token){
  if(editing()){status('تغییرات دستگاه دیگر پس از بستن فرم دریافت می‌شود؛ فرم محفوظ است.');return false}
  const localData=completeLocalShape(JSON.parse(local),row.payload);
  const mergeResult=window.PeymanyarMerge.mergeDetailed(JSON.parse(baseline),localData,row.payload);
  const merged=mergeResult.data;
  if(mergeResult.conflicts.length && (getBinding()?.userId===id || mergeResult.conflicts.some(c=>recordCollections.some(k=>c.path.startsWith('/'+k+'/'))))){
   status('ویرایش هم‌زمان یک مورد در دو دستگاه؛ هر دو نسخه محفوظ‌اند. پیش از جایگزینی اختلاف را بررسی کن.');
   return false;
  }
  if(mergeResult.conflicts.length){
   if(!Array.isArray(merged.syncConflicts))merged.syncConflicts=[];
   const stamp=new Date().toISOString();
   const detached=value=>value===undefined?null:JSON.parse(JSON.stringify(value));
   for(const conflict of mergeResult.conflicts)merged.syncConflicts.push({id:'sync_conflict_'+Date.now()+'_'+Math.random().toString(36).slice(2,8),path:conflict.path,base:{exists:conflict.base.exists,value:detached(conflict.base.value)},local:{exists:conflict.local.exists,value:detached(conflict.local.value)},remote:{exists:conflict.remote.exists,value:detached(conflict.remote.value)},createdAt:stamp,status:'unresolved',resolution:'local_kept_remote_archived'});
  }
  busy=true;
  try{
   cloudOperationStage='آماده‌سازی بستهٔ اطلاعات و فایل‌های محلی';const pack=await PeymanyarBackup.pack(),files=new Map(pack.files.map(r=>[String(r.id),r]));
   for(const r of row.files||[]){
    if(typeof r.path!=='string'||!r.path.startsWith(id+'/'))throw Error('مسیر فایل حساب معتبر نیست.');
    const old=files.get(String(r.id));
    if(old&&id+'/'+await hash(blobOf(old))===r.path)continue;
    cloudOperationStage='دریافت پیوست «'+String(r.name||r.id).slice(0,100)+'»';const {data,error}=await client.storage.from(BUCKET).download(r.path);if(error)throw error;
    const encoded=await encode(data);
    if(old){
     const recoveryId=String(r.id)+'_remote_'+Date.now()+'_'+Math.random().toString(36).slice(2,7);
     files.set(recoveryId,{...r,id:recoveryId,data:encoded});
     if(!Array.isArray(merged.syncConflicts))merged.syncConflicts=[];
     merged.syncConflicts.push({id:'sync_attachment_'+Date.now()+'_'+Math.random().toString(36).slice(2,8),path:'/attachments/'+r.id,base:{exists:false,value:null},local:{exists:true,value:{id:r.id,name:old.name||''}},remote:{exists:true,value:{id:r.id,name:r.name||''}},recoveryFileId:recoveryId,createdAt:new Date().toISOString(),status:'unresolved',resolution:'both_file_versions_preserved'});
    }else files.set(String(r.id),{...r,data:encoded});
   }
   const latest=await remote(id,'revision');
   if(latest?.revision!==row.revision)throw Error('revision_conflict');
   const guard=()=>{if(token!==epoch||(window.PeymanyarRecords||localStorage).getItem(STORAGE)!==local||editing())throw Error('ویرایش در حال انجام است؛ اطلاعات محلی حفظ شد.')};
   guard();cloudOperationStage='بازگردانی امن ادغام در دستگاه';await PeymanyarBackup.restore({format:'peymanyar-portable',version:1,data:merged,files:[...files.values()]},false,guard,{preserveExistingFiles:true,background:true});
   cloudOperationStage='ثبت مبنای همگام‌سازی در IndexedDB';await writeBaseline(JSON.stringify(row.payload));
   volatileBinding={userId:id,revision:Number(row.revision)};volatileOwner=id;try{localStorage.setItem(BIND,JSON.stringify(volatileBinding));localStorage.setItem(OWNER,id);volatileBinding=null}catch{}
   lastJSON=JSON.stringify(row.payload);
  }finally{busy=false}
  cloudOperationStage='ارسال نتیجهٔ ادغام به سرور';const saved=await push();
  if(saved&&mergeResult.conflicts.length)status('همگام‌سازی انجام شد؛ '+mergeResult.conflicts.length+' اختلاف بدون حذف اطلاعات در بایگانی «syncConflicts» نگه‌داری شد. نسخهٔ دستگاه فعلی در رکوردهای اصلی باقی ماند.');
  return saved;
 }
 async function boot(){if(booting)return booting;booting=(async()=>{try{const {data,error}=await client.auth.getSession();if(error)throw error;sessionUI(data.session);if(data.session){status('وارد حساب '+(user.email||'خودت')+' شده‌ای؛ در حال بررسی همگام‌سازی…');const access=window.PeymanyarAccess;const permission=access?(access.state?.read===true||access.refresh()):true;try{await identity()}catch(e){if(e.status===401||/invalid.*jwt|session.*missing|refresh.*token.*invalid/i.test(e.message||''))sessionUI(null);throw e}if(await permission){
    await sync();
    // Refresh can race another device's pending upload.
    clearTimeout(followup);
    if(!stopped)followup=setTimeout(()=>schedule(0),2000);
   }}else status('وارد حساب نشده‌ای؛ پروژه‌های قابل مشاهده ممکن است فقط در همین مرورگر ذخیره باشند.')}catch(e){if(authPhase==='loading')authPhase='signed-out';status(fail(e))}finally{refresh();if(!checking)window.peymanyarInitialSyncDone?.()}})();try{return await booting}finally{booting=null}}


 window.cloudSyncNow=()=>cloudFeedbackAction(()=>sync(),'همگام‌سازی اطلاعات');
 for(const [name,title]of [['cloudUploadPersonal','ذخیرهٔ اطلاعات در حساب'],['cloudRestorePersonal','دریافت اطلاعات از حساب'],['cloudUseThisDevice','انتخاب نسخهٔ این دستگاه']]){
  const original=window[name];
  window[name]=function(...args){if(!user)return original(...args);return cloudFeedbackAction(()=>original(...args),title)};
 }

 const oldSettings=settings;settings=function(){return oldSettings().replace('ذخیرهٔ مرکزی و ورود کاربران هنوز فعال نیست.','برای ذخیرهٔ مرکزی از بخش حساب همین صفحه استفاده کن؛ اشتراک دفتر بین همکاران هنوز فعال نیست.').replace('<main class="phone-content">','<main class="phone-content">'+card())};
 const oldDashboard=dashboard;dashboard=function(){return oldDashboard().replace(/<div class="card" style="margin-bottom:14px"><strong>حفظ اطلاعات و انتقال به گوشی<\/strong>[\s\S]*?<\/div>/,'').replace('<div class="phone-head-actions">','<div class="phone-head-actions"><button type="button" class="cloud-login-button" data-cloud-login onclick="'+(user?'openCloudAccountMenu()':'openCloudLogin()')+'">'+accountLabel()+'</button>').replace('<main class="phone-content">','<main class="phone-content">'+(user?'<p id="cloudBadge" class="cloud-sync-note" role="status">'+esc(note)+'</p>':''))};

 const oldSave=save;save=function(){oldSave();if(user){pendingSaveFor=user.id;retryRace=true;status('روی دستگاه ذخیره شد؛ در انتظار همگام‌سازی…');schedule()}};
 // Coalesce focus + visibility events. Explicit refresh, saves and reconnect stay immediate.
 let lastWake=-Infinity;
 function wake(){
  if(stopped||document.hidden||Date.now()-lastWake<1500)return;
  lastWake=Date.now();sync();
 }
 const interval=setInterval(()=>{if(!document.hidden&&(pendingSaveFor||!editing()))wake()},30000);
 window.addEventListener('pageshow',sync);window.addEventListener('online',sync);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible')wake();
  else if(pendingSaveFor&&user?.id===pendingSaveFor&&!stopped){
   clearTimeout(timer);
   if(busy||checking)queued=true;else sync();
  }
 });
 window.PeymanyarCloud={push,pull:()=>pull(false),sync,boot,getBinding,card,client,stop:()=>{stopped=true;clearInterval(interval);clearTimeout(timer);clearTimeout(followup)}};
 if(client){client.auth.onAuthStateChange((event,session)=>{if(['INITIAL_SESSION','SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED','PASSWORD_RECOVERY'].includes(event)){sessionUI(session);if(event==='SIGNED_IN')setTimeout(boot,0)}else if(event==='SIGNED_OUT'){sessionUI(null);status('از حساب خارج شده‌ای؛ اطلاعات محلی همچنان در مرورگر است.');refresh()}});boot()}else{authPhase='signed-out';render();window.peymanyarInitialSyncDone?.()}
 if(new URLSearchParams(location.search).get('settings')==='1')setTimeout(()=>{go('settings');document.getElementById('cloudAccount')?.scrollIntoView?.({block:'start'})},0);
})();
