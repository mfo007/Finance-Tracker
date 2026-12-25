// Each deployment has its own IndexedDB and revision counter.
const id = location.pathname.replace(/index\.html$/, '') + document.documentElement.lang;
let db, revision=0, queue=Promise.resolve(), failed=false;
function warn(msg){
 let box=document.getElementById('warning');
 box.hidden=false; box.textContent=msg;
}
function request(req){return new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error)})}
async function start(legacy){
 const op=indexedDB.open('offline-v2:'+id,1);
 op.onupgradeneeded=()=>op.result.createObjectStore('app');
 db=await request(op);
 const current=await read('current');
 if(current){revision=current.revision;return current.data}
 const old=localStorage.getItem(legacy);
 return old?JSON.parse(old):null;
}
function read(k){return request(db.transaction('app').objectStore('app').get(k))}
function saveLocal(value,backup=false){
 const data=JSON.parse(JSON.stringify(value));
 queue=queue.then(()=>new Promise((ok,no)=>{
 if(failed)return no();
 const tx=db.transaction('app','readwrite'),store=tx.objectStore('app');
 const q=store.get('current');
 q.onsuccess=()=>{
  if((q.result?.revision||0)!==revision)return tx.abort();
  if(backup&&q.result)store.put(q.result,'previous');
  store.put({revision:revision+1,data},'current')
 };
 tx.oncomplete=()=>{revision++;ok(true)};tx.onabort=()=>no(tx.error)
 })).catch(()=>{failed=true;warn(ms?'Gagal simpan. Eksport JSON dahulu. Tutup tab lain dan buka semula.':'Save failed. Export JSON now, close other tabs and reopen.');return false});
 return queue
}
const ms=document.documentElement.lang==='ms';
function bootFail(){warn(ms?'Pangkalan data gagal dibuka. Jangan padam data. Cuba buka semula.':'Database unavailable. Keep existing data and retry.');document.querySelector('main').inert=true}
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(reg=>{
 function offer(){const b=document.getElementById('update');b.hidden=false;b.onclick=async()=>{await queue;reg.waiting?.postMessage('activate')}}
 if(reg.waiting)offer();
 reg.onupdatefound=()=>{const w=reg.installing;w.onstatechange=()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)offer()}};
 let controlled=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.oncontrollerchange=()=>{if(controlled&&!failed)location.reload();controlled=true};
 navigator.serviceWorker.ready.then(()=>document.getElementById('offline').textContent=ms?'Sedia di luar talian':'Ready offline')
 }).catch(()=>document.getElementById('offline').textContent=ms?'Cache gagal':'Offline setup failed')
}
