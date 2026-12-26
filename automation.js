// Pure parsing and calendar rules. No network or storage access.
const AliranAuto=(()=>{
 const pad=n=>String(n).padStart(2,'0');
 function dayInMonth(ym,day){
  const [year,m]=ym.split('-').map(Number);
  return ym+'-'+pad(Math.min(day,new Date(Date.UTC(year,m,0)).getUTCDate()))
 }
 function validDate(s){
  return typeof s==='string'&&/^20\d\d-(0[1-9]|1[012])-(0[1-9]|[12]\d|3[01])$/.test(s)&&s===dayInMonth(s.slice(0,7),+s.slice(-2))
 }
 function advance(date,anchor){
  let [y,m]=date.split('-').map(Number);
  return dayInMonth((m===12?y+1:y)+'-'+pad(m%12+1),anchor)
 }
 function schedulesOK(s){
  if(s.schedules===undefined)return true;
  return Array.isArray(s.schedules)&&new Set(s.schedules.map(r=>r.id)).size===s.schedules.length&&s.schedules.every(r=>
   typeof r.id==='string'&&/^[\w-]+$/.test(r.id)&&validDate(r.next)&&Number.isInteger(r.day)&&r.day>0&&r.day<=31&&
   typeof r.paused==='boolean'&&typeof r.note==='string'&&typeof r.method==='string'&&
   (r.type==='expense'||r.type==='debt')&&s.categories.some(c=>c.type===r.type&&c.id===r.cat)&&
   (s.accounts||[{id:'main'}]).some(a=>a.id===r.account)&&
   Number.isFinite(r.amount)&&r.amount>0&&(r.principal===undefined||Number.isFinite(r.principal)&&r.principal>=0&&r.principal<=r.amount))
 }
 function matches(a,b){
  return a.date===b.date&&a.amount===b.amount&&a.type===b.type&&
    (a.cat===b.cat||Boolean(a.note&&b.note&&a.note.trim().toLowerCase()===b.note.trim().toLowerCase()))
 }
 function due(state,today,blocked){
  const posted=[],skipped=[],paused=[];
  for(const rule of state.schedules||[]){
   if(rule.paused)continue;
   if(blocked(rule)){rule.paused=true;paused.push(rule);continue}
   let cycles=0;
   while(rule.next<=today){
    if(++cycles>12){rule.paused=true;paused.push(rule);break}
    const {next,day,paused:off,id,...entry}=rule;
    const tx={...entry,id:'monthly-'+id+'-'+next,date:next,automatic:true};
    if(state.tx.some(t=>t.id===tx.id||matches(t,tx)))skipped.push(tx);
    else{state.tx.push(tx);posted.push(tx)}
    rule.next=advance(next,day);
    if(!validDate(rule.next)){rule.paused=true;rule.next=next;paused.push(rule);break}
   }
  }
  return {posted,skipped,paused}
 }
 function parseDate(text){
  const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  let m=text.match(/\b(20\d\d)[/. -](\d\d?)[/. -](\d\d?)\b/);
  let parts=m&&[m[1],m[2],m[3]];
  if(!parts){
   m=text.match(/\b(\d\d?)[/. -]+([a-z]{3,9}|\d\d?)[,/. -]+(20\d\d|\d{2})\b/i);
   if(!m)return '';
   const mon=m[2].slice(0,3).toLowerCase();
   parts=[m[3].length===2?'20'+m[3]:m[3],Number(mon)||({mac:3,mei:5,ogo:8,okt:10,dis:12}[mon]||months.indexOf(mon)+1),m[1]]
  }
  const iso=parts.map(p=>pad(+p)).join('-');return validDate(iso)?iso:''
 }
 const merchants=[
  [/\b(petronas|petron|shell|caltex|bhpetrol|setel|rapidkl|grabcar|touch ['’]?n go|tng|parking|toll)\b/i,'fuel'],
  [/\b(grabfood|foodpanda|mcdonald['’]?s?|kfc|starbucks|tealive|zus coffee|restoran|restaurant|cafe|kedai makan|lotus['’]?s?|99 speedmart|mydin|aeon big|jaya grocer|village grocer|tesco|econsave)\b/i,'food'],
  [/\b(unifi|time broadband|celcomdigi|maxis fibre)\b/i,'internet'],
  [/\b(tnb|tenaga nasional|air selangor|sarawak energy)\b/i,'utilities'],
  [/\b(shopee|lazada|tiktok shop)\b/i,'other']
 ];
 function parse(raw){
  const text=String(raw).slice(0,8000).replace(/\u00a0/g,' ').replace(/\r/g,'');
  const lines=text.split('\n').map(x=>x.trim()).filter(Boolean);
  const candidates=[];
  const label=/\b(grand total|total(?: paid)?|amount(?: paid)?|jumlah(?: bayaran)?|amaun|payment amount|paid amount)\b/i;
  const ignore=/\b(balance|baki|subtotal|sub total|fees?|cashback|discount|change|tax|savings account|available|caj|diskaun)\b/i;
  const amount=/\b(?:RM|MYR)\s*[:=-]?\s*([\d][\d,]*(?:\.\d{1,2})?)(?![\d.])/ig;
  for(let i=0;i<lines.length;i++){
   const line=lines[i];if(ignore.test(line))continue;
   const tagged=label.test(line)||label.test(lines[i-1]||'')&&line.length<28;
   const found=Array.from(line.matchAll(amount));
   if(!found.length&&tagged){
    let plain=line.match(/(?:^|[\s:])(\d[\d,]*\.\d{2})$/);if(plain)found.push(plain)
   }
   for(const m of found){
    const n=m[1].replace(/,(\d{2})$/,'.$1');if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(n))continue;
    const value=Number(n.replaceAll(',',''));if(value>0&&value<100000000)candidates.push({value,score:tagged?2:1})
   }
  }
  const max=Math.max(0,...candidates.map(x=>x.score));
  const values=[...new Set(candidates.filter(x=>x.score===max).map(x=>x.value))];
  let merchant='';
  for(let i=0;i<lines.length;i++){
   const m=lines[i].match(/^(?:paid to|payment to|transfer to|merchant(?: name)?|recipient(?: name)?|payee|nama peniaga|penerima|kepada|to)\s*(?:[:\-]\s*|\s+|$)(.*)$/i);
   if(m){merchant=m[1]||lines[i+1]||'';break}
  }
  const known=merchants.find(([re])=>re.test(merchant||text));
  if(!merchant&&known)merchant=(lines.find(x=>known[0].test(x))||'').match(known[0])?.[0]||'';
  merchant=merchant.replace(/\b(?:RM|MYR)\s*\d.*$/i,'').replace(/\b\d[\d -]{6,}\d\b/g,'').trim().slice(0,80);
  const unsafe=/\b(failed|unsuccessful|declined|pending|reversed|gagal|ditolak|tertunda|refund|received from|credited to|duit diterima)\b/i.test(text);
  return {amount:unsafe||values.length!==1?0:values[0],merchant,cat:known?.[1]||'other',date:parseDate(text),unsafe}
 }
 return {dayInMonth,validDate,advance,schedulesOK,matches,due,parse}
})();

