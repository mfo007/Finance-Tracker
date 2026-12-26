(async function(){

'use strict';
const $=id=>document.getElementById(id), money=n=>new Intl.NumberFormat('ms-MY',{style:'currency',currency:'MYR',minimumFractionDigits:2}).format(n), round=n=>Math.round((n+Number.EPSILON)*100)/100, esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), sum=a=>round(a.reduce((s,v)=>s+v,0)), localDate=()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}, monthName=m=>new Intl.DateTimeFormat(english?'en-MY':'ms-MY',{month:'short',year:'numeric'}).format(new Date(m+'-01T12:00:00')), uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
function shiftCycle(m,n){const d=new Date(m+'-01T12:00:00');d.setMonth(d.getMonth()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`}
function cycleOf(date){const m=date.slice(0,7);return Number(date.slice(8,10))<25?shiftCycle(m,-1):m}
function cycleLabel(m){return `25 ${monthName(m)} – 24 ${monthName(shiftCycle(m,1))}`}
const baseCats=[['rent','Rumah sewa','expense',0,true],['internet','Internet','expense',0,true],['wife','Perbelanjaan isteri','expense',0,true],['food','Makan & barang dapur','expense',0],['fuel','Minyak & pengangkutan','expense',0],['utilities','Bil air & elektrik','expense',0],['other','Lain-lain','expense',0],['car','Kereta','debt',0,true],['motor','Motosikal','debt',0,true],['ptptn','PTPTN','debt',0,true],['card','Kad kredit','debt',0],['emergency','Dana kecemasan','saving',0],['withdraw','Pengeluaran dana kecemasan','saving',0],['cardclear','Bayar transaksi kad direkod','debt',0],['extra','Pendapatan tambahan','income',0]];
const seed=()=>({version:1,autoDebt:1,categories:baseCats.map(([id,name,type,amount,fixed])=>({id,name,type,fixed:!!fixed})),defaults:{salary:0,amounts:Object.fromEntries(baseCats.map(([id,n,t,a])=>[id,0]))},months:{},tx:[],debts:[{id:'card',initial:0,balance:0,date:''},{id:'motor',initial:0,balance:0,date:''},{id:'car',initial:0,balance:0,date:''},{id:'ptptn',initial:0,balance:0,date:''}],initialSavings:0});
bindPreferences(()=>{render();navigate('settings')});
let state=upgrade(await start('aliran.personal.finance.v1')||seed()),storageOK=true,corrupt=false;
if(!valid(state)||!extrasOK(state))throw Error('Format');
let currentCycleKey=cycleOf(localDate()),month=currentCycleKey,tab='home',editing=null,valueTarget=null,debtNameTarget=null,toastTimer;
function valid(s){return !!s&&s.version===1&&Array.isArray(s.categories)&&s.categories.every(c=>typeof c.id==='string'&&typeof c.name==='string'&&['expense','income','saving','debt'].includes(c.type))&&new Set(s.categories.map(c=>c.id)).size===s.categories.length&&baseCats.every(([id])=>s.categories.some(c=>c.id===id))&&s.defaults&&Number.isFinite(s.defaults.salary)&&s.defaults.salary>=0&&s.defaults.amounts&&s.months&&typeof s.months==='object'&&[s.defaults,...Object.values(s.months)].every(b=>b&&Number.isFinite(b.salary)&&b.salary>=0&&b.amounts&&Object.values(b.amounts).every(v=>Number.isFinite(v)&&v>=0))&&Array.isArray(s.tx)&&s.tx.every(t=>t&&typeof t.id==='string'&&s.categories.some(c=>c.id===t.cat&&c.type===t.type)&&Number.isFinite(t.amount)&&t.amount>0&&/^\d{4}-\d{2}-\d{2}$/.test(t.date)&&typeof t.note==='string'&&typeof t.method==='string'&&(t.principal===undefined||(Number.isFinite(t.principal)&&t.principal>=0&&t.principal<=t.amount)))&&Array.isArray(s.debts)&&new Set(s.debts.map(d=>d.id)).size===s.debts.length&&['car','motor','card','ptptn'].every(id=>s.debts.some(d=>d.id===id))&&s.debts.every(d=>d&&typeof d.id==='string'&&d.id!=='cardclear'&&s.categories.some(c=>c.id===d.id&&c.type==='debt')&&Number.isFinite(d.balance)&&d.balance>=0&&Number.isFinite(d.initial)&&d.initial>=0&&(d.reconciled===undefined||(Array.isArray(d.reconciled)&&d.reconciled.every(x=>typeof x==='string')))&&(d.closed===undefined||(d.closed&&typeof d.closed.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d.closed.date)&&Number.isFinite(d.closed.amount)&&d.closed.amount>=0)))&&s.categories.filter(c=>c.type==='debt'&&c.id!=='cardclear').every(c=>s.debts.some(d=>d.id===c.id))&&Number.isFinite(s.initialSavings)&&s.initialSavings>=0}
function upgrade(s){if(s.autoDebt!==1){s.debts.forEach(d=>d.reconciled=s.tx.map(t=>t.id));s.autoDebt=1;}return s}
function debtDelta(t,id){if(t.type==='debt'&&(t.cat===id||(id==='card'&&t.cat==='cardclear')))return -(t.principal??t.amount);if(id==='card'&&t.type==='expense'&&t.method==='Kad kredit')return t.amount;return 0}
function rawDebtBalance(d,tx=state.tx){const skip=new Set(d.reconciled||[]);return Math.max(0,round(d.balance+sum(tx.filter(t=>!skip.has(t.id)).map(t=>debtDelta(t,d.id)))))}
function debtBalance(d,tx=state.tx){return d.closed?0:rawDebtBalance(d,tx)}
function closedDebt(id){return state.debts.find(d=>d.id===(id==='cardclear'?'card':id))?.closed}
function linkedDebt(t){return t?.type==='debt'?(t.cat==='cardclear'?'card':t.cat):t?.type==='expense'&&t.method==='Kad kredit'?'card':null}
function closeDebt(id,date=localDate()){let d=state.debts.find(d=>d.id===id);if(!d||d.closed)return false;d.closed={date,amount:rawDebtBalance(d)};return true}
function reopenDebt(id){let d=state.debts.find(d=>d.id===id);if(!d?.closed)return false;delete d.closed;return true}
function accountName(a){return english&&a.id==='main'&&a.name==='Utama'?'Main':a.name}
function categoryName(c){return baseCats.some(([id,name])=>id===c.id&&name===c.name)?tr(c.name):c.name}
function requestCloseDebt(id){let d=state.debts.find(d=>d.id===id);if(!d||d.closed)return;if(confirm(tr('Lupus hutang ')+categoryName(cat(id))+tr(' dengan baki ')+money(debtBalance(d))+tr('? Baki menjadi RM0, peruntukan dihentikan, dan rekod bayaran kekal. Ini bukan transaksi bayaran.'))){closeDebt(id);persist();render();toast(tr('Hutang dilupuskan. Boleh diaktifkan semula.'));}}
function requestReopenDebt(id){let d=state.debts.find(d=>d.id===id);if(!d?.closed)return;if(confirm(tr('Aktifkan semula ')+categoryName(cat(id))+tr('? Anggaran baki ')+money(rawDebtBalance(d))+tr(' dan bajet asal akan kembali.'))){reopenDebt(id);persist();render();toast(tr('Hutang diaktifkan semula.'));}}
function closedInCycle(id,m=month){let closed=closedDebt(id);return !!closed&&m>=cycleOf(closed.date)}
function debtTotal(){return sum(state.debts.map(d=>debtBalance(d)))}
function persist(backup=false){return saveLocal(state,backup)}
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500)}
const cat=id=>state.categories.find(c=>c.id===id)||{id,name:'Lain-lain',type:'expense'}, budget=()=>state.months[month]||state.defaults, monthly=()=>state.tx.filter(t=>cycleOf(t.date)===month), spent=(id,ts=monthly())=>sum(ts.filter(t=>t.cat===id).map(t=>t.amount)), planned=id=>closedInCycle(id)?spent(id):budget().amounts[id]||0, budgetCats=()=>state.categories.filter(c=>c.type!=='income'&&!['withdraw','cardclear'].includes(c.id)&&(!closedInCycle(c.id)||spent(c.id)>0)), countOut=t=>t.type!=='income'&&!['withdraw','cardclear'].includes(t.cat), savingsAll=()=>round(state.initialSavings+sum(state.tx.filter(t=>t.cat==='emergency').map(t=>t.amount))-sum(state.tx.filter(t=>t.cat==='withdraw').map(t=>t.amount)));
function totals(){let ts=monthly(),b=budget(),income=round(b.salary+sum(ts.filter(t=>t.type==='income').map(t=>t.amount))),expense=sum(ts.filter(t=>t.type==='expense').map(t=>t.amount)),debt=sum(ts.filter(t=>t.type==='debt'&&t.cat!=='cardclear').map(t=>t.amount)),saving=round(spent('emergency',ts)-spent('withdraw',ts)),out=round(expense+debt+saving),plan=sum(budgetCats().map(c=>planned(c.id)));return{income,expense,debt,saving,out,plan,left:round(income-out),actual:sum(ts.filter(countOut).map(t=>t.amount))}}
const bar=(actual,limit)=>`<div class="track"><i class="${actual>limit?'over':''}" style="width:${Math.max(0,Math.min(100,limit?actual/limit*100:actual>0?100:0))}%"></i></div>`;
function txHTML(ts){if(!ts.length)return (english?'<div class="empty">No transactions to show.</div>':'<div class="empty">Tiada transaksi untuk dipaparkan.</div>');return [...ts].sort((a,b)=>b.date.localeCompare(a.date)||String(b.id).localeCompare(String(a.id))).map(t=>{let sign=t.type==='income'||t.cat==='withdraw'?'+':t.cat==='cardclear'?'':'−';return `<div class="tx"><div class="tx-icon">${t.type==='income'?'↙':t.type==='debt'?'↗':t.type==='saving'?'◇':'−'}</div><div class="tx-text"><strong>${t.automatic?'↻ ':''}${esc(t.note||categoryName(cat(t.cat)))}</strong><small>${esc(categoryName(cat(t.cat)))} · ${esc(t.date.split('-').reverse().join('/'))} · ${esc(tr(t.method))}</small>${t.cat==='cardclear'?(english?'<small> · Already counted</small>':'<small> · Tidak dikira kali kedua</small>'):''}</div><span class="amount ${sign==='+'?'good':''}">${sign}${money(t.amount)}</span><button class="btn ghost small" data-edit="${esc(t.id)}" aria-label="${tr('Edit transaksi')}" >Edit</button></div>`}).join('')}
function renderHome(){let t=totals();$('hero').innerHTML=`<div class="eyebrow">${tr('Baki selepas rekod ·')} ${esc(cycleLabel(month))}</div><h2 class="${t.left<0?'bad':''}">${money(t.left)}</h2><div class="hero-grid"><div><small>${tr('Pendapatan')}</small><strong>${money(t.income)}</strong></div><div><small>${tr('Perbelanjaan')}</small><strong>${money(t.expense)}</strong></div><div><small>${tr('Hutang + simpanan')}</small><strong>${money(t.debt+t.saving)}</strong></div></div><div class="hint">${tr('Termasuk gaji asas. Bukan baki sebenar akaun bank.')}</div>`;let left=round(budget().salary-t.plan);$('metrics').innerHTML=`<div class="panel"><div class="eyebrow">${tr('Baki selepas bajet')}</div><div class="metric ${left<0?'bad':'good'}">${money(left)}</div><div class="sub">${tr('Gaji − semua bajet')}</div></div><div class="panel"><div class="eyebrow">${tr('Bajet digunakan')}</div><div class="metric">${t.plan?Math.round(t.actual/t.plan*100):0}%</div>${bar(t.actual,t.plan)}<div class="sub">${money(t.actual)} / ${money(t.plan)}</div></div>`;$('homeDebt').innerHTML=`<div class="row"><div><div class="eyebrow">${tr('Anggaran baki semua hutang')}</div><div class="metric">${money(debtTotal())}</div></div><span class="tag">AUTO</span></div>${state.debts.filter(d=>!d.closed).map(d=>`<div class="row sub"><span>${esc(categoryName(cat(d.id)))}</span><strong>${money(debtBalance(d))}</strong></div>`).join('')}`;$('categoryCaption').textContent=monthly().length+(english&&monthly().length===1?' record':tr(' rekod'));$('categoryList').innerHTML=budgetCats().filter(c=>planned(c.id)>0||spent(c.id)>0).map(c=>`<div class="cat"><div class="row"><span class="name">${esc(categoryName(c))}</span><span class="amount ${spent(c.id)>planned(c.id)?'bad':''}">${money(spent(c.id))}</span></div>${bar(spent(c.id),planned(c.id))}<div class="row sub"><span>${c.type==='debt'?tr('Sasaran hutang'):c.type==='saving'?tr('Sasaran simpanan'):tr('Bajet')} ${money(planned(c.id))}</span><span>${spent(c.id)>planned(c.id)?tr('Lebih ')+money(spent(c.id)-planned(c.id)):tr('Baki ')+money(planned(c.id)-spent(c.id))}</span></div></div>`).join('')||(english?'<div class="empty">No budgeted categories yet.</div>':'<div class="empty">Tiada kategori berbajet.</div>');$('recent').innerHTML=txHTML([...monthly()].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,5))}
function renderTransactions(){let filter=$('filter').value,q=$('search').value.toLowerCase().trim(),ts=monthly().filter(t=>(filter==='all'||t.type===filter)&&(!q||`${t.note} ${categoryName(cat(t.cat))} ${t.method} ${tr(t.method)} ${t.amount}`.toLowerCase().includes(q)));$('txSummary').textContent=`${ts.length} ${english?(ts.length===1?'transaction':'transactions'):'transaksi'} · ${cycleLabel(month)}`;$('txList').innerHTML=txHTML(ts);$('quickList').innerHTML=budgetCats().filter(c=>!closedDebt(c.id)&&(c.fixed||c.type==='debt'||c.id==='emergency')).filter(c=>planned(c.id)>0).map(c=>{let rest=Math.max(0,round(planned(c.id)-spent(c.id)));return `<div class="cat row"><div><strong>${esc(categoryName(c))}</strong><div class="sub">${money(spent(c.id))} / ${money(planned(c.id))}</div></div>${rest>0?`<button class="btn secondary small" data-quick="${esc(c.id)}" data-amount="${rest}">${english?'Record':'Rekod'} ${money(rest)}</button>`:(english?'<span class="tag">RECORDED</span>':'<span class="tag">DIREKOD</span>')}</div>`}).join('')}
function renderBudget(){let b=budget();$('salary').value=b.salary;$('budgetMonth').textContent=cycleLabel(month);$('budgetFields').innerHTML=budgetCats().map(c=>`<div class="budget-row"><div><strong>${esc(categoryName(c))}</strong><span class="sub">${c.type==='debt'?tr('Hutang'):c.type==='saving'?tr('Simpanan'):tr('Perbelanjaan')}</span></div><input type="number" inputmode="decimal" min="0" step=".01" data-budget="${esc(c.id)}" aria-label="${tr('Bajet')} ${esc(categoryName(c))}" value="${planned(c.id)}" ${closedInCycle(c.id)?'disabled':''}></div>`).join('');previewBudget()}
function previewBudget(){let vals=[...document.querySelectorAll('[data-budget]')].map(el=>Number(el.value)||0),total=sum(vals),left=round((Number($('salary').value)||0)-total);$('budgetTotal').textContent=money(total);$('budgetLeft').textContent=money(left);$('budgetLeft').className=left<0?'bad':'good'}
function readBudget(){let inputs=[$('salary'),...document.querySelectorAll('[data-budget]')];if(inputs.some(i=>!i.checkValidity()||i.value==='')){toast(tr('Masukkan amaun sah, 0 jika tiada bajet.'));return null}return{salary:round(Number($('salary').value)),amounts:{...budget().amounts,...Object.fromEntries(inputs.slice(1).filter(el=>!el.disabled).map(el=>[el.dataset.budget,round(Number(el.value))]))}}}
function renderDebts(){let total=sum(state.debts.map(d=>debtBalance(d))),orig=sum(state.debts.map(d=>d.initial)),paid=Math.max(0,orig-total);$('debtTop').innerHTML=`<div class="eyebrow">${tr('Baki hutang terkini')}</div><h2>${money(total)}</h2><div class="hero-grid"><div><small>${tr('Hutang awal')}</small><strong>${money(orig)}</strong></div><div><small>${tr('Pengurangan')}</small><strong>${money(paid)}</strong></div><div><small>${tr('Bayaran bulan ini')}</small><strong>${money(totals().debt+spent('cardclear'))}</strong></div></div><div class="hint">${tr('Kemas kini baki berdasarkan penyata terkini.')}</div>`;$('debtList').innerHTML=state.debts.filter(d=>!d.closed).map(d=>({...d,balance:debtBalance(d)})).map(d=>`<div class="panel debt-card"><div class="row"><strong>${esc(categoryName(cat(d.id)))}</strong>${d.balance===0?(english?'<span class="tag">PAID OFF</span>':'<span class="tag">SELESAI</span>'):''}</div><div class="metric">${money(d.balance)}</div>${bar(Math.max(0,d.initial-d.balance),d.initial)}<div class="row"><span class="sub">${tr('Baki asal')} ${money(d.initial)}<br>${tr('Penyata rujukan:')} ${esc(d.date||'—')}</span><div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px"><button class="btn ghost small" data-name-debt="${esc(d.id)}">${tr('Edit nama')}</button><button class="btn secondary small" data-debt="${esc(d.id)}">${tr('Semak baki')}</button><button class="btn danger small" data-close-debt="${esc(d.id)}">${tr('Lupus hutang')}</button></div></div></div>`).join('')||(english?'<div class="panel empty">No active debts.</div>':'<div class="panel empty">Tiada hutang aktif.</div>');let closed=state.debts.filter(d=>d.closed);$('closedDebts').hidden=closed.length===0;$('closedTitle').textContent=tr('Hutang dilupuskan (')+closed.length+')';$('closedList').innerHTML=closed.map(d=>`<div class="cat"><div class="row"><strong>${esc(categoryName(cat(d.id)))}</strong><span class="tag">${tr('LUPUS')}</span></div><div class="row sub"><span>${tr('Baki RM0 ·')} ${esc(d.closed.date.split('-').reverse().join('/'))}<br>${tr('Jumlah dilupuskan:')} ${money(d.closed.amount)}</span><button class="btn secondary small" data-reopen-debt="${esc(d.id)}">${tr('Aktifkan semula')}</button></div></div>`).join('');let saving=savingsAll();$('savingPanel').innerHTML=`<div class="eyebrow">${tr('Simpanan terkumpul (semua bulan)')}</div><div class="metric ${saving<0?'bad':'good'}">${money(saving)}</div>${bar(Math.max(0,saving),10000)}<div class="row sub"><span>${tr('Sasaran RM10,000')}</span><span>${money(Math.max(0,10000-saving))} ${tr('lagi')}</span></div><p class="sub">${tr('Baki awal')} ${money(state.initialSavings)} ${tr('+ deposit − pengeluaran yang direkod.')}</p><div class="split"><button class="btn secondary" data-quick="emergency" data-amount="0">${tr('+ Simpan')}</button><button class="btn ghost" data-quick="withdraw" data-amount="0">${tr('− Keluar')}</button></div>`}
function renderFast(){let sel=$('fastCat').value;$('fastCat').innerHTML=state.categories.filter(c=>c.type==='expense').map(c=>`<option value="${esc(c.id)}">${esc(categoryName(c))}</option>`).join('');$('fastCat').value=state.categories.some(c=>c.id===sel&&c.type==='expense')?sel:'food';$('quickDate').textContent=localDate().split('-').reverse().join('/')}
function fastExpense(amount,id,method,date=localDate()){amount=round(amount);if(!Number.isFinite(amount)||amount<=0||!state.categories.some(c=>c.id===id&&c.type==='expense'))return tr('Masukkan amaun dan kategori yang sah.');if(method==='Kad kredit'&&closedDebt('card'))return tr('Aktifkan semula hutang kad kredit dahulu.');if(duplicate({amount,date,cat:id}))return tr('Rekod dibatalkan.');state.tx.push({id:uid(),cat:id,type:'expense',amount,date,method,note:'',account:$('fastAccount').value});month=cycleOf(date);return null}
function render(){extras();autoUI();renderFast(); $('month').value=month;$('cycleRange').textContent=cycleLabel(month);renderHome();renderTransactions();renderBudget();renderDebts();$('storageNote').textContent=storageOK?tr('Rekod disimpan pada peranti ini.'): tr('Amaran: simpanan setempat tidak tersedia atau data tidak dapat dibaca. Eksport sandaran.')}
function navigate(t){tab=t;document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==t);document.querySelectorAll('.nav [data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));if(t==='budget')renderBudget();window.scrollTo({top:0,behavior:'instant'})}
function monthShift(n){month=shiftCycle(month,n);render()}
function fillCats(selected){let typ=$('txType').value;$('txCategory').innerHTML=state.categories.filter(c=>c.type===typ&&(!closedDebt(c.id)||c.id===state.tx.find(t=>t.id===editing)?.cat)).map(c=>`<option value="${esc(c.id)}">${esc(categoryName(c))}</option>`).join('');if(selected)$('txCategory').value=selected;creditWarn()}
function creditWarn(){let id=$('txCategory').value,type=$('txType').value,method=$('txMethod').value,a=round(Number($('txAmount').value)||0),pr=$('txPrincipal').value,principal=pr===''?a:round(Number(pr)),isDebt=type==='debt',target=isDebt?(id==='cardclear'?'card':id):(type==='expense'&&method==='Kad kredit'?'card':null);$('principalField').hidden=!isDebt;$('txPrincipal').disabled=!isDebt;$('txPrincipal').max=a;$('creditWarn').hidden=!(type==='expense'&&method==='Kad kredit')&&id!=='cardclear';let d=state.debts.find(d=>d.id===target);$('debtEffect').hidden=!d;if(d){let old=state.tx.find(t=>t.id===editing);if(d.closed){$('debtEffect').textContent=linkedDebt(old)===d.id?tr('Hutang dilupuskan. Edit rekod lama dibenarkan; baki kekal RM0.'):tr('Hutang dilupuskan. Aktifkan semula dalam tab Hutang sebelum merekod transaksi baharu.');return}let tx=state.tx.filter(t=>t.id!==editing);let next={id:editing||'preview',type,cat:id,amount:a,method,...(isDebt?{principal}: {})};let before=debtBalance(d),after=debtBalance(d,[...tx,next]);$('debtEffect').textContent=`${categoryName(cat(d.id))}: ${money(before)} → ${money(after)} ${tr('(anggaran).')}`+((d.reconciled||[]).includes(old?.id)?tr(' Rekod ini sudah termasuk dalam penyata rujukan; baki tidak berubah.'):'');}}
function openTx(t=null,c=null,amt=0,repeat=false){scheduling=repeat;reviewing=false;$('reviewNote').hidden=true;$('txAccount').value=t?.account||"main";editing=t?.id||null;$('dialogTitle').textContent=t?tr('Edit transaksi'):tr('Tambah rekod');$('txType').value=t?.type||c?.type||'expense';$('txMethod').value=t?.method||(c?.type==='debt'||c?.fixed||c?.type==='saving'?'Pindahan bank':'Debit / DuitNow');fillCats(t?.cat||c?.id);$('txAmount').value=t?.amount??(amt||'');$('txPrincipal').value=t?.principal??'';$('txDate').value=t?.date||(month===cycleOf(localDate())?localDate():month+'-25');$('txNote').value=t?.note||'';$('deleteTx').hidden=!t;creditWarn();ruleForm();$('txDialog').showModal()}
function openDebtName(id=null){debtNameTarget=id;const isNew=id===null;$('debtNameTitle').textContent=isNew?tr('Tambah jenis hutang'):tr('Edit jenis hutang');$('debtName').value=isNew?'':categoryName(cat(id));$('newDebtBalanceField').hidden=!isNew;$('newDebtBalance').disabled=!isNew;$('newDebtBalance').required=isNew;$('newDebtBalance').value=isNew?'0':'';$('debtNameNote').textContent=isNew?tr('Hutang baharu akan muncul dalam tab Hutang, Bajet dan kategori Bayaran hutang. Tetapkan jumlah bayaran bulanan di tab Bajet.'):id==='card'?tr('Nama sahaja berubah. Pembelian kad kredit dan bayaran kad yang direkod masih dikaitkan dengan hutang ini.'):tr('Baki hutang, bajet dan rekod bayaran sedia ada dikekalkan.');$('debtNameDialog').showModal()}
function saveDebtName(name,balance=0){name=name.trim();if(!name||name.length>60)return tr('Masukkan nama yang sah.');if(state.categories.some(c=>c.id!==debtNameTarget&&c.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase()))return tr('Nama kategori ini sudah digunakan.');if(debtNameTarget!==null){let c=state.categories.find(c=>c.id===debtNameTarget&&c.type==='debt');if(!c)return tr('Hutang tidak ditemui.');if(name!==categoryName(c))c.name=name;}else{if(!Number.isFinite(balance)||balance<0)return tr('Masukkan baki hutang yang sah.');let id='debt-'+uid();let amount=round(balance);state.categories.push({id,name,type:'debt',fixed:true});state.debts.push({id,initial:amount,balance:amount,date:localDate(),reconciled:[]});state.defaults.amounts[id]=0;}return null}
function openValue(id){valueTarget=id;let d=state.debts.find(d=>d.id===id);$('valueTitle').textContent=id==='savings'?tr('Dana kecemasan awal'):categoryName(cat(id));$('valueLabel').textContent=id==='savings'?tr('Baki awal sebelum semua transaksi (RM)'):tr('Baki penyelesaian terkini (RM)');$('valueAmount').value=id==='savings'?state.initialSavings:debtBalance(d);$('syncNote').hidden=id==='savings';$('valueDialog').showModal()}
$('fastForm').onsubmit=e=>{e.preventDefault();let err=fastExpense(Number($('fastAmount').value),$('fastCat').value,$('fastMethod').value);if(err)return toast(err);$('fastAmount').value='';persist();render();toast(tr('Perbelanjaan direkodkan.'))};
$('addDebt').onclick=()=>openDebtName();$('closeDebtName').onclick=()=>$('debtNameDialog').close();$('debtNameForm').onsubmit=e=>{e.preventDefault();let err=saveDebtName($('debtName').value,Number($('newDebtBalance').value));if(err)return toast(err);persist();$('debtNameDialog').close();render();toast(debtNameTarget===null?tr('Hutang ditambah.'):tr('Nama hutang dikemas kini.'))};
$('currentCycle').onclick=()=>{currentCycleKey=cycleOf(localDate());month=currentCycleKey;render()};function refreshCycle(){const next=cycleOf(localDate());if(next!==currentCycleKey){const follow=month===currentCycleKey;currentCycleKey=next;if(follow){month=next;render()}}}window.addEventListener('focus',refreshCycle);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCycle()});setInterval(refreshCycle,60000);$('prev').onclick=()=>monthShift(-1);$('next').onclick=()=>monthShift(1);$('month').onchange=e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){month=e.target.value;render()}};$('search').oninput=renderTransactions;$('filter').onchange=renderTransactions;$('navAdd').onclick=$('addTx').onclick=()=>openTx();$('closeTx').onclick=()=>$('txDialog').close();$('closeValue').onclick=()=>$('valueDialog').close();$('txType').onchange=()=>{$('txPrincipal').value='';fillCats()};$('txCategory').onchange=()=>{$('txPrincipal').value='';creditWarn()};$('txMethod').onchange=creditWarn;$('txAmount').oninput=$('txPrincipal').oninput=creditWarn;$('editSavings').onclick=()=>openValue('savings');
document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.tab)navigate(b.dataset.tab);if(b.dataset.edit){let t=state.tx.find(t=>t.id===b.dataset.edit);if(t)openTx(t)}if(b.dataset.quick)openTx(null,cat(b.dataset.quick),Number(b.dataset.amount));if(b.dataset.debt)openValue(b.dataset.debt);if(b.dataset.nameDebt)openDebtName(b.dataset.nameDebt);if(b.dataset.closeDebt)requestCloseDebt(b.dataset.closeDebt);if(b.dataset.reopenDebt)requestReopenDebt(b.dataset.reopenDebt)});
$('txForm').onsubmit=e=>{e.preventDefault();let amount=round(Number($('txAmount').value)),date=$('txDate').value,id=$('txCategory').value,type=$('txType').value;if(!(amount>0)||!date||!id||cat(id).type!==type)return toast(tr('Pilih kategori dan amaun yang sah.'));let old=state.tx.find(t=>t.id===editing);let target=linkedDebt({type,cat:id,method:$('txMethod').value});if(target&&closedDebt(target)&&linkedDebt(old)!==target)return toast(tr('Aktifkan semula hutang ini dalam tab Hutang dahulu.'));let projected=round(savingsAll()+(old?.cat==='withdraw'?old.amount:old?.cat==='emergency'?-old.amount:0)+(id==='withdraw'?-amount:id==='emergency'?amount:0));if(projected<0&&['withdraw','emergency'].includes(id)&&!confirm(tr('Dana kecemasan akan menjadi negatif. Teruskan?')))return;let t={account:$('txAccount').value,id:editing||uid(),type,cat:id,amount,date,method:$('txMethod').value,note:$('txNote').value.trim()};if(type==='debt'&&$('txPrincipal').value!==''){let p=round(Number($('txPrincipal').value));if(!Number.isFinite(p)||p<0||p>amount)return toast(tr('Pengurangan hutang mesti antara RM0 dan amaun bayaran.'));t.principal=p}if(scheduling)return createRule(t);if(!editing&&duplicate(t))return;if(old?.automatic)t.automatic=true;if(editing)state.tx=state.tx.map(x=>x.id===editing?t:x);else state.tx.push(t);month=cycleOf(date);persist();$('txDialog').close();render();toast(storageOK?tr('Transaksi disimpan.'):tr('Transaksi direkod untuk sesi ini sahaja. Eksport sandaran.'))};$('deleteTx').onclick=()=>{if(editing&&confirm(tr('Padam transaksi ini?'))){state.tx=state.tx.filter(t=>t.id!==editing);persist();$('txDialog').close();render();toast(tr('Transaksi dipadam.'))}};
$('budget').addEventListener('input',e=>{if(e.target.id==='salary'||e.target.dataset.budget)previewBudget()});$('saveBudget').onclick=()=>{let b=readBudget();if(!b)return;state.months[month]=b;persist();render();toast(tr('Bajet bulan ini dikemas kini.'))};$('copyBudget').onclick=()=>{let b=readBudget();if(!b)return;if(!confirm(tr('Gunakan bajet ini untuk bulan tanpa bajet tersendiri?')))return;state.months[month]=b;let next=JSON.parse(JSON.stringify(b));for(let d of state.debts.filter(d=>d.closed)){next.amounts[d.id]=state.defaults.amounts[d.id]||0;}state.defaults=next;persist();render();toast(tr('Bajet lalai dikemas kini.'))};$('catForm').onsubmit=e=>{e.preventDefault();let name=$('newCat').value.trim();if(!name)return;if(state.categories.some(c=>c.name.toLowerCase()===name.toLowerCase()))return toast(tr('Kategori sudah wujud.'));state.categories.push({id:uid(),name,type:'expense',fixed:false});$('newCat').value='';persist();render();toast(tr('Kategori ditambah.'))};$('valueForm').onsubmit=e=>{e.preventDefault();let value=round(Number($('valueAmount').value));if(!Number.isFinite(value)||value<0)return;if(valueTarget==='savings')state.initialSavings=value;else{let d=state.debts.find(d=>d.id===valueTarget);d.balance=value;d.reconciled=state.tx.map(t=>t.id);d.date=localDate()}persist();$('valueDialog').close();render();toast(tr('Baki dikemas kini.'))};
function download(filename,body,type){let url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('backup').onclick=()=>download(`aliran-sandaran-${localDate()}.json`,JSON.stringify(state,null,2),'application/json');$('restore').onclick=()=>$('importFile').click();$('importFile').onchange=async e=>{let file=e.target.files[0];if(!file)return;try{let s=JSON.parse(await file.text());if(!valid(s))throw Error('Format');await restoreData(s)}catch(err){toast(tr('Fail sandaran tidak sah. Data asal dikekalkan.'))}finally{e.target.value=''}};
$('csv').onclick=()=>{const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&!/^[-+]?\d+(\.\d+)?$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};let rows=[[tr('Tarikh'),tr('Jenis'),tr('Kategori'),tr('Amaun RM'),tr('Kaedah'),tr('Catatan'),tr('Dikira dalam aliran')],...monthly().sort((a,b)=>a.date.localeCompare(b.date)).map(t=>[t.date,t.type,categoryName(cat(t.cat)),t.amount.toFixed(2),tr(t.method),t.note,t.cat==='cardclear'?tr('Tidak'):tr('Ya')])];download(`aliran-transaksi-${month}-25_hingga_${shiftCycle(month,1)}-24.csv`,'\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8')};$('reset').onclick=()=>{if(confirm(tr('Padam semua transaksi, kategori dan bajet tersuai?'))){state=seed();corrupt=false;persist(true);render();toast(tr('Data dipulihkan kepada tetapan asal.'))}};
function duplicate(t){return state.tx.some(x=>AliranAuto.matches(x,{type:'expense',...t}))&&!confirm(L('Possible duplicate with the same date and amount. Save another entry?','Mungkin rekod berganda dengan tarikh dan amaun sama. Simpan lagi?'))}
function extrasOK(s){if(!AliranAuto.schedulesOK(s))return false;
 const accounts=s.accounts||[{id:'main',name:'Utama',opening:0}];
 return (!s.pays||Array.isArray(s.pays)&&s.pays.every(p=>Number.isFinite(p.amount)&&p.amount>0&&/^\d{4}-\d{2}$/.test(p.month)&&accounts.some(a=>a.id===p.account)))&&Array.isArray(accounts)&&accounts[0]?.id==='main'&&accounts.every(a=>typeof a.name==='string'&&Number.isFinite(a.opening)&&/^[\w-]+$/.test(a.id))&&
 s.categories.every(c=>/^[\w-]+$/.test(c.id))&&s.tx.every(t=>/^[\w-]+$/.test(t.id)&&accounts.some(a=>a.id===(t.account||'main')))&&
 (s.moves||[]).every(m=>Number.isFinite(m.amount)&&m.amount>0&&accounts.some(a=>a.id===m.from)&&accounts.some(a=>a.id===m.to))&&
 (s.goals||[]).every(g=>typeof g.name==='string'&&Number.isFinite(g.target)&&g.target>0&&Number.isFinite(g.saved)&&g.saved>=0)
}
async function restoreData(s){
 if(!valid(s)||!extrasOK(s))throw Error();
 if(!confirm(s.tx.length+tr(' transaksi · ')+s.debts.length+tr(' hutang · ')+(s.goals||[]).length+tr(' sasaran. Gantikan semua rekod sekarang?')))return;
 const next=upgrade(s);
 if(await saveLocal(next,true)){state=next;month=cycleOf(localDate());postDue();persist();render();toast(tr('Sandaran dipulihkan.'))}
}
$('undo').onclick=async()=>{let old=await read('previous');if(old)await restoreData(old.data);else toast(tr('Tiada salinan terdahulu.'))};
function extras(){
 const ac=state.accounts??=[{id:'main',name:'Utama',opening:0}],pays=state.pays??=[],moves=state.moves??=[],goals=state.goals??=[];
 const options=ac.map(a=>'<option value="'+esc(a.id)+'">'+esc(accountName(a))+'</option>').join('');
 for(let id of ['txAccount','fastAccount']){let old=$(id).value;$(id).innerHTML=options;$(id).value=ac.some(a=>a.id===old)?old:'main'}
 const t=totals(),remaining=budgetCats().filter(c=>c.fixed||c.type==='debt'||c.type==='saving').map(c=>[categoryName(c),Math.max(0,round(planned(c.id)-spent(c.id)))]).filter(x=>x[1]>0);
 const reserve=sum(remaining.map(x=>x[1])),available=round(t.left-reserve);
 let days=(Date.parse(shiftCycle(month,1)+'-25')-Date.parse(localDate()))/86400000;
 $('daily').innerHTML=month===cycleOf(localDate())?(english?'<div class="eyebrow" style="color:#d3e9de">Daily allowance · ':'<div class="eyebrow" style="color:#d3e9de">Had harian · ')+days+(english?(days===1?' day left</div><strong>':' days left</div><strong>'):' hari berbaki</div><strong>')+money(Math.max(0,Math.floor(available*100/days)/100))+(english?'</strong><small>After reserving ':'</strong><small>Selepas rizab ')+money(reserve)+tr(' untuk komitmen tetap, hutang & simpanan.')+(available<0?tr(' Kekurangan ')+money(-available)+'.':'')+(english?' Budget estimate.</small>':' Anggaran ikut bajet.</small>'):'';
 const recent=state.tx.filter(x=>x.type==='expense'&&!closedDebt(linkedDebt(x))).slice().reverse().filter((x,i,a)=>a.findIndex(y=>y.amount===x.amount&&y.cat===x.cat)===i).slice(0,3);
 $('fav').innerHTML=recent.map((x,i)=>'<button type="button" class="btn secondary small" data-repeat="'+i+'">'+esc(categoryName(cat(x.cat)))+' · '+money(x.amount)+'</button>').join('');
 $('fav').onclick=e=>{let x=recent[e.target.dataset.repeat];if(x){month=cycleOf(localDate());render();openTx(null,cat(x.cat),x.amount);$('txMethod').value=x.method;$('txAccount').value=x.account||'main';$('txNote').value=x.note;creditWarn()}};
 const opened=Array.from(document.querySelectorAll('#tools details[open]'),x=>x.id);
 function panel(id,name,s){return '<details class="panel" id="'+id+'" '+(opened.includes(id)?'open':'')+'><summary>'+name+'</summary>'+s+'</details>'}
 const row=(n,v)=>'<div class="row"><span>'+n+'</span><b>'+v+'</b></div>';
 const btn=(name,attr='')=>'<button class="btn secondary small" '+attr+'>'+name+'</button>';
 const num=(name,label,min='0')=>'<label>'+label+' (RM)<input name="'+name+'" required type="number" step="0.01" min="'+min+'" inputmode="decimal"></label>';
 const label=(english?'<input name="title" placeholder="Name" required maxlength="40">':'<input name="title" placeholder="Nama" required maxlength="40">');
 const series=Array.from({length:6},(_,i)=>shiftCycle(month,i-5)).map(m=>[m,sum(state.tx.filter(x=>cycleOf(x.date)===m&&x.type==='expense').map(x=>x.amount))]);
 const peak=Math.max(1,...series.map(x=>x[1]));
 const balance=a=>round(a.opening+sum(pays.filter(p=>p.account===a.id).map(p=>p.amount))+sum(state.tx.filter(x=>(x.account||'main')===a.id&&!(x.type==='expense'&&x.method==='Kad kredit')).map(x=>x.type==='income'||x.cat==='withdraw'?x.amount:-x.amount))+sum(moves.map(x=>x.from===a.id?-x.amount:x.to===a.id?x.amount:0)));
 $('tools').innerHTML=(english?'<div class="section-title"><h2>Planning</h2></div>':'<div class="section-title"><h2>Perancangan</h2></div>')+
 panel('insights',tr('Trend & komitmen'), (english?'<h3>Unpaid commitments</h3>':'<h3>Bajet belum dibayar</h3>')+(remaining.map(x=>row(esc(x[0]),money(x[1]))).join('')||tr('Tiada rizab ditetapkan.'))+(english?'<h3>Spending · 6 cycles</h3>':'<h3>Perbelanjaan · 6 kitaran</h3>')+series.map(x=>row(monthName(x[0]),money(x[1]))+bar(x[1],peak)).join('')+(english?'<div class="sub">Selected cycle vs previous cycle (full totals)</div>':'<div class="sub">Kitaran dipilih berbanding sebelumnya (jumlah penuh)</div>')+row(tr('Perubahan'),money(round(series[5][1]-series[4][1]))))+
 panel('wallets',tr('Akaun & pindahan'),(english?'<p class="sub">All cycles. Confirm salary received once per cycle. Do not enter it again as extra income. Card purchases affect account balances when the card is paid. Older entries use the Main account.</p>':'<p class="sub">Semua kitaran. Gaji bajet tidak masuk secara automatik. Sahkan gaji diterima sekali setiap kitaran. Jangan tambah semula sebagai pendapatan tambahan. Belian kad kredit ditolak apabila kad dibayar. Rekod lama masuk Utama.</p>')+ac.map((a,i)=>row(esc(accountName(a))+' '+btn(tr('Laras'),'data-adjust="'+i+'"'),money(balance(a)))).join('')+
 (english?'<h3>Salary · ':'<h3>Gaji · ')+esc(cycleLabel(month))+'</h3>'+(pays.some(p=>p.month===month)?pays.filter(p=>p.month===month).map(p=>row(esc(accountName(ac.find(a=>a.id===p.account))),money(p.amount)+' '+btn(tr('Batal'),'data-unpay="yes"'))).join(''):(english?'<form id="receive"><label>Account<select name="account">':'<form id="receive"><label>Akaun<select name="account">')+options+(english?'</select></label><label>Salary received (RM)<input name="amount" type="number" required min="0.01" step="0.01" value="':'</select></label><label>Gaji diterima (RM)<input name="amount" type="number" required min="0.01" step="0.01" value="')+budget().salary+'"></label>'+btn(tr('Sahkan gaji masuk akaun'))+'</form>')+
 '<form id="newAccount">'+label+num('opening',tr('Baki awal'),'-99999999')+btn(tr('Tambah akaun'))+'</form>'+(ac.length>1?(english?'<form id="transfer"><label>From<select name="from">':'<form id="transfer"><label>Dari<select name="from">')+options+(english?'</select></label><label>To<select name="to">':'</select></label><label>Ke<select name="to">')+options+'</select></label>'+num('amount',tr('Pindahan'),'0.01')+btn(tr('Pindah antara akaun'))+'</form>':'')+moves.map((x,i)=>row(esc(x.date)+' · '+esc(accountName(ac.find(a=>a.id===x.from)))+' → '+esc(accountName(ac.find(a=>a.id===x.to))),money(x.amount)+' '+btn(tr('Batal'),'data-cancel="'+i+'"'))).join(''))+
 panel('targets',tr('Sasaran simpanan'),(english?'<p class="sub">Track progress manually. This leaves account balances and budgets unchanged.</p>':'<p class="sub">Rekod kemajuan manual. Tidak menolak baki akaun atau bajet.</p>')+goals.map((g,i)=>row(esc(g.name),money(g.saved)+' / '+money(g.target))+bar(g.saved,g.target)+btn(tr('Ubah jumlah terkumpul'),'data-goal="'+i+'"')+' '+btn(tr('Padam'),'data-remove="'+i+'"')).join('')+'<form id="newGoal">'+label+num('target',tr('Sasaran'),'0.01')+btn(tr('Tambah sasaran'))+'</form>');
 function commit(){persist();render()}
 $('tools').onsubmit=e=>{
 e.preventDefault();let v=Object.fromEntries(new FormData(e.target));
 if(v.title!==undefined&&!v.title.trim())return;
 if(e.target.id==='receive'&&!pays.some(p=>p.month===month))pays.push({month,amount:round(+v.amount),account:v.account});
 if(e.target.id==='newAccount')ac.push({id:uid(),name:v.title.trim(),opening:round(+v.opening)});
 if(e.target.id==='transfer'){if(v.from===v.to)return toast(tr('Pilih akaun berlainan.'));if(+v.amount>balance(ac.find(a=>a.id===v.from)))return toast(tr('Baki tidak mencukupi.'));moves.push({...v,amount:round(+v.amount),date:localDate()})}
 if(e.target.id==='newGoal')goals.push({name:v.title.trim(),target:round(+v.target),saved:0});
 commit()
 };
 $('tools').onclick=e=>{
 const {adjust,goal,remove,cancel}=e.target.dataset;
 if(e.target.dataset.unpay&&confirm(tr('Batalkan gaji untuk kitaran ini?'))){state.pays=pays.filter(p=>p.month!==month);commit()}
 if(adjust!=null||goal!=null){
 const a=adjust!=null?ac[adjust]:goals[goal],k=adjust!=null?'opening':'saved';
 const n=prompt(adjust!=null?tr('Baki awal sebelum rekod (RM)'):tr('Jumlah terkumpul (RM)'),a[k]);
 if(!n?.trim()||!Number.isFinite(+n)||goal!=null&&+n<0)return;
 a[k]=round(+n);commit()
 }
 if(remove!=null&&confirm(tr('Padam sasaran?'))){goals.splice(remove,1);commit()}
 if(cancel!=null&&confirm(tr('Batalkan pindahan?'))){moves.splice(cancel,1);commit()}
 }
}

