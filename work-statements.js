/* Contractor progress statements and payments share the existing account snapshot. */
(function(){
 'use strict';
 let filterPerson='',filterProject='',cutoff='',editing=null,editingPayment=null;
 const eq=(a,b)=>a!=null&&b!=null&&String(a)===String(b);
 const all=()=>Array.isArray(db.workStatements)?db.workStatements:[];
 const digits=x=>String(x??'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
 function groupedPrice(value){const s=digits(value).replace(/[٬,\s]/g,'').replace(/٫/g,'.');if(!/^\d*(?:\.\d*)?$/.test(s))return String(value??'');const parts=s.split('.');return (parts[0].replace(/\B(?=(\d{3})+(?!\d))/g,'٬')+(parts.length>1?'.'+parts[1]:'')).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d])}
 window.formatStatementPrice=function(input){const start=input.selectionStart,end=input.selectionEnd,old=input.value,count=pos=>old.slice(0,pos).replace(/[٬,\s]/g,'').length;const a=start==null?null:count(start),b=end==null?null:count(end);input.value=groupedPrice(old);if(a!=null){const at=n=>{if(!n)return 0;let seen=0;for(let i=0;i<input.value.length;i++){if(!/[٬,\s]/.test(input.value[i]))seen++;if(seen===n)return i+1}return input.value.length};input.setSelectionRange(at(a),at(b))}};
 function number(value){const s=digits(value).replace(/[٬,\s]/g,'').replace(/٫/g,'.');return /^\d+(?:\.\d{1,3})?$/.test(s)?Number(s):NaN}
 function date(value){const s=normalizeDateValue(value);if(!/^1[34]\d{2}\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])$/.test(s))return '';if(window.PeymanyarCalendar&&!PeymanyarCalendar.parse(s))return '';return s}
 function total(s){return (s.items||[]).reduce((sum,r)=>sum+Math.round(Number(r.quantity)*Number(r.rate)),0)}
 function personMatch(r,p){const id=r.personId??r.contractorId;return id!=null?eq(id,p.id):transactionPersonMatch(r,p)}
 function projectFor(r){if(window.PeymanyarLinks)return PeymanyarLinks.project(r);if(r.projectId!=null)return db.projects.find(p=>eq(p.id,r.projectId))||null;const found=db.projects.filter(p=>[p.name,...(p.aliases||[])].some(n=>personIdentityKey(n)===personIdentityKey(r.project)));return found.length===1?found[0]:null}
 function projectMatch(r,scope){if(!scope)return true;if(window.PeymanyarLinks)return PeymanyarLinks.projectMatch(r,scope);const p=db.projects.find(p=>eq(p.id,scope)||p.name===scope);return !!p&&eq(projectFor(r)?.id,p.id)}
 function account(personId,project='',to=''){
  const p=db.people.find(p=>eq(p.id,personId));if(!p)return {earned:0,paid:0,refund:0,pending:0,balance:0,events:[]};
  const inScope=r=>projectMatch(r,project)&&(!to||date(r.date)&&date(r.date)<=to)&&personMatch(r,p);
  const statements=all().filter(s=>s.status==='approved'&&inScope(s));
  const tx=db.transactions.filter(inScope);
  const value=t=>Number(t.chequeStatus==='cancelled'?t.chequeFaceAmount||0:t.amount||0);
  const cancelled=t=>t.chequeStatus==='cancelled'&&(!to||(date(t.chequeCancelledDate)||date(t.date))<=to);
  const pendingAtDate=t=>t.paymentMethod==='cheque'&&!cancelled(t)&&(t.chequeStatus==='delivered'||to&&t.chequeStatus==='cancelled'||to&&t.chequeStatus==='cleared'&&date(t.chequeClearedDate)>to);
  const feeEvents=window.PeymanyarManagementFees?PeymanyarManagementFees.credits(personId,project,to):[];
  const earned=statements.reduce((sum,s)=>sum+total(s),0)+feeEvents.reduce((sum,e)=>sum+e.credit,0),paid=tx.filter(t=>t.kind==='expense').reduce((sum,t)=>sum+(cancelled(t)?0:value(t)),0),refund=tx.filter(t=>t.kind==='income').reduce((sum,t)=>sum+value(t),0),pending=tx.filter(t=>t.kind==='expense'&&pendingAtDate(t)).reduce((sum,t)=>sum+value(t),0);
  const events=[...feeEvents,...statements.map(s=>({id:s.id,date:s.date,project:s.project,title:'صورت‌وضعیت: '+s.title,credit:total(s),debit:0})),...tx.map(t=>({id:t.id,date:t.date,project:t.project,title:(t.paymentMethod==='cheque'?`تحویل چک ${t.chequeNumber||''}`:t.category||'پرداخت')+(t.kind==='income'?' — برگشت وجه':''),credit:t.kind==='income'?value(t):0,debit:t.kind==='expense'?value(t):0})),...tx.filter(cancelled).map(t=>({id:t.id,date:t.chequeCancelledDate||t.date,project:t.project,title:`لغو تحویل چک ${t.chequeNumber||''}`,credit:value(t),debit:0}))].sort((a,b)=>(date(a.date)||'9999').localeCompare(date(b.date)||'9999')||Number(a.id)-Number(b.id));
  return {earned,paid,refund,pending,balance:earned-paid+refund,events};
 }
 function commit(change){const before=db;try{const draft=JSON.parse(JSON.stringify(db));change(draft);db=draft;save();return true}catch{db=before;toast('ذخیره انجام نشد؛ اطلاعات قبلی حفظ شد');return false}}
 function opts(rows,selected,first){return `<option value="">${first}</option>`+rows.map(r=>`<option value="${esc(String(r.id))}" ${eq(r.id,selected)?'selected':''}>${esc(r.name)}</option>`).join('')}
 function projectOpts(selected,first='پروژه را انتخاب کن'){return `<option value="">${first}</option>`+db.projects.map(p=>`<option value="${esc(p.name)}" ${p.name===selected?'selected':''}>${esc(p.name)}</option>`).join('')}
 const el=id=>document.getElementById(id),contract=id=>db.contracts.find(c=>eq(c.id,id));
 const sum=(xs,f)=>xs.reduce((a,x)=>a+f(x),0),hold=s=>Math.round(total(s)*(s.holdRate||0)/100);
 const fits=(c,p,j)=>c?.wsTerms&&eq(c.wsTerms.personId,p)&&c.project===j;
 const match=(c,t)=>{const p=db.people.find(x=>eq(x.id,c.wsTerms.personId));return p&&personMatch(t,p)&&projectMatch(t,c.project)};
 const bound=(c,t)=>eq(t.agreementId,c.id)&&match(c,t);
 const pct=(n,d)=>fa(Math.round(n*10000/d)/100)+'٪';
 function stats(c,skip){
  const a=c.wsTerms,up=sum(a.log,x=>x.type==='up'?x.amount:0),down=sum(a.log,x=>x.type==='down'?x.amount:0),released=sum(a.log,x=>x.type==='release'?x.amount:0);
  const price=a.base+up-down;
  const rows=all().filter(s=>bound(c,s)&&s.status==='approved'&&!eq(s.id,skip));
  const tx=db.transactions.filter(t=>bound(c,t)&&t.chequeStatus!=='cancelled');
  const signed=t=>Number(t.amount)*(t.kind==='expense'?1:-1);
  const gross=sum(rows,total),held=sum(rows,hold)-released,paid=sum(tx,signed);
  const pending=sum(tx.filter(t=>t.paymentMethod==='cheque'&&t.chequeStatus!=='cleared'),signed);
  const allocated=s=>sum(tx.filter(t=>eq(t.certificateId,s.id)),signed);
  return {price,up,down,released,rows,tx,gross,held,paid,pending,allocated,due:gross-held-paid};
 }
 const types={up:'افزایش',down:'کاهش',release:'آزادسازی سپرده'};
 function report(c){
  const a=c.wsTerms,b=stats(c),m=money;
  const cells=[['اولیه',a.base],['افزایش مصوب',b.up],['کاهش مصوب',b.down],['مبلغ اصلاح‌شده',b.price],['کارکرد تأییدی',b.gross],['مانده کار',b.price-b.gross],['سپرده باقی‌مانده',b.held],['خالص کارکرد پس از سپرده',b.gross-b.held],['آزادشده',b.released],['پرداخت قطعی خالص',b.paid-b.pending],['چک وصول‌نشده',b.pending],[b.due<0?'مازاد پرداخت و چک':'قابل پرداخت پس از سپرده و چک',Math.abs(b.due)]];
  return `<h3>${esc(c.title)} • ${esc(c.project)} • ${esc(c.party)}</h3><p>پرونده متصل ${esc(db.people.find(p=>eq(p.id,a.personId))?.name||"یافت نشد")}</p>
  <p>پیشرفت مالی ${pct(b.gross,b.price)} از مبلغ اصلاح‌شده • سپرده ${fa(a.rate)}٪ • سقف افزایش ${fa(a.plus)}٪ و کاهش ${fa(a.minus)}٪</p>
  <div class="ledger-summary">${cells.map(([k,n])=>`<div><small>${k}</small><strong style="display:block">${m(n)}</strong></div>`).join('')}</div>
  ${Number(c.amount)!==a.base?'<p>مبلغ پرونده عوض شده است. این گزارش بر مبنای مبلغ اولیه و تغییرات مصوب است.</p>':''}
  <div class="ledger-scroll"><table class="ledger-table"><thead><tr><th>صورت‌وضعیت</th><th>ناخالص</th><th>سپرده</th><th>پرداخت و چک تخصیصی</th><th>مانده دوره</th></tr></thead><tbody>${b.rows.map(s=>`<tr><td>${esc(s.title)} • ${esc(s.date)}</td><td>${m(total(s))}</td><td>${m(hold(s))}</td><td>${m(b.allocated(s))}</td><td>${m(total(s)-hold(s)-b.allocated(s))}</td></tr>`).join('')}</tbody></table></div>
  <p>خالص پرداخت بدون تخصیص به دوره ${m(b.paid-sum(b.rows,b.allocated))}. این مبلغ و آزادسازی فقط در مانده کل لحاظ شده‌اند. گزارش جاری فقط شامل اسناد متصل است و بیمه، مالیات و سایر کسورات را محاسبه نمی‌کند.</p>
  ${a.log.map(x=>`<p>${esc(x.date)} • ${types[x.type]} ${m(x.amount)} • ${esc(x.ref)}</p>`).join('')}`;
 }
 const input=(k,label,n='')=>field(label,`<input id="${k}" value="${n}" inputmode="decimal">`);
 window.agHub=function(){
  modal('agHub','قرارداد و کارکرد',`<button class="btn primary" onclick="document.getElementById('agHub').remove();openForm('contract')">＋ قرارداد جدید</button><p>بعد از ثبت قرارداد، از همین بخش شرایط مالی را تعیین کنید.</p>
  ${db.contracts.map(c=>`<article class="statement-person-panel">${esc(c.title)} • ${esc(c.party)} • ${esc(c.project)} • ${money(c.amount)} • ${esc(c.status||'')} <button class="btn" onclick="agOpen(${Number(c.id)})">${c.wsTerms?'گزارش و مدیریت':'تعیین شرایط و اتصال'}</button></article>`).join('')}`);
 };
 window.agOpen=function(id){id=Number(id);
  const c=contract(id),a=c.wsTerms;
  if(!a)return modal('agDetail','شرایط مالی قرارداد',`<p>${esc(c.title)} • ${esc(c.party)} • ${esc(c.project)} • ${money(c.amount)}</p><div class="form-grid">
  ${field('پرونده پیمانکار',`<select id="agP">${opts(db.people,c.personId,'انتخاب پیمانکار')}</select>`)}
  ${input('agR','درصد سپرده از کارکرد تأییدی هر دوره',10)}${input('agU','سقف افزایش از مبلغ اولیه (٪)',25)}${input('agD','سقف کاهش از مبلغ اولیه (٪)',25)}</div>
  <p>فقط برای قرارداد قطعی پیمانکار فعال کنید. درصدهای پیشنهادی را پیش از تثبیت با توافق امضاشده تطبیق دهید.</p>
  <button class="btn primary" onclick="agStart(${id})">اتصال و تثبیت شرایط</button>`);
  const b=stats(c),free=db.transactions.filter(t=>!t.agreementId&&match(c,t)&&t.chequeStatus!=='cancelled');
  modal('agDetail','حساب قرارداد',report(c)+`<div class="statement-actions"><button class="btn" onclick="agPrint(${id})">چاپ / PDF</button><button class="btn primary" onclick="agEntry(${id},'ws')">صورت‌وضعیت جدید</button><button class="btn" onclick="agEntry(${id},'cp')">پرداخت جدید</button></div>
  <details><summary>ثبت تغییر مصوب یا آزادسازی سپرده</summary><div class="form-grid">${field('نوع',`<select id="agType">${Object.entries(types).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select>`)}
  ${input('agAmount','مبلغ مثبت (تومان)')}${field('تاریخ شمسی',`<input id="agDate" value="${esc(normalizeDateValue(todayFa()))}">`)}${field('شماره و شرح مستند مصوب','<input id="agRef">')}</div>
  <p>برای هر مرحله آزادسازی سند جدا ثبت کنید. آزادسازی به‌تنهایی واریز نیست. سقف‌های افزایش و کاهش مستقل‌اند.</p><button class="btn" onclick="agChange(${id})">ثبت مستند</button></details>
  <details><summary>تخصیص پرداخت و برگشت وجه • ${fa(free.length)} سند بدون قرارداد</summary><p>هر سند یکجا به یک قرارداد یا دوره متصل می‌شود. فقط اسناد مرتبط را انتخاب کنید.</p>
  ${[...free,...b.tx].map(t=>`<p>${esc(t.date)} • ${t.kind==='income'?'برگشت':'پرداخت'} ${money(t.amount)} • ${esc(t.note||'')}</p><select style="max-width:100%" onchange="agAssign(${id},${Number(t.id)},this.value)">${opts([{id:'general',name:'کل قرارداد / علی‌الحساب'},...b.rows.map(s=>({id:s.id,name:s.title+' • '+s.date}))],t.agreementId?t.certificateId||'general':'','بدون تخصیص')}</select>`).join('')}</details>`);
 };
 function reopen(id){render();agHub();agOpen(id)}
 window.agPrint=id=>print('صورت حساب قرارداد',report(contract(id)));
 window.agStart=function(id){
  const c=contract(id),p=db.people.find(x=>eq(x.id,v('agP'))),base=Number(c.amount);
  const [rate,plus,minus]=['agR','agU','agD'].map(k=>number(v(k)));
  if(c.wsTerms||!p||!Number.isSafeInteger(base)||base<=0||db.projects.filter(x=>x.name===c.project).length!==1)return toast('پیمانکار، مبلغ مثبت و پروژه یکتا لازم است');
  if((c.personId!=null||c.contractorId!=null)&&!personMatch(c,p))return toast('طرف قرارداد متفاوت است');
  if(![rate,plus,minus].every(Number.isFinite)||rate>100||minus>100)return toast('درصدها را بررسی کنید');
  if(!confirm('تثبیت مبلغ اولیه و اتصال قرارداد '+c.title+' با طرف '+c.party+' به حساب '+p.name+'؟'))return;
  if(commit(d=>{d.contracts.find(x=>eq(x.id,id)).wsTerms={base,personId:p.id,rate,plus,minus,log:[]}}))reopen(id);
 };
 window.agChange=function(id){
  const c=contract(id),a=c.wsTerms,b=stats(c),type=v('agType'),amount=number(v('agAmount')),ref=v('agRef'),day=date(v('agDate'));
  if(!day||!ref||!Number.isSafeInteger(amount)||amount<=0||!Object.hasOwn(types,type))return toast('تاریخ، مستند و مبلغ معتبر لازم است');
  if(a.log.some(x=>x.ref===ref))return toast('شناسه مستند تکراری است');
  if(type==='release'?amount>b.held:type==='up'?b.up+amount>a.base*a.plus/100||!Number.isSafeInteger(b.price+amount):b.down+amount>a.base*a.minus/100||b.price-amount<b.gross||b.price<=amount)return toast('خارج از سقف تغییر، کارکرد یا سپرده موجود');
  if(!confirm('ثبت قطعی '+types[type]+' '+money(amount)+'؟'))return;
  if(commit(d=>d.contracts.find(x=>eq(x.id,id)).wsTerms.log.push({id:uid(),date:day,ref,type,amount})))reopen(id);
 };
 window.agAssign=function(id,tid,target){
  const c=contract(id),t=db.transactions.find(x=>eq(x.id,tid));
  if(!t||!match(c,t)||t.agreementId&&!eq(t.agreementId,id)||target&&target!=='general'&&!stats(c).rows.some(s=>eq(s.id,target)))return toast('ارتباط سند معتبر نیست');
  if(!confirm('تغییر تخصیص همین سند بدون ثبت پرداخت جدید؟'))return agOpen(id);
  if(commit(d=>Object.assign(d.transactions.find(x=>eq(x.id,tid)),{agreementId:target?id:null,certificateId:target&&target!=='general'?target:null})))reopen(id);
 };
 const agBtn='<button class="btn" data-ag-hub onclick="agHub()">قرارداد و کارکرد</button>';
 window.agEntry=function(id,k){
  const c=contract(id);
  el('agDetail').remove();el('agHub').remove();
  if(k==='ws')openWorkStatement(c.wsTerms.personId,c.project);else openContractorPayment(c.wsTerms.personId,c.project);
  el(k+'Ag').value=id;agPick(k);
 };
 function initAg(k,r){
  const selector=el(k+'Ag');
  function fill(selected){
   selector.innerHTML=opts(db.contracts.filter(c=>fits(c,v(k+'Person'),v(k+'Project'))).map(c=>({id:c.id,name:c.title+' • '+money(stats(c).price)})),selected,'بدون اتصال به قرارداد');
   if(selected&&!selector.value)selector.add(new Option('ارتباط قبلی را بررسی کنید',String(selected),true,true));
   agPick(k,r?.certificateId);
  }
  fill(r?.agreementId);
  for(const name of ['Person','Project'])el(k+name).addEventListener('change',()=>fill(''));
 }
 window.agPick=function(k,selected){
  const c=contract(v(k+'Ag'));
  if(k==='cp'){
   el('cpCert').innerHTML=opts(c?.wsTerms?stats(c).rows.map(s=>({id:s.id,name:s.title+' • '+s.date})):[],selected,'کل قرارداد / علی‌الحساب');
   el('cpCert').disabled=!c;
  }else{
   el('agCalc').hidden=!c?.wsTerms;refreshWorkStatementTotal();
  }
 };
 function showPeriod(n){
  const c=contract(v('wsAg'));if(!c?.wsTerms)return;
  const b=stats(c,editing),h=Math.round(n*c.wsTerms.rate/100);
  el('agNumbers').textContent='سایر دوره‌های تأییدی '+money(b.gross)+' • با این دوره '+money(b.gross+n)+' از '+money(b.price)+' • پیشرفت مالی '+pct(b.gross+n,b.price)+' • سپرده دوره '+money(h)+' • خالص دوره '+money(n-h);
 }
 window.agCompute=function(){
  const c=contract(v('wsAg'));if(!c?.wsTerms)return;
  const b=stats(c,editing),n=number(v('agTarget')),mode=v('agMode');
  if(mode==='percent'&&n>100)return toast('درصد از مبلغ اصلاح‌شده بیش از صد است');
  const amount=mode==='percent'?Math.round(b.price*n/100)-b.gross:mode==='sum'?n-b.gross:n;
  if(!Number.isSafeInteger(amount)||amount<=0||amount+b.gross>b.price)return toast('کارکرد دوره باید مثبت و در سقف قرارداد باشد');
  const body=el('wsItems').tBodies[0];
  if([...body.querySelectorAll('.ws-rate,.ws-description,.ws-quantity')].some(x=>x.value)&&!confirm('ردیف‌های فرم با یک ردیف مقطوع جایگزین شوند؟'))return;
  body.innerHTML=line({description:v('wsTitle')||c.title,unit:'مقطوع',quantity:1,rate:amount});refreshWorkStatementTotal();
 };
 function connect(r,old,k){
  const c=contract(v(k+'Ag'));
  if(v(k+'Ag')&&!fits(c,r.personId,r.project)){toast('قرارداد با پروژه یا پیمانکار سازگار نیست');return false}
  if(old?.agreementId&&eq(old.agreementId,c?.id)&&!match(c,r)){toast('ارتباط پروژه را بررسی کنید');return false}
  if(old?.agreementId&&!eq(old.agreementId,c?.id)&&!confirm('ارتباط قبلی با قرارداد تغییر کند؟'))return false;
  if(k==='ws'){
   if(!canRemove(old,r.status==='approved'?c:null,total(r)))return false;
   if(c&&r.status==='approved'&&stats(c,r.id).gross+total(r)>stats(c).price){toast('ابتدا تغییر مصوب قرارداد را ثبت کنید');return false}
   if(c||old?.agreementId)r.holdRate=c?.wsTerms.rate||0;
  }else{
   const sid=v('cpCert');
   if(sid&&(!c||!stats(c).rows.some(s=>eq(s.id,sid)))){toast('دوره تأییدشده را انتخاب کنید');return false}
   if(c||old?.agreementId)r.certificateId=sid||null;
  }
  if(c||old?.agreementId)r.agreementId=c?.id||null;
  return true;
 }
 function canRemove(s,next,n=0){
  if(!s?.agreementId||s.status!=='approved')return true;
  const c=contract(s.agreementId);if(!c?.wsTerms)return false;
  const same=eq(next?.id,c.id);
  if(!same&&db.transactions.some(t=>eq(t.certificateId,s.id)&&t.chequeStatus!=='cancelled')){toast('ابتدا تخصیص پرداخت‌های این دوره را تغییر دهید');return false}
  if(stats(c,s.id).held+(same?Math.round(n*c.wsTerms.rate/100):0)<0){toast('سپرده دوره قبلاً آزاد شده است');return false}
  return true;
 }
 function periodText(s){
  const c=contract(s.agreementId);if(!c?.wsTerms)return '';
  const b=stats(c),paid=b.allocated(s);
  return `<p>${esc(c.title)} • سپرده ${fa(s.holdRate)}٪ معادل ${money(hold(s))} • خالص ${money(total(s)-hold(s))} • پرداخت و چک متصل ${money(paid)} • مانده دوره ${money(total(s)-hold(s)-paid)}</p>`;
 }

 function modal(id,title,body){document.getElementById(id)?.remove();document.body.insertAdjacentHTML('beforeend',`<div class="modal" id="${id}"><div class="dialog statement-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dialog-head"><h2>${title}</h2><button class="close" onclick="document.getElementById('${id}').remove()">×</button></div>${body}</div></div>`)}
 function line(item={}){return `<tr><td><input class="ws-description" aria-label="شرح کار" value="${esc(item.description||'')}" placeholder="مثلاً دیوارچینی"></td><td><input class="ws-quantity" aria-label="مقدار" inputmode="decimal" value="${esc(item.quantity??'')}" oninput="refreshWorkStatementTotal()"></td><td><input class="ws-unit" aria-label="واحد" list="wsUnits" value="${esc(item.unit||'متر مربع')}"></td><td><input class="ws-rate" aria-label="قیمت واحد تومان" inputmode="decimal" value="${esc(groupedPrice(item.rate??''))}" oninput="formatStatementPrice(this);refreshWorkStatementTotal()"></td><td class="ws-line-total">—</td><td><button type="button" class="btn danger" aria-label="حذف ردیف" onclick="this.closest('tr').remove();refreshWorkStatementTotal()">×</button></td></tr>`}
 window.addWorkStatementLine=function(){document.querySelector('#wsItems tbody')?.insertAdjacentHTML('beforeend',line());refreshWorkStatementTotal()};
 window.refreshWorkStatementTotal=function(){let sum=0;document.querySelectorAll('#wsItems tbody tr').forEach(tr=>{const q=number(tr.querySelector('.ws-quantity').value),r=number(tr.querySelector('.ws-rate').value),value=Math.round(q*r);tr.querySelector('.ws-line-total').textContent=Number.isSafeInteger(value)&&value>=0?money(value):'—';if(Number.isSafeInteger(value)&&value>=0)sum+=value});const out=document.getElementById('wsTotal');if(out)out.textContent='جمع صورت‌وضعیت: '+money(sum);if(el("wsAg"))showPeriod(sum)};
 window.openWorkStatement=function(personId='',project='',id=''){
  const s=all().find(s=>eq(s.id,id));editing=s?s.id:null;
  if(!s&&!project){const p=db.people.find(p=>eq(p.id,personId));if(p?.project&&db.projects.some(x=>x.name===p.project))project=p.project}
  modal('workStatementEditor',s?'ویرایش صورت‌وضعیت':'صورت‌وضعیت جدید',`<div class="statement-actions statement-print-actions"><button type="button" class="btn primary" onclick="printWorkStatementEditor()">چاپ / ذخیره PDF</button><small>پیش‌نمایش اطلاعات فعلی فرم؛ چاپ، صورت‌وضعیت را ذخیره یا در حساب اعمال نمی‌کند.</small></div><div class="form-grid">${field('پیمانکار',`<select id="wsPerson">${opts(db.people,s?.personId??s?.contractorId??personId,'پیمانکار را انتخاب کن')}</select>`)}${field('پروژه',`<select id="wsProject">${projectOpts(projectFor(s||{})?.name||s?.project||project)}</select>`)}${field('عنوان',`<input id="wsTitle" value="${esc(s?.title||'')}" placeholder="مثلاً صورت‌وضعیت شماره ۱ دیوارچینی">`)}${field('تاریخ شمسی',`<input id="wsDate" data-persian-calendar="1" onclick="PeymanyarCalendar.open(this)" value="${esc(s?.date||normalizeDateValue(todayFa()))}" placeholder="۱۴۰۵/۰۷/۰۱">`)}${field('وضعیت',`<select id="wsStatus"><option value="draft" ${s?.status!=='approved'?'selected':''}>پیش‌نویس؛ در حساب منظور نشود</option><option value="approved" ${s?.status==='approved'?'selected':''}>تأییدشده؛ در حساب منظور شود</option></select>`)}${field('توضیحات',`<textarea id="wsNote">${esc(s?.note||'')}</textarea>`)}${field('قرارداد',`<select id="wsAg" onchange="agPick('ws')"></select>`)}</div><section id="agCalc" class="statement-person-panel" hidden><div id="agNumbers"></div><div class="form-grid"><label>روش محاسبه<select id="agMode"><option value="period">مبلغ همین دوره</option><option value="sum">مبلغ تجمعی با این دوره</option><option value="percent">درصد تجمعی از مبلغ اصلاح‌شده</option></select></label>${input('agTarget','مبلغ تومان یا درصد')}</div><button type="button" class="btn" onclick="agCompute()">محاسبه و درج کارکرد دوره</button></section><p>مبلغ‌ها به تومان است. هر صورت‌وضعیت، کار همین دوره را وارد کن؛ کار صورت‌وضعیت‌های قبلی را دوباره نیاور.</p><datalist id="wsUnits">${['متر مربع','متر طول','متر مکعب','عدد','کیلوگرم','تن','روز','ساعت','مقطوع'].map(u=>`<option value="${u}">`).join('')}</datalist><div class="ledger-scroll"><table class="ledger-table" id="wsItems"><thead><tr><th>شرح کار</th><th>مقدار</th><th>واحد</th><th>قیمت واحد (تومان)</th><th>مبلغ کل</th><th>حذف</th></tr></thead><tbody>${(s?.items?.length?s.items:[{}]).map(line).join('')}</tbody></table></div><button class="btn" onclick="addWorkStatementLine()">＋ ردیف کار</button><h3 id="wsTotal"></h3><button class="btn primary" onclick="saveWorkStatement('approved')">تأیید و اعمال در حساب</button><button class="btn" onclick="saveWorkStatement('draft')">ذخیره فقط پیش‌نویس</button><button class="btn" onclick="document.getElementById('workStatementEditor').remove()">انصراف</button>`);initAg('ws',s);
 };
 function readStatementEditor(requestedStatus){
  const p=db.people.find(p=>eq(p.id,v('wsPerson'))),project=v('wsProject'),title=v('wsTitle'),d=date(v('wsDate')),status=['approved','draft'].includes(requestedStatus)?requestedStatus:v('wsStatus');
  const linkedProject=db.projects.filter(p=>p.name===project);if(!p||!project||linkedProject.length!==1||!title||!d){toast('پیمانکار، پروژه، عنوان و تاریخ معتبر را وارد کن');return null}
  const items=[...document.querySelectorAll('#wsItems tbody tr')].map(tr=>({description:tr.querySelector('.ws-description').value.trim(),quantity:number(tr.querySelector('.ws-quantity').value),unit:tr.querySelector('.ws-unit').value.trim(),rate:number(tr.querySelector('.ws-rate').value)}));
  if(!items.length||items.some(i=>!i.description||!i.unit||!Number.isFinite(i.quantity)||i.quantity<=0||!Number.isFinite(i.rate)||i.rate<0||!Number.isSafeInteger(Math.round(i.quantity*i.rate)))){toast('شرح، واحد، مقدار مثبت و قیمت معتبر هر ردیف را وارد کن');return null}
  const id=editing??uid(),old=all().find(s=>eq(s.id,id)),record={...old,id,personId:p.id,contractorId:p.id,party:p.name,project,projectId:linkedProject[0].id,title,date:d,status:status==='approved'?'approved':'draft',items,note:v('wsNote')};
  if(!Number.isSafeInteger(total(record))){toast('مبلغ صورت‌وضعیت بیش از حد مجاز است');return null}
  if(!connect(record,old,'ws'))return null;return record;
 }
 window.printWorkStatementEditor=function(){const record=readStatementEditor();if(record)printStatement(record)};
 window.saveWorkStatement=function(requestedStatus){
  const record=readStatementEditor(requestedStatus);if(!record)return;
  const {id,title,project}=record,p=db.people.find(p=>eq(p.id,record.personId)),linkedProject=db.projects.filter(p=>eq(p.id,record.projectId));
  if(record.status==='approved'&&!confirm(`صورت‌وضعیت «${title}» به مبلغ ${money(total(record))} در بستانکاری ${p.name} منظور شود؟`))return;
  if(!commit(draft=>{draft.workStatements=(draft.workStatements||[]).filter(s=>!eq(s.id,id));draft.workStatements.push(record);const person=draft.people.find(x=>eq(x.id,p.id));person.projects=[...new Set([person.project,...(person.projects||[]),project].filter(Boolean))];person.projectIds=[...new Set([...(person.projectIds||[]),linkedProject[0].id])]}))return;
  document.getElementById('workStatementEditor').remove();editing=null;render();toast(record.status==='approved'?'صورت‌وضعیت تأیید و در حساب منظور شد':'پیش‌نویس ذخیره شد؛ هنوز در حساب منظور نشده');
 };
 window.deleteWorkStatement=function(id){const s=all().find(s=>eq(s.id,id));if(!s||!canRemove(s)||!confirm(`صورت‌وضعیت «${s.title}» حذف شود؟\nمبلغ آن از بستانکاری پیمانکار حذف می‌شود؛ پرداخت‌ها باقی می‌مانند.`))return;if(commit(d=>{d.workStatements=(d.workStatements||[]).filter(r=>!eq(r.id,id))})){render();toast('صورت‌وضعیت حذف شد')}};
 function summary(a){return `<div class="ledger-summary"><div><small>کار تأییدشده و حق مدیریت</small><strong>${money(a.earned)}</strong></div><div><small>پرداخت و چک تحویلی</small><strong>${money(a.paid)}</strong></div><div><small>برگشت وجه از پیمانکار</small><strong>${money(a.refund)}</strong></div><div><small>${a.balance>0?'مانده طلب پیمانکار':a.balance<0?'اضافه‌دریافت / بدهی پیمانکار':'تسویه'}</small><strong>${money(Math.abs(a.balance))}</strong></div></div>${a.pending?`<p>از مبلغ پرداخت‌ها، ${money(a.pending)} چک تحویلیِ وصول‌نشده است.</p>`:''}`}
 function eventsTable(a){let balance=0;return `<div class="ledger-scroll"><table class="ledger-table"><thead><tr><th>تاریخ</th><th>پروژه</th><th>شرح</th><th>بستانکار پیمانکار</th><th>بدهکار پیمانکار</th><th>مانده طلب (+) / اضافه‌دریافت (−)</th></tr></thead><tbody>${a.events.map(e=>{balance+=e.credit-e.debit;return `<tr><td>${esc(e.date||'بدون تاریخ')}</td><td>${esc(e.project)}</td><td>${esc(e.title)}</td><td>${money(e.credit)}</td><td>${money(e.debit)}</td><td>${money(balance)}</td></tr>`}).join('')||'<tr><td colspan="6">هنوز گردش حسابی وجود ندارد.</td></tr>'}</tbody></table></div>`}
 function overview(project='',to=''){
  const rows=db.people.map(person=>{const a=account(person.id,project,to),fee=window.PeymanyarManagementFees?PeymanyarManagementFees.credits(person.id,project,to).reduce((n,e)=>n+e.credit,0):0;return {person,...a,fee,statementAmount:a.earned-fee,projects:[...new Set(a.events.map(e=>projectFor(e)?.name||e.project||'بدون پروژه'))]}}).filter(r=>r.events.length);
  const sums=rows.reduce((s,r)=>{for(const k of ['earned','paid','refund','pending','fee','statementAmount'])s[k]+=r[k];s.owed+=Math.max(0,r.balance);s.advance+=Math.max(0,-r.balance);return s},{earned:0,paid:0,refund:0,pending:0,fee:0,statementAmount:0,owed:0,advance:0});
  return {rows,...sums};
 }
 function overviewBody(project='',to='',links=true){const data=overview(project,to);return `<p>${esc(project||'همه پروژه‌ها')} • تا ${esc(to||'آخرین ثبت')} • مبالغ به تومان</p><div class="ledger-summary"><div><small>صورت‌وضعیت تأییدشده</small><strong>${money(data.statementAmount)}</strong></div><div><small>حق مدیریت پیمان</small><strong>${money(data.fee)}</strong></div><div><small>کل بدهی ما به اشخاص</small><strong data-balance-total="owed">${money(data.owed)}</strong></div><div><small>کل طلب ما از اشخاص</small><strong data-balance-total="receivable">${money(data.advance)}</strong></div></div><p>بستانکار: شخص از ما طلب دارد. بدهکار: شخص اضافه‌دریافت دارد. مانده = صورت‌وضعیت تأییدشده + حق مدیریت − پرداخت و چک تحویلی + برگشت وجه. پیش‌نویس‌ها و مبلغ قرارداد در این محاسبه نیستند؛ ماندهٔ اشخاص مختلف با هم تهاتر نمی‌شود.</p><div class="ledger-scroll"><table class="ledger-table contractor-overview"><thead><tr>${['شخص','پروژه','صورت‌وضعیت تأییدشده','حق مدیریت','پرداخت / چک','برگشت وجه','چک وصول‌نشده','بدهی ما؛ شخص بستانکار','طلب ما؛ شخص بدهکار','وضعیت شخص'].map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${data.rows.map(r=>`<tr data-account-person="${esc(String(r.person.id))}"><td>${links?`<button class="ledger-name" onclick="openContractorAccount(${Number(r.person.id)},${esc(JSON.stringify(project))},${esc(JSON.stringify(to))})">${esc(r.person.name)} — ریز حساب</button>`:esc(r.person.name)}</td><td>${r.projects.map(name=>links&&db.projects.some(p=>p.name===name)?`<button class="ledger-name" onclick="openContractorAccount(${Number(r.person.id)},${esc(JSON.stringify(name))},${esc(JSON.stringify(to))})">${esc(name)}</button>`:esc(name)).join('، ')}</td><td>${money(r.statementAmount)}</td><td>${money(r.fee)}</td><td>${money(r.paid)}</td><td>${money(r.refund)}</td><td>${money(r.pending)}</td><td>${money(Math.max(0,r.balance))}</td><td>${money(Math.max(0,-r.balance))}</td><td>${r.balance>0?'بستانکار':r.balance<0?'بدهکار':'تسویه'}</td></tr>`).join('')||'<tr><td colspan="10">هنوز صورت‌وضعیت تأییدشده، حق مدیریت یا پرداختی متصل به اشخاص در این محدوده وجود ندارد.</td></tr>'}</tbody><tfoot><tr><th colspan="2">جمع</th>${[data.statementAmount,data.fee,data.paid,data.refund,data.pending,data.owed,data.advance].map(n=>`<th>${money(n)}</th>`).join('')}<th>ماندهٔ هر شخص جداست</th></tr></tfoot></table></div><p>هر شخص یک ردیف دارد؛ در حالت همه پروژه‌ها ماندهٔ کل همان شخص نمایش داده می‌شود. برای دیدن ریز هر پروژه روی نام پروژه بزن. چک تحویلی از طلب کم شده و مبلغ وصول‌نشده‌اش جدا نمایش داده می‌شود؛ وصول دوباره از طلب کم نمی‌کند. فقط اسناد متصل به پروندهٔ اشخاص در جدول هستند.</p>`}
 window.openContractorOverview=function(project='',to=''){modal('contractorOverview','حساب کل بدهکار و بستانکار اشخاص',`<form class="ledger-filters" onsubmit="event.preventDefault();applyContractorOverview()"><label>پروژه<select id="coProject">${projectOpts(project,'همه پروژه‌ها')}</select></label><label>تا تاریخ شمسی<input id="coTo" data-persian-calendar="1" onclick="PeymanyarCalendar.open(this)" value="${esc(to)}" placeholder="همه تاریخ‌ها"></label><button class="btn primary">اعمال فیلتر</button></form>${overviewBody(project,to)}<div class="statement-actions"><button class="btn" onclick="printContractorOverview(${esc(JSON.stringify(project))},${esc(JSON.stringify(to))})">چاپ / PDF</button><button class="btn" onclick="exportContractorOverview(${esc(JSON.stringify(project))},${esc(JSON.stringify(to))})">CSV / اکسل</button></div>`)};
 window.applyContractorOverview=function(){const project=v('coProject'),to=v('coTo');if(to&&!date(to))return toast('تاریخ پایان معتبر وارد کن');openContractorOverview(project,to?date(to):'')};
 window.printContractorOverview=function(project='',to=''){print('حساب کل بدهکار و بستانکار اشخاص',overviewBody(project,to,false))};
 window.exportContractorOverview=function(project='',to=''){const a=overview(project,to),rows=[['حساب کل بدهکار و بستانکار اشخاص',project||'همه پروژه‌ها','تا '+(to||'آخرین ثبت'),'مبالغ به تومان'],['شخص','پروژه','صورت‌وضعیت تأییدشده','حق مدیریت','پرداخت / چک','برگشت وجه','چک وصول‌نشده','بدهی ما؛ شخص بستانکار','طلب ما؛ شخص بدهکار','وضعیت شخص'],...a.rows.map(r=>[r.person.name,r.projects.join('، '),r.statementAmount,r.fee,r.paid,r.refund,r.pending,Math.max(0,r.balance),Math.max(0,-r.balance),r.balance>0?'بستانکار':r.balance<0?'بدهکار':'تسویه']),['جمع','',a.statementAmount,a.fee,a.paid,a.refund,a.pending,a.owed,a.advance,'']];const cell=x=>{const s=typeof x==='string'&&/^[=+\-@\t\r]/.test(x)?"'"+x:String(x);return '"'+s.replaceAll('"','""')+'"'};download('peymanyar-contractor-balances.csv','\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8')};
 function overviewPanel(project=''){return `<section class="statement-person-panel statement-overview-panel"><h3>حساب کل بدهکار و بستانکار اشخاص</h3>${overviewBody(project)}<div class="statement-actions"><button class="btn primary" onclick="showWorkStatements('',${esc(JSON.stringify(project))})">صورت‌وضعیت‌ها / ثبت جدید</button><button class="btn" onclick="openContractorOverview(${esc(JSON.stringify(project))})">فیلتر پروژه و تاریخ / چاپ / اکسل</button></div></section>`}
 window.workStatementFilter=function(){const d=v('statementTo');if(d&&!date(d))return toast('تاریخ پایان معتبر وارد کن');filterPerson=v('statementPerson');filterProject=v('statementProject');cutoff=d?date(d):'';render()};
 function listView(){const rows=all().filter(s=>(!filterPerson||eq(s.personId,filterPerson))&&projectMatch(s,filterProject)&&(!cutoff||date(s.date)&&date(s.date)<=cutoff)).slice().sort((a,b)=>b.date.localeCompare(a.date));const a=filterPerson?account(filterPerson,filterProject,cutoff):null;
  return layout(`<div class="ledger-context"><h2>صورت‌وضعیت پیمانکاران</h2>${agBtn}<button class="btn primary" onclick="openWorkStatement(${esc(JSON.stringify(filterPerson))},${esc(JSON.stringify(filterProject))})">＋ صورت‌وضعیت جدید</button><button class="btn" onclick="openContractorPayment(${esc(JSON.stringify(filterPerson))},${esc(JSON.stringify(filterProject))})">＋ پرداخت / چک</button></div><form class="ledger-filters" onsubmit="event.preventDefault();workStatementFilter()"><label>پیمانکار<select id="statementPerson">${opts(db.people,filterPerson,'همه پیمانکاران')}</select></label><label>پروژه<select id="statementProject">${projectOpts(filterProject,'همه پروژه‌ها')}</select></label><label>تا تاریخ شمسی<input id="statementTo" data-persian-calendar="1" onclick="PeymanyarCalendar.open(this)" value="${esc(cutoff)}" placeholder="همه تاریخ‌ها"></label><button class="btn primary">اعمال فیلتر</button></form><p>فقط صورت‌وضعیت‌های تأییدشده در طلب منظور می‌شوند. مانده حساب عمومی شامل سپرده است. برای خالص قابل پرداخت، «قرارداد و کارکرد» را باز کنید. مبلغ قرارداد، جداست و دوباره به طلب اضافه نمی‌شود.</p>${a?summary(a)+`<button class="btn" onclick="openContractorAccount(${esc(JSON.stringify(filterPerson))},${esc(JSON.stringify(filterProject))},${esc(JSON.stringify(cutoff))})">گزارش بدهکار / بستانکار و چاپ</button>`:overviewBody(filterProject,cutoff)+`<button class="btn" onclick="openContractorOverview(${esc(JSON.stringify(filterProject))},${esc(JSON.stringify(cutoff))})">گزارش تجمیعی / چاپ / اکسل</button>`}<div class="phone-list">${rows.map(s=>`<article class="phone-row"><div class="phone-row-head"><strong>${esc(s.title)}</strong><span class="pill">${s.status==='approved'?'تأییدشده':'پیش‌نویس'}</span></div><p>${esc(s.party)} • ${esc(s.project)} • ${esc(s.date)}</p><strong>${money(total(s))}</strong>${periodText(s)}<div class="statement-actions"><button class="btn" onclick="openWorkStatement('', '',${Number(s.id)})">ویرایش / تأیید</button><button class="btn" onclick="printWorkStatement(${Number(s.id)})">چاپ / PDF</button><button class="btn danger" onclick="deleteWorkStatement(${Number(s.id)})">حذف</button></div></article>`).join('')||empty()}</div>`,'صورت‌وضعیت');
 }
 function print(title,body){const w=window.openPrintPreview();if(!w)return toast('اجازهٔ پنجرهٔ چاپ را فعال کن');w.document.write(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Tahoma;margin:24px;color:#17362f}table{width:100%;border-collapse:collapse;font-size:11px}td,th{padding:8px;border:1px solid #aaa;text-align:right}thead{display:table-header-group}tr{break-inside:avoid}.ledger-summary{display:flex;gap:20px;flex-wrap:wrap}.ledger-summary small{display:block}button{padding:12px}@media print{button{display:none}}@page{size:A4 landscape;margin:12mm}</style><button onclick="window.print()">چاپ / ذخیره PDF</button><h1>${esc(title)}</h1>${body}</html>`);w.document.close()}
 window.printWorkStatement=function(id){const s=all().find(s=>eq(s.id,id));if(s)printStatement(s)};
 function printStatement(s){print(s.title,`<p>پیمانکار: ${esc(s.party)} • پروژه: ${esc(s.project)} • تاریخ: ${esc(s.date)} • ${s.status==='approved'?'تأییدشده':'پیش‌نویس'}</p><p>مبالغ به تومان</p><table><thead><tr><th>شرح</th><th>مقدار</th><th>واحد</th><th>قیمت واحد</th><th>مبلغ کل</th></tr></thead><tbody>${s.items.map(i=>`<tr><td>${esc(i.description)}</td><td>${fa(i.quantity)}</td><td>${esc(i.unit)}</td><td>${money(i.rate)}</td><td>${money(Math.round(i.quantity*i.rate))}</td></tr>`).join('')}</tbody></table><h3>جمع کل: ${money(total(s))}</h3>${periodText(s)}<p>${esc(s.note||'').replace(/\n/g,'<br>')}</p><p>امضای پیمانکار: __________　 تأیید مدیر پروژه: __________</p>`)};
 window.openContractorAccount=function(personId,project='',to=''){const p=db.people.find(p=>eq(p.id,personId));if(!p)return;const a=account(personId,project,to);modal('contractorAccount','حساب پیمانکار: '+esc(p.name),`<p>${esc(project||'همه پروژه‌ها')} • تا ${esc(to||'آخرین ثبت')} • مبالغ به تومان</p>${summary(a)}${eventsTable(a)}<button class="btn" onclick="printContractorAccount(${Number(personId)},${esc(JSON.stringify(project))},${esc(JSON.stringify(to))})">چاپ / PDF</button>`)};
 window.printContractorAccount=function(id,project='',to=''){const p=db.people.find(p=>eq(p.id,id));if(!p)return;const a=account(id,project,to);print('حساب پیمانکار '+p.name,`<p>${esc(project||'همه پروژه‌ها')} • تا ${esc(to||'آخرین ثبت')} • مبالغ به تومان</p>${summary(a)}${eventsTable(a)}`)};
 window.openContractorPayment=function(personId='',project='',id=''){
  const old=db.transactions.find(t=>eq(t.id,id)&&t.kind==='expense');editingPayment=old?.id??null;
  const p=old?db.people.find(p=>personMatch(old,p)):db.people.find(p=>eq(p.id,personId));personId=p?.id||personId;project=old?.project||project||p?.project||'';
  const method=old?.paymentMethod||'bank',locked=old?.paymentMethod==='cheque'&&['cleared','cancelled'].includes(old.chequeStatus),disabled=locked?'disabled':'';
  modal('contractorPayment',old?'ویرایش پرداخت / چک':'ثبت پرداخت یا چک پیمانکار',`<div class="form-grid">${field('پیمانکار',`<select id="cpPerson" ${disabled}>${opts(db.people,personId,'پیمانکار را انتخاب کن')}</select>`)}${field('پروژه',`<select id="cpProject" ${disabled}>${projectOpts(project)}</select>`)}${field('مبلغ (تومان)',`<input id="cpAmount" oninput="formatStatementPrice(this)" inputmode="decimal" ${disabled} value="${esc(old?fa(old.chequeStatus==='cancelled'?old.chequeFaceAmount||0:old.amount):'')}">`)}${field('تاریخ پرداخت / تحویل چک',`<input id="cpDate" ${disabled} value="${esc(old?.date||normalizeDateValue(todayFa()))}" data-persian-calendar="1" onclick="PeymanyarCalendar.open(this)">`)}${field('روش پرداخت',`<select id="cpMethod" ${disabled} onchange="document.getElementById('cpCheque').hidden=this.value!=='cheque'">${[['bank','واریز بانکی'],['cash','نقد'],['cheque','چک تحویلی']].map(([value,title])=>`<option value="${value}" ${method===value?'selected':''}>${title}</option>`).join('')}</select>`)}${field('بابت',`<input id="cpNote" value="${esc(old?.note||'')}" placeholder="مثلاً علی‌الحساب دیوارچینی">`)}${field('قرارداد',`<select id="cpAg" onchange="agPick('cp')"></select>`)}${field('تخصیص به دوره','<select id="cpCert"></select>')}</div><div id="cpCheque" ${method!=='cheque'?'hidden':''}><div class="form-grid">${field('شماره / شناسه چک',`<input id="cpNumber" value="${esc(old?.chequeNumber||'')}">`)}${field('بانک',`<input id="cpBank" value="${esc(old?.chequeBank||'')}">`)}${field('سررسید شمسی',`<input id="cpDue" value="${esc(old?.chequeDue||'')}" data-persian-calendar="1" onclick="PeymanyarCalendar.open(this)">`)}</div></div><p>${locked?'این چک وصول یا لغو شده است؛ مبلغ و ارتباط حساب ثابت می‌ماند. شماره، بانک، سررسید و توضیح را می‌توانی اصلاح کنی.':'پرداخت‌های قبلی خودکار در حساب منظور می‌شوند؛ آن‌ها را دوباره ثبت نکن. چک تحویلی از مانده کم می‌شود و تا وصول جدا نشان داده می‌شود.'}</p>${old?.documentId?'<p>تصویر سندِ این پرداخت حفظ می‌شود.</p>':''}<button class="btn primary" onclick="saveContractorPayment()">${old?'ذخیره ویرایش':'ثبت پرداخت'}</button>`);initAg('cp',old);
 };
 window.saveContractorPayment=function(){
  const old=editingPayment==null?null:db.transactions.find(t=>eq(t.id,editingPayment)&&t.kind==='expense');if(editingPayment!=null&&!old)return toast('این پرداخت دیگر وجود ندارد؛ پنجره را دوباره باز کن');
  const locked=old?.paymentMethod==='cheque'&&['cleared','cancelled'].includes(old.chequeStatus),p=db.people.find(p=>eq(p.id,locked?(old.personId??old.contractorId??knownPerson(old.party)?.id):v('cpPerson'))),project=locked?old.project:v('cpProject'),amount=locked?old.amount:number(v('cpAmount')),d=locked?old.date:date(v('cpDate')),method=locked?'cheque':v('cpMethod'),cheque=method==='cheque',numberKey=digits(v('cpNumber')).replace(/\s/g,''),bank=v('cpBank');
  if(!p||(!locked&&!db.projects.some(p=>p.name===project))||!d||!Number.isSafeInteger(amount)||(!locked&&amount<=0)||!['bank','cash','cheque'].includes(method))return toast('پیمانکار، پروژه، تاریخ و مبلغ معتبر را وارد کن');
  if(cheque&&(!numberKey||!date(v('cpDue'))))return toast('شماره چک و سررسید معتبر را وارد کن');
  if(cheque&&db.transactions.some(t=>!eq(t.id,old?.id)&&t.paymentMethod==='cheque'&&digits(t.chequeNumber).replace(/\s/g,'')===numberKey&&t.chequeBank===bank&&t.chequeStatus!=='cancelled'))return toast('این چک قبلاً ثبت شده است؛ وضعیت همان چک را تغییر بده');
  const record={...old,id:old?.id??uid(),personId:p.id,contractorId:p.id,party:p.name,project,projectId:db.projects.find(p=>p.name===project)?.id??old?.projectId??null,amount,date:d,kind:'expense',category:cheque?'پرداخت با چک':old?.paymentMethod==='cheque'?'پرداخت پیمانکار':old?.category||'پرداخت پیمانکار',note:v('cpNote'),paymentMethod:method,status:'کامل'};
  if(!connect(record,old,'cp'))return;
  if(cheque)Object.assign(record,{chequeNumber:numberKey,chequeBank:bank,chequeDue:date(v('cpDue')),chequeStatus:old?.chequeStatus||'delivered'});else for(const key of ['chequeNumber','chequeBank','chequeDue','chequeStatus','chequeFaceAmount','chequeCancelledDate','chequeClearedDate'])delete record[key];
  if(old&&!confirm('ویرایش روی همان پرداخت ذخیره شود؟ مبلغ جدید جایگزین مبلغ قبلی می‌شود و سند پیوست حفظ می‌شود.'))return;
  if(!commit(draft=>{if(old){const i=draft.transactions.findIndex(t=>eq(t.id,old.id));if(i<0)throw Error('missing payment');draft.transactions[i]=record}else draft.transactions.push(record)}))return;
  document.getElementById('contractorPayment').remove();editingPayment=null;render();toast(old?'همان پرداخت اصلاح شد؛ ثبت تکراری ایجاد نشد':'پرداخت ثبت و از مانده پیمانکار کم شد');
 };
 const oldRecordEditor=openRecordEditor;openRecordEditor=function(kind,id){const tx=kind==='transaction'?db.transactions.find(t=>eq(t.id,id)):kind==='document'?db.transactions.find(t=>eq(t.documentId,id)):null;if(tx?.paymentMethod==='cheque')return openContractorPayment('', '',tx.id);return oldRecordEditor(kind,id)};
 window.setContractorCheque=function(id,status){if(!['cleared','cancelled'].includes(status))return;const t=db.transactions.find(t=>eq(t.id,id));if(!t||t.paymentMethod!=='cheque'||t.chequeStatus!=='delivered')return;if(!confirm(status==='cleared'?'همین چک وصول‌شده علامت بخورد؟ مبلغ دوباره ثبت نمی‌شود.':'تحویل این چک لغو شود و مبلغ به مانده طلب برگردد؟'))return;if(!commit(d=>{const row=d.transactions.find(t=>eq(t.id,id));row.chequeStatus=status;row[status==='cancelled'?'chequeCancelledDate':'chequeClearedDate']=date(todayFa());if(status==='cancelled'){row.chequeFaceAmount=row.amount;row.amount=0;row.note=(row.note||'')+' — چک لغوشده'}}))return;render();toast('وضعیت همان چک تغییر کرد')};
 function statementList(p,project){const records=all().filter(r=>personMatch(r,p)&&projectMatch(r,project)).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));return `<section class="statement-records"><h4>صورت‌وضعیت‌های ثبت‌شده (${fa(records.length)})</h4>${records.map(r=>`<article class="phone-row" data-statement-id="${esc(String(r.id))}"><strong>${esc(r.title)}</strong><p>${esc(projectFor(r)?.name||r.project)} • ${esc(r.date)} • ${money(total(r))}</p><span class="pill">${r.status==='approved'?'تأییدشده؛ منظور در حساب':'پیش‌نویس؛ منتظر تأیید'}</span><button class="btn" onclick="openWorkStatement('', '',${esc(JSON.stringify(r.id))})">دیدن / ویرایش / تأیید</button><button class="btn" onclick="printWorkStatement(${esc(JSON.stringify(r.id))})">چاپ / ذخیره PDF</button></article>`).join('')||'<p>هنوز صورت‌وضعیتی ثبت نشده است.</p>'}</section>`}
 function personPanel(p,project){const a=account(p.id,project),checks=db.transactions.filter(t=>personMatch(t,p)&&projectMatch(t,project)&&t.paymentMethod==='cheque'&&t.chequeStatus==='delivered');return `<section class="statement-person-panel"><h3>صورت‌وضعیت و مانده پیمانکار</h3>${summary(a)}<div class="statement-actions"><button class="btn primary" onclick="openWorkStatement(${Number(p.id)},${esc(JSON.stringify(project))})">＋ صورت‌وضعیت</button><button class="btn" onclick="openContractorPayment(${Number(p.id)},${esc(JSON.stringify(project))})">＋ پرداخت / چک</button><button class="btn" onclick="openContractorAccount(${Number(p.id)},${esc(JSON.stringify(project))})">گزارش بدهکار / بستانکار</button><button class="btn" onclick="showWorkStatements(${Number(p.id)},${esc(JSON.stringify(project))})">فهرست و گزارش تا تاریخ</button></div>${checks.map(t=>`<p>چک ${esc(t.chequeNumber)} • ${money(t.amount)} • سررسید ${esc(t.chequeDue)} <button class="btn" onclick="setContractorCheque(${Number(t.id)},'cleared')">وصول شد</button> <button class="btn danger" onclick="setContractorCheque(${Number(t.id)},'cancelled')">لغو تحویل</button></p>`).join('')}${statementList(p,project)}${paymentList(p,project)}</section>`}
 function paymentList(p,project){const rows=db.transactions.filter(t=>t.kind==='expense'&&personMatch(t,p)&&projectMatch(t,project)).slice().sort((a,b)=>(date(b.date)||'').localeCompare(date(a.date)||''));return `<details class="statement-payment-list"><summary>پرداخت‌ها و چک‌ها — مشاهده و ویرایش (${fa(rows.length)})</summary><div class="ledger-scroll"><table class="ledger-table"><thead><tr><th>تاریخ</th><th>پروژه</th><th>مبلغ</th><th>روش / وضعیت</th><th>بابت</th><th>ویرایش</th></tr></thead><tbody>${rows.map(t=>`<tr><td>${esc(t.date)}</td><td>${esc(t.project)}</td><td>${money(t.chequeStatus==='cancelled'?t.chequeFaceAmount||0:t.amount)}</td><td>${t.paymentMethod==='cheque'?`چک ${esc(t.chequeNumber)} — ${{delivered:'تحویل‌شده',cleared:'وصول‌شده',cancelled:'لغوشده'}[t.chequeStatus]||'ثبت‌شده'}`:t.paymentMethod==='cash'?'نقد':'پرداخت / واریز'}</td><td>${esc(t.note||t.category)}</td><td><button class="btn" onclick="openContractorPayment('', '',${Number(t.id)})">ویرایش همین پرداخت</button></td></tr>`).join('')||'<tr><td colspan="6">پرداختی ثبت نشده است.</td></tr>'}</tbody></table></div></details>`}
 window.showWorkStatements=function(personId='',project=''){filterPerson=String(personId||'');filterProject=project;cutoff='';go('statements')};
 const oldPeople=people;people=function(){const holder=document.createElement('div');holder.innerHTML=oldPeople();holder.querySelectorAll('.project-card-button[onclick]').forEach(card=>{const id=card.getAttribute('onclick').match(/^openPerson\((\d+)\)$/)?.[1],p=db.people.find(p=>eq(p.id,id)),grid=card.querySelector('.contract-grid');if(!p||!grid)return;const a=account(p.id);grid.innerHTML=`<span>صورت‌وضعیت تأییدشده ${money(a.earned)}</span><span>پرداخت ${money(a.paid-a.refund)}</span><strong>${a.balance>=0?'مانده طلب':'اضافه‌دریافت'} ${money(Math.abs(a.balance))}</strong>`});return holder.innerHTML};
 const oldPerson=personDetail;personDetail=function(){const p=db.people.find(p=>eq(p.id,selectedPersonId));const html=oldPerson();if(!p)return html;const holder=document.createElement('div');holder.innerHTML=html;const project=holder.querySelector('.ledger-context select')?.value||'';holder.querySelector('.ledger-panel')?.insertAdjacentHTML('beforebegin',personPanel(p,project));return holder.innerHTML};
 const oldProject=projectDetail;projectDetail=function(){const html=oldProject(),p=db.projects.find(p=>eq(p.id,selectedProjectId));if(!p)return html;const holder=document.createElement('div');holder.innerHTML=html;holder.querySelector('.ledger-panel')?.insertAdjacentHTML('beforebegin',overviewPanel(p.name));return holder.innerHTML};
 const oldFinance=finance;finance=function(){const holder=document.createElement('div');holder.innerHTML=oldFinance();holder.querySelector('.ledger-panel')?.insertAdjacentHTML('beforebegin',overviewPanel());return holder.innerHTML};
 const oldRender=render;render=function(){let result;if(page==='statements')document.getElementById('app').innerHTML=listView();else result=oldRender();const app=document.getElementById('app');if(app){if(page==='contracts'&&!app.querySelector('[data-ag-hub]'))(app.querySelector('.section-head')||app.querySelector('main')||app).insertAdjacentHTML('afterbegin',agBtn);const nav=app.querySelector('.desktop-sidebar nav');if(nav&&!nav.querySelector('[data-work-statements]'))nav.insertAdjacentHTML('beforeend','<button data-work-statements onclick="showWorkStatements()">▤ صورت‌وضعیت‌ها</button>');if(['people','finance','projectDetail','personDetail'].includes(page)){const context=app.querySelector('.ledger-context,.section-head .toolbar');if(context&&!context.querySelector('[data-work-statements]'))context.insertAdjacentHTML('beforeend',`<button class="btn" data-work-statements onclick="showWorkStatements()">صورت‌وضعیت‌ها</button>`)}if(page==='statements')app.querySelector('main')?.insertAdjacentHTML('afterbegin','<button class="back-btn" onclick="go(\'people\')">← افراد و پیمانکاران</button>')}return result};
 window.PeymanyarStatements={account,total,number,date,overview};
 const css=document.createElement('style');css.textContent='.statement-person-panel{background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px;margin:16px 0}.statement-print-actions{position:sticky;top:0;background:#fff;z-index:2;padding:10px 0;align-items:center}.statement-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.statement-dialog{width:min(1000px,96vw);max-height:90dvh;overflow:auto}.statement-dialog .ledger-scroll{max-height:45dvh;overflow:auto}.statement-dialog thead{position:sticky;top:0}.statement-dialog td input{width:140px;padding:10px;border:1px solid var(--line);border-radius:8px}.statement-dialog .ws-description{width:230px}.statement-dialog .ws-quantity{width:100px}';document.head.append(css);render();
})();