const L=(en,ms)=>english?en:ms;
let scheduling=false,reviewing=false,scanBusy=false;
const icon22=path=>'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
function autoUI(){
 $('scan22').innerHTML=icon22('M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4M4 12h16M8 8h8M8 16h8')+L('Scan','Imbas');
 $('paste22').innerHTML=icon22('M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6M9 16h4')+L('Paste','Tampal');
 $('monthly22').innerHTML=icon22('M3 6h18v15H3zM7 3v5m10-5v5M3 11h18M8 16h8')+L('Monthly','Bulanan');
 $('autoTitle').textContent=L('Monthly records','Rekod bulanan');
 $('scanTitle').textContent=L('Scan an expense','Imbas perbelanjaan');
 $('scanInfo').textContent=L('Choose a payment screenshot or receipt. Text recognition runs on this device. Check the details before saving.','Pilih tangkap layar bayaran atau resit. Teks dibaca pada peranti ini. Semak butiran sebelum menyimpan.');
 $('photoLabel').textContent=L('Choose image','Pilih imej');
 $('raw22').placeholder=L('Or paste receipt text here…','Atau tampal teks resit di sini…');
 $('review22').textContent=L('Review expense','Semak perbelanjaan');
 $('shortcutTitle').textContent=L('Set up iPhone Shortcuts','Tetapkan Pintasan iPhone');
 $('shortcutInfo').textContent=L('In Shortcuts, create a shortcut and enable Show in Share Sheet for images. Add Extract Text from Image using Shortcut Input, then Copy to Clipboard. Share a payment screenshot to that shortcut. Open your Aliran Home Screen icon and tap Paste. Only copy payment receipts.','Dalam Pintasan, cipta pintasan dan aktifkan Show in Share Sheet untuk imej. Tambah Extract Text from Image dengan Shortcut Input, kemudian Copy to Clipboard. Kongsi tangkap layar bayaran ke pintasan itu. Buka ikon Aliran dan tekan Tampal. Salin resit bayaran sahaja.');
 $('autoInfo').textContent=L('Automatically log fixed expenses or debt payments on their due dates. Missed dates are processed when you reopen Aliran. No bank payment is made. Short months use the last day.','Rekod perbelanjaan tetap atau bayaran hutang secara automatik pada tarikh ditetapkan. Tarikh tertinggal diproses apabila Aliran dibuka semula. Tiada bayaran bank dibuat. Bulan pendek menggunakan hari terakhir.');
 $('addRule').textContent=L('+ New monthly record','+ Rekod bulanan baharu');
 $('autoList').innerHTML=(state.schedules||[]).map((r,i)=>{
 const action=(name,en,ms)=>'<button class="btn ghost small" data-rule="'+i+'" data-action="'+name+'">'+L(en,ms)+'</button>';
 return '<div class="rule22"><b>'+esc(r.note||categoryName(cat(r.cat)))+' · '+money(r.amount)+'</b><div class="sub">'+esc(accountName(state.accounts.find(a=>a.id===r.account)))+' · '+esc(categoryName(cat(r.cat)))+' · '+(r.paused?L('Paused','Dijeda'):L('Next ','Seterusnya ')+r.next.split('-').reverse().join('/'))+'</div><div class="actions22">'+(r.paused?action('start','Resume','Sambung'):action('pause','Pause','Jeda')+action('skip','Skip once','Langkau sekali'))+action('stop','Stop','Hentikan')+'</div></div>'
 }).join('')||'<p class="sub">'+L('No schedules yet.','Tiada jadual lagi.')+'</p>';
 for(const id of ['closeAuto','closeScan'])$(id).setAttribute('aria-label',L('Close','Tutup'));
}
function blocked22(r){
 const target=linkedDebt(r);
 return target&&closedDebt(target)
}
function postDue(){
 const result=AliranAuto.due(state,localDate(),blocked22);
 const a=result.posted.length,b=result.skipped.length,c=result.paused.length;
 if(!a&&!b&&!c)return false;
 $('summary22').hidden=false;
 $('summary22').textContent=L('Monthly · '+a+' added, '+b+' matching entries skipped, '+c+' paused. Review Activity.','Bulanan · '+a+' ditambah, '+b+' rekod sepadan dilangkau, '+c+' dijeda. Semak Rekod.');
 return true
}
function runDue(){
 if(document.hidden||$('txDialog').open||$('scanDialog').open||$('valueDialog').open||$('debtNameDialog').open||tab==='budget'||failed)return;
 if(postDue()){persist();render()}
}
function ruleForm(){
 const type=$('txType').value;
 $('scheduleInfo').hidden=!scheduling;
 $('scheduleInfo').textContent=L('Choose the FIRST payment date, today or later. This amount repeats monthly until paused or stopped. Only expenses and debt payments are supported.','Pilih tarikh bayaran PERTAMA, hari ini atau kemudian. Amaun ini berulang setiap bulan sehingga dijeda atau dihentikan. Hanya perbelanjaan dan bayaran hutang disokong.');
 $('txDate').min=scheduling?localDate():'';
 for(const o of $('txType').options)o.disabled=scheduling&&!['expense','debt'].includes(o.value);
 $('save22').textContent=scheduling?L('Schedule monthly','Jadualkan setiap bulan'):tr('Simpan transaksi');
 if(scheduling)$('dialogTitle').textContent=L('New monthly record','Rekod bulanan baharu');
}
function createRule(t){
 if(!AliranAuto.validDate(t.date)||t.date<localDate()||!['expense','debt'].includes(t.type)||blocked22(t))return;
 const {date,...rest}=t;
 const r={...rest,day:+date.slice(-2),next:date,paused:false};
 const rules=state.schedules||[];
 if(rules.some(x=>x.cat===r.cat&&x.amount===r.amount&&x.account===r.account&&x.day===r.day&&x.note===r.note)){
  alert(L('This schedule already exists. Check Monthly.','Jadual ini sudah wujud. Semak Bulanan.'));return
 }
 if(!confirm(L('Automatically record ','Rekod secara automatik ')+money(r.amount)+' · '+categoryName(cat(r.cat))+L(' every month starting ',' setiap bulan bermula ')+date+'?'))return;
 state.schedules=[...rules,r];
 postDue();persist();$('txDialog').close();render();$('autoDialog').showModal();
}
$('monthly22').onclick=()=>$('autoDialog').showModal();
$('closeAuto').onclick=()=>$('autoDialog').close();
$('addRule').onclick=()=>{$('autoDialog').close();openTx(null,cat('rent'),0,true);$('txDate').value=localDate()};
$('autoList').onclick=e=>{
 const {action,rule}=e.target.dataset;
 if(!action)return;
 const r=state.schedules[+rule];
 if(action==='stop'){
  if(!confirm(L('Stop future entries? Past records will stay.','Hentikan rekod akan datang? Rekod lama dikekalkan.')))return;
  state.schedules.splice(+rule,1)
 }else if(action==='pause')r.paused=true;
 else if(action==='skip'){
  if(!confirm(L('Skip the entry dated ','Langkau rekod bertarikh ')+r.next+'?'))return;
  r.next=AliranAuto.advance(r.next,r.day)
 }else if(action==='start'){
  if(blocked22(r))return alert(L('Reopen the linked debt first.','Aktifkan semula hutang berkaitan dahulu.'));
  while(r.next<localDate())r.next=AliranAuto.advance(r.next,r.day);
  if(!confirm(L('Resume from ','Sambung mulai ')+r.next+'?'))return;
  r.paused=false;postDue()
 }
 persist();render()
};
function review(raw){
 const draft=AliranAuto.parse(raw);
 if(!raw.trim())return $('scanStatus').textContent=L('Paste some text or choose an image.','Tampal teks atau pilih imej.');
 if(draft.unsafe)return $('scanStatus').textContent=L('This may be a failed, pending or incoming payment. Verify the receipt and use manual entry.','Ini mungkin bayaran gagal, tertunda atau masuk. Semak resit dan rekod secara manual.');
 $('scanDialog').close();
 let prev=draft.merchant&&state.tx.slice().reverse().find(t=>t.type==='expense'&&t.note.trim().toLowerCase()===draft.merchant.toLowerCase());
 openTx(null,cat(prev?.cat||draft.cat),draft.amount);
 reviewing=true;
 $('txDate').value=draft.date||localDate();
 $('txNote').value=draft.merchant;
 $('txAccount').value=$('fastAccount').value||'main';
 $('txMethod').value=$('fastMethod').value;
 $('dialogTitle').textContent=L('Review expense','Semak perbelanjaan');
 $('reviewNote').hidden=false;
 $('reviewNote').textContent=L('Verify the amount, category, account and date. ','Semak amaun, kategori, akaun dan tarikh. ')+(!draft.date?L('Date unclear. Using today. ','Tarikh tidak jelas. Menggunakan hari ini. '):'')+(!draft.amount?L('Enter the amount manually.','Masukkan amaun secara manual.'):'');
 creditWarn();
}
function startScan(){
 $('scanStatus').textContent='';$('raw22').value='';$('scanDialog').showModal()
}
$('scan22').onclick=startScan;
$('closeScan').onclick=()=>$('scanDialog').close();
$('scanDialog').onclose=()=>{$('raw22').value='';$('photo22').value=''};
$('scanDialog').oncancel=e=>{if(scanBusy)e.preventDefault()};
$('paste22').onclick=async()=>{
 startScan();
 try{
  const text=(await navigator.clipboard.readText()).trim();
  if(!$('scanDialog').open)return;
  if(!/(\bRM\s*[\d:]|\bMYR\s*[\d:]|jumlah|amount|total|amaun)/i.test(text))throw Error();
  $('raw22').value=text.slice(0,8000);review($('raw22').value)
 }catch{$('scanStatus').textContent=L('Paste your payment text in the box below.','Tampal teks bayaran dalam kotak di bawah.');$('raw22').focus()}
};
$('review22').onclick=()=>review($('raw22').value);
$('photo22').onchange=async e=>{
 const file=e.target.files[0];if(!file||scanBusy)return;
 scanBusy=true;
 for(const k of ['closeScan','review22','raw22','photo22'])$(k).disabled=true;
 $('raw22').value='';
 const status=$('scanStatus');
 status.textContent=L('Preparing scanner…','Menyediakan pengimbas…');
 let worker,url,timer,expired=false;
 try{
  if(file.size>20000000)throw Error('size');
  const img=new Image();url=URL.createObjectURL(file);img.src=url;await img.decode();
  const scale=Math.min(2,2100/Math.max(img.width,img.height));
  const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const path=new URL('./ocr/',location.href).href;
  const work=async()=>{
   worker=await Tesseract.createWorker('eng',1,{workerPath:path+'worker.min.js',workerBlobURL:false,corePath:path+'tesseract-core-lstm.js',langPath:path.slice(0,-1),gzip:false,cacheMethod:'none',logger:m=>{if(!expired&&m.status==='recognizing text')status.textContent=L('Reading… ','Membaca… ')+Math.round(100*m.progress)+'%'}});
   if(expired){worker.terminate();return ''}
   await worker.setParameters({tessedit_pageseg_mode:'6'});
   return (await worker.recognize(canvas)).data.text
  };
  const txt=await Promise.race([work(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),60000)})]);
  $('raw22').value=txt.trim().slice(0,8000);
  if(!$('raw22').value)throw Error('empty');
  status.textContent=L('Check the text, then review your expense.','Semak teks sebelum menyemak perbelanjaan.');
  if(AliranAuto.parse(txt).amount)review(txt)
 }catch{
  status.textContent=L('Could not read this image. Try a cropped screenshot, or paste the text instead.','Imej tidak dapat dibaca. Cuba tangkap layar yang dipotong atau tampal teks.')
 }finally{
  expired=true;clearTimeout(timer);worker?.terminate();if(url)URL.revokeObjectURL(url);scanBusy=false;
  for(const k of ['closeScan','review22','raw22','photo22'])$(k).disabled=false;
  $('photo22').value=''
 }
};
window.addEventListener('focus',runDue);
document.addEventListener('visibilitychange',runDue);
setInterval(runDue,60000);
postDue();


render();if(!corrupt)persist();if(new URLSearchParams(location.search).get('quick')==='1'){navigate('home');openTx(null,cat('food'));}if(corrupt)toast(tr('Data setempat tidak boleh dibaca. Import sandaran atau tetapkan semula.'));

})().catch(e=>{console.error(e);bootFail()})